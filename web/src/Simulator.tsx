import { useEffect, useId, useMemo, useRef, useState, type ReactNode, type Ref } from "react";
import { AnimatedNumber } from "./AnimatedNumber";
import { Bar } from "./Bar";
import { CoinLayer, coinsFor, sleep } from "./coins";
import { compact, money, times } from "./format";
import { parseDollars, simulate, toDollars, type Raise, type Result, type Step } from "./math";
import { PRESETS, SOURCE_7_9M, type Inputs, type PresetId, type RaiseInputs } from "./presets";

type Mode = "today" | "overflow";

/** Animation stage. 0: start. 1: the refund has reached raise B. DONE: finished. */
const DONE = 9;

interface Model {
  deposit: bigint;
  raises: [Raise, Raise];
}
type Errors = Record<string, string>;

function parseInputs(inputs: Inputs): { model: Model | null; errors: Errors } {
  const errors: Errors = {};
  const read = (key: string, text: string, positive = false) => {
    const v = parseDollars(text);
    if (v === null) errors[key] = "Enter an amount";
    else if (positive && v === 0n) errors[key] = "Must be more than $0";
    return v ?? 0n;
  };
  const deposit = read("deposit", inputs.deposit, true);
  const raises = inputs.raises.map((r, i) => {
    const cap = read(`${i}.cap`, r.cap, true);
    const minimum = read(`${i}.minimum`, r.minimum);
    const others = read(`${i}.others`, r.others);
    if (!errors[`${i}.cap`] && !errors[`${i}.minimum`] && minimum > cap) {
      errors[`${i}.minimum`] = "Can't be above the cap";
    }
    return { cap, minimum, others };
  }) as [Raise, Raise];
  return { model: Object.keys(errors).length ? null : { deposit, raises }, errors };
}

type Tone = "good" | "bad" | "hot" | "open";
interface Status {
  chip: string;
  chipTone: Tone;
  line: string;
  lineTone: Tone;
}

/** `failsAlone`: this raise would have failed without the backer's money. */
function statusOf(step: Step, open: boolean, failsAlone: boolean): Status {
  const short = step.raise.minimum - step.total;
  if (open) {
    const line = short > 0n ? `${compact(short)} short of its minimum` : "Past its minimum";
    return { chip: "Open", chipTone: "open", line, lineTone: "open" };
  }
  if (step.outcome === "failed") {
    return { chip: "Failed", chipTone: "bad", line: `Closed ${compact(short)} short of its minimum`, lineTone: "bad" };
  }
  if (failsAlone) return { chip: "Funded", chipTone: "good", line: "Passed its minimum", lineTone: "good" };
  if (step.outcome === "oversubscribed") {
    return { chip: "Funded", chipTone: "good", line: `${times(step.total, step.raise.cap)} oversubscribed`, lineTone: "hot" };
  }
  return { chip: "Funded", chipTone: "good", line: "Filled, within its cap", lineTone: "good" };
}

function caption(mode: Mode, today: Result, rolled: Result, deposit: bigint): string {
  const [a, bAlone] = today.steps;
  if (mode === "today") {
    const first =
      a.outcome === "failed"
        ? `Raise A fails, so all ${money(deposit)} comes home.`
        : a.refund > 0n
          ? `Raise A is ${times(a.total, a.raise.cap)} oversubscribed. You get ${money(a.invested)} in, and ${money(a.refund)} comes home.`
          : `Raise A takes all ${money(deposit)}.`;
    const second =
      bAlone.outcome === "failed"
        ? `Raise B closes ${compact(bAlone.raise.minimum - bAlone.total)} short and fails.`
        : "Raise B closes without you.";
    return `${first} ${second}`;
  }
  if (a.refund === 0n) return "Raise A takes all of it, so there is nothing to roll.";
  const b = rolled.steps[1];
  const first = `Your ${money(a.refund)} refund rolls into Raise B, your next choice.`;
  const back = b.refund > 0n ? ` ${money(b.refund)} comes home.` : "";
  if (b.outcome === "failed") {
    return `${first} It is still ${compact(b.raise.minimum - b.total)} short, so it all comes home.`;
  }
  if (bAlone.outcome === "failed") return `${first} It passes its minimum and gets funded.${back}`;
  return `${first} You get ${money(b.invested)} in.${back}`;
}

const biggest = (...v: bigint[]) => v.reduce((x, y) => (y > x ? y : x), 0n);

