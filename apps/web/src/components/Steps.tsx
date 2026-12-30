/** The four steps, each with its drawing. Drawn on the server: they never move. */
import { bowl, drop, Pen, pour, rings, surface } from "@/lib/glass";

const STEPS = [
  {
    title: "Rank",
    text: "Pick up to three raises. Each has to close after the one before it.",
    art: (_pen: Pen) => bowl({ x: 52, y: 16, r: 46 }) + bowl({ x: 116, y: 62, r: 46 }) + bowl({ x: 180, y: 108, r: 46 }),
  },
  {
    title: "Deposit",
    text: "Sign once. All your money goes into your first pick.",
    art: (pen: Pen) => bowl({ x: 92, y: 62, r: 86, m: 0.6, rip: rings(92, surface(62, 86, 0.6), 7, 0.3) }) + drop(pen, 92, -6, surface(62, 86, 0.6), 13),
  },
  {
    title: "Get cut",
    text: "Too many backers? You keep a share and the rest is refunded. If the raise misses its minimum, you get everything back.",
    art: (pen: Pen) => bowl({ x: 92, y: 34, r: 86, o: 0.84, m: 0.16 }) + pour(pen, 92, 34, 86, 166, 12),
  },
  {
    title: "Roll on",
    text: "The refund goes into your next pick with no second signature. Whatever is left after your last pick returns to your wallet.",
    art: (pen: Pen) =>
      bowl({ x: 64, y: 22, r: 58, o: 0.84, m: 0.16 }) +
      bowl({ x: 146, y: 98, r: 58, o: 0.7, m: 0.3, rip: rings(128, surface(98, 58, 1), 6, 0.4) }) +
      pour(pen, 64, 22, 58, surface(98, 58, 1), 10),
  },
];

export function Steps() {
  return (
    <ol className="steps">
      {STEPS.map((s, i) => (
        <li key={s.title}>
          <svg viewBox="0 -6 236 180" aria-hidden="true" dangerouslySetInnerHTML={{ __html: s.art(new Pen(`st${i}-`)) }} />
          <h3>{s.title}</h3>
          <p className="soft">{s.text}</p>
        </li>
      ))}
    </ol>
  );
}
