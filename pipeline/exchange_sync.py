"""Push today's paper contracts to the exchange (Supabase), after the daily build.

    SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... python -m pipeline.exchange_sync

Calls the `daily_sync` database function (supabase/migrations), which lists new
contracts, replaces the house quotes with the day's bid/ask, settles contracts
and snapshots every account's equity. Without the two environment variables it
does nothing, so the daily job works before the exchange is set up.

The service-role key is a secret: keep it in GitHub Actions secrets, never in the repo.
"""
from __future__ import annotations

import json
import os
import sys
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
HOUSE_SIZE = 50  # contracts the house offers on each side per day
USER_AGENT = "implied-dates-bot/0.1"


def payload(data_dir: Path) -> dict:
    current = json.loads((data_dir / "current.json").read_text())
    names = {e["id"]: e["name"] for e in current["events"]}
    contracts = json.loads((data_dir / "contracts.json").read_text())
    return {
        "today": current["today"],
        "house_size": HOUSE_SIZE,
        "contracts": [dict(c, event_name=names.get(c["event_id"], c["event_id"])) for c in contracts],
    }


def push(url: str, key: str, body: dict, timeout: float = 60) -> dict:
    req = urllib.request.Request(
        f"{url.rstrip('/')}/rest/v1/rpc/daily_sync",
        data=json.dumps({"payload": body}).encode(),
        method="POST",
        headers={"apikey": key, "Authorization": f"Bearer {key}", "Content-Type": "application/json",
                 "User-Agent": USER_AGENT},
    )
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return json.loads(resp.read() or b"null")


def main(argv: list[str] | None = None) -> int:
    url, key = os.environ.get("SUPABASE_URL"), os.environ.get("SUPABASE_SERVICE_ROLE_KEY")
    if not url or not key:
        print("exchange not configured (SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY unset); skipping")
        return 0
    body = payload(ROOT / "data")
    try:
        result = push(url, key, body)
    except urllib.error.HTTPError as e:
        print(f"daily_sync failed: HTTP {e.code} {e.read().decode(errors='replace')[:500]}", file=sys.stderr)
        return 1
    print(f"synced {len(body['contracts'])} contracts for {body['today']}: {result}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
