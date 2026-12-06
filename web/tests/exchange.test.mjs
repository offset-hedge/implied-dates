// Exchange tests: the real migration (supabase/migrations) on PGlite.
// Run: npm test (from web/)
import assert from "node:assert/strict";
import { beforeEach, describe, test } from "node:test";
import { asAnon, asService, asUser, days, freshDb, signUp } from "./harness.mjs";

const L = "2026-12-05";
const U = "2027-12-31";
const SYM = "TEST-27DEC31";
const BID = "2027-06-20"; // house buys here
const ASK = "2027-07-10"; // house sells here
const MARK = "2027-06-30";

function contract(over = {}) {
  return { symbol: SYM, event_id: "test", event_name: "Test event", listed_on: L, cap: U, status: "open", tradeable: true,
    mark: MARK, buy: ASK, sell: BID, marked_on: L, settlement_date: null, settled_on: null, settlement_reason: null, ...over };
}
const sync = (db, contracts, today = L, house = 50) =>
  asService(db, "select daily_sync($1::jsonb) as r", [JSON.stringify({ today, house_size: house, contracts })]);
const order = (db, uid, side, price, qty, tif = "gtc") =>
  asUser(db, uid, "select place_order($1, $2, $3::date, $4, $5) as r", [SYM, side, price, qty, tif]).then((r) => r[0].r);
const summary = (db, uid) => asUser(db, uid, "select my_summary() as s").then((r) => {
  const s = r[0].s;
  return Object.fromEntries(Object.entries(s).map(([k, v]) => [k, typeof v === "number" || /^-?\d+(\.\d+)?$/.test(v) ? Number(v) : v]));
});
const position = (db, uid) => asUser(db, uid, "select qty, cost::float8 as cost, realized::float8 as realized from positions where symbol = $1", [SYM]).then((r) => r[0]);
const book = (db) => asAnon(db, "select side, price::text as price, qty, house from order_book where symbol = $1 order by side, price", [SYM]);

let db, alice, bob;
beforeEach(async () => {
  db = await freshDb();
  alice = await signUp(db, "alice@example.test");
  bob = await signUp(db, "bob@example.test");
  await sync(db, [contract()]);
});

describe("accounts", () => {
  test("sign-up opens an account with $10,000 and a default name", async () => {
    const s = await summary(db, alice);
    assert.equal(s.cash, 10000);
    assert.equal(s.equity, 10000);
    assert.match(s.display_name, /^trader-[0-9a-f]{12}$/);
  });

  test("display names are validated and unique (case-insensitive)", async () => {
    await asUser(db, alice, "select set_display_name('Alice_1')");
    await assert.rejects(asUser(db, bob, "select set_display_name('alice_1')"), /taken/);
    await assert.rejects(asUser(db, bob, "select set_display_name('no spaces')"), /3 to 20/);
    assert.equal((await summary(db, alice)).display_name, "Alice_1");
  });

  test("deleting an account removes it", async () => {
    await asUser(db, alice, "select delete_my_account()");
    assert.equal((await db.query("select count(*)::int as n from accounts")).rows[0].n, 1);
  });
});

