import { Spinner } from "@/components/ui/spinner-clean";
import { Row, Text } from "../kit";

export default function Demo() {
  return <Row gap={20}><Spinner size={12} label="Loading" /><Spinner size={16} /><Spinner size={20} /><Text><Row gap={6}><Spinner size={14} /> Connecting</Row></Text></Row>;
}
