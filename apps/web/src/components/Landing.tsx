/**
 * Everything on the home page below the hero: why it matters, how it works,
 * the simulator, honest progress and questions. Words follow the "Safe to
 * say" list in docs/PITCH.md.
 */
import { Simulator } from "./Simulator";

const wrap = "mx-auto w-[min(1240px,100%-48px)]";
const link = "underline decoration-1 underline-offset-[0.24em] hover:decoration-2";

export function Story() {
  const lines = Array.from({ length: 79 }, (_, i) => i);
  return (
    <section id="why" aria-labelledby="why-title" className={`${wrap} pt-24 md:pt-36`}>
      <h2 id="why-title" className="max-w-[20ch] text-section">
        One raise in November sent about $7.8&nbsp;million home.
      </h2>
      <div
        role="img"
        aria-label="79 lines of $100,000 each. One thick line is the money that was accepted."
        className="mt-12 flex h-28 items-stretch justify-between md:mt-16 md:h-40"
      >
        {lines.map((i) => (
          <span key={i} className={i === 0 ? "w-1 bg-ink" : "w-px bg-slate/70"} />
        ))}
      </div>
      <p className="mt-4 text-caption text-slate">Each line is $100,000. The thick one got in.</p>
      <div className="mt-12 grid gap-x-12 gap-y-6 md:grid-cols-3">
        <p className="max-w-[40ch]">
          The raise had room for $100,000. Backers offered{" "}
          <a className={link} href="https://x.com/MetaDAOProject/status/2119867936429191262">
            $7.9 million
          </a>
          . The rest went back to people who had just said they wanted to fund a startup.
        </p>
        <p className="max-w-[40ch]">
          A month later, another raise on the same platform had room for $50,000 and drew{" "}
          <a className={link} href="https://x.com/MetaDAOProject/status/2131469564172964226">
            $52,198
          </a>
          . Nothing connects the two.
        </p>
        <p className="max-w-[40ch]">
          Across 23 raises there since April 2025,{" "}
          <a className={link} href="https://x.com/raisoor/status/2128454709614952800">
            one person&rsquo;s tally
          </a>{" "}
          has $624.7 million offered and $45.4 million accepted. They ran on MetaDAO, which has no connection to
          Overflow.
        </p>
      </div>
    </section>
  );
}

const STEPS = [
  { title: "Rank", text: "Pick up to three raises. Each has to close after the one before it." },
  { title: "Deposit", text: "Sign once. All your money goes into your first pick." },
  {
    title: "Get cut",
    text: "Too many backers? You keep a share and the rest is refunded. If the raise misses its minimum, you get everything back.",
  },
  {
    title: "Roll on",
    text: "The refund goes into your next pick with no second signature. Whatever is left after your last pick returns to your wallet.",
  },
];

export function HowItWorks() {
  return (
    <section id="how" aria-labelledby="how-title" className={`${wrap} pt-24 md:pt-36`}>
      <h2 id="how-title" className="text-section">
        One deposit, up to three raises
      </h2>
      <ol className="mt-12 grid gap-x-12 gap-y-10 sm:grid-cols-2 lg:grid-cols-4">
        {STEPS.map((s, i) => (
          <li key={s.title}>
            <h3 className="text-title">
              <span className="tabular text-slate">{i + 1}.</span> {s.title}
            </h3>
            <p className="mt-3 max-w-[34ch]">{s.text}</p>
          </li>
        ))}
      </ol>
      <p className="mt-12 max-w-[58ch]">
        You can stop at any point. If a raise is still open, your money comes out of it and back to you.
      </p>
      <div className="mt-20 grid gap-x-12 gap-y-12 md:grid-cols-2">
        <div>
          <h3 className="text-title">For backers who keep getting refunded</h3>
          <p className="mt-3 max-w-[48ch]">
            People over-commit to popular raises because they expect to be cut. With Overflow, whatever is cut goes to
            something else you chose, so you can commit what you mean.
          </p>
        </div>
        <div>
          <h3 className="text-title">For founders one push from their goal</h3>
          <p className="mt-3 max-w-[48ch]">
            You are reaching people whose money was just turned away and who already ranked your raise. If nobody
            fills the gap, a raise that misses its minimum gives everything back.
          </p>
        </div>
      </div>
    </section>
  );
}

export function TryIt() {
  return (
    <section id="try" aria-labelledby="try-title" className={`${wrap} pt-24 md:pt-36`}>
      <h2 id="try-title" className="text-section">
        Try it with your own numbers
      </h2>
      <p className="mt-5 max-w-[52ch] md:text-lead">
        Two raises. Raise A has room for $100,000 and needs $50,000. Raise B needs $50,000 and has room for no more.
      </p>
      <div className="mt-10">
        <Simulator />
      </div>
    </section>
  );
}

