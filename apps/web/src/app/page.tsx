import type { Metadata } from "next";
import { Pour } from "@/components/Pour";
import { HowItWorks, Progress, Questions, Story, TryIt } from "@/components/Landing";
import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import { HOME, pageMetadata } from "@/lib/share";

export const metadata: Metadata = pageMetadata({ ...HOME, path: "/" });

/** The roll in the devnet test run on the Pinocchio build, Tue 29 Dec 2026. */
const ROLL = "https://explorer.solana.com/tx/5i71DBg7etBmT6Rs49Xy8EZEUDVH4Qrw7xURaEaVd9nHnbWcV21wPsM3BcjhQLrMBhJbUcndj5jgQcDwFGTYZhLf?cluster=devnet";

export default function Home() {
  return (
    <>
      <SiteHeader />
      <main id="main">
        <section className="mx-auto grid w-[min(1240px,100%-48px)] gap-x-12 gap-y-10 pt-9 md:gap-y-14 md:pt-16 lg:grid-cols-12 lg:pt-16">
          <div className="lg:col-span-5 lg:pt-6">
            <h1 className="text-display">Your refund funds the next founder.</h1>
            <p className="mt-6 max-w-[34ch] text-body md:mt-8 md:text-lead">
              Deposit once and rank up to three raises. When one is oversubscribed, your refund rolls into your
              next pick instead of coming home.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-x-9 gap-y-4 md:mt-10">
              <a
                href="/new"
                className="inline-flex min-h-12 items-center rounded-[2px] bg-ink px-6 text-body text-porcelain hover:bg-slate"
              >
                Rank your raises
              </a>
              <a href="/raises" className="py-2.5 underline decoration-1 underline-offset-[0.24em] hover:decoration-2">
                See the raises
              </a>
            </div>
          </div>
          <div className="lg:col-span-7">
            <Pour explorer={ROLL} />
          </div>
        </section>
        <Story />
        <HowItWorks />
        <TryIt />
        <Progress />
        <Questions />
      </main>
      <SiteFooter />
    </>
  );
}
