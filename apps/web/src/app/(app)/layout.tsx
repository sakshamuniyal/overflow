import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import { WalletButton, WalletProvider } from "@/components/wallet";

/** The pages that talk to devnet: Raises, Rank your raises and My picks. */
export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <WalletProvider>
      <SiteHeader actions={<WalletButton />} />
      <main id="main" className="mx-auto w-[min(1240px,100%-48px)] pt-10 md:pt-16">
        {children}
      </main>
      <SiteFooter />
    </WalletProvider>
  );
}
