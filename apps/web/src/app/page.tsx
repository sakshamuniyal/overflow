import type { Metadata } from "next";
import { HeroPour } from "@/components/HeroPour";
import { HomeFall } from "@/components/HomeFall";
import { End, HowItWorks, Progress, Questions, Story, TryIt } from "@/components/Landing";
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
      <main id="main" className="home">
        {/* First, so it hears the hero start. */}
        <HomeFall />
        <section className="w hero" aria-labelledby="hero-title">
          <div>
            <h1 id="hero-title">Your refund funds the next founder.</h1>
            <p className="lead">
              Deposit once and rank up to three raises. When one is oversubscribed, your refund rolls into your next pick instead of
              coming home.
            </p>
            <div className="acts">
              <a className="btn" href="/new">
                Rank your raises
              </a>
              <a href="/raises">See the raises</a>
            </div>
          </div>
          <HeroPour explorer={ROLL} />
        </section>
        <Story />
        <HowItWorks />
        <TryIt />
        <Progress />
        <Questions />
        <End />
      </main>
      <SiteFooter />
    </>
  );
}
