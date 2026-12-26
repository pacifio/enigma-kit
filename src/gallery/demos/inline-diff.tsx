import { useState } from "react";
import { InlineDiff } from "@/components/ui/inline-diff";
import { Label, Stack } from "../kit";

const original = `Hi there,

We are currently in the process of looking into the issue where customers with a coupon were charged one cent more than expected. It was caused by the total being rounded two times.

We apologize for any inconvenience this may have caused. The fix is available now, and everyone who was affected will get their money back within a few days.`;
const suggested = `Hi there,

We found out why customers with a coupon were charged one cent too much. The total was rounded twice.

We are sorry about that. The fix is live now, and everyone who was affected will get their cent back by Friday.`;
const note = "Totals with a coupon are now rounded once, on the sum. Before, every item was rounded.";
const shorter = "Coupon totals are rounded once, on the sum.";

export default function Demo() {
  const [text, setText] = useState("");
  return (
    <Stack width={560} gap={24}>
      <div>
        <InlineDiff label="Reply to the customers, shorter and clearer" original={original} suggested={suggested} onDone={setText} />
        {text && <Label>Sent back: {text.length} characters</Label>}
      </div>
      <div><Label>Halfway through</Label><InlineDiff original="Round every item, then round the sum again before you show the total to the customer." suggested="Round the sum once before you show it to the customer." defaultDecisions={{ 0: "accepted" }} /></div>
      <div><Label>Only to look at, inside something else</Label><InlineDiff original={note} suggested={shorter} readOnly plain /></div>
      <div><Label>The suggestion is on its way</Label><InlineDiff original={note} suggested="" loading /></div>
      <div><Label>It didn't arrive</Label><InlineDiff original={note} suggested="" error="The connection dropped. The text is unchanged." /></div>
      <div><Label>Nothing to change</Label><InlineDiff original={shorter} suggested={shorter} /></div>
    </Stack>
  );
}
