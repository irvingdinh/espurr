# Espurr — Manual Test Plan (API)

> All tests use `curl` against a running dev server (`pnpm run start:dev` from `/api`, default port 16770).
> Replace `<id>` with the actual session ID returned from create.

---

## Step 5: REST Controllers (create, message, stop, list)

### 5.1 Create session

```bash
curl -s -w "\n%{http_code}" -X POST http://localhost:16770/api/sessions \
  -H 'Content-Type: application/json' \
  -d '{"cliType":"claude","workingDirectory":"/tmp"}'
```

**Expected:** `201` — body `{"id":"<uuid>"}`

### 5.2 Create session — missing fields (validation)

```bash
curl -s -w "\n%{http_code}" -X POST http://localhost:16770/api/sessions \
  -H 'Content-Type: application/json' \
  -d '{}'
```

**Expected:** `400` — validation error listing missing `cliType` and `workingDirectory`

### 5.3 Create session — invalid cliType (validation)

```bash
curl -s -w "\n%{http_code}" -X POST http://localhost:16770/api/sessions \
  -H 'Content-Type: application/json' \
  -d '{"cliType":"invalid","workingDirectory":"/tmp"}'
```

**Expected:** `400` — validation error for invalid enum value

### 5.4 Send message (spawns CLI)

```bash
curl -s -w "\n%{http_code}" -X POST http://localhost:16770/api/sessions/<id>/message \
  -H 'Content-Type: application/json' \
  -d '{"message":"say hello"}'
```

**Expected:** `202` — accepted, CLI is processing. Output flows through SSE.

### 5.5 Send message — session busy

```bash
# Immediately after 5.4 (while CLI is still running):
curl -s -w "\n%{http_code}" -X POST http://localhost:16770/api/sessions/<id>/message \
  -H 'Content-Type: application/json' \
  -d '{"message":"another message"}'
```

**Expected:** `400` — `"Session is busy — wait for the current turn to finish"`

### 5.6 Send message — missing body

```bash
curl -s -w "\n%{http_code}" -X POST http://localhost:16770/api/sessions/<id>/message \
  -H 'Content-Type: application/json' \
  -d '{}'
```

**Expected:** `400` — validation error for missing `message`

### 5.7 Send message — unknown session

```bash
curl -s -w "\n%{http_code}" -X POST http://localhost:16770/api/sessions/nonexistent/message \
  -H 'Content-Type: application/json' \
  -d '{"message":"hello"}'
```

**Expected:** `404`

### 5.8 List sessions

```bash
curl -s -w "\n%{http_code}" http://localhost:16770/api/sessions
```

**Expected:** `200` — array of session objects `[{id, status, cliType, workingDirectory, cliId, firstMessage, createdAt}]`

### 5.9 Stop session

```bash
curl -s -w "\n%{http_code}" -X POST http://localhost:16770/api/sessions/<id>/stop
```

**Expected:** `200`

### 5.10 Stop session — unknown session

```bash
curl -s -w "\n%{http_code}" -X POST http://localhost:16770/api/sessions/nonexistent/stop
```

**Expected:** `404`

### 5.11 List sessions — verify stopped

```bash
curl -s -w "\n%{http_code}" http://localhost:16770/api/sessions
```

**Expected:** `200` — session from 5.1 has `"status":"completed"`

---

## Step 6: Per-session SSE stream

> Run these tests for both `claude` and `codex` CLI types.

### 6.1 SSE live output (first message)

```bash
# 1. Create session
SESSION_ID=$(curl -s -X POST http://localhost:16770/api/sessions \
  -H 'Content-Type: application/json' \
  -d '{"cliType":"claude","workingDirectory":"/tmp"}' | python3 -c "import sys,json; print(json.load(sys.stdin)['id'])")

# 2. Connect SSE in background
curl -s -N http://localhost:16770/api/sessions/$SESSION_ID/stream > /tmp/sse_out.txt &
SSE_PID=$!
sleep 1

# 3. Send message
curl -s -X POST http://localhost:16770/api/sessions/$SESSION_ID/message \
  -H 'Content-Type: application/json' \
  -d '{"message":"Respond with only the text: hello world. Nothing else."}'

# 4. Wait for CLI to finish, then inspect
sleep 15 && cat /tmp/sse_out.txt && kill $SSE_PID
```

