import type { Metadata } from "next";
import { Shot } from "../../gallery/shot";

// One demo without anything around it. What it shows is on the item's own page, so that is the one to find
export const metadata: Metadata = { title: "Enigma Kit", robots: { index: false } };

export default function Page() {
  return <Shot />;
}
