import { useState } from "react";
import { HugeiconsIcon } from "@hugeicons/react";
import { DashboardSquare01Icon, GitMergeIcon, Mail01Icon, MessageAdd01Icon, Moon02Icon, PauseIcon, RepeatIcon, UserAdd01Icon } from "@hugeicons/core-free-icons";
import { AgentMark } from "@/kernel";
import { Button } from "@/components/ui/button-clean";
import { CommandMenu, type Command } from "@/components/ui/command-menu";
import { Kbd } from "@/components/ui/kbd-clean";
import { agents } from "../sample-run";
import { Label, Stack, Text } from "../kit";

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const NOW = Date.UTC(2026, 11, 14, 9);
const HOUR = 3_600_000;
const icon = (i: typeof Mail01Icon) => <HugeiconsIcon icon={i} size={16} strokeWidth={1.8} />;
const mark = (a: (typeof agents)[number]) => <AgentMark id={a.id} color={a.color} />;

const commands: Command[] = [
  { id: "merge", label: "Merge #482 into main", hint: "48 of 48 tests pass", icon: icon(GitMergeIcon), group: "This run" },
  { id: "pause", label: "Pause the run", icon: icon(PauseIcon), group: "This run", keys: ["mod", "."] },
  { id: "again", label: "Run the tests again", icon: icon(RepeatIcon), group: "This run" },
  { id: "handoff", label: "Hand this run to…", icon: icon(UserAdd01Icon), group: "This run", keywords: "assign transfer", page: { placeholder: "Which agent?", commands: async () => { await wait(700); return agents.map((a) => ({ id: a.id, label: a.name, hint: a.role, icon: mark(a) })); } } },
  { id: "new", label: "New task", icon: icon(MessageAdd01Icon), group: "Create", keys: ["mod", "J"] },
  { id: "mail", label: "Email the release note", hint: "3,812 people", icon: icon(Mail01Icon), group: "Create" },
  { id: "runs", label: "Go to runs", icon: icon(DashboardSquare01Icon), group: "Go to" },
  { id: "theme", label: "Switch to dark", icon: icon(Moon02Icon), group: "Go to", keywords: "theme night light" },
];
const usage = { runs: { count: 24, last: NOW - 2 * HOUR }, again: { count: 9, last: NOW - 20 * HOUR }, pause: { count: 30, last: NOW - 70 * 24 * HOUR } };
const many: Command[] = Array.from({ length: 1000 }, (_, i) => ({ id: `r${i}`, label: i === 1 ? "Rechtsschutzversicherungsgesellschaften und Datenschutzbeauftragte über die neue Aufbewahrungsfrist benachrichtigen" : `Open run ${1000 - i}`, hint: i === 1 ? "Records agent" : undefined, group: "Runs" }));
const everything = [...commands, ...many];

async function findFiles(query: string): Promise<Command[]> {
  await wait(600);
  return ["src/cart/total.ts", "src/cart/cart.test.ts", "src/checkout/merge-coupons.ts"].filter((f) => f.includes(query.toLowerCase())).map((f) => ({ id: f, label: f, hint: "File" }));
}

export default function Demo() {
  const [last, setLast] = useState("");
  const onRun = async (c: Command, path: Command[]) => {
    if (c.id === "mail") {
      await wait(900);
      throw new Error("The mail service didn't answer. Nobody got the email.");
    }
    setLast([...path, c].map((x) => x.label).join(" › "));
  };
  const shared = { commands, usage, now: NOW, onRun, onSearch: findFiles, onAsk: (text: string) => setLast(`Asked: ${text}`) };
  const [open, setOpen] = useState(false);
  return (
    <Stack width={560} gap={24}>
      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 12 }}>
        <Button variant="secondary" onClick={() => setOpen(true)}>Search or run <Kbd keys={["mod", "K"]} /></Button>
        <Text muted>{last || "Runs nothing for real"}</Text>
        <CommandMenu {...shared} commands={everything} open={open} onOpenChange={setOpen} />
      </div>
      <Stack gap={6}>
        <Label>On a start screen, the usual ones on top</Label>
        <CommandMenu {...shared} inline hotkey={null} />
      </Stack>
      <Stack gap={6}>
        <Label>Loading, and nothing yet</Label>
        <CommandMenu commands={[]} loading inline hotkey={null} />
        <CommandMenu commands={[]} inline hotkey={null} />
      </Stack>
      <Stack gap={6}>
        <Label>A thousand</Label>
        <CommandMenu commands={many} onRun={onRun} inline hotkey={null} placeholder="Find a run…" />
      </Stack>
    </Stack>
  );
}
