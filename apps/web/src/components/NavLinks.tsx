"use client";
import { usePathname } from "next/navigation";

export const LINKS = [
  { href: "/raises", label: "Raises" },
  { href: "/new", label: "Rank your raises" },
  { href: "/route", label: "My picks" },
];

/** The three pages, with the one you are on marked for screen readers and underlined. */
export function NavLinks() {
  const path = usePathname();
  return (
    <nav aria-label="Main" className="links">
      {LINKS.map((l) => (
        <a key={l.href} href={l.href} aria-current={path === l.href ? "page" : undefined}>
          {l.label}
        </a>
      ))}
    </nav>
  );
}
