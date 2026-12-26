import { useState } from "react";
import { CommentsPanel, type CommentCommand, type CommentPerson, type PanelComment } from "@/components/ui/comments-panel";
import { Label, Stack } from "../kit";

const now = Date.UTC(2026, 2, 12, 14, 30);
const min = 60_000;
const people: CommentPerson[] = [
  { id: "mara", name: "Mara Lind", hint: "Support" },
  { id: "you", name: "Jonas Reuter", hint: "Product" },
  { id: "atlas", name: "Atlas", hint: "Checks payments", agent: true, color: "var(--ds-agent-1)" },
];
const commands: CommentCommand[] = [{ id: "edit", hint: "Changes the text" }, { id: "check", hint: "Runs the tests" }];
const first: PanelComment[] = [
  { id: "1", by: "mara", at: now - 190 * min, text: "The first sentence sounds like an excuse. Can we start with what the customers get back?" },
  { id: "2", by: "atlas", at: now - 150 * min, text: "The amount differs between the note and the order: 41.61 was charged, 41.60 was due. @Mara Lind, which one should it say?" },
  { id: "3", by: "you", at: now - 48 * min, text: "/edit Start with the refund, then say why it happened", run: { status: "done", text: "Changed two sentences" } },
  { id: "4", by: "mara", at: now - 30 * min, text: "Please leave out the voucher.", resolved: true, resolvedBy: "Jonas Reuter" },
  { id: "5", by: "mara", at: now - 12 * min, text: "/edit Replace “rounding issue” with words a customer would use" },
  { id: "6", by: "you", at: now - 3 * min, text: "/check The sum on the receipt", run: { status: "failed", text: "The test shop didn't answer" } },
];
const long = "Ich habe die Gutscheine noch einmal nachgerechnet. ".repeat(12).trim();
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

function Live() {
  const [comments, setComments] = useState(first);
  const set = (id: string, change: Partial<PanelComment>) => setComments((all) => all.map((c) => (c.id === id ? { ...c, ...change } : c)));
  return (
    <CommentsPanel
      comments={comments} people={people} commands={commands} now={now} onResolve={(c, resolved) => set(c.id, { resolved, resolvedBy: "Jonas Reuter" })}
      onRun={async (c, command) => { await wait(1100); set(c.id, { run: undefined }); return command === "edit" ? "Changed one sentence" : "All 12 tests passed"; }}
      onAdd={async (text) => { await wait(200); setComments((all) => [...all, { id: `n${all.length}`, by: "you", at: now, text }]); }}
    />
  );
}

export default function Demo() {
  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 340px), 1fr))", gap: "28px 32px", width: 800, maxWidth: "100%", alignItems: "start" }}>
      <Live />
      <Stack gap={28}>
        <Stack gap={8}><Label>Resolved ones are kept</Label><CommentsPanel comments={first} people={people} commands={commands} now={now} defaultFilter="resolved" onResolve={() => {}} /></Stack>
        <Stack gap={8}><Label>One, very long, and resolving fails</Label><CommentsPanel comments={[{ id: "1", by: "mara", at: now - 400 * min, text: long }]} people={people} now={now} onResolve={() => wait(400).then(() => Promise.reject(new Error("You're offline. It is still open.")))} /></Stack>
        <Stack gap={8}><Label>None yet</Label><CommentsPanel comments={[]} people={people} commands={commands} onRun={() => {}} onAdd={() => {}} /></Stack>
      </Stack>
      <Stack gap={8}><Label>On its way</Label><CommentsPanel comments={[]} people={[]} loading /></Stack>
      <Stack gap={8}><Label>They couldn't be loaded</Label><CommentsPanel comments={[]} people={[]} error="The comments didn't load. None is lost." onRetry={() => {}} /></Stack>
    </div>
  );
}
