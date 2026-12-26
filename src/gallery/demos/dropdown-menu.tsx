import { Copy01Icon, Delete02Icon, Folder01Icon, RepeatIcon } from "@hugeicons/core-free-icons";
import { DropdownMenu } from "@/components/ui/dropdown-menu-clean";
import { Button } from "@/components/ui/button-clean";

export default function Demo() {
  return (
    <DropdownMenu
      items={[
        { label: "Run again", icon: RepeatIcon, shortcut: "⌘R", onSelect: () => {} },
        { label: "Duplicate", icon: Copy01Icon, onSelect: () => {} },
        { label: "Move to", icon: Folder01Icon, divider: true, submenu: [{ label: "Research", checked: true, onSelect: () => {} }, { label: "Billing", onSelect: () => {} }] },
        { label: "Delete run", icon: Delete02Icon, danger: true, divider: true, onSelect: () => {} },
      ]}
      trigger={({ triggerProps }) => <Button variant="secondary" {...triggerProps}>Run actions</Button>}
    />
  );
}
