import Link from "next/link";
import { CopyCommand } from "./components/CopyCommand";
import { GITHUB } from "./components/Chrome";
import { asset } from "@/lib/base";
import { DotField, Spotlight, Tilt } from "./components/Effects";
import FaultyTerminal from "./components/rb/FaultyTerminal";
import DecryptedText from "./components/rb/DecryptedText";
import ElectricBorder from "./components/rb/ElectricBorder";
import LogoLoop from "./components/rb/LogoLoop";
import MagicBento, { type MagicBentoItem } from "./components/rb/MagicBento";
import CountUp from "./components/rb/CountUp";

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

function Card({ title, body, cmd, children }: { title: string; body: string; cmd: string; children?: React.ReactNode }) {
  return (
    <div className="bento-card">
      <h3>{title}</h3>
      <p>{body}</p>
      <code className="bento-cmd">{cmd}</code>
      {children && <div className="bento-visual">{children}</div>}
    </div>
  );
}

const img = (src: string, w: number, h: number, alt: string) => <img src={asset(src)} width={w} height={h} alt={alt} loading="lazy" />;

const BENTO: MagicBentoItem[] = [
  {
    colSpan: 2,
    content: (
      <Card
        title="See your usage across every agent"
        body="What each agent used this week and in the last five hours, the heaviest session, and Codex plan limits with the time until they reset."
        cmd="penny usage"
      >
        {img("/screens/usage.png", 960, 470, "penny usage lists Claude Code with 6 sessions and 7.8 million tokens, and Codex with its 5-hour limit 64% used and weekly limit 23% used.")}
      </Card>
    ),
  },
  {
    content: (
      <Card
        title="Tell every agent once"
        body="Write a project note once. Penny copies it into every agent's instructions file, and fails CI if one drifts."
        cmd={'penny memory add "use pnpm"'}
      >
        <ul className="mini-files" aria-label="Instruction files Penny keeps in sync">
          {["CLAUDE.md", "AGENTS.md", "GEMINI.md", ".cursor/rules/penny.mdc", ".github/copilot-instructions.md"].map((f) => (
            <li key={f}>
              <span aria-hidden="true">✓</span> {f}
            </li>
          ))}
        </ul>
      </Card>
    ),
  },
  {
    content: (
      <Card
        title="Pick up where any agent left off"
        body="A short handoff note from the last session: what was asked, which files changed, what ran. Start the next agent from it, even a different one."
        cmd="penny pickup --to codex"
      >
        <div className="mini-note">
          <strong>Handoff: let users cancel an order</strong>
          <span>Claude Code · session ended</span>
          <span>src/orders.ts, src/refunds.ts</span>
          <em>“The refund test still fails: it expects cents.”</em>
        </div>
      </Card>
    ),
  },
  {
    colSpan: 2,
    content: (
      <Card
        title="Find out which lines an AI wrote, and why"
        body="Point Penny at a file: which lines came from an agent, which session, and the prompt that asked for them. Works on code written before you installed Penny."
        cmd="penny blame src/orders.ts"
      >
        {img("/screens/blame.png", 1100, 330, "penny blame on src/orders.ts reports how many lines trace back to AI sessions, grouped by session with the prompt that produced them.")}
      </Card>
    ),
  },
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
      <div className="hero-bg" aria-hidden="true">
        <FaultyTerminal
          tint="#5fd49a"
          glyphs="characters"
          scale={1.5}
          digitSize={1.4}
          timeScale={0.35}
          scanlineIntensity={0.35}
          glitchAmount={0.7}
          flickerAmount={0.5}
          curvature={0.12}
          brightness={0.8}
          vignette={0.55}
          mouseStrength={0.25}
          clickEffect="none"
        />
      </div>
      <div className="page">
      <section className="hero">
        <h1>
          <DecryptedText
            text="Know what your coding agents did, and keep them on the same page."
            animateOn="view"
            sequential
            revealDirection="start"
            speed={22}
            encryptedClassName="enc"
          />
        </h1>
        <p className="lede">
          Penny is a small command-line companion for Claude Code, Codex and other AI coding agents. It shows what they used, which lines of
          your code they wrote, and keeps every agent working from the same project notes.
        </p>
        <div className="actions">
          <ElectricBorder color="#5fd49a" theme="dark" borderRadius={12} speed={0.8} chaos={0.6} thickness={1.5}>
            <CopyCommand command="npx penny-code" label="Copy the command that runs Penny" />
          </ElectricBorder>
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
        <LogoLoop
          logos={AGENTS.map(([name, tier]) => ({
            node: <span className={`chip${tier ? " tier2" : ""}`}>{name}</span>,
            title: name,
          }))}
          speed={60}
          gap={14}
          logoHeight={40}
          hoverSpeed={15}
          fadeOut
          fadeOutColor="#fbfbf9"
          ariaLabel="Coding agents Penny works alongside"
        />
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

        <MagicBento items={BENTO} columns={3} rowHeight={450} gap={16} radius={18} theme="dark" glowColor="95, 212, 154" particleCount={8} />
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
          <span className="y">◆ penny</span> · <CountUp from={0} to={1.84} decimals={2} prefix="$" duration={1.6} /> session · ctx <CountUp to={82} duration={1.6} suffix="k" /> · <span className="y">▓▓▓▓▓▓▓░ <CountUp to={92} duration={1.6} suffix="%" /> of $2.00</span>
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
