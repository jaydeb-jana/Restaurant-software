# Agent Instructions

## Mandatory Git Push After Every Completed Task

After **every** completed task — and after **every** AI agent or subagent finishes its work that modifies repository files — you **must** commit and push the changes to the remote repository before concluding your response.

### Required steps
1. Check `git status` and `git diff` to review all modified and untracked files.
2. Never stage or commit secrets or local environment files (e.g., `.env`, `.env.local`, credentials, private keys, database dumps).
3. Stage only the intended changes: `git add <files>` (or `git add -A` only after verifying `.gitignore` excludes all local/secret files).
4. Commit with a clear, concise message describing what was completed:
   ```bash
   git commit -m "<type>: <short summary>"
   ```
5. Push to the current remote branch:
   ```bash
   git push
   ```
6. If `git push` fails (e.g., authentication error, non-fast-forward, or network issue), report the exact error to the user immediately — do not force-push (`git push --force`) unless the user explicitly asks.
7. Include the commit hash and push status in your final response to the user.

### Subagents
When delegating work to subagents:
- Either have the coordinator run the final `git commit` and `git push` after integrating the subagent's work, or verify that the subagent committed and pushed cleanly before completing the task.
- No task that changes tracked files is considered complete until the changes are pushed to Git.
