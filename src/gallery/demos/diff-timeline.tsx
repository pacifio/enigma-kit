import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button-clean";
import { DiffTimeline, type DiffEdit } from "@/components/ui/diff-timeline";
import { Row, Stack, Text } from "../kit";
import { agents } from "../sample-run";

const coder = agents[2];
const s = 1000;
const edits: DiffEdit[] = [
  { at: 34 * s, file: "src/cart/total.ts", added: 6, removed: 9, patch: ` export function total(cart: Cart) {
-  const lines = cart.items.map((i) => round(i.price * i.count));
-  const sum = lines.reduce((a, b) => a + b, 0);
-  return round(sum * (1 - cart.coupon.share));
+  const sum = cart.items.reduce((a, i) => a + i.price * i.count, 0);
+  // Once, at the end: rounding every line made the cent
+  return round(sum * (1 - cart.coupon.share));
 }` },
  { at: 71 * s, file: "src/cart/coupon.ts", added: 18, removed: 31, patch: "-const share = Math.round(coupon.percent) / 100;\n+const share = coupon.percent / 100;" },
  { at: 96 * s, file: "src/cart/cart.test.ts", added: 42, removed: 4, patch: `+it("charges 41.60 for the cart from the ticket", () => {
+  const cart = cartWith({ coupon: 15 }, 12.99, 17.49, 18.46);
+  expect(total(cart)).toBe(41.6);
+});
+
+it("rounds once, however many items there are", () => {
+  const cart = cartWith({ coupon: 10 }, ...Array(40).fill(0.35));
+  expect(total(cart)).toBe(12.6);
+});` },
  { at: 128 * s, file: "src/cart/total.ts", added: 3, removed: 2, patch: "-  return round(sum * (1 - cart.coupon.share));\n+  const share = cart.coupon?.share ?? 0;\n+  return round(sum * (1 - share));" },
  { at: 171 * s, file: "src/checkout/summary.tsx", added: 24, removed: 40 },
  { at: 214 * s, file: "docs/how-we-round-prices-and-what-the-tax-office-expects-from-every-invoice-we-send.md", added: 57, removed: 12, patch: "+# How we round\n+\n+Once, at the end, to the cent." },
  { at: 236 * s, file: "src/cart/cart.test.ts", added: 16, removed: 0, patch: "+it(\"works without a coupon\", () => {\n+  expect(total(cartWith(null, 10, 5))).toBe(15);\n+});" },
];
const many: DiffEdit[] = Array.from({ length: 260 }, (_, i) => ({ at: i * 13_000, file: `src/${["cart", "checkout", "invoice", "email"][i % 4]}/step-${(i * 5) % 42}.ts`, added: (i * 37) % 60, removed: (i * 23) % 44 }));
const half = { display: "grid", gap: 16, gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))", alignItems: "start" };

export default function Demo({ still }: { still?: boolean }) {
  const [now, setNow] = useState(still ? 182 * s : 60 * s);
  const [failed, setFailed] = useState(true);
  useEffect(() => {
    if (still || now >= 240 * s) return;
    const id = setInterval(() => setNow((n) => Math.min(240 * s, n + 2 * s)), 250);
    return () => clearInterval(id);
  }, [still, now >= 240 * s]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Stack width={720}>
      <DiffTimeline agent={coder} context="PR #482" edits={edits} now={now} length={240 * s} status={now < 240 * s ? "running" : "done"} defaultIndex={still ? 0 : null} />
      <Row>
        <Button size="sm" variant="secondary" onClick={() => setNow(0)}>Play again</Button>
        <Text muted>Point at an edit or use the arrow keys. A click or Enter opens its diff.</Text>
      </Row>
      <div style={half}>
        <DiffTimeline agent={agents[4]} context="PR #471, moves every screen to the new cart" edits={many} status="stopped" />
        <DiffTimeline agent={agents[3]} context="PR #480" edits={edits.slice(1, 2)} />
        <DiffTimeline agent={agents[1]} context="PR #483" edits={[]} status="queued" />
        <DiffTimeline agent={agents[0]} context="PR #484" edits={[]} status="running" loading />
        <DiffTimeline agent={agents[2]} context="PR #485" edits={failed ? [] : edits} error={failed ? "The changes couldn't be loaded." : undefined} onRetry={() => setFailed(false)} />
      </div>
    </Stack>
  );
}
