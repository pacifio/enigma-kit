import type { Metadata } from "next";
import type { ReactNode } from "react";
import "../../tokens/tokens.css";
import "../gallery/gallery.css";

export const metadata: Metadata = {
  title: "Enigma Kit",
  description: "Components for interfaces to AI agents: what they do, what it costs and when they need you.",
  icons: { icon: { url: "/enigma.svg", type: "image/svg+xml" } },
};

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
