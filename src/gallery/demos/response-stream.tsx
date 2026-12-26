import { useEffect, useState } from "react";
import { ResponseStream, type ResponseStatus } from "@/components/ui/response-stream";
import { Label, Stack } from "../kit";

const answer = `The cent comes from **rounding twice**: \`total.ts\` rounds the coupon per item, and the cart rounds the sum again [1].

1. Keep the exact amount per item
2. Round once, on the sum

\`\`\`ts
const total = round(sum(items.map((i) => i.price - i.coupon)));
\`\`\`

All 48 tests pass with this change. The one that failed before expected 41.60 and got 41.61.`;

/** Plays the answer the way a model sends it: in uneven bursts */
function useFakeModel(play: boolean) {
  const [text, setText] = useState(play ? "" : answer);
  const [status, setStatus] = useState<ResponseStatus>(play ? "streaming" : "done");
  useEffect(() => {
    if (status !== "streaming") return;
    const t = setInterval(() => setText((s) => answer.slice(0, s.length + 3 + Math.floor(Math.random() * 24))), 110);
    return () => clearInterval(t);
  }, [status]);
  useEffect(() => {
    if (status === "streaming" && text.length >= answer.length) setStatus("done");
  }, [text, status]);
  return { text, status, setStatus, restart: () => (setText(""), setStatus("streaming")) };
}

export default function Demo({ still }: { still?: boolean }) {
  const { text, status, setStatus, restart } = useFakeModel(!still);
  const scout = { id: "scout", name: "Scout", color: "var(--ds-agent-2)" };
  return (
    <Stack width={520} gap={28}>
      <ResponseStream agent={scout} text={text} status={status} onStop={() => setStatus("stopped")} onContinue={() => setStatus("streaming")} onRegenerate={restart} onFeedback={() => {}} tokens={412} took={8_400} />
      <div><Label>Stopped</Label><ResponseStream agent={scout} text={answer.slice(0, 96)} status="stopped" onContinue={() => {}} /></div>
      <div><Label>Failed</Label><ResponseStream agent={scout} text={answer.slice(0, 141)} status="failed" error="The connection dropped. Everything so far is kept." onRetry={() => {}} /></div>
    </Stack>
  );
}
