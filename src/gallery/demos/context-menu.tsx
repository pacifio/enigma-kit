import { Copy01Icon, Delete02Icon, ViewIcon } from "@hugeicons/core-free-icons";
import { ContextMenu } from "@/components/ui/context-menu-clean";
import { Text } from "../kit";

export default function Demo() {
  return (
    <ContextMenu aria-label="File actions" items={[{ label: "Open", icon: ViewIcon, onSelect: () => {} }, { label: "Duplicate", icon: Copy01Icon, shortcut: "⌘D", onSelect: () => {} }, { label: "Delete file", icon: Delete02Icon, danger: true, divider: true, onSelect: () => {} }]}>
      <div tabIndex={0} style={{ padding: "40px 56px", borderRadius: "var(--ds-radius-lg)", border: "1px dashed var(--ds-border-strong)" }}><Text muted>Right-click here, or press Shift F10</Text></div>
    </ContextMenu>
  );
}
