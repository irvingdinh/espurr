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

### 6.1 SSE live output

```bash
# Terminal 1: connect SSE (stays open)
curl -N http://localhost:16770/api/sessions/<id>/stream

# Terminal 2: send message
curl -s -X POST http://localhost:16770/api/sessions/<id>/message \
  -H 'Content-Type: application/json' \
  -d '{"message":"what is 2+2?"}'
```

**Expected (Terminal 1):**
```
event: output
data: {"type":"system","subtype":"init",...}

event: output
data: {"type":"assistant","content":[...]}

event: status
data: {"status":"idle"}
```

### 6.2 SSE reconnect — history replay

```bash
# Disconnect Terminal 1, then reconnect
curl -N http://localhost:16770/api/sessions/<id>/stream
```

**Expected:** replays all previous output lines from `history.jsonl`, then waits for live events

### 6.3 SSE — unknown session

```bash
curl -s -w "\n%{http_code}" http://localhost:16770/api/sessions/nonexistent/stream
```

**Expected:** `404`

---

## Step 7: Global SSE stream

### 7.1 Global events during session lifecycle

```bash
# Terminal 1: connect global SSE
curl -N http://localhost:16770/api/events

# Terminal 2: create + message
curl -s -X POST http://localhost:16770/api/sessions \
  -H 'Content-Type: application/json' \
  -d '{"cliType":"claude","workingDirectory":"/tmp"}'
# note the id

curl -s -X POST http://localhost:16770/api/sessions/<id>/message \
  -H 'Content-Type: application/json' \
  -d '{"message":"say hello"}'
```

**Expected (Terminal 1):**
```
event: session_status
data: {"sessionId":"...","status":"running"}

event: session_activity
data: {"sessionId":"..."}

event: session_status
data: {"sessionId":"...","status":"idle"}
```

---

## Step 8: CLI availability detection

### 8.1 List available CLIs

```bash
curl -s -w "\n%{http_code}" http://localhost:16770/api/clis
```

**Expected:** `200` — `[{"type":"claude","available":true},{"type":"codex","available":...}]`

### 8.2 Create session with unavailable CLI

```bash
curl -s -w "\n%{http_code}" -X POST http://localhost:16770/api/sessions \
  -H 'Content-Type: application/json' \
  -d '{"cliType":"gemini","workingDirectory":"/tmp"}'
```

**Expected:** `400` — CLI not available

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
