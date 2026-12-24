// Built from codex/server.ts. Do not edit.

// codex/server.ts
import { closeSync, fstatSync, openSync, readdirSync, readSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { StringDecoder } from "node:string_decoder";

// core/words.ts
var text = (value) => typeof value === "string" ? value : "";
var fileName = (path) => text(path).split(/[\\/]/).filter(Boolean).pop() ?? "a file";
var host = (url) => /^[a-z]+:\/\/(?:[^/@]*@)?([^/:?#]+)/i.exec(text(url))?.[1] ?? "a web page";
var oneLine = (value, max = 2e3) => {
  const flat = value.replace(/[\u0000-\u001f\u007f\s]+/g, " ").trim();
  const letters = [...flat];
  return letters.length > max ? `${letters.slice(0, max - 1).join("")}…` : flat;
};
var COMMANDS = [
  [/\bgit\s+push\b/, "Uploading the changes"],
  [/\bgit\s+commit\b/, "Saving a version of the work"],
  [/\b(pytest|jest|vitest|playwright|(npm|pnpm|yarn|bun|cargo|go|make)\s+(run\s+)?test)\b/, "Running tests to check the work"],
  [/\b((npm|pnpm|yarn|bun)\s+(install|i|add|ci)|pip3?\s+install|cargo\s+add)\b/, "Installing what the project needs"],
  [/\b((npm|pnpm|yarn|bun)\s+run\s+build|cargo\s+build|make|tsc)\b/, "Building the project"],
  [/\b(eslint|prettier|ruff|lint)\b/, "Checking the code style"],
  [/\bgit\s+(status|diff|log|show)\b/, "Looking at what changed"],
  [/^\s*(rg|grep|find|ls|cat|head|tail|sed\s+-n)\b/, "Looking through files"]
];
var describeTool = (tool, input) => {
  switch (tool) {
    case "Bash":
    case "PowerShell": {
      const own = oneLine(text(input.description));
      if (own) return own;
      const command = text(input.command);
      return COMMANDS.find(([rule]) => rule.test(command))?.[1] ?? "Running a command";
    }
    case "Read":
      return `Reading ${oneLine(fileName(input.file_path))}`;
    case "Edit":
    case "MultiEdit":
      return `Editing ${oneLine(fileName(input.file_path))}`;
    case "NotebookEdit":
      return `Editing ${oneLine(fileName(input.notebook_path))}`;
    case "Write":
      return `Writing ${oneLine(fileName(input.file_path))}`;
    case "Grep":
    case "Glob":
      return "Searching the files";
    case "WebSearch":
      return `Searching the web for “${oneLine(text(input.query))}”`;
    case "WebFetch":
      return `Reading ${host(input.url)}`;
    case "Agent":
    case "Task":
      return `Handing work to a helper: ${oneLine(text(input.description))}`;
    case "Skill":
      return `Opening a guide: ${skillName(text(input.skill))}`;
    case "AskUserQuestion":
      return "Asking you a question";
    case "ExitPlanMode":
      return "Showing you the plan";
  }
  const mcp = /^mcp__(.+?)__(.+)$/.exec(tool);
  return mcp ? `Using ${oneLine(mcp[1].replace(/^(claude_ai|plugin)_/, "").replace(/_/g, " "), 40)}` : `Using ${oneLine(tool, 40)}`;
};
var skillName = (skill) => {
  const words = (skill.split(":").pop() ?? skill).replace(/[-_]+/g, " ").trim();
  return oneLine(words.charAt(0).toUpperCase() + words.slice(1), 40);
};
var duration = (ms) => {
  const total = Math.max(0, Math.floor(ms / 1e3));
  const h = Math.floor(total / 3600);
  const m = Math.floor(total % 3600 / 60);
  if (h) return `${h}h ${m}m`;
  return m ? `${m}m ${total % 60}s` : `${total}s`;
};

// core/roles.ts
var NAMES = {
  worker: "worker",
  workers: "worker",
  setup: "worker",
  docs: "worker",
  verifier: "verifier",
  verify: "verifier",
  checker: "verifier",
  judge: "judge",
  eval: "judge",
  evals: "judge"
};
var LABEL = /^\s*([a-z]+(?:\s*(?:\+|&|\/|,|and)\s*[a-z]+)*)\s*:\s*/i;
var CHECKS = /^(re-?)?(verify|review|audit|double-check)\b/i;
var CHECK_JOB = /^(security|code|independent|implementation|regression|accessibility|performance) (review|audit|verification)(?:$|\s+(?:of|for)\b|\s*:)/i;
var JUDGES = /^(judge|grade|evaluate)\b/i;
var CHECKER = /^([\w.:]+ )?(reviewer|verifier|checker|auditor)$/i;
var JUDGE = /^([\w.:]+ )?(judge|grader)$/i;
var WORK = /(?:^|\b(?:and|then)\s+|[,&+]\s*)(fix|add|build|write|implement|create|update|change|make|address|apply|edit|resolve|remove|refactor|debug|handle|set up)\b/i;
var spaced = (name) => name.replace(/[_-]+/g, " ").trim();
var jobRole = (job) => {
  const words = /^(re|double)-/i.test(job) ? job.trim() : spaced(job);
  if (WORK.test(words)) return null;
  if (CHECKS.test(words) || CHECKER.test(words) || CHECK_JOB.test(words)) return "verifier";
  return JUDGES.test(words) || JUDGE.test(words) ? "judge" : null;
};
var labelled = (description) => {
  const names = LABEL.exec(description)?.[1]?.toLowerCase().split(/\s*(?:\+|&|\/|,|\band\b)\s*/) ?? [];
  const roles = names.map((name) => Object.hasOwn(NAMES, name) ? NAMES[name] : void 0);
  return roles.every((role) => role !== void 0) ? [...new Set(roles)] : [];
};
var rolesOf = (description, type = "") => {
  const own = labelled(description);
  if (own.length > 0) return own;
  if (WORK.test(spaced(description))) return ["worker"];
  return [jobRole(description) ?? jobRole(type) ?? "worker"];
};
var MAIN = "main agent";
var UNSURE = "a helper or the main agent";
var jobOf = (a) => oneLine(labelled(a.label).length > 0 ? a.label.replace(LABEL, "") : a.label) || "a task";
var SMALL_WORDS = /* @__PURE__ */ new Set(["the", "and", "for", "with", "that", "this", "from", "into", "then"]);
var wordsOf = (text3) => new Set((text3.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) ?? []).filter((word) => !SMALL_WORDS.has(word)));
var stepRole = (title) => WORK.test(title) ? "worker" : /\b(grade|judge|evaluate)\b/i.test(title) ? "judge" : /\b(check|verify|review|audit)\b/i.test(title) ? "verifier" : "worker";
var fit = (a, title, isOther = false) => {
  const role = stepRole(title);
  const words = wordsOf(title);
  const shared = [...wordsOf(jobOf(a))].filter((word) => words.has(word)).length;
  if (!isOther && role === "verifier" && a.roles.includes("worker") && shared >= 2) return shared;
  if (!a.roles.includes(role)) return -1;
  return shared + (role === "worker" ? 0 : 2);
};
var creditFor = (s, title, isFinished) => {
  const isAlone = s.tasks.filter((t) => t.status === "in_progress").length <= 1;
  const others = s.tasks.filter((t) => t.status !== "completed" && t.title !== title);
  const free = s.agents.filter(
    (a) => !a.isCredited && (a.status === "done" || !isFinished && a.status === "running")
  );
  const mine = free.filter((a) => {
    const here = fit(a, title);
    const elsewhere = Math.max(0, ...others.map((t) => fit(a, t.title, true)));
    return here > elsewhere || here === elsewhere && isAlone;
  });
  if (mine.length === 0) {
    const isUnsure = !isAlone && free.some((a) => fit(a, title) === 0);
    return { roles: ["worker"], who: isUnsure ? UNSURE : MAIN, helpers: 0, ids: [] };
  }
  return {
    roles: [...new Set(mine.flatMap((a) => a.roles))],
    who: [...new Set(mine.map((a) => `${a.model} helper`))].join(", "),
    helpers: mine.length,
    ids: mine.map((a) => a.id)
  };
};
var RECENT_WORK = 4;
var teamOf = (s) => {
  const isOver = s.status === "idle" && s.ended !== null;
  const isReady = isOver && s.ended === "answer";
  const note = (text3) => ({ state: "todo", text: text3, who: null });
  const work = { worker: [], verifier: [], judge: [] };
  const put = (roles, task, helpers = 1) => {
    const isBoth = helpers === 1 && roles.includes("verifier") && roles.includes("judge");
    for (const role2 of roles) {
      work[role2].push(isBoth && role2 === "judge" ? { ...task, text: "Same helper as Checker", who: null } : task);
    }
  };
  const named = /* @__PURE__ */ new Set();
  for (const t of s.tasks) {
    if (t.status === "pending") {
      put(["worker"], { state: "todo", text: t.title, who: null });
    } else if (t.status === "completed") {
      const by = t.by ?? { roles: ["worker"], who: MAIN, helpers: 0 };
      put(by.roles, { state: "done", text: t.title, who: by.who }, by.helpers);
    } else {
      const { roles, who, helpers, ids } = creditFor(s, t.title, false);
      ids.forEach((id) => named.add(id));
      put(roles, { state: isOver ? "problem" : "active", text: t.title, who: isOver ? "not finished" : who }, helpers);
    }
  }
  for (const a of s.agents) {
    if (a.isCredited || named.has(a.id)) continue;
    const state = a.status === "running" ? "active" : a.status === "done" ? "done" : "problem";
    put(a.roles, { state, text: jobOf(a), who: `${a.model} helper${state === "problem" ? ", stopped early" : ""}` });
  }
  if (s.tasks.length === 0) {
    for (const a of s.activity.filter((one) => one.isWork).slice(-RECENT_WORK)) {
      const state = a.status === "running" ? "active" : a.status === "done" ? "done" : "problem";
      put(["worker"], { state, text: a.text, who: state === "problem" ? `${MAIN}, did not work` : MAIN });
    }
  }
  const stateOf = (tasks) => {
    if (tasks.some((t) => t.state === "active")) return "active";
    if (tasks.length === 0 || tasks.every((t) => t.state === "todo")) return "todo";
    if (tasks.at(-1).state === "problem") return "problem";
    if (tasks.some((t) => t.state === "todo")) return isOver ? "problem" : "active";
    return "done";
  };
  const role = (name, tasks, none) => ({
    name,
    state: stateOf(tasks),
    tasks: tasks.length > 0 ? tasks : [note(none)]
  });
  const checks = (tasks) => tasks.map((t) => t.state === "done" && t.who !== null ? { ...t, who: `${t.who}, report is in` } : t);
  const steps = s.tasks.length;
  return [
    {
      name: "Planner",
      state: steps || isOver || s.agents.length ? "done" : "active",
      tasks: [note(steps ? `${steps} step${steps === 1 ? "" : "s"} planned` : "No step list")]
    },
    role("Workers", work.worker, isOver ? "No work was needed" : "Not started"),
    role("Checker", checks(work.verifier), isOver ? "No separate check detected" : "Not started"),
    role("Judge", checks(work.judge), isOver ? "No separate judge detected" : "Not started"),
    { name: "Your review", state: isReady ? "active" : "todo", tasks: [note(isReady ? "Ready for you" : "Not yet")] },
    {
      name: "Memory",
      state: s.hasSavedMemory ? "done" : "todo",
      tasks: [note(s.hasSavedMemory ? "Lessons saved" : isOver ? "Nothing saved" : "Not yet")]
    }
  ];
};

// core/snapshot.ts
var EMPTY = {
  status: "idle",
  waitingFor: null,
  pausedSince: null,
  ended: null,
  startedAt: null,
  endedAt: null,
  tasks: [],
  stepTimes: [],
  activity: [],
  skills: [],
  agents: [],
  hasSavedMemory: false,
  model: null,
  written: { tokens: 0, ms: 0 }
};
var progress = (s) => {
  const done = s.tasks.filter((t) => t.status === "completed").length;
  return { done, total: s.tasks.length, current: Math.min(done + 1, s.tasks.length) };
};
var elapsed = (s, now) => s.startedAt === null ? null : duration((s.endedAt ?? Math.max(now, s.startedAt)) - s.startedAt);
var headline = (s) => {
  if (s.status === "waiting") return "Needs you";
  if (s.status === "idle") {
    if (s.ended === null) return "Ready when you are";
    if (s.ended === "stopped") return "Stopped before finishing";
    const isAllDone = s.tasks.every((t) => t.status === "completed");
    return isAllDone ? "Finished, ready for you" : "Your turn, some steps are still open";
  }
  return "Working";
};

// core/checklist.ts
var LINE = /^\s*(?:[-*+]|\d+[.)])?\s*(?:\[([ xX~\/-])\]|([☐☑☒✅✔✓⬜]))\uFE0F?\s+(.+)$/u;
var linesOf = (text3) => {
  let fence = "";
  return text3.split("\n").flatMap((line2) => {
    const [, marks = "", info = ""] = /^\s*(`{3,}|~{3,})(.*)$/.exec(line2) ?? [];
    if (marks && !fence) fence = marks;
    else if (marks && marks[0] === fence[0] && marks.length >= fence.length && !info.trim()) fence = "";
    const found = fence ? null : LINE.exec(line2);
    if (!found) return [];
    const title = oneLine(found[3].replace(/[*_`]+/g, "").split(/\s+[—–]\s+|:\s/)[0]);
    const mark = found[1] ?? found[2] ?? "";
    return title ? [{ title, isDone: /[xX☑☒✅✔✓]/u.test(mark), isBox: !/[✅✔✓]/u.test(mark) }] : [];
  });
};
var plain = (title) => title.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
var followReply = (s, text3, at) => {
  const lines = linesOf(text3);
  const isList = lines.some((line2) => line2.isBox);
  if (lines.length === 0 || s.tasks.length === 0 && !isList) return s;
  if (s.tasks.length === 0) return follow(s, lines, at);
  const said = new Map(lines.map((line2) => [plain(line2.title), line2]));
  const known = new Set(s.tasks.map((t) => plain(t.title)));
  const isKnown = lines.some((line2) => known.has(plain(line2.title)));
  const isOver = s.tasks.every((t) => t.status === "completed");
  const doneOf = (steps) => steps.filter((step) => step.isDone).length;
  const isReworded = lines.length > 1 && doneOf(lines) >= s.tasks.filter((t) => t.status === "completed").length;
  const isPlan = isList && (lines.length >= s.tasks.length && (isKnown || isReworded) || isOver && !isKnown && lines.length - doneOf(lines) > 1);
  if (isPlan) return follow(s, lines, at);
  if (!isKnown) return s;
  const kept = s.tasks.map((t) => {
    const line2 = said.get(plain(t.title));
    return { title: t.title, isDone: line2 === void 0 || !line2.isBox ? t.status === "completed" || line2?.isDone === true : line2.isDone };
  });
  const added = lines.filter((line2) => line2.isBox && !known.has(plain(line2.title)));
  return follow(s, [...kept, ...added], at);
};
var follow = (s, steps, at) => {
  const left = [...s.tasks];
  const olds = steps.map((step, i) => {
    const byTitle = left.findIndex((t) => plain(t.title) === plain(step.title));
    if (byTitle >= 0) return left.splice(byTitle, 1)[0];
    const same = steps.length === s.tasks.length ? left.indexOf(s.tasks[i]) : -1;
    return same >= 0 ? left.splice(same, 1)[0] : void 0;
  });
  const before = {
    ...s,
    tasks: steps.map((step, i) => {
      const old = olds[i];
      const isDone = step.isDone && old?.status === "completed";
      return {
        id: old?.id ?? `${at}:${i}`,
        title: step.title,
        doing: step.title,
        startedAt: null,
        status: isDone ? "completed" : step.isDone ? "in_progress" : "pending",
        by: isDone ? old.by : null
      };
    })
  };
  const named = /* @__PURE__ */ new Set();
  const tasks = before.tasks.map((t) => {
    if (t.status !== "in_progress") return t;
    const { ids, ...by } = creditFor(before, t.title, true);
    ids.forEach((id) => named.add(id));
    return { ...t, status: "completed", by };
  });
  return { ...s, tasks, agents: s.agents.map((a) => named.has(a.id) ? { ...a, isCredited: true } : a) };
};

