import { Button } from "@/components/ui/button-clean";
import { Card, CardContent, CardFooter, CardHeader } from "@/components/ui/card-clean";

export default function Demo() {
  return (
    <div style={{ width: 340, maxWidth: "100%" }}>
      <Card>
        <CardHeader title="Support triage" description="Sorts new tickets and drafts the first reply" />
        <CardContent>142 tickets this week, 96% resolved</CardContent>
        <CardFooter>Running for 2 min<Button size="sm" variant="secondary" style={{ marginInlineStart: "auto" }}>Open</Button></CardFooter>
      </Card>
    </div>
  );
}
