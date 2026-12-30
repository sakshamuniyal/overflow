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
    <div className="grid gap-x-12 gap-y-12 lg:grid-cols-12">
      <div className="lg:col-span-8">
        <h1 className="text-section">Raises</h1>
        <p className="mt-5 max-w-[52ch] text-body md:text-lead">
          Test raises on Meteora&rsquo;s presale program, on devnet. Pick up to three, in the order they close, and
          each refund rolls into the next.
        </p>
        <div className="mt-8 flex flex-wrap items-center gap-x-9 gap-y-4">
          <a href="/new" className="inline-flex min-h-12 items-center rounded-[2px] bg-ink px-6 text-body text-porcelain hover:bg-slate">
            Rank your raises
          </a>
        </div>
        <RaisesBoard />
      </div>
      <aside className="text-body text-slate lg:col-span-4 lg:pt-28">
        <h2 className="text-body font-[620] text-ink">About these raises</h2>
        <p className="mt-3 max-w-[40ch]">
          We made them for this demo. They run on Meteora&rsquo;s real presale program, but the money in them is test
          money, and the other backers are made up. Nothing here is a real project or a real sale.
        </p>
        <p className="mt-4 max-w-[40ch]">
          The bowl holds each raise&rsquo;s cap. The grey is what everyone else has offered, and the tick on the side
          marks the minimum it needs to go ahead.
        </p>
      </aside>
    </div>
  );
}
