# Agent Glance

A live panel inside Claude Code that says, in plain words, what your AI agent is doing: the step it is on, whether it needs you, who is helping, and how long it has been.

No second screen, no background app. It is a Claude Code plugin.

<p align="center">
  <a href="docs/media/agent-glance-promo.mp4"><img src="docs/media/agent-glance-preview.webp" width="320" alt="Preview of the Agent Glance video: the panel follows an agent through five steps and a team of helpers"></a><br>
  <a href="docs/media/agent-glance-promo.mp4"><b>▶ Watch the video with sound (38 seconds)</b></a>
</p>

## Install

At the prompt of a Claude Code terminal session:

```
/plugin install agent-glance --marketplace aayusharyaiam/agent-glance
```

Or from a shell:

```sh
claude plugin install agent-glance --marketplace aayusharyaiam/agent-glance
```

The panel opens by itself in new sessions when the terminal is wide enough. Type `/glance` to show or hide it.

## What it shows

<img src="docs/media/panel.png" width="560" alt="The panel during a real session: step 4 of 5, the team, the guide being followed, permission, model, time and speed">

| Line | What it means |
| --- | --- |
| **Headline** | What is happening now. It turns into **Needs you** when the agent is waiting for your permission or an answer. |
| **Step 4 of 5** | The agent's own task list. If it made none, you see its recent activity instead, and no progress is claimed. |
| **Team** | The helpers at work, shown only when there are some. |
| **Following** | The skills (guides) the agent opened. |
| **Permission** | What it may do without asking you. The mode that never asks is shown as a warning. |
| **AI model** | Which model is answering. |
| **Time**, **Time left** | Time so far, and a rough guess of what is left. Time left appears after two finished steps; waiting and idle time are left out. |
| **Speed** | Average tokens a second for this request, including the wait for the model to start. |

**Show technical details** switches the activity list to the real commands and file paths.

## The team view and agent-workflow

The six roles come from [**agent-workflow**](https://github.com/aayusharyaiam/agent-workflow), a set of rules that gets AI agents working like a team. Agent Glance shows that team live: Planner, Workers, Checker, Judge, Your review and Memory. You do not need agent-workflow to use the panel.

The agent names a helper's role at the start of its description:

| Description | Shown as |
| --- | --- |
| `Worker: build the form` | Workers |
| `Verifier: check the login flow` | Checker |
| `Verifier + Judge: check the login flow` | Checker and Judge, marked as the same helper |
| anything else | Workers |

To get these labels, add this line to your `CLAUDE.md`:

```
Start every subagent description with its role: "Worker: …", "Verifier: …" or "Judge: …".
```

If no separate check ran, the panel says **no separate check ran**. "Finished" next to a role means that helper finished, not that it approved the work.

## Privacy

The plugin only watches. It does not block or change anything the agent does, makes no AI or network calls, writes no files, and keeps nothing after the session. Fixed rules in [`hooks/words.ts`](hooks/words.ts) write the words.

## Good to know

- **Claude Code only.** Other agent tools are not supported.
- **Narrow windows.** Without room for the panel, one line above the prompt shows the headline, step, time and model. Claude Code hides that line while its own permission question is open. `/glance` still opens the panel, in a shorter form.
- **Time left is a guess.** It is always a rough range. Time spent waiting for you or while idle is left out.
- **Tested on Linux, in the terminal, with Claude Code 2.1.357.** Automated tests cover drawing for the desktop app, VS Code and mobile, but nobody has tried those by hand yet, nor Windows or macOS.

## Development

```sh
claude --plugin-dir .       # try it in a session
claude plugin validate .
claude plugin test .
```

`hooks/register.tsx` listens to Claude Code's events and draws. `hooks/words.ts`, `hooks/roles.ts` and `hooks/snapshot.ts` hold the wording, roles and progress rules. Design notes are in [`docs/superpowers/specs`](docs/superpowers/specs/2026-12-23-agent-glance-design.md).

## License

[MIT](LICENSE)
