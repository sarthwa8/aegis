import React, { useEffect, useState } from "react";
import { getReport, type ReportResponse } from "../lib/api.js";
import { formatUSD, formatTokens, barWidths, dimensionLabel, shortProject } from "../lib/format.js";

const DIMENSIONS = ["developer", "project", "model", "day"] as const;
const WINDOWS: { label: string; days?: number }[] = [
  { label: "7d", days: 7 },
  { label: "30d", days: 30 },
  { label: "90d", days: 90 },
  { label: "All", days: undefined },
];

export function Dashboard(): React.ReactElement {
  const [by, setBy] = useState<string>("developer");
  const [win, setWin] = useState<number>(1); // index into WINDOWS (default 30d)
  const [data, setData] = useState<ReportResponse | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let live = true;
    setLoading(true);
    setError("");
    getReport(by, WINDOWS[win].days)
      .then((d) => live && setData(d))
      .catch((e) => live && setError(e instanceof Error ? e.message : "Failed to load."))
      .finally(() => live && setLoading(false));
    return () => {
      live = false;
    };
  }, [by, win]);

  const rows = data?.rows ?? [];
  const widths = barWidths(rows.map((r) => r.costUsd));
  const turns = rows.reduce((s, r) => s + r.turns, 0);
  const top = rows[0];

  return (
    <>
      <div className="tiles">
        <div className="tile">
          <div className="label">Total spend</div>
          <div className="value">{data ? formatUSD(data.totalUsd) : "—"}</div>
          <div className="sub">{WINDOWS[win].days ? `last ${WINDOWS[win].days} days` : "all time"}</div>
        </div>
        <div className="tile">
          <div className="label">Top {by === "day" ? "day" : by}</div>
          <div className="value">{top ? formatUSD(top.costUsd) : "—"}</div>
          <div className="sub">{top ? label(by, top.key) : "no activity"}</div>
        </div>
        <div className="tile">
          <div className="label">Turns</div>
          <div className="value">{turns.toLocaleString("en-US")}</div>
          <div className="sub">{rows.length} {dimensionLabel(by).toLowerCase()}{rows.length === 1 ? "" : "s"}</div>
        </div>
      </div>

      <div className="controls">
        <div className="seg" role="tablist" aria-label="Group by">
          {DIMENSIONS.map((d) => (
            <button key={d} className={by === d ? "on" : ""} onClick={() => setBy(d)}>{dimensionLabel(d)}</button>
          ))}
        </div>
        <div className="seg" role="tablist" aria-label="Time window">
          {WINDOWS.map((w, i) => (
            <button key={w.label} className={win === i ? "on" : ""} onClick={() => setWin(i)}>{w.label}</button>
          ))}
        </div>
      </div>

      {loading && <div className="loading">Loading…</div>}
      {error && <div className="error">{error}</div>}
      {!loading && !error && rows.length === 0 && <div className="loading">No spend recorded in this window.</div>}

      {!loading && !error && rows.length > 0 && (
        <div className="rows">
          {rows.map((r, i) => (
            <div className="brow" key={r.key}>
              <div className="k" title={r.key}>{label(by, r.key)}</div>
              <div className="bar"><span style={{ width: `${widths[i]}%` }} /></div>
              <div className="cost">{formatUSD(r.costUsd)}</div>
              <div className="toks">{formatTokens(r.inputTokens + r.outputTokens)} tok</div>
            </div>
          ))}
        </div>
      )}
    </>
  );
}

function label(by: string, key: string): string {
  return by === "project" ? shortProject(key) : key;
}
