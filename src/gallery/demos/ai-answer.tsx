import { useEffect, useState } from "react";
import { AiAnswer, type AnswerSource } from "@/components/ui/ai-answer";
import type { ResponseStatus } from "@/components/ui/response-stream";
import { Label, Stack } from "../kit";

const sources: AnswerSource[] = [
  { name: "Repository", title: "src/cart/total.ts", href: "https://example.com/repo/total.ts", snippet: "The coupon is rounded once per item, then the cart rounds the sum a second time." },
  { name: "Test report", title: "cart.test.ts: coupon on three items expected 41.60, received 41.61", href: "https://example.com/tests/88", snippet: "47 passed, 1 failed. cart.test.ts:88 expected 41.60, received 41.61." },
  { name: "Handbook", title: "How we round money", href: "https://example.com/handbook/money", snippet: "Keep exact amounts until the end. Round once, on the number a customer sees." },
  { name: "Support", title: "Customers with a coupon pay a cent too much", href: "https://example.com/support/2041", snippet: "Eleven people wrote in since Monday. All of them used a coupon on more than one item." },
  { name: "Release notes", title: "Coupons now apply per item", href: "https://example.com/releases/41" },
];
const answer = `The extra cent comes from **rounding twice** [1]. \`total.ts\` rounds the coupon on every item, and the cart rounds the sum again. With three items that is enough to turn 41.60 into 41.61 [2].

- **Keep the exact amount** per item, as the handbook asks for [3]
- **Round once**, on the sum

It began when coupons moved from the cart to the single item [5], and eleven customers have noticed so far [4, 9].`;
const next = ["Which orders were charged a cent too much?", "Show me the change to total.ts", "How do we give the money back?"];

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
  const [asked, setAsked] = useState("");
  return (
    <Stack width={580} gap={32}>
      <div>
        <AiAnswer question="Why do customers with a coupon pay a cent too much?" sources={sources} text={text} status={status} followUps={next} onFollowUp={setAsked} onStop={() => setStatus("stopped")} onContinue={() => setStatus("streaming")} onRegenerate={restart} onFeedback={() => {}} />
        {asked && <Label>Asked: {asked}</Label>}
      </div>
      <div><Label>Before the first word</Label><AiAnswer sources={sources.slice(0, 2)} text="" status="streaming" onStop={() => {}} /></div>
      <div><Label>Stopped, one source without a link</Label><AiAnswer sources={[{ name: "Handbook", title: "How we round money", snippet: sources[2].snippet }]} text="Round **once, on the sum** [1]. Every item keeps its exact" status="stopped" onContinue={() => {}} /></div>
      <div><Label>Failed</Label><AiAnswer sources={sources.slice(0, 3)} text={answer.slice(0, 130)} status="failed" error="The connection dropped. Everything so far is kept." onRetry={() => {}} /></div>
      <div><Label>Nothing came back</Label><AiAnswer text="" status="done" onRegenerate={() => {}} /></div>
    </Stack>
  );
}
