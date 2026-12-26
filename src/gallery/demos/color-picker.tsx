import { useState } from "react";
import { ColorPicker } from "@/components/ui/color-picker-clean";

export default function Demo() {
  const [color, setColor] = useState("#0190fe");
  return <ColorPicker label="Agent color" value={color} onValueChange={setColor} presets={[{ value: "#0190fe", label: "Blue" }, { value: "#13b3a0", label: "Teal" }, { value: "#e8b000", label: "Amber" }, { value: "#a651f0", label: "Purple" }]} />;
}
