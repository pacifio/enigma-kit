import { useState } from "react";
import { Select } from "@/components/ui/select-clean";
import { Stack } from "../kit";

export default function Demo() {
  const [model, setModel] = useState<string | null>("auto");
  return (
    <Stack width={300}>
      <Select label="Default model" value={model} onChange={setModel} options={[{ value: "auto", label: "Auto", description: "Picks the model for each message" }, { value: "large", label: "Large", description: "For hard, long questions" }, { value: "custom", label: "Your own model", description: "Add an endpoint first", disabled: true }]} />
      <Select label="Time zone" placeholder="Choose a time zone" value={null} onChange={() => {}} options={[{ value: "dhaka", label: "Dhaka" }, { value: "utc", label: "UTC" }]} error="Pick one, so reminders arrive on time." />
    </Stack>
  );
}
