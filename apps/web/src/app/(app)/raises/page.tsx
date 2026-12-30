import type { Metadata } from "next";
import { pageMetadata } from "@/lib/share";
import { RaisesBoard } from "./RaisesBoard";

export const metadata: Metadata = pageMetadata({
  title: "Raises: Overflow",
  description: "Test raises on Meteora’s presale program on devnet, with their caps, what’s been offered and when they close.",
  path: "/raises",
});

export default function RaisesPage() {
  return (
    <div className="w raises-page">
      <h1 className="title">Raises</h1>
      <p className="lead" style={{ maxWidth: "50ch", marginTop: "var(--s3)" }}>
        Test raises on Meteora&rsquo;s presale program, on devnet. The nearest bowl closes first. Pick up to three, and each refund
        rolls into the next one along.
      </p>
      <RaisesBoard />
      <aside className="raises-about" aria-labelledby="about-raises">
        <h2 id="about-raises" className="strong" style={{ fontSize: "var(--t1)", letterSpacing: 0, color: "var(--color-ink)" }}>
          About these raises
        </h2>
        <p>
          We made them for this demo. They run on Meteora&rsquo;s real presale program, but the money in them is test money, and the
          other backers are made up. Nothing here is a real project or a real sale.
        </p>
        <p>
          The bowl holds each raise&rsquo;s cap. The grey is what everyone else has offered. A raise offered more than its cap domes over the rim and
          spills, more the further over it is.
        </p>
      </aside>
    </div>
  );
}
