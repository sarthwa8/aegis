import Link from "next/link";
import { CopyCommand } from "./components/CopyCommand";
import { Receipt } from "./components/Receipt";
import { GITHUB } from "./components/Chrome";
import { asset } from "@/lib/base";

const GAUGE = [
  { at: 0, label: "$0" },
  { at: 61.5, label: "80%" },
  { at: 76.9, label: "100%" },
  { at: 92.3, label: "120%" },
  { at: 100, label: "130%" },
];

export default function Home() {
  return (
    <>
      <div className="page">
        <section className="hero">
          <div>
            <h1>Every AI coding session, itemized and capped.</h1>
            <p className="lede">
              Aegis is a coding agent for your terminal that prices every step as it happens and{" "}
              <strong>stops gracefully at your budget</strong>, finishing the change it&apos;s on and writing down what&apos;s
              left. Already on Claude Code? Aegis adds the same meter and cap there, in one command.
            </p>
            <div className="actions">
              <CopyCommand command="npx aegis-code demo" label="Copy the demo command" />
              <CopyCommand command="npx aegis-code cc spend" label="Copy the Claude Code spend command" />
            </div>
            <p className="fine">
              The demo needs no API key and costs nothing. The second command reads your Claude Code history locally and
              prices it.
            </p>
          </div>
          <div>
            <Receipt />
            <p className="receipt-caption">
              A real Aegis session on a $0.25 budget: priced line by line, warned at 88%, asked to wrap up at 100%, then
              halted with a summary instead of a half-edited file.
            </p>
          </div>
        </section>
      </div>

      <section className="band">
        <div className="page cc">
          <div className="band-head">
            <h2>Keep Claude Code. Add a meter and a cap.</h2>
            <p>
              <code>aegis cc install</code> puts the session&apos;s cost, context size and budget in Claude Code&apos;s status
              line, and adds a hook that blocks tool calls at your cap with an instruction to wrap up. Your other settings
              stay as they were, and <code>aegis cc uninstall</code> removes it cleanly.
            </p>
            <div className="steps-inline">
              <CopyCommand command="npm i -g aegis-code && aegis cc install --budget 2" />
            </div>
          </div>
          <div className="term">
            <div className="term-body">
              <span className="y">$ aegis cc spend</span>
              {"\n\n"}
              <span className="y">Claude Code, last 30 days: $41.30 across 9 sessions</span>
              {"\n"}At API list prices. On a subscription plan this is what the{"\n"}same usage would cost on the API.
              {"\n\n"}
              <span className="y">By model</span>
              {"\n     "}
              <span className="b">$29.84</span>
              {"  claude-opus-5-5\n     "}
              <span className="b">$10.92</span>
              {"  claude-sonnet-5-5\n      "}
              <span className="b">$0.54</span>
              {"  claude-haiku-5-5\n\n"}
              <span className="y">Most expensive sessions</span>
              {"\n     "}
              <span className="b">$12.07</span>
              {"  Migrate auth to the new session store   api\n      "}
              <span className="b">$6.45</span>
              {"  Add pagination to the orders endpoint   api"}
            </div>
            <div className="statusbar">
              <span className="b">◆ aegis</span> · $1.62 session · ctx 84k · <span className="w">▓▓▓▓▓▓░░ 81% of $2.00</span>
            </div>
            <div className="statusbar" style={{ fontFamily: "var(--display)", color: "var(--ink-faint)" }}>
              Example output, and the status line Claude Code shows once Aegis is installed.
            </div>
          </div>
        </div>
      </section>

      <section className="band">
        <div className="page">
          <div className="band-head">
            <h2>What a budget actually does</h2>
            <p>
              Hitting Ctrl+C stops the spending and leaves a half-written file. Aegis treats the budget as a schedule: the
              agent is told, in plain words, when it&apos;s time to land the change.
            </p>
          </div>
          <div className="gauge" role="img" aria-label="Budget thresholds: warning at 80 percent, wrap-up at 100 percent, escape hatch at 120 percent, engine hard stop at 130 percent.">
            <div className="gauge-track" />
            <div className="gauge-scale" aria-hidden="true">
              {GAUGE.map((g) => (
                <span key={g.label}>
                  <span className="tick" style={{ left: `${g.at}%` }} />
                  <span className="tick-label" style={{ left: `${g.at}%`, transform: g.at === 0 ? "none" : g.at === 100 ? "translateX(-100%)" : undefined }}>
                    {g.label}
                  </span>
                </span>
              ))}
            </div>
          </div>
          <div className="gauge-notes">
            <div>
              <h3>
                <span>80%</span> Heads-up
              </h3>
              <p>A warning in the status line. Nothing is blocked.</p>
            </div>
            <div>
              <h3>
                <span>100%</span> Wrap up
              </h3>
              <p>The agent is asked to finish or back out of its change and say what&apos;s done and what isn&apos;t.</p>
            </div>
            <div>
              <h3>
                <span>then</span> Halt
              </h3>
              <p>Tools and new prompts are refused. A handoff note is written. <code>/budget</code> raises the cap.</p>
            </div>
            <div>
              <h3>
                <span>120%</span> Escape hatch
              </h3>
              <p>If the wrap-up turn itself runs away, it&apos;s stopped mid-turn.</p>
            </div>
            <div>
              <h3>
                <span>130%</span> Backstop
              </h3>
              <p>The engine&apos;s own hard stop, sized to what&apos;s already spent. It should never fire.</p>
            </div>
          </div>
        </div>
      </section>

      <section className="band">
        <div className="page">
          <div className="band-head">
            <h2>Built around what agent sessions really cost</h2>
            <p>Every turn re-reads the whole conversation, so the expensive mistakes are long, stuck, or unplanned sessions. Each of these features targets one.</p>
          </div>
          <div className="features">
            <div className="feature">
              <div>
                <h3>See the plan, and its price, before anything changes</h3>
                <p>
                  With <code>--plan</code> the agent investigates read-only, then proposes a plan with an estimate for carrying
                  it out. Approve it, approve it with edit-by-edit review, or keep planning.
                </p>
              </div>
              <pre>
                <span className="y">Plan ready for review</span>
                {"\n\n1. Await store.save() in login.test.ts\n2. Run the auth suite\n3. Check other suites for the same bug\n\n"}
                <span className="w">Carrying this out: ~6 turns · ≤ $1.31 with caching</span>
                {"\n\n"}
                <span className="b">❯ Approve, and let it edit files without asking</span>
                {"\n  Approve, but ask before each edit\n  Keep planning"}
              </pre>
            </div>
            <div className="feature">
              <div>
                <h3>Hand off instead of starting over</h3>
                <p>
                  When a session stops, Aegis writes a note: why it stopped, what it cost, files changed, the branch and diff,
                  and the agent&apos;s own done and not-done list. <code>aegis --pickup</code> continues from that page instead of
                  re-reading a whole transcript on every turn the way <code>--resume</code> does.
                </p>
              </div>
              <pre>
                <span className="y"># Handoff: fix the flaky login test</span>
                {"\n- Stopped because the budget ran out\n- Spent $0.2871 of a $0.25 budget\n- Branch fix/login-race\n\n## Where the agent left off\n> Not done: signup.test.ts has the same bug.\n\n"}
                <span className="b">$ aegis --pickup --budget 0.5</span>
              </pre>
            </div>
            <div className="feature">
              <div>
                <h3>A loop guard for stuck agents</h3>
                <p>
                  The costliest failure is an agent re-running the same failing command while its context grows. Aegis pauses
                  it after three identical failures and asks you what to try instead.
                </p>
              </div>
              <pre>
                {"● Bash  npm test   "}
                <span className="r">✗</span>
                {"\n● Bash  npm test   "}
                <span className="r">✗</span>
                {"\n● Bash  npm test   "}
                <span className="r">✗</span>
                {"\n"}
                <span className="w">Loop guard: Bash npm test failed 3 times in a row.{"\n"}Paused so it stops spending.</span>
              </pre>
            </div>
            <div className="feature">
              <div>
                <h3>Undo, effort and memory</h3>
                <p>
                  <code>/undo</code> restores the files the agent changed since your last prompt. <code>/effort low</code> trades
                  depth for cost on routine work. <code>/remember</code> keeps short project notes every future session follows.
                </p>
              </div>
              <pre>
                <span className="b">› /undo</span>
                {"\nRestored 2 files to how they were before your last prompt\n"}
                <span className="b">› /effort low</span>
                {"\nEffort set to low.\n"}
                <span className="b">› /remember use pnpm, never npm</span>
                {"\nSaved. It applies from the next session here."}
              </pre>
            </div>
            <div className="feature">
              <div>
                <h3>Know before you run, and after</h3>
                <p>
                  <code>aegis estimate</code> gives a worst-case and a with-caching ceiling, plus the median and p90 of your own
                  past sessions. No API call. Every turn lands in a hash-chained local ledger you can break down by project,
                  model, day, session or git branch.
                </p>
              </div>
              <pre>
                <span className="y">$ aegis spend --by branch</span>
                {"\n\nBranch                       Cost   Turns\n"}
                {"checkout-api · payments-v2   "}
                <span className="b">$4.12</span>
                {"     38\n"}
                {"checkout-api · fix/refunds   "}
                <span className="b">$0.86</span>
                {"     11\n"}
                {"web-app · main               "}
                <span className="b">$0.31</span>
                {"      4"}
              </pre>
            </div>
            <div className="feature">
              <div>
                <h3>A budget gate for CI</h3>
                <p>
                  One-shot mode is read-only by default. It exits with code 3 when the budget stopped the run and prints JSON
                  on request, so a pipeline can cap and report agent spend per job.
                </p>
              </div>
              <pre>
                <span className="y">$ aegis -p &quot;review this diff&quot; --budget 0.25 --json</span>
                {'\n{\n  "costUsd": 0.1874,\n  "budgetExhausted": false,\n  "turns": 6,\n  "status": "success"\n}'}
              </pre>
            </div>
          </div>
          <figure className="demo-frame">
            <img src={asset("/demo.gif")} width={1180} height={700} loading="lazy" alt="Aegis in a terminal: the agent investigates in plan mode, proposes a plan with an estimated cost, edits after approval, is warned at 88% of its budget, wraps up at 100% and halts with a handoff; /budget 1 lets it continue." />
            <figcaption>
              <code>aegis demo</code> runs this on the real budget engine with a scripted agent. No API key, nothing billed.
            </figcaption>
          </figure>
        </div>
      </section>

      <section className="band">
        <div className="page">
          <div className="band-head">
            <h2>Look at your own numbers</h2>
            <p>
              The Spend Explorer reads an Aegis ledger or your Claude Code transcripts and breaks the spend down by day,
              project, model and session, including what the same work would have cost on other models. It runs entirely in
              your browser; nothing is uploaded.
            </p>
          </div>
          <div className="closer actions" style={{ marginTop: 28 }}>
            <Link className="btn btn-brass" href="/explorer">
              Open the Spend Explorer
            </Link>
            <Link className="btn btn-line" href="/explorer?sample=1">
              Try it with sample data
            </Link>
          </div>
        </div>
      </section>

      <section className="band">
        <div className="page">
          <div className="band-head">
            <h2>Pricing</h2>
            <p>You pay your model provider for tokens, with your own key. Aegis itself is free and open source.</p>
          </div>
          <div className="plans">
            <div className="plan">
              <h3>Aegis</h3>
              <div className="price">
                $0 <small>MIT licensed</small>
              </div>
              <ul>
                <li>The agent, with budgets, plan-then-pay, handoffs, loop guard, undo and memory</li>
                <li>Cost status line and budget guard for Claude Code</li>
                <li>Local ledger, estimates and the Spend Explorer</li>
                <li>No telemetry. Your keys never leave your machine</li>
              </ul>
              <Link className="btn btn-brass" href="/docs#install">
                Install
              </Link>
            </div>
            <div className="plan">
              <h3>Team, self-hosted</h3>
              <div className="price">
                $0 <small>plus your AWS usage · beta</small>
              </div>
              <ul>
                <li>One dashboard for a team&apos;s agent spend, by developer, project, model and day</li>
                <li>Ledgers are re-verified server-side before they count, so laptops can&apos;t under-report</li>
                <li>Org policy: per-session and per-developer daily caps, model allow and block lists</li>
                <li>Serverless on Lambda and DynamoDB, deployed with Terraform</li>
              </ul>
              <a className="btn btn-line" href={`${GITHUB}/tree/main/cloud#readme`}>
                Read the deploy guide
              </a>
            </div>
          </div>
        </div>
      </section>

      <section className="band">
        <div className="page">
          <div className="band-head">
            <h2>Questions</h2>
          </div>
          <div className="faq">
            <details>
              <summary>How is this different from Claude Code?</summary>
              <p className="a">
                Aegis runs on the Claude Agent SDK, the same engine, so the agent loop and tools are the same. Aegis adds
                everything around cost: the meter, the graceful budget, plan-then-pay, handoffs and pickup, the loop guard,
                estimates and the ledger. If you&apos;d rather stay in Claude Code, <code>aegis cc install</code> brings the meter
                and the cap to it.
              </p>
            </details>
            <details>
              <summary>Are the numbers exact?</summary>
              <p className="a">
                In the Aegis agent they&apos;re the engine&apos;s own cost figures, reconciled turn by turn. For Claude Code they&apos;re
                computed from the token counts in its transcripts at API list prices. Your provider&apos;s invoice is the record
                of truth.
              </p>
            </details>
            <details>
              <summary>I&apos;m on a Claude subscription. Is this useful?</summary>
              <p className="a">
                The dollar figures show what your usage would cost on the API, which is a good proxy for how close you are to
                your plan&apos;s limits and which sessions burn the most. The context readout and the budget cap work the same
                way.
              </p>
            </details>
            <details>
              <summary>Does anything leave my machine?</summary>
              <p className="a">
                No. There&apos;s no telemetry; the CLI only talks to the model provider you configure. The Spend Explorer runs in
                your browser. The team tier is opt-in and receives only the spend metadata you sync, never code or prompts.
              </p>
            </details>
            <details>
              <summary>Which models and providers work?</summary>
              <p className="a">
                Any Claude model the Agent SDK supports, through the Anthropic API, Amazon Bedrock, Google Vertex AI or
                Microsoft Foundry. <code>aegis models</code> lists the built-in prices, and you can add your own.
              </p>
            </details>
          </div>
        </div>
      </section>

      <section className="band">
        <div className="page closer">
          <div className="band-head">
            <h2>Put a number on it</h2>
            <p>Thirty seconds, no API key: watch a session get priced, warned, wrapped up and handed off.</p>
          </div>
          <div className="actions">
            <CopyCommand command="npx aegis-code demo" />
            <a className="btn btn-line" href={GITHUB}>
              Star on GitHub
            </a>
          </div>
        </div>
      </section>
    </>
  );
}
