import { useEffect, useState } from "react";
import { AgentQueue, type AgentQueueProps, type QueueWorker, type RateLimit, type WorkJob } from "@/components/ui/agent-queue";
import { Label, Stack } from "../kit";

const START = Date.now();
const S = 1000;
const team: QueueWorker[] = Array.from({ length: 8 }, (_, i) => ({ id: `runner-${i + 1}`, name: `Runner ${i + 1}`, color: `var(--ds-agent-${i + 1})` }));
const NAMES = ["Summarize ticket 4821", "Embed 240 help pages", "Draft a reply about a late delivery", "Sort 38 new tickets", "Check refund 4790", "Translate the returns page", "Tag product photos", "Compare two contracts"];

/** What a day looks like at `at`: a job every few seconds, three runners, and a limit in between. The same every time */
function history(at: number, runners = 3, limits: RateLimit[] = []): WorkJob[] {
  const freeAt = Array<number>(runners).fill(at - 150 * S);
  return Array.from({ length: 34 }, (_, i): WorkJob => {
    const enqueuedAt = at - 150 * S + i * 4.4 * S + (i % 3) * 700;
    const slot = freeAt.indexOf(Math.min(...freeAt));
    let startedAt = Math.max(enqueuedAt, freeAt[slot]) + 200;
    for (const l of limits) if (startedAt >= l.from && startedAt < l.until) startedAt = l.until;
    const length = (9 + ((i * 7) % 9)) * S;
    freeAt[slot] = startedAt + length;
    const job = { id: `j${i}`, name: NAMES[i % NAMES.length], enqueuedAt, estimate: length, detail: i % 8 === 1 ? "Only the pages that changed since Monday." : undefined };
    if (startedAt > at) return { ...job, status: "queued", urgent: i === 31, attempt: i === 30 ? 2 : 1 };
    const worker = team[slot].id;
    if (startedAt + length > at) return { ...job, status: "running", startedAt, worker };
    const bad = i % 11 === 6;
    return { ...job, status: bad ? "failed" : "done", startedAt, endedAt: startedAt + length, worker, error: bad ? "The help desk didn't answer for 30 seconds" : undefined };
  });
}

/** Four times as fast as real work. Slots can be added and taken away, and jobs moved, cancelled and tried again */
function Live() {
  const [now, setNow] = useState(START);
  const [count, setCount] = useState(3);
  const [paused, setPaused] = useState(false);
  const [limits] = useState<RateLimit[]>([{ from: START - 70 * S, until: START - 46 * S }, { from: START + 40 * S, until: START + 64 * S }]);
  const [state, setState] = useState(() => ({ jobs: history(START, 3, limits), next: 34, done: 212, failed: 3 }));
  useEffect(() => {
    const id = setInterval(() => setNow((n) => n + S), 250);
    return () => clearInterval(id);
  }, []);
  useEffect(() => {
    setState((s) => {
      let { next, done, failed } = s;
      const blocked = limits.some((l) => l.from <= now && now < l.until);
      const jobs = s.jobs.filter((j) => j.endedAt === undefined || j.endedAt > now - 130 * S).map((j): WorkJob => {
        if (j.status !== "running" || blocked || now - j.startedAt! < j.estimate!) return j;
        const bad = Number(j.id.slice(1)) % 13 === 4 && j.attempt !== 2;
        if (bad) failed++;
        else done++;
        return { ...j, status: bad ? "failed" : "done", endedAt: now, error: bad ? "The help desk didn't answer for 30 seconds" : undefined };
      });
      if ((now / S) % 5 < 1) {
        jobs.push({ id: `j${next}`, name: NAMES[next % NAMES.length], status: "queued", enqueuedAt: now, estimate: (9 + ((next * 7) % 11)) * S, urgent: next % 9 === 0 });
        next++;
      }
      if (!paused && !blocked) {
        const line = jobs.filter((j) => j.status === "queued").sort((a, b) => Number(!!b.urgent) - Number(!!a.urgent) || a.enqueuedAt - b.enqueuedAt);
        for (const w of team.slice(0, count)) {
          if (!line.length || jobs.some((j) => j.status === "running" && j.worker === w.id)) continue;
          const job = line.shift()!;
          jobs[jobs.indexOf(job)] = { ...job, status: "running", startedAt: now, worker: w.id };
        }
      }
      return { jobs, next, done, failed };
    });
  }, [now, count, paused, limits]);
  const change = (id: string, to: (j: WorkJob) => WorkJob | null) => setState((s) => ({ ...s, jobs: s.jobs.flatMap((j) => (j.id === id ? (to(j) ?? []) : j)) }));
  return (
    <AgentQueue
      title="Support jobs" jobs={state.jobs} workers={team.slice(0, count)} now={now} rateLimits={limits} overload={10} totals={{ done: state.done, failed: state.failed }}
      paused={paused} onPausedChange={setPaused} onSlotsChange={setCount}
      onPromote={(id) => change(id, (j) => ({ ...j, urgent: true, enqueuedAt: Math.min(...state.jobs.filter((x) => x.status === "queued").map((x) => x.enqueuedAt)) - 1 }))}
      onCancel={(id) => change(id, () => null)}
      onRetry={(id) => change(id, (j) => ({ ...j, status: "queued", enqueuedAt: now, startedAt: undefined, endedAt: undefined, worker: undefined, error: undefined, attempt: (j.attempt ?? 1) + 1 }))}
    />
  );
}

