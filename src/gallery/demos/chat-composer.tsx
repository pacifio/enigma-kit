import { useEffect, useState } from "react";
import { Globe02Icon, HelpCircleIcon, PencilEdit02Icon, ShieldUserIcon, FlashIcon, CodeIcon } from "@hugeicons/core-free-icons";
import { ChatComposer, type ChatComposerProps, type ComposerAttachment } from "@/components/ui/chat-composer";
import { AgentMark } from "@/kernel";
import { Label, Stack } from "../kit";

const modes = [
  { id: "ask", label: "Ask first", description: "Every change waits for your OK", icon: ShieldUserIcon },
  { id: "edit", label: "Edit files", description: "Asks before it runs commands", icon: PencilEdit02Icon },
  { id: "auto", label: "On its own", description: "Asks only when it is stuck", icon: FlashIcon },
];
const model = {
  models: [
    { id: "large", name: "Large", description: "Hard, long questions", speed: 2, quality: 5, cost: 5, thinking: true },
    { id: "medium", name: "Medium", description: "Everyday work", speed: 4, quality: 4, cost: 3, thinking: true },
    { id: "small", name: "Small", description: "Quick and light", speed: 5, quality: 2, cost: 1 },
  ],
  defaultValue: "medium",
};
const references: ChatComposerProps["references"] = [
  { id: "a1", label: "Scout", hint: "Finds and compares", icon: <AgentMark id="scout" size={16} /> },
  { id: "a2", label: "Ledger", hint: "Reads invoices", icon: <AgentMark id="ledger" size={16} /> },
  { id: "a3", label: "Bridge", hint: "Talks to the shop", icon: <AgentMark id="bridge" size={16} /> },
  { id: "c1", trigger: "/", label: "summarize", hint: "The conversation so far" },
  { id: "c2", trigger: "/", label: "compare", hint: "Two files or two weeks" },
];
const tinyPicture = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="40" height="40"><rect width="40" height="40" fill="tan"/><path d="M0 40 14 18l10 13 6-7 10 16z" fill="sienna"/></svg>')}`;
const KEY = "demo-chat-composer";

/** Drafts in the tab's storage, uploads that take a moment, and every third message fails */
function Live() {
  const [draft, setDraft] = useState(() => (typeof window === "undefined" ? "" : sessionStorage.getItem(KEY) ?? ""));
  const [files, setFiles] = useState<ComposerAttachment[]>([]);
  const [web, setWeb] = useState(true);
  const [code, setCode] = useState(false);
  const [running, setRunning] = useState(false);
  const [sent, setSent] = useState(0);
  useEffect(() => sessionStorage.setItem(KEY, draft), [draft]);
  useEffect(() => {
    if (!running) return;
    const t = setTimeout(() => setRunning(false), 4000);
    return () => clearTimeout(t);
  }, [running]);
  return (
    <ChatComposer
      value={draft} onChange={setDraft} attachments={files} onAttachmentsChange={setFiles} modes={modes} model={model} references={references} running={running} onStop={() => setRunning(false)}
      placeholder="Ask, or point at something with @ or /"
      tools={[
        { id: "web", label: "Search the web", icon: Globe02Icon, on: web, onSelect: () => setWeb(!web) },
        { id: "code", label: "Run code", icon: CodeIcon, on: code, onSelect: () => setCode(!code) },
        { id: "help", label: "What it can do", icon: HelpCircleIcon, onSelect: () => setDraft("What can you do?") },
      ]}
      onAttach={(added) => {
        const next = added.map((f): ComposerAttachment => ({ id: crypto.randomUUID(), name: f.name, preview: f.type.startsWith("image/") ? URL.createObjectURL(f) : undefined, status: "uploading" }));
        setFiles((x) => [...x, ...next]);
        setTimeout(() => setFiles((x) => x.map((a) => (next.some((n) => n.id === a.id) ? { ...a, status: "ready" } : a))), 1200);
      }}
      onSend={async () => {
        await new Promise((ok) => setTimeout(ok, 700));
        setSent(sent + 1);
        if (sent % 3 === 2) throw new Error("Not sent, the connection dropped. Your message is still here.");
        setRunning(true);
      }}
    />
  );
}

const long = `Compare the invoices from March with the ones from April and tell me where the amounts differ.

Please check these three first:
1. Harbor Print, both invoices
2. The hosting bill, because it went up twice
3. Anything over $1,000 that nobody approved

Write it as a table, newest first, with a link to each invoice. If two rows look like the same payment, keep both and mark them.
Leave out everything that was refunded, unless the refund came more than 30 days later.
At the end, add one sentence on what I should look at tomorrow.`;

export default function Demo() {
  const [files, setFiles] = useState<ComposerAttachment[]>([
    { id: "1", name: "shelf.jpg", detail: "1.2 MB", preview: tinyPicture },
    { id: "2", name: "Revenue", detail: "Mar 3 to 9" },
    { id: "3", name: "invoices-2026-03-harbor-print-signed-copy.pdf", status: "uploading" },
    { id: "4", name: "contract.docx", status: "failed" },
  ]);
  const [text, setText] = useState("Is the total on the shelf the same as in the contract?");
  return (
    <Stack gap={24} style={{ width: 560, maxWidth: "100%" }}>
      <Stack gap={6}><Label>Empty</Label><Live /></Stack>
      <Stack gap={6}>
        <Label>Attachments on their way</Label>
        <ChatComposer value={text} onChange={setText} attachments={files} onAttachmentsChange={setFiles} onAttach={() => {}} onRetry={(id) => setFiles(files.map((f) => (f.id === id ? { ...f, status: "uploading" } : f)))} modes={modes} defaultMode="edit" model={model} onSend={() => {}} />
      </Stack>
      <Stack gap={6}><Label>Long, while the agent answers</Label><ChatComposer defaultValue={long} running onStop={() => {}} onAttach={() => {}} modes={modes} defaultMode="auto" model={model} onSend={() => {}} /></Stack>
      <Stack gap={6}><Label>Not sent</Label><ChatComposer defaultValue="Refund the second payment, please." error="Not sent, you're offline. Your message is still here." onAttach={() => {}} onSend={() => {}} /></Stack>
      <Stack gap={6}><Label>Not available</Label><ChatComposer disabled placeholder="This conversation is archived" onSend={() => {}} /></Stack>
    </Stack>
  );
}
