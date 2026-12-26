import { useEffect, useState } from "react";
import { AgentSequence, type SeqMessage, type SeqParticipant } from "@/components/ui/agent-sequence";
import { Label, Stack } from "../kit";
import { agents } from "../sample-run";

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const SEC = 1000;
const you: SeqParticipant = { id: "you", name: "You", role: "Owns the shop", kind: "person" };
const github: SeqParticipant = { id: "github", name: "GitHub", role: "Searches and changes the code", kind: "tool" };
const msg = (id: string, from: string, to: string, text: string, at: number, more: Partial<SeqMessage> = {}): SeqMessage => ({ id, from, to, text, at: at * SEC, ...more });
const reply = (id: string, from: string, to: string, text: string, at: number, replyTo: string, more: Partial<SeqMessage> = {}) => msg(id, from, to, text, at, { kind: "reply", replyTo, ...more });

// The lead asks two at once. The answer of the scout comes after everything the coder did in between
const first: SeqMessage[] = [
  msg("m1", "you", "lead", "Fix the checkout total", 0),
  msg("m2", "lead", "lead", "Find it, fix it, prove it", 2),
  msg("m3", "lead", "scout", "Where is it rounded?", 6, { frame: "par" }),
  msg("m4", "lead", "coder", "Prepare a failing test", 7, { frame: "par" }),
  msg("m5", "scout", "github", "search_code(\"round(\")", 9, { frame: "par", detail: "round( in packages/cart and packages/checkout, without the tests" }),
  reply("m6", "github", "scout", "3 matches", 11, "m5", { frame: "par", detail: "cart.ts:42, cart.ts:88, coupon.ts:17" }),
  reply("m7", "coder", "lead", "Off by one cent", 19, "m4", { frame: "par" }),
  reply("m8", "scout", "lead", "Twice, in cart.ts", 24, "m3", { frame: "par" }),
  msg("m9", "lead", "coder", "Round once, at the end", 26),
  msg("m10", "coder", "github", "push(\"fix/total\")", 48, { status: "failed", frame: "retry", detail: "The branch is protected. Pushing to it needs a review." }),
  msg("m11", "coder", "github", "open_pull_request(482)", 51, { frame: "retry" }),
  reply("m12", "github", "coder", "#482 is open", 53, "m11", { frame: "retry" }),
  reply("m13", "coder", "lead", "Six lines, tests pass", 72, "m9"),
  msg("m14", "lead", "you", "Merge #482?", 74, { kind: "question", status: "waiting", detail: "It rounds the coupon once, at the end. Six lines added, nine removed." }),
];
const after: SeqMessage[] = [
  reply("m15", "you", "lead", "Yes, merge it", 92, "m14"),
  msg("m16", "lead", "github", "merge(482)", 93),
  reply("m17", "github", "lead", "Merged into main", 96, "m16"),
  reply("m18", "lead", "you", "The total is right again", 98, "m1"),
];

function Live({ fails }: { fails?: boolean }) {
  const [answered, setAnswered] = useState(0);
  // The rest of the run comes in one after the other
  useEffect(() => {
    if (!answered || answered >= after.length) return;
    const t = setTimeout(() => setAnswered((n) => n + 1), 1400);
    return () => clearTimeout(t);
  }, [answered]);
  const answer = () => wait(500).then(() => { if (fails) throw new Error("The run was stopped in the meantime."); setAnswered(1); });
  return <AgentSequence title="Fix the checkout total" participants={[you, agents[0], agents[1], agents[2], github]} messages={[...first, ...after.slice(0, answered)]} status={answered >= after.length ? "done" : "running"} onApprove={answer} onReject={() => wait(500).then(() => { throw new Error("The lead has already merged it."); })} maxHeight={640} />;
}

const readers = Array.from({ length: 10 }, (_, i): SeqParticipant => ({ id: `r${i}`, name: i === 1 ? "Rechnungsprüfungsassistent" : `Reader ${i + 1}`, role: "Reads contracts" }));
const many: SeqMessage[] = Array.from({ length: 200 }, (_, i): SeqMessage => {
  const [turn, r] = [Math.floor(i / 20), i % 10];
  const ask = i % 20 < 10;
  return { id: `n${i}`, from: ask ? "lead" : `r${r}`, to: ask ? `r${r}` : "lead", kind: ask ? "ask" : "reply", replyTo: ask ? undefined : `n${turn * 20 + r}`, text: ask ? `Contract ${turn * 10 + r + 1}` : "No price change", at: i * 19 * SEC };
});

export default function Demo() {
  return (
    <Stack width={780}>
      <Live />
      <Label>200 messages between eleven, still running</Label>
      <AgentSequence title="Read the supplier contracts" participants={[agents[0], ...readers]} messages={many} status="running" maxHeight={360} />
      <Label>Handed over, over and failed</Label>
      <AgentSequence
        title="Refund a double charge" status="failed"
        participants={[you, agents[0], agents[2]]}
        messages={[
          msg("a", "you", "lead", "A customer was charged twice for the same order on the evening of the sale", 0),
          msg("b", "lead", "coder", "You know payments", 3, { kind: "handoff" }),
          msg("c", "coder", "coder", "Two charges, one order", 9),
          reply("d", "coder", "you", "The refund was declined", 14, "a", { status: "failed", detail: "The card has expired. Ask the customer for a new one and try again." }),
        ]}
      />
      <Label>One message, loading, and nothing yet</Label>
      <AgentSequence participants={[you, agents[0]]} messages={[{ id: "a", from: "you", to: "lead", text: "Are you there?" }]} status="running" />
      <AgentSequence participants={[]} messages={[]} loading />
      <AgentSequence participants={[]} messages={[]} />
    </Stack>
  );
}
