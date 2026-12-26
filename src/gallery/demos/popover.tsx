import { useState } from "react";
import { Button } from "@/components/ui/button-clean";
import { Popover } from "@/components/ui/popover-clean";
import { TextField } from "@/components/ui/text-field-clean";

export default function Demo() {
  const [open, setOpen] = useState(false);
  return (
    <span style={{ display: "inline-flex" }}>
      <Button variant="secondary" aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen((o) => !o)}>Invite members</Button>
      <Popover open={open} onClose={() => setOpen(false)} width={280} title="Invite to the workspace" description="They get an email with a link to join."><TextField label="Email" placeholder="name@company.com" /></Popover>
    </span>
  );
}
