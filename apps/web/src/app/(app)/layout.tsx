import { SiteHeader } from "@/components/SiteHeader";
import { WalletButton, WalletProvider } from "@/components/wallet";

/** The pages that talk to devnet: Raises, Rank your raises and My picks. */
export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <WalletProvider>
      <SiteHeader actions={<WalletButton />} />
      <main id="main" className="mx-auto w-[min(1240px,100%-48px)] pt-10 pb-28 md:pt-16">
        {children}
      </main>
    </WalletProvider>
  );
}
