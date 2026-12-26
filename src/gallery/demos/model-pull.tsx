import { useEffect, useState } from "react";
import { ModelPull, type PullLayer, type PullPhase } from "@/components/ui/model-pull";
import { Button } from "@/components/ui/button-clean";
import { Row, Stack, Text } from "../kit";

const Chip = () => <svg width={16} height={16} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={1.4} strokeLinejoin="round" aria-hidden="true"><path d="M4.5 4.5h7v7h-7zM6 2v2.5M10 2v2.5M6 11.5V14M10 11.5V14M2 6h2.5M2 10h2.5M11.5 6H14M11.5 10H14" /></svg>;
const files: PullLayer[] = [
  { id: "w1", label: "Weights", part: "1 of 2", digest: "sha256:60e05f2100071479", size: 2.4e9, done: 0 },
  { id: "w2", label: "Weights", part: "2 of 2", digest: "sha256:a4b8c1d97fe20c11", size: 2.3e9, done: 0 },
  { id: "tok", label: "Tokenizer", digest: "sha256:0f1ab2c4418d", size: 7e6, done: 0 },
  { id: "tpl", label: "Template", digest: "sha256:c7e94a12b0fe", size: 1600, done: 0 },
];
const TOTAL = files.reduce((n, l) => n + l.size, 0);
/** Two at a time, the small ones first */
const fill = (bytes: number): PullLayer[] => {
  const rest = Math.max(0, bytes - files[2].size - files[3].size);
  const b = Math.min(files[1].size, rest * 0.42);
  return files.map((l, i) => ({ ...l, done: i > 1 ? Math.min(l.size, bytes) : i ? b + Math.max(0, rest - b - files[0].size) : Math.min(files[0].size, rest - b) }));
};

/** What a downloader reports, made up: it stumbles once at 40% */
function useDownload() {
  const [state, set] = useState<{ phase: PullPhase; bytes: number; tick: number; checked: number; loaded: number; broke: boolean }>({ phase: "pulling", bytes: 0, tick: 0, checked: 0, loaded: 0, broke: false });
  const moving = state.phase === "pulling" || state.phase === "verifying" || state.phase === "loading";
  useEffect(() => {
    if (!moving) return;
    const id = setInterval(() => set((s) => {
      if (s.phase === "pulling") {
        const bytes = Math.min(TOTAL, s.bytes + TOTAL * 0.0065 * (1 + 0.6 * Math.sin(s.tick * 1.7)));
        if (!s.broke && bytes > TOTAL * 0.4) return { ...s, bytes, phase: "failed", broke: true };
        return { ...s, bytes, tick: s.tick + 1, phase: bytes >= TOTAL ? "verifying" : "pulling" };
      }
      if (s.phase === "verifying") return s.checked >= 4 ? { ...s, phase: "loading" } : { ...s, checked: s.checked + 0.2 };
      return s.loaded >= 1 ? { ...s, phase: "ready" } : { ...s, loaded: s.loaded + 0.05 };
    }), 200);
    return () => clearInterval(id);
  }, [moving]);
  const layers = fill(state.bytes).map((l, i): PullLayer => (state.phase === "verifying" ? { ...l, status: i < Math.floor(state.checked) ? "checked" : i === Math.floor(state.checked) ? "checking" : undefined } : l));
  return { ...state, layers, resume: () => set((s) => ({ ...s, phase: "pulling" })), again: () => set({ phase: "pulling", bytes: 0, tick: 0, checked: 0, loaded: 0, broke: false }) };
}
function Live() {
  const d = useDownload();
  return (
    <>
      <ModelPull model={{ name: "Coder 7B", detail: "Q4", icon: <Chip /> }} layers={d.layers} phase={d.phase} loaded={d.loaded} error="The connection was lost." onResume={d.resume} onRun={() => {}} />
      <Row><Button size="sm" variant="secondary" onClick={d.again}>Download again</Button><Text muted>It breaks off at 40%. Resume goes on from there.</Text></Row>
    </>
  );
}

export default function Demo({ still }: { still?: boolean }) {
  const model = { name: "Coder 7B", detail: "Q4", icon: <Chip /> };
  const full = files.map((l) => ({ ...l, done: l.size }));
  return (
    <Stack width={720}>
      {still ? <ModelPull model={model} layers={fill(1.9e9)} phase="pulling" speed={48e6} /> : <Live />}
      <ModelPull model={model} layers={fill(1.9e9)} phase="failed" error="The connection was lost." onResume={() => {}} />
      <ModelPull model={model} layers={full.map((l, i) => ({ ...l, status: i < 2 ? "checked" : i === 2 ? "checking" : undefined }))} phase="verifying" />
      <ModelPull model={model} layers={full} phase="loading" loaded={0.62} />
      <ModelPull model={model} layers={full} phase="ready" onRun={() => new Promise((_, no) => setTimeout(() => no(new Error("There is not enough free memory.")), 1200))} />
      <ModelPull model={{ name: "Mehrsprachiges Grundlagenmodell für Vertragsprüfung und Übersetzung 70B", detail: "Q8, instruct", icon: <Chip /> }} phase="pulling" speed={48e6} layers={Array.from({ length: 24 }, (_, i) => ({ id: `s${i}`, label: "Weights", part: `${i + 1} of 24`, size: 3.1e9, done: i < 9 ? 3.1e9 : i < 11 ? 1.2e9 : 0 }))} />
      <ModelPull model={model} layers={[]} phase="pulling" loading />
      <ModelPull model={model} layers={[]} phase="pulling" />
    </Stack>
  );
}
