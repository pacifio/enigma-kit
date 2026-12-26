import { ProgressTracker } from "@/components/ui/progress-tracker-clean";

export default function Demo() {
  return <div style={{ width: 320, maxWidth: "100%" }}><ProgressTracker title="Getting started" steps={[{ id: "a", label: "Connect GitHub", done: true }, { id: "b", label: "Pick a repository", done: true }, { id: "c", label: "Run your first agent" }, { id: "d", label: "Invite a teammate" }]} onChange={() => {}} /></div>;
}
