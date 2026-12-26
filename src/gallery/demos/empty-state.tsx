import { Calendar03Icon } from "@hugeicons/core-free-icons";
import { Button } from "@/components/ui/button-clean";
import { EmptyState } from "@/components/ui/empty-state-clean";

export default function Demo() {
  return <div style={{ width: 420, maxWidth: "100%" }}><EmptyState icon={Calendar03Icon} title="No schedules yet" text="Runs you ask an agent to repeat show up here, with their next time." action={<Button variant="secondary" size="sm">New schedule</Button>} /></div>;
}
