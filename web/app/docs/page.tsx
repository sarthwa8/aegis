import type { Metadata } from "next";
import Link from "next/link";
import { GITHUB } from "../components/Chrome";

export const metadata: Metadata = {
  title: "Docs",
  description:
    "Install Penny and use it alongside Claude Code, Codex and other coding agents: usage and limits, AI blame, shared project notes, handoffs, and a status line and spending cap for Claude Code.",
};

const SECTIONS: [string, string][] = [
  ["install", "Install"],
  ["overview", "The overview"],
  ["usage", "Usage and limits"],
  ["blame", "AI blame"],
  ["memory", "Shared notes"],
  ["handoffs", "Handoffs"],
  ["claude-code", "Claude Code extras"],
  ["plugin", "Claude Code plugin"],
  ["agents", "Supported agents"],
  ["own-agent", "Penny's own agent"],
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
          Penny runs next to the coding agents you already use. It reads the session files they keep on your machine and answers questions
          they don&apos;t: what you used, who wrote a line, and where the last session left off. It also keeps every agent on the same project
          notes.
        </p>

        <section id="install">
          <h2>Install</h2>
          <p>Penny needs Node.js 20 or newer.</p>
          <pre>
            <code>{`npm install -g penny-code     # installs the \`penny\` command
penny                         # run it inside a project`}</code>
          </pre>
          <p>
            Or try it without installing: <code>npx penny-code</code>. There&apos;s nothing to configure and no account. Penny finds Claude
            Code sessions in <code>~/.claude</code> and Codex sessions in <code>~/.codex</code>; set <code>CLAUDE_CONFIG_DIR</code> or{" "}
            <code>CODEX_HOME</code> if you&apos;ve moved them.
          </p>
        </section>

        <section id="overview">
          <h2>The overview</h2>
          <p>
            Running <code>penny</code> with no arguments prints one screen: this week&apos;s usage per agent, the agent sessions that worked
            in the current folder, any open handoff, whether your project notes are in sync, and a short list of next steps. It&apos;s the
            quickest way to see what Penny knows.
          </p>
        </section>

        <section id="usage">
          <h2>Usage and limits</h2>
          <pre>
            <code>{`penny usage              # last 7 days
penny usage --days 30
penny usage --json`}</code>
          </pre>
          <p>For each agent you get the number of sessions, the tokens used, the last five hours, and the session that used the most.</p>
          <ul>
            <li>
              <strong>Codex</strong> records your plan&apos;s rate limits in its session files, so Penny shows each window (for example the
              5-hour and weekly limits), how much of it is used, and when it resets. Lines turn yellow at 80%.
            </li>
            <li>
              <strong>Claude Code</strong> doesn&apos;t store plan limits locally. Use <code>/usage</code> inside Claude Code for those;
              Penny shows tokens and what they&apos;d cost at API prices.
            </li>
          </ul>
          <div className="callout">
            On a subscription you don&apos;t pay per token, but your limits are measured in tokens. The dollar figure is a yardstick for how
            heavy a session was, not a bill.
          </div>
          <p>
            For a breakdown of Claude Code by project, model and day, run <code>penny cc spend</code>, or open the{" "}
            <Link href="/explorer">Spend Explorer</Link> and drop in your transcripts. It runs entirely in your browser.
          </p>
        </section>

        <section id="blame">
          <h2>AI blame</h2>
          <pre>
            <code>{`penny blame src/orders.ts          # summary: which sessions wrote this file
penny blame src/orders.ts:40-80    # line by line
penny blame src/orders.ts --days 30 --json`}</code>
          </pre>
          <p>
            Each time Claude Code or Codex edits a file, its session log records the lines it added and the prompt it was answering. Penny
            reads those logs (the last 90 days by default) and matches the lines in your file today against them. Each matched line is
            credited to the most recent edit that introduced exactly that text.
          </p>
          <ul>
            <li>It works retroactively, on code written before you installed Penny.</li>
            <li>Lines you&apos;ve since changed by hand don&apos;t match, so they aren&apos;t claimed.</li>
            <li>Blank lines, lone braces and other very short lines are skipped. They&apos;d match everywhere and say nothing.</li>
            <li>Sessions whose logs have been deleted can&apos;t be traced.</li>
          </ul>
        </section>

        <section id="memory">
          <h2>Shared notes</h2>
          <p>
            Every agent reads its own instructions file: Claude Code reads <code>CLAUDE.md</code>, Codex and OpenCode read{" "}
            <code>AGENTS.md</code>, and so on. Penny keeps your project notes in <code>.penny/memory.md</code> and writes them into each of
            those files.
          </p>
          <pre>
            <code>{`penny memory add "use pnpm, never npm"
penny memory                     # list notes and where they're synced
penny memory remove 2
penny memory sync --all          # also write GEMINI.md, Cursor and Copilot files
penny memory check               # exits 1 if any file is out of date (for CI)`}</code>
          </pre>
          <p>
            Notes go inside a marked block, between <code>&lt;!-- penny:memory:start --&gt;</code> and{" "}
            <code>&lt;!-- penny:memory:end --&gt;</code>. Everything else in the file is left as it is.
          </p>
          <table>
            <thead>
              <tr>
                <th>File</th>
                <th>Read by</th>
                <th>Written</th>
              </tr>
            </thead>
            <tbody>
              <tr><td>CLAUDE.md</td><td>Claude Code</td><td>always</td></tr>
              <tr><td>AGENTS.md</td><td>Codex, OpenCode, Cursor and others</td><td>always</td></tr>
              <tr><td>GEMINI.md</td><td>Gemini CLI</td><td>if it exists, or with <code>--all</code></td></tr>
              <tr><td>.cursor/rules/penny.mdc</td><td>Cursor</td><td>if <code>.cursor/</code> exists, or with <code>--all</code></td></tr>
              <tr><td>.github/copilot-instructions.md</td><td>GitHub Copilot</td><td>if it exists, or with <code>--all</code></td></tr>
            </tbody>
          </table>
        </section>

        <section id="handoffs">
          <h2>Handoffs</h2>
          <p>
            A handoff is a one-page Markdown note in <code>.penny/handoffs/</code>: the task, which agent did it, why it stopped, the files
            it changed, the commands it ran, and the last thing the agent said. It lets the next session start from a page instead of from
            nothing, or instead of re-reading a whole transcript.
          </p>
          <pre>
            <code>{`penny handoff                      # from the latest session in this folder
penny handoff --from codex --note "refund test still failing"
penny pickup --to claude           # or codex, gemini
penny pickup --print               # print the prompt to paste anywhere`}</code>
          </pre>
          <p>
            <code>penny pickup</code> starts the agent you name with the newest open handoff as its first message, then marks the handoff
            as picked up. With Claude Code you can also have a handoff written automatically whenever a session that changed files ends;
            see below.
          </p>
        </section>

        <section id="claude-code">
          <h2>Claude Code extras</h2>
          <pre>
            <code>{`penny cc install --budget 2     # status line, $2 spending cap, auto-handoffs
penny cc budget 5               # change the cap
penny cc budget off             # remove the cap
penny cc status                 # what's installed
penny cc uninstall              # remove everything Penny added`}</code>
          </pre>
          <p>
            Install adds three entries to <code>~/.claude/settings.json</code> (or <code>.claude/settings.local.json</code> with{" "}
            <code>--project</code>), after backing up the file:
          </p>
          <ul>
            <li>
              A <strong>status line</strong> with the session&apos;s cost at API prices, its context size and, with a cap,
              a bar. An existing status line is kept unless you pass <code>--force</code>.
            </li>
            <li>
              A <strong>spending cap</strong> (a PreToolUse hook). At 80% it asks Claude to prioritize finishing. At the cap it denies tool
              calls with an instruction to wrap up and summarize, so the session ends with a summary instead of a half-made change.
            </li>
            <li>
              <strong>Auto-handoffs</strong> (a SessionEnd hook). When a session that edited files ends, a handoff is written to the
              project.
            </li>
          </ul>
          <p>Restart Claude Code afterwards. Uninstall removes only Penny&apos;s entries and leaves your other settings as they were.</p>
          <div className="callout">
            Every hook fails open. If anything goes wrong inside Penny, it lets Claude Code carry on rather than block your work.
          </div>
        </section>

        <section id="plugin">
          <h2>Claude Code plugin (no terminal needed)</h2>
          <p>
            If you use Claude Code in the desktop app, or would rather not open a terminal, install Penny as a plugin. Type these in Claude Code:
          </p>
          <pre>
            <code>{"/plugin marketplace add sarthwa8/penny\n/plugin install penny@penny"}</code>
          </pre>
          <p>Penny&apos;s features then become slash commands, and Claude explains the results in plain language:</p>
          <table>
            <thead>
              <tr>
                <th>Command</th>
                <th>What it does</th>
              </tr>
            </thead>
            <tbody>
              <tr><td><code>/penny:overview</code></td><td>Usage this week and what&apos;s going on in this project</td></tr>
              <tr><td><code>/penny:usage</code></td><td>Usage per agent, the last five hours, Codex limits</td></tr>
              <tr><td><code>/penny:blame [file]</code></td><td>Which AI session wrote a file&apos;s lines. With no file, lists files an AI edited</td></tr>
              <tr><td><code>/penny:notes [add &quot;…&quot;]</code></td><td>One set of project notes for every agent</td></tr>
              <tr><td><code>/penny:handoff</code></td><td>Write a handoff note from the latest session</td></tr>
              <tr><td><code>/penny:pickup</code></td><td>Continue the latest handoff in this session</td></tr>
              <tr><td><code>/penny:budget [usd|off]</code></td><td>Per-session spending cap</td></tr>
            </tbody>
          </table>
          <p>
            The plugin also writes a handoff automatically when a session that changed files ends. It uses your installed <code>penny</code>{" "}
            command if there is one, otherwise <code>npx penny-code</code>, so it needs Node.js 20 or newer. If you also ran{" "}
            <code>penny cc install</code>, run <code>penny cc uninstall</code> so the hooks don&apos;t run twice.
          </p>
        </section>

        <section id="agents">
          <h2>Supported agents</h2>
          <table>
            <thead>
              <tr>
                <th>Agent</th>
                <th>Usage, blame, handoffs</th>
                <th>Shared notes</th>
              </tr>
            </thead>
            <tbody>
              <tr><td>Claude Code</td><td>yes</td><td>yes</td></tr>
              <tr><td>Codex CLI</td><td>yes, including plan limits</td><td>yes</td></tr>
              <tr><td>OpenCode</td><td>not yet</td><td>yes, via AGENTS.md</td></tr>
              <tr><td>Cursor</td><td>not yet</td><td>yes</td></tr>
              <tr><td>Gemini CLI</td><td>not yet; can pick up handoffs</td><td>yes</td></tr>
              <tr><td>GitHub Copilot</td><td>not yet</td><td>yes</td></tr>
            </tbody>
          </table>
          <p>
            Reading another agent&apos;s sessions needs its log format to be stable and documented. If you&apos;d like one added,{" "}
            <a href={`${GITHUB}/issues`}>open an issue</a>.
          </p>
        </section>

        <section id="own-agent">
          <h2>Penny&apos;s own agent</h2>
          <p>
            Penny also ships a small coding agent of its own, built on the Claude Agent SDK, for people who pay per token with an API key
            and want hard cost control. It&apos;s optional; nothing above needs it.
          </p>
          <pre>
            <code>{`export ANTHROPIC_API_KEY=sk-ant-...
penny agent --budget 1             # interactive session capped at $1
penny agent --plan                 # read-only plan with a cost estimate, then approve
penny agent -p "summarize src/" --budget 0.25 --json
penny estimate "add rate limiting to login"   # cost ceilings, no API call
penny demo                         # scripted tour, no key needed`}</code>
          </pre>
          <p>
            Budgets warn at 80%, give the agent one wrap-up turn at 100%, then halt and write a handoff. A loop guard pauses the agent when
            the same call keeps failing, and <code>/undo</code> restores files changed since your last prompt. Every turn&apos;s cost is
            recorded in <code>~/.penny/ledger.jsonl</code>, hash-chained so edits are detectable; <code>penny spend</code> and{" "}
            <code>penny doctor</code> read it.
          </p>
        </section>

        <section id="commands">
          <h2>Command reference</h2>
          <table>
            <tbody>
              <tr><td>penny</td><td>One-screen overview for this project.</td></tr>
              <tr><td>penny usage</td><td>What each agent used, and plan limits where recorded. <code>--days</code>, <code>--json</code>.</td></tr>
              <tr><td>penny blame &lt;file&gt;</td><td>Which AI session wrote each line. <code>file:10-40</code> for line by line.</td></tr>
              <tr><td>penny memory</td><td><code>add</code>, <code>remove</code>, <code>sync</code>, <code>check</code>. <code>--all</code> for every file.</td></tr>
              <tr><td>penny handoff</td><td>Write a handoff from the latest session here. <code>--from</code>, <code>--note</code>.</td></tr>
              <tr><td>penny pickup</td><td>Continue the newest handoff. <code>--to claude|codex|gemini</code>, <code>--print</code>.</td></tr>
              <tr><td>penny handoffs</td><td>List handoff notes; <code>--show</code> prints the newest.</td></tr>
              <tr><td>penny cc …</td><td><code>install</code>, <code>uninstall</code>, <code>budget</code>, <code>spend</code>, <code>status</code> for Claude Code.</td></tr>
              <tr><td>penny agent</td><td>Penny&apos;s own budgeted coding agent.</td></tr>
              <tr><td>penny estimate</td><td>Cost ceilings for a task, without an API call.</td></tr>
              <tr><td>penny spend, sessions</td><td>Spend and sessions from Penny&apos;s own agent.</td></tr>
              <tr><td>penny models</td><td>Built-in prices. Override in <code>~/.penny/pricing.json</code>.</td></tr>
              <tr><td>penny doctor</td><td>Checks your setup and the ledger&apos;s integrity.</td></tr>
            </tbody>
          </table>
        </section>

        <section id="privacy">
          <h2>Privacy</h2>
          <p>
            Penny has no telemetry and no server. It reads your agents&apos; session files locally and writes only to your project&apos;s{" "}
            <code>.penny/</code> folder, the instruction files you ask it to sync, and (if you install the extras) Claude Code&apos;s settings.
            The Spend Explorer reads files in your browser and uploads nothing. Commit <code>.penny/</code> to share notes and handoffs with
            your team, or add it to <code>.gitignore</code>.
          </p>
        </section>
      </article>
    </div>
  );
}
