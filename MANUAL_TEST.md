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

### 9.1 Hydration after restart

```bash
# 1. Start server, create session, send message, let it complete
# 2. Restart server (Ctrl+C, then pnpm run start:dev)

# 3. List sessions — should include session from before restart
curl -s http://localhost:16770/api/sessions
# Expected: includes previous session with status "completed" or "idle"

# 4. Connect SSE to old session — should replay history
curl -N http://localhost:16770/api/sessions/<old-id>/stream
# Expected: replays history.jsonl from previous run
```
