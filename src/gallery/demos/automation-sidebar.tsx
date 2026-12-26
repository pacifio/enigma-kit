import { useState } from "react";
import { BubbleChatIcon, Calendar03Icon, CreditCardIcon, Database01Icon, Home01Icon, InvoiceIcon, Mail01Icon, PlayCircleIcon, Settings01Icon, Table01Icon } from "@hugeicons/core-free-icons";
import type { RunStatus } from "@/kernel";
import { AutomationSidebar, type AutomationWorkflow } from "@/blocks/automation-sidebar";
import { AppBox, Beside, glyph, One } from "./platform-sidebar";

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const app = { mail: { id: "mail", name: "Mail", icon: glyph(Mail01Icon) }, books: { id: "books", name: "Ledger", icon: glyph(InvoiceIcon) }, chat: { id: "chat", name: "Team chat", icon: glyph(BubbleChatIcon) }, cal: { id: "cal", name: "Calendar", icon: glyph(Calendar03Icon) }, pay: { id: "pay", name: "Payments", icon: glyph(CreditCardIcon) }, table: { id: "table", name: "Sheets", icon: glyph(Table01Icon) }, crm: { id: "crm", name: "Customers", icon: glyph(Database01Icon) } };
/** o worked, x failed, s skipped, r running, w needs you */
const runs = (s: string): RunStatus[] => [...s].map((c) => ({ o: "done", x: "failed", s: "skipped", r: "running", w: "waiting" })[c] as RunStatus);
const workflows: AutomationWorkflow[] = [
  { id: "invoices", name: "Invoice reminders", apps: [app.books, app.mail], runs: runs("ooooxooooooo") },
  { id: "triage", name: "Sort support mail", agent: { id: "scout", name: "Scout", color: "var(--ds-agent-2)" }, apps: [app.mail, app.crm, app.chat], runs: runs("ooooooosooor") },
  { id: "payouts", name: "Match payouts with orders", apps: [app.pay, app.books, app.table], runs: runs("oooooooxoxxx") },
  { id: "refunds", name: "Refunds over $200", apps: [app.pay, app.chat], runs: runs("ooooooooooow") },
  { id: "standup", name: "Standup notes", apps: [app.cal, app.chat], runs: runs("oooossoooooo"), paused: true },
  { id: "new", name: "Welcome new customers", apps: [app.crm, app.mail], runs: runs("oo") },
];
const nothing = () => {};
const places = [{ id: "home", label: "Home", icon: glyph(Home01Icon) }, { id: "runs", label: "Runs", icon: glyph(PlayCircleIcon), live: 1 }, { id: "settings", label: "Connections", icon: glyph(Settings01Icon), count: 7 }];
const usage = { label: "Task runs", used: 8412, limit: 10_000, detail: "Resets Jan 1", action: { label: "Upgrade", onClick: nothing } };
const base = { workspace: { name: "Nordwind", detail: "Pro plan", onSwitch: nothing }, create: { label: "New workflow", onClick: () => wait(800) }, places, usage, user: { name: "Mara Lind", detail: "Operations", onOpen: nothing } };
const many = Array.from({ length: 60 }, (_, i): AutomationWorkflow => ({ id: `w${i}`, name: i ? `Sync store ${i}` : "Rechnungseingangsprüfung mit automatischer Weiterleitung an die Buchhaltung", apps: i ? [app.crm, app.table] : Object.values(app), runs: runs(i === 41 ? "oooooooooooxx" : "oooooooooooo") }));

export default function Demo() {
  const [at, setAt] = useState("triage");
  const [collapsed, setCollapsed] = useState(false);
  const [width, setWidth] = useState(264);
  const title = [...places.map((p) => ({ id: p.id, name: p.label })), ...workflows].find((p) => p.id === at)?.name ?? at;
  return (
    <div style={{ display: "grid", gap: 24, width: "100%" }}>
      <AppBox title={title} height={740}><AutomationSidebar {...base} workflows={workflows} onSearch={() => setAt("Search")} searchKeys="/" current={at} onSelect={setAt} collapsed={collapsed} onCollapsedChange={setCollapsed} width={width} onWidthChange={setWidth} /></AppBox>
      <Beside>
        <One label="Rail"><AppBox alone><AutomationSidebar {...base} workflows={workflows} defaultCurrent="payouts" defaultCollapsed /></AppBox></One>
        <One label="60 workflows, one long name, one failed"><AppBox alone height={740}><AutomationSidebar {...base} workflows={many} defaultCurrent="w0" usage={{ ...usage, used: 9_730 }} /></AppBox></One>
        <One label="No workflows yet"><AppBox alone><AutomationSidebar {...base} places={places.slice(0, 1)} workflows={[]} defaultCurrent="home" usage={{ ...usage, used: 0, limit: 12_500_000 }} /></AppBox></One>
        <One label="On its way"><AppBox alone height={560}><AutomationSidebar {...base} usage={undefined} places={[]} workflows={[]} loading /></AppBox></One>
      </Beside>
    </div>
  );
}
