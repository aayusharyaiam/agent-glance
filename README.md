# Agent Glance

A live panel inside Claude Code, OpenCode and Codex that says, in plain words, what your AI agent is doing: the step it is on, whether it needs you, who is helping, and how long it has been.

No second screen, no background app. It is a plugin for the terminal you already use.

<p align="center">
  <a href="docs/media/agent-glance-promo.mp4"><img src="docs/media/agent-glance-preview.webp" width="320" alt="Preview of the Agent Glance video: the panel follows an agent through five steps and a team of helpers"></a><br>
  <a href="docs/media/agent-glance-promo.mp4"><b>▶ Watch the video with sound (36 seconds)</b></a>
</p>

## Install

### Claude Code

At the prompt of a terminal session:

```
/plugin install agent-glance --marketplace aayusharyaiam/agent-glance
```

Or from a shell:

```sh
claude plugin install agent-glance --marketplace aayusharyaiam/agent-glance
```

The panel opens by itself in new sessions when the terminal is wide enough. Type `/glance` to show or hide it.

### OpenCode

```sh
opencode plugin add github:aayusharyaiam/agent-glance
```

Restart OpenCode. The panel sits at the top of the sidebar. Without room for the sidebar, `/glance` opens it as a panel of its own.

### Codex

Needs [Node.js](https://nodejs.org) 18 or newer.

```sh
git clone https://github.com/aayusharyaiam/agent-glance ~/.agent-glance
codex mcp add agent-glance -- node ~/.agent-glance/codex/server.mjs
```

Then add this line under `[tui]` in `~/.codex/config.toml` and restart Codex:

```toml
status_line_provider = { server = "agent-glance", tool = "footer" }
```

It takes the place of Codex's own status line. Remove the line to get that back. You can also pick it in `/statusline`, but Codex leaves it out of that list when your other MCP servers are slow to answer.

Codex gives plugins three lines at the bottom of the screen, so you get a short form of the tree:

```
● Working · step 3 of 4 · 49s · GPT-6.1 Sol
✓ Planner  ✓ Workers  ▸ Checker  ○ Judge  ○ Your review  ○ Memory
▸ Review the fix (GPT-6.1 Sol helper)
```

## What it shows

<img src="docs/media/panel.png" width="620" alt="The panel in a real session: on the left the Checker is reviewing the fix, on the right all four steps are done and it is ready for your review">

The six roles as a tree, with the tasks under the role that does them, and **who** did each one: the main agent, or a helper and its model.

| Mark | Meaning |
| --- | --- |
| ✓ | finished |
| ▸ | happening now |
| ○ | not started |
| ! | stopped early, or did not work |

The headline turns into **Needs you** when the agent waits for your permission or an answer. Under the tree are the AI model, the time so far, the average speed for this request and, after two finished steps, a rough guess of the time left.

**Show details** adds what the agent may do without asking, the guides (skills) it followed, and the real commands.

## Turn on the task list in Claude Code (recommended)

Newer Claude Code versions leave out the agent's task list on recent models. Without it, the panel shows the main agent's latest work instead of planned steps. To get the full list of tasks, add this to `~/.claude/settings.json` and start a new session:

```json
{ "env": { "CLAUDE_CODE_ENABLE_TODO_TOOLS": "1" } }
```

## The six roles and agent-workflow

The roles come from [**agent-workflow**](https://github.com/aayusharyaiam/agent-workflow), a set of rules that gets AI agents working like a team. You do not need it to use the panel.

<p align="center">
  <a href="docs/media/agent-trio.mp4"><img src="docs/media/agent-trio-preview.webp" width="280" alt="Preview: Agent Workflow's six roles, then Agent Glance showing them at work"></a><br>
  <a href="docs/media/agent-trio.mp4"><b>▶ See them work together (39 seconds)</b></a>
</p>

Stepping away from the screen? [**Nudgepet**](https://github.com/aayusharyaiam/Nudgepet) is a desktop pet that calls you when your agent needs you.

| Role | What puts a task there |
| --- | --- |
| **Planner** | The main agent's step list |
| **Workers** | Everything that is not a check: the main agent's steps, and helpers |
| **Checker** | A separate helper asked to verify, review or audit, and nothing more |
| **Judge** | A separate helper asked to judge, grade or evaluate |
| **Your review** | The agent has finished and it is your turn |
| **Memory** | The agent saved something to a `MEMORY.md` |

A helper's explicit role label takes priority, such as `Verifier: check the login flow` or `Verifier + Judge: check the login flow`. Without a label, the panel can identify a Checker or Judge from the helper type or a direct request to review, verify, audit, judge, grade or evaluate. Other helpers are Workers.

The tools do not say which helper did which step, or what a helper is for, so the panel works it out from timing, names and wording. It can be wrong:

- A helper named after something to build, such as `audit_log`, can look like a Checker. A label (`Worker: …`) settles it in Claude Code and OpenCode.
- With helpers side by side and nothing to tell them apart, it says **a helper or the main agent**.
- In OpenCode and Codex, a step the agent renames halfway in a shortened list can appear twice.

If no separate checker role is identified, the panel says **No separate check detected**. Role detection uses explicit labels, helper types and conservative job descriptions, including “Security review of the login”; it can miss other descriptions. "Report is in" means the check ended, not that it passed: read what it found.

## Privacy

The plugin only watches. It does not block or change anything the agent does, makes no AI or network calls, writes no files, and keeps nothing after the session. In OpenCode and Codex it reads the session records those tools already keep on your computer. Fixed rules in [`core/words.ts`](core/words.ts) write the words.

## Good to know

- **Terminals only for OpenCode and Codex.** Their desktop apps are not supported yet.
- **Steps in OpenCode and Codex.** The steps come from the checklist the agent writes in its replies. Ask for one ("keep a checklist and tick it off") if it does not. The OpenCode view leaves out permission, guides, raw commands and the time left.
- **Helpers in Codex.** Codex keeps a helper's instructions private, so its role comes from its name: `review_login` is a Checker, `fix_login` a Worker.
- **Narrow windows in Claude Code.** Without room for the panel, one line above the prompt shows the headline, step, time and model. Claude Code hides that line while its own permission question is open. `/glance` still opens the panel, in a shorter form.
- **Time left is a guess.** It is always a rough range. Time spent waiting for you or while idle is left out.
- **Tested on Linux, in the terminal, with Claude Code 2.1.357 and OpenCode 2.6.6.** Automated tests cover drawing for the desktop app, VS Code and mobile, but nobody has tried those by hand yet, nor Windows or macOS. Version 0.2.0 was also checked in two live sessions at 28 columns: one with no helpers and one with two. Version 0.3.0 was checked with a free model in live sessions at 150 columns and with `/glance` at 92 columns. Version 0.4.0 was checked in live sessions with all six roles in Claude Code and with helpers in OpenCode and Codex. A separate agent reviewed it; the last two fixes were checked by the implementer only.

## Development

```sh
claude --plugin-dir .       # try it in a session
claude plugin validate .
claude plugin test .        # tests for all three
```

To try it in OpenCode, put `{ "plugins": ["/path/to/agent-glance"] }` in a project's `opencode.json`.

`hooks/register.tsx` listens to Claude Code's events and draws. `opencode/tui.tsx` draws in OpenCode, from what `opencode/adapter.ts` reads in its session records. `codex/server.ts` reads Codex's session record and provides the three line footer; rebuild `codex/server.mjs` with `npm run build` after changing `codex/` or `core/`. All three share `core/`: `core/words.ts`, `core/roles.ts` and `core/snapshot.ts` hold the wording, roles and progress rules, and `core/tree.ts` lays out the tree. Design notes are in [`docs/superpowers/specs`](docs/superpowers/specs/2026-12-23-agent-glance-design.md).

## License

[MIT](LICENSE)