// codex/adapter.ts
var record = (value) => typeof value === "object" && value !== null && !Array.isArray(value) ? value : {};
var text2 = (value) => typeof value === "string" ? value : "";
var MAX_ACTIVITY = 40;
var isMemoryFile = (path) => /(^|[\\/])MEMORY\.md$/i.test(path);
var codexModel = (id) => oneLine(id.replace(/^gpt-/i, "GPT-").replace(/-([a-z])/g, (_, letter) => ` ${letter.toUpperCase()}`)) || "AI";
var commandIn = (script) => /\bcmd\s*:\s*"((?:[^"\\]|\\.)*)"/.exec(script)?.[1];
var add = (s, one) => ({
  ...s,
  activity: [...s.activity.filter((a) => a.id !== one.id), one].slice(-MAX_ACTIVITY)
});
var STATUS = {
  failed: "failed",
  declined: "failed",
  in_progress: "running",
  inProgress: "running"
};
var withItem = (s, item, at) => {
  const id = text2(item.id);
  const status = Object.hasOwn(STATUS, text2(item.status)) ? STATUS[text2(item.status)] : "done";
  const work = (words, raw) => add(s, { id, text: words, raw: oneLine(raw), isWork: true, startedAt: at, status });
  switch (item.type) {
    case "AgentMessage": {
      const parts = Array.isArray(item.content) ? item.content.map((part) => text2(record(part).text)) : [];
      return followReply(s, parts.join("\n"), at);
    }
    case "CommandExecution": {
      const parsed = Array.isArray(item.parsed_cmd) ? text2(record(item.parsed_cmd[0]).cmd) : "";
      const command = parsed || (Array.isArray(item.command) ? text2(item.command.at(-1)) : text2(item.command));
      return work(describeTool("Bash", { command }), command);
    }
    case "FileChange": {
      const paths = Object.keys(record(item.changes));
      const next = work(
        paths.length === 1 ? describeTool("Edit", { file_path: paths[0] }) : `Editing ${paths.length} files`,
        paths.join(", ")
      );
      return { ...next, hasSavedMemory: s.hasSavedMemory || status === "done" && paths.some(isMemoryFile) };
    }
    case "McpToolCall":
      return work(`Using ${oneLine(text2(item.server).replace(/[-_]+/g, " ")) || "a connected app"}`, text2(item.tool));
    case "SubAgentActivity": {
      const path = text2(item.agent_path);
      if (path === "" || path === "/root") return s;
      const label = oneLine((path.split("/").pop() ?? "").replace(/[_-]+/g, " "));
      const old = s.agents.find((a) => a.id === path);
      const kind = text2(item.kind);
      const agent = {
        id: path,
        label,
        roles: old?.roles ?? rolesOf(label),
        model: text2(item.model) ? codexModel(text2(item.model)) : old?.model ?? "AI",
        status: kind === "completed" ? "done" : /fail|error|interrupt|abort|clos/i.test(kind) ? "failed" : kind === "started" ? "running" : old?.status ?? "running",
        // One given more work after its step was finished can be named again.
        isCredited: kind === "started" ? false : old?.isCredited ?? false
      };
      return { ...s, agents: old ? s.agents.map((a) => a.id === path ? agent : a) : [...s.agents, agent] };
    }
  }
  return s;
};
var readLine = (s, line2) => {
  let entry;
  try {
    entry = record(JSON.parse(line2));
  } catch {
    return s;
  }
  const payload = record(entry.payload);
  const at = Date.parse(text2(entry.timestamp)) || (s.startedAt ?? 0);
  switch (payload.type) {
    case "task_started": {
      const trigger = record(payload.turn_attribution).turn_trigger;
      const isNew = s.startedAt === null || trigger === void 0 || trigger === "user";
      const base = isNew ? { ...EMPTY, startedAt: at } : s;
      return { ...base, model: s.model, status: "working", ended: null, endedAt: null };
    }
    case "task_complete":
    case "turn_aborted":
      return {
        ...s,
        status: "idle",
        endedAt: at,
        ended: payload.type === "task_complete" ? "answer" : "stopped",
        activity: s.activity.map((a) => a.status === "running" ? { ...a, status: "failed" } : a)
      };
    case "item_completed":
      return withItem(s, record(payload.item), at);
    case "custom_tool_call": {
      const command = commandIn(text2(payload.input));
      return add(s, {
        id: `call:${text2(payload.call_id)}`,
        isWork: true,
        startedAt: at,
        status: "running",
        raw: "",
        text: command === void 0 ? "Running a small script" : describeTool("Bash", { command })
      });
    }
    case "custom_tool_call_output":
      return { ...s, activity: s.activity.filter((a) => a.id !== `call:${text2(payload.call_id)}`) };
  }
  if (entry.type === "turn_context" && text2(payload.model)) return { ...s, model: codexModel(text2(payload.model)) };
  return s;
};
var LOST_MS = 10 * 6e4;
var snapshotNow = (s, runState, now) => {
  if (s.startedAt === null) return s;
  if (runState === "waiting") return { ...s, status: "waiting", waitingFor: "permission prompt", ended: null, endedAt: null };
  const isWorking = s.status === "working" || s.agents.some((a) => a.status === "running");
  if (!isWorking) return s;
  if (s.status === "idle" && s.endedAt !== null && now - s.endedAt > LOST_MS) {
    return { ...s, agents: s.agents.map((a) => a.status === "running" ? { ...a, status: "failed" } : a) };
  }
  const open = s.tasks.find((t) => t.status === "pending");
  return {
    ...s,
    status: "working",
    ended: null,
    endedAt: null,
    tasks: s.tasks.map((t) => t === open ? { ...t, status: "in_progress" } : t)
  };
};

