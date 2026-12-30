import { OVERFLOW_PROGRAM_ADDRESS } from "@overflow/client";

const LINKS = [
  { href: "https://x.com/overflow_raise", label: "@overflow_raise on X" },
  { href: "https://github.com/sakshamuniyal/overflow", label: "Code on GitHub" },
  { href: `https://explorer.solana.com/address/${OVERFLOW_PROGRAM_ADDRESS}?cluster=devnet`, label: "The program on Solana Explorer" },
];

/** The foot of every page: where to follow it, read the code and see the program, then the fine print. */
export function SiteFooter() {
  return (
    <footer className="w site-footer">
      <ul className="foot-links">
        {LINKS.map((l) => (
          <li key={l.href}>
            <a href={l.href}>{l.label}</a>
          </li>
        ))}
      </ul>
      <p>
        Built by Saksham Uniyal for Shipmas on Meteora Eco, December 2026. In development, test money only. Nothing here
        is an offer or investment advice.
      </p>
    </footer>
  );
}
