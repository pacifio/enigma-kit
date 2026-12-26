import { useEffect, useState } from "react";
import { CollaborationStream, type StreamMessage, type StreamReply } from "@/components/ui/collaboration-stream";
import { Label, Stack } from "../kit";
import { agents } from "../sample-run";

const NOW = Date.UTC(2026, 11, 11, 14, 30);
const ago = (min: number) => NOW - min * 60_000;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

const messages: StreamMessage[] = [
  { id: "1", from: "you", to: "lead", kind: "ask", text: "Customers with a coupon pay a cent too much. Can this be out before the weekend?", at: ago(26) },
  { id: "2", from: "lead", to: "scout", kind: "start", text: "Find every place that rounds a coupon", at: ago(25) },
  { id: "3", from: "scout", to: "lead", kind: "share", text: "Two places round: `total.ts` rounds every item, and the cart rounds the sum again.", at: ago(21), files: [{ id: "a", name: "rounding.md", detail: "2 KB" }, { id: "b", name: "src/cart/total.ts" }], facts: [{ label: "Searched", value: "184 files" }, { label: "Matches", value: "11, two of them round" }] },
  { id: "4", from: "lead", to: "coder", kind: "handoff", text: "Keep the exact amount per item and round once, on the sum. The findings are in rounding.md.", at: ago(20) },
  { id: "5", from: "coder", to: "all", kind: "share", text: "Done. 47 of 48 tests pass, the last one expects the old cent.", at: ago(9), files: [{ id: "c", name: "total.ts", detail: "+6 −9" }] },
  { id: "6", from: "tester", to: "scout", kind: "question", text: "Is 41.61 in the test on purpose?", at: ago(7) },
  { id: "7", from: "scout", to: "tester", kind: "reply", text: "No. The invoice says 41.60.", at: ago(6), replyTo: "6" },
  { id: "8", from: "lead", to: "you", kind: "question", text: "Eleven customers were charged a cent too much. Should they get it back?", at: ago(3), replyTo: "1" },
];
const more = ["The changelog has a line about it now.", "The cart suite is green, 48 of 48.", "I'm looking for other prices that round twice. Shipping doesn't, tax doesn't, and gift cards only round when they are paid out."];

/** Agents that keep talking: scroll up, and nothing moves */
function useChat(still?: boolean) {
  const [all, setAll] = useState(messages);
  useEffect(() => {
    if (still) return;
    let n = 0;
    const id = setInterval(() => {
      const i = Math.floor(n / 40);
      if (i >= more.length) return clearInterval(id);
      const part = Math.min(1, (n % 40) / 20);
      const m: StreamMessage = { id: `n${i}`, from: ["writer", "tester", "scout"][i], to: "lead", kind: "share", text: more[i].slice(0, Math.floor(more[i].length * part)), at: NOW, writing: part < 1 };
      setAll((old) => [...old.filter((x) => x.id !== m.id), m]);
      n++;
    }, 120);
    return () => clearInterval(id);
  }, [still]);
  const send = (r: StreamReply) => wait(300).then(() => setAll((old) => [...old, { id: `y${old.length}`, from: "you", to: r.to[0], kind: r.replyTo ? "reply" : "ask", text: r.text, at: NOW, replyTo: r.replyTo }]));
  return { all, send };
}
const long = "The export stops at row 5,000 because the reader asks for one page of results and never for the next. ".repeat(9);
const many: StreamMessage[] = Array.from({ length: 400 }, (_, i) => ({ id: `m${i}`, from: agents[(i % 4) + 1].id, to: agents[0].id, kind: "share", text: `Checked order ${2041 + i}.`, at: ago(420 - i) }));

export default function Demo({ still }: { still?: boolean }) {
  const { all, send } = useChat(still);
  const [opened, setOpened] = useState("");
  return (
    <Stack width={600} gap={28}>
      <div style={{ "--stream-height": "600px" } as object}>
        <CollaborationStream agents={agents} messages={all} now={NOW} onSend={send} onOpenFile={(f) => setOpened(f.name)} />
        {opened && <Label>Opened {opened}</Label>}
      </div>
      <div><Label>One agent stays, the others fade. A message is picked</Label><CollaborationStream agents={agents} messages={messages.slice(1, 6)} now={NOW} defaultAgent="scout" defaultSelected="3" /></div>
      <div><Label>Very long, still being written, and nobody to answer</Label><CollaborationStream agents={[{ id: "reader", name: "Quarterly export and reconciliation reader for all regions" }, agents[0]]} messages={[{ id: "l", from: "reader", to: "lead", kind: "reply", text: long, at: ago(2) }, { id: "w", from: "lead", to: "reader", kind: "ask", text: "", at: NOW, writing: true }]} now={NOW} /></div>
      <div style={{ "--stream-height": "180px" } as object}><Label>Hundreds of messages</Label><CollaborationStream agents={agents} messages={many} now={NOW} limit={30} /></div>
      <div style={{ "--stream-height": "190px" } as object}><Label>Loading, and nothing yet</Label><Stack gap={12}><CollaborationStream agents={agents} messages={[]} loading /><CollaborationStream agents={[]} messages={[]} onSend={() => {}} /></Stack></div>
    </Stack>
  );
}
