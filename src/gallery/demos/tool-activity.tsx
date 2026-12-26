import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button-clean";
import { ToolActivity, type ActivityDay, type ActivityTool } from "@/components/ui/tool-activity";
import { addDays } from "@/kernel";
import { Stack, Text } from "../kit";

const last = "2026-12-22";
const tools: ActivityTool[] = [{ id: "search", name: "search_code" }, { id: "read", name: "read_file" }, { id: "edit", name: "edit_file" }, { id: "test", name: "run_tests" }, { id: "pr", name: "open_pull_request" }];
const usual: Record<string, number> = { search: 24, read: 38, edit: 12, test: 7, pr: 1 };
/** `n` days up to today. Weekends are quiet, one day got out of hand, and one was never recorded */
const days = (n: number, more: number): ActivityDay[] =>
  Array.from({ length: n }, (_, i): ActivityDay => {
    const back = n - 1 - i;
    const quiet = [2, 3].includes(back % 7) ? 0.1 : 1;
    return { day: addDays(last, -back), counts: Object.fromEntries(Object.entries(usual).map(([id, u], k) => [id, back === 0 ? Math.round(u * 0.4) + (id === "read" ? more : 0) : back === 8 && id === "read" ? 412 : Math.floor(u * quiet * (((i * 7 + k * 5) % 9) / 6))])) };
  }).filter((d) => d.day !== addDays(last, -5));
const names = ["search_code", "read_file", "edit_file", "run_tests", "open_pull_request", "send_email", "list_branches", "read_calendar", "look_up_every_customer_that_was_charged_twice", "translate", "draw_chart", "query_database", "resize_image", "post_message"];
const half = { display: "grid", gap: 16, gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))", alignItems: "start" };

export default function Demo({ still }: { still?: boolean }) {
  const [more, setMore] = useState(0);
  const [failed, setFailed] = useState(true);
  const [said, setSaid] = useState("Arrow keys walk through the days and tools. Dec 17 wasn't recorded.");
  useEffect(() => {
    if (still) return;
    const id = setInterval(() => setMore((n) => n + 1), 2000);
    return () => clearInterval(id);
  }, [still]);
  return (
    <Stack width={720}>
      <ToolActivity title="Tools of Coder" tools={tools} days={days(21, more)} action={<Button size="sm" variant="secondary" onClick={() => setSaid("Opened the calls of Coder.")}>All calls</Button>} />
      <Text muted>{said}</Text>
      <div style={half}>
        <ToolActivity title="Fourteen tools in ninety days" max={6} tools={names.map((n) => ({ id: n, name: n }))} days={Array.from({ length: 90 }, (_, i) => ({ day: addDays(last, i - 89), counts: Object.fromEntries(names.map((n, k) => [n, ((i * 5 + k * 3) % 11) * ((k * 5) % 14)])) }))} />
        <ToolActivity title="Tools of Writer" tools={[{ id: "send", name: "send_email" }]} days={[{ day: last, counts: { send: 1 } }]} />
        <ToolActivity title="Tools of Archivist" tools={[]} days={[]} />
        <ToolActivity title="Tools of Tester" tools={[]} days={[]} loading />
        <ToolActivity title="Tools of Scout" tools={failed ? [] : tools} days={failed ? [] : days(14, 0)} error={failed ? "The calls couldn't be loaded." : undefined} onRetry={() => setFailed(false)} />
      </div>
    </Stack>
  );
}
