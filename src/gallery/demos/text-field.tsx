import { useState } from "react";
import { TextField } from "@/components/ui/text-field-clean";
import { Stack } from "../kit";

export default function Demo() {
  const [slug, setSlug] = useState("north wind");
  return (
    <Stack width={320}>
      <TextField label="Workspace name" defaultValue="Northwind" maxLength={32} counter clearable required />
      <TextField label="Workspace URL" prefix="app.dev/" value={slug} onChange={(e) => setSlug(e.target.value)} hint="Lowercase letters, numbers and dashes." error={/^[a-z0-9-]*$/.test(slug) ? undefined : "Only lowercase letters, numbers and dashes."} />
      <TextField label="Workspace ID" value="ws_4f2a91" readOnly copyable />
    </Stack>
  );
}