**Expected:** SSE output contains in order:
- `event: session.stdin` with `{"type":"user","message":"..."}`
- `event: session.stdout` with init event, streaming deltas, result
- `event: session.status_updated` with `{"status":"idle","exitCode":0}`

### 6.2 SSE reconnect — history replay + resume

```bash
# 1. Reconnect SSE (replays history from 6.1)
curl -s -N http://localhost:16770/api/sessions/$SESSION_ID/stream > /tmp/sse_out2.txt &
SSE_PID=$!
sleep 2

# 2. Send follow-up message (triggers --resume)
curl -s -X POST http://localhost:16770/api/sessions/$SESSION_ID/message \
  -H 'Content-Type: application/json' \
  -d '{"message":"Respond with only the text: goodbye world. Nothing else."}'

# 3. Wait, then inspect
sleep 15 && cat /tmp/sse_out2.txt && kill $SSE_PID
```

**Expected:** output starts with full history replay from first turn, followed by new live `session.stdin` + `session.stdout` events for the resume turn, ending with `session.status_updated`.

### 6.3 SSE — unknown session

```bash
curl -s -w "\n%{http_code}" http://localhost:16770/api/sessions/nonexistent/stream
```

**Expected:** `404`

### 6.4 Repeat 6.1–6.2 with Codex

Repeat tests 6.1 and 6.2 using `"cliType":"codex"` instead of `"claude"`.

---

## Step 7: Global SSE stream

### 7.1 Global events during session lifecycle

```bash
# 1. Create session
SESSION_ID=$(curl -s -X POST http://localhost:16770/api/sessions \
  -H 'Content-Type: application/json' \
  -d '{"cliType":"claude","workingDirectory":"/tmp"}' | python3 -c "import sys,json; print(json.load(sys.stdin)['id'])")

# 2. Connect global SSE in background
curl -s -N http://localhost:16770/api/events > /tmp/global_sse_out.txt &
GLOBAL_SSE_PID=$!
sleep 1

# 3. Send message (spawns CLI, triggers status changes)
curl -s -X POST http://localhost:16770/api/sessions/$SESSION_ID/message \
  -H 'Content-Type: application/json' \
  -d '{"message":"Respond with only the text: hello world. Nothing else."}'

# 4. Wait for CLI to finish, then inspect
sleep 15 && cat /tmp/global_sse_out.txt && kill $GLOBAL_SSE_PID
```

**Expected:** SSE output contains:
- `event: session.status_updated` with `{"sessionId":"...","status":"running"}`
- `event: session.status_updated` with `{"sessionId":"...","status":"idle","exitCode":0}`

---

## Step 8: CLI availability detection

### Case A: Happy path in normal environment (all CLIs available)

Assumption for this case: your normal shell `PATH` includes both `claude` and `codex`.

```bash
# 1. Start API normally (port 16770)
cd api
pnpm run start
```

In another terminal:

```bash
# 2. Verify both binaries exist on PATH
which claude
which codex

# 3. Check detection endpoint
curl -s -w "\n%{http_code}\n" http://localhost:16770/api/clis
```

**Expected:**
- HTTP `200`
- Response includes both CLI entries
- Both entries have `available: true`
- Both entries have non-empty `version` strings (from `<bin> --version`)

Example:
`[{"type":"claude","available":true,"version":"2.x.x ..."},{"type":"codex","available":true,"version":"codex-cli x.y.z"}]`

```bash
# 4. Verify create session succeeds for each available CLI
curl -s -w "\n%{http_code}\n" -X POST http://localhost:16770/api/sessions \
  -H 'Content-Type: application/json' \
  -d '{"cliType":"claude","workingDirectory":"/tmp"}'

curl -s -w "\n%{http_code}\n" -X POST http://localhost:16770/api/sessions \
  -H 'Content-Type: application/json' \
  -d '{"cliType":"codex","workingDirectory":"/tmp"}'
```

**Expected:** both return `201` with body `{"id":"..."}`.

### Case B: Forced unavailable CLIs using modified PATH (second server)

Keep the normal server running on `:16770`. Start a second API instance with a restricted `PATH` on `:16771`.

