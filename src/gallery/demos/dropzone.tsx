import { Dropzone, type DropzoneFile } from "@/components/ui/dropzone";
import { Stack } from "../kit";

const file = (name: string, size: number) => new File([new Uint8Array(size)], name);
/** Takes a few seconds, and breaks off for the statement until it is tried again */
let broken = true;
async function upload(f: File, onProgress: (share: number) => void, signal: AbortSignal) {
  for (let p = 0; p < 1; p += 0.04) {
    await new Promise((r) => setTimeout(r, 260));
    if (signal.aborted) return;
    if (p > 0.4 && broken && f.name.includes("statement")) {
      broken = false;
      throw new Error("The connection broke off");
    }
    onProgress(p);
  }
}
const uploading: DropzoneFile[] = [
  { id: "a", name: "shelf-north.jpg", size: 2_400_000, status: "done", folder: "photos" },
  { id: "b", name: "contract-harbor-bakery.pdf", size: 8_400_000, status: "running", progress: 0.37 },
  { id: "c", name: "statement-november.pdf", size: 640_000, status: "failed", progress: 0.4, error: "The connection broke off", file: file("statement-november.pdf", 640) },
  { id: "d", name: "Abrechnungsunterlagen der Rechtsschutzversicherungsgesellschaft 2026.pdf", size: 12_000_000, status: "queued" },
  { id: "e", name: "walkthrough.mov", size: 480_000_000, status: "failed", refused: true, error: "Only PDF, PNG and JPG can be added here" },
];
const many: DropzoneFile[] = Array.from({ length: 40 }, (_, i) => ({ id: `m${i}`, name: `receipt-${String(i + 1).padStart(3, "0")}.pdf`, size: 90_000 + i * 7_000, status: i === 2 || i === 5 ? "failed" : "done", ...(i === 2 || i === 5 ? { error: "The server didn't answer", file: file(`receipt-${i}.pdf`, 9) } : {}) }));

export default function Demo({ still }: { still?: boolean }) {
  // In a still picture nothing moves; otherwise what was under way starts from the front
  const started = still ? uploading : uploading.map((f) => (f.status === "running" || f.status === "queued" ? { ...f, status: "queued" as const, file: file(f.name, 9) } : f));
  return (
    <div style={{ width: 720, maxWidth: "100%", display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 320px), 1fr))", alignItems: "start", gap: 24 }}>
      <Stack gap={24}>
        <Dropzone label="Attachments" accept={[".pdf", ".png", ".jpg"]} defaultFiles={started} onUpload={upload} />
        <Dropzone label="Signed contract" accept={[".pdf"]} maxFiles={1} onUpload={upload} error="Add the contract, or the order can't start" />
      </Stack>
      <Stack gap={24}>
        <Dropzone label="Receipts for March" onUpload={upload} defaultFiles={many} />
        <Dropzone label="Knowledge base" disabled hint="Only an admin can add files here" onUpload={upload} />
      </Stack>
    </div>
  );
}
