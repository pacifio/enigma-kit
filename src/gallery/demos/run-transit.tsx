import { useEffect, useState } from "react";
import { RunTransit, type TransitStatus } from "@/components/ui/run-transit";
import { Button } from "@/components/ui/button-clean";
import { Label, Row, Stack } from "../kit";

const mover = { id: "mover", name: "Mover", color: "var(--ds-agent-5)" };
const shops = (what: string, arrived: string) => ({ from: { name: "Old shop", label: `5,000 ${what}` }, to: { name: "New shop", label: `${arrived} have arrived` } });
const WHOLE = 8 * 60_000;

/** Four times as fast as the clock, with an estimate that wobbles as real ones do */
function Move({ still }: { still?: boolean }) {
  const [status, setStatus] = useState<TransitStatus>("running");
  const [t, setT] = useState(0.62);
  useEffect(() => {
    if (still || status !== "running") return;
    const id = setInterval(() => setT((n) => Math.min(1, n + 1200 / WHOLE)), 300);
    return () => clearInterval(id);
  }, [still, status]);
  const at = t >= 1 && status === "running" ? "done" : status;
  const wobble = 1 + 0.08 * Math.sin(t * 900);
  return (
    <Stack gap={12}>
      <RunTransit
        title="Move the customers" {...shops("customers", (Math.floor(t * 500) * 10).toLocaleString("en-US"))} agent={mover}
        status={at} progress={t} eta={(1 - t) * WHOLE * wobble} took={WHOLE} onOpen={() => {}}
        note={at === "failed" ? "The new shop stopped answering. What has arrived stays there; try again to move the rest." : undefined}
      />
      {!still && (
        <Row>
          {at === "running" ? <Button size="sm" variant="secondary" onClick={() => setStatus("paused")}>Pause</Button> : <Button size="sm" variant="secondary" onClick={() => (setStatus("running"), at === "done" && setT(0))}>{at === "done" ? "Again" : "Go on"}</Button>}
          {at === "running" && <Button size="sm" variant="secondary" onClick={() => setStatus("failed")}>Let it fail</Button>}
        </Row>
      )}
    </Stack>
  );
}

export default function Demo({ still }: { still?: boolean }) {
  return (
    <Stack gap={24} width={640}>
      <Move still={still} />
      <Stack gap={8}><Label>Paused, and done</Label><Stack gap={8}><RunTransit title="Copy the photos" from={{ name: "Archive", label: "18,240 files" }} to={{ name: "Library" }} agent={{ id: "scout", name: "Scout", color: "var(--ds-agent-2)" }} status="paused" progress={0.08} /><RunTransit title="Move the orders" {...shops("orders", "5,000")} agent={mover} status="done" took={492_000} onOpen={() => {}} /></Stack></Stack>
      <Stack gap={8}><Label>Failed: it keeps its place</Label><RunTransit title="Move the invoices" {...shops("invoices", "1,900")} agent={mover} status="failed" progress={0.38} note="The new shop stopped answering. What has arrived stays there; try again to move the rest." onOpen={() => {}} /></Stack>
      <Stack gap={8}><Label>Very long</Label><RunTransit title="Kundenstammdatenabgleich between the shop we took over last year and the one everybody uses" from={{ name: "Rechnungspositionszusammenfassung", label: "eu-central, replica 2, read only since the beginning of March" }} to={{ name: "Warehouse for everything older than two years", label: "us-east" }} agent={mover} progress={0.99} eta={11_400_000} onOpen={() => {}} /></Stack>
      <Stack gap={8}><Label>Just begun, nothing known yet</Label><RunTransit title="Move the coupons" from={{ name: "Old shop" }} to={{ name: "New shop" }} agent={mover} /></Stack>
      <Stack gap={8}><Label>On its way</Label><RunTransit title="Move the coupons" from={{ name: "" }} to={{ name: "" }} agent={mover} loading /></Stack>
    </Stack>
  );
}
