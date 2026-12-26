import { useState } from "react";
import { BubbleChatIcon, Database01Icon, File01Icon, Folder01Icon, FolderOpenIcon, Globe02Icon, Home01Icon, Mail01Icon, PlusSignIcon } from "@hugeicons/core-free-icons";
import { IconButton } from "@/components/ui/icon-button-clean";
import type { ModelOption } from "@/components/ui/model-picker";
import type { TreeNode } from "@/components/ui/tree-view-clean";
import { pathTo, ResearchSidebar, type ResearchWork } from "@/blocks/research-sidebar";
import { AppBox, Beside, glyph, One } from "./platform-sidebar";

const nothing = () => {};
const HOUR = 3_600_000;
const start = Date.now();
const page = (id: string, label: string, meta?: string): TreeNode => ({ id, label, meta, icon: glyph(File01Icon) });
const folder = (id: string, label: string, children: TreeNode[]): TreeNode => ({ id, label, children, icon: glyph(Folder01Icon), openIcon: glyph(FolderOpenIcon) });
const pages: TreeNode[] = [
  page("brief", "What we want to know"),
  folder("interviews", "Interviews", [page("i1", "Shop in Lübeck"), page("i2", "Shop in Graz"), page("i3", "What they have in common")]),
  folder("numbers", "Numbers", [page("n1", "Refunds by reason")]),
];
const deep = (n: number, at = 1): TreeNode => (at === n ? page(`d${at}`, "Rundungsregeln der Steuerbehörde") : folder(`d${at}`, at === 1 ? "Rechtsgrundlagen" : `Abschnitt ${at}`, [deep(n, at + 1)]));
const recent: ResearchWork[] = [
  { id: "r1", title: "How other shops round coupons", at: start - 60_000, status: "running" },
  { id: "r2", title: "Tax rules for vouchers in Austria", at: start - 0.4 * HOUR, status: "waiting" },
  { id: "r3", title: "Refund rates by country", at: start - 3 * HOUR },
  { id: "r4", title: "Payment providers with split refunds", at: start - 26 * HOUR, status: "failed" },
  { id: "r5", title: "Checkout abandonment, a summary", at: start - 80 * HOUR },
];
const hundred: ResearchWork[] = Array.from({ length: 100 }, (_, i) => ({ id: `h${i}`, title: `Weekly summary ${100 - i}`, at: start - i * 168 * HOUR }));
const models: ModelOption[] = [
  { id: "small", name: "Small", description: "Quick answers", speed: 5, quality: 2, cost: 1 },
  { id: "medium", name: "Medium", description: "Everyday work", speed: 4, quality: 4, cost: 3, thinking: true },
  { id: "large", name: "Large", description: "Hard questions", speed: 2, quality: 5, cost: 5, thinking: true },
];
const sources = { count: 126, items: [{ id: "web", name: "Web", icon: glyph(Globe02Icon) }, { id: "mail", name: "Mail", icon: glyph(Mail01Icon) }, { id: "crm", name: "Customers", icon: glyph(Database01Icon) }], onOpen: nothing };
const places = [
  { id: "home", label: "Home", icon: glyph(Home01Icon) },
  { id: "notebooks", label: "Notebooks", icon: glyph(Folder01Icon), end: (keys: object) => <IconButton size="sm" icon={PlusSignIcon} label="New notebook" onClick={nothing} {...keys} /> },
  { id: "ask", label: "Ask everything", icon: glyph(BubbleChatIcon) },
];
const base = { brand: { name: "Nordwind Research" }, create: { label: "New research", onClick: nothing }, places, model: { models, defaultValue: "medium" }, sources, user: { name: "Mara Lind", detail: "Research", onOpen: nothing }, now: start };

export default function Demo({ still }: { still?: boolean }) {
  const [at, setAt] = useState("i2");
  const [collapsed, setCollapsed] = useState(false);
  const [width, setWidth] = useState(264);
  const title = pathTo(pages, at).at(-1) ?? recent.find((r) => r.id === at)?.title ?? places.find((p) => p.id === at)?.label;
  return (
    <div style={{ display: "grid", gap: 24, width: "100%" }}>
      <AppBox title={title} height={860}><ResearchSidebar {...base} now={still ? start : undefined} onSearch={nothing} searchKeys={["mod", "K"]} notebook={{ id: "coupon", title: "Coupons and rounding", pages }} defaultExpanded={["interviews"]} recent={recent} current={at} onSelect={setAt} collapsed={collapsed} onCollapsedChange={setCollapsed} width={width} onWidthChange={setWidth} /></AppBox>
      <Beside>
        <One label="Rail"><AppBox alone><ResearchSidebar {...base} notebook={{ id: "coupon", title: "Coupons and rounding", pages }} recent={recent} defaultCurrent="i2" defaultCollapsed /></AppBox></One>
        <One label="Nine levels deep, 100 recent"><AppBox alone height={740}><ResearchSidebar {...base} notebook={{ id: "law", title: "Umsatzsteuer auf Gutscheine und ihre Rundung", pages: [deep(9)] }} defaultExpanded={Array.from({ length: 9 }, (_, i) => `d${i + 1}`)} recent={hundred} defaultCurrent="d9" /></AppBox></One>
        <One label="Nothing yet"><AppBox alone><ResearchSidebar {...base} sources={{ count: 0, onOpen: nothing }} notebook={{ id: "first", title: "My first notebook", pages: [] }} recent={[]} defaultCurrent="home" /></AppBox></One>
        <One label="On its way"><AppBox alone height={480}><ResearchSidebar {...base} sources={undefined} places={[]} recent={[]} loading /></AppBox></One>
      </Beside>
    </div>
  );
}
