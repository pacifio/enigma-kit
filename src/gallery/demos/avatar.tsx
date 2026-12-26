import { Avatar, AvatarGroup } from "@/components/ui/avatar-clean";
import { Row, Stack } from "../kit";

export default function Demo() {
  return (
    <Stack style={{ justifyItems: "center" }}>
      <Row gap={12}>
        <Avatar name="Nadia Rahman" size={40} status="online" />
        <Avatar name="Tomas Berg" status="away" />
        <Avatar name="Northwind" shape="square" />
        <Avatar kind="agent" seed="scout" name="Scout" working />
        <Avatar kind="agent" seed="ledger" name="Ledger" color="var(--ds-purple)" />
      </Row>
      <AvatarGroup size={24} max={4} aria-label="7 reviewers" total={7}>
        <Avatar name="Nadia Rahman" />
        <Avatar name="Tomas Berg" />
        <Avatar name="Iris Okafor" />
        <Avatar kind="agent" seed="triage" name="Triage" />
        <Avatar name="Leo Park" />
      </AvatarGroup>
    </Stack>
  );
}
