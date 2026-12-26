import { ModelFit, type FitMachine, type FitModel } from "@/components/ui/model-fit";
import { Stack } from "../kit";

const Laptop = () => <svg width={16} height={16} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={1.4} strokeLinejoin="round" strokeLinecap="round" aria-hidden="true"><path d="M3 3.5h10v7H3zM1.5 12.5h13" /></svg>;
const machine: FitMachine = { name: "Work laptop", detail: "12 cores", total: 36, free: 28, icon: <Laptop /> };
const models: FitModel[] = [
  { id: "a", name: "Pocket", params: 3, context: "8K" },
  { id: "b", name: "Coder", params: 7, context: "32K" },
  { id: "c", name: "Reader", params: 14, context: "128K" },
  { id: "d", name: "Allround", params: 24, context: "32K" },
  { id: "e", name: "Allround Plus", params: 40, context: "128K" },
  { id: "f", name: "Thinker", params: 70, context: "128K" },
];

export default function Demo() {
  return (
    <Stack width={720}>
      <ModelFit machine={machine} models={models} defaultQuant="q5" />
      <ModelFit machine={{ name: "Server in the basement", detail: "2 graphics cards", total: 48, free: 44 }} models={models.map((m) => ({ ...m, sizes: { q4: m.params * 0.62 + 0.9, q8: m.params * 1.09 + 1.1 } }))} quants={[{ id: "q4", label: "Q4", bits: 4 }, { id: "q8", label: "Q8", bits: 8 }]} defaultQuant="q8" />
      <ModelFit machine={{ name: "Gemeinschaftsrechner der Vertragsabteilung im dritten Stock, Fensterseite", detail: "older than it looks", total: 16, free: 9.5 }} models={Array.from({ length: 260 }, (_, i) => ({ id: `m${i}`, name: i === 1 ? "Mehrsprachiges Grundlagenmodell für Vertragsprüfung" : `Experiment ${i + 1}`, params: [1.5, 8, 16, 18, 34, NaN][i % 6], context: i % 2 ? "32K" : undefined }))} visibleRows={6} />
      <ModelFit machine={machine} models={models.slice(1, 2)} />
      <ModelFit machine={machine} models={[]} />
      <ModelFit machine={machine} models={[]} loading />
    </Stack>
  );
}
