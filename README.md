# espurr

A web-based, mobile-friendly interface for AI CLI tools. Run it on a spare machine and access it remotely over your network.

## What it does

Espurr provides a chat-style web UI for interacting with locally installed AI CLI tools.

- Chat from desktop or mobile
- Run multiple sessions side by side
- Bring your own network and access model

## Quick Start

``` 
npx espurr@latest
```

Then access it at `http://<host-or-ip>:16770`.

## Development

```
make dev    # Run API (:16770) + UI (:5173) concurrently
make check  # Lint, format, and build both projects
make kill   # Kill dev server processes
```

See [CLAUDE.md](./CLAUDE.md) for detailed implementation and development reference.
