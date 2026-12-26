import { useState } from "react";
import { FilterHorizontalIcon, PinIcon, PlusSignIcon } from "@hugeicons/core-free-icons";
import { IconButton } from "@/components/ui/icon-button-clean";
import { Row } from "../kit";

export default function Demo() {
  const [pinned, setPinned] = useState(true);
  return <Row gap={6}><IconButton icon={FilterHorizontalIcon} label="Filter" /><IconButton variant="secondary" icon={PinIcon} label="Pinned runs only" pressed={pinned} onClick={() => setPinned((p) => !p)} /><IconButton variant="primary" icon={PlusSignIcon} label="New run" /></Row>;
}
