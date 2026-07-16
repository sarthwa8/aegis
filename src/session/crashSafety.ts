// Crash-safe accounting: if the process dies while a turn is in flight, the
// SDK's result message (and thus our ledger write) never arrives. We can't
// recover the spend of an interrupted turn, but we CAN mark the session so the
// next launch offers to resume it, and we flush any open debug stream.
//
// Ledger writes themselves are already synchronous-on-turn-complete, so a crash
// loses at most the in-flight turn — never a recorded one.

import { markInterrupted } from "./store.js";

export interface CrashSafetyHooks {
  /** Current session id, or undefined before init. */
  getSessionId: () => string | undefined;
  /** True while a turn is running (nothing to mark if idle). */
  isBusy: () => boolean;
  /** Flush/close any buffered writers (e.g. the --debug-json stream). */
  flush?: () => void;
}

let installed = false;

/** Idempotently install process-level handlers. Returns a disposer. */
export function installCrashSafety(hooks: CrashSafetyHooks): () => void {
  if (installed) return () => {};
  installed = true;

  const mark = () => {
    try {
      const id = hooks.getSessionId();
      if (id && hooks.isBusy()) markInterrupted(id);
      hooks.flush?.();
    } catch {
      // never throw from a termination path
    }
  };

  // 'exit' must be synchronous — markInterrupted and flush both are.
  const onExit = () => mark();
  const onSignal = (signal: NodeJS.Signals) => {
    mark();
    // Re-raise default behavior so the process actually terminates.
    process.exit(signal === "SIGINT" ? 130 : 143);
  };
  const onFatal = (err: unknown) => {
    mark();
    process.stderr.write(`\nAegis crashed: ${err instanceof Error ? err.stack ?? err.message : String(err)}\n`);
    process.exit(1);
  };

  process.on("exit", onExit);
  process.on("SIGTERM", onSignal);
  process.on("uncaughtException", onFatal);
  process.on("unhandledRejection", onFatal);

  return () => {
    process.off("exit", onExit);
    process.off("SIGTERM", onSignal);
    process.off("uncaughtException", onFatal);
    process.off("unhandledRejection", onFatal);
    installed = false;
  };
}
