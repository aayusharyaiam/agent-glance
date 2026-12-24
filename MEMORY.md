# Project memory

- **Shape:** one repository, an adapter per tool. Claude Code: `hooks/register.tsx`. OpenCode: `opencode/tui.tsx` and `opencode/adapter.ts`. Codex: `codex/`, bundled to `codex/server.mjs` with `npm run build` after any change to `codex/` or `core/`. Shared rules in `core/`; `words.ts`, `roles.ts` and `snapshot.ts` are pure. Design: `docs/superpowers/specs/2026-12-23-agent-glance-design.md`.
- **Checks:** `claude plugin validate .` and `claude plugin test .`. Built and checked on Claude Code 2.1.357.
- **README worker:** Codex with `gpt-6-luna`, through `ai-workflow commit`.
- **Video source:** `~/Working-ly/promo-videos/agent-glance`, built by `common/glance_footage.py` and `common/glance.py` from a recorded live session.

## Lessons

- The session goes idle for about 15 ms between a helper finishing and the agent resuming, which flashed "Finished". Idle is applied only after 700 ms. Test: "a short idle gap".
- Refusing a permission prompt ends the turn with reason `answer`. If the last model step asked for a tool, the turn was cut. Test: "a turn cut at a permission prompt".
- Speed timed from the first streamed chunk read about twice too fast, as text arrives in bursts. Time whole requests.
- Time idle between requests was counted as step time. `pausedSince` covers waiting and idle. Test: "time away between requests".
- A lookup in a plain object matched `constructor` as a role. Use `Object.hasOwn`. Test: "a role is read only from a label".
- A pane can be open yet hidden behind another tab, so ask `$.ui.panes()` at each drawing instead of keeping a flag.

- 0.1.0 hid the team without helpers, so ordinary sessions never showed the six roles. Test features with ordinary prompts, not only ones written to trigger them.
- Claude Code leaves out the task list tools on recent models unless `CLAUDE_CODE_ENABLE_TODO_TOOLS=1`. `--allowedTools TaskCreate` also turns them on, which hid this in the first live tests.
- Claude Code keeps the width a person drags the panel to (`pluginPanes.dockColumns`), and it wins over the width a plugin asks for. Lay out for 24 columns; wrap, never cut.

- OpenCode 2.6 has no to-do tool. Agents write a Markdown checklist in replies, so `checklistOf` reads that. Its `execute` tool wraps other tools: read `metadata.toolCalls`.
- OpenCode messages are replayed in order, because a step must name the helpers that had finished by then, not by now.
- Codex draws at most 3 rows of a plugin's footer (0.179.0). Its `/statusline` picker gives all MCP servers 5 seconds together, so one slow server hides the rest: set `tui.status_line_provider` directly.
- Codex records each session live in `~/.codex/sessions`, so no hooks and no file of our own are needed. A helper's instructions are encrypted there; its name, model and end are not.
- When driving another tool's screen from a script, check what is on screen before pressing Enter. One Enter landed on Codex's update prompt; nothing was installed.
- Roles and steps read from free text need cautious rules: a check only by a leading verb, a role noun or a narrow noun-first check description, a check step only for a checking helper, a plan never replaced by a few stray boxes. When unsure, say so.
- Two helpers on one step were shown as "Same helper as Checker", and two steps swapped helpers. Unit tests missed both; a live run with all six roles showed them.
- Next: the desktop apps.

## Verification, 2026-12-23

- A separate agent (verifier and judge in one) graded 8 criteria and reported 5 defects. All were fixed and the tests extended. It did not re-grade after the fixes: those were checked by the implementer, with tests and live sessions.
- Live in a terminal: steps, skill, helpers, permission waits, memory, time and speed at 150 columns; the one-line view and `/glance` at 90 columns.
- Not tried: the desktop app, VS Code and mobile in real use (drawing is covered by tests only), Windows and macOS.
- 0.2.0 (tree of six roles): checked by the implementer only, with tests and two live sessions at 28 columns, one with no helpers and one with two.
- 0.3.0 (OpenCode 2.6.6 terminal): checked by the implementer only, with 39 tests and live sessions with a free model: helpers and steps at 150 columns, `/glance` at 92.
- 0.4.0 (Codex 0.179.0 terminal, and stricter roles and steps everywhere): a separate agent (verifier and judge in one) graded it three times, reporting 7, then 5, then 4 narrower defects. All were fixed but two, which the README lists as limits. The last two fixes were checked by the implementer only. Live: all six roles in Claude Code, helpers in OpenCode and Codex.

## Noun-first review detection, 2026-12-24

- Reproduced Yash Parmar’s report: the new general-purpose “Security review of the login” assertion failed as worker (55 pass, 1 fail). Added a bounded noun-first check pattern; explicit labels and implementation/mixed-task exclusions retain priority. Added the four requested assertions and positive/negative boundary cases.
- Checker and judge absence messages now say “detected”; the Codex footer has its own string, caught by the suite and separate reviewer, fixed before rebuilding. Completed check reports still do not establish passing verification. README describes the detection limit.
- Final checks: npm run build passed; claude plugin test .: 56 pass, 0 fail; claude plugin validate .: passed with a warning that root CLAUDE.md is not plugin context; git diff --check passed. Separate verifier/judge reviewed the final diff and graded requested behavior PASS; full command execution was by the implementer. No commit, push or social follow-up.
- Tooling: RTK 1.4.0 active via explicit wrappers; Graphify is installed but its existing graph points to old hooks/ paths and .graphifyrc has invalid syntax for the installed CLI. Direct targeted source reads used; no structural source changes. Headroom 0.46.0 installed, but no Headroom MCP tool exposed in this host; no active compression claimed.
