"""The exchange sync builds its payload from data/ and is a no-op when unconfigured."""
import json

from pipeline import exchange_sync


def test_skips_without_credentials(monkeypatch, capsys):
    monkeypatch.delenv("SUPABASE_URL", raising=False)
    monkeypatch.delenv("SUPABASE_SERVICE_ROLE_KEY", raising=False)
    assert exchange_sync.main([]) == 0
    assert "skipping" in capsys.readouterr().out


def test_payload_matches_the_database_function(tmp_path):
    (tmp_path / "current.json").write_text(json.dumps({"today": "2026-12-05", "events": [{"id": "openai-ipo", "name": "OpenAI IPO"}]}))
    (tmp_path / "contracts.json").write_text(json.dumps([{
        "symbol": "OPENAI-IPO-27SEP30", "event_id": "openai-ipo", "cap": "2027-09-30", "listed_on": "2026-12-05",
        "status": "open", "tradeable": True, "mark": "2027-07-29", "buy": "2027-08-04", "sell": "2027-07-22",
        "marked_on": "2026-12-05", "settlement_date": None, "settled_on": None, "settlement_reason": None}]))
    body = exchange_sync.payload(tmp_path)
    assert body["today"] == "2026-12-05" and body["house_size"] == exchange_sync.HOUSE_SIZE
    c = body["contracts"][0]
    # every field daily_sync reads (jsonb_to_recordset in the migration)
    for key in ("symbol", "event_id", "event_name", "listed_on", "cap", "status", "tradeable", "mark", "buy", "sell",
                "marked_on", "settlement_date", "settled_on", "settlement_reason"):
        assert key in c, key
    assert c["event_name"] == "OpenAI IPO"


def test_sends_no_personal_data(monkeypatch):
    sent = {}

    class Resp:
        def __enter__(self): return self
        def __exit__(self, *a): return False
        def read(self): return b'{"contracts": 1}'

    def fake_urlopen(req, timeout):
        sent["url"], sent["headers"], sent["body"] = req.full_url, dict(req.header_items()), req.data
        return Resp()

    monkeypatch.setattr(exchange_sync.urllib.request, "urlopen", fake_urlopen)
    assert exchange_sync.push("https://example.supabase.co/", "k", {"today": "2026-12-05"}) == {"contracts": 1}
    assert sent["url"] == "https://example.supabase.co/rest/v1/rpc/daily_sync"
    assert sent["headers"]["User-agent"] == "implied-dates-bot/0.1"
    assert json.loads(sent["body"]) == {"payload": {"today": "2026-12-05"}}
