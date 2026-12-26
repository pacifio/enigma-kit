import { AssistantMark, CommentThread } from "@/components/ui/comment-thread-clean";

const scout = { name: "Scout", avatar: <AssistantMark />, assistant: true };
const me = { name: "Nadia Rahman" };

export default function Demo() {
  return (
    <div style={{ width: 420, maxWidth: "100%" }}>
      <CommentThread
        currentUser={me}
        assistant={scout}
        messages={[
          { id: "1", author: { name: "Tomas Berg" }, createdAt: Date.now() - 9 * 60_000, text: "The empty cart still shows a coupon field. Can we hide it?" },
          { id: "2", author: scout, createdAt: Date.now() - 6 * 60_000, text: "Hidden when the cart is empty, and covered by a test.", status: "Changed 2 files", details: ["Hid the field in CartSummary.tsx", "Added a case to cart.test.ts"] },
        ]}
        onReply={async () => undefined}
      />
    </div>
  );
}
