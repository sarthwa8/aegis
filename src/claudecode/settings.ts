// Add or remove Penny's status line and budget hook in a Claude Code
// settings.json. Pure: settings object in, settings object out. Anything that
// isn't Penny's is left exactly as it was.

export const MARK_STATUSLINE = "cc statusline";
export const MARK_GUARD = "cc guard";
export const MARK_HANDOFF = "cc handoff";

type Settings = Record<string, unknown>;
interface HookEntry {
  type: string;
  command: string;
  timeout?: number;
}
interface HookMatcher {
  matcher?: string;
  hooks: HookEntry[];
}

export interface InstallResult {
  settings: Settings;
  statusLine: "installed" | "already" | "kept-existing";
  guard: "installed" | "already";
}

export function installPenny(existing: Settings, pennyCommand: string, opts: { force?: boolean } = {}): InstallResult {
  const settings: Settings = structuredClone(existing);

  let statusLine: InstallResult["statusLine"];
  const current = settings.statusLine as { command?: string } | undefined;
  if (current?.command?.includes(MARK_STATUSLINE)) {
    statusLine = "already";
    settings.statusLine = { type: "command", command: `${pennyCommand} ${MARK_STATUSLINE}`, padding: 0 };
  } else if (current && !opts.force) {
    statusLine = "kept-existing";
  } else {
    statusLine = "installed";
    settings.statusLine = { type: "command", command: `${pennyCommand} ${MARK_STATUSLINE}`, padding: 0 };
  }

  const hooks = (settings.hooks ?? {}) as Record<string, HookMatcher[]>;
  const pre = Array.isArray(hooks.PreToolUse) ? hooks.PreToolUse : [];
  const has = pre.some((m) => m.hooks?.some((h) => h.command?.includes(MARK_GUARD)));
  const guard: InstallResult["guard"] = has ? "already" : "installed";
  const cleaned = pre
    .map((m) => ({ ...m, hooks: (m.hooks ?? []).filter((h) => !h.command?.includes(MARK_GUARD)) }))
    .filter((m) => m.hooks.length > 0);
  cleaned.push({ matcher: "*", hooks: [{ type: "command", command: `${pennyCommand} ${MARK_GUARD}`, timeout: 10 }] });
  // SessionEnd: write a handoff when a session that changed files closes.
  const end = (Array.isArray(hooks.SessionEnd) ? hooks.SessionEnd : [])
    .map((m) => ({ ...m, hooks: (m.hooks ?? []).filter((h) => !h.command?.includes(MARK_HANDOFF)) }))
    .filter((m) => m.hooks.length > 0);
  end.push({ hooks: [{ type: "command", command: `${pennyCommand} ${MARK_HANDOFF}`, timeout: 15 }] });
  settings.hooks = { ...hooks, PreToolUse: cleaned, SessionEnd: end };

  return { settings, statusLine, guard };
}

export function uninstallPenny(existing: Settings): { settings: Settings; removed: string[] } {
  const settings: Settings = structuredClone(existing);
  const removed: string[] = [];
  const sl = settings.statusLine as { command?: string } | undefined;
  if (sl?.command?.includes(MARK_STATUSLINE)) {
    delete settings.statusLine;
    removed.push("status line");
  }
  const hooks = settings.hooks as Record<string, HookMatcher[]> | undefined;
  if (hooks && Array.isArray(hooks.SessionEnd)) {
    const kept = hooks.SessionEnd
      .map((m) => ({ ...m, hooks: (m.hooks ?? []).filter((h) => !h.command?.includes(MARK_HANDOFF)) }))
      .filter((m) => m.hooks.length > 0);
    if (kept.length < hooks.SessionEnd.length || kept.reduce((n, m) => n + m.hooks.length, 0) < hooks.SessionEnd.reduce((n, m) => n + (m.hooks?.length ?? 0), 0)) removed.push("handoff hook");
    if (kept.length) hooks.SessionEnd = kept;
    else delete hooks.SessionEnd;
  }
  if (hooks && Array.isArray(hooks.PreToolUse)) {
    const before = hooks.PreToolUse.reduce((n, m) => n + (m.hooks?.length ?? 0), 0);
    const kept = hooks.PreToolUse
      .map((m) => ({ ...m, hooks: (m.hooks ?? []).filter((h) => !h.command?.includes(MARK_GUARD)) }))
      .filter((m) => m.hooks.length > 0);
    const after = kept.reduce((n, m) => n + m.hooks.length, 0);
    if (after < before) removed.push("budget guard hook");
    if (kept.length) hooks.PreToolUse = kept;
    else delete hooks.PreToolUse;
    if (Object.keys(hooks).length === 0) delete settings.hooks;
  }
  return { settings, removed };
}

export function pennyInstalled(settings: Settings): { statusLine: boolean; guard: boolean } {
  const sl = settings.statusLine as { command?: string } | undefined;
  const pre = ((settings.hooks as Record<string, HookMatcher[]> | undefined)?.PreToolUse ?? []) as HookMatcher[];
  return {
    statusLine: Boolean(sl?.command?.includes(MARK_STATUSLINE)),
    guard: pre.some((m) => m.hooks?.some((h) => h.command?.includes(MARK_GUARD))),
  };
}
