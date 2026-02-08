# Espurr Vision (WIP)

> Offload the mundane effectively, so you can focus on what matters passionately.

Espurr is a web-based AI CLI orchestrator for software engineers who work across multiple projects simultaneously. It wraps locally-installed AI CLI tools (Claude Code, Codex, Gemini, OpenCode, Kimi, and others) into a single browser tab — replacing the chaos of multiple IDEs, terminals, and screens with one interface that is good enough for AI supervision.

Because it is a web app, it naturally works from any device over the network. You can supervise your AI swarm from your phone on the couch — but that is a bonus, not the point.

---

## Why Espurr Exists

In the applied AI era, a software engineer delegates work to multiple AI agents across multiple projects every day. A coding project, a library, a social media automation, a blog — each one demands its own IDE, its own terminals, its own CLI sessions.

The result is context-switching hell: five macOS screens, constant Cmd+Tab, cognitive energy drained by navigation instead of thinking.

Espurr exists to make that context switching less painful. One tab. All your projects. All your AI agents. Switch between them in seconds, not screens.

---

## What Espurr Is

Espurr is where you let AI do the driving. You supervise, steer, and intervene — but AI does the work.

It handles the secondary workload: toy projects, less critical projects, vibe coding, quick research. The stuff you would delegate to AI anyway. By offloading that work to Espurr, your IDE (JetBrains, VS Code, etc.) stays fully dedicated to the primary project — the one where you want to write every line of code yourself.

Every feature in Espurr only needs to be **good enough for AI supervision**. The chat interface, the file viewer, the terminal, the git diff viewer — none of them need to be best-in-class. They need to be good enough to let you see what AI did, make a quick correction, and move on.

## What Espurr Is Not

- **Not an IDE replacement.** Espurr does not compete with JetBrains or VS Code. It complements them.
- **Not a chat UI.** Espurr is not another ChatGPT or Claude.ai. It wraps CLI tools that run on your machine and have full filesystem access.
- **Not an AI API client.** Espurr never calls AI APIs directly. It spawns and manages CLI processes. The CLI is the AI. Espurr is the window into it.
- **Not a multi-user platform.** Espurr is designed for the person who owns the computer. No other user should ever use your Espurr instance. There is no authentication, no permissions, no sharing — by design.

---

## Core Principles

These principles are non-negotiable. Every feature, design decision, line of code, and test case must be justifiable against them. If it does not align, it is a no-go.

### 1. A project is a directory

There is no "project" entity in Espurr. A project is a directory on the filesystem. Creating a session in a new directory is how a project appears. The directory already contains everything the CLIs need — `CLAUDE.md`, `.claude/` skills, config files, source code. Espurr inherits all of it by pointing at the path.

No project creation flow. No import. No configuration. Just a directory path.

### 2. A session is a conversation

A session is a long-lived conversation between the user and a CLI tool, scoped to a directory. That is all it is. Sessions are the only entity users explicitly create.

Sessions are named by their first message, or "Untitled" if none. They carry a status (running, idle, completed, error) and a last-activity timestamp. They persist across restarts.

### 3. Tools are scoped to the directory, not the session

Git changes, terminal, file explorer, file editor, browser — these all reflect the state of the **directory**. Switching between sessions that share the same directory does not change what these tools show. The session owns the conversation. The directory owns everything else.

### 4. Each CLI is its own universe

Espurr does not normalize CLI output into a common format. Each CLI has its own output structure, its own semantics, its own quirks. One CLI's "tool call" is not the same as another's "thinking block."

Each CLI gets its own dedicated parser and its own rendering logic. Some components may visually resemble each other across CLIs, but nothing is actually shared or forced into a common schema. The API pipes raw CLI output — the UI interprets it.

Espurr is a faithful window into each CLI, not an abstraction that flattens them.

### 5. The API is a dumb pipe

The API's job is to spawn CLI processes, pipe user input to stdin, and stream raw stdout lines to the client. It does not parse, normalize, or interpret CLI output. It stores history as raw output — replayable with full fidelity.

This keeps the API simple, stable, and decoupled from CLI-specific changes. The UI is the smart layer that knows how to render each CLI's output.

### 6. Single user, single machine

Espurr is designed for one person: the owner of the computer it runs on. There is no authentication system, no user model, no permissions, no roles, no sharing. The API trusts every request implicitly. Access control is handled externally (VPN, private network, Tailscale, etc.).

### 7. Start simple, evolve when it breaks

Flat files over databases. npm package over native app. Simple over clever. Do not solve problems that do not exist yet. When a real constraint emerges from actual usage, address it then — not before.

---

## Product Scope

### Now

Multi-project, multi-CLI chat orchestration. Multiple concurrent sessions across different directories, with different CLI tools, manageable from a single browser tab. Session listing grouped by directory, smart defaults for fast session creation, real-time streaming of CLI output.

### Next

Directory-scoped tools that support AI supervision without leaving Espurr:
- **Git diff viewer** — review what AI changed, accept or reject
- **Terminal** — run quick commands to verify, test, check logs
- **File explorer and editor** — browse and make small edits, good enough for supervision
- **In-app browser** — check the result of what AI built

### Later

- Remote access patterns (already works via Tailscale, formalize the experience)
- MCP and skill integration for task automation beyond coding
- SaaS layer where each user gets their own isolated instance

---

## The Litmus Test

Before building any feature, ask:

1. **Does this help a software engineer manage multiple AI agents across multiple projects with less friction?** If no — do not build it.
2. **Does this need to be best-in-class, or good enough for AI supervision?** If the answer is best-in-class — reconsider. Espurr is not an IDE.
3. **Is this scoped correctly?** Conversations belong to sessions. Everything else belongs to the directory.
4. **Does this respect the CLI?** Espurr wraps CLIs faithfully. It does not replace them, reinterpret them, or abstract them away.
5. **Is this for the owner of the machine?** If it requires multi-user concepts — it does not belong here.
