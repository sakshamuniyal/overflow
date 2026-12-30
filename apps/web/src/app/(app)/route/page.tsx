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
    <div className="max-w-[52rem]">
      <h1 className="text-section">My picks</h1>
      <p className="mt-5 max-w-[50ch] text-body md:text-lead">Where your money is now, and what happens next.</p>
      <MyPicks />
    </div>
  );
}
