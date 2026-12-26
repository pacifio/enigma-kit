import { useEffect, useState, type CSSProperties } from "react";
import { ComputerUse, type ScreenStep } from "@/components/ui/computer-use";

const scout = { id: "scout", name: "Scout", color: "var(--ds-agent-2)" };
const coder = { id: "coder", name: "Coder", color: "var(--ds-agent-4)" };
type Play = ScreenStep & { x: number; y: number; click?: boolean };
const PLAY: Play[] = [
  { id: "open", label: "Open the setup", detail: "harbor.example.app/setup", x: 62, y: 20 },
  { id: "name", label: "Type the company name", detail: "Harbor Bakery", x: 40, y: 39, click: true },
  { id: "city", label: "Type the city", detail: "Bergen", x: 36, y: 58, click: true },
  { id: "terms", label: "Read the terms", x: 74, y: 70 },
  { id: "next", label: "Continue", x: 34, y: 80, click: true },
];

/** The page the agent works in. In an app this is a video or a canvas from its browser */
function Page({ at }: { at: number }) {
  const field: CSSProperties = { boxSizing: "border-box", width: "100%", height: "8.4cqw", padding: "0 2.4cqw", font: "inherit", color: "inherit", background: "var(--ds-surface)", border: "1px solid var(--ds-border-strong)", borderRadius: "1.4cqw" };
  return (
    <div style={{ containerType: "inline-size", background: "var(--ds-canvas)", color: "var(--ds-ink)", fontFamily: "var(--ds-font)", overflow: "hidden" }}>
      <div style={{ display: "grid", gap: "2.4cqw", width: "56cqw", margin: "5cqw auto 0", fontSize: "3cqw", lineHeight: "4cqw" }}>
        <span style={{ fontSize: "4.4cqw", lineHeight: "6cqw", fontWeight: 500 }}>Set up your company</span>
        {([["Name", at >= 1 ? "Harbor Bakery" : ""], ["City", at >= 2 ? "Bergen" : ""]] as const).map(([label, value]) => (
          <label key={label} style={{ display: "grid", gap: "1cqw" }}>{label}<input key={value} defaultValue={value} style={field} /></label>
        ))}
        <button type="button" style={{ ...field, width: "24cqw", marginTop: "1cqw", color: "var(--ds-surface)", background: "var(--ds-ink)" }}>Continue</button>
      </div>
    </div>
  );
}

export default function Demo({ still }: { still?: boolean }) {
  const [at, setAt] = useState(2);
  const [control, setControl] = useState<"agent" | "you">("agent");
  useEffect(() => {
    if (still || control === "you") return;
    const id = setInterval(() => setAt((n) => (n + 1) % (PLAY.length + 1)), 2400);
    return () => clearInterval(id);
  }, [still, control]);
  const p = PLAY[Math.min(at, PLAY.length - 1)];
  const clicks = PLAY.slice(0, at + 1).filter((s) => s.click).length;
  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 340px), 1fr))", alignItems: "start", gap: 24, width: 760, maxWidth: "100%" }}>
      <ComputerUse
        agent={scout} url="harbor.example.app/setup" steps={PLAY} current={at} status={at >= PLAY.length ? "done" : "running"} cursor={{ x: p.x, y: p.y, click: p.click ? clicks : 0 }}
        control={control} onTakeOver={() => setControl("you")} onHandBack={() => setControl("agent")}
      >
        <Page at={at} />
      </ComputerUse>
      <ComputerUse agent={scout} url="harbor.example.app/setup" steps={PLAY} current={4} control="you" onHandBack={() => {}} cursor={{ x: 34, y: 80 }}><Page at={4} /></ComputerUse>
      <ComputerUse agent={coder} url="bank.example.com/login" steps={PLAY} current={1} status="waiting" note="The page asks for your password. Take over, sign in and hand it back." cursor={{ x: 82, y: 39 }} onTakeOver={() => {}} onHandBack={() => {}}><Page at={0} /></ComputerUse>
      <ComputerUse
        agent={{ id: "tester", name: "Rechtsschutzversicherungsspezialist" }} url="harbor.example.app/setup/abrechnungsunterlagen/2026" steps={PLAY} current={4} status="failed" note="Continue did nothing three times. Take over to see what the page wants."
        cursor={{ x: 34, y: 80 }} onTakeOver={() => new Promise((_, no) => setTimeout(() => no(new Error("The browser is gone. Start the run again.")), 900))} onHandBack={() => {}}
      ><Page at={4} /></ComputerUse>
      <ComputerUse agent={coder} steps={[]} status="queued" onTakeOver={() => {}} onHandBack={() => {}} />
      <ComputerUse agent={coder} url="harbor.example.app" steps={PLAY} current={5} status="done" cursor={{ x: 34, y: 80 }} onTakeOver={() => {}}><Page at={5} /></ComputerUse>
    </div>
  );
}
