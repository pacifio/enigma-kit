import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from "@/components/ui/resizable-clean";
import { Text } from "../kit";

const pane = { height: "100%", padding: 16, boxSizing: "border-box" as const };

export default function Demo() {
  return (
    <div style={{ width: 560, maxWidth: "100%", height: 240, borderRadius: "var(--ds-radius-lg)", background: "var(--ds-surface)", boxShadow: "var(--ds-shadow-card)", overflow: "hidden" }}>
      <ResizablePanelGroup direction="horizontal">
        <ResizablePanel defaultSize={34} minSize={20} collapsible><div style={pane}><Text>Runs</Text></div></ResizablePanel>
        <ResizableHandle withHandle aria-label="Resize the list of runs" />
        <ResizablePanel defaultSize={66} minSize={40}>
          <ResizablePanelGroup direction="vertical">
            <ResizablePanel defaultSize={62}><div style={pane}><Text>Output</Text></div></ResizablePanel>
            <ResizableHandle aria-label="Resize the log" />
            <ResizablePanel defaultSize={38} minSize={15}><div style={pane}><Text muted>Log</Text></div></ResizablePanel>
          </ResizablePanelGroup>
        </ResizablePanel>
      </ResizablePanelGroup>
    </div>
  );
}
