import { useState } from "react";
import { ThreatModel, type ThreatBoundary, type ThreatFlow, type ThreatNode } from "@/components/ui/threat-model";
import { Label, Stack } from "../kit";

const NOW = 1_760_000_000_000;
const NODES: ThreatNode[] = [
  { id: "customer", name: "Customer", kind: "person", detail: "In the chat", col: 0, row: 0 },
  { id: "support", name: "Support agent", kind: "agent", detail: "Answers and refunds", col: 1, row: 0 },
  { id: "orders", name: "Orders", kind: "store", detail: "Postgres", col: 1, row: 1 },
  { id: "model", name: "Large", kind: "service", detail: "Language model", col: 2, row: 0 },
  { id: "logs", name: "Error tracker", kind: "service", detail: "Hosted elsewhere", col: 2, row: 1 },
];
const BOUNDARIES: ThreatBoundary[] = [{ id: "cloud", label: "Your cloud", nodes: ["support", "orders"] }, { id: "vendor", label: "Model provider", nodes: ["model"] }];
const FLOWS: ThreatFlow[] = [
  { id: "chat", from: "customer", to: "support", label: "Chat message", data: "personal", encrypted: true },
  { id: "lookup", from: "support", to: "orders", label: "Order lookup", data: "internal", encrypted: true },
  { id: "order", from: "orders", to: "support", label: "Order with address", data: "personal", encrypted: true },
  { id: "prompt", from: "support", to: "model", label: "Prompt with the order", data: "personal", encrypted: true, fix: "Replace names and addresses with placeholders before the prompt is sent." },
  { id: "answer", from: "model", to: "support", label: "Draft of the answer", data: "internal", encrypted: true },
  { id: "errors", from: "support", to: "logs", label: "Error reports", data: "internal", encrypted: false },
];
const CLEAN = FLOWS.map((f): ThreatFlow => (f.id === "prompt" ? { ...f, redacted: true } : f.id === "errors" ? { ...f, encrypted: true } : f));

// Payments lie inside the shop, and two flows have to go around a card
const SHOP: ThreatNode[] = [
  { id: "buyer", name: "Buyer", kind: "person", col: 0, row: 0.5 },
  { id: "checkout", name: "Checkout agent", kind: "agent", detail: "Takes the order", col: 1, row: 0 },
  { id: "carts", name: "Carts", kind: "store", detail: "Redis", col: 1, row: 1 },
  { id: "pay", name: "Payment agent", kind: "agent", detail: "Holds the keys", col: 2, row: 0 },
  { id: "keys", name: "Schlüsselverwaltung und Zertifikate", kind: "store", detail: "Hardware module", col: 2, row: 1 },
  { id: "bank", name: "Bank", kind: "service", detail: "Card payments", col: 3, row: 0 },
  { id: "mail", name: "Mail service", kind: "service", detail: "Receipts", col: 3, row: 1 },
];
const SHOP_BOUNDS: ThreatBoundary[] = [{ id: "pci", label: "Payment zone", nodes: ["pay", "keys"] }, { id: "shop", label: "Shop", nodes: ["checkout", "carts", "pay", "keys"] }];
const SHOP_FLOWS: ThreatFlow[] = [
  { id: "s1", from: "buyer", to: "checkout", label: "Order", data: "personal", encrypted: true },
  { id: "s2", from: "checkout", to: "carts", label: "Cart", data: "internal", encrypted: true },
  { id: "s3", from: "checkout", to: "pay", label: "Amount", data: "internal", encrypted: true },
  { id: "s4", from: "keys", to: "pay", label: "Signing key", data: "secret", encrypted: true },
  { id: "s5", from: "pay", to: "bank", label: "Card number, as a token", data: "personal", encrypted: true, redacted: true },
  { id: "s6", from: "carts", to: "mail", label: "Receipt with address", data: "personal", encrypted: false },
  { id: "s7", from: "bank", to: "checkout", label: "Payment confirmed", data: "public", encrypted: true },
  { id: "s8", from: "pay", to: "mail", label: "Copy of the invoice", data: "personal", encrypted: true, fixed: { note: "The copy carries only the invoice number since version 2.4", by: "Ada Lind", at: NOW - 3 * 86_400_000 } },
];
const wait = () => new Promise((done) => setTimeout(done, 700));

export default function Demo() {
  const [flows, setFlows] = useState(FLOWS);
  const resolve = async (id: string, note: string) => {
    await wait();
    setFlows((all) => all.map((f) => (f.id === id ? { ...f, fixed: { note, by: "You", at: NOW } } : f)));
  };
  return (
    <Stack gap={40} width={760}>
      <ThreatModel title="Support agent" now={NOW} nodes={NODES} boundaries={BOUNDARIES} flows={flows} onResolve={resolve} />
      <Stack gap={8}><Label>Four columns, a boundary inside another, one marked as fixed. Saving fails</Label><ThreatModel title="Checkout" now={NOW} nodes={SHOP} boundaries={SHOP_BOUNDS} flows={SHOP_FLOWS} onResolve={() => Promise.reject(new Error("Only the security team can close a finding."))} /></Stack>
      <Stack gap={8}><Label>Nothing to fix</Label><ThreatModel title="Support agent" now={NOW} nodes={NODES} boundaries={BOUNDARIES} flows={CLEAN} /></Stack>
      <Stack gap={8}><Label>Far too wide, it scrolls</Label><ThreatModel title="Nightly import" now={NOW} nodes={Array.from({ length: 7 }, (_, i) => ({ id: `n${i}`, name: `Region ${i + 1}`, kind: "store", detail: "Price list", col: i, row: i % 2 }))} boundaries={[{ id: "eu", label: "Europe", nodes: ["n0", "n1", "n2", "n3"] }]} flows={Array.from({ length: 6 }, (_, i) => ({ id: `f${i}`, from: `n${i}`, to: `n${i + 1}`, label: `Prices ${i + 1}`, data: i === 3 ? "secret" : "internal", encrypted: i === 5 ? undefined : true }))} /></Stack>
      <Stack gap={8}><Label>Loading</Label><ThreatModel nodes={[]} flows={[]} loading /></Stack>
      <Stack gap={8}><Label>Empty</Label><ThreatModel nodes={[]} flows={[]} /></Stack>
    </Stack>
  );
}
