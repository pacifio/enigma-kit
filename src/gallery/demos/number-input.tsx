import { useState } from "react";
import { NumberInput } from "@/components/ui/number-input-clean";
import { Stack } from "../kit";

export default function Demo() {
  const [tokens, setTokens] = useState<number | null>(32000);
  return (
    <Stack width={280}>
      <NumberInput label="Max tokens per run" unit="tokens" value={tokens} onValueChange={setTokens} min={1000} max={200000} step={1000} hint="The answer stops here." />
      <NumberInput label="Budget per run" prefix="$" defaultValue={25} min={0} max={100} step={5} formatOptions={{ minimumFractionDigits: 2, maximumFractionDigits: 2 }} />
    </Stack>
  );
}
