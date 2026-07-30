import React, { useEffect, useState } from "react";
import { getPolicy, putPolicy, type OrgPolicy } from "../lib/api.js";
import { currentIdentity } from "../lib/auth.js";

export function Policy(): React.ReactElement {
  const id = currentIdentity();
  const isAdmin = id?.role === "admin" || id?.role === "owner";

  const [policy, setPolicy] = useState<OrgPolicy>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    getPolicy()
      .then((r) => setPolicy(r.policy ?? {}))
      .catch((e) => setError(e instanceof Error ? e.message : "Failed to load."))
      .finally(() => setLoading(false));
  }, []);

  function num(v: string): number | undefined {
    const n = parseFloat(v);
    return Number.isFinite(n) && n > 0 ? n : undefined;
  }
  function list(v: string): string[] | undefined {
    const arr = v.split(",").map((s) => s.trim()).filter(Boolean);
    return arr.length ? arr : undefined;
  }

  async function save(e: React.FormEvent): Promise<void> {
    e.preventDefault();
    setBusy(true);
    setError("");
    setSaved(false);
    try {
      const r = await putPolicy(policy);
      setPolicy(r.policy);
      setSaved(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Save failed.");
    } finally {
      setBusy(false);
    }
  }

  if (loading) return <div className="loading">Loading…</div>;

  return (
    <form onSubmit={save} style={{ maxWidth: 520 }}>
      <h2 className="sec">Org spend policy</h2>
      <p className="muted" style={{ fontSize: 12.5, marginTop: -4 }}>
        The CLI pulls this and enforces it locally; CI can enforce it too.
        {!isAdmin && " Read-only — admin role required to edit."}
      </p>

      <label>Per-session cap (USD)</label>
      <input type="number" step="0.01" min="0" disabled={!isAdmin} placeholder="none"
        value={policy.perSessionCapUsd ?? ""}
        onChange={(e) => setPolicy({ ...policy, perSessionCapUsd: num(e.target.value) })} />

      <label>Per-developer daily cap (USD)</label>
      <input type="number" step="0.01" min="0" disabled={!isAdmin} placeholder="none"
        value={policy.perDeveloperDailyCapUsd ?? ""}
        onChange={(e) => setPolicy({ ...policy, perDeveloperDailyCapUsd: num(e.target.value) })} />

      <label>Model allowlist (comma-separated)</label>
      <input type="text" disabled={!isAdmin} placeholder="e.g. claude-sonnet-5, claude-haiku-4-5"
        value={(policy.modelAllowlist ?? []).join(", ")}
        onChange={(e) => setPolicy({ ...policy, modelAllowlist: list(e.target.value) })} />

      <label>Model blocklist (comma-separated)</label>
      <input type="text" disabled={!isAdmin} placeholder="none"
        value={(policy.modelBlocklist ?? []).join(", ")}
        onChange={(e) => setPolicy({ ...policy, modelBlocklist: list(e.target.value) })} />

      {isAdmin && <button className="btn" type="submit" disabled={busy}>{busy ? "Saving…" : "Save policy"}</button>}
      {saved && <div className="muted" style={{ marginTop: 12, color: "var(--ok)" }}>Saved.</div>}
      {error && <div className="error">{error}</div>}
    </form>
  );
}