const PROGRESS = [
  {
    what: "The refund program",
    status: "Done",
    text: "38 tests pass, run against Meteora’s own Presale Vault program, including failed raises, early exits and attempts to send money elsewhere.",
  },
  {
    what: "A bot that moves refunds",
    status: "Done",
    text: "Anyone can run it, and it can only send money to your next pick or back to you.",
  },
  {
    what: "Solana’s test network",
    status: "Live",
    text: "The program is on devnet with test raises. Rank them, deposit test money, and watch a refund move.",
  },
  {
    what: "Real money",
    status: "Not yet",
    text: "The code hasn’t been audited. Until it is, Overflow uses test tokens only.",
  },
];

/** The devnet program and the roll from the test run on Tue 29 Dec. */
const PROGRAM = "https://explorer.solana.com/address/FdEXnuVodfSsAgWngomA6EEwts3ZUtGVpitcfRZNqpaa?cluster=devnet";
const ROLL = "https://explorer.solana.com/tx/5i71DBg7etBmT6Rs49Xy8EZEUDVH4Qrw7xURaEaVd9nHnbWcV21wPsM3BcjhQLrMBhJbUcndj5jgQcDwFGTYZhLf?cluster=devnet";

export function Progress() {
  return (
    <section id="progress" aria-labelledby="progress-title" className={`${wrap} pt-24 md:pt-36`}>
      <h2 id="progress-title" className="text-section">
        What&rsquo;s built so far
      </h2>
      <dl className="mt-12 grid max-w-[52rem] gap-y-8">
        {PROGRESS.map((p) => (
          <div key={p.what} className="grid gap-x-12 gap-y-1 sm:grid-cols-[14rem_1fr]">
            <dt className="font-[620]">{p.what}</dt>
            <dd className="max-w-[52ch]">
              <span className="font-[620]">{p.status}.</span> {p.text}
            </dd>
          </div>
        ))}
      </dl>
      <p className="mt-10 flex flex-wrap gap-x-9 gap-y-3">
        <a className={link} href={PROGRAM}>
          The program on Solana Explorer
        </a>
        <a className={link} href={ROLL}>
          A refund rolling from one raise into the next
        </a>
        <a className={link} href="https://github.com/sakshamuniyal/overflow">
          The code
        </a>
      </p>
    </section>
  );
}

const QUESTIONS: { q: string; a: string[] }[] = [
  {
    q: "Can Overflow take my money?",
    a: [
      "The program has no instruction that sends funds anywhere except the raises you ranked or your own wallet. Whoever holds the program’s upgrade key could change that, so a real launch would need that key locked or shared, and an audit.",
      "An earlier test version had a bug that could have let someone else spend your deposit. Our own attack tests found it, and it’s fixed in the version now on devnet. Overflow hasn’t been audited, so use test money only.",
    ],
  },
  {
    q: "Who moves the refund?",
    a: [
      "Anyone can. Our bot does it while it runs, and My picks has a button for it. A stranger can trigger the same step and gains nothing by it. If nobody does it before your next pick closes, that pick is skipped and the money comes back to you.",
    ],
  },
  {
    q: "Does rolled money crowd out a raise’s other backers?",
    a: [
      "It can. When a raise is over its limit, more money means a smaller share for each person. Rolled money helps most when a raise would otherwise fail. Letting founders choose whether to accept it is a planned next step.",
    ],
  },
  {
    q: "Which raises does it work with?",
    a: [
      "Raises on Meteora’s Presale Vault that split tokens by how much each person put in, are open to everyone and use the same currency. Each one has to close later than the raise before it, because a refund only exists once a raise is over.",
    ],
  },
  {
    q: "What does it cost?",
    a: ["Nothing today beyond Solana’s network fees, paid in test SOL. The plan is a small fee paid by the founder who receives rolled money. That isn’t built."],
  },
  {
    q: "Is Meteora behind this?",
    a: ["No. Overflow is built on Meteora’s public Presale Vault, which is in beta. Meteora hasn’t reviewed or endorsed it."],
  },
];

export function Questions() {
  return (
    <section id="questions" aria-labelledby="questions-title" className={`${wrap} pt-24 md:pt-36`}>
      <h2 id="questions-title" className="text-section">
        Questions
      </h2>
      <div className="mt-12 grid gap-x-12 gap-y-12 md:grid-cols-2">
        {QUESTIONS.map(({ q, a }) => (
          <div key={q}>
            <h3 className="text-title">{q}</h3>
            {a.map((p) => (
              <p key={p} className="mt-3 max-w-[52ch]">
                {p}
              </p>
            ))}
          </div>
        ))}
      </div>
    </section>
  );
}
