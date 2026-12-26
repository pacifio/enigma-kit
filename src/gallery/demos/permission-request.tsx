import { useState } from "react";
import { PermissionRequest } from "@/components/ui/permission-request";
import { Label, Stack } from "../kit";

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

export default function Demo({ still }: { still?: boolean }) {
  const [start] = useState(() => Date.now());
  const now = still ? start : undefined;
  return (
    <Stack width={460}>
      <PermissionRequest agent="Coder" action="push to main" target="checkout-shop/web" reason="The rounding fix passed review and all 48 tests" details={[{ id: "1", label: "src/cart/total.ts", meta: "+6 −9" }, { id: "2", label: "src/cart/cart.test.ts", meta: "+14 −0" }]} now={now} onDecide={() => wait(700)} onRevoke={() => wait(500)} />
      <PermissionRequest agent="Support agent" action="delete a customer record" target="Customer 4821, Tyler Brooks" reason="The customer asked for it by email this morning" risk="high" details={[{ id: "1", label: "Orders", meta: "12" }, { id: "2", label: "Saved cards", meta: "1" }]} now={now} onDecide={async (d) => { await wait(700); if (d === "allowed") throw new Error("The record is locked by an open refund. Nothing was deleted."); }} />
      <PermissionRequest agent="Scout" action="read the error log" target="logs/checkout-2026-03.txt" risk="low" scopes={["once"]} now={now} onDecide={() => {}} />
      <Label>Answered</Label>
      <PermissionRequest agent="Coder" action="push to main" target="checkout-shop/web" defaultState={{ status: "allowed", scope: "timed", at: start - 1_070_000, until: start + 2_530_000 }} now={now} onRevoke={() => wait(500)} />
      <PermissionRequest agent="Writer" action="post in a channel" target="#release-notes" defaultState={{ status: "allowed", scope: "always", at: start }} now={now} onRevoke={async () => { await wait(500); throw new Error("You are offline. Writer can still post in #release-notes."); }} />
      <PermissionRequest agent="Tester" action="run the suite" target="staging-2" defaultState={{ status: "allowed", scope: "timed", at: start - 3_600_000, until: start }} now={now} />
      <PermissionRequest agent="Lead" action="change the price list" target="prices-2026.csv" defaultState={{ status: "denied", at: start }} now={now} />
      <Label>Loading, and far too much of everything</Label>
      <PermissionRequest loading action="" target="" />
      <PermissionRequest agent="Records agent for the northern region" action="send a registered letter to every customer of the Rechtsschutzversicherungsgesellschaft" target="northern-region/contracts/2026/Rechtsschutzversicherungsgesellschaften-und-Datenschutzbeauftragte.csv" reason="The retention period changed, and everyone whose contract ends this quarter has to hear about it in writing" minutes={480} defaultScope="timed" details={Array.from({ length: 24 }, (_, i) => ({ id: `${i}`, label: `Letters to region ${i + 1}, including contracts that were extended by hand`, meta: `${120 + i * 7} letters` }))} now={now} onDecide={() => {}} />
    </Stack>
  );
}
