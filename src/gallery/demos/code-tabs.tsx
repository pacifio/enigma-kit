import { CodeTabs, type CodeTab } from "@/components/ui/code-tabs";
import { Label, Stack } from "../kit";

const install: CodeTab[] = [
  { id: "npm", label: "npm", language: "bash", code: "npx shadcn@latest add @enigma-kit/agent-tree" },
  { id: "pnpm", label: "pnpm", language: "bash", code: "pnpm dlx shadcn@latest add @enigma-kit/agent-tree" },
  { id: "bun", label: "bun", language: "bash", code: "bunx shadcn@latest add @enigma-kit/agent-tree", note: "Works in any project that has a components.json." },
];

const total = `import { round } from "./round";

export type Item = { price: number; quantity: number; coupon?: number };

/** What the customer pays, in cents. Rounds once, at the end */
export function total(items: Item[]): number {
  let sum = 0;
  for (const { price, quantity, coupon = 0 } of items) {
    sum += price * quantity * (1 - coupon);
  }
  return round(sum);
}

/** How much a coupon saved */
export function saved(items: Item[]): number {
  const full = items.reduce((sum, i) => sum + i.price * i.quantity, 0);
  return round(full) - total(items);
}

export const formatted = (cents: number) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(cents / 100);
`;

export default function Demo() {
  return (
    <Stack width={560} gap={20} style={{ gridTemplateColumns: "minmax(0, 1fr)" }}>
      <div><Label>Short pieces</Label><CodeTabs label="Install" tabs={install} /></div>
      <div><Label>Long code opens on demand</Label><CodeTabs label="Source" lines={10} tabs={[{ id: "ts", label: "total.ts", language: "ts", code: total }]} /></div>
    </Stack>
  );
}
