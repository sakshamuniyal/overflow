/**
 * Everything on the home page below the hero: why it matters, how it works,
 * the simulator, honest progress, questions and the closing bowl. Words follow
 * the "Safe to say" list in docs/PITCH.md.
 */
import { Bars } from "./Bars";
import { Simulator } from "./Simulator";
import { Steps } from "./Steps";
import { DISH, DISH_X, dishFrame } from "@/lib/hero";
import { Pen } from "@/lib/glass";

export function Story() {
  return (
    <section id="why" aria-labelledby="why-title" className="dark band">
      <div className="w">
        <div className="in">
          <h2 id="why-title">One raise in November sent about $7.8&nbsp;million home.</h2>
          <Bars />
          <p className="soft">Each line is $100,000. The thick one got in.</p>
          <div className="three">
            <p>
              The raise had room for $100,000. Backers offered{" "}
              <a href="https://x.com/MetaDAOProject/status/2119867936429191262">$7.9 million</a>. The rest went back to people who
              had just said they wanted to fund a startup.
            </p>
            <p>
              A month later, another raise on the same platform had room for $50,000 and drew{" "}
              <a href="https://x.com/MetaDAOProject/status/2131469564172964226">$52,198</a>. Nothing connects the two.
            </p>
            <p>
              Across 23 raises there since April 2025,{" "}
              <a href="https://x.com/raisoor/status/2128454709614952800">one person&rsquo;s tally</a> has $624.7 million offered and
              $45.4 million accepted. They ran on MetaDAO, which has no connection to Overflow.
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}

export function HowItWorks() {
  return (
    <section id="how" aria-labelledby="how-title" className="band">
      <div className="w">
        <div className="in">
          <h2 id="how-title">One deposit, up to three raises</h2>
          <Steps />
          <p style={{ marginTop: "var(--s5)", maxWidth: "58ch" }}>
            You can stop at any point. If a raise is still open, your money comes out of it and back to you.
          </p>
          <div className="two">
            <div>
              <h3>For backers who keep getting refunded</h3>
              <p className="soft">
                People over-commit to popular raises because they expect to be cut. With Overflow, whatever is cut goes to something
                else you chose, so you can commit what you mean.
              </p>
            </div>
            <div>
              <h3>For founders one push from their goal</h3>
              <p className="soft">
                You are reaching people whose money was just turned away and who already ranked your raise. If nobody fills the gap, a
                raise that misses its minimum gives everything back.
              </p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

export function TryIt() {
  return (
    <section id="try" aria-labelledby="try-title" className="band" style={{ paddingTop: 0 }}>
      <div className="w">
        <div className="in">
          <h2 id="try-title">Try it with your own numbers</h2>
          <p className="lead" style={{ maxWidth: "52ch", marginTop: "var(--s3)" }}>
            Two raises. Raise A has room for $100,000 and needs $50,000. Raise B needs $50,000 and has room for no more.
          </p>
          <Simulator />
        </div>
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
    <section id="progress" aria-labelledby="progress-title" className="band" style={{ paddingTop: 0 }}>
      <div className="w">
        <div className="in">
          <h2 id="progress-title">What&rsquo;s built so far</h2>
          <dl className="facts">
            {PROGRESS.map((p) => (
              <div key={p.what}>
                <dt>{p.what}</dt>
                <dd>
                  <span className="strong">{p.status}.</span> <span className="soft">{p.text}</span>
                </dd>
              </div>
            ))}
          </dl>
          <p className="acts">
            <a href={PROGRAM}>The program on Solana Explorer</a>
            <a href={ROLL}>A refund rolling from one raise into the next</a>
            <a href="https://github.com/sakshamuniyal/overflow">The code</a>
          </p>
        </div>
      </div>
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
    <section id="questions" aria-labelledby="questions-title" className="band" style={{ paddingTop: 0 }}>
      <div className="w">
        <div className="in">
          <h2 id="questions-title">Questions</h2>
          <div className="qs">
            {QUESTIONS.map(({ q, a }) => (
              <div key={q}>
                <h3>{q}</h3>
                {a.map((p) => (
                  <p key={p} className="soft">
                    {p}
                  </p>
                ))}
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

/** The closing bowl: the trickle from the hero lands here. Drawn settled on the server; the page fills it as the stream arrives. */
const DISH_SCALE = { wide: 328 / 440, narrow: 278 / 440 };
const dish = (layout: "wide" | "narrow") => dishFrame(new Pen(`d9${layout[0]}`).begin(DISH_SCALE[layout]), layout, DISH_X[layout], 1);

export function End() {
  return (
    <section className="w end" aria-labelledby="end-title">
      <div>
        <h2 id="end-title">What&rsquo;s left always comes home.</h2>
        <p className="lead">Try the whole journey on devnet. The test money is free and one signature is all it takes.</p>
        <div className="acts">
          <a className="btn" href="/new">
            Rank your raises
          </a>
        </div>
      </div>
      <div>
        <svg data-dish="" className="dish wide" viewBox={`0 0 ${DISH.W} ${DISH.H}`} aria-hidden="true" dangerouslySetInnerHTML={{ __html: dish("wide") }} />
        <svg data-dish="" className="dish narrow" viewBox={`0 0 ${DISH.W} ${DISH.H}`} aria-hidden="true" dangerouslySetInnerHTML={{ __html: dish("narrow") }} />
      </div>
    </section>
  );
}
