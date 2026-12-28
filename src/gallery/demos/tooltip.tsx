import { ArrowDown01Icon, ArrowLeft01Icon, ArrowRight01Icon, ArrowUp01Icon, Search01Icon } from "@hugeicons/core-free-icons";
import { IconButton } from "@/components/ui/icon-button-clean";
import { Tooltip } from "@/components/ui/tooltip-clean";
import { Row, Stack } from "../kit";

const SIDES = [
  { side: "left", label: "Earlier run", icon: ArrowLeft01Icon },
  { side: "top", label: "Step up", icon: ArrowUp01Icon },
  { side: "bottom", label: "Step down", icon: ArrowDown01Icon },
  { side: "right", label: "Later run", icon: ArrowRight01Icon },
] as const;

export default function Demo({ still }: { still?: boolean }) {
  return (
    <Stack gap={48} style={{ justifyItems: "center" }}>
      <Tooltip content="Search runs" shortcut="⌘K" side="bottom"><IconButton variant="secondary" icon={Search01Icon} label="Search runs" title="" /></Tooltip>
      {/* With an arrow. In pictures they stand open, because nobody points at them there */}
      <Row>{SIDES.map(({ side, label, icon }) => <Tooltip key={side} arrow content={label} side={side} open={still || undefined}><IconButton variant="secondary" icon={icon} label={label} title="" /></Tooltip>)}</Row>
    </Stack>
  );
}
