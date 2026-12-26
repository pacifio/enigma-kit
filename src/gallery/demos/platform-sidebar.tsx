import { useState, type ReactNode } from "react";
import { AiBrain01Icon, BubbleChatIcon, Database01Icon, Home01Icon, Key01Icon, PlusSignIcon, Rocket01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { AgentMark } from "@/kernel";
import { PlatformSidebar, type PlatformEnvironment, type PlatformMode } from "@/blocks/platform-sidebar";
import { Label, Text } from "../kit";

export const glyph = (icon: typeof Home01Icon) => <HugeiconsIcon icon={icon} size={16} strokeWidth={1.5} />;

/** An app around a side menu, so that it stands where it will stand. The other sidebar demos use it too */
export const AppBox = ({ children, title, height = 600, alone }: { children: ReactNode; title?: ReactNode; height?: number; alone?: boolean }) => (
  <div style={{ display: "flex", width: alone ? "fit-content" : "100%", maxWidth: "100%", height, overflow: "hidden", borderRadius: "var(--ds-radius-lg)", boxShadow: "var(--ds-shadow-card)", background: "var(--ds-page)" }}>
    {children}
    {!alone && <main style={{ flex: 1, minWidth: 0, padding: "18px 16px", overflow: "hidden", whiteSpace: typeof title === "string" ? "nowrap" : undefined }}>{typeof title === "string" ? <Text muted>{title}</Text> : title}</main>}
  </div>
);
export const Beside = ({ children }: { children: ReactNode }) => <div style={{ display: "flex", flexWrap: "wrap", gap: 24, width: "100%" }}>{children}</div>;
export const One = ({ label, children }: { label: string; children: ReactNode }) => <div style={{ display: "grid", gap: 8, maxWidth: "100%", alignContent: "start" }}><Label>{label}</Label>{children}</div>;

const environments: PlatformEnvironment[] = [
  { id: "staging", name: "Staging", kind: "staging", deploy: "running", version: "v2.5.0" },
  { id: "eu", name: "eu-central", kind: "production", deploy: "done", version: "v2.4.1" },
  { id: "pr-482", name: "Coupon rounding", kind: "preview", deploy: "failed", version: "#482" },
];
const modes: PlatformMode[] = [
  {
    id: "platform", label: "Platform", icon: glyph(Home01Icon), environments,
    places: [
      { id: "models", label: "Models", icon: glyph(AiBrain01Icon), count: 12 },
      { id: "deploys", label: "Deploys", icon: glyph(Rocket01Icon), live: 1 },
      { id: "data", label: "Datasets", icon: glyph(Database01Icon) },
      { id: "keys", label: "API keys", icon: glyph(Key01Icon), count: 1, counts: "runs out soon", tone: "needs" },
    ],
  },
  {
    id: "assistant", label: "Assistant", icon: <AgentMark id="assistant" />,
    places: [{ id: "new", label: "New chat", icon: glyph(PlusSignIcon) }],
    groups: [{ id: "chats", title: "Chats", items: ["Why did #482 fail?", "Compare the last two evals", "Cheaper model for summaries", "Set up a staging key"].map((label, i) => ({ id: `chat-${i}`, label, icon: glyph(BubbleChatIcon), aside: ["4m", "2h", "1d", "3d"][i] })) }],
  },
];
const nothing = () => {};
const usage = { label: "GPU hours", used: 412, limit: 600, detail: "Resets Jan 1" };
const user = { name: "Mara Lind", detail: "Admin", onOpen: nothing };
const base = { workspace: { name: "Nordwind", detail: "Team plan", onSwitch: nothing }, onSearch: nothing, searchKeys: ["mod", "K"], user };
const longName = "Warenwirtschaft und Rechnungsprüfung der Nordwind Handelsgesellschaft";
const many: PlatformEnvironment[] = Array.from({ length: 40 }, (_, i) => ({ id: `p${i}`, name: i ? `preview-${480 - i}` : longName, kind: "preview", deploy: i === 31 ? "failed" : "done", version: `#${480 - i}` }));

export default function Demo() {
  const [at, setAt] = useState("eu-central");
  const [collapsed, setCollapsed] = useState(false);
  const [width, setWidth] = useState(264);
  const names = new Map([...environments.map((e) => [e.id, e.name] as const), ...modes.flatMap((m) => [...m.places, ...(m.groups?.flatMap((g) => g.items) ?? [])].map((p) => [p.id, p.label] as const))]);
  return (
    <div style={{ display: "grid", gap: 24, width: "100%" }}>
      <AppBox title={at} height={660}>
        <PlatformSidebar
          {...base} modes={modes} defaultCurrent={{ platform: "eu", assistant: "chat-0" }} onSelect={(id) => setAt(names.get(id) ?? id)} onModeChange={(_, id) => setAt((id && names.get(id)) ?? "")}
          collapsed={collapsed} onCollapsedChange={setCollapsed} width={width} onWidthChange={setWidth} notifications={{ unread: 3, onOpen: () => setAt("Notifications") }} onAddEnvironment={() => setAt("New environment")} usage={usage}
        />
      </AppBox>
      <Beside>
        <One label="Rail"><AppBox alone><PlatformSidebar {...base} modes={modes} defaultCollapsed defaultCurrent={{ platform: "eu" }} notifications={{ unread: 3, onOpen: nothing }} usage={usage} /></AppBox></One>
        <One label="40 previews, a long name, hours used up"><AppBox alone><PlatformSidebar {...base} workspace={{ name: longName }} modes={[{ ...modes[0], places: modes[0].places.slice(0, 1), environments: [...many, environments[1]] }]} defaultCurrent={{ platform: "p0" }} usage={{ ...usage, used: 611.5, action: { label: "Add hours", onClick: nothing } }} /></AppBox></One>
        <One label="Nothing deployed yet"><AppBox alone><PlatformSidebar {...base} modes={[{ ...modes[0], places: modes[0].places.slice(0, 3).map((p) => ({ ...p, count: 0, live: undefined })), environments: [] }]} onAddEnvironment={nothing} usage={{ ...usage, used: 0 }} /></AppBox></One>
        <One label="On its way"><AppBox alone height={440}><PlatformSidebar {...base} modes={[{ ...modes[0], places: [], environments: [] }]} loading /></AppBox></One>
        <One label="Not reachable"><AppBox alone height={440}><PlatformSidebar {...base} modes={[{ ...modes[0], environments: undefined }]} defaultCurrent={{ platform: "models" }} error="The platform didn't answer. This is what was known before." onRetry={nothing} /></AppBox></One>
      </Beside>
    </div>
  );
}
