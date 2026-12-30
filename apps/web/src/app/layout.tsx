import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { GlassDefs } from "@/components/GlassDefs";
import { Light } from "@/components/Light";
import { HOME, SITE_URL, pageMetadata } from "@/lib/share";
import "./globals.css";

const ysabeau = localFont({
  src: "../fonts/ysabeau.woff2",
  weight: "1 1000",
  variable: "--font-ysabeau",
  display: "swap",
});

export const metadata: Metadata = { metadataBase: new URL(SITE_URL), ...pageMetadata(HOME) };

export const viewport: Viewport = {
  themeColor: "#F1F2F0",
  colorScheme: "light",
};

/**
 * Runs before the first paint: says whether the pour may move, so the page
 * never shows the settled state and then jumps back to the start. If the
 * animation has not taken over within 4 seconds, the settled state shows.
 */
const MOTION = `(function(){var d=document.documentElement;d.dataset.js="on";try{d.dataset.motion=matchMedia("(prefers-reduced-motion: reduce)").matches?"off":"on"}catch(e){d.dataset.motion="off"}setTimeout(function(){if(!document.querySelector("[data-pour][data-live]"))d.dataset.motion="off"},4000)})()`;

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={ysabeau.variable} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: MOTION }} />
      </head>
      <body>
        <Light />
        <GlassDefs />
        {children}
      </body>
    </html>
  );
}
