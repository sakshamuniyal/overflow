import { Simulator } from "./Simulator";

function Logo() {
  return (
    <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true">
      <rect x="2.5" y="7" width="12" height="14" rx="3" fill="none" stroke="currentColor" strokeWidth="2" />
      <path d="M14.5 9.5c4 0 5.5 2.5 5.5 6" fill="none" stroke="var(--gold)" strokeWidth="2" strokeLinecap="round" />
      <circle cx="20" cy="19.5" r="2" fill="var(--gold)" />
    </svg>
  );
}

export function App() {
  return (
    <div className="shell">
      <header className="top">
        <div className="brand">
          <Logo />
          Overflow
        </div>
        <span className="badge">Simulation · no real money</span>
      </header>
      <main>
        <section className="hero">
          <h1>Your refund funds the next founder.</h1>
          <p>
            Deposit once and rank the raises you like. When your first choice turns most of your money away, or fails,
            the refund rolls into your next choice by itself.
          </p>
        </section>
        <Simulator />
      </main>
      <footer className="foot">
        <p>
          Simulation only: no wallet and no real money. Refunds follow the same rule as the Overflow program, rounded
          the same way.
        </p>
        <p>Overflow is an unaudited hackathon project built on Meteora's Presale Vault for Shipmas. Test money only.</p>
      </footer>
    </div>
  );
}
