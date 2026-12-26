import { ShoppingBag01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useRef, useState } from "react";
import { IntegrationSettings, type IntegrationSettingsProps, type LeaveGuard } from "@/components/ui/integration-settings";
import { Button } from "@/components/ui/button-clean";
import { Label, Row, Stack, Text } from "../kit";

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const bag = <HugeiconsIcon icon={ShoppingBag01Icon} size={16} strokeWidth={1.5} />;
const settings = { enabled: true, address: "https://shop.example.com", timeZone: "Europe/Berlin" };
// Four letters that say what they are. Nothing in a demo should look like a real key
const savedKey = { end: "DEMO", note: "Added Dec 3 by Mara Lind" };
const stops = ["New orders don't reach the agents.", "3 agents that look up orders stop with an error."];
const base: IntegrationSettingsProps = {
  name: "Orders", icon: bag, description: "Lets agents look up orders and refunds", settings, savedKey, stops, keyHint: "In your shop under Settings, API access",
  onSave: () => wait(700), onTest: async () => (await wait(900), "Connected. 214 orders can be read, none can be changed."),
};

/** Leaving asks, as long as something isn't saved */
function Leaving() {
  const guard = useRef<LeaveGuard>(null);
  const [left, setLeft] = useState("");
  return (
    <Stack gap={12}>
      <IntegrationSettings {...base} ref={guard} />
      <Row><Button size="sm" variant="secondary" onClick={async () => setLeft((await guard.current?.leave()) ? "You left. Nothing was left behind." : "You stayed.")}>Back to all services</Button><Text muted>{left}</Text></Row>
    </Stack>
  );
}

export default function Demo() {
  return (
    <Stack width={480} gap={28}>
      <Leaving />
      <Stack gap={8}><Label>Off, without a key, and saving fails</Label><IntegrationSettings {...base} settings={{ ...settings, enabled: false, address: "" }} savedKey={null} onSave={() => wait(500).then(() => Promise.reject(new Error("The shop didn't accept the key. Copy it again, or make a new one.")))} onTest={() => wait(500).then(() => Promise.reject(new Error("The shop didn't answer at this address. Check it and try again.")))} /></Stack>
      <Stack gap={8}><Label>Only an admin may change it</Label><IntegrationSettings {...base} name="Bestellungen und Rücksendungen aus dem Onlineshop der Nordwind Handelsgesellschaft" locked="Only admins can change this. Ask Mara Lind." /></Stack>
      <Stack gap={8}><Label>On its way</Label><IntegrationSettings {...base} loading /></Stack>
      <Stack gap={8}><Label>It couldn't be loaded</Label><IntegrationSettings {...base} error="The settings didn't load. The connection itself keeps working." onRetry={() => {}} /></Stack>
    </Stack>
  );
}