```bash
# 1. Start second server with PATH that excludes claude/codex
#    and use a different port to avoid conflicts
#    (use local nest binary directly so pnpm does not need to be on PATH)
cd api
HOST=127.0.0.1 \
PORT=16771 \
PATH="/opt/homebrew/bin:/usr/bin:/bin:/usr/sbin:/sbin" \
./node_modules/.bin/nest start
```

In another terminal:

```bash
# 2. Verify unavailable detection on second server
curl -s -w "\n%{http_code}\n" http://localhost:16771/api/clis
```

**Expected:**
- HTTP `200`
- Both CLIs return `available: false`
- Both versions are `null`

Example:
`[{"type":"claude","available":false,"version":null},{"type":"codex","available":false,"version":null}]`

```bash
# 3. Verify session creation is rejected when CLI is unavailable
curl -s -w "\n%{http_code}\n" -X POST http://localhost:16771/api/sessions \
  -H 'Content-Type: application/json' \
  -d '{"cliType":"claude","workingDirectory":"/tmp"}'
```

**Expected:**
- HTTP `400`
- Body contains `"CLI not available: claude"` (same behavior for `codex`)

---

## Step 9: Session boot-time hydration

> These tests verify that sessions persisted to disk (`~/.espurr/sessions/*/session.json`) are loaded back into memory when the API server restarts.
>
> **Test strategy:** Use a dedicated `ESPURR_DATA_DIR` so tests are isolated from real data. Start a server, create sessions and drive them to known states, kill the server, restart it, then verify all sessions reappear with correct metadata and replayable history.
>
> All tests below use port `16772` to avoid conflicts with a running dev server.

### Setup — start server with isolated data dir

```bash
# Create isolated data dir for these tests
export TEST_DATA_DIR=$(mktemp -d /tmp/espurr-hydration-test.XXXXXX)
echo "Test data dir: $TEST_DATA_DIR"

# Start server in background with isolated data dir
cd api
ESPURR_DATA_DIR=$TEST_DATA_DIR PORT=16772 pnpm run start &
SERVER_PID=$!

# Wait for server to be ready
for i in $(seq 1 20); do
  curl -s http://localhost:16772/api/clis > /dev/null 2>&1 && break
  sleep 0.5
done
echo "Server PID: $SERVER_PID"
```

### 9.1 Seed sessions in various states before restart

```bash
# --- Session A: completed lifecycle (create → message → wait for idle → stop) ---

SESSION_A=$(curl -s -X POST http://localhost:16772/api/sessions \
  -H 'Content-Type: application/json' \
  -d '{"cliType":"claude","workingDirectory":"/tmp"}' | python3 -c "import sys,json; print(json.load(sys.stdin)['id'])")
echo "Session A (will be completed): $SESSION_A"

curl -s -X POST http://localhost:16772/api/sessions/$SESSION_A/message \
  -H 'Content-Type: application/json' \
  -d '{"message":"Respond with only: hello. Nothing else."}'

# Poll until session finishes (status != running), up to 30s
for i in $(seq 1 30); do
  STATUS=$(curl -s http://localhost:16772/api/sessions | python3 -c "
import sys,json
sessions = json.load(sys.stdin)
s = next((s for s in sessions if s['id'] == '$SESSION_A'), None)
print(s['status'] if s else 'not_found')")
  [ "$STATUS" != "running" ] && break
  sleep 1
done
echo "Session A status before stop: $STATUS"

curl -s -X POST http://localhost:16772/api/sessions/$SESSION_A/stop
echo "Session A stopped"

# --- Session B: idle (create → message → wait for CLI to finish naturally) ---

SESSION_B=$(curl -s -X POST http://localhost:16772/api/sessions \
  -H 'Content-Type: application/json' \
  -d '{"cliType":"claude","workingDirectory":"/tmp"}' | python3 -c "import sys,json; print(json.load(sys.stdin)['id'])")
echo "Session B (will be idle): $SESSION_B"

curl -s -X POST http://localhost:16772/api/sessions/$SESSION_B/message \
  -H 'Content-Type: application/json' \
  -d '{"message":"Respond with only: world. Nothing else."}'

# Poll until idle
for i in $(seq 1 30); do
  STATUS=$(curl -s http://localhost:16772/api/sessions | python3 -c "
import sys,json
sessions = json.load(sys.stdin)
s = next((s for s in sessions if s['id'] == '$SESSION_B'), None)
print(s['status'] if s else 'not_found')")
  [ "$STATUS" = "idle" ] && break
  sleep 1
done
echo "Session B status: $STATUS"

# --- Session C: idle (never messaged — metadata only) ---

SESSION_C=$(curl -s -X POST http://localhost:16772/api/sessions \
  -H 'Content-Type: application/json' \
  -d '{"cliType":"claude","workingDirectory":"/tmp"}' | python3 -c "import sys,json; print(json.load(sys.stdin)['id'])")
echo "Session C (idle, never messaged): $SESSION_C"
```

