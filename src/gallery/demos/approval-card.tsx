import { useState } from "react";
import { ApprovalCard } from "@/components/ui/approval-card";
import { Stack } from "../kit";

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

export default function Demo() {
  const [round, setRound] = useState(0);
  return (
    <Stack width={460}>
      <ApprovalCard agent="Lead" title="merge #482 into main" description="Rounds the coupon once, at the end" risk="medium" allowAlways details={[{ id: "1", label: "src/cart/total.ts", meta: "+6 −9" }, { id: "2", label: "src/cart/cart.test.ts", meta: "+14 −0" }]} onDecide={() => wait(900)} />
      <ApprovalCard key={round} agent="Support agent" title="refund $84.20 to order 4821" description="The parcel arrived damaged" risk="high" expiresIn={20} onAskAgain={() => setRound((r) => r + 1)} onDecide={async (d) => { await wait(700); if (d === "approved") throw new Error("Stripe didn't answer. The refund was not sent."); }} />
      <ApprovalCard agent="Writer" title="post the release note" defaultStatus="approved" />
    </Stack>
  );
}
