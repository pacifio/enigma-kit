import { useState } from "react";
import { ClientContext, type ClientData, type ClientEntry, type ClientOption } from "@/blocks/client-context";
import { formatCost } from "@/kernel";
import { Label, Stack, Text } from "../kit";

/* An agency and its clients. What the numbers say is what the reports add up to */
const NOW = Date.UTC(2026, 11, 26, 10);
const ago = (hours: number) => NOW - hours * 3_600_000;
const lena = { name: "Lena Hart" };
const jonas = { name: "Jonas Wirth" };
const months = ["Oct", "Nov", "Dec"];
const start: ClientOption[] = [{ id: "marlow", name: "Marlow Bakery", hint: "12 shops" }, { id: "pine", name: "Pine Cycles", hint: "Online shop" }, { id: "north", name: "Northgate Dental", hint: "New since Monday" }, { id: "hollis", name: "Hollis Print", hint: "Paused" }];

const marlow: ClientData = {
  numbers: [
    { id: "spend", label: "Ad spend, Q4", value: 18_400, format: formatCost, change: 0.082, trend: { labels: months, values: [5_600, 6_100, 6_700] } },
    { id: "orders", label: "Orders from ads", value: 1_472, format: (n) => Math.round(n).toLocaleString("en-US"), change: 0.131, trend: { labels: months, values: [430, 488, 554] } },
    { id: "cost", label: "Cost per order", value: 18_400 / 1_472, format: formatCost, change: -0.043, lowerIsBetter: true, trend: { labels: months, values: [5_600 / 430, 6_100 / 488, 6_700 / 554] } },
  ],
  entries: [
    { id: "m1", at: ago(3), kind: "note", by: jonas, text: "They want to move money from search to video in January. The numbers are in @Ad spend, Q4. No decision before the call on the 8th." },
    { id: "m2", at: ago(20), kind: "app", app: "Ad account", text: "Spend for December closed at $6,700." },
    { id: "m3", at: ago(26), kind: "report", title: "Ad spend, Q4", summary: "Three months, by month.", rows: [{ label: "October", value: "$5,600" }, { label: "November", value: "$6,100" }, { label: "December", value: "$6,700" }, { label: "Total", value: "$18,400" }] },
    { id: "m4", at: ago(75), kind: "file", by: lena, files: [{ id: "f1", name: "Brand guide 2026.pdf", bytes: 4_200_000 }, { id: "f2", name: "Shop addresses and opening hours over the holidays, final version.xlsx", bytes: 48_000 }] },
    { id: "m5", at: ago(180), kind: "note", by: lena, text: "Call with the owner. The bread subscription is the thing they care about most: it brings people in on weekdays, when the shops are quiet. Anything we suggest should be measured against that and not against clicks.\n\nThey don't want discounts in ads, never. A competitor did that last spring and the owner still talks about it. Photos have to come from the real shops. The next shoot is planned for the middle of January, and they would like us to be there." },
    { id: "m6", at: ago(400), kind: "app", app: "Web shop", text: "Connected. 1,472 orders since October came from ads." },
  ],
};
const pine: ClientData = {
  numbers: [{ id: "visits", label: "Visits this month", value: 48_200, change: -0.06 }, { id: "sales", label: "Sales this month", value: 61_300, format: formatCost, change: 0.024 }],
  entries: Array.from({ length: 40 }, (_, i): ClientEntry => (i % 3 ? { id: `p${i}`, at: ago(5 + i * 19), kind: "app", app: "Web shop", text: `${31 + ((i * 7) % 23)} orders, ${1 + (i % 4)} sent back.` } : { id: `p${i}`, at: ago(5 + i * 19), kind: "note", by: i % 2 ? lena : jonas, text: ["Frames are late again. Don't promote the red one.", "Winter tires sell out by themselves, no ads for them."][i % 2] })),
};

export default function Demo({ still }: { still?: boolean }) {
  const [clients, setClients] = useState(start);
  const [data, setData] = useState<Record<string, ClientData | undefined>>({ marlow, pine });
  const [said, setSaid] = useState("Nothing opened yet");
  const [works, setWorks] = useState(false);
  const wait = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
  return (
    <Stack gap={28} width={780}>
      <ClientContext
        clients={clients} data={data} me={lena} now={NOW} onOpenFile={(f) => setSaid(`Opened ${f.name}`)}
        onClientChange={(id) => { if (!data[id]) void wait(1200).then(() => setData((d) => ({ ...d, [id]: d[id] ?? { numbers: [], entries: [] } }))); }}
        onCreateClient={async (name) => { await wait(500); const made = { id: name.toLowerCase(), name }; setClients((all) => [...all, made]); setData((d) => ({ ...d, [made.id]: { numbers: [], entries: [] } })); return made; }}
        onAdd={async (id, { text, files }) => {
          await wait(900);
          // The first one fails, to see what that is like
          if (!works) { setWorks(true); throw new Error("The connection dropped."); }
          const entry: ClientEntry = { id: `${id}-${(data[id]?.entries.length ?? 0) + 1}`, at: NOW, by: lena, kind: "note", text, files: files.map((f, i) => ({ id: `${id}-f${i}`, name: f.name, bytes: f.size })) };
          setData((d) => ({ ...d, [id]: { numbers: d[id]?.numbers ?? [], entries: [...(d[id]?.entries ?? []), entry] } }));
          return { id: entry.id };
        }}
      />
      <Text muted>{said}</Text>
      <Label>Far too many entries, for reading only</Label>
      <ClientContext clients={start} defaultClient="pine" data={{ pine }} me={lena} now={NOW} max={still ? 5 : 8} />
      <Label>Loading, a new client, and one that didn't load</Label>
      <ClientContext clients={start} defaultClient="hollis" data={{}} me={lena} now={NOW} />
      <ClientContext clients={start} defaultClient="north" data={{ north: { numbers: [], entries: [] } }} me={lena} now={NOW} onAdd={() => wait(500).then(() => undefined)} />
      <ClientContext clients={start} defaultClient="hollis" data={{}} me={lena} now={NOW} error="Hollis Print couldn't be loaded." onRetry={() => setSaid("Loading Hollis Print again")} />
    </Stack>
  );
}
