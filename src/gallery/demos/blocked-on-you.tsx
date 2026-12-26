import { useState } from "react";
import { BlockedOnYou } from "@/components/ui/blocked-on-you";
import type { Span } from "@/kernel";
import { Label, Stack } from "../kit";
import { agents } from "../sample-run";

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const MIN = 60_000;
/** Nine in the morning, in the reader's own time zone */
const NINE = new Date(2026, 11, 11, 9).getTime();
const NOW = 268 * MIN;
let n = 0;
const work = (agentId: string, name: string, from: number, to?: number): Span => ({ id: `w${n++}`, agentId, kind: "agent", name, status: to === undefined ? "running" : "done", start: from * MIN, end: to === undefined ? undefined : to * MIN });
const ask = (agentId: string, name: string, detail: string, from: number, to?: number): Span => ({ id: `a${n++}`, agentId, kind: "human", name, detail, status: to === undefined ? "waiting" : "done", start: from * MIN, end: to === undefined ? undefined : to * MIN });
const day: Span[] = [
  work("lead", "Plan the week", 2, 31), ask("lead", "Confirm the plan", "Four fixes first, then the new coupon page. Is that the right order?", 31, 52), work("lead", "Hand out the work", 52, 74), work("lead", "Merge the fixes", 188, 236), ask("lead", "Merge #482 into main", "It rounds the coupon once, at the end. Six lines added, nine removed.", 236),
  work("scout", "Find where the cent comes from", 76, 131), work("scout", "Check last month's orders", 160, 214), ask("scout", "Read the order archive", "The archive holds names and addresses. May Scout read it for this one search?", 214, 222), work("scout", "Search the order archive", 222),
  work("coder", "Round once, at the end", 78, 118), ask("coder", "Change a shared file", "src/cart/total.ts is used by two other teams.", 118, 171), work("coder", "Finish the change", 171, 209), work("coder", "Clean up the helpers", 226, 249),
  work("writer", "Draft the release note", 134, 150), ask("writer", "Send to 3,812 people", "The email goes to everyone who paid a cent too much. It can't be taken back.", 150, 163), work("writer", "Send the email", 163, 169), ask("writer", "Publish the release note", "It goes to the public changelog.", 254),
];
const many: Span[] = Array.from({ length: 14 }, (_, i) => [work(`bot-${i}`, "Sort the inbox", 5 + i * 6, 90 + i * 9), ask(`bot-${i}`, "Send the replies", "Eleven replies are ready to go.", 90 + i * 9, i === 11 ? undefined : 96 + i * 12)]).flat();
const bots = Array.from({ length: 14 }, (_, i) => ({ id: `bot-${i}`, name: i === 1 ? "Kundenbetreuungsnachrichtensortierer" : `Mailbox ${i + 1}` }));

function Day({ fails }: { fails?: boolean }) {
  const [spans, setSpans] = useState(day);
  const end = (w: Span) => wait(600).then(() => {
    if (fails) throw new Error("The run was stopped in the meantime.");
    setSpans((all) => all.map((s) => (s.id === w.id ? { ...s, status: "done", end: NOW } : s)));
  });
  return <BlockedOnYou run={{ agents, spans, startedAt: NINE }} now={NOW} onApprove={end} onReject={end} />;
}

export default function Demo() {
  return (
    <Stack width={760}>
      <Day />
      <Label>Too many agents: whoever waits is always in sight</Label>
      <BlockedOnYou title="Mailboxes" run={{ agents: bots, spans: many, startedAt: NINE }} now={NOW} limit={5} />
      <Label>One wait, answered</Label>
      <BlockedOnYou title="Payments" period="yesterday" run={{ agents: agents.slice(2, 3), startedAt: NINE, spans: day.filter((s) => s.agentId === "coder").slice(0, 3) }} now={209 * MIN} />
      <Label>Loading, and nothing yet</Label>
      <BlockedOnYou run={{ agents: [], spans: [], startedAt: NINE }} loading />
      <BlockedOnYou run={{ agents: [], spans: [], startedAt: NINE }} now={0} />
    </Stack>
  );
}
