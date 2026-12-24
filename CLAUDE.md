# PointPal: Claude Code

@AGENTS.md

`AGENTS.md` is the shared source of truth for every coding agent. Make shared rule changes there and keep this file limited to Claude Code specifics.

- On Windows PowerShell, use `npm.cmd` and run package scripts from `backend/` or `frontend/`.
- Take milestone status from the module tracker in `docs/development/` and the working tree, not from a handover or conversation summary.
- Never read or print `backend/.env`. Use `backend/.env.example` for setting names.
