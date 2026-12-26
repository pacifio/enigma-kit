import { NotificationStack } from "@/components/ui/notification-stack-clean";

export default function Demo() {
  return <div style={{ width: 360, maxWidth: "100%" }}><NotificationStack notices={[{ id: "m", badge: "Notice", title: "Maintenance on Sunday", text: "Runs pause from 02:00 to 03:00 UTC and pick up on their own.", action: { label: "View status", href: "#notification-stack" }, pattern: "grid" }, { id: "d", badge: "New", title: "Dark mode is here", text: "Every screen follows your system theme." }, { id: "e", badge: "Tip", title: "Steer a run while it works", text: "Send a note and the agent picks it up at the next step." }]} onDismiss={() => {}} /></div>;
}
