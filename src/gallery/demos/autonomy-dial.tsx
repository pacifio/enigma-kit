import { useState } from "react";
import { AutonomyDial, type AgentAction, type AutonomyLevel } from "@/components/ui/autonomy-dial";
import { Label, Stack } from "../kit";

const actions: AgentAction[] = [
  { id: "read", label: "Read orders and notes", detail: "in the shop", risk: "low" },
  { id: "draft", label: "Draft replies", risk: "low" },
  { id: "send", label: "Send emails", detail: "to customers", risk: "medium" },
  { id: "address", label: "Change an address", risk: "medium" },
  { id: "refund", label: "Refund money", detail: "up to $500 a day", risk: "high" },
];
const many: AgentAction[] = [
  { id: "de", label: "Rechtsschutzversicherungsgesellschaften und Datenschutzbeauftragte benachrichtigen", detail: "by registered letter, once for every customer whose data was part of the request", risk: "high" },
  ...Array.from({ length: 40 }, (_, i): AgentAction => ({ id: `t${i}`, label: `${i % 5 ? "Read" : "Write to"} table ${i + 1}`, risk: i % 5 ? "low" : "medium" })),
];

export default function Demo() {
  const [level, setLevel] = useState<AutonomyLevel>("risky");
  const [pinned, setPinned] = useState<string[]>([]);
  return (
    <Stack width={400}>
      <AutonomyDial title="Support agent" actions={actions} level={level} onLevelChange={setLevel} pinned={pinned} onPinnedChange={setPinned} />
      <Label>Full auto, with one lock</Label>
      <AutonomyDial title="Support agent" actions={actions} defaultLevel="never" defaultPinned={["refund"]} />
      <Label>Not saved, one action</Label>
      <AutonomyDial title="Release agent" actions={[{ id: "merge", label: "Merge to main", risk: "medium" }]} defaultLevel="always" error="You are offline. The agent keeps asking before every action until this is saved." />
      <Label>Nothing yet, loading, and far too many</Label>
      <AutonomyDial title="New agent" actions={[]} />
      <AutonomyDial title="Support agent" actions={[]} loading />
      <AutonomyDial title="Data agent" actions={many} limit={4} defaultLevel="never" defaultPinned={["t5"]} />
    </Stack>
  );
}
