import { useState } from "react";
import { Archive02Icon, AtIcon, BubbleChatIcon, CallIcon, Clock01Icon, FilterIcon, InboxIcon, Mail01Icon, PencilEdit02Icon, Tag01Icon, UserMultipleIcon } from "@hugeicons/core-free-icons";
import { AgentMark } from "@/kernel";
import { Button } from "@/components/ui/button-clean";
import { SupportSidebar, type SupportChannel, type SupportMember, type SupportView } from "@/blocks/support-sidebar";
import { Row } from "../kit";
import { AppBox, Beside, glyph, One } from "./platform-sidebar";

const nothing = () => {};
const queues = (inbox: number) => [
  { id: "inbox", label: "Inbox", icon: glyph(InboxIcon), count: inbox, counts: "unread", tone: "unread" as const },
  { id: "drafts", label: "Drafts to check", icon: glyph(PencilEdit02Icon), count: 4, counts: "to check", tone: "needs" as const },
  { id: "mentions", label: "Mentions", icon: glyph(AtIcon), count: 0, counts: "unread" },
  { id: "scout", label: "Answered by Scout", icon: <AgentMark id="scout" color="var(--ds-agent-2)" working />, live: 2 },
];
const views: SupportView[] = [
  { id: "all", label: "All conversations", icon: glyph(FilterIcon), children: [{ id: "open", label: "Open", icon: glyph(Tag01Icon), count: 38 }, { id: "snoozed", label: "Snoozed", icon: glyph(Clock01Icon), count: 12 }, { id: "closed", label: "Closed", icon: glyph(Archive02Icon), count: 2310 }] },
  { id: "vip", label: "Large customers", icon: glyph(UserMultipleIcon), count: 6 },
];
const channels: SupportChannel[] = [
  { id: "mail", name: "Mail", icon: glyph(Mail01Icon), unread: 17 },
  { id: "chat", name: "Shop chat", icon: glyph(BubbleChatIcon), unread: 5 },
  { id: "phone", name: "Phone", icon: glyph(CallIcon), problem: "The sign-in ran out yesterday" },
];
const team: SupportMember[] = [
  { id: "scout", name: "Scout", agent: { color: "var(--ds-agent-2)" }, presence: "online" },
  { id: "ines", name: "Ines Roth", presence: "online" },
  { id: "tom", name: "Tom Berger", presence: "busy" },
  { id: "aylin", name: "Aylin Kaya", presence: "offline" },
];
const replies = { target: "within 1 h", onTime: 142, atRisk: 9, late: 3, places: { atRisk: { id: "at-risk" }, late: { id: "late" } } };
const base = { workspace: { name: "Nordwind Support" }, views, user: { name: "Mara Lind", detail: "Online", onOpen: nothing } };
const names: Record<string, string> = Object.fromEntries([...queues(0), ...views, ...views[0].children!].map((x) => [x.id, x.label]).concat([...channels, ...team].map((x) => [x.id, x.name]), [["late", "Late replies"], ["at-risk", "Replies at risk"]]));
const longQueue = "Rückerstattungen und Gutscheine aus dem Weihnachtsgeschäft";
const crowd: SupportMember[] = Array.from({ length: 34 }, (_, i) => ({ id: `t${i}`, name: `Colleague ${i + 1}`, presence: i % 3 ? "online" : "away" }));

export default function Demo() {
  const [at, setAt] = useState("open");
  const [inbox, setInbox] = useState(97);
  const [collapsed, setCollapsed] = useState(false);
  const [width, setWidth] = useState(264);
  return (
    <div style={{ display: "grid", gap: 24, width: "100%" }}>
      <Row><Button size="sm" variant="secondary" onClick={() => setInbox(inbox + 1)}>One more message</Button><Button size="sm" variant="ghost" onClick={() => setInbox(0)}>Read all</Button></Row>
      <AppBox title={names[at] ?? at} height={930}><SupportSidebar {...base} onSearch={nothing} searchKeys="/" queues={queues(inbox)} channels={channels} team={team} defaultExpanded={["all"]} replies={replies} current={at} onSelect={setAt} collapsed={collapsed} onCollapsedChange={setCollapsed} width={width} onWidthChange={setWidth} /></AppBox>
      <Beside>
        <One label="Rail"><AppBox alone height={640}><SupportSidebar {...base} queues={queues(12)} channels={channels} team={team} replies={replies} defaultCurrent="open" defaultCollapsed /></AppBox></One>
        <One label="Late replies, large numbers, a long name"><AppBox alone height={640}><SupportSidebar {...base} views={undefined} queues={[{ ...queues(1204)[0] }, { id: "long", label: longQueue, icon: glyph(Tag01Icon), count: 640, counts: "unread" }]} team={crowd} replies={{ ...replies, onTime: 48_210, atRisk: 1_204, late: 388 }} defaultCurrent="late" /></AppBox></One>
        <One label="The first day"><AppBox alone height={640}><SupportSidebar {...base} queues={[{ ...queues(0)[0] }]} views={[]} channels={[]} team={[]} replies={{ ...replies, onTime: 0, atRisk: 0, late: 0 }} defaultCurrent="inbox" /></AppBox></One>
        <One label="On its way"><AppBox alone height={520}><SupportSidebar {...base} queues={[]} views={undefined} channels={[]} loading /></AppBox></One>
      </Beside>
    </div>
  );
}
