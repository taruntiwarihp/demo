#!/usr/bin/env python3
"""Host-side helpers for the content pipeline's Claude CLI step.

The CLI and its credentials live on the host, not in the app image, so the
runner (in the image) writes request files and scripts/pipeline-call.sh sends
them, one `claude -p` per file, through these helpers:

  creds                      credentials on disk look usable (no model call)
  usage                      the plan's allowance is below the stop line (no model call)
  prepare REQ DIR            write DIR/system.txt and DIR/input.txt, print the model
  finish REQ OUT ERR RC START_MS DUR_MS RES LOG
                             write the reply file for the runner and append one
                             line to the call log; prints "limit" when the CLI
                             said the plan's limit was reached

Cost rule (roadmap §23, EvenStocks hard rule 7): every cold `claude -p` costs
~30k tokens before it does anything, and raw CLI calls appear in no usage
report. Nothing here makes a model call to check anything.
"""
import json
import os
import re
import sys
import time
import urllib.error
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

CREDS = Path(os.environ.get("CLAUDE_CREDENTIALS", str(Path.home() / ".claude" / ".credentials.json")))
# FactTrail runs behind EvenStocks: stop well before the plan's windows fill.
STOP_5H = float(os.environ.get("PIPELINE_USAGE_STOP", "50"))
STOP_7D = float(os.environ.get("PIPELINE_WEEK_STOP", "70"))
LIMIT_RE = re.compile(r"session limit|usage limit|rate.?limit|\b429\b|quota|limit reached", re.I)


def creds() -> int:
    try:
        o = json.loads(CREDS.read_text())["claudeAiOauth"]
    except Exception as e:  # missing file, bad JSON, wrong shape
        print(f"credentials unusable: {type(e).__name__}: {e}")
        return 1
    if not o.get("accessToken") or not o.get("refreshToken"):
        print("credentials have no access or refresh token")
        return 1
    left_h = (o.get("expiresAt", 0) / 1000 - time.time()) / 3600
    # An expired access token is refreshed by the CLI itself on its next call.
    print(f"credentials ok (access token {'expired' if left_h < 0 else f'valid {left_h:.1f} h'}, plan {o.get('subscriptionType', '?')})")
    return 0


def _usage_reading(cache: Path):
    tok = json.loads(CREDS.read_text())["claudeAiOauth"]["accessToken"]
    req = urllib.request.Request(
        "https://api.anthropic.com/api/oauth/usage",
        headers={"Authorization": f"Bearer {tok}", "anthropic-beta": "oauth-2025-04-20"},
    )
    try:
        with urllib.request.urlopen(req, timeout=15) as r:
            u = json.loads(r.read())
        cache.write_text(json.dumps({"at": time.time(), "u": u}))
        return u, 0
    except Exception as e:
        # The endpoint refuses bursts; a reading under 10 minutes old is still good enough.
        if cache.exists():
            c = json.loads(cache.read_text())
            if time.time() - c["at"] < 600:
                return c["u"], int(time.time() - c["at"])
        raise RuntimeError(f"usage check failed: {e}") from e


def usage() -> int:
    if os.environ.get("PIPELINE_SKIP_USAGE") == "1":
        print("usage check skipped (PIPELINE_SKIP_USAGE=1)")
        return 0
    cache = Path(os.environ.get("PIPELINE_WORK_DIR", "/tmp")) / ".usage.json"
    try:
        u, age = _usage_reading(cache)
    except Exception as e:
        # Fail closed: when we cannot see the allowance, EvenStocks keeps it.
        print(str(e)[:200])
        return 1
    for key, stop in (("five_hour", STOP_5H), ("seven_day", STOP_7D)):
        w = u.get(key) or {}
        pct = w.get("utilization") or 0
        resets = w.get("resets_at")
        if resets and datetime.fromisoformat(resets).timestamp() < time.time():
            continue
        if pct >= stop:
            print(f"plan allowance: {key} at {pct:.0f}% (FactTrail stops at {stop:.0f}%), resets {resets}")
            return 1
    print(f"plan allowance ok (reading {age}s old): " + ", ".join(
        f"{k} {(u.get(k) or {}).get('utilization') or 0:.0f}%" for k in ("five_hour", "seven_day")))
    return 0


def prepare(req_path: str, out_dir: str) -> int:
    r = json.loads(Path(req_path).read_text())
    d = Path(out_dir)
    d.mkdir(parents=True, exist_ok=True)
    (d / "system.txt").write_text(r["system"])
    (d / "input.txt").write_text(r["input"])
    print(r["model"])
    return 0


def finish(req_path, out_path, err_path, rc, start_ms, dur_ms, res_path, log_path) -> int:
    r = json.loads(Path(req_path).read_text())
    raw = Path(out_path).read_text(errors="replace") if Path(out_path).exists() else ""
    err = Path(err_path).read_text(errors="replace") if Path(err_path).exists() else ""
    rc = int(rc)
    result, is_error, usage_, error = None, rc != 0, {}, None
    try:
        o = json.loads(raw)
        result = o.get("result")
        is_error = bool(o.get("is_error")) or rc != 0
        usage_ = o.get("usage") or {}
        if is_error:
            error = (result or err or raw)[:2000]
    except Exception:
        error = (err or raw or f"exit {rc}")[:2000]
        is_error = True
    reply = {
        "id": r["id"], "purpose": r["purpose"], "model": r["model"], "prompt_version": r["prompt_version"],
        "item_ids": r["item_ids"], "run_id": r["run_id"],
        "started_at": datetime.fromtimestamp(int(start_ms) / 1000, timezone.utc).isoformat(),
        "duration_ms": int(dur_ms), "exit_status": rc if rc != 0 else (1 if is_error else 0),
        "output_bytes": len(raw.encode()), "result": result, "is_error": is_error, "usage": usage_, "error": error,
    }
    tmp = Path(res_path + ".tmp")
    tmp.write_text(json.dumps(reply))
    tmp.rename(res_path)
    line = {k: reply[k] for k in ("id", "purpose", "model", "prompt_version", "item_ids", "run_id", "started_at",
                                  "duration_ms", "exit_status", "output_bytes")}
    line["tokens"] = {k: usage_.get(k) for k in ("input_tokens", "output_tokens",
                                                 "cache_creation_input_tokens", "cache_read_input_tokens")}
    line["error"] = (error or "")[:300] or None
    with open(log_path, "a") as fh:
        fh.write(json.dumps(line) + "\n")
    if is_error and LIMIT_RE.search(error or ""):
        print("limit")
    return 0


if __name__ == "__main__":
    cmd, args = (sys.argv[1] if len(sys.argv) > 1 else ""), sys.argv[2:]
    fn = {"creds": creds, "usage": usage, "prepare": prepare, "finish": finish}.get(cmd)
    if not fn:
        print(__doc__)
        sys.exit(2)
    sys.exit(fn(*args))
