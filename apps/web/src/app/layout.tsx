import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import "./globals.css";

const ysabeau = localFont({
  src: "../fonts/ysabeau.woff2",
  weight: "1 1000",
  variable: "--font-ysabeau",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Overflow: your refund funds the next founder",
  description:
    "Deposit once and rank up to three Meteora raises. When a raise can’t take all of your money, the rest rolls into your next pick. Devnet, test money only.",
};

export const viewport: Viewport = {
  themeColor: "#F1F2F0",
  colorScheme: "light",
};

/**
 * Runs before the first paint: says whether the pour may move, so the page
 * never shows the settled state and then jumps back to the start. If the
 * animation has not taken over within 4 seconds, the settled state shows.
 */
const MOTION = `(function(){var d=document.documentElement;try{d.dataset.motion=matchMedia("(prefers-reduced-motion: reduce)").matches?"off":"on"}catch(e){d.dataset.motion="off"}setTimeout(function(){if(!document.querySelector("[data-pour][data-live]"))d.dataset.motion="off"},4000)})()`;

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={ysabeau.variable} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: MOTION }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
