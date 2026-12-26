import { TraceWaterfall } from "@/components/ui/trace-waterfall";
import { useSampleRun } from "../sample-run";

export default function Demo({ still }: { still?: boolean }) {
  const { run, now } = useSampleRun({ from: 66_000, play: !still });
  return <div style={{ width: 760, maxWidth: "100%" }}><TraceWaterfall run={run} now={now} defaultOpenId="t1" onRetry={() => {}} /></div>;
}
