import { LogoMarquee } from "@/blocks/logo-marquee-clean";

// Made-up marks: put your own customers' logos here, with their permission
const mark = (d: string) => <svg viewBox="0 0 24 24" fill="currentColor"><path d={d} /></svg>;
const logos = [
  { name: "Fieldnote", svg: mark("M4 4h16v4H8v3h9v4H8v5H4z") },
  { name: "Ledgerline", svg: mark("M4 4h4v12h12v4H4z") },
  { name: "Halfmoon", svg: mark("M12 3a9 9 0 1 0 9 9 7 7 0 0 1-9-9z") },
  { name: "Quarry", svg: mark("M12 3 3 8v8l9 5 9-5V8z") },
  { name: "Tandem", svg: mark("M8 6a5 5 0 1 0 0 10A5 5 0 0 0 8 6zm8 2a5 5 0 1 0 0 10 5 5 0 0 0 0-10z") },
  { name: "Northwind", svg: mark("M5 20V4l14 16V4h-3v8L8 4v16z") },
];

export default function Demo() {
  return <div style={{ width: "100%" }}><LogoMarquee logos={logos} rows={2} speed={36} labels="beside" /></div>;
}
