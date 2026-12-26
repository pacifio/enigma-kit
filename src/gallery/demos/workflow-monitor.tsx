import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { WorkflowMonitor, type Moment, type MomentKind } from "@/blocks/workflow-monitor";
import type { ScreenControl } from "@/components/ui/computer-use";
import { Label, Stack } from "../kit";

const START = new Date(2026, 11, 11, 9, 14, 20).getTime();
const scout = { id: "scout", name: "Scout", color: "var(--ds-agent-2)" };

/** The two pages the agent works in. In an app these are pictures, and for now a video from its browser */
function Page({ url, name = "", city = "", plan = "", more = "" }: { url: string; name?: string; city?: string; plan?: string; more?: string }) {
  const field: CSSProperties = { boxSizing: "border-box", display: "flex", alignItems: "center", width: "100%", height: "5.4cqw", padding: "0 1.6cqw", background: "var(--ds-surface)", border: "1px solid var(--ds-border-strong)", borderRadius: "0.9cqw" };
  const signup = url.endsWith("/signup");
  return (
    <div style={{ containerType: "inline-size", background: "var(--ds-canvas)", color: "var(--ds-ink)", fontFamily: "var(--ds-font)", overflow: "hidden" }}>
      <div style={{ display: "grid", gap: "1.4cqw", width: "40cqw", margin: "6cqw auto 0", fontSize: "1.9cqw", lineHeight: "2.6cqw" }}>
        <span style={{ fontSize: "2.8cqw", lineHeight: "4cqw", fontWeight: 500 }}>{signup ? "New signup" : "Set up the workspace"}</span>
        {(signup ? [["Company", "Harbor Bakery"], ["Seats", "12"]] : [["Name", name], ["City", city], ["Plan", plan]]).map(([label, value]) => <div key={label} style={{ display: "grid", gap: "0.6cqw" }}>{label}<span style={field}>{value}</span></div>)}
        {more || !signup ? <span style={{ ...field, width: "auto", justifySelf: "start", color: "var(--ds-surface)", background: "var(--ds-ink)" }}>{more || "Continue"}</span> : null}
      </div>
    </div>
  );
}
const [A, B] = ["crm.example.app/signup", "harbor.example.app/setup"];
const row = (at: number, kind: MomentKind, label: string, url: string, page: Partial<Parameters<typeof Page>[0]>, x: number, y: number, detail?: string): Moment => ({ id: `${at}`, at: at * 1000, kind, label, detail, url, cursor: { x, y }, screen: <Page url={url} {...page} /> });
const PLAY: Moment[] = [
  row(2, "open", "Open the signup", A, {}, 24, 20),
  row(9, "read", "Read who signed up", A, {}, 42, 38, "Harbor Bakery, 12 seats"),
  row(16, "open", "Open the setup", B, {}, 30, 16),
  row(24, "type", "Type the company name", B, { name: "Harbor Bakery" }, 46, 37, "Harbor Bakery"),
  row(33, "type", "Type the city", B, { name: "Harbor Bakery", city: "Bergen" }, 42, 54, "Bergen"),
  row(41, "click", "Choose the plan", B, { name: "Harbor Bakery", city: "Bergen", plan: "Team" }, 38, 70, "Team"),
  row(50, "open", "Look up the seats", A, {}, 36, 54),
  row(58, "open", "Back to the setup", B, { name: "Harbor Bakery", city: "Bergen", plan: "Team, 12 seats" }, 58, 60),
  row(66, "click", "Continue", B, { name: "Harbor Bakery", city: "Bergen", plan: "Team, 12 seats" }, 35, 84),
];
const END = 74_000;
const done: Moment = { ...PLAY[8], id: "end", at: 71_000, kind: "read", label: "The workspace is ready", screen: <Page url={B} name="Harbor Bakery" city="Bergen" plan="Team, 12 seats" more="Ready" /> };
const at = (now: number) => [...PLAY, done].filter((m) => m.at <= now);

function Live({ still }: { still?: boolean }) {
  const [now, setNow] = useState(44_000);
  const [control, setControl] = useState<ScreenControl>("agent");
  const [own, setOwn] = useState<Moment[]>([]);
  useEffect(() => {
    if (still) return;
    const id = setInterval(() => setNow((t) => (t >= END + 6_000 ? 0 : t + 500)), 500);
    return () => clearInterval(id);
  }, [still]);
  // While a person has the screen the agent waits, and the log says who did what
  const moments = useMemo(() => [...at(now), ...own].sort((a, b) => a.at - b.at).filter((m) => m.at <= now), [now, own]);
  const add = (label: string) => setOwn((all) => [...all, { ...at(now).at(-1)!, id: `you${all.length}`, at: now, kind: "you", label, detail: undefined }]);
  return (
    <WorkflowMonitor
      run={{ id: "r", title: "New signup to workspace", status: now >= END ? "done" : "running", startedAt: START, endedAt: now >= END ? START + END : undefined }} agent={scout} moments={moments} now={now}
      control={control} onControlChange={setControl} onTakeOver={() => add("You took the screen")} onHandBack={() => add("You handed it back")}
    />
  );
}

const long = "Rechnungsprüfungsautomatisierung für alle Niederlassungen in Österreich und der Schweiz";
const many = Array.from({ length: 400 }, (_, i): Moment => ({ id: `m${i}`, at: i * 9_000, kind: (["open", "read", "click", "type"] as const)[i % 4], label: i === 399 ? `Send the letter about the ${long}` : ["Open the next invoice", "Read the amount", "Click Approve", "Type the note"][i % 4], detail: i % 4 === 3 ? `Order ${2041 + i}` : undefined, url: `bank.example.com/invoices/${Math.floor(i / 8)}/rechnungspruefungsautomatisierung/oesterreich`, status: i === 399 ? "failed" : undefined, error: i === 399 ? "The page closed before the letter was sent." : undefined }));
const gone = () => new Promise((_, no) => setTimeout(() => no(new Error("The browser is gone. Start the run again.")), 900));

export default function Demo({ still }: { still?: boolean }) {
  return (
    <Stack width={820} gap={36}>
      <Live still={still} />
      <Stack><Label>Looking back, while the run needs somebody</Label><WorkflowMonitor run={{ id: "w", title: "New signup to workspace", status: "waiting", startedAt: START }} agent={scout} moments={at(60_000)} now={64_000} note="The page asks for your password. Take over, sign in and hand it back." defaultMoment="24" onTakeOver={gone} onHandBack={() => {}} /></Stack>
      <Stack><Label>As pages, after it has finished</Label><WorkflowMonitor run={{ id: "d", title: "New signup to workspace", status: "done", startedAt: START, endedAt: START + END }} agent={scout} moments={at(END)} now={600_000} defaultView="pages" /></Stack>
      <Stack><Label>Four hundred entries, no pictures, long names, and it failed</Label><WorkflowMonitor run={{ id: "f", title: long, status: "failed", startedAt: START, endedAt: START + 3_600_000 }} agent={{ id: "t", name: "Rechtsschutzversicherungsspezialist" }} moments={many} now={4_000_000} note="The bank closed the page. Nothing was sent, so you can start again." /></Stack>
      <Stack><Label>Loading, and nothing yet</Label><WorkflowMonitor run={{ id: "l", title: "New signup to workspace", status: "running", startedAt: START }} agent={scout} moments={[]} now={1_000} loading /><WorkflowMonitor run={{ id: "n", title: "New signup to workspace", status: "queued", startedAt: START }} agent={scout} moments={[]} now={1_000} onTakeOver={() => {}} /></Stack>
    </Stack>
  );
}
