// Files an agent wrote through the shell rather than its edit tools.
//
// Agents often create files with `cat > file <<'EOF' … EOF` (Claude Code does
// this a lot in the desktop app) or patch them with a short Python script that
// calls `s.replace(old, new)`. Neither shows up as an Edit/Write tool call, so
// without this, blame and handoffs would miss most of a session's work.
//
// This is deliberately conservative: it recognises those two shapes and
// nothing else (no sed, no arbitrary scripts). A missed write only means a line
// shows as "not from a tracked AI session"; a wrong one would misattribute.

import os from "node:os";
import path from "node:path";
import { addedLines } from "./types.js";

export interface ShellWrite {
  /** Absolute path. */
  file: string;
  added: string[];
}

const unquote = (s: string) => s.replace(/^(['"])(.*)\1$/, "$2");

function resolveIn(dir: string, p: string): string {
  const q = unquote(p.trim());
  if (q === "~" || q.startsWith("~/")) return path.join(os.homedir(), q.slice(1));
  return path.resolve(dir, q);
}

const HEREDOC = /<<-?\s*(['"]?)([A-Za-z_][\w]*)\1/;
// `cat > f <<EOF`, `cat <<'EOF' > f`, `cat >> f <<EOF`, `tee f <<EOF`, `tee -a f <<EOF`
const CAT_TARGET = /\bcat\b[^|;&]*?>{1,2}\s*("[^"]+"|'[^']+'|[^\s;&|<>]+)/;
const TEE_TARGET = /\btee\s+(?:-a\s+)?("[^"]+"|'[^']+'|[^\s;&|<>]+)/;
const CD = /^\s*cd\s+("[^"]+"|'[^']+'|[^\s;&|]+)\s*$/;

/** Python `name = 'file'` assignments and `.replace(old, new)` calls in a heredoc'd script. */
function pythonReplaceWrites(script: string, dir: string): ShellWrite[] {
  const file = /^\s*p\s*=\s*(['"])([^'"\n]+)\1/m.exec(script)?.[2] ?? /open\(\s*(['"])([^'"\n]+)\1\s*\)\.read\(\)/.exec(script)?.[2];
  if (!file) return [];
  const added: string[] = [];
  const re = /\.replace\(\s*("""|'''|"|')([\s\S]*?)\1\s*,\s*("""|'''|"|')([\s\S]*?)\3\s*[,)]/g;
  for (let m = re.exec(script); m; m = re.exec(script)) added.push(...addedLines(m[2], m[4]));
  return added.length ? [{ file: resolveIn(dir, file), added }] : [];
}

/**
 * Pure: the file writes in one shell command run from `cwd`. Leading `cd X &&`
 * segments move the directory the same way the shell would.
 */
export function shellFileWrites(command: string, cwd: string): ShellWrite[] {
  const out: ShellWrite[] = [];
  let dir = cwd;
  const lines = command.split("\n");
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const doc = HEREDOC.exec(line);
    // Directory changes before the heredoc on this line (or on a line without one).
    const head = doc ? line.slice(0, doc.index) : line;
    const segments = head.split(/&&|;/);
    for (const seg of segments.slice(0, doc ? -1 : undefined)) {
      const cd = CD.exec(seg);
      if (cd) dir = resolveIn(dir, cd[1]);
    }
    if (!doc) continue;

    const delim = doc[2];
    const body: string[] = [];
    let j = i + 1;
    for (; j < lines.length; j++) {
      if (lines[j].replace(/^\t+/, "") === delim) break;
      body.push(lines[j]);
    }
    const seg = segments[segments.length - 1] + line.slice(doc.index);
    const target = CAT_TARGET.exec(seg) ?? TEE_TARGET.exec(seg);
    if (target) out.push({ file: resolveIn(dir, target[1]), added: body });
    else if (/\bpython3?\b/.test(seg)) out.push(...pythonReplaceWrites(body.join("\n"), dir));
    i = j;
  }
  return out.filter((w) => w.added.length > 0);
}
