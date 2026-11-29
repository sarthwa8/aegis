import React, { useEffect, useRef, useState } from "react";
import { Box, Static, Text, useApp, useInput } from "ink";
import TextInput from "ink-text-input";
import type { SessionLike } from "../session/agentSession.js";
import type {
  AppEvent,
  PermissionRequest,
  QuestionRequest,
} from "../session/events.js";
import { StatusLine } from "./StatusLine.js";
import { PermissionPrompt, choicesFor } from "./PermissionPrompt.js";
import { planEstimate } from "../cost/estimate.js";
import type { Effort } from "../session/agentSession.js";
import { QuestionPrompt } from "./QuestionPrompt.js";
import { runCommand, type ProjectCommands } from "../commands.js";
import { isUnpriced, formatUSD } from "../cost/pricing.js";
import { PENNY_NAME, PENNY_VERSION } from "../version.js";

type Mode = "idle" | "busy" | "permission" | "question";

interface TranscriptItem {
  id: number;
  kind: "user" | "assistant" | "tool" | "notice" | "cost";
  text: string;
  level?: "info" | "warn" | "error";
}

export interface AppProps {
  session: SessionLike;
  model: string;
  cwd: string;
  todayCostAtStart: number;
  onResume: (sessionId: string) => void;
  initialNotices?: string[];
  /** Scripted demo: different banner and prompt hint. */
  demo?: boolean;
  /** Handoff / pickup / memory commands for this project. */
  project?: ProjectCommands;
  /** Called when the budget halts the session; returns lines to show. */
  onBudgetHalted?: () => string[];
  /** Sent once on mount, shown in the transcript as `label`. */
  initialPrompt?: { label: string; text: string };
}

