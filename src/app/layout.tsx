import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "../../tokens/tokens.css";
import "../gallery/gallery.css";
import { SITE, TAGLINE } from "../gallery/site";

export const metadata: Metadata = {
  metadataBase: new URL(SITE),
  title: "Enigma Kit",
  description: TAGLINE,
  icons: { icon: { url: "/enigma.svg", type: "image/svg+xml" } },
};
export const viewport: Viewport = { width: "device-width", initialScale: 1 };

// Before anything is drawn, or a dark page would flash white. A server doesn't know what the browser prefers
const theme = `(function(){var t;try{t=localStorage.getItem("theme")}catch(e){}document.documentElement.className=t==="dark"||t==="light"?t:matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light"})()`;

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: theme }} />
        {/* The wall of the front page waits for its width, which only a script can tell */}
        <noscript><style>{".g-wall ul:not([data-ready]) { visibility: visible; }"}</style></noscript>
      </head>
      <body>{children}</body>
    </html>
  );
}
