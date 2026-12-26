import { ToolCallCard, ToolCallGroup } from "@/components/ui/tool-call-card-clean";
import { Stack } from "../kit";

export default function Demo() {
  return (
    <Stack width={520}>
      <ToolCallCard name="run_tests" summary="Running the checkout suite" status="running" args={{ suite: "checkout", bail: true }} startedAt={Date.now() - 4200} />
      <ToolCallCard name="search_code" summary="Searched the repo for “applyCoupon”" status="success" duration={840} args={{ query: "applyCoupon", limit: 20 }} result={{ files: 4, matches: 11 }} />
      <ToolCallCard name="deploy_preview" summary="Tried to deploy a preview" status="error" duration={12_400} error="The build ran out of memory at step 7 of 9." args={{ branch: "fix/coupon" }} onRetry={() => {}} />
      <ToolCallGroup>
        <ToolCallCard name="read_file" summary="Read cart/total.ts" status="success" duration={120} />
        <ToolCallCard name="edit_file" summary="Changed the rounding in cart/total.ts" status="success" duration={310} />
        <ToolCallCard name="run_tests" summary="Ran 48 tests" status="success" duration={6200} />
      </ToolCallGroup>
    </Stack>
  );
}
