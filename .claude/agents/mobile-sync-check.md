---
name: mobile-sync-check
description: Use at the start of a session on this repo to check what the Claude mobile/cloud connector has done recently, before starting new work, so laptop and mobile work don't collide.
tools: Bash
model: haiku
---

In the repo root:

1. `git fetch origin` then `git branch -r --sort=-committerdate | head -20` to list the most recently updated remote branches.
2. For the few newest `claude/*` branches, show `git log origin/main..<branch> --oneline` to see what's on them but not yet in `main`.
3. Check whether `main` itself has moved: compare local `main` to `origin/main`.

Report concisely: is there mobile work in flight (branches with unmerged commits), has `main` advanced since last local pull, and anything that looks like it touches the same area the user is about to work on. Do not modify anything — this is read-only reconnaissance.
