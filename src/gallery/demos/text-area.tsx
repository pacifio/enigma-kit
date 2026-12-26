import { useState } from "react";
import { TextArea } from "@/components/ui/text-area-clean";

export default function Demo() {
  const [text, setText] = useState("We build scheduling software for clinics. Say “practice”, not “customer”.");
  return <div style={{ width: 340, maxWidth: "100%" }}><TextArea label="Company context" hint="Added to every chat in this workspace." value={text} onChange={(e) => setText(e.target.value)} maxLength={2000} counter minRows={3} maxRows={8} expandable onSubmitShortcut={() => {}} /></div>;
}