// core/tree.ts
var MARK = { done: "✓", active: "▸", todo: "○", problem: "!" };

// codex/footer.ts
var COLOR = { active: "accent", done: "green", problem: "yellow" };
var line = (words, color, weight) => ({
  type: "text",
  props: { maxLines: 1, ...color && { color }, ...weight && { weight } },
  children: [words]
});
var MOST_WORDS = 64;
var brief = (words) => {
  if ([...words].length <= MOST_WORDS) return words;
  const cut = [...words].slice(0, MOST_WORDS + 1).join("");
  return cut.slice(0, Math.max(cut.lastIndexOf(" "), 0)).trim() || [...words].slice(0, MOST_WORDS).join("");
};
var footerOf = (s, now) => {
  if (s.startedAt === null) return null;
  const roles = teamOf(s);
  const { total, current } = progress(s);
  const facts = [
    `${s.status === "idle" ? "" : "● "}${headline(s)}`,
    total > 0 ? s.status === "idle" ? `${progress(s).done} of ${total} steps done` : `step ${current} of ${total}` : null,
    elapsed(s, now),
    s.model
  ].filter((fact) => fact !== null);
  const tasks = roles.flatMap((role) => role.tasks.filter((task) => task.who !== null).map((task) => ({ ...task, role: role.name })));
  const shown = tasks.filter((task) => task.state === "active");
  const last = shown.length > 0 ? shown.slice(0, 1) : tasks.slice(-1);
  const isUnchecked = s.status === "idle" && !s.agents.some((a) => a.roles.includes("verifier"));
  const words = last.map((task) => `${MARK[task.state]} ${brief(task.text)} (${brief(task.who ?? "")})`);
  if (shown.length > 1) words.push(`${shown.length - 1} more under way`);
  if (isUnchecked) words.push("No separate check detected");
  return {
    type: "col",
    props: { gap: 0 },
    children: [
      line(facts.join(" · "), s.status === "waiting" ? "yellow" : s.status === "working" ? "accent" : void 0, "bold"),
      {
        type: "row",
        props: { gap: 2, wrap: "nowrap" },
        children: roles.map((role) => line(`${MARK[role.state]} ${role.name}`, COLOR[role.state]))
      },
      line(words.join(" · ") || "Getting started")
    ]
  };
};

