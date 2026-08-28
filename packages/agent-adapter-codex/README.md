# @monad/agent-adapter-codex

The Codex implementation of the agent adapter contract. It detects Codex CLI/Codex.app, builds authentication and app-server launches, drives the JSON-RPC session, normalizes provider events, supports approval resolution, steering, interruption, resume, and live-session lifecycle operations.

It depends only on the neutral protocol and runtime packages; Monad-specific projections and UI remain outside this package.
