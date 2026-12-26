import { useEffect, useMemo, useRef, useState } from "react";
import { WritingAssistant, type AssistantMessage, type Dictation } from "@/components/ui/writing-assistant";
import { Label, Stack } from "../kit";

const quill = { id: "quill", name: "Quill", color: "var(--ds-agent-3)" };
const suggestions = ["Make it shorter", "Write a release note", "Reply to the customer"];
const reply = `Here is a shorter one:

You paid **a cent too much** because a coupon was rounded twice. That is fixed, and the cent is on its way back to your card.

It takes about five days. There is nothing you need to do.`;

const spoken = ["Tell the customer that", "the cent is on its way back,", "and keep it to two sentences."];
/** Plays a take, so the microphone can be tried without one. Real apps leave `dictation` out */
const played: Dictation = {
  start(on) {
    const words = spoken.flatMap((s) => s.split(" ").map((_, i, all) => ({ text: all.slice(0, i + 1).join(" "), final: i === all.length - 1 })));
    let at = 0;
    const id = setInterval(() => {
      const w = words[at++];
      if (!w) return (clearInterval(id), on.end());
      on.words(w.text, w.final);
    }, 240);
    return () => (clearInterval(id), on.end());
  },
};
/** Stays in the middle of a sentence, for the picture. Development mode starts it twice, and it says its words once */
function midSentence(): Dictation {
  let said = false;
  return { start: (on) => {
    if (!said) on.words("Tell the customer that", true);
    said = true;
    on.words("the cent is on its", false);
    return () => on.end();
  } };
}

/** Answers everything with the same draft, a few letters at a time */
function Live() {
  const [messages, setMessages] = useState<AssistantMessage[]>([]);
  const streaming = messages.some((m) => m.status === "streaming");
  useEffect(() => {
    if (!streaming) return;
    const id = setInterval(() => setMessages((all) => all.map((m) => {
      if (m.status !== "streaming") return m;
      const text = reply.slice(0, m.text.length + 4 + Math.floor(Math.random() * 20));
      return { ...m, text, status: text.length < reply.length ? "streaming" : "done" };
    })), 110);
    return () => clearInterval(id);
  }, [streaming]);
  const set = (id: string, change: Partial<AssistantMessage>) => setMessages((all) => all.map((m) => (m.id === id ? { ...m, ...change } : m)));
  return (
    <WritingAssistant
      agent={quill} hint="Drafts, changes and shorter versions" suggestions={suggestions} messages={messages} dictation={played} onNew={() => setMessages([])} onInsert={() => {}}
      onSend={async (text) => {
        await new Promise((ok) => setTimeout(ok, 300));
        setMessages((all) => [...all, { id: `p${all.length}`, from: "person", text }, { id: `a${all.length}`, from: "assistant", text: "", status: "streaming" }]);
      }}
      onStop={() => setMessages((all) => all.map((m) => (m.status === "streaming" ? { ...m, status: "stopped" } : m)))} onContinue={(id) => set(id, { status: "streaming" })} onRetry={(id) => set(id, { status: "streaming" })}
    />
  );
}

/** Opened with the microphone on */
function Listening() {
  const box = useRef<HTMLDivElement>(null);
  const source = useMemo(midSentence, []);
  useEffect(() => box.current?.querySelector<HTMLButtonElement>('button[aria-label="Dictate"]')?.click(), []);
  return <div ref={box}><WritingAssistant agent={quill} hint="Drafts, changes and shorter versions" suggestions={suggestions} dictation={source} onSend={() => {}} /></div>;
}

const ask: AssistantMessage = { id: "1", from: "person", text: "Shorten the note to the customers, and drop the part about the voucher." };
const base = { agent: quill, dictation: played, onSend: () => {}, onNew: () => {} };

export default function Demo() {
  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 340px), 1fr))", gap: "44px 40px", width: 760, maxWidth: "100%", alignItems: "start" }}>
      <Live />
      <Stack gap={8}><Label>Dictating: gray is a guess, black is certain</Label><Listening /></Stack>
      <Stack gap={8}><Label>Done</Label><WritingAssistant {...base} messages={[ask, { id: "2", from: "assistant", text: reply }]} onInsert={() => {}} /></Stack>
      <Stack gap={8}><Label>It broke off</Label><WritingAssistant {...base} messages={[ask, { id: "2", from: "assistant", text: reply.slice(0, 96), status: "failed", error: "The connection dropped. What was written stays." }]} onRetry={() => {}} /></Stack>
      <Stack gap={8}><Label>Without speech, and offline</Label><WritingAssistant {...base} dictation={null} suggestions={[...suggestions, "Schreibe eine freundliche Zusammenfassung der Rundungsfehler im Warenkorb für die Geschäftsführung"]} defaultDraft="Dear customers," error="You're offline. Your text is kept." /></Stack>
      <Stack gap={8}><Label>On its way</Label><WritingAssistant {...base} loading /></Stack>
    </div>
  );
}
