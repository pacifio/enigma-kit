import { useState } from "react";
import { UsageMeter, type UsageLimit } from "@/components/ui/usage-meter";
import { Row, Stack, Text } from "../kit";
import { agents } from "../sample-run";

const at = (month: number, day: number, hour = 9) => new Date(2026, month - 1, day, hour).getTime();
const now = at(1, 19);
const cycle = { startedAt: at(1, 1, 0), resetAt: at(2, 1, 0), now };
const limits: UsageLimit[] = [{ label: "Seats", used: 8, total: 10 }, { label: "Storage", used: 3.2, total: 5, format: (n) => `${n} GB` }, { label: "Projects", used: 12, total: null }];
const perDay = [210, 240, 190, 60, 50, 280, 310, 330, 290, 340, 70, 40, 360, 380, 350, 390, 410, 90, 220];
const data: Record<string, { used: { label: string; value: number }[]; daily: { label: string; value: number | null }[] }> = {
  month: { used: [{ label: "Coder", value: 1980 }, { label: "Scout", value: 1240 }, { label: "Tester", value: 910 }, { label: "Lead", value: 330 }, { label: "Writer", value: 150 }], daily: Array.from({ length: 31 }, (_, i) => ({ label: `Jan ${i + 1}`, value: perDay[i] ?? null })) },
  last: { used: [{ label: "Scout", value: 3310 }, { label: "Coder", value: 3020 }, { label: "Tester", value: 1490 }, { label: "Lead", value: 620 }], daily: Array.from({ length: 31 }, (_, i) => ({ label: `Dec ${i + 1}`, value: [270, 310, 330, 290, 350, 80, 60][i % 7] })) },
};
const many = ["Chat", "Search", "Images", "Voice", "Code review", "Übersetzung von Kundenanfragen aus dem Rechnungswesen", "Exports", "Alerts", "Reports", "Translations", "Backups"];
const byAgent = (used: { label: string; value: number }[]) => used.map((u) => ({ ...u, color: agents.find((a) => a.name === u.label)?.color }));
const box = { width: 380, maxWidth: "100%" };

export default function Demo() {
  const [period, setPeriod] = useState("month");
  const [extra, setExtra] = useState(0);
  const [failed, setFailed] = useState(true);
  const [said, setSaid] = useState("The button only shows up next to its reason.");
  return (
    <Stack width={780} style={{ gridTemplateColumns: "minmax(0, 1fr)" }}>
      <Row gap={16} style={{ alignItems: "flex-start", justifyContent: "center" }}>
        <div style={box}><UsageMeter plan="Team plan" total={10_000} daily={data[period].daily} used={byAgent(data[period].used)} limits={limits} periods={[{ id: "month", label: "This month" }, { id: "last", label: "Last month", closed: true }]} period={period} onPeriodChange={setPeriod} {...cycle} onUpgrade={(r) => setSaid(`Upgrade, because: ${r.text}`)} /></div>
        <div style={box}><UsageMeter plan="Team plan" total={10_000 + extra} used={byAgent([{ label: "Coder", value: 5220 }, { label: "Scout", value: 3040 }, { label: "Tester", value: 1420 }])} limits={[{ label: "Seats", used: 10, total: 10 }, { label: "Storage", used: 4.1, total: 5, format: (n) => `${n} GB` }]} {...cycle} onUpgrade={async (r) => { await new Promise((done) => setTimeout(done, 1200)); setExtra(5000); setSaid(`Added 5,000, because: ${r.text}`); }} /></div>
        <div style={box}><UsageMeter plan="Team plan" total={10_000} used={byAgent([{ label: "Coder", value: 6480 }, { label: "Scout", value: 3310 }, { label: "Tester", value: 1420 }])} limits={[{ label: "Seats", used: 12, total: 10 }, { label: "Storage", used: 3.2, total: 5, format: (n) => `${n} GB` }]} {...cycle} onUpgrade={() => Promise.reject(new Error("The card was declined. Your plan is unchanged."))} /></div>
        <div style={box}><UsageMeter plan="Team plan" total={10_000} used={byAgent([{ label: "Coder", value: 4210 }, { label: "Scout", value: 3160 }])} {...cycle} onUpgrade={(r) => setSaid(`Upgrade, because: ${r.text}`)} /></div>
        <div style={box}><UsageMeter plan="Enterprise plan with a very long name nobody remembers" title="Tokens" unit="tokens" total={null} used={many.map((label, i) => ({ label, value: Math.round(9_400_000 / (i + 1) ** 1.5) }))} {...cycle} /></div>
        <div style={box}>
          <Stack>
            <UsageMeter plan="Free plan" total={500} used={[]} {...cycle} />
            <UsageMeter plan="Team plan" total={null} used={[]} loading />
            <UsageMeter plan="Team plan" total={10_000} used={failed ? [] : byAgent(data.month.used)} error={failed ? "Usage couldn't be loaded." : undefined} onRetry={() => setFailed(false)} />
          </Stack>
        </div>
      </Row>
      <Text muted>{said}</Text>
    </Stack>
  );
}
