import Link from "next/link";
import { CopyCommand } from "./components/CopyCommand";
import { GITHUB } from "./components/Chrome";
import { asset } from "@/lib/base";
import { DotField, Spotlight, Tilt } from "./components/Effects";

function Shot({ src, w, h, alt }: { src: string; w: number; h: number; alt: string }) {
  return (
    <Tilt>
    <figure className="shot">
      <div className="shot-bar" aria-hidden="true">
        <span />
        <span />
        <span />
      </div>
      <img src={asset(src)} width={w} height={h} alt={alt} loading="lazy" />
    </figure>
    </Tilt>
  );
}

const AGENTS: [string, boolean][] = [
  ["Claude Code", false],
  ["Codex", false],
  ["OpenCode", true],
  ["Cursor", true],
  ["Gemini CLI", true],
  ["GitHub Copilot", true],
];

const FAQ: { q: string; a: React.ReactNode }[] = [
  {
    q: "Do I have to stop using Claude Code or Codex?",
    a: "No. Penny isn't another coding agent. You keep using the agents you already like, and Penny reads what they leave behind on your machine to tell you things they don't.",
  },
  {
    q: "Does Penny send my code or prompts anywhere?",
    a: "No. Penny reads your agents' local session files and writes plain files in your project. It has no server, no account and no telemetry.",
  },
  {
    q: "Which agents does it work with?",
    a: (
      <>
        Usage, AI blame and handoffs read Claude Code and Codex sessions. Shared project notes are written into the instruction files that
        Claude Code, Codex, OpenCode, Cursor, Gemini CLI and GitHub Copilot read. Any agent can pick up a handoff, because it&apos;s a plain
        Markdown file.
      </>
    ),
  },
  {
    q: "Why are costs shown “at API prices” if I pay a flat subscription?",
    a: "On a Pro, Max or Plus plan you don't pay per token, but your plan's limits are measured in the same tokens. The dollar figure is a yardstick: it shows which sessions were heavy, and what that work would cost on the pay-as-you-go API.",
  },
  {
    q: "How does AI blame know which lines an agent wrote?",
    a: "Every time an agent edits a file, its session log records the lines it added and the prompt it was working on. Penny matches the lines in your file today against those edits. Lines you've rewritten since won't match, so it only claims lines that are still exactly what the agent wrote.",
  },
  {
    q: "What does it cost?",
    a: "Nothing. Penny is free and open source under the MIT license.",
  },
];

