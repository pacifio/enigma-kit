import { Kbd } from "@/components/ui/kbd-clean";
import { Row, Text } from "../kit";

export default function Demo() {
  return <Row gap={16}><Text>Search <Kbd keys={["mod", "K"]} /></Text><Text>Approve <Kbd keys={["mod", "Enter"]} /></Text><Text>Stop <Kbd keys={["Escape"]} /></Text></Row>;
}