export function Simulator() {
  const [preset, setPreset] = useState<PresetId | null>("demo");
  const [inputs, setInputs] = useState<Inputs>(PRESETS.demo.inputs);
  const [errors, setErrors] = useState<Errors>({});
  const [model, setModel] = useState<Model>(() => parseInputs(PRESETS.demo.inputs).model!);
  const [mode, setMode] = useState<Mode>("today");
  const [stage, setStage] = useState(0);
  const [run, setRun] = useState({ animate: true });

  const today = useMemo(() => simulate(model.deposit, model.raises, false), [model]);
  const rolled = useMemo(() => simulate(model.deposit, model.raises, true), [model]);

  const layerEl = useRef<HTMLDivElement>(null);
  const layer = useRef<CoinLayer | null>(null);
  const walletEl = useRef<HTMLElement>(null);
  const homeEl = useRef<HTMLDivElement>(null);
  const aRefundEl = useRef<HTMLElement>(null);
  const bCardEl = useRef<HTMLElement>(null);
  const bLandEl = useRef<HTMLSpanElement>(null);
  const bRefundEl = useRef<HTMLElement>(null);

  // Plays the current mode's story. Reads the render that started it.
  useEffect(() => {
    if (!layerEl.current) return;
    const coins = (layer.current ??= new CoinLayer(layerEl.current));
    coins.clear();
    if (!run.animate) {
      setStage(DONE);
      return;
    }
    let alive = true;
    setStage(0);
    const refundA = today.steps[0].refund;
    (async () => {
      await sleep(450);
      if (!alive) return;
      if (mode === "today") {
        await coins.fly(aRefundEl.current!, homeEl.current!, coinsFor(refundA, model.deposit));
        if (!alive) return;
        coins.pulse(walletEl.current);
        setStage(DONE);
        return;
      }
      await coins.fly(aRefundEl.current!, bLandEl.current!, coinsFor(refundA, model.deposit), () => {
        if (alive) setStage(1);
      });
      if (!alive) return;
      setStage(1);
      coins.pulse(bCardEl.current, "52, 211, 153");
      await sleep(900);
      if (!alive) return;
      await coins.fly(bRefundEl.current!, homeEl.current!, coinsFor(rolled.home, model.deposit));
      if (!alive) return;
      coins.pulse(walletEl.current);
      setStage(DONE);
    })();
    return () => {
      alive = false;
      coins.clear();
    };
    // Only a new run restarts the story; it reads values from the render that started it.
  }, [run]);

  const apply = (next: Inputs, nextPreset: PresetId | null, animate: boolean) => {
    setInputs(next);
    setPreset(nextPreset);
    const parsed = parseInputs(next);
    setErrors(parsed.errors);
    if (parsed.model) {
      setModel(parsed.model);
      replay(animate);
    }
  };
  // Reset the stage in the same render as the change, so the end state never flashes.
  const replay = (animate = true) => {
    setStage(animate ? 0 : DONE);
    setRun({ animate });
  };
  const choose = (next: Mode) => {
    if (next === mode) return;
    setMode(next);
    replay();
  };
  const editRaise = (i: number, key: keyof RaiseInputs, value: string) => {
    const raises = inputs.raises.map((r, j) => (j === i ? { ...r, [key]: value } : r)) as Inputs["raises"];
    apply({ ...inputs, raises }, null, false);
  };

  const [A, B] = model.raises;
  const [a, bAlone] = today.steps;
  const bRolled = rolled.steps[1];
  const entered = mode === "overflow" && stage >= 1;
  const bShown = entered ? bRolled : bAlone;
  const home = stage === DONE ? (mode === "today" ? today.home : rolled.home) : 0n;
  const invested = a.invested + (entered ? bRolled.invested : 0n);
  const bStatus =
    mode === "today" ? statusOf(bAlone, false, false) : statusOf(bShown, !entered, bAlone.outcome === "failed");
  const dash = "—";

  return (
    <>
      <section className="controls">
        <div className="control">
          <span className="control-label" id="example-label">
            Example
          </span>
          <div className="seg" role="group" aria-labelledby="example-label">
            {(Object.keys(PRESETS) as PresetId[]).map((id) => (
              <button key={id} type="button" aria-pressed={preset === id} onClick={() => apply(PRESETS[id].inputs, id, true)}>
                {PRESETS[id].label}
              </button>
            ))}
            {preset === null && (
              <button type="button" aria-pressed="true" disabled>
                Yours
              </button>
            )}
          </div>
        </div>
        <div className="control control-mode">
          <div className="seg seg-mode" role="group" aria-label="Compare">
            <button type="button" aria-pressed={mode === "today"} onClick={() => choose("today")}>
              Today
            </button>
            <button
              type="button"
              className="is-overflow"
              aria-pressed={mode === "overflow"}
              onClick={() => choose("overflow")}
            >
              With Overflow
            </button>
          </div>
          <button type="button" className="replay" onClick={() => replay()}>
            <span aria-hidden="true">↻</span> Play again
          </button>
        </div>
      </section>

      <p className="preset-note">
        {preset === "real" ? (
          <>
            Raise A uses a real raise from November, which ran on MetaDAO: $7.9M offered for a $100K cap (
            <a href={SOURCE_7_9M} target="_blank" rel="noreferrer">
              source
            </a>
            ). Raise B is made up. Overflow is built on Meteora's Presale Vault, not MetaDAO.
          </>
        ) : preset === "demo" ? (
          "A hot raise that turns most money away, and a quiet one short of its minimum."
        ) : (
          "Your own numbers."
        )}
      </p>

      <p className={`caption is-${mode}`} aria-live="polite">
        {caption(mode, today, rolled, model.deposit)}
      </p>

      <section className="stage" aria-label="Where your money goes" data-stage={stage}>
        <article className="card wallet" ref={walletEl}>
          <header className="card-head">
            <div>
              <h2>You</h2>
              <p className="role">{mode === "today" ? "One raise at a time" : "One deposit, ranked choices"}</p>
            </div>
          </header>
          <ol className="order" aria-label="Your choices, in order">
            <li>
              <span className="order-n">1</span> Raise A
            </li>
            <li className={mode === "today" ? "is-off" : undefined}>
              <span className="order-n">2</span> Raise B
              <em>{mode === "today" ? "start again by hand" : "gets your refund"}</em>
            </li>
          </ol>
          <dl className="rows">
            <div>
              <dt>Deposit</dt>
              <dd className="num">{money(model.deposit)}</dd>
            </div>
            <div>
              <dt>Put to work</dt>
              <dd>
                <AnimatedNumber value={toDollars(invested)} format={money} />
              </dd>
            </div>
          </dl>
          <div className="home">
            <span className="home-label">Back in your wallet</span>
            <div className={`home-value${home > 0n ? " has-money" : ""}`} ref={homeEl}>
              <AnimatedNumber value={toDollars(home)} format={money} />
            </div>
          </div>
        </article>

        <RaiseCard
          name="Raise A"
          role="Your first choice"
          status={statusOf(a, false, false)}
          raise={A}
          offered={a.total}
          bar={
            <Bar
              scale={biggest(a.total, A.cap, A.minimum)}
              others={A.others}
              mine={a.deposit}
              cap={A.cap}
              minimum={A.minimum}
              focus={a.outcome === "failed" ? "minimum" : "cap"}
            />
          }
          rows={[
            { label: "You put in", value: money(a.deposit) },
            { label: "You got in", value: money(a.invested) },
            { label: "Refund", value: money(a.refund), ref: aRefundEl },
          ]}
        />

        <RaiseCard
          name="Raise B"
          role="Your next choice"
          status={bStatus}
          raise={B}
          offered={bShown.total}
          cardRef={bCardEl}
          bar={
            <Bar
              scale={biggest(bAlone.total, bRolled.total, B.cap, B.minimum)}
              others={B.others}
              mine={entered ? bRolled.deposit : 0n}
              cap={B.cap}
              minimum={B.minimum}
              focus={bAlone.outcome === "failed" ? "minimum" : "cap"}
              land={{ at: B.others, width: bRolled.deposit, ref: bLandEl }}
            />
          }
          rows={[
            { label: "Rolled in from Raise A", value: entered ? money(bRolled.deposit) : dash },
            { label: "You got in", value: entered ? money(bRolled.invested) : dash },
            { label: "Refund", value: entered ? money(bRolled.refund) : dash, ref: bRefundEl },
          ]}
          note={mode === "today" ? "Today your refund never reaches this raise." : ""}
        />

        <div className="coin-layer" ref={layerEl} aria-hidden="true" />
      </section>

      <ul className="legend" aria-label="Key">
        <li>
          <i className="key key-others" /> Others' money
        </li>
        <li>
          <i className="key key-mine" /> Your money
        </li>
        <li>
          <i className="key key-over" /> Over the cap, refunded
        </li>
        <li>
          <i className="key key-line" /> Minimum or cap
        </li>
      </ul>

      <section className="compare" aria-label="Today compared with Overflow">
        <table>
          <thead>
            <tr>
              <th />
              <th className={mode === "today" ? "is-active" : ""}>Today</th>
              <th className={mode === "overflow" ? "is-active is-overflow" : ""}>With Overflow</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <th>Put to work</th>
              <td className="num">{money(today.invested)}</td>
              <td className="num">{money(rolled.invested)}</td>
            </tr>
            <tr>
              <th>Back in your wallet</th>
              <td className="num">{money(today.home)}</td>
              <td className="num">{money(rolled.home)}</td>
            </tr>
            <tr>
              <th>Raise B</th>
              <td className={`tone-${bAlone.outcome === "failed" ? "bad" : "good"}`}>
                {bAlone.outcome === "failed" ? "Failed" : "Funded"}
              </td>
              <td className={`tone-${bRolled.outcome === "failed" ? "bad" : "good"}`}>
                {bRolled.outcome === "failed" ? "Failed" : "Funded"}
              </td>
            </tr>
          </tbody>
        </table>
      </section>

      <section className="numbers" aria-labelledby="numbers-title">
        <h2 id="numbers-title">Try your own numbers</h2>
        <div className="numbers-grid">
          <fieldset>
            <legend>You</legend>
            <Field
              label="Deposit"
              value={inputs.deposit}
              error={errors.deposit}
              onChange={(v) => apply({ ...inputs, deposit: v }, null, false)}
            />
          </fieldset>
          {(["Raise A, your first choice", "Raise B, your next choice"] as const).map((title, i) => (
            <fieldset key={title}>
              <legend>{title}</legend>
              <Field label="Cap" value={inputs.raises[i].cap} error={errors[`${i}.cap`]} onChange={(v) => editRaise(i, "cap", v)} />
              <Field
                label="Minimum"
                value={inputs.raises[i].minimum}
                error={errors[`${i}.minimum`]}
                onChange={(v) => editRaise(i, "minimum", v)}
              />
              <Field
                label="Offered by others"
                value={inputs.raises[i].others}
                error={errors[`${i}.others`]}
                onChange={(v) => editRaise(i, "others", v)}
              />
            </fieldset>
          ))}
        </div>
      </section>
    </>
  );
}

