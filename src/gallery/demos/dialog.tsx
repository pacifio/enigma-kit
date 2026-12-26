import { useState } from "react";
import { Button } from "@/components/ui/button-clean";
import { Dialog } from "@/components/ui/dialog-clean";
import { TextField } from "@/components/ui/text-field-clean";

export default function Demo() {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen} trigger={<Button variant="secondary">Edit agent</Button>} title="Edit agent" description="Changes apply from its next run." footer={<><Button variant="secondary" onClick={() => setOpen(false)}>Cancel</Button><Button onClick={() => setOpen(false)}>Save</Button></>}>
      <TextField label="Name" defaultValue="Release notes writer" />
    </Dialog>
  );
}
