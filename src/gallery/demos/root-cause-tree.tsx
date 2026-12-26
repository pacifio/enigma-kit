import { useEffect, useState } from "react";
import { RootCauseTree, type Cause, type Failure } from "@/components/ui/root-cause-tree";
import { Label, Stack } from "../kit";

const LOG = { kind: "Log", source: "cart.test.ts:88", content: "expected 41.60, received 41.61\n  subtotal 52.00\n  coupon   10.40\n  total    41.61" };
const DIFF = { kind: "Diff", source: "src/cart/total.ts", content: "- const net = round(price * (1 - share));\n- return round(net * count);\n+ return round(price * (1 - share) * count);" };
const OUT: Cause = { id: "prices", title: "Old prices in the test data", status: "ruled-out", reason: "They match the shop's list.", at: 12_000, evidence: { kind: "Call", source: "read_prices", content: '{ "changed": 0, "compared": 214 }', language: "json" } };

/** The search as it stood after each step */
const search = (step: number): Failure => ({
  id: "cent", title: "Checkout total is a cent off", detail: "1 of 48 tests", evidence: LOG,
  children: [
    step > 0 ? OUT : { id: OUT.id, title: OUT.title, status: "checking", reason: "Comparing them with the shop's list." },
    {
      id: "round", title: "Rounded twice", gate: "all", files: ["src/cart/total.ts", "src/cart/coupon.ts"], at: step > 3 ? 48_000 : undefined,
      ...(step > 3 ? { status: "confirmed", reason: "Both steps round, and the coupon makes it show." } : { status: step > 0 ? "checking" : "open", reason: step > 0 ? "Following a total through the code." : undefined }),
      children: [
        { id: "item", title: "Each item is rounded first", status: step > 1 ? "confirmed" : step > 0 ? "checking" : "open", reason: step > 1 ? "Line 41 rounds before it multiplies." : undefined, files: ["src/cart/total.ts"], at: step > 1 ? 31_000 : undefined, evidence: step > 1 ? DIFF : undefined },
        { id: "coupon", title: "The coupon leaves half a cent", status: step > 3 ? "confirmed" : step > 1 ? "checking" : "open", reason: step > 3 ? "20% of 8.67 is 1.734." : undefined, at: step > 3 ? 48_000 : undefined },
      ],
    },
    { id: "tax", title: "Tax added to the wrong sum", status: "open" },
  ],
});
const DEEP: Failure = {
  id: "import", title: "Der nächtliche Kundenstammdatenimport ist zum dritten Mal in Folge abgebrochen", detail: "Since Monday", gate: "any",
  children: Array.from({ length: 9 }, (_, i): Cause => ({
    id: `c${i}`, title: i === 1 ? "The time zone of the scheduler and the time zone of the database are not the same during the switch to winter time" : `Batch ${i + 1} is too large`,
    status: "ruled-out", reason: i === 1 ? "Both run on UTC, and the last switch was eight weeks ago, long before the first night on which it stopped." : `It had ${((i + 2) * 400).toLocaleString("en-US")} rows, the limit is 5,000.`,
    children: i === 7 ? [{ id: "lock", title: "Another job holds the lock", status: "checking" }, { id: "disk", title: "The disk is full" }] : undefined,
  })),
};
const NONE: Failure = { id: "slow", title: "Search took 9 seconds", detail: "Once, at 14:02", children: [{ id: "index", title: "Missing index", status: "ruled-out", reason: "The plan uses it." }, { id: "load", title: "Too many requests", status: "ruled-out", reason: "It was a quiet hour." }] };
const wait = () => new Promise((done) => setTimeout(done, 700));

export default function Demo({ still }: { still?: boolean }) {
  const [step, setStep] = useState(2);
  useEffect(() => {
    if (still) return;
    const id = setInterval(() => setStep((s) => (s + 1) % 8), 2_500);
    return () => clearInterval(id);
  }, [still]);
  return (
    <Stack gap={36} width={760}>
      <RootCauseTree failure={search(step)} onFix={wait} onRetry={wait} />
      <Stack gap={8}><Label>Found. Fixing it fails</Label><RootCauseTree failure={search(4)} onFix={() => Promise.reject(new Error("The branch is protected. Ask an admin or pick another branch."))} onRetry={wait} /></Stack>
      <Stack gap={8}><Label>Everything ruled out</Label><RootCauseTree failure={NONE} /></Stack>
      <Stack gap={8}><Label>Far too many, long texts</Label><RootCauseTree failure={DEEP} limit={5} /></Stack>
      <Stack gap={8}><Label>No idea yet</Label><RootCauseTree failure={{ id: "new", title: "The mail was sent twice", detail: "2 minutes ago" }} /></Stack>
      <Stack gap={8}><Label>Loading</Label><RootCauseTree loading /></Stack>
      <Stack gap={8}><Label>Empty</Label><RootCauseTree /></Stack>
    </Stack>
  );
}
