import { Switch } from "@/components/ui/switch-clean";
import { Stack } from "../kit";

export default function Demo() {
  return (
    <Stack width={340}>
      <Switch placement="end" label="Daily digest" description="Approvals waiting and runs that failed" defaultChecked />
      <Switch placement="end" label="Sound on new messages" description="Needs the desktop app" disabled />
      <Switch label="Compact rows" />
    </Stack>
  );
}
