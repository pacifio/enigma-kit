import { Separator } from "@/components/ui/separator-clean";
import { Row, Stack, Text } from "../kit";

export default function Demo() {
  return (
    <Stack width={300}>
      <Row style={{ height: 20 }}><Text>12 runs</Text><Separator orientation="vertical" /><Text>1 failed</Text></Row>
      <Separator />
      <Separator label="Earlier" />
      <Text muted>Synced the docs</Text>
    </Stack>
  );
}
