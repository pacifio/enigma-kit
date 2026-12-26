import { useState } from "react";
import { Checkbox } from "@/components/ui/checkbox-clean";
import { Stack } from "../kit";

const all = ["Approvals", "Failed runs", "Weekly summary"];

export default function Demo() {
  const [on, setOn] = useState(["Approvals"]);
  return (
    <Stack gap={8} width={320}>
      <Checkbox label="Everything" checked={on.length === all.length} indeterminate={on.length > 0 && on.length < all.length} onChange={() => setOn(on.length === all.length ? [] : all)} />
      {all.map((x) => <Checkbox key={x} label={x} checked={on.includes(x)} onChange={(e) => setOn((p) => (e.target.checked ? [...p, x] : p.filter((y) => y !== x)))} />)}
      <Checkbox label="Keep a copy of every run" description="Inputs and outputs stay for 30 days." defaultChecked variant="card" />
      <Checkbox label="I agree to the terms" error="Agree to the terms to continue." />
    </Stack>
  );
}
