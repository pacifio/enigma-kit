import { useRef, useState } from "react";
import { CheckmarkCircle02Icon, Database01Icon, File01Icon, Globe02Icon, Mail01Icon, PlayListIcon, Settings01Icon, SourceCodeIcon } from "@hugeicons/core-free-icons";
import { AgentMark } from "@/kernel";
import { Switch } from "@/components/ui/switch-clean";
import { AgentOpsSidebar, type OpsAgent, type OpsHour } from "@/blocks/agent-ops-sidebar";
import { AppBox, Beside, glyph, One } from "./platform-sidebar";

const nothing = () => {};
const mail = { id: "mail", name: "Mail", icon: glyph(Mail01Icon) };
const web = { id: "web", name: "Web", icon: glyph(Globe02Icon) };
const orders = { id: "orders", name: "Orders", icon: glyph(Database01Icon) };
const code = { id: "code", name: "Code", icon: glyph(SourceCodeIcon) };
const files = { id: "files", name: "Files", icon: glyph(File01Icon) };
const agents: OpsAgent[] = [
  { id: "scout", name: "Scout", color: "var(--ds-agent-2)", on: true, status: "running", runsToday: 64, tools: [mail, orders] },
  { id: "ledger", name: "Ledger", color: "var(--ds-agent-3)", on: true, status: "waiting", runsToday: 12, tools: [orders, files, mail, web, code] },
  { id: "scribe", name: "Scribe", color: "var(--ds-agent-4)", on: true, runsToday: 31, tools: [web, files] },
  { id: "patch", name: "Patch", color: "var(--ds-agent-1)", on: false, runsToday: 5, tools: [code] },
];
const last = new Date(2026, 11, 26, 14).getTime();
const RUNS = [3, 2, 0, 1, 0, 2, 4, 9, 14, 18, 16, 12, 8, 15, 17, 11, 9, 7, 6, 4, 5, 9, 13, 6];
const FAILED: Record<number, number> = { 9: 4, 10: 7, 22: 1 };
const hours: OpsHour[] = RUNS.map((runs, i) => ({ at: last - (23 - i) * 3_600_000, runs, failed: FAILED[i] }));
const places = (open: number, agents = 8) => [
  { id: "agents", label: "Agents", icon: <AgentMark id="all" color="currentColor" />, count: agents },
  { id: "runs", label: "Runs", icon: glyph(PlayListIcon), live: 1 },
  { id: "approvals", label: "Approvals", icon: glyph(CheckmarkCircle02Icon), count: open, counts: "waiting", tone: "needs" as const },
  { id: "settings", label: "Settings", icon: glyph(Settings01Icon) },
];
const base = { workspace: { name: "Nordwind", detail: "8 agents" }, places: places(2), hours, user: { name: "Mara Lind", detail: "Operations", onOpen: nothing } };
const longName = "Rechnungsprüfung und Mahnwesen für Großkunden";
const crowd: OpsAgent[] = Array.from({ length: 48 }, (_, i) => ({ id: `a${i}`, name: i ? `Agent ${i + 1}` : longName, on: i % 5 !== 3, status: i === 40 ? "failed" : undefined, runsToday: i ? i * 7 : 12_480, tools: [mail, orders, web, code, files].slice(0, 1 + (i % 5)) }));

export default function Demo() {
  const [list, setList] = useState(agents);
  const [at, setAt] = useState("agents");
  const [collapsed, setCollapsed] = useState(false);
  const [width, setWidth] = useState(264);
  const tries = useRef(0);
  const set = (id: string, on: boolean) => setList((all) => all.map((a) => (a.id === id ? { ...a, on } : a)));
  // Scribe can't be paused the first time
  const toggle = (id: string, on: boolean) => {
    if (id === "scribe" && !tries.current++) return Promise.reject(new Error("It is writing right now. Try again"));
    set(id, on);
  };
  // The same agents a second time: both switches change together, because the page owns them
  const page = (
    <div style={{ display: "grid", gap: 12 }}>
      {list.map((a) => <Switch key={a.id} label={a.name} description={a.on ? "On" : "Paused"} checked={a.on} onChange={() => set(a.id, !a.on)} />)}
    </div>
  );
  return (
    <div style={{ display: "grid", gap: 24, width: "100%" }}>
      <AppBox title={page} height={760}><AgentOpsSidebar {...base} onSearch={nothing} searchKeys="/" agents={list} onToggleAgent={toggle} current={at} onSelect={setAt} collapsed={collapsed} onCollapsedChange={setCollapsed} width={width} onWidthChange={setWidth} /></AppBox>
      <Beside>
        <One label="Rail"><AppBox alone><AgentOpsSidebar {...base} agents={agents} onToggleAgent={nothing} defaultCurrent="ledger" defaultCollapsed /></AppBox></One>
        <One label="48 agents, a long name"><AppBox alone height={760}><AgentOpsSidebar {...base} workspace={{ name: "Nordwind", detail: "48 agents" }} places={places(2, 48)} agents={crowd} onToggleAgent={nothing} defaultCurrent="a0" hours={hours.map((h) => ({ ...h, runs: h.runs * 1310, failed: h.failed && h.failed * 12 }))} /></AppBox></One>
        <One label="Nothing yet"><AppBox alone><AgentOpsSidebar {...base} workspace={{ name: "Nordwind" }} places={places(0).map((p) => ({ ...p, count: 0, live: undefined }))} agents={[]} hours={[]} defaultCurrent="agents" /></AppBox></One>
        <One label="On its way"><AppBox alone><AgentOpsSidebar {...base} places={[]} agents={[]} hours={undefined} loading /></AppBox></One>
      </Beside>
    </div>
  );
}
