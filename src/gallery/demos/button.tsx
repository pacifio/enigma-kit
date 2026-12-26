import { Button } from "@/components/ui/button-clean";
import { Row, Stack } from "../kit";

export default function Demo() {
  return (
    <Stack style={{ justifyItems: "center" }}>
      <Row><Button>Approve</Button><Button variant="secondary">Edit</Button><Button variant="ghost">Cancel</Button><Button variant="destructive">Delete run</Button></Row>
      <Row><Button size="sm">Small</Button><Button>Medium</Button><Button size="lg">Large</Button></Row>
      <Row><Button loading>Deploying</Button><Button variant="secondary" disabled>Not available</Button></Row>
    </Stack>
  );
}
