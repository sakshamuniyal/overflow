import type { Metadata } from "next";

/** The site's address: link previews and the links in them use it. */
export const SITE_URL = "https://overflow-raise.vercel.app";

/** The home page's title and description; pages without their own (a missing page) use them too. */
export const HOME = {
  title: "Overflow: your refund funds the next founder",
  description:
    "Deposit once and rank up to three Meteora raises. When one is oversubscribed, your refund rolls into your next pick. Devnet, test money only.",
};

/** The picture X, Telegram and the rest show for a link: the same one the first site used. */
const PREVIEW = {
  url: `${SITE_URL}/link-preview.png`,
  width: 1200,
  height: 630,
  alt: "Overflow: your refund funds the next founder. Two bowls, the first full and pouring into the second.",
};

/**
 * A page's title and description, and the link preview made from them.
 * Next merges metadata one key deep, so a page's openGraph replaces the
 * layout's whole: every page gets all of it from here.
 */
export function pageMetadata({ title, description, path }: { title: string; description: string; path?: string }): Metadata {
  const url = path === undefined ? undefined : new URL(path, SITE_URL).toString();
  return {
    title,
    description,
    openGraph: { title, description, type: "website", siteName: "Overflow", url, images: [PREVIEW] },
    twitter: { card: "summary_large_image", site: "@overflow_raise", title, description, images: [PREVIEW] },
  };
}