interface Row {
  label: string;
  value: string;
  ref?: Ref<HTMLElement>;
}

function RaiseCard(p: {
  name: string;
  role: string;
  status: Status;
  raise: Raise;
  offered: bigint;
  bar: ReactNode;
  rows: Row[];
  note?: string;
  cardRef?: Ref<HTMLElement>;
}) {
  return (
    <article className="card" ref={p.cardRef}>
      <header className="card-head">
        <div>
          <h2>{p.name}</h2>
          <p className="role">{p.role}</p>
        </div>
        <span key={p.status.chip} className={`chip tone-${p.status.chipTone}`}>
          {p.status.chip}
        </span>
      </header>
      <p className={`status-line tone-${p.status.lineTone}`}>{p.status.line}</p>
      <div className="stats">
        <div>
          <span>Cap</span>
          <strong className="num">{compact(p.raise.cap)}</strong>
        </div>
        <div>
          <span>Minimum</span>
          <strong className="num">{compact(p.raise.minimum)}</strong>
        </div>
        <div>
          <span>Offered</span>
          <strong>
            <AnimatedNumber value={toDollars(p.offered)} format={compact} />
          </strong>
        </div>
      </div>
      {p.bar}
      <dl className="rows">
        {p.rows.map((r) => (
          <div key={r.label}>
            <dt>{r.label}</dt>
            <dd className="num" ref={r.ref}>
              {r.value}
            </dd>
          </div>
        ))}
      </dl>
      {p.note !== undefined && <p className="card-note">{p.note || "\u00a0"}</p>}
    </article>
  );
}

function Field(p: { label: string; value: string; error?: string; onChange: (v: string) => void }) {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>{p.label}</label>
      <div className={`field-input${p.error ? " has-error" : ""}`}>
        <span aria-hidden="true">$</span>
        <input
          id={id}
          inputMode="decimal"
          autoComplete="off"
          spellCheck={false}
          value={p.value}
          aria-invalid={p.error ? true : undefined}
          aria-describedby={p.error ? `${id}-error` : undefined}
          onChange={(e) => p.onChange(e.target.value)}
        />
      </div>
      {p.error && (
        <span className="field-error" id={`${id}-error`}>
          {p.error}
        </span>
      )}
    </div>
  );
}
