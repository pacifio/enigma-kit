import { useEffect, useState } from "react";
import { FallbackChain, type FallbackAttempt } from "@/components/ui/fallback-chain";
import { Label, Stack } from "../kit";

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const REQUEST = { name: "Help desk", line: "Ticket 4821", text: "Summarize this ticket in two sentences for the person on call. The customer was charged a cent too much after using a coupon." };
const RESPONSE = { name: "On-call channel", line: "The coupon is rounded twice, so the total is a cent too high.", text: "The coupon is rounded twice, so the total is a cent too high. A fix is in review and should be out today." };

type Plan = Omit<FallbackAttempt, "status"> & { error?: string; good?: boolean };
const PLAN: Plan[] = [
  { id: "large-eu", model: "Large", provider: "Europe", start: 0, end: 1_900, error: "Rate limited, asks to wait 40s", facts: [{ label: "Request", value: "req-7c1e" }, { label: "Answer", value: "429, too many requests" }] },
  { id: "large-us", model: "Large", provider: "US East", start: 2_000, end: 10_000, error: "No answer in time" },
  { id: "medium", model: "Medium", provider: "Europe", start: 10_100, end: 13_400, cost: 0.0042, good: true },
  { id: "own", model: "Small", provider: "Own server" },
];
/** The chain as it stood at `now` */
const chainAt = (now: number): FallbackAttempt[] =>
  PLAN.map(({ good, start, end, error, cost, facts, ...p }) => {
    if (start === undefined) return { ...p, status: now >= 13_400 ? "skipped" : "queued" };
    if (now < start) return { ...p, status: "queued" };
    if (now < end!) return { ...p, status: "running", start };
    return { ...p, start, end, error, cost, facts, status: good ? "done" : "failed" };
  });
const BROKEN: FallbackAttempt[] = PLAN.slice(0, 2).map((p) => ({ ...p, status: "failed" }));
const MANY: FallbackAttempt[] = Array.from({ length: 14 }, (_, i) => ({
  id: `m${i}`, model: i === 5 ? "Zusammenfassungsmodell mit besonders langem Namen" : `Medium ${i + 1}`, provider: "Region " + (i + 1),
  ...(i < 5 ? { status: "failed", start: i * 900, end: i * 900 + 850, error: i === 4 ? "The provider answered with a page that says the service is down for maintenance until further notice" : "Overloaded" } : i === 5 ? { status: "running", start: 4_500 } : { status: "queued" }),
}));

export default function Demo({ still }: { still?: boolean }) {
  const [now, setNow] = useState(6_000);
  const [again, setAgain] = useState(false);
  useEffect(() => {
    if (still) return;
    const id = setInterval(() => setNow((n) => (n > 18_000 ? 0 : n + 250)), 250);
    return () => clearInterval(id);
  }, [still]);
  return (
    <Stack gap={36} width={760}>
      <FallbackChain title="Summarize ticket 4821" attempts={chainAt(Math.min(now, 13_400))} now={now} request={REQUEST} response={RESPONSE} />
      <Stack gap={8}><Label>Answered</Label><FallbackChain title="Summarize ticket 4821" attempts={chainAt(20_000)} now={20_000} request={REQUEST} response={RESPONSE} /></Stack>
      <Stack gap={8}><Label>All failed{again ? ", and Retry could not send it" : ""}</Label><FallbackChain title="Summarize ticket 4821" attempts={BROKEN} now={20_000} request={REQUEST} response={RESPONSE} onRetry={async () => { await wait(900); setAgain(true); throw new Error("Both regions are still down. Try again in a minute."); }} /></Stack>
      <Stack gap={8}><Label>Many models, long texts</Label><FallbackChain title="Translate the terms of service, including the annexes and the footnotes" attempts={MANY} now={6_000} request={{ name: "Legal" }} limit={4} /></Stack>
      <Stack gap={8}><Label>Loading</Label><FallbackChain title="Summarize ticket 4821" attempts={[]} loading request={{ name: "Help desk" }} response={{ name: "On-call channel" }} /></Stack>
      <Stack gap={8}><Label>Empty</Label><FallbackChain title="Summarize ticket 4821" attempts={[]} /></Stack>
    </Stack>
  );
}
