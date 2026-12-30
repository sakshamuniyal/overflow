import { Menu } from "./Menu";
import { NavLinks } from "./NavLinks";

/** The logo from marketing/: a raise, and its overflow pouring into the next. */
function Logo() {
  return (
    <svg viewBox="0 0 150 126" aria-hidden="true">
      <path d="M0 0H100A50 50 0 0 1 0 0Z" fill="#1A211E" />
      <path d="M50 76H150A50 50 0 0 1 50 76Z" fill="#D8860B" />
      <path d="M92 0h8v76.5h-8Z" fill="#D8860B" />
    </svg>
  );
}

/**
 * `actions` sits in the bar on wide screens: the wallet control on the app
 * pages. On 900 px and under the bar is the logo, "Devnet" and the menu, and
 * `menu` is the wallet control inside it.
 */
export function SiteHeader({ actions, menu }: { actions?: React.ReactNode; menu?: React.ReactNode }) {
  return (
    <header className="site-header">
      <a href="#main" className="skip">
        Skip to the content
      </a>
      <div className={`w nav${actions ? " has-actions" : ""}`}>
        <a href="/" className="brand">
          <Logo />
          Overflow
        </a>
        <NavLinks />
        <span className="net">Devnet, test money only</span>
        <span className="net-short">Devnet</span>
        {actions && <div className="actions">{actions}</div>}
        <Menu wallet={menu} />
      </div>
    </header>
  );
}