**Expected state before restart:**

| Session | Status | cliId | firstMessage | history.jsonl |
|---------|--------|-------|--------------|---------------|
| A | `completed` | non-null | `"Respond with only: hello..."` | has content |
| B | `idle` | non-null | `"Respond with only: world..."` | has content |
| C | `idle` | null | `""` | empty/missing |

```bash
# Verify pre-restart state
echo "=== Pre-restart session list ==="
curl -s http://localhost:16772/api/sessions | python3 -c "
import sys,json
for s in json.load(sys.stdin):
    print(f\"  {s['id']}: status={s['status']}, cliId={s['cliId']}, firstMessage={repr(s['firstMessage'][:40])}\")"

# Verify session.json files exist on disk
echo "=== Files on disk ==="
ls -la $TEST_DATA_DIR/sessions/*/session.json
```

### 9.2 Restart server and verify hydration

```bash
# Kill the server
kill $SERVER_PID
wait $SERVER_PID 2>/dev/null
echo "Server killed"

# Verify server is down
curl -s -w "%{http_code}" http://localhost:16772/api/sessions 2>/dev/null || echo " (connection refused — good)"

# Restart server with same data dir
cd api
ESPURR_DATA_DIR=$TEST_DATA_DIR PORT=16772 pnpm run start &
SERVER_PID=$!

# Wait for server to be ready
for i in $(seq 1 20); do
  curl -s http://localhost:16772/api/clis > /dev/null 2>&1 && break
  sleep 0.5
done
echo "Server restarted (PID: $SERVER_PID)"
```

### 9.3 List sessions — all three sessions hydrated

```bash
curl -s -w "\n%{http_code}" http://localhost:16772/api/sessions | python3 -c "
import sys,json
lines = sys.stdin.read().strip().split('\n')
http_code = lines[-1]
sessions = json.loads(lines[0])
print(f'HTTP {http_code}, {len(sessions)} session(s) returned')
for s in sessions:
    print(f\"  {s['id']}: status={s['status']}, cliType={s['cliType']}, cliId={s['cliId']}, firstMessage={repr(s['firstMessage'][:40])}\")"
```

**Expected:** `200` — all 3 sessions returned:

| Session | Status | Notes |
|---------|--------|-------|
| A (`$SESSION_A`) | `completed` | Was stopped before restart — stays `completed` |
| B (`$SESSION_B`) | `idle` | Finished naturally — stays `idle` |
| C (`$SESSION_C`) | `idle` | Never messaged — stays `idle` |

### 9.4 Verify session metadata preserved

```bash
# Session A — check all fields survived hydration
echo "=== Session A ==="
curl -s http://localhost:16772/api/sessions | python3 -c "
import sys,json
sessions = json.load(sys.stdin)
s = next((s for s in sessions if s['id'] == '$SESSION_A'), None)
assert s, 'Session A not found'
assert s['status'] == 'completed', f\"expected completed, got {s['status']}\"
assert s['cliType'] == 'claude', f\"expected claude, got {s['cliType']}\"
assert s['workingDirectory'] == '/tmp', f\"expected /tmp, got {s['workingDirectory']}\"
assert s['cliId'] is not None, 'cliId should not be null'
assert s['firstMessage'] != '', 'firstMessage should not be empty'
assert s['createdAt'] is not None, 'createdAt should not be null'
print('PASS — all fields correct')
print(json.dumps(s, indent=2))"

# Session C — metadata-only session
echo "=== Session C ==="
curl -s http://localhost:16772/api/sessions | python3 -c "
import sys,json
sessions = json.load(sys.stdin)
s = next((s for s in sessions if s['id'] == '$SESSION_C'), None)
assert s, 'Session C not found'
assert s['status'] == 'idle', f\"expected idle, got {s['status']}\"
assert s['cliId'] is None, f\"cliId should be null, got {s['cliId']}\"
assert s['firstMessage'] == '', f\"firstMessage should be empty, got {repr(s['firstMessage'])}\"
print('PASS — metadata-only session hydrated correctly')
print(json.dumps(s, indent=2))"
```

