import { useState } from "react";
import { MemoryPanel, type Memory } from "@/components/ui/memory-panel";
import { Label, Stack } from "../kit";

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const start = Date.now();
const DAY = 86_400_000;
const memories: Memory[] = [
  { id: "ts", text: "Prefers TypeScript examples over plain JavaScript", category: "Preferences", source: "Chat about the cart", at: start - 12 * DAY },
  { id: "short", text: "Wants short answers first and the reasons after, and no tables unless there are more than three things to compare", category: "Preferences", source: "Chat about release notes", at: start - 3 * DAY },
  { id: "tabs", text: "Uses tabs, not spaces", category: "Preferences", source: "You wrote it", at: start - 80 * DAY, paused: true },
  { id: "role", text: "Leads the checkout team", category: "Work", source: "Chat about the cart", at: start - 40 * DAY },
  { id: "time", text: "Is away on Fridays", category: "Work", source: "Calendar", at: start - 6 * DAY },
  { id: "launch", text: "Version 2.4 has to be out before the end of the month", category: "Projects", source: "Chat about release notes", at: start - 2 * 3_600_000 },
];

export default function Demo({ still }: { still?: boolean }) {
  const [list, setList] = useState(memories);
  const change = (id: string, to: Partial<Memory>) => setList((l) => l.map((m) => (m.id === id ? { ...m, ...to } : m)));
  const now = still ? start : undefined;
  return (
    <Stack width={440} gap={12}>
      <MemoryPanel
        memories={list} now={now} onEdit={async (m, text) => { await wait(500); change(m.id, { text }); }} onPause={(m, paused) => change(m.id, { paused })}
        onForget={async (m) => { await wait(300); if (m.id === "launch") throw new Error("A plan still uses it. Close the plan first."); setList((l) => l.filter((x) => x.id !== m.id)); }}
      />
      <Label>Off, with one entry open and one just forgotten</Label>
      <Touched><MemoryPanel memories={memories.slice(1, 5)} now={now} defaultEnabled={false} undoFor={60_000} onEdit={() => {}} onPause={() => {}} onForget={() => {}} /></Touched>
      <Label>Loading</Label>
      <MemoryPanel memories={[]} loading />
      <Label>Nothing yet</Label>
      <MemoryPanel memories={[]} />
    </Stack>
  );
}

/** Forgets the third entry and opens the first, as clicks do */
function Touched({ children }: { children: React.ReactNode }) {
  const press = (el: HTMLElement | null) => {
    if (!el || el.dataset.pressed) return;
    el.dataset.pressed = "true";
    const row = (i: number) => el.querySelectorAll<HTMLElement>("[data-memory]")[i];
    row(2).click();
    setTimeout(() => {
      [...el.querySelectorAll<HTMLElement>("button")].find((b) => b.textContent === "Forget")?.click();
      setTimeout(() => { row(0).click(); (document.activeElement as HTMLElement | null)?.blur(); });
    });
  };
  return <div ref={press}>{children}</div>;
}
