import { useEffect, useState } from "react";
import { BubbleChatIcon, Calendar03Icon, CodeIcon, File01Icon, Mail01Icon, Note01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { MemoryGraph, type GraphMemory, type GraphTool } from "@/components/ui/memory-graph";
import { Label, Stack } from "../kit";

const NOW = 1_760_000_000_000;
const days = (d: number) => NOW - d * 86_400_000;
const icon = (i: typeof File01Icon) => <HugeiconsIcon icon={i} size={16} strokeWidth={1.8} />;

const AGENT = { id: "assistant", name: "Assistant", role: "Helps the design team" };
const MEMORIES: GraphMemory[] = [
  { id: "short", text: "Prefers short answers", source: "You asked for it twice", icon: icon(BubbleChatIcon), tag: "Preference", learnedAt: days(40), used: 118 },
  { id: "dec11", text: "Redesign ships Dec 11", source: "standup-nov-14.md", href: "#standup", icon: icon(Note01Icon), via: "notes", tag: "Date", replaces: "dec4", learnedAt: days(1), used: 3 },
  { id: "dec4", text: "Redesign ships Dec 4", source: "kickoff.md", href: "#kickoff", icon: icon(Note01Icon), via: "notes", tag: "Date", learnedAt: days(33), used: 21 },
  { id: "budget", text: "Design budget is €48,000", source: "budget-q4.xlsx", href: "#budget", icon: icon(File01Icon), via: "files", tag: "Fact", learnedAt: days(12), used: 6 },
  { id: "review", text: "Reviews happen on Thursdays", source: "Team calendar", icon: icon(Calendar03Icon), via: "calendar", tag: "Habit", learnedAt: days(20), used: 9, off: true },
];
const TOOLS: GraphTool[] = [
  { id: "notes", name: "Notes", icon: icon(Note01Icon), access: "Reads", scope: "Design wiki", note: "Read the standup", usedAt: NOW - 40 * 60_000, calls: 212 },
  { id: "files", name: "Files", icon: icon(File01Icon), access: "Reads", scope: "Shared folder", note: "Opened the budget", usedAt: days(2), calls: 64 },
  { id: "calendar", name: "Calendar", icon: icon(Calendar03Icon), access: "Reads and writes", scope: "Team calendar", note: "Moved the review", usedAt: days(1), calls: 31 },
  { id: "code", name: "Code", icon: icon(CodeIcon), access: "Reads", scope: "shop/web", calls: 0 },
  { id: "mail", name: "Mail", icon: icon(Mail01Icon), access: "Sends", scope: "Your name", off: true },
];
const NEW: GraphMemory = { id: "fonts", text: "Headlines are set in 20px", source: "tokens.json", icon: icon(CodeIcon), via: "code", tag: "Fact", learnedAt: NOW, used: 0 };
const MANY = Array.from({ length: 19 }, (_, i): GraphMemory => ({ id: `m${i}`, text: ["Closes the books on the 3rd", "Rechnungen gehen immer an die Zentrale in Frankfurt am Main", "Wants tables, not lists", "Signs off with a first name"][i % 4], source: i === 2 ? undefined : i % 4 === 1 ? "Buchhaltungsrichtlinie-2026-endgültig-v3.pdf" : "An earlier chat", learnedAt: days(i + 2), used: i * 3 }));
const LOTS = Array.from({ length: 11 }, (_, i): GraphTool => ({ id: `t${i}`, name: i === 1 ? "Kundenstammdatenverwaltung" : `Region ${i + 1}`, access: "Reads", scope: "Price lists", calls: i }));
const wait = () => new Promise((done) => setTimeout(done, 600));

export default function Demo({ still }: { still?: boolean }) {
  return (
    <Stack gap={40} width={760}>
      <Live still={still} />
      <Stack gap={8}><Label>Too many on both sides, one without a source. Switching fails</Label><MemoryGraph now={NOW} agent={{ id: "office", name: "Office", role: "Answers questions about prices" }} memories={MANY} tools={LOTS} using={["m9", "t8"]} onToggle={() => Promise.reject(new Error("Only an admin can change what it uses."))} onForget={wait} /></Stack>
      <Stack gap={8}><Label>One memory, no tools</Label><MemoryGraph now={NOW} agent={AGENT} memories={MEMORIES.slice(0, 1)} tools={[]} /></Stack>
      <Stack gap={8}><Label>Loading</Label><MemoryGraph agent={AGENT} memories={[]} tools={[]} loading /></Stack>
      <Stack gap={8}><Label>Empty</Label><MemoryGraph agent={AGENT} memories={[]} tools={[]} /></Stack>
    </Stack>
  );
}

const TURNS = [["notes"], ["dec11", "short"], [], ["code"], ["code"], []];
function Live({ still }: { still?: boolean }) {
  const [memories, setMemories] = useState(MEMORIES);
  const [tools, setTools] = useState(TOOLS);
  const [turn, setTurn] = useState(0);
  useEffect(() => {
    if (still) return;
    const id = setInterval(() => setTurn((t) => t + 1), 2_600);
    return () => clearInterval(id);
  }, [still]);
  useEffect(() => {
    if (turn % TURNS.length === 4) setMemories((all) => (all.some((m) => m.id === NEW.id) ? all : [...all, NEW]));
  }, [turn]);
  const toggle = async (kind: "memory" | "tool", id: string, on: boolean) => {
    await wait();
    const flip = <T extends { id: string }>(list: T[]) => list.map((x) => (x.id === id ? { ...x, off: !on } : x));
    if (kind === "memory") setMemories(flip);
    else setTools(flip);
  };
  return <MemoryGraph now={NOW} agent={{ ...AGENT, status: "running" }} memories={memories} tools={tools} using={TURNS[turn % TURNS.length]} onToggle={toggle} onForget={async (id) => { await wait(); setMemories((all) => all.filter((m) => m.id !== id)); }} />;
}
