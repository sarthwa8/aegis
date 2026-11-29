import type { Metadata } from "next";
import Link from "next/link";
import { GITHUB } from "../components/Chrome";

export const metadata: Metadata = {
  title: "Docs",
  description: "Install Penny, set budgets, plan before you pay, hand off work, and add a cost meter and budget cap to Claude Code.",
};

const SECTIONS: [string, string][] = [
  ["install", "Install"],
  ["first-session", "First session"],
  ["budgets", "Budgets"],
  ["plan", "Plan, then pay"],
  ["handoffs", "Handoffs and pickup"],
  ["guards", "Loop guard and undo"],
  ["memory", "Memory and effort"],
  ["estimates", "Estimates"],
  ["spend", "Spend and history"],
  ["claude-code", "Claude Code"],
  ["ci", "Scripts and CI"],
  ["team", "Team tier"],
  ["config", "Configuration"],
  ["commands", "Command reference"],
  ["privacy", "Privacy"],
];

export default function Docs() {
  return (
    <div className="page docs">
      <nav className="docs-nav" aria-label="Docs sections">
        {SECTIONS.map(([id, title]) => (
          <a key={id} href={`#${id}`}>
            {title}
          </a>
        ))}
      </nav>
      <article className="doc">
        <h1>Penny docs</h1>
        <p className="lede">
          Penny is a coding agent for your terminal with cost control built in, and a set of tools that bring the same
          control to Claude Code. This page covers both.
        </p>

        <section id="install">
          <h2>Install</h2>
          <p>Penny needs Node.js 20 or newer.</p>
          <pre>
            <code>{`npm install -g penny-code        # installs the \`penny\` command
penny demo                       # a scripted tour: no API key, nothing billed`}</code>
          </pre>
          <p>
            To run the real agent, give it a Claude API key from{" "}
            <a href="https://console.anthropic.com/settings/keys">the Anthropic Console</a>:
          </p>
          <pre>
            <code>{`export ANTHROPIC_API_KEY=sk-ant-...
penny --budget 1`}</code>
          </pre>
          <p>
            Amazon Bedrock, Google Vertex AI and Microsoft Foundry work too: set <code>CLAUDE_CODE_USE_BEDROCK=1</code>,{" "}
            <code>CLAUDE_CODE_USE_VERTEX=1</code> or <code>CLAUDE_CODE_USE_FOUNDRY=1</code> with that platform&apos;s usual
            credentials. <code>penny doctor</code> checks your setup.
          </p>
        </section>

        <section id="first-session">
          <h2>First session</h2>
          <p>
            Run <code>penny</code> in a project. The agent reads code, edits files and runs commands, and asks before anything
            sensitive: edits show a line diff, and risky shell commands (<code>rm -rf</code>, <code>curl | sh</code>,{" "}
            <code>sudo</code>, force-push, writes outside the project) are flagged with a reason. Choose allow once, always allow
            for this project, or deny with a reason the agent sees.
          </p>
          <p>
            The status line shows the session&apos;s cost, today&apos;s total, how big the context has grown, and the budget bar.
            Each turn&apos;s cost is printed as it finishes. <strong>Esc</strong> interrupts the agent; <strong>Ctrl+C</strong> exits
            and prints the session&apos;s cost and how to resume it.
          </p>
          <p>
            Your project&apos;s <code>CLAUDE.md</code> and <code>.claude/settings.json</code> are honored, because Penny runs on the
            same engine as Claude Code.
          </p>
        </section>

        <section id="budgets">
          <h2>Budgets</h2>
          <p>
            <code>penny --budget 0.50</code> caps the session at 50 cents. Set a default for every session with{" "}
            <code>penny config set budget 2</code>. Budgets are parsed strictly: <code>5</code>, <code>0.50</code> and{" "}
            <code>$5</code> work, and anything else is an error rather than a silently unbudgeted session.
          </p>
          <table>
            <thead>
              <tr>
                <th>Spend</th>
                <th>What happens</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>80%</td>
                <td>A warning. Nothing is blocked.</td>
              </tr>
              <tr>
                <td>100%</td>
                <td>The agent is told to stop starting new work, finish or back out of the current change, and summarize what&apos;s done and what remains. It gets one turn.</td>
              </tr>
              <tr>
                <td>That turn ends</td>
                <td>Halted. Tools are denied and new prompts are refused, since even a text-only reply costs money. A handoff note is written. <code>/budget 2</code> raises the cap and you carry on.</td>
              </tr>
              <tr>
                <td>120% mid-turn</td>
                <td>If the wrap-up turn itself runs away, it&apos;s stopped.</td>
              </tr>
              <tr>
                <td>130%</td>
                <td>The engine&apos;s own hard stop, sized to the spend already incurred. A backstop that shouldn&apos;t fire.</td>
              </tr>
            </tbody>
          </table>
        </section>

        <section id="plan">
          <h2>Plan, then pay</h2>
          <p>
            Start with <code>penny --plan</code>, or type <code>/plan</code> in a session. The agent investigates read-only and
            then proposes a plan. Penny shows the plan with an estimate of what carrying it out will cost, based on the number of
            steps and the current context size, and asks:
          </p>
          <ul>
            <li>
              <strong>Approve, and let it edit files without asking:</strong> the session switches to auto-edit. Shell commands
              still ask.
            </li>
            <li>
              <strong>Approve, but ask before each edit:</strong> normal approvals.
            </li>
            <li>
              <strong>Keep planning:</strong> the agent refines the plan.
            </li>
          </ul>
          <p>
            <code>/plan off</code> leaves plan mode without a plan.
          </p>
        </section>

        <section id="handoffs">
          <h2>Handoffs and pickup</h2>
          <p>
            A handoff is a one-page markdown note in <code>.penny/handoffs/</code>: why the session stopped, what it cost, the
            branch and uncommitted diff, the files changed, the commands run, and the agent&apos;s own account of what&apos;s done and
            what isn&apos;t. One is written automatically when the budget stops a session, and when you quit after the agent
            changed files. <code>/handoff [note]</code> writes one whenever you like, with your note on top.
          </p>
          <p>
            <code>penny --pickup</code> (or <code>/pickup</code>) starts a fresh session from the newest open handoff. This is
            usually much cheaper than <code>penny --resume &lt;id&gt;</code>: resuming re-reads the whole earlier transcript on
            every turn, while pickup starts from one page. Use resume when the exact earlier conversation matters.
          </p>
          <p>
            <code>penny handoffs</code> lists the notes; <code>penny handoffs --show</code> prints the newest. They&apos;re plain
            markdown, so you can also hand one to a teammate.
          </p>
        </section>

        <section id="guards">
          <h2>Loop guard and undo</h2>
          <p>
            The most expensive way a session goes wrong is an agent retrying the same failing step while its context grows. The
            loop guard pauses the agent when the same call fails three times in a row, or when the same call repeats five times in
            a short span, and tells you why. Tell the agent what to try instead, or say continue. <code>/loopguard off</code>{" "}
            disables it.
          </p>
          <p>
            <code>/undo</code> restores the files the agent changed since your last prompt, using the engine&apos;s file
            checkpoints. Run it after the agent finishes, or press Esc first.
          </p>
        </section>

        <section id="memory">
          <h2>Memory and effort</h2>
          <p>
            <code>/remember use pnpm, never npm</code> saves a note to <code>.penny/memory.md</code> that every future session in
            the project follows. <code>/memory</code> lists notes and <code>/forget 2</code> removes one. Keep it short: every
            request pays to read it.
          </p>
          <p>
            <code>--effort low|medium|high|xhigh|max</code>, or <code>/effort</code> mid-session, sets how hard the model thinks.
            Lower effort is cheaper and faster, and often fine for routine edits.
          </p>
          <p>
            <code>/context</code> shows how many tokens the conversation has grown to and what each request costs to re-read it.
            Past 150k tokens Penny suggests a handoff, because by then a fresh session is usually the cheaper way to continue.
          </p>
        </section>

        <section id="estimates">
          <h2>Estimates</h2>
          <pre>
            <code>{`penny estimate "add rate limiting to the login route"
penny estimate "..." -m claude-sonnet-5-5 --max-turns 10`}</code>
          </pre>
          <p>
            You get three clearly labeled numbers, and no API call is made. The <strong>worst case</strong> assumes every turn
            runs to full output with nothing cached. <strong>With caching</strong> is the same session with the re-sent history
            billed at the cache-read rate. <strong>Typical here</strong> is the median and p90 of your own past sessions in this
            project with this model, once you have history.
          </p>
        </section>

        <section id="spend">
          <h2>Spend and history</h2>
          <p>
            Every turn is appended to <code>~/.penny/ledger.jsonl</code>. Each record is SHA-256 hash-chained to the previous one,
            so an edited or reordered record is detectable; <code>penny doctor</code> verifies the chain.
          </p>
          <pre>
            <code>{`penny spend                     # by project
penny spend --by day --days 7
penny spend --by branch         # what a feature cost in agent spend
penny spend --by session --json
penny sessions                  # past sessions here, with cost
penny models                    # built-in prices`}</code>
          </pre>
          <p>
            For charts, open the <Link href="/explorer">Spend Explorer</Link> and choose your ledger. It runs in your browser.
          </p>
        </section>

        <section id="claude-code">
          <h2>Claude Code</h2>
          <p>
            If you use Claude Code, Penny can give it a cost meter and a per-session budget without changing how you work.
          </p>
          <pre>
            <code>{`npm install -g penny-code
penny cc install --budget 2     # status line + budget guard, $2 per session
penny cc spend                  # what your Claude Code sessions cost`}</code>
          </pre>
          <h3>What install changes</h3>
          <p>
            It adds two entries to <code>~/.claude/settings.json</code> (or <code>.claude/settings.local.json</code> with{" "}
            <code>--project</code>) and backs up the original file first:
          </p>
          <ul>
            <li>
              A <strong>status line</strong> showing the session&apos;s cost, context size and budget bar. If you already have a
              status line, it&apos;s left alone unless you pass <code>--force</code>.
            </li>
            <li>
              A <strong>PreToolUse hook</strong>, the budget guard. At 80% it adds a one-time note asking Claude to prioritize
              finishing; at the cap it denies tool calls with an instruction to wrap up and summarize. Claude sees the reason, so
              the session ends with a summary instead of a half-made change.
            </li>
          </ul>
          <p>
            Restart Claude Code afterwards. <code>penny cc budget 5</code> changes the cap (running sessions pick it up on their
            next tool call), <code>penny cc budget off</code> removes it, and <code>penny cc uninstall</code> removes both
            entries and leaves your other settings exactly as they were. You can also set <code>PENNY_CC_BUDGET</code> for a
            single session.
          </p>
          <div className="callout">
            The guard fails open. If anything goes wrong inside Penny, such as an unreadable config or an unexpected transcript,
            it lets the tool call through rather than block your work.
          </div>
          <h3>How costs are computed</h3>
          <p>
            Claude Code records each API response&apos;s token counts in its transcripts. Penny prices them at list prices, counts
            each response once, and includes subagent transcripts. On a subscription plan, the figure is what the same usage
            would cost on the API: a useful measure of how hard you&apos;re using it, not a bill.
          </p>
        </section>

        <section id="ci">
          <h2>Scripts and CI</h2>
          <pre>
            <code>{`penny -p "summarize what changed in src/" --budget 0.25 --json`}</code>
          </pre>
          <p>
            One-shot mode is read-only unless you pass <code>--allow-write</code>. Exit codes: <code>0</code> success,{" "}
            <code>1</code> error, <code>3</code> the budget stopped the run. With <code>--json</code> it prints{" "}
            <code>{`{ result, costUsd, budgetExhausted, turns, sessionId, status }`}</code>.
          </p>
        </section>

        <section id="team">
          <h2>Team tier</h2>
          <p>
            For a team that wants one view of its agent spend, the repository&apos;s <code>cloud/</code> folder contains a
            serverless control plane for your own AWS account (Lambda, DynamoDB, Cognito, Terraform). Developers run{" "}
            <code>penny login</code> and <code>penny sync</code>; the server re-verifies each device&apos;s hash chain before
            recording anything, so a rollup sourced from many laptops can be trusted. It also serves org policy: per-session
            and per-developer daily caps, and model allow and block lists. It&apos;s in beta; see the{" "}
            <a href={`${GITHUB}/tree/main/cloud#readme`}>deploy guide</a>.
          </p>
        </section>

        <section id="config">
          <h2>Configuration</h2>
          <pre>
            <code>{`penny config                        # show settings
penny config set budget 2           # default per-session budget
penny config set model claude-sonnet-5-5
penny config unset budget`}</code>
          </pre>
          <p>
            Prices ship with Penny. To add a model or correct a price without waiting for a release, create{" "}
            <code>~/.penny/pricing.json</code> (USD per million tokens):
          </p>
          <pre>
            <code>{`{ "my-model": { "in": 3, "out": 15, "cacheRead": 0.3, "cacheWrite": 3.75 } }`}</code>
          </pre>
        </section>

        <section id="commands">
          <h2>Command reference</h2>
          <table>
            <tbody>
              <tr><td>penny</td><td>Interactive session. <code>--budget</code>, <code>-m</code>, <code>--plan</code>, <code>--effort</code>, <code>-c</code> continue, <code>-r &lt;id&gt;</code> resume, <code>--pickup</code>.</td></tr>
              <tr><td>penny -p &quot;…&quot;</td><td>One prompt, non-interactive. <code>--allow-write</code>, <code>--json</code>, <code>--budget</code>.</td></tr>
              <tr><td>penny demo</td><td>Scripted tour on the real engine.</td></tr>
              <tr><td>penny estimate</td><td>Cost ceilings and your typical cost. No API call.</td></tr>
              <tr><td>penny spend</td><td>Spend by project, model, day, session or branch.</td></tr>
              <tr><td>penny sessions</td><td>Past sessions with cost.</td></tr>
              <tr><td>penny handoffs</td><td>Handoff notes in this project.</td></tr>
              <tr><td>penny models</td><td>Built-in prices.</td></tr>
              <tr><td>penny config</td><td>Default budget and model.</td></tr>
              <tr><td>penny cc …</td><td>install, uninstall, budget, spend, status for Claude Code.</td></tr>
              <tr><td>penny doctor</td><td>Checks credentials, config and ledger integrity.</td></tr>
              <tr><td>penny gc</td><td>Repairs a ledger after a crash mid-write.</td></tr>
            </tbody>
          </table>
          <h3>In a session</h3>
          <table>
            <tbody>
              <tr><td>/cost, /budget &lt;usd&gt;</td><td>Spend so far; raise or set the cap.</td></tr>
              <tr><td>/plan [off]</td><td>Plan mode on or off.</td></tr>
              <tr><td>/effort [level]</td><td>Reasoning effort.</td></tr>
              <tr><td>/context</td><td>Context size and what it costs per request.</td></tr>
              <tr><td>/handoff [note], /pickup</td><td>Write a handoff; continue the newest one.</td></tr>
              <tr><td>/remember, /memory, /forget</td><td>Project memory.</td></tr>
              <tr><td>/undo</td><td>Restore files changed since your last prompt.</td></tr>
              <tr><td>/loopguard on|off</td><td>Pause on repeated failures.</td></tr>
              <tr><td>/model, /resume, /clear, /quit</td><td>Switch model, resume a session, clear the screen, exit.</td></tr>
            </tbody>
          </table>
        </section>

        <section id="privacy">
          <h2>Privacy</h2>
          <p>
            Penny has no telemetry. The CLI talks only to the model provider you configure. Your ledger, sessions and settings
            live in <code>~/.penny/</code>; handoffs and project memory live in your project&apos;s <code>.penny/</code> folder (add
            it to <code>.gitignore</code>, or commit it to share with your team). The Spend Explorer reads files in your browser
            and uploads nothing.
          </p>
        </section>
      </article>
    </div>
  );
}
