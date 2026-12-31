import type { Metadata } from "next";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import { bowl } from "@/lib/glass";
import { HOME, pageMetadata } from "@/lib/share";

export const metadata: Metadata = pageMetadata({ ...HOME, title: "Page not found: Overflow" });

/** Any address the site does not have. Without this, Next shows its own page, white on porcelain in dark mode. */
export default function NotFound() {
  return (
    <>
      <SiteHeader />
      <main id="main">
        <section className="w hero" aria-labelledby="missing-title">
          <div>
            <h1 id="missing-title">There&rsquo;s no page here.</h1>
            <p className="lead">The address may be mistyped, or the page may have moved.</p>
            <div className="acts">
              <a className="btn" href="/">
                Go to the home page
              </a>
              <a href="/new">Rank your raises</a>
            </div>
          </div>
          <figure>
            <svg viewBox="0 0 420 262" width="100%" aria-hidden="true" dangerouslySetInnerHTML={{ __html: bowl({ x: 210, y: 38, r: 203 }) }} />
          </figure>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
