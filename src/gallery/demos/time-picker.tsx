import { useState } from "react";
import { TimePicker } from "@/components/ui/time-picker-clean";

export default function Demo() {
  const [time, setTime] = useState<string | null>("09:30");
  return <div style={{ width: 240, maxWidth: "100%" }}><TimePicker label="Run at" value={time} onChange={setTime} step={15} hint="Every weekday, in your time zone." /></div>;
}
