import { useEffect } from "react";
import { Button } from "@/components/ui/button-clean";
import { toast, Toaster, type ToasterProps } from "@/components/ui/toaster";
import { Label, Row, Stack } from "../kit";

const wait = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));
let saved = 0;

/** A piece of a page with its own stack, so several can stand side by side. An app has one <Toaster /> and no box */
const Box = ({ height, ...props }: { height: number } & ToasterProps) => (
  <div style={{ position: "relative", height, borderRadius: 10, background: "var(--ds-subtle)" }}>
    <Toaster inline duration={4000} {...props} />
  </div>
);

export default function Demo() {
  useEffect(() => {
    const stay = { duration: Infinity };
    // Fixed ids: running this twice changes the same toasts instead of adding more
    toast("Release note saved", { ...stay, toaster: "stack", id: "s1" });
    toast.info("Tester started the cart suite", { ...stay, toaster: "stack", id: "s2" });
    toast.success("Checkout fix merged", { ...stay, toaster: "stack", id: "s3", description: "#482 is on main. Eleven customers get their cent back." });
    toast("Old draft removed", { ...stay, toaster: "open", id: "o0" });
    toast("Release note moved to trash", { toaster: "open", id: "o1", action: { label: "Undo", onClick: () => {} } });
    toast.loading("Running 48 tests", { toaster: "open", id: "o2", description: "The cart suite, second try" });
    toast.error("The note could not be sent", { toaster: "open", id: "o3", description: "The mail server refused the address accounting-and-receivables@example.com. Check it and send the note again." });
    return () => ["s1", "s2", "s3", "o0", "o1", "o2", "o3"].forEach((id) => toast.dismiss(id));
  }, []);
  const at = { toaster: "live" };
  return (
    <Stack width={560} gap={24}>
      <div>
        <Label>Try it: the time waits while you point at the stack</Label>
        <Row>
          <Button variant="secondary" onClick={() => toast.success("Draft saved", { ...at, description: `Version ${++saved}, all changes kept` })}>Save</Button>
          <Button variant="secondary" onClick={() => toast("Note moved to trash", { ...at, action: { label: "Undo", onClick: () => wait(700) } })}>Delete</Button>
          <Button variant="secondary" onClick={() => void toast.promise(wait(1800), { loading: { title: "Uploading the report", description: "march.pdf" }, success: { title: "Report uploaded", description: "Shared with 4 people" }, error: "Upload failed" }, at)}>Upload</Button>
          <Button variant="secondary" onClick={() => void toast.promise(wait(1200).then(() => Promise.reject(new Error("The file is larger than 20 MB."))), { loading: "Uploading the video", success: "Video uploaded", error: (e) => ({ title: "Upload failed", description: (e as Error).message }) }, at).catch(() => {})}>Fail</Button>
        </Row>
        <div style={{ height: 8 }} />
        <Box id="live" height={210} />
      </div>
      <div><Label>Closed: the newest in front, two more behind</Label><Box id="stack" hotkey={null} position="bottom-center" height={148} /></div>
      <div><Label>Open, as under the pointer or with F8</Label><Box id="open" hotkey={null} position="top-center" expand height={310} /></div>
    </Stack>
  );
}
