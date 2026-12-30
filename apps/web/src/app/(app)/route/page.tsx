import type { Metadata } from "next";
import { pageMetadata } from "@/lib/share";
import { MyPicks } from "./MyPicks";

export const metadata: Metadata = pageMetadata({
  title: "My picks: Overflow",
  description: "Where your test money is now, what happens next, and links to every step on Solana Explorer.",
  path: "/route",
});

export default function RoutePage() {
  return (
    <div className="w picks">
      <MyPicks />
      <noscript>
        <p className="notice soft">My picks reads your wallet&rsquo;s picks from devnet, which needs JavaScript. Every step is also on Solana Explorer.</p>
      </noscript>
    </div>
  );
}
