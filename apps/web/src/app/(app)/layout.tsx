import { SiteFooter } from "@/components/SiteFooter";
import { SiteHeader } from "@/components/SiteHeader";
import { WalletButton, WalletProvider } from "@/components/wallet";

/** The pages that talk to devnet: Raises, Rank your raises and My picks. */
export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <WalletProvider>
      <SiteHeader actions={<WalletButton />} menu={<WalletButton full />} />
      <main id="main">{children}</main>
      <SiteFooter />
    </WalletProvider>
  );
}
