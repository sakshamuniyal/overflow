/** The line at the foot of every page. */
export function SiteFooter() {
  return (
    <footer className={`mx-auto w-[min(1240px,100%-48px)] pt-28 pb-16 text-caption text-slate md:pt-40`}>
      <p className="max-w-[60ch]">
        Built by Saksham Uniyal for Shipmas on Meteora Eco, December 2026. In development, test money only. Nothing here
        is an offer or investment advice.
      </p>
    </footer>
  );
}