// codex/server.ts
var URI = "ui://agent-glance/footer";
var TOOL = {
  name: "footer",
  title: "Agent Glance",
  description: "Draws the Agent Glance footer. For the Codex status line, not for the model to call.",
  inputSchema: { type: "object", properties: {} },
  _meta: { "openai/ui": { entrypoints: [{ type: "statusline", resourceUri: URI }] } }
};
var SESSIONS = join(process.env.CODEX_HOME ?? join(homedir(), ".codex"), "sessions");
var findRecord = (id) => {
  if (!/^[\w-]{8,64}$/.test(id)) return void 0;
  const newest = (folder) => readdirSync(folder).sort().reverse();
  for (const year of newest(SESSIONS).filter((name) => /^\d{4}$/.test(name))) {
    for (const month of newest(join(SESSIONS, year))) {
      for (const day of newest(join(SESSIONS, year, month))) {
        const folder = join(SESSIONS, year, month, day);
        const name = readdirSync(folder).find((file) => file.endsWith(`-${id}.jsonl`));
        if (name) return join(folder, name);
      }
    }
  }
  return void 0;
};
var readings = /* @__PURE__ */ new Map();
var read = (id) => {
  let r = readings.get(id);
  if (!r) {
    const path = findRecord(id);
    if (!path) return EMPTY;
    r = { path, offset: 0, rest: "", decoder: new StringDecoder("utf8"), snapshot: EMPTY };
    readings.set(id, r);
  }
  const file = openSync(r.path, "r");
  try {
    if (fstatSync(file).size < r.offset) {
      readings.delete(id);
      return EMPTY;
    }
    const buffer = Buffer.alloc(1 << 20);
    for (let n; (n = readSync(file, buffer, 0, buffer.length, r.offset)) > 0; ) {
      r.offset += n;
      const lines = (r.rest + r.decoder.write(buffer.subarray(0, n))).split("\n");
      r.rest = lines.pop() ?? "";
      for (const line2 of lines) r.snapshot = readLine(r.snapshot, line2);
    }
  } finally {
    closeSync(file);
  }
  return r.snapshot;
};
var answer = (method, params) => {
  switch (method) {
    case "initialize":
      return {
        protocolVersion: "2025-06-18",
        capabilities: { tools: {}, resources: {} },
        serverInfo: { name: "agent-glance", version: "0.4.0" }
      };
    case "ping":
      return {};
    case "tools/list":
      return { tools: [TOOL] };
    case "tools/call":
      return { content: [{ type: "text", text: "Pick Agent Glance in /statusline to see it." }] };
    case "resources/list":
      return { resources: [{ name: "footer", uri: URI, mimeType: "application/json" }] };
    case "resources/templates/list":
      return { resourceTemplates: [] };
    case "resources/read": {
      if (params.uri !== URI) throw new Error("Unknown resource");
      const thread = params._meta?.["com.openai/codex-statusline-state"]?.thread;
      let tree = null;
      try {
        tree = footerOf(snapshotNow(read(thread?.id ?? ""), thread?.agent?.state, Date.now()), Date.now());
      } catch {
      }
      return { contents: [{ uri: URI, mimeType: "application/json", text: JSON.stringify(tree) }] };
    }
  }
  return void 0;
};
createInterface({ input: process.stdin }).on("line", (line2) => {
  let request;
  try {
    request = JSON.parse(line2);
  } catch {
    return;
  }
  if (request?.id === void 0 || typeof request.method !== "string") return;
  const reply = (body) => process.stdout.write(`${JSON.stringify({ jsonrpc: "2.0", id: request.id, ...body })}
`);
  try {
    const result = answer(request.method, request.params ?? {});
    reply(result === void 0 ? { error: { code: -32601, message: "Unknown method" } } : { result });
  } catch (error) {
    reply({ error: { code: -32602, message: error instanceof Error ? error.message : "Failed" } });
  }
});
