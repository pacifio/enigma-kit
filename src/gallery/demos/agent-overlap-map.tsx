import { useState } from "react";
import { AgentOverlapMap, type OverlapConflict, type OverlapPerson, type OverlapSeverity } from "@/components/ui/agent-overlap-map";
import { Label, Stack } from "../kit";

const PEOPLE: OverlapPerson[] = [
  { id: "ada", name: "Ada Lind", note: "Pricing page and plan limits" },
  { id: "ben", name: "Ben Okafor", note: "Billing mails" },
  { id: "chi", name: "Chi Nguyen", note: "Checkout" },
  { id: "dana", name: "Dana Roth", note: "Help pages" },
  { id: "eli", name: "Eli Moreau", note: "Sign-up form" },
  { id: "finn", name: "Finn Aalto", note: "Search" },
  { id: "gia", name: "Gia Romano", note: "Phone app" },
];
const side = (personId: string, agentName: string) => ({ personId, agentName });
const CONFLICTS: OverlapConflict[] = [
  { id: "seats", label: "Contradicts", title: "Ada's agent raises the limit of the Pro plan to 50 seats, while Ben's still writes 25 into the billing mails.", severity: "high", sides: [side("ada", "Builder"), side("ben", "Writer")] },
  { id: "total", label: "Same files", title: "Both change how the checkout adds up the total, in checkout/total.ts.", severity: "high", sides: [side("chi", "Builder"), side("ada", "Builder")] },
  { id: "faq", label: "Same work", title: "Two agents write an answer to “What counts as a seat?”.", severity: "medium", sides: [side("dana", "Writer"), side("ben", "Writer")] },
  { id: "coupon", label: "Out of date", title: "The help page on coupons describes the field that is being taken out of the checkout, and the sign-up form links to it.", severity: "medium", sides: [side("dana", "Writer"), side("chi", "Builder"), side("eli", "Builder")] },
  { id: "button", label: "Same files", title: "Both rename the same button. The changes can be merged.", severity: "low", sides: [side("eli", "Builder"), side("chi", "Reviewer")] },
];
const NAMES = "Ada Ben Chi Dana Eli Finn Gia Hana Ivo Jana Kim Leo Mia Nils Ola Pia Quin Rosa Sami Theodora-Alexandrina".split(" ");
const CROWD: OverlapPerson[] = NAMES.map((name, i) => ({ id: `p${i}`, name: `${name} ${"LMNR"[i % 4]}.`, note: `Part ${i + 1} of the release` }));
const LEVELS: OverlapSeverity[] = ["low", "medium", "high", "low", "medium"];
const many = (n: number): OverlapConflict[] => Array.from({ length: n }, (_, i) => ({
  id: `m${i}`, label: i === 7 ? "Widerspricht der Preisübersicht" : ["Same files", "Contradicts", "Same work"][i % 3], severity: LEVELS[i % 5], title: `Overlap ${i + 1}: two agents change the same part of the release.`,
  sides: [side(`p${(i * 7) % 20}`, i === 3 ? "Übersetzungsassistent" : "Builder"), side(`p${(i * 3 + 5) % 20}`, "Builder"), ...(i % 6 === 0 ? [side(`p${(i + 10) % 20}`, "Builder")] : [])],
}));

export default function Demo() {
  return (
    <Stack gap={40} width={760}>
      <AgentOverlapMap people={PEOPLE} conflicts={CONFLICTS} />
      <Stack gap={8}><Label>Pointed at from a list outside</Label><Outside /></Stack>
      <Stack gap={8}><Label>Fifteen overlaps among twenty agents</Label><AgentOverlapMap people={CROWD} conflicts={many(15)} /></Stack>
      <Stack gap={8}><Label>Far too many, the worst stay</Label><AgentOverlapMap people={CROWD} conflicts={many(40)} limit={5} /></Stack>
      <Stack gap={8}><Label>One</Label><AgentOverlapMap people={PEOPLE.slice(0, 2)} conflicts={CONFLICTS.slice(0, 1)} /></Stack>
      <Stack gap={8}><Label>None</Label><AgentOverlapMap people={PEOPLE} conflicts={[]} /></Stack>
      <Stack gap={8}><Label>Loading</Label><AgentOverlapMap people={[]} conflicts={[]} loading /></Stack>
      <Stack gap={8}><Label>Empty</Label><AgentOverlapMap people={[]} conflicts={[]} /></Stack>
    </Stack>
  );
}

function Outside() {
  const [at, setAt] = useState<string | null>("coupon");
  return <AgentOverlapMap people={PEOPLE} conflicts={CONFLICTS} highlighted={at} onHighlight={(id) => id && setAt(id)} />;
}
