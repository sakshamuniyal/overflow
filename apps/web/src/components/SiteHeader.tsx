/** The logo from marketing/: a raise, and its overflow pouring into the next. */
function Logo() {
  return (
    <svg viewBox="0 0 150 126" aria-hidden="true" className="h-[29px] w-auto">
      <path d="M0 0H100A50 50 0 0 1 0 0Z" fill="var(--color-ink)" />
      <path d="M50 76H150A50 50 0 0 1 50 76Z" fill="var(--color-amber)" />
      <path d="M92 0h8v76.5h-8Z" fill="var(--color-amber)" />
    </svg>
  );
}

const links = [
  { href: "/raises", label: "Raises" },
  { href: "/#how", label: "How it works" },
  { href: "/route", label: "My picks" },
];

/** `actions` sits at the end of the bar: the wallet control on the app pages. */
export function SiteHeader({ actions }: { actions?: React.ReactNode }) {
  return (
    <header className="mx-auto w-[min(1240px,100%-48px)] pt-3 md:pt-8">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:left-6 focus:top-4 focus:bg-porcelain focus:px-3 focus:py-2"
      >
        Skip to the content
      </a>
      <div className="flex flex-wrap items-center gap-x-5 md:gap-x-9">
        <p className="order-first w-full pb-3 text-caption text-slate md:order-last md:w-auto md:pb-0">
          Devnet, test money only
        </p>
        <a href="/" className="mr-auto inline-flex items-center gap-3 text-[1.6875rem] leading-none font-[450]">
          <Logo />
          Overflow
        </a>
        <nav aria-label="Main" className="hidden gap-9 md:flex">
          {links.map((l) => (
            <a key={l.href} href={l.href} className="py-2.5 text-body underline-offset-[0.24em] hover:underline">
              {l.label}
            </a>
          ))}
        </nav>
        {actions && <div>{actions}</div>}
        {/* On a phone the links fold into a disclosure that needs no JavaScript. */}
        <details className="group relative md:hidden">
          <summary className="flex min-h-11 cursor-pointer list-none items-center text-body [&::-webkit-details-marker]:hidden">
            <span className="group-open:hidden">Menu</span>
            <span className="hidden group-open:inline">Close</span>
          </summary>
          <nav aria-label="Main" className="absolute right-0 z-10 mt-2 flex min-w-48 flex-col bg-porcelain py-2 outline outline-1 outline-ink">
            {links.map((l) => (
              <a key={l.href} href={l.href} className="px-5 py-3 text-body hover:underline">
                {l.label}
              </a>
            ))}
          </nav>
        </details>
      </div>
    </header>
  );
}
