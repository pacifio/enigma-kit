import { Loading, Skeleton } from "@/components/ui/skeleton-clean";
import { Row, Stack } from "../kit";

export default function Demo() {
  return (
    <Loading label="Loading runs">
      <Stack width={320} gap={12}>{[212, 164, 176].map((w) => <Row key={w} gap={10}><Skeleton width={20} height={20} radius={5} /><Skeleton line width={w} height={10} /></Row>)}</Stack>
    </Loading>
  );
}