describe("trading", () => {
  test("daily sync posts the house quote", async () => {
    assert.deepEqual(await book(db), [
      { side: "buy", price: BID, qty: 50, house: true },
      { side: "sell", price: ASK, qty: 50, house: true },
    ]);
  });

  test("buying from the house costs (price - L) per contract", async () => {
    const r = await order(db, alice, "buy", ASK, 10, "ioc");
    assert.equal(r.filled, 10);
    assert.equal(r.avg_price, ASK);
    const s = await summary(db, alice);
    assert.equal(s.cash, 10000 - 10 * days(L, ASK));
    assert.deepEqual(await position(db, alice), { qty: 10, cost: 10 * days(L, ASK), realized: 0 });
    // valued at the mark: 10 * (mark - L); P&L = 10 * (mark - ask) days
    assert.equal(s.pnl, 10 * (days(L, MARK) - days(L, ASK)));
    assert.equal((await book(db)).find((b) => b.side === "sell").qty, 40);
  });

  test("closing a long returns (price - L) and realizes P&L", async () => {
    await order(db, alice, "buy", ASK, 10, "ioc");
    await order(db, alice, "sell", BID, 4, "ioc");
    const p = await position(db, alice);
    assert.equal(p.qty, 6);
    assert.equal(p.realized, 4 * (days(L, BID) - days(L, ASK))); // round trip across the 20-day spread
    assert.equal((await summary(db, alice)).cash, 10000 - 10 * days(L, ASK) + 4 * days(L, BID));
  });

  test("selling short costs (U - price); flipping long to short works", async () => {
    await order(db, alice, "buy", ASK, 3, "ioc");
    await order(db, alice, "sell", BID, 5, "ioc"); // close 3, open 2 short
    const p = await position(db, alice);
    assert.equal(p.qty, -2);
    assert.equal(p.cost, 2 * days(BID, U));
    assert.equal((await summary(db, alice)).cash, 10000 - 3 * days(L, ASK) + 3 * days(L, BID) - 2 * days(BID, U));
  });

  test("users trade with each other inside the house spread, at the resting price", async () => {
    const mid = "2027-07-01";
    const rest = await order(db, alice, "sell", mid, 5); // resting offer: bet earlier at Jul 1
    assert.equal(rest.status, "open");
    assert.equal((await summary(db, alice)).cash, 10000 - 5 * days(mid, U)); // reserved
    const take = await order(db, bob, "buy", ASK, 8, "ioc"); // takes Alice's 5 first, then 3 from the house
    assert.equal(take.filled, 8);
    assert.equal((await position(db, alice)).qty, -5);
    assert.equal((await position(db, bob)).qty, 8);
    assert.equal((await summary(db, bob)).cash, 10000 - 5 * days(L, mid) - 3 * days(L, ASK));
    const fills = await asUser(db, bob, "select price::text as price, qty from fills order by id");
    assert.deepEqual(fills, [{ price: mid, qty: 5 }, { price: ASK, qty: 3 }]);
  });

  test("price improvement: a buy limit above the ask fills at the ask and refunds the difference", async () => {
    await order(db, alice, "buy", "2027-09-01", 2);
    assert.equal((await summary(db, alice)).cash, 10000 - 2 * days(L, ASK));
  });

  test("not enough cash is rejected; closing needs no cash", async () => {
    await assert.rejects(order(db, alice, "buy", ASK, 50), /Not enough cash/);
    const n = Math.floor(10000 / days(L, ASK)); // spend nearly everything
    await order(db, alice, "buy", ASK, n, "ioc");
    assert.ok((await summary(db, alice)).cash < days(BID, U));
    const r = await order(db, alice, "sell", BID, n, "ioc"); // still allowed: it only closes
    assert.equal(r.filled, n);
  });

  test("no self-trades", async () => {
    await order(db, alice, "sell", "2027-07-01", 2);
    const r = await order(db, alice, "buy", "2027-07-01", 2);
    assert.equal(r.filled, 0);
  });

  test("IOC remainder is cancelled; GTC rests; cancel releases cash", async () => {
    const ioc = await order(db, alice, "buy", "2027-07-01", 3, "ioc"); // nothing offered that low
    assert.equal(ioc.status, "cancelled");
    assert.equal((await summary(db, alice)).cash, 10000);
    const gtc = await order(db, alice, "buy", "2027-07-01", 3);
    assert.equal(gtc.status, "open");
    assert.equal((await summary(db, alice)).cash, 10000 - 3 * days(L, "2027-07-01"));
    assert.equal((await summary(db, alice)).equity, 10000); // reserved cash still counts
    await asUser(db, alice, "select cancel_order($1)", [gtc.order_id]);
    assert.equal((await summary(db, alice)).cash, 10000);
    await assert.rejects(asUser(db, bob, "select cancel_order($1)", [gtc.order_id]), /not found/);
  });

  test("a new house quote fills resting orders that cross it", async () => {
    await order(db, alice, "buy", "2027-07-05", 4); // below today's ask: rests
    await sync(db, [contract({ buy: "2027-07-03", sell: "2027-06-15", marked_on: "2026-12-06" })], "2026-12-06");
    assert.equal((await position(db, alice)).qty, 4);
    const f = await asUser(db, alice, "select price::text as price from fills");
    assert.equal(f[0].price, "2027-07-05"); // the house is the taker, so it fills at Alice's resting price
  });

  test("bad input is rejected", async () => {
    await assert.rejects(order(db, alice, "buy", "2028-06-01", 1), /between/);
    await assert.rejects(order(db, alice, "hold", ASK, 1), /buy or sell/);
    await assert.rejects(order(db, alice, "buy", ASK, 0), /Quantity/);
    await assert.rejects(order(db, alice, "buy", ASK, 1001), /Quantity/);
    await sync(db, [contract({ tradeable: false })]);
    await assert.rejects(order(db, alice, "buy", ASK, 1), /paused/);
  });
});

