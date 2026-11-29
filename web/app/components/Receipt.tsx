"use client";

import { useEffect, useRef } from "react";

// The itemized bill of the scripted demo session — the same token counts the
// `penny demo` engine prices, at Claude Opus 5.5 rates. Prints once on load.
type Line =
  | { kind: "item"; tool: string; what: string; amt: string }
  | { kind: "marker"; tone: "warn" | "wrap"; text: string };

const LINES: Line[] = [
  { kind: "item", tool: "Grep", what: "session cookie", amt: "$0.0450" },
  { kind: "item", tool: "Read", what: "tests/auth/login.test.ts", amt: "$0.0400" },
  { kind: "item", tool: "Plan", what: "3 steps · approved", amt: "$0.0157" },
  { kind: "item", tool: "Edit", what: "tests/auth/login.test.ts", amt: "$0.0550" },
  { kind: "item", tool: "Bash", what: "npm test -- tests/auth", amt: "$0.0650" },
  { kind: "marker", tone: "warn", text: "88% · warning" },
  { kind: "item", tool: "Grep", what: "store.save(", amt: "$0.0494" },
  { kind: "marker", tone: "wrap", text: "100% · wrap up now" },
  { kind: "item", tool: "Note", what: "summary of done / not done", amt: "$0.0170" },
];

export function Receipt() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const root = ref.current;
    if (!root || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    root.classList.add("js-receipt");
    const lines = [...root.querySelectorAll<HTMLElement>(".line")];
    const timers = lines.map((el, i) => window.setTimeout(() => el.classList.add("on"), 250 + i * 170));
    return () => timers.forEach(clearTimeout);
  }, []);

  return (
    <div className="receipt-wrap" ref={ref}>
      <div className="receipt" role="img" aria-label="An itemized receipt of an Penny session: seven tool calls priced individually, a warning at 88 percent of a 25-cent budget, a wrap-up at 100 percent, a total of $0.2871, and a halt with a handoff note.">
        <div aria-hidden="true">
          <h2 className="line">Penny</h2>
          <p className="sub line">acme-api · claude-opus-5-5 · budget $0.25</p>
          <hr className="rule line" />
          {LINES.map((l, i) =>
            l.kind === "item" ? (
              <div className="item line" key={i}>
                <span>{l.tool}</span>
                <span className="what">{l.what}</span>
                <span className="amt">{l.amt}</span>
              </div>
            ) : (
              <div className={`marker ${l.tone} line`} key={i}>
                {l.text}
              </div>
            ),
          )}
          <hr className="rule line" />
          <div className="total line">
            <span>Total</span>
            <span>$0.2871</span>
          </div>
          <div className="line">
            <span className="stamp">HALTED · TOOLS BLOCKED</span>
          </div>
          <p className="note line">
            <b>Done:</b> fixed the race in login.test.ts, 12/12 passing.
            <br />
            <b>Not done:</b> signup.test.ts, written to a handoff for next time.
          </p>
        </div>
      </div>
    </div>
  );
}
