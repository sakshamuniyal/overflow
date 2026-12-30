"use client";
/**
 * The header on 900 px and under: one button that opens the pages, the wallet
 * and the devnet line in a panel under the header, over the page. It closes
 * with the button, Escape, a tap outside it or a link. The page behind stays
 * still while it is open. Without JavaScript the header shows the links
 * instead (see .nav in globals.css).
 */
import { usePathname } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { LINKS } from "./NavLinks";

const WIDE = "(min-width: 901px)";

export function Menu({ wallet }: { wallet?: React.ReactNode }) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const [top, setTop] = useState(0);
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);

  const close = useCallback((focusButton = true) => {
    setOpen(false);
    if (focusButton) button.current?.focus();
  }, []);

  useEffect(() => {
    if (!open) return;
    const html = document.documentElement;
    html.dataset.menu = "open";
    panel.current?.querySelector<HTMLElement>("a")?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      // A wallet list open inside the menu closes first, on its own.
      if (panel.current?.querySelector(".wallet-menu")) return;
      close();
    };
    const wide = matchMedia(WIDE);
    const onWide = () => wide.matches && close(false);
    document.addEventListener("keydown", onKey);
    wide.addEventListener("change", onWide);
    return () => {
      delete html.dataset.menu;
      document.removeEventListener("keydown", onKey);
      wide.removeEventListener("change", onWide);
    };
  }, [open, close]);

  return (
    <div className="menu">
      <button
        ref={button}
        type="button"
        className="menu-button"
        aria-label="Menu"
        aria-expanded={open}
        aria-controls="site-menu"
        onClick={() => {
          if (open) return close();
          // Under the header as it sits on screen now; the page stays put while the menu is open.
          setTop(Math.max(0, button.current?.closest("header")?.getBoundingClientRect().bottom ?? 0));
          setOpen(true);
        }}
      >
        <span aria-hidden="true" />
        <span aria-hidden="true" />
      </button>
      {open && <div className="menu-shade" style={{ top }} onClick={() => close()} aria-hidden="true" />}
      <div ref={panel} id="site-menu" className="menu-panel" hidden={!open} style={{ top }}>
        <div className="w">
          <nav aria-label="Main">
            {LINKS.map((l) => (
              <a key={l.href} href={l.href} aria-current={path === l.href ? "page" : undefined} onClick={() => close(false)}>
                {l.label}
              </a>
            ))}
          </nav>
          {wallet && <div className="menu-wallet">{wallet}</div>}
          <p className="soft">Devnet, test money only. Any Solana wallet works.</p>
        </div>
      </div>
    </div>
  );
}