describe("settlement", () => {
  test("pays longs (S - L) and shorts (U - S); cancels orders; zero-sum between users", async () => {
    const px = "2027-07-01";
    await order(db, alice, "sell", px, 5);
    await order(db, bob, "buy", px, 5);
    await order(db, bob, "buy", "2027-01-10", 2); // resting, reserved
    const S = "2027-03-03";
    await sync(db, [contract({ status: "settled", tradeable: false, settlement_date: S, settled_on: "2027-03-04", settlement_reason: "event_resolved" })], "2027-03-04");
    const a = await summary(db, alice), b = await summary(db, bob);
    assert.equal(b.pnl, 5 * (days(L, S) - days(L, px))); // bet later, it came earlier: loses
    assert.equal(a.pnl, -b.pnl);
    assert.equal(a.cash + b.cash, 20000);
    assert.equal(a.reserved + b.reserved, 0);
    assert.deepEqual(await book(db), []);
    assert.equal((await position(db, bob)).qty, 0);
    await assert.rejects(order(db, bob, "buy", px, 1), /paused/);
  });

  test("a reviewed settlement date pays the difference", async () => {
    await order(db, alice, "buy", ASK, 2, "ioc");
    const settled = (S) => contract({ status: "settled", tradeable: false, settlement_date: S, settled_on: "2027-03-04", settlement_reason: "event_resolved" });
    await sync(db, [settled("2027-03-03")], "2027-03-04");
    const before = (await summary(db, alice)).cash;
    await sync(db, [{ ...settled("2027-02-01"), settlement_reason: "event_date_reviewed" }], "2027-03-05");
    assert.equal((await summary(db, alice)).cash, before - 2 * days("2027-02-01", "2027-03-03"));
  });

  test("cap reached settles at U", async () => {
    await order(db, alice, "sell", BID, 3, "ioc");
    await sync(db, [contract({ status: "settled", tradeable: false, settlement_date: U, settled_on: U, settlement_reason: "cap_reached" })], U);
    assert.equal((await summary(db, alice)).pnl, -3 * days(BID, U)); // short pays (U - S) = 0
  });
});

describe("security", () => {
  test("users see only their own rows", async () => {
    await order(db, alice, "buy", "2027-07-01", 3);
    assert.equal((await asUser(db, bob, "select * from orders")).length, 0);
    assert.equal((await asUser(db, bob, "select * from accounts")).length, 1);
    assert.equal((await asUser(db, bob, "select * from positions")).length, 0);
    assert.equal((await asAnon(db, "select * from accounts")).length, 0);
  });

  test("clients cannot write directly or call service functions", async () => {
    await assert.rejects(asUser(db, alice, "update accounts set cash = 1e9"), /permission denied/);
    await assert.rejects(asUser(db, alice, `insert into orders (user_id, symbol, side, price, qty, remaining) values ('${alice}', '${SYM}', 'buy', '${ASK}', 1, 1)`), /permission denied/);
    await assert.rejects(asUser(db, alice, "select daily_sync('{}'::jsonb)"), /permission denied/);
    await assert.rejects(asUser(db, alice, `select _settle('${SYM}', '${L}', 'x', '${L}')`), /permission denied/);
    await assert.rejects(asAnon(db, `select place_order('${SYM}', 'buy', '${ASK}'::date, 1, 'gtc')`), /permission denied/);
    await assert.rejects(asAnon(db, "select * from account_equity"), /permission denied/);
  });

  test("public views expose no user ids or emails", async () => {
    await order(db, alice, "buy", ASK, 1, "ioc");
    const lb = await asAnon(db, "select * from leaderboard");
    assert.equal(lb.length, 1);
    assert.deepEqual(Object.keys(lb[0]).sort(), ["display_name", "equity", "n_fills", "pnl", "rank"]);
    const fills = await asAnon(db, "select * from recent_fills");
    assert.deepEqual(Object.keys(fills[0]).sort(), ["created_at", "id", "price", "qty", "symbol", "taker_side"]);
    assert.equal((await asAnon(db, "select * from contracts")).length, 1);
  });
});
