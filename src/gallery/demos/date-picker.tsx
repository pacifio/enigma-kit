import { useState } from "react";
import { DatePicker } from "@/components/ui/date-picker-clean";

export default function Demo() {
  const [day, setDay] = useState<Date | null>(new Date(2027, 0, 4));
  return <div style={{ width: 280, maxWidth: "100%" }}><DatePicker label="First run" value={day} onChange={setDay} isDateDisabled={(d) => d.getDay() % 6 === 0} hint="This agent only runs on weekdays." /></div>;
}
