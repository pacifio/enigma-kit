import { Badge } from "@/components/ui/badge-clean";
import { Row, Stack } from "../kit";

export default function Demo() {
  return (
    <Stack style={{ justifyItems: "center" }}>
      <Row>
        <Badge tone="info" live>Running</Badge>
        <Badge tone="warning" dot>Needs you</Badge>
        <Badge tone="success">Done</Badge>
        <Badge tone="danger">Failed</Badge>
        <Badge>Queued</Badge>
        <Badge tone="purple">Beta</Badge>
      </Row>
      <Row>
        <Badge size="md" tone="info" live>Running</Badge>
        <Badge size="md" tone="success">Done</Badge>
        <Badge count={3} />
        <Badge count={128} tone="danger" />
      </Row>
    </Stack>
  );
}
