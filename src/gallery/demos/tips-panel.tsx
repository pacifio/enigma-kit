import { Kbd, TipsPanel } from "@/components/ui/tips-panel-clean";

export default function Demo() {
  return <div style={{ width: 560, maxWidth: "100%" }}><TipsPanel tips={[{ id: "search", title: "Quick search", description: <>Press <Kbd>⌘K</Kbd> to jump to any run.</>, action: "Try it" }, { id: "slack", title: "Ask from Slack", description: "Mention the agent in a channel to start a run.", action: "Connect" }, { id: "plan", title: "Need more runs?", description: "Raise the limit any time.", action: "See plans", primary: true }]} onClose={() => {}} /></div>;
}