**Expected:** Both assertions pass. All fields round-trip through `session.json` correctly.

### 9.5 SSE history replay on hydrated session

```bash
# Connect SSE to Session A (completed, has history) — should replay full history
curl -s -N http://localhost:16772/api/sessions/$SESSION_A/stream > /tmp/hydration_sse_a.txt &
SSE_PID=$!
sleep 3
kill $SSE_PID 2>/dev/null

echo "=== Session A SSE replay ==="
# Verify we got history events
python3 -c "
import sys
content = open('/tmp/hydration_sse_a.txt').read()
lines = [l for l in content.split('\n') if l.startswith('event:')]
stdin_count = sum(1 for l in lines if 'session.stdin' in l)
stdout_count = sum(1 for l in lines if 'session.stdout' in l)
print(f'  session.stdin events: {stdin_count}')
print(f'  session.stdout events: {stdout_count}')
assert stdin_count >= 1, 'Expected at least 1 stdin event (user message)'
assert stdout_count >= 1, 'Expected at least 1 stdout event (CLI output)'
print('PASS — history replayed from disk')
"
```

**Expected:** SSE stream replays the full conversation history (stdin + stdout events) from `history.jsonl`.

### 9.6 SSE on metadata-only session (no history)

```bash
# Connect SSE to Session C (never messaged, no history.jsonl)
curl -s -N http://localhost:16772/api/sessions/$SESSION_C/stream > /tmp/hydration_sse_c.txt &
SSE_PID=$!
sleep 2
kill $SSE_PID 2>/dev/null

echo "=== Session C SSE (no history) ==="
python3 -c "
content = open('/tmp/hydration_sse_c.txt').read().strip()
# Should be empty or contain only status event — no history to replay
data_lines = [l for l in content.split('\n') if l.startswith('event: session.std')]
print(f'  stdout/stdin events: {len(data_lines)}')
assert len(data_lines) == 0, f'Expected no history events, got {len(data_lines)}'
print('PASS — no history replayed for unmessaged session')
"
```

**Expected:** No `session.stdin` or `session.stdout` events — session was never messaged.

### 9.7 Hydrated session can accept new messages (resume works)

```bash
# Send a follow-up to Session B (was idle, has cliId from before restart)
# Connect SSE first
curl -s -N http://localhost:16772/api/sessions/$SESSION_B/stream > /tmp/hydration_sse_resume.txt &
SSE_PID=$!
sleep 2

# Send message — should spawn CLI with --resume using the hydrated cliId
curl -s -w "\n%{http_code}" -X POST http://localhost:16772/api/sessions/$SESSION_B/message \
  -H 'Content-Type: application/json' \
  -d '{"message":"Respond with only: resumed. Nothing else."}'
echo ""

# Wait for completion
for i in $(seq 1 30); do
  STATUS=$(curl -s http://localhost:16772/api/sessions | python3 -c "
import sys,json
sessions = json.load(sys.stdin)
s = next((s for s in sessions if s['id'] == '$SESSION_B'), None)
print(s['status'] if s else 'not_found')")
  [ "$STATUS" = "idle" ] && break
  sleep 1
done
kill $SSE_PID 2>/dev/null

echo "=== Resume after hydration ==="
echo "Session B status after resume: $STATUS"
python3 -c "
content = open('/tmp/hydration_sse_resume.txt').read()
lines = [l for l in content.split('\n') if l.startswith('event:')]
stdin_events = [l for l in lines if 'session.stdin' in l]
stdout_events = [l for l in lines if 'session.stdout' in l]
status_events = [l for l in lines if 'session.status_updated' in l]
print(f'  History + live stdin events: {len(stdin_events)}')
print(f'  History + live stdout events: {len(stdout_events)}')
print(f'  Status events: {len(status_events)}')
# Should have history from first turn + new live events
assert len(stdin_events) >= 2, f'Expected >= 2 stdin events (history + new), got {len(stdin_events)}'
assert len(stdout_events) >= 2, f'Expected >= 2 stdout events (history + new), got {len(stdout_events)}'
print('PASS — resume after hydration works')
"
```

