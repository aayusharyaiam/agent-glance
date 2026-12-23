# Agent Glance: design

**Why.** Agent tools show raw activity. Someone who does not read code cannot tell what is happening, whether it is stuck, or whether it needs them.

**Goal.** One panel inside Claude Code that says, in plain words: the current step, the guide (skill) being followed, the helpers at work, what the agent is allowed to do, the model, the time and the speed.

**Not goals.** Controlling the agent, a separate app or browser page, other agent tools (Codex, OpenCode) in this version.

**Would make it a failure.** Invented progress, a precise countdown that is wrong, or claiming a check that did not run.

## Approaches

1. **Claude Code plugin that draws a pane (chosen).** Stays in the CLI, sees live events, needs no background program. Works only in Claude Code.
2. **Background app reading transcripts.** Could cover several tools, but needs a second screen and lags behind.
3. **Status line only.** Simple, but one line cannot show steps and a team.

## Rules

- Steps come from the agent's own task list. With no list, recent activity is shown and no progress is claimed.
- Time left is a rough range from this request's finished steps. It needs two of them, leaves out time spent waiting or idle, and is marked as a guess.
- Roles come only from a label at the start of a helper's description, such as `Verifier: check login`. Anything else is a worker.
- The team appears only when helpers, or the coding-team skill, are in use.
- Observe only: no tool call, prompt or answer is blocked or changed.
- Fixed rules write the words. No model calls, no network, no files, nothing kept after the session.