export default function Home() {
  return (
    <>
    <div className="hero-band">
      <DotField />
      <div className="aurora" aria-hidden="true">
        <span />
        <span />
        <span />
      </div>
      <div className="page">
      <section className="hero">
        <h1>Know what your coding agents did, and keep them on the same page.</h1>
        <p className="lede">
          Penny is a small command-line companion for Claude Code, Codex and other AI coding agents. It shows what they used, which lines of
          your code they wrote, and keeps every agent working from the same project notes.
        </p>
        <div className="actions">
          <div className="star-border">
            <CopyCommand command="npx penny-code" label="Copy the command that runs Penny" />
          </div>
          <Link className="btn btn-plain" href="/docs">
            Read the docs
          </Link>
        </div>
        <p className="reassure">Runs on your machine. Reads files your agents already keep. No account, no sign-up.</p>
      </section>

      <div className="hero-shot">
        <Shot
          src="/screens/overview.png"
          w={1020}
          h={500}
          alt="Running penny in a project shows this week's usage for Claude Code and Codex, the sessions in this project, an open handoff, whether project notes are in sync, and suggested next steps."
        />
        <p className="caption">
          Run <code>penny</code> in any project for a one-screen summary.
        </p>
      </div>
      </div>
    </div>

    <div className="page">

      <section className="works" aria-labelledby="works-h">
        <p className="k" id="works-h">
          Works alongside
        </p>
        <div className="marquee">
          <div className="marquee-track">
            {[0, 1].map((k) => (
              <div className="chips" key={k} aria-hidden={k === 1 ? true : undefined}>
                {AGENTS.map(([name, tier]) => (
                  <span key={name} className={`chip${tier ? " tier2" : ""}`}>
                    {name}
                  </span>
                ))}
              </div>
            ))}
          </div>
        </div>
        <p className="fine">Usage, AI blame and handoffs read Claude Code and Codex sessions. Shared notes reach all six.</p>
      </section>

      <section className="explainer" aria-labelledby="new-h">
        <div>
          <h2 id="new-h">New to coding agents?</h2>
          <p>
            A coding agent is an AI you talk to in your terminal. You describe a change, and it reads your code, edits files and runs commands
            until the change is done. Claude Code and Codex are the best known.
          </p>
          <p>They&apos;re very good at the work. They&apos;re less good at telling you about it afterwards.</p>
        </div>
        <ul className="problems">
          <Spotlight as="li">
            <span className="dot">?</span>
            <div>
              <strong>How much did I use?</strong>
              Plans have limits that reset every few hours, and it&apos;s hard to see how close you are until you hit one.
            </div>
          </Spotlight>
          <Spotlight as="li">
            <span className="dot">?</span>
            <div>
              <strong>Who wrote this line?</strong>
              Weeks later, git says you wrote it. You don&apos;t remember asking for it, or why.
            </div>
          </Spotlight>
          <Spotlight as="li">
            <span className="dot">?</span>
            <div>
              <strong>Why does each agent need telling again?</strong>
              Each agent reads its own instructions file, so “we use pnpm” has to be repeated in every one.
            </div>
          </Spotlight>
          <Spotlight as="li">
            <span className="dot">?</span>
            <div>
              <strong>Where did we leave off?</strong>
              When a session ends or you switch agents, the next one starts from nothing.
            </div>
          </Spotlight>
        </ul>
      </section>

      <section className="section" aria-labelledby="what-h">
        <div className="section-intro">
          <h2 id="what-h">Four questions, one command each</h2>
          <p>Every screenshot below is the real tool, run on a sample project.</p>
        </div>

        <div className="feature">
          <div className="feature-text">
            <h3>See your usage across every agent</h3>
            <p>One view of what each agent used this week, what you used in the last five hours, and how close you are to your plan&apos;s limits.</p>
            <ul>
              <li>Codex limits, with the time until they reset</li>
              <li>Costs at API prices, so heavy sessions stand out</li>
              <li>The single session that used the most</li>
            </ul>
            <p className="try">
              Try it: <code>penny usage</code>
            </p>
          </div>
          <Shot
            src="/screens/usage.png"
            w={960}
            h={470}
            alt="penny usage lists Claude Code with 6 sessions and 7.8 million tokens, and Codex with its 5-hour limit 64% used and weekly limit 23% used."
          />
        </div>

        <div className="feature flip">
          <div className="feature-text">
            <h3>Find out which lines an AI wrote, and why</h3>
            <p>
              Point Penny at a file and it tells you which lines came from an agent, which session, and the prompt that asked for them. It works
              on code written before you installed Penny.
            </p>
            <ul>
              <li>Whole-file summary, or line by line</li>
              <li>Useful in code review and when debugging old changes</li>
            </ul>
            <p className="try">
              Try it: <code>penny blame src/orders.ts</code>
            </p>
          </div>
          <Shot
            src="/screens/blame.png"
            w={1100}
            h={330}
            alt="penny blame on src/orders.ts reports how many lines trace back to AI sessions, grouped by session with the prompt that produced them."
          />
        </div>

        <div className="feature">
          <div className="feature-text">
            <h3>Tell every agent once</h3>
            <p>
              Keep project notes in one place. Penny writes them into each agent&apos;s own instructions file, inside a clearly marked block, and
              leaves the rest of the file alone.
            </p>
            <ul>
              <li>CLAUDE.md, AGENTS.md, GEMINI.md, Cursor rules and Copilot</li>
              <li>
                <code>penny memory check</code> fails in CI if a file drifts
              </li>
            </ul>
            <p className="try">
              Try it: <code>penny memory add &quot;use pnpm, never npm&quot;</code>
            </p>
          </div>
          <Shot
            src="/screens/memory.png"
            w={1020}
            h={200}
            alt="penny memory lists the project notes and shows which agent instruction files are up to date."
          />
        </div>

        <div className="feature flip">
          <div className="feature-text">
            <h3>Pick up where any agent left off</h3>
            <p>
              Penny writes a short handoff note from the last session: what was asked, which files changed, what ran, and what the agent said
              last. Start the next agent from it, even a different one.
            </p>
            <ul>
              <li>Written automatically when a Claude Code session ends</li>
              <li>Plain Markdown, so any agent or person can read it</li>
            </ul>
            <p className="try">
              Try it: <code>penny handoff</code>, then <code>penny pickup --to codex</code>
            </p>
          </div>
          <Spotlight className="note-card">
            <div className="file">.penny/handoffs/2026-11-29-14-12-7f3a91c2.md</div>
            <h4>Handoff: let users cancel an order before it ships</h4>
            <dl>
              <dt>Agent</dt>
              <dd>Claude Code</dd>
              <dt>Stopped</dt>
              <dd>the session ended</dd>
              <dt>Changed</dt>
              <dd>src/orders.ts, src/refunds.ts, tests/orders.test.ts</dd>
              <dt>Ran</dt>
              <dd>npm test</dd>
            </dl>
            <blockquote>Cancel works. The refund test still fails: it expects cents, but refunds.ts returns dollars.</blockquote>
            <div className="then">
              <CopyCommand command="penny pickup --to codex" />
            </div>
          </Spotlight>
        </div>
      </section>

      <section className="section" aria-labelledby="cc-h">
        <div className="section-intro">
          <h2 id="cc-h">Extra help inside Claude Code</h2>
          <p>
            One command adds a status line showing what the current session has used, an optional spending cap that stops a runaway session,
            and automatic handoffs when a session ends. <code>penny cc uninstall</code> removes all of it.
          </p>
        </div>
        <div
          className="statusline-demo"
          role="img"
          aria-label="Example Claude Code status line from Penny: $1.84 this session, 82k tokens of context, 92% of a $2.00 cap."
        >
          <span className="y">◆ penny</span> · $1.84 session · ctx 82k · <span className="y">▓▓▓▓▓▓▓░ 92% of $2.00</span>
        </div>
        <div style={{ marginTop: 18 }}>
          <CopyCommand command="penny cc install --budget 2" />
        </div>
      </section>

      <section className="section" aria-labelledby="start-h">
        <div className="section-intro">
          <h2 id="start-h">Get started in a minute</h2>
          <p>You need Node.js 20 or newer, and a coding agent you&apos;ve already used on this machine.</p>
        </div>
        <ol className="steps">
          <Spotlight as="li" className="step">
            <h3>Install</h3>
            <p>
              <code>npm install -g penny-code</code> gives you the <code>penny</code> command. Or try it once with <code>npx penny-code</code>.
            </p>
          </Spotlight>
          <Spotlight as="li" className="step">
            <h3>Look around</h3>
            <p>
              Run <code>penny</code> inside a project. You&apos;ll see this week&apos;s usage, recent sessions there, and what to set up next.
            </p>
          </Spotlight>
          <Spotlight as="li" className="step">
            <h3>Set up what helps</h3>
            <p>
              Add a project note with <code>penny memory add</code>, or the Claude Code status line with <code>penny cc install</code>.
            </p>
          </Spotlight>
        </ol>
      </section>

      <section className="privacy" aria-labelledby="priv-h">
        <h2 id="priv-h">Your code stays on your machine</h2>
        <p>
          Penny reads the session files your agents already keep in your home folder, and writes plain files in your project. Nothing is
          uploaded, there&apos;s no account, and it collects no analytics. The source is on <a href={GITHUB}>GitHub</a> if you&apos;d like to check.
        </p>
      </section>

      <section className="section" aria-labelledby="faq-h">
        <div className="section-intro">
          <h2 id="faq-h">Questions</h2>
        </div>
        <div className="faq">
          {FAQ.map((f) => (
            <details key={f.q}>
              <summary>{f.q}</summary>
              <div className="a">{f.a}</div>
            </details>
          ))}
        </div>
      </section>

      <section className="closer" aria-labelledby="close-h">
        <DotField spacing={22} />
        <h2 id="close-h">Try it on a project you&apos;ve already worked on.</h2>
        <p>Penny reads history your agents already wrote, so it has something to show you from the first run.</p>
        <div className="actions">
          <CopyCommand command="npx penny-code" />
          <a className="btn btn-plain" href={GITHUB}>
            View on GitHub
          </a>
        </div>
      </section>
    </div>
    </>
  );
}
