# Project memory

- **Shape:** `hooks/register.tsx` listens and draws; `words.ts`, `roles.ts` and `snapshot.ts` are pure. Design: `docs/superpowers/specs/2026-12-23-agent-glance-design.md`.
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

## Verification, 2026-12-23

- A separate agent (verifier and judge in one) graded 8 criteria and reported 5 defects. All were fixed and the tests extended. It did not re-grade after the fixes: those were checked by the implementer, with tests and live sessions.
- Live in a terminal: steps, skill, helpers, permission waits, memory, time and speed at 150 columns; the one-line view and `/glance` at 90 columns.
- Not tried: the desktop app, VS Code and mobile in real use (drawing is covered by tests only), Windows and macOS.