**Expected:** `202` — CLI resumes with `--resume` using the hydrated `cliId`. SSE shows history replay from the first turn plus new live events from the resumed turn.

### 9.8 Running session on disk is remapped to completed on hydration

```bash
# Manually write a fake session.json with status "running" to simulate
# a server crash mid-session
FAKE_ID="hydration-test-running"
mkdir -p $TEST_DATA_DIR/sessions/$FAKE_ID
cat > $TEST_DATA_DIR/sessions/$FAKE_ID/session.json << 'ENDJSON'
{
  "id": "hydration-test-running",
  "status": "running",
  "workingDirectory": "/tmp",
  "cliType": "claude",
  "cliId": "fake-cli-id",
  "firstMessage": "test message",
  "createdAt": "2026-01-01T00:00:00.000Z"
}
ENDJSON

# Restart server to pick up the fake session
kill $SERVER_PID
wait $SERVER_PID 2>/dev/null

cd api
ESPURR_DATA_DIR=$TEST_DATA_DIR PORT=16772 pnpm run start &
SERVER_PID=$!
for i in $(seq 1 20); do
  curl -s http://localhost:16772/api/clis > /dev/null 2>&1 && break
  sleep 0.5
done

# Check the fake session — status should be remapped from "running" to "completed"
echo "=== Running → completed remap ==="
curl -s http://localhost:16772/api/sessions | python3 -c "
import sys,json
sessions = json.load(sys.stdin)
s = next((s for s in sessions if s['id'] == 'hydration-test-running'), None)
assert s, 'Fake session not found'
assert s['status'] == 'completed', f\"expected completed (remapped from running), got {s['status']}\"
assert s['cliType'] == 'claude'
assert s['firstMessage'] == 'test message'
print('PASS — running status remapped to completed on hydration')
print(json.dumps(s, indent=2))"
```

**Expected:** The session that was `running` on disk is loaded as `completed` (process no longer exists).

### 9.9 Malformed session.json is skipped gracefully

```bash
# Write an invalid session.json
BAD_ID="hydration-test-bad"
mkdir -p $TEST_DATA_DIR/sessions/$BAD_ID
echo "this is not json" > $TEST_DATA_DIR/sessions/$BAD_ID/session.json

# Write a session dir with no session.json
EMPTY_ID="hydration-test-empty"
mkdir -p $TEST_DATA_DIR/sessions/$EMPTY_ID

# Restart server
kill $SERVER_PID
wait $SERVER_PID 2>/dev/null

cd api
ESPURR_DATA_DIR=$TEST_DATA_DIR PORT=16772 pnpm run start &
SERVER_PID=$!
for i in $(seq 1 20); do
  curl -s http://localhost:16772/api/clis > /dev/null 2>&1 && break
  sleep 0.5
done

# Server should boot without crashing, bad sessions skipped
echo "=== Malformed session handling ==="
curl -s -w "\n%{http_code}" http://localhost:16772/api/sessions | python3 -c "
import sys
lines = sys.stdin.read().strip().split('\n')
http_code = lines[-1]
import json
sessions = json.loads(lines[0])
ids = [s['id'] for s in sessions]
assert 'hydration-test-bad' not in ids, 'Bad session should not be loaded'
assert 'hydration-test-empty' not in ids, 'Empty dir should not be loaded'
print(f'HTTP {http_code}, {len(sessions)} sessions loaded (bad ones skipped)')
print('PASS — server boots cleanly, malformed sessions skipped')
"
```

**Expected:** `200` — server starts without errors. The malformed and missing `session.json` entries are skipped (logged as warnings). Valid sessions still load.

### Cleanup

```bash
kill $SERVER_PID 2>/dev/null
wait $SERVER_PID 2>/dev/null
rm -rf $TEST_DATA_DIR
rm -f /tmp/hydration_sse_a.txt /tmp/hydration_sse_c.txt /tmp/hydration_sse_resume.txt
echo "Cleanup complete"
```