export function App(props: AppProps): React.ReactElement {
  const { session, cwd, todayCostAtStart, onResume, initialNotices, demo, project, onBudgetHalted, initialPrompt } = props;
  const { exit } = useApp();

  const [items, setItems] = useState<TranscriptItem[]>([]);
  const [streaming, setStreaming] = useState("");
  const [mode, setMode] = useState<Mode>("idle");
  const [input, setInput] = useState("");
  const [model, setModelState] = useState(props.model);
  const modelRef = useRef(props.model);
  const setModel = (m: string) => {
    modelRef.current = m;
    setModelState(m);
  };
  const [sessionCost, setSessionCost] = useState(session.liveCostUsd());
  const [runCost, setRunCost] = useState(0);
  const [budget, setBudget] = useState(session.budgetStatus());
  const [contextTokens, setContextTokens] = useState(0);

  const [permission, setPermission] = useState<PermissionRequest | null>(null);
  const [permSelected, setPermSelected] = useState(0);

  const [question, setQuestion] = useState<QuestionRequest | null>(null);
  const [qIndex, setQIndex] = useState(0);
  const [optIndex, setOptIndex] = useState(0);
  const [selections, setSelections] = useState<Set<number>>(new Set());
  const answersRef = useRef<Record<string, string>>({});

  const idCounter = useRef(0);
  const nextId = () => ++idCounter.current;

  const pushItem = (kind: TranscriptItem["kind"], text: string, level?: TranscriptItem["level"]) => {
    setItems((prev) => [...prev, { id: nextId(), kind, text, level }]);
  };

  const refreshCost = () => {
    setSessionCost(session.liveCostUsd());
    setRunCost(session.spentThisRunUsd());
    setBudget(session.budgetStatus());
    setContextTokens(session.activity().contextTokens);
  };

  // Startup banner (once).
  useEffect(() => {
    const banner: TranscriptItem[] = demo
      ? [
          { id: nextId(), kind: "notice", text: `${PENNY_NAME} v${PENNY_VERSION} — demo mode`, level: "info" },
          { id: nextId(), kind: "notice", text: "A scripted agent on the real budget engine. No API calls, nothing billed.", level: "info" },
          { id: nextId(), kind: "notice", text: "Ask for anything, e.g. \"fix the flaky login test\", then press Enter.", level: "info" },
        ]
      : [
          { id: nextId(), kind: "notice", text: `${PENNY_NAME} v${PENNY_VERSION} — Powered by Claude`, level: "info" },
          { id: nextId(), kind: "notice", text: "Type /help for commands · Esc interrupts the agent · Ctrl+C exits", level: "info" },
        ];
    for (const note of initialNotices ?? []) {
      banner.push({ id: nextId(), kind: "notice", text: note, level: "warn" });
    }
    if (initialPrompt) banner.push({ id: nextId(), kind: "user", text: initialPrompt.label });
    setItems(banner);
    if (initialPrompt && session.send(initialPrompt.text)) setMode("busy");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Subscribe to normalized session events exactly once.
  useEffect(() => {
    const handler = (e: AppEvent) => {
      switch (e.type) {
        case "session-init":
          setModel(e.model);
          break;
        case "text-delta":
          setStreaming((s) => s + e.text);
          break;
        case "assistant-text":
          pushItem("assistant", e.text);
          setStreaming("");
          break;
        case "tool-start":
          // The plan box presents ExitPlanMode itself; a tool line would just repeat it.
          if (e.toolName !== "ExitPlanMode") pushItem("tool", `${e.toolName}${e.summary ? `  ${e.summary}` : ""}`);
          setStreaming("");
          break;
        case "usage":
          refreshCost();
          break;
        case "turn-complete":
          setStreaming("");
          // Attribute the turn's cost inline so spend is felt per action.
          if (!isUnpriced(modelRef.current) && e.turnCostUsd > 0) {
            pushItem("cost", `— ${formatUSD(e.turnCostUsd)} this turn`);
          }
          refreshCost();
          break;
        case "session-idle":
          setMode((m) => (m === "permission" || m === "question" ? m : "idle"));
          refreshCost();
          break;
        case "permission-request":
          setPermission(e.request);
          setPermSelected(0);
          setMode("permission");
          break;
        case "question-request":
          setQuestion(e.request);
          setQIndex(0);
          setOptIndex(0);
          setSelections(new Set());
          answersRef.current = {};
          setMode("question");
          break;
        case "notice":
          pushItem("notice", e.text, e.level);
          refreshCost();
          break;
        case "budget-halted":
          for (const line of onBudgetHalted?.() ?? []) pushItem("notice", line, "info");
          break;
        case "session-error":
          pushItem("notice", `Session error: ${e.message}`, "error");
          setMode("idle");
          break;
        case "status":
        case "thinking":
          break;
      }
    };
    session.onEvent(handler);
    return () => {
      session.off("event", handler);
    };
  }, [session]);

  const submit = async (raw: string) => {
    const text = raw.trim();
    setInput("");
    if (!text) return;

    if (text.startsWith("/")) {
      const result = await runCommand(text, {
        setModel: async (m) => {
          await session.setModel(m);
          setModel(m);
        },
        getModel: () => modelRef.current,
        setBudget: (usd) => {
          session.setBudget(usd);
          refreshCost();
        },
        costSnapshot: () => {
          const snap = session.meterSnapshot();
          return { sessionCostUsd: session.liveCostUsd(), turns: snap.turns };
        },
        budgetLine: () => {
          const b = session.budgetStatus();
          return b ? `Budget: ${Math.round(b.fraction * 100)}% of $${b.limitUsd.toFixed(2)}` : undefined;
        },
        clear: () => {
          setItems([]);
          setStreaming("");
        },
        listSessions: () => {
          // Injected by start.ts via closure on the session's cwd.
          return sessionLister();
        },
        resume: (sessionId) => onResume(sessionId),
        project,
        undo: () => session.undo(),
        effort: {
          get: () => session.effort(),
          set: async (level) => {
            await session.setEffort(level as Effort);
            refreshCost();
          },
        },
        mode: {
          get: () => session.mode(),
          set: async (m) => {
            await session.setMode(m);
            refreshCost();
          },
        },
        setLoopGuard: (on) => session.setLoopGuard(on),
        quit: () => {
          void session.dispose().then(() => exit());
        },
      });
      if (result.handled) {
        for (const line of result.lines) pushItem("notice", line, "info");
      }
      if (result.send && session.send(result.send)) setMode("busy");
      return;
    }

    pushItem("user", text);
    if (session.send(text)) setMode("busy");
  };

  // The single input path, dispatched by mode.
  useInput((inputChar, key) => {
    if (mode === "busy") {
      if (key.escape) void session.interrupt();
      return;
    }
    if (mode === "permission" && permission) {
      const n = choicesFor(permission.toolName).length;
      if (key.upArrow) setPermSelected((i) => (i + n - 1) % n);
      else if (key.downArrow) setPermSelected((i) => (i + 1) % n);
      else if (key.escape) resolvePermission(n - 1);
      else if (key.return) resolvePermission(permSelected);
      return;
    }
    if (mode === "question" && question) {
      const q = question.questions[qIndex];
      if (!q) return;
      if (key.upArrow) setOptIndex((i) => (i + q.options.length - 1) % q.options.length);
      else if (key.downArrow) setOptIndex((i) => (i + 1) % q.options.length);
      else if (inputChar === " " && q.multiSelect) {
        setSelections((prev) => {
          const next = new Set(prev);
          if (next.has(optIndex)) next.delete(optIndex);
          else next.add(optIndex);
          return next;
        });
      } else if (key.return) {
        advanceQuestion();
      }
      return;
    }
  });

  const resolvePermission = (choiceIndex: number) => {
    if (!permission) return;
    const choice = choicesFor(permission.toolName)[choiceIndex];
    if (choice.key === "plan-auto" || choice.key === "plan-ask") {
      const mode = choice.key === "plan-auto" ? "acceptEdits" : "default";
      permission.resolve({ behavior: "allow", updatedInput: permission.input, mode });
      pushItem("notice", mode === "acceptEdits" ? "Plan approved: the agent will edit without asking." : "Plan approved: the agent will ask before each edit.", "info");
      setPermission(null);
      setMode("busy");
      return;
    }
    if (choice.key === "plan-keep") {
      permission.resolve({ behavior: "deny", message: "The user wants to keep planning. Refine the plan; don't start editing yet." });
      setPermission(null);
      setMode("busy");
      return;
    }
    if (choice.key === "deny") {
      permission.resolve({ behavior: "deny", message: "User denied this action." });
      pushItem("notice", `Denied ${permission.toolName}.`, "warn");
    } else {
      permission.resolve({
        behavior: "allow",
        updatedInput: permission.input,
        persist: choice.key === "allow-always",
      });
    }
    setPermission(null);
    setMode("busy");
  };

  const advanceQuestion = () => {
    if (!question) return;
    const q = question.questions[qIndex];
    const answer = q.multiSelect
      ? [...selections].map((i) => q.options[i]?.label).filter(Boolean).join(", ")
      : q.options[optIndex]?.label ?? "";
    answersRef.current[q.question] = answer;

    if (qIndex + 1 < question.questions.length) {
      setQIndex(qIndex + 1);
      setOptIndex(0);
      setSelections(new Set());
    } else {
      question.resolve(answersRef.current);
      setQuestion(null);
      setMode("busy");
    }
  };

  const composerActive = mode === "idle" || mode === "busy";
  const unpriced = isUnpriced(model);

  return (
    <Box flexDirection="column">
      <Static items={items}>
        {(item) => <TranscriptLine key={item.id} item={item} />}
      </Static>

      {streaming && (
        <Box>
          <Text>{streaming}</Text>
        </Box>
      )}

      {mode === "permission" && permission && (
        <PermissionPrompt
          request={permission}
          selected={permSelected}
          cwd={cwd}
          planEstimate={(() => {
            if (permission.toolName !== "ExitPlanMode") return undefined;
            const e = planEstimate(String(permission.input.plan ?? ""), model, session.activity().contextTokens);
            return e
              ? `Carrying this out: about ${e.steps} steps, ~${e.turns} turns · ≤ ${formatUSD(e.cachedUsd)} with caching (≤ ${formatUSD(e.noCacheUsd)} worst case)`
              : undefined;
          })()}
        />
      )}
      {mode === "question" && question && (
        <QuestionPrompt
          questions={question.questions}
          questionIndex={qIndex}
          optionIndex={optIndex}
          selections={selections}
        />
      )}

      <Box marginTop={1}>
        <StatusLine
          model={model}
          cwd={cwd}
          sessionCostUsd={sessionCost}
          todayCostUsd={todayCostAtStart + runCost}
          budget={budget}
          busy={mode === "busy"}
          unpriced={unpriced}
          contextTokens={contextTokens}
          mode={session.mode()}
          effort={session.effort()}
        />
      </Box>

      {composerActive && (
        <Box>
          <Text color="cyan">{mode === "busy" ? "… " : "› "}</Text>
          <TextInput
            value={input}
            onChange={setInput}
            onSubmit={submit}
            focus={composerActive}
            placeholder={
              mode === "busy"
                ? "queue a follow-up… (Esc interrupts)"
                : budget?.state === "halted"
                  ? "budget exhausted — /budget <usd> to continue"
                  : demo
                    ? "fix the flaky login test"
                    : "ask anything, or /help"
            }
          />
        </Box>
      )}
    </Box>
  );
}

function TranscriptLine({ item }: { item: TranscriptItem }): React.ReactElement {
  switch (item.kind) {
    case "user":
      return (
        <Box>
          <Text color="cyan">› </Text>
          <Text>{item.text}</Text>
        </Box>
      );
    case "assistant":
      return <Text>{item.text}</Text>;
    case "tool":
      return <Text dimColor>⏺ {item.text}</Text>;
    case "cost":
      return <Text color="cyan" dimColor>{item.text}</Text>;
    case "notice": {
      const color = item.level === "error" ? "red" : item.level === "warn" ? "yellow" : "gray";
      return <Text color={color}>{item.text}</Text>;
    }
  }
}

// Set by start.ts so /resume can list sessions for the current cwd.
let sessionLister: () => { sessionId: string; firstPrompt: string; lastActive: string }[] = () => [];
export function setSessionLister(fn: typeof sessionLister): void {
  sessionLister = fn;
}
