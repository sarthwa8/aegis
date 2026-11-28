// AppEvent: the normalized event surface the UI and cost meter consume.
// The session layer is the ONE place that touches raw SDK message types; it
// translates them into these events. When SDK shapes drift, only agentSession.ts
// changes — the UI and cost engine are insulated.

import type { TokenUsage } from "../cost/pricing.js";

export interface PermissionRequest {
  id: string;
  toolName: string;
  input: Record<string, unknown>;
  /** Rendered prompt sentence from the SDK, when present. */
  title?: string;
  /** SDK's own reason this was routed to a prompt (rule/mode/classifier). */
  decisionReason?: string;
  /** Path outside allowed directories that triggered the request, if any. */
  blockedPath?: string;
  suggestions: unknown[]; // PermissionUpdate[] — echoed back opaquely
  resolve: (result: PermissionResolution) => void;
}

export type PermissionResolution =
  | { behavior: "allow"; updatedInput: Record<string, unknown>; persist?: boolean; mode?: "default" | "acceptEdits" }
  | { behavior: "deny"; message: string };

export interface QuestionRequest {
  id: string;
  questions: QuestionSpec[];
  resolve: (answers: Record<string, string>) => void;
}

export interface QuestionSpec {
  question: string;
  header: string;
  multiSelect: boolean;
  options: { label: string; description: string }[];
}

export type AppEvent =
  | { type: "session-init"; sessionId: string; model: string; tools: string[] }
  | { type: "assistant-text"; text: string }
  | { type: "text-delta"; text: string }
  | { type: "thinking"; text: string }
  | { type: "tool-start"; toolName: string; summary: string; toolUseId: string }
  | { type: "usage"; usage: TokenUsage }
  | { type: "turn-complete"; turnCostUsd: number; reportedCostUsd?: number; usage?: TokenUsage; isError: boolean; subtype: string }
  | { type: "permission-request"; request: PermissionRequest }
  | { type: "question-request"; request: QuestionRequest }
  | { type: "status"; text: string }
  | { type: "notice"; text: string; level: "info" | "warn" | "error" }
  | { type: "session-error"; message: string }
  | { type: "session-idle" }
  /** The budget governor just halted the session (after the wrap-up turn). */
  | { type: "budget-halted" };
