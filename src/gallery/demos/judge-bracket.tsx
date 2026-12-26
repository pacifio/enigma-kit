import { useEffect, useState } from "react";
import { JudgeBracket, type Contender, type MatchVerdict } from "@/components/ui/judge-bracket";
import { Label, Stack } from "../kit";

const JUDGE = { id: "judge", name: "Reviewer", model: "Large", criteria: ["Fixes the cause", "All tests pass", "Small change"] };
const FIXES: Contender[] = [
  { id: "end", name: "Round at the end", meta: "6 lines, 48 of 48 tests pass", output: "The sum keeps all its digits until the coupon is taken off. Only the result is rounded, once.\n\nThree lines of a third of a cent add up to one cent, as on the receipt. No other file changes." },
  { id: "line", name: "Round every line", meta: "19 lines, 48 of 48 tests pass", output: "Every line is rounded after the coupon, then they are added up.\n\nEach line is right by itself, but many small ones can still add up to a cent too much." },
  { id: "cents", name: "Whole cents", meta: "412 lines, 45 of 48 tests pass", output: "All prices become whole numbers of cents. The database, the invoices and the shop have to change together." },
  { id: "bank", name: "Round to even", meta: "2 lines, 47 of 48 tests pass", output: "Halves go to the even neighbor, so mistakes up and down cancel each other out.\n\nIt hides the difference in most orders, not in all of them." },
  { id: "late", name: "Correct it afterwards", meta: "31 lines, 48 of 48 tests pass", output: "A nightly job looks for totals that are a cent off and books the difference." },
  { id: "lib", name: "Use a money library", meta: "88 lines, 48 of 48 tests pass", output: "All sums go through one library that knows about currencies and rounding." },
  { id: "floor", name: "Always round down", meta: "1 line, 44 of 48 tests pass", output: "The total is cut after two digits. Customers never pay a cent too much, the shop is short instead." },
  { id: "flag", name: "Behind a switch", meta: "54 lines, 48 of 48 tests pass", output: "The old and the new rounding stay next to each other until somebody turns the switch." },
];
const VERDICTS: [string, MatchVerdict][] = [
  ["0:0", { winner: "end", scores: [9.1, 7.2], reason: "It rounds once, where the money is taken. The other one keeps the mistake and makes it smaller." }],
  ["0:1", { winner: "bank", scores: [5.4, 6], reason: "Neither passes all tests, but this one changes two lines instead of 412." }],
  ["0:2", { winner: "lib", scores: [3.8, 7.9], reason: "A correction at night leaves wrong totals standing all day." }],
  ["0:3", { winner: "flag", scores: [4.1, 6.6], reason: "Always rounding down fails four tests." }],
  ["1:0", { winner: "end", scores: [9.1, 5.8], reason: "It fixes the cause, the other one only makes it rare." }],
  ["1:1", { winner: "lib", scores: [7.9, 6.2], reason: "Two ways to round side by side are one too many." }],
  ["2:0", { winner: "end", scores: [9.1, 8.3], reason: "Both are right. This one does it in six lines and without a new dependency." }],
];
const upTo = (n: number) => ({ verdicts: Object.fromEntries(VERDICTS.slice(0, n)), judging: VERDICTS[n]?.[0] });
const MANY: Contender[] = Array.from({ length: 16 }, (_, i) => ({ id: `c${i}`, name: i === 1 ? "Zusammenfassung mit Quellenangaben und Fußnoten" : `Draft ${i + 1}`, meta: `${90 + i * 7} words`, output: `Draft ${i + 1} of the release note.` }));
const HALF = Object.fromEntries([...Array.from({ length: 8 }, (_, i): [string, MatchVerdict] => [`0:${i}`, { winner: `c${i * 2 + (i % 2)}`, reason: "It is shorter and names the change first." }]), ["1:0", { winner: "c0", reason: "It says what customers have to do: nothing." }]]);

export default function Demo({ still }: { still?: boolean }) {
  const [step, setStep] = useState(4);
  useEffect(() => {
    if (still) return;
    const id = setInterval(() => setStep((n) => (n + 1) % (VERDICTS.length + 3)), 2_500);
    return () => clearInterval(id);
  }, [still]);
  return (
    <Stack gap={40} width={760}>
      <JudgeBracket task="Fix the checkout total" contenders={FIXES} judge={JUDGE} {...upTo(Math.min(step, 7))} />
      <Stack gap={8}><Label>Four attempts, decided. Using the winner fails the first time</Label><Decided /></Stack>
      <Stack gap={8}><Label>Sixteen, and it scrolls sideways</Label><JudgeBracket task="Release note" contenders={MANY} judge={{ ...JUDGE, criteria: ["Short", "Says what changes"] }} verdicts={HALF} judging="1:1" /></Stack>
      <Stack gap={8}><Label>An odd number: the last one moves on unjudged</Label><JudgeBracket task="Release note" contenders={MANY.slice(2, 5)} judge={{ ...JUDGE, criteria: ["Short"] }} verdicts={{}} /></Stack>
      <Stack gap={8}><Label>Loading</Label><JudgeBracket task="Fix the checkout total" contenders={[]} judge={JUDGE} verdicts={{}} loading /></Stack>
      <Stack gap={8}><Label>Empty</Label><JudgeBracket task="Fix the checkout total" contenders={[]} judge={JUDGE} verdicts={{}} /></Stack>
    </Stack>
  );
}

function Decided() {
  const [tries, setTries] = useState(0);
  const use = async () => {
    await new Promise((done) => setTimeout(done, 700));
    setTries(1);
    if (!tries) throw new Error("The branch is protected. Ask an admin, or try again.");
  };
  return <JudgeBracket task="Fix the checkout total" contenders={FIXES.slice(0, 4)} judge={JUDGE} verdicts={{ "0:0": VERDICTS[0][1], "0:1": VERDICTS[1][1], "1:0": VERDICTS[4][1] }} onPick={use} />;
}
