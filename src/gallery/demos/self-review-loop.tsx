import { useState } from "react";
import { SelfReviewLoop, type ReviewRound } from "@/components/ui/self-review-loop";
import { Button } from "@/components/ui/button-clean";
import { Label, Row, Stack } from "../kit";

const R: ReviewRound[] = [
  { id: "r1", draft: "Wrote the release note, 182 words", critique: "Too long, and the coupon is only named at the end", score: 58 },
  { id: "r2", draft: "Cut it to 96 words, coupon first", critique: "Says “rounding error”, which customers don't know", score: 74 },
  { id: "r3", draft: "Now it says the total was a cent too high", critique: "Clear. It names what changed and who is affected", score: 91 },
];
const step = (n: number): ReviewRound[] => {
  const r = R[Math.floor(n / 3)];
  const before = R.slice(0, Math.floor(n / 3));
  return n >= 9 ? R : [...before, n % 3 === 0 ? { id: r.id, phase: "writing" } : n % 3 === 1 ? { id: r.id, draft: r.draft, phase: "reviewing" } : r];
};
const LOST: ReviewRound[] = [...R.slice(0, 2), { id: "l3", draft: "Took the word out", critique: "Now it doesn't say what was wrong at all", score: 70 }, { id: "l4", draft: "One sentence on the cent, one on the refund", critique: "Good, but the refund date is a guess", score: 82 }, { id: "l5", draft: "Left the date out", critique: "Readers will ask when the money comes", score: 79 }];
const LONG = "Der Ton passt nicht zu einer Entschuldigung: Der erste Satz erklärt die Rundung, bevor überhaupt gesagt wird, dass Kundinnen und Kunden zu viel bezahlt haben. Außerdem fehlt, wann das Geld zurückkommt, und das Wort Umsatzsteuervoranmeldungszeitraum gehört nicht in eine Nachricht an den Kundenkreis.";
const MANY: ReviewRound[] = Array.from({ length: 11 }, (_, i) => ({ id: `m${i}`, draft: i === 9 ? undefined : `Draft ${i + 1}`, critique: i === 8 ? LONG : i === 10 ? "Short enough now" : "Still too long", score: i === 9 ? undefined : 40 + i * 3 }));

/** One moment after the other, by hand */
function Steps() {
  const [n, setN] = useState(7);
  return (
    <Stack gap={12}>
      <SelfReviewLoop title="Release note for the coupon fix" rounds={step(n)} />
      <Row><Button size="sm" variant="secondary" onClick={() => setN(n >= 9 ? 0 : n + 1)}>{n >= 8 ? "From the start" : "Next moment"}</Button></Row>
    </Stack>
  );
}

export default function Demo() {
  return (
    <Stack width={640} gap={28}>
      <Steps />
      <Stack gap={8}><Label>Passed, with two rounds to spare</Label><SelfReviewLoop title="Release note for the coupon fix" rounds={R} /></Stack>
      <Stack gap={8}><Label>Out of rounds</Label><SelfReviewLoop title="Release note for the coupon fix" rounds={LOST}><Button size="sm" variant="secondary" onClick={() => {}}>Take round 4</Button></SelfReviewLoop></Stack>
      <Stack gap={8}><Label>Many rounds, long words, and a score that is missing</Label><SelfReviewLoop title="Entschuldigung an alle Kundinnen und Kunden mit einem Gutschein aus der Weihnachtsaktion" rounds={MANY} maxRounds={14} threshold={70} /></Stack>
      <Stack gap={8}><Label>One round only</Label><SelfReviewLoop title="Subject line" rounds={[{ id: "o", phase: "writing" }]} maxRounds={1} /></Stack>
      <Stack gap={8}><Label>On its way, and empty</Label><SelfReviewLoop rounds={[]} loading /><SelfReviewLoop rounds={[]} /></Stack>
    </Stack>
  );
}
