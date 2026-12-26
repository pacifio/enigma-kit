import { ScrollFade } from "@/components/ui/scroll-fade";
import { Label, Stack } from "../kit";

const files = ["src/cart/total.ts", "src/cart/round.ts", "src/cart/cart.test.ts", "src/checkout/summary.tsx", "src/checkout/pay.ts", "src/orders/list.tsx", "src/orders/refund.ts", "src/orders/refund.test.ts", "src/mail/receipt.tsx", "src/mail/send.ts", "docs/rounding.md", "docs/refunds.md", "package.json"];
const words = ["Everything", "Checkout", "Refunds", "Shipping", "Coupons", "Receipts", "Customers", "Suppliers", "Reports", "Archive"];

const card = { borderRadius: 10, background: "var(--ds-surface)", boxShadow: "var(--ds-shadow-card)" };

export default function Demo() {
  return (
    <Stack width={560} gap={20} style={{ gridTemplateColumns: "minmax(0, 1fr)" }}>
      <div>
        <Label>Down. The top fades once something is behind it</Label>
        <div style={card}>
          <ScrollFade maxHeight={220} color="var(--ds-surface)" aria-label="Changed files">
            <ul style={{ margin: 0, padding: "8px 16px", listStyle: "none", font: "400 13px/32px var(--ds-font)", color: "var(--ds-ink)" }}>{files.map((f) => <li key={f}>{f}</li>)}</ul>
          </ScrollFade>
        </div>
      </div>
      <div>
        <Label>Sideways, masked, for a ground of any kind</Label>
        <ScrollFade orientation="horizontal" size={64} aria-label="Topics">
          <div style={{ display: "flex", gap: 8, width: "max-content", padding: 2 }}>{words.map((w) => <span key={w} style={{ ...card, padding: "6px 12px", font: "400 13px/20px var(--ds-font)", color: "var(--ds-ink)" }}>{w}</span>)}</div>
        </ScrollFade>
      </div>
      <div>
        <Label>Nothing to scroll, nothing fades</Label>
        <div style={card}><ScrollFade maxHeight={220} aria-label="One file"><p style={{ margin: 0, padding: "12px 16px", font: "400 13px/20px var(--ds-font)", color: "var(--ds-ink)" }}>src/cart/total.ts</p></ScrollFade></div>
      </div>
    </Stack>
  );
}
