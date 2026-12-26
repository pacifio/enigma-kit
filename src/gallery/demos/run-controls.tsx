import { useEffect, useState } from "react";
import { RunControls, type RunControlsStatus } from "@/components/ui/run-controls";
import { Label, Stack } from "../kit";

const agent = { id: "coder", name: "Coder", color: "var(--ds-agent-4)" };
const prompt = "Customers with a coupon pay a cent too much. Find out why and fix it.";
const answer = `The extra cent comes from **rounding twice**: \`total.ts\` rounds the coupon on every item, and the cart rounds the sum again.

I will keep the exact amount per item and round once, on the sum. The receipts use the same helper, so I am checking them as well.

- \`total.ts\` now rounds the sum only
- The test for three items expects 41.60 again
- Receipts stay as they are`;
let ids = 0;

/** A run that can be stopped, steered and lined up, without a server */
function useFakeRun(play: boolean) {
  const [status, setStatus] = useState<RunControlsStatus>("running");
  const [asked, setAsked] = useState(prompt);
  const [text, setText] = useState(play ? "" : answer.slice(0, 210));
  const [steers, setSteers] = useState(play ? [] : [{ at: 192, text: "Leave the receipts alone" }]);
  const [queue, setQueue] = useState([{ id: "a", text: "Add a test with two coupons" }, { id: "b", text: "Draft a note for the eleven customers who wrote to us about it" }]);
  useEffect(() => {
    if (!play || status !== "running") return;
    const t = setInterval(() => setText((s) => answer.slice(0, s.length + 2 + Math.floor(Math.random() * 14))), 130);
    return () => clearInterval(t);
  }, [play, status]);
  const start = (next: string) => (setAsked(next), setText(""), setSteers([]), setStatus("running"));
  useEffect(() => {
    if (status !== "running" || text.length < answer.length) return;
    setStatus("done");
  }, [text, status]);
  useEffect(() => {
    if (status !== "done" || !queue.length) return;
    const t = setTimeout(() => (start(queue[0].text), setQueue((q) => q.slice(1))), 2500);
    return () => clearTimeout(t);
  }, [status, queue]);
  return {
    status, prompt: asked, answer: text, steers, queue,
    onSend: start,
    onSteer: (note: string) => setSteers((s) => [...s, { at: text.length, text: note }]),
    onQueue: (next: string) => setQueue((q) => [...q, { id: `q${ids++}`, text: next }]),
    onQueueEdit: (id: string, next: string) => setQueue((q) => q.map((m) => (m.id === id ? { ...m, text: next } : m))),
    onUnqueue: (id: string) => setQueue((q) => q.filter((m) => m.id !== id)),
    onStop: () => setStatus("stopped"),
    onResume: () => setStatus("running"),
    onRetry: () => start(asked),
    onDismiss: () => start(asked),
  };
}

const nothing = () => {};
export default function Demo({ still }: { still?: boolean }) {
  const run = useFakeRun(!still);
  const over = { agent, prompt, onSend: nothing, onRetry: nothing, onResume: nothing, onDismiss: nothing };
  return (
    <Stack width={580} gap={24}>
      <RunControls agent={agent} {...run} took={14_000} context={0.42} defaultDraft={still ? "Use the shared round helper" : ""} />
      <div><Label>Stopped, with full access</Label><RunControls {...over} status="stopped" answer={answer.slice(0, 176)} defaultPermission="full" context={0.86} /></div>
      <div><Label>Failed</Label><RunControls {...over} status="failed" answer={answer.slice(0, 176)} error="The connection dropped. Everything so far is kept." queue={[{ id: "x", text: "Add a test with two coupons" }]} onUnqueue={nothing} onQueueEdit={nothing} defaultDraft="Try the smaller model" /></div>
      <div><Label>Done, chat only</Label><RunControls {...over} status="done" answer="Round once, on the sum. Every item keeps its exact amount until then." took={9_000} defaultMode="chat" /></div>
      <div><Label>Nothing asked yet</Label><RunControls agent={agent} onSend={nothing} /></div>
    </Stack>
  );
}
