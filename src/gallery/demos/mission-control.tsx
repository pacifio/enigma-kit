import { MissionControl } from "@/blocks/mission-control";
import { Label, Stack } from "../kit";
import { crowd, NINE, NOW, one, useMorning } from "./mission-timeline";

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const none = { startedAt: NINE, agents: [], spans: [] };

export default function Demo({ still }: { still?: boolean }) {
  return (
    <Stack width={1120} gap={36}>
      <MissionControl {...useMorning(still)} />
      <Stack><Label>Only what needs somebody</Label><MissionControl {...useMorning(true)} defaultFilter="you" /></Stack>
      <Stack><Label>Forty agents, long names, an answer that doesn't arrive. One is marked</Label><MissionControl title="Prices" run={crowd} now={NOW} defaultSelected="w1" onDecide={() => wait(500).then(() => { throw new Error("The run was stopped in the meantime."); })} /></Stack>
      <Stack><Label>One agent</Label><MissionControl run={one} now={NOW} since={NINE + 1_600_000} /></Stack>
      <Stack><Label>Loading, failed, and nothing yet</Label><MissionControl run={none} now={NOW} loading /><MissionControl run={none} now={0} error="The agents couldn't be loaded." onReload={() => {}} /><MissionControl run={none} now={0} /></Stack>
    </Stack>
  );
}
