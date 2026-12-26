import { DecisionInbox } from "@/components/ui/decision-inbox-clean";

export default function Demo() {
  return <div style={{ width: 460, maxWidth: "100%" }}><DecisionInbox decisions={[{ id: "a", title: "Merge the pricing page now?", detail: "All checks pass. Tomas has not reviewed it yet.", primary: "Merge", secondary: "Wait for Tomas" }, { id: "b", title: "Refund order 4821?", detail: "$84.20 to the original card", primary: "Refund", secondary: "Decline" }]} onDecide={() => {}} /></div>;
}
