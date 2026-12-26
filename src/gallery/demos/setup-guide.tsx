import { useState } from "react";
import { SetupGuide, type SetupGroup, type SetupStep } from "@/components/ui/setup-guide";
import { Label, Stack } from "../kit";

const start: SetupGroup[] = [
  {
    id: "connect", title: "Connect your shop", steps: [
      { id: "shop", title: "Connect the shop", text: "Agents read orders from it. They can't change any.", action: "Connect", done: true },
      { id: "repo", title: "Give access to the code", text: "Only to the repositories you pick. Agents open pull requests, they never merge.", action: "Choose repositories" },
      { id: "chat", title: "Bring agents into your team chat", text: "They answer where you already talk.", action: "Add to chat" },
    ],
  },
  {
    id: "rules", title: "Decide what agents may do", steps: [
      { id: "refunds", title: "Set the limit for refunds", text: "Above it, an agent asks first.", action: "Set a limit", required: true },
      { id: "team", title: "Tell your team about it", text: "Nobody likes to find out from a bot.", manual: true },
    ],
  },
  { id: "first", title: "Try it", steps: [{ id: "run", title: "Give an agent its first task", text: "Something small, like finding out why a total is off by a cent.", action: "Write a task" }] },
];
const change = (groups: SetupGroup[], id: string, next: Partial<SetupStep>) => groups.map((g) => ({ ...g, steps: g.steps.map((s) => (s.id === id ? { ...s, ...next } : s)) }));
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Plays the server: a step is done a moment after its button was pressed */
function Live({ from, away }: { from: SetupGroup[]; away?: boolean }) {
  const [groups, setGroups] = useState(from);
  return (
    <SetupGuide
      groups={groups} defaultAway={away} doneText="Your agents can start on the first orders."
      onStart={async (s) => { await wait(700); setGroups((g) => change(g, s.id, { done: true })); }} onSkip={(s, skipped) => setGroups((g) => change(g, s.id, { skipped }))} onTick={(s, done) => setGroups((g) => change(g, s.id, { done }))}
    />
  );
}
const allBut = (last: string) => start.map((g) => ({ ...g, steps: g.steps.map((s) => (s.id === last ? s : { ...s, [s.id === "chat" ? "skipped" : "done"]: true })) }));

export default function Demo() {
  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 320px), 1fr))", gap: "28px 32px", width: 760, maxWidth: "100%", alignItems: "start" }}>
      <Live from={start} />
      <Stack gap={8}><Label>One left, one skipped</Label><Live from={allBut("run")} /></Stack>
      <Stack gap={8}><Label>Everything done, once</Label><SetupGuide groups={allBut("")} doneText="Your agents can start on the first orders." /></Stack>
      <Stack gap={8}>
        <Label>One group, long titles, and skipping fails</Label>
        <SetupGuide groups={[{ id: "one", title: "Einrichtung", steps: [{ id: "a", title: "Umsatzsteuer-Identifikationsnummer für die Rechnungsstellung hinterlegen und bestätigen lassen", text: "Steht auf dem Bescheid vom Finanzamt.", action: "Hinterlegen" }, { id: "b", title: "Rundungsregeln für Gutscheine und Rabattaktionen gemeinsam mit der Buchhaltung festlegen" }] }]} onStart={() => {}} onSkip={() => wait(400).then(() => Promise.reject(new Error("That wasn't saved. Check your connection and try again.")))} />
      </Stack>
      <Stack gap={8}><Label>Put away</Label><div><Live from={start} away /></div></Stack>
      <Stack gap={8}><Label>On its way</Label><SetupGuide groups={[]} loading /></Stack>
    </div>
  );
}
