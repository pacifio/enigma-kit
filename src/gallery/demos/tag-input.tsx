import { useState } from "react";
import { TagInput } from "@/components/ui/tag-input-clean";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export default function Demo() {
  const [emails, setEmails] = useState(["nadia@northwind.dev", "tomas@northwind.dev"]);
  return <div style={{ width: 340, maxWidth: "100%" }}><TagInput label="Invite people" value={emails} onChange={setEmails} placeholder="name@company.com" avatar splitOnSpace max={10} validate={(t) => EMAIL.test(t) || `“${t}” doesn't look like an email address.`} hint="Paste a whole list – commas, spaces or new lines." /></div>;
}
