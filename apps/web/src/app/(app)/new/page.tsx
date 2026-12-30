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
    <RankRaises
      intro={
        <>
          <h1 className="title">Rank your raises</h1>
          <p className="lead" style={{ maxWidth: "42ch", margin: "var(--s3) 0 var(--s4)" }}>
            Pick up to three. Your money goes into the first, and whatever it can&rsquo;t take rolls into the next. What is left at the
            end comes back to you.
          </p>
        </>
      }
    />
  );
}
