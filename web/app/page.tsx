import Link from "next/link";
import { CopyCommand } from "./components/CopyCommand";
import { GITHUB } from "./components/Chrome";
import { PixelCoin, PixelIcon, type ICONS } from "./components/Pixel";
import { TerminalTabs, type Shot } from "./components/TerminalTabs";

const SHOTS: Shot[] = [
  {
    id: "overview",
    label: "penny",
    src: "/screens/overview.png",
    w: 1020,
    h: 500,
    alt: "Running penny in a project shows this week's usage for Claude Code and Codex, the sessions in this project, an open handoff, whether project notes are in sync, and suggested next steps.",
  },
  {
    id: "usage",
    label: "usage",
    src: "/screens/usage.png",
    w: 960,
    h: 470,
    alt: "penny usage lists Claude Code with 6 sessions and 7.8 million tokens, and Codex with its 5-hour limit 64% used and weekly limit 23% used.",
  },
  {
    id: "blame",
    label: "blame",
    src: "/screens/blame.png",
    w: 1100,
    h: 330,
    alt: "penny blame on src/orders.ts reports how many lines trace back to AI sessions, grouped by session with the prompt that produced them.",
  },
  {
    id: "memory",
    label: "memory",
    src: "/screens/memory.png",
    w: 1020,
    h: 200,
    alt: "penny memory lists the project notes and shows which agent instruction files are up to date.",
  },
];

const FEATURES: { icon: keyof typeof ICONS; title: string; body: string; cmd: string }[] = [
  {
    icon: "usage",
    title: "Usage and limits",
    body: "What each agent used this week and in the last five hours, the heaviest session, and Codex plan limits with the time until they reset.",
    cmd: "penny usage",
  },
  {
    icon: "blame",
    title: "AI blame",
    body: "Which lines of a file an agent wrote, in which session, and the prompt that asked for them. Works on code written before you installed Penny.",
    cmd: "penny blame src/orders.ts",
  },
  {
    icon: "notes",
    title: "One set of project notes",
    body: "Write a rule once. Penny keeps it in CLAUDE.md, AGENTS.md, GEMINI.md, Cursor and Copilot, and fails CI if one drifts.",
    cmd: 'penny memory add "use pnpm"',
  },
  {
    icon: "handoff",
    title: "Handoffs between agents",
    body: "A short note of where a session stopped: what was asked, what changed, what's left. Start the next agent from it, even a different one.",
    cmd: "penny pickup --to codex",
  },
];

const FAQ: { q: string; a: React.ReactNode }[] = [
  {
    q: "What's a coding agent?",
    a: "An AI you talk to in your terminal or a desktop app. You describe a change, and it reads your code, edits files and runs commands until it's done. Claude Code and Codex are the best known. They're good at the work and less good at telling you about it afterwards, which is where Penny comes in.",
  },
  {
    q: "Do I have to stop using Claude Code or Codex?",
    a: "No. Penny isn't another coding agent. You keep using the agents you like, and Penny reads what they leave behind on your machine.",
  },
  {
    q: "Does Penny send my code or prompts anywhere?",
    a: "No. It reads your agents' local session files and writes plain files in your project. No server, no account, no telemetry.",
  },
  {
    q: "I use Claude Code in the desktop app, not a terminal.",
    a: (
      <>
        Install the plugin and use Penny from the chat: <code>/penny:usage</code>, <code>/penny:blame</code>, <code>/penny:handoff</code> and the
        rest. Sessions from the desktop app are read the same way as terminal ones.
      </>
    ),
  },
  {
    q: "Which agents does it work with?",
    a: "Usage, blame and handoffs read Claude Code and Codex sessions. Project notes are written for Claude Code, Codex, OpenCode, Cursor, Gemini CLI and GitHub Copilot. Any agent can read a handoff, because it's plain Markdown.",
  },
  {
    q: "Why are costs shown “at API prices” on a subscription?",
    a: "Plan limits are measured in the same tokens, so the dollar figure is a yardstick: it shows which sessions were heavy, and what the work would cost on the pay-as-you-go API.",
  },
  {
    q: "What does it cost?",
    a: "Nothing. Penny is free and open source under the MIT license.",
  },
];

export default function Home() {
  return (
    <div className="page">
      <section className="hero">
        <div className="hero-coin">
          <PixelCoin size={112} />
        </div>
        <h1>Know what your coding agents did.</h1>
        <p className="lede">
          Usage, AI blame, shared project notes and handoffs for Claude Code, Codex and the agents you already use. Runs on your machine.
        </p>
        <div className="actions">
          <CopyCommand command="npx penny-code" label="Copy the command that runs Penny" />
          <Link className="btn btn-plain" href="/docs">
            Docs
          </Link>
        </div>
      </section>

      <TerminalTabs shots={SHOTS} />
      <p className="caption">Real output, run on a sample project.</p>

      <p className="works">
        Works alongside <strong>Claude Code</strong>, <strong>Codex</strong>, OpenCode, Cursor, Gemini CLI and GitHub Copilot.
      </p>

      <section className="section" aria-labelledby="what-h">
        <h2 id="what-h">Four questions, one command each</h2>
        <div className="features">
          {FEATURES.map((f) => (
            <article key={f.title} className="feature">
              <PixelIcon name={f.icon} size={28} />
              <h3>{f.title}</h3>
              <p>{f.body}</p>
              <code className="feature-cmd">{f.cmd}</code>
            </article>
          ))}
        </div>
      </section>

      <section className="section split" aria-labelledby="cc-h">
        <div>
          <h2 id="cc-h">Inside Claude Code</h2>
          <p className="sub">
            Install the plugin and Penny&apos;s commands appear in the chat, in the terminal or the desktop app. It also writes a handoff when a
            session ends, and can cap what a session spends.
          </p>
        </div>
        <div className="stack">
          <pre className="snippet">
            <code>
              <span className="dim">/plugin marketplace add</span> sarthwa8/penny{"\n"}
              <span className="dim">/plugin install</span> penny@penny
            </code>
          </pre>
          <ul className="slash">
            <li>
              <code>/penny:usage</code>
            </li>
            <li>
              <code>/penny:blame</code>
            </li>
            <li>
              <code>/penny:notes</code>
            </li>
            <li>
              <code>/penny:handoff</code>
            </li>
            <li>
              <code>/penny:pickup</code>
            </li>
            <li>
              <code>/penny:budget</code>
            </li>
          </ul>
        </div>
      </section>

      <section className="section" aria-labelledby="start-h">
        <h2 id="start-h">Get started</h2>
        <ol className="steps">
          <li>
            <h3>Run it</h3>
            <p>
              <code>npx penny-code</code> in a project you&apos;ve used an agent on. Node.js 20 or newer.
            </p>
          </li>
          <li>
            <h3>Install it</h3>
            <p>
              <code>npm install -g penny-code</code> gives you the <code>penny</code> command.
            </p>
          </li>
          <li>
            <h3>Add a note</h3>
            <p>
              <code>penny memory add</code> and every agent follows it from the next session.
            </p>
          </li>
        </ol>
      </section>

      <section className="section" aria-labelledby="faq-h">
        <h2 id="faq-h">Questions</h2>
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
        <PixelCoin size={40} />
        <h2 id="close-h">Try it on a project you&apos;ve already worked on.</h2>
        <div className="actions">
          <CopyCommand command="npx penny-code" />
          <a className="btn btn-plain" href={GITHUB}>
            GitHub
          </a>
        </div>
      </section>
    </div>
  );
}
