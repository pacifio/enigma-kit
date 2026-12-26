import { Search01Icon } from "@hugeicons/core-free-icons";
import { IconButton } from "@/components/ui/icon-button-clean";
import { Tooltip } from "@/components/ui/tooltip-clean";

export default function Demo() {
  return <Tooltip content="Search runs" shortcut="⌘K" side="bottom"><IconButton variant="secondary" icon={Search01Icon} label="Search runs" title="" /></Tooltip>;
}
