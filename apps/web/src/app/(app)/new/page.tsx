import type { Metadata } from "next";
import { pageMetadata } from "@/lib/share";
import { RankRaises } from "./RankRaises";

export const metadata: Metadata = pageMetadata({
  title: "Rank your raises: Overflow",
  description: "Pick up to three test raises on devnet and deposit once. Whatever one can’t take rolls into the next.",
  path: "/new",
});

export default function NewPage() {
  return (
    <div className="max-w-[52rem]">
      <h1 className="text-section">Rank your raises</h1>
      <p className="mt-5 max-w-[50ch] text-body md:text-lead">
        Pick up to three open raises and deposit once. Your money goes into the first. Whatever it can&rsquo;t take
        rolls into the next, and whatever is left at the end comes back to you.
      </p>
      <RankRaises />
    </div>
  );
}
