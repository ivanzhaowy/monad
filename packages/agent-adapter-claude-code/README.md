# @monad/agent-adapter-claude-code

The Claude Code implementation of the agent adapter contract. It detects the CLI, builds authentication and stream-json launches, drives resident sessions, normalizes provider output, and supports input, steering, interruption, and resume.

Claude Code does not currently expose host-mediated approval resolution through this adapter, so that capability is reported as unsupported rather than simulated.
