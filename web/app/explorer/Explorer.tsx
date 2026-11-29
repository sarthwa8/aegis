"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { buildDataset, continuousDays, rollup, type Dataset, type InputFile } from "@/lib/explorer";
import { sampleLedger } from "@/lib/sample";

const usd = (n: number) => (n >= 0.995 ? `$${n.toFixed(2)}` : `$${n.toFixed(4)}`);
const usdShort = (n: number) => (n === 0 ? "$0" : n >= 100 ? `$${Math.round(n)}` : n >= 1 ? `$${n.toFixed(2)}` : `$${n.toFixed(3)}`);
const tokens = (n: number) => (n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${Math.round(n / 1e3)}k` : String(n));

function shortPath(p: string): string {
  if (!p) return "(unknown)";
  const parts = p.split(/[\\/]/).filter(Boolean);
  return parts.length <= 2 ? p : `…/${parts.slice(-2).join("/")}`;
}

async function readFiles(list: FileList | File[]): Promise<InputFile[]> {
  const files = [...list].filter((f) => f.name.endsWith(".jsonl"));
  return Promise.all(
    files.map(async (f) => ({ name: (f as File & { webkitRelativePath?: string }).webkitRelativePath || f.name, text: await f.text() })),
  );
}

export function Explorer() {
  const [data, setData] = useState<Dataset | null>(null);
  const [label, setLabel] = useState("");
  const [status, setStatus] = useState<{ text: string; error?: boolean } | null>(null);
  const [over, setOver] = useState(false);
  const folderRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    folderRef.current?.setAttribute("webkitdirectory", "");
  }, []);

  const load = useCallback(async (files: InputFile[], what: string) => {
    if (files.length === 0) {
      setStatus({ text: "No .jsonl files there. Choose ~/.penny/ledger.jsonl or your ~/.claude/projects folder.", error: true });
      return;
    }
    setStatus({ text: `Reading ${files.length} file${files.length === 1 ? "" : "s"}…` });
    const ds = await buildDataset(files);
    if (ds.sessions.length === 0) {
      setStatus({ text: "Those files contain no priced usage. Expected a Penny ledger or Claude Code transcripts.", error: true });
      return;
    }
    setData(ds);
    setLabel(what);
    setStatus(null);
  }, []);

  const loadSample = useCallback(async () => {
    setStatus({ text: "Generating sample data…" });
    await load([{ name: "sample-ledger.jsonl", text: await sampleLedger() }], "Sample data: a made-up month across three projects");
  }, [load]);

  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("sample")) void loadSample();
  }, [loadSample]);

  const r = useMemo(() => (data ? rollup(data.sessions) : null), [data]);

  return (
    <>
      <div
        className={`drop${over ? " over" : ""}`}
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={async (e) => {
          e.preventDefault();
          setOver(false);
          await load(await readFiles(e.dataTransfer.files), `${e.dataTransfer.files.length} dropped file${e.dataTransfer.files.length === 1 ? "" : "s"}`);
        }}
      >
        <h2>Drop files here, or choose them</h2>
        <div className="row">
          <label className="btn btn-primary">
            Choose files
            <input
              type="file"
              accept=".jsonl"
              multiple
              hidden
              onChange={async (e) => e.target.files && (await load(await readFiles(e.target.files), `${e.target.files.length} file${e.target.files.length === 1 ? "" : "s"}`))}
            />
          </label>
          <label className="btn btn-plain">
            Choose a folder
            <input
              ref={folderRef}
              type="file"
              hidden
              onChange={async (e) => e.target.files && (await load(await readFiles(e.target.files), "your folder"))}
            />
          </label>
          <button type="button" className="btn btn-plain" onClick={loadSample}>
            Use sample data
          </button>
        </div>
        <p className="hint">
          Penny keeps its ledger at <code>~/.penny/ledger.jsonl</code>. Claude Code keeps transcripts in{" "}
          <code>~/.claude/projects</code>; choose that folder to see all of it. On macOS, press <kbd>⌘ ⇧ .</kbd> in the file
          picker to show hidden folders. Everything is read in this tab. Nothing is uploaded.
        </p>
      </div>
      {status && <p className={`status-msg${status.error ? " error" : ""}`} role="status">{status.text}</p>}
      {data && r && <Results data={data} r={r} label={label} />}
    </>
  );
}

function Results({ data, r, label }: { data: Dataset; r: ReturnType<typeof rollup>; label: string }) {
  const days = continuousDays(r.days);
  const activeDays = r.days.filter((d) => d.costUsd > 0).length;
  const maxProject = Math.max(...r.byProject.map((p) => p.costUsd));
  const maxModel = Math.max(...r.byModel.map((m) => m.costUsd));
  const maxWhatIf = Math.max(r.totalUsd, ...r.whatIf.map((w) => w.costUsd));

  return (
    <div aria-live="polite">
      <div className="summary" style={{ marginTop: 32 }}>
        <div>
          <div className="n">{usd(r.totalUsd)}</div>
          <div className="l">total spend</div>
        </div>
        <div>
          <div className="n">{r.sessions}</div>
          <div className="l">sessions</div>
        </div>
        <div>
          <div className="n">{activeDays}</div>
          <div className="l">days with spend</div>
        </div>
        <div>
          <div className="n">{Math.round(r.cacheShare * 100)}%</div>
          <div className="l">of input read from cache</div>
        </div>
      </div>
      <div className="verify">
        <span className="pill dim">{label}</span>
        {r.bySource.penny > 0 && <span className="pill dim">Penny {usd(r.bySource.penny)}</span>}
        {r.bySource["claude-code"] > 0 && <span className="pill dim">Claude Code {usd(r.bySource["claude-code"])} at API prices</span>}
        {data.ledgers.map((l) =>
          l.chain.valid ? (
            <span key={l.file} className="pill ok">
              Ledger verified: {l.chain.chainedCount} records, chain intact
            </span>
          ) : (
            <span key={l.file} className="pill bad">
              Ledger chain broken at record {l.chain.brokenAt}: a record was edited or reordered
            </span>
          ),
        )}
        {data.skippedFiles.length > 0 && <span className="pill dim">{data.skippedFiles.length} unrecognized file(s) skipped</span>}
      </div>

      <section className="panel">
        <h2>Spend by day</h2>
        <DayChart days={days} />
      </section>

      <div className="grid2">
        <section className="panel">
          <h2>By project</h2>
          <div className="hbars">
            {r.byProject.slice(0, 8).map((p) => (
              <div className="hbar" key={p.key}>
                <span className="k" title={p.key}>
                  {shortPath(p.key)} <span style={{ color: "var(--ink-faint)" }}>{p.sessions} session{p.sessions === 1 ? "" : "s"}</span>
                </span>
                <span className="v">{usd(p.costUsd)}</span>
                <span className="track">
                  <span className="fill" style={{ width: `${(p.costUsd / maxProject) * 100}%`, display: "block" }} />
                </span>
              </div>
            ))}
          </div>
        </section>
        <section className="panel">
          <h2>By model</h2>
          <div className="hbars">
            {r.byModel.map((m) => (
              <div className="hbar" key={m.key}>
                <span className="k">
                  {m.key}{" "}
                  <span style={{ color: "var(--ink-faint)" }}>
                    {tokens(m.tokens.input + m.tokens.cacheRead + m.tokens.cacheWrite)} in · {tokens(m.tokens.output)} out
                  </span>
                </span>
                <span className="v">{usd(m.costUsd)}</span>
                <span className="track">
                  <span className="fill" style={{ width: `${(m.costUsd / maxModel) * 100}%`, display: "block" }} />
                </span>
              </div>
            ))}
          </div>
        </section>
      </div>

      <section className="panel">
        <h2>Most expensive sessions</h2>
        <div className="scroll">
          <table className="data">
            <thead>
              <tr>
                <th>Session</th>
                <th>Project</th>
                <th>Last active</th>
                <th className="num">Turns</th>
                <th className="num">Cost</th>
              </tr>
            </thead>
            <tbody>
              {r.top.map((s) => (
                <tr key={`${s.source}-${s.id}`}>
                  <td>
                    {s.firstPrompt ? s.firstPrompt.replace(/\s+/g, " ").slice(0, 70) : <span className="muted">{s.id.slice(0, 12)}</span>}{" "}
                    <span className="src">{s.source === "penny" ? "Penny" : "Claude Code"}</span>
                    {s.branch && <div className="muted">{s.branch}</div>}
                  </td>
                  <td title={s.project}>{shortPath(s.project)}</td>
                  <td>{s.lastAt ? new Date(s.lastAt).toLocaleDateString() : "—"}</td>
                  <td className="num">{s.turns}</td>
                  <td className="num">{usd(s.costUsd)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="panel">
        <h2>The same work on other models</h2>
        <p className="sub">Your exact token counts repriced at each model&apos;s list price. Quality differs between models; this is the cost side only.</p>
        <div className="hbars">
          <div className="hbar">
            <span className="k">What you spent</span>
            <span className="v">{usd(r.totalUsd)}</span>
            <span className="track">
              <span className="fill actual" style={{ width: `${(r.totalUsd / maxWhatIf) * 100}%`, display: "block" }} />
            </span>
          </div>
          {r.whatIf.map((w) => (
            <div className="hbar" key={w.model}>
              <span className="k">{w.model}</span>
              <span className="v">
                {usd(w.costUsd)}{" "}
                <span style={{ color: w.costUsd < r.totalUsd ? "var(--ok)" : "var(--ink-faint)" }}>
                  {w.costUsd < r.totalUsd ? `−${Math.round((1 - w.costUsd / r.totalUsd) * 100)}%` : `+${Math.round((w.costUsd / r.totalUsd - 1) * 100)}%`}
                </span>
              </span>
              <span className="track">
                <span className="fill alt" style={{ width: `${(w.costUsd / maxWhatIf) * 100}%`, display: "block" }} />
              </span>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

function DayChart({ days }: { days: { day: string; costUsd: number }[] }) {
  if (days.length === 0) return null;
  const W = 960;
  const H = 220;
  const padL = 52;
  const padB = 26;
  const padT = 8;
  const max = Math.max(...days.map((d) => d.costUsd));
  const nice = niceCeil(max);
  const bw = (W - padL) / days.length;
  const y = (v: number) => padT + (H - padT - padB) * (1 - v / nice);
  const ticks = [0, nice / 2, nice];
  const labelEvery = Math.max(1, Math.ceil(days.length / 8));
  return (
    <svg className="chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Daily spend over ${days.length} days, peaking at ${usd(max)}.`}>
      {ticks.map((t) => (
        <g key={t}>
          <line className="grid" x1={padL} x2={W} y1={y(t)} y2={y(t)} />
          <text className="axis" x={padL - 8} y={y(t) + 4} textAnchor="end">
            {usdShort(t)}
          </text>
        </g>
      ))}
      {days.map((d, i) => {
        const h = H - padB - y(d.costUsd);
        return (
          <g key={d.day}>
            {d.costUsd > 0 && (
              <rect className="bar" x={padL + i * bw + bw * 0.15} y={y(d.costUsd)} width={Math.max(1, bw * 0.7)} height={Math.max(1, h)} rx={2}>
                <title>{`${d.day}: ${usd(d.costUsd)}`}</title>
              </rect>
            )}
            {i % labelEvery === 0 && (
              <text className="axis" x={padL + i * bw + bw / 2} y={H - 6} textAnchor="middle">
                {d.day.slice(5)}
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
}

function niceCeil(v: number): number {
  if (v <= 0) return 1;
  const exp = 10 ** Math.floor(Math.log10(v));
  for (const m of [1, 2, 2.5, 5, 10]) if (m * exp >= v) return m * exp;
  return 10 * exp;
}
