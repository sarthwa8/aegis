// The permission bridge: the SDK's canUseTool callback runs in async-land and
// needs an answer from the Ink UI. We create a deferred promise, emit a request
// event, and let the UI resolve it. AskUserQuestion is routed to a separate
// question event. Once the budget governor halts, tool calls are denied here —
// enforcement at the tool boundary is stronger than interrupt() alone.

import type { CanUseTool, PermissionResult, PermissionUpdate } from "@anthropic-ai/claude-agent-sdk";
import type { AppEvent, QuestionSpec } from "./events.js";

let counter = 0;
const nextId = () => `req-${++counter}`;

export interface PermissionBridgeDeps {
  emit: (event: AppEvent) => void;
  /** True when the budget governor has halted — deny everything. */
  isHalted: () => boolean;
  /** Told about every denied call, so activity tracking can drop it. */
  onDenied?: (toolUseId: string | undefined) => void;
  /** Told when an approval switches the session's permission mode (plan approval). */
  onModeChange?: (mode: "default" | "acceptEdits") => void;
}

export function createCanUseTool(deps: PermissionBridgeDeps): CanUseTool {
  return async (toolName, input, options): Promise<PermissionResult> => {
    const toolUseId = (options as { toolUseID?: string }).toolUseID;
    const denied = (message: string): PermissionResult => {
      deps.onDenied?.(toolUseId);
      return { behavior: "deny", message };
    };
    if (deps.isHalted()) {
      deps.onDenied?.(toolUseId);
      return {
        behavior: "deny",
        message: "Session budget exhausted — tool blocked. Raise the budget with /budget to continue.",
      };
    }

    if (toolName === "AskUserQuestion") {
      return handleQuestion(deps, input, options.signal);
    }

    const suggestions: PermissionUpdate[] = options.suggestions ?? [];
    return new Promise<PermissionResult>((resolve) => {
      const id = nextId();

      const onAbort = () => {
        resolve(denied("Interrupted by user."));
      };
      options.signal.addEventListener("abort", onAbort, { once: true });

      deps.emit({
        type: "permission-request",
        request: {
          id,
          toolName,
          input,
          title: options.title,
          decisionReason: options.decisionReason,
          blockedPath: options.blockedPath,
          suggestions,
          resolve: (resolution) => {
            options.signal.removeEventListener("abort", onAbort);
            if (resolution.behavior === "deny") {
              resolve(denied(resolution.message));
              return;
            }
            const result: PermissionResult = {
              behavior: "allow",
              updatedInput: resolution.updatedInput,
            };
            if (resolution.mode) {
              result.updatedPermissions = [{ type: "setMode", mode: resolution.mode, destination: "session" }];
              deps.onModeChange?.(resolution.mode);
            } else if (resolution.persist) {
              // Echo only rules the SDK offered for local settings, so "always
              // allow" persists to .claude/settings.local.json.
              result.updatedPermissions = suggestions.filter(
                (s) => (s as { destination?: string }).destination === "localSettings",
              );
            }
            resolve(result);
          },
        },
      });
    });
  };
}

function handleQuestion(
  deps: PermissionBridgeDeps,
  input: Record<string, unknown>,
  signal: AbortSignal,
): Promise<PermissionResult> {
  const questions = (input.questions as QuestionSpec[]) ?? [];
  return new Promise<PermissionResult>((resolve) => {
    const id = nextId();

    const onAbort = () => resolve({ behavior: "deny", message: "Interrupted by user." });
    signal.addEventListener("abort", onAbort, { once: true });

    deps.emit({
      type: "question-request",
      request: {
        id,
        questions,
        resolve: (answers) => {
          signal.removeEventListener("abort", onAbort);
          resolve({
            behavior: "allow",
            updatedInput: { ...input, answers },
          });
        },
      },
    });
  });
}
