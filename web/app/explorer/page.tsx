import type { Metadata } from "next";
import { Explorer } from "./Explorer";

export const metadata: Metadata = {
  title: "Spend Explorer",
  description: "See what your AI coding agents cost, by day, project, model and session. Reads an Aegis ledger or Claude Code transcripts entirely in your browser.",
};

export default function ExplorerPage() {
  return (
    <div className="page" style={{ paddingBottom: 96 }}>
      <div className="ex-head">
        <h1>Spend Explorer</h1>
        <p>
          See where your AI coding money goes: by day, project, model and session, plus what the same work would have cost on
          other models. Reads an Aegis ledger or Claude Code transcripts, and verifies Aegis ledgers for tampering.
        </p>
      </div>
      <Explorer />
    </div>
  );
}