const past = [{ from: START - 70 * S, until: START - 46 * S }];
const now24 = { from: START - 12 * S, until: START + 24 * S };
/** The provider closed while all three ran, and the third runner was taken away since */
const blocked = history(START, 3).filter((j) => j.status !== "running").map((j): WorkJob => (j.enqueuedAt > START - 40 * S ? { ...j, status: "queued", startedAt: undefined, endedAt: undefined, worker: undefined, error: undefined } : j)).concat(
  [0, 1, 2].map((i): WorkJob => ({ id: `b${i}`, name: NAMES[i + 3], status: "running", enqueuedAt: START - 60 * S, startedAt: START - (19 - i * 3) * S, estimate: (24 + i * 9) * S, worker: team[i].id })));
const wired: Partial<AgentQueueProps> = { onPausedChange: () => {}, onSlotsChange: () => {}, onPromote: () => {}, onCancel: () => {}, onRetry: () => {} };
const long: WorkJob[] = [
  ...history(START, 3).filter((j) => j.status !== "queued").map((j, i) => (i % 9 === 8 ? { ...j, name: "Rechnungspositionszusammenfassung for every customer of the old shop" } : j)),
  ...Array.from({ length: 214 }, (_, i): WorkJob => ({ id: `l${i}`, name: i ? NAMES[i % NAMES.length] : "Rechnungspositionszusammenfassung for every customer of the old shop", status: "queued", enqueuedAt: START - 110 * S + i * 480, urgent: !i })),
];

/** Three slots become two after the first render, so the name of the third is known */
function Closing() {
  const [count, setCount] = useState(3);
  useEffect(() => setCount(2), []);
  return <AgentQueue jobs={blocked} workers={team.slice(0, count)} now={START} rateLimits={[now24]} overload={8} {...wired} />;
}

export default function Demo({ still }: { still?: boolean }) {
  return (
    <Stack gap={40} width={800}>
      {still ? <AgentQueue title="Support jobs" jobs={history(START, 3, past)} workers={team.slice(0, 3)} now={START} rateLimits={past} overload={10} totals={{ done: 212, failed: 3 }} {...wired} /> : <Live />}
      <div><Label>Rate limited, and one slot closes after its job</Label><Closing /></div>
      <div><Label>Far too many, and paused</Label><AgentQueue jobs={long} workers={team.slice(0, 4)} now={START} paused overload={40} totals={{ done: 18_204, failed: 61 }} {...wired} /></div>
      <div><Label>One job</Label><AgentQueue jobs={[{ id: "one", name: NAMES[0], status: "running", enqueuedAt: START - 5 * S, startedAt: START - 4 * S, worker: "runner-1" }]} workers={team.slice(0, 1)} now={START} /></div>
      <div><Label>Nothing to do</Label><AgentQueue jobs={[]} workers={team.slice(0, 2)} now={START} /></div>
      <div><Label>On its way</Label><AgentQueue jobs={[]} workers={[]} now={START} loading /></div>
    </Stack>
  );
}
