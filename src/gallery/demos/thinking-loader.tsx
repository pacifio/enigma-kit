import { ThinkingLoader } from "@/components/ui/thinking-loader-clean";
import { Stack } from "../kit";

export default function Demo() {
  return (
    <Stack style={{ justifyItems: "center" }}>
      <ThinkingLoader phases={["Thinking", "Reading 6 files", "Writing the fix"]} interval={2200} />
      <ThinkingLoader phases={["Writing the fix"]} done />
    </Stack>
  );
}
