import { useEffect, useRef, useState } from "react";
import { VoiceSession, voiceLevels, VOICE_SLOT, type VoiceLatency, type VoiceLevels, type VoiceStatus, type VoiceTurn } from "@/components/ui/voice-session";
import { Button } from "@/components/ui/button-clean";
import { Label, Row, Stack } from "../kit";

const agent = { id: "harbor", name: "Harbor", color: "var(--ds-agent-2)" };
const parts = (hear: number, think: number, voice: number): VoiceLatency[] => [{ label: "Hears that you're done", ms: hear }, { label: "Thinks", ms: think }, { label: "Finds its voice", ms: voice }];
const SCRIPT: { speaker: "person" | "agent"; text: string; latency?: VoiceLatency[] }[] = [
  { speaker: "person", text: "Hi, my order was charged twice." },
  { speaker: "agent", text: "I'm sorry about that. I can see two charges for order 4790, both from Monday.", latency: parts(180, 260, 110) },
  { speaker: "person", text: "Right, I only pressed the button once." },
  { speaker: "agent", text: "I'll send the second one back. It takes three to five days until the money shows up in your account.", latency: parts(190, 720, 130) },
  { speaker: "person", text: "Can you make that faster?" },
  { speaker: "agent", text: "The bank decides that, but I can send you a note the moment it is on its way.", latency: parts(170, 330, 110) },
];

/** A call played from a script. Everything that a real one gets from its audio is made up here, in the same shape */
class Call {
  levels: VoiceLevels = voiceLevels();
  turns: VoiceTurn[] = [];
  status: VoiceStatus = "listening";
  t = 0;
  next = 0;
  begins = 700;
  /** Returns whether anything but the levels has changed */
  step(): boolean {
    this.t += VOICE_SLOT;
    const now = this.turns.at(-1);
    let changed = false;
    if (now && now.endedAt === undefined) {
      const spoken = Math.floor((this.t - now.at) / 58);
      const line = SCRIPT[(this.next - 1) % SCRIPT.length];
      if (spoken >= line.text.length) {
        this.turns = [...this.turns.slice(0, -1), { ...now, text: line.text, spoken: undefined, endedAt: this.t }];
        const answer = SCRIPT[this.next % SCRIPT.length];
        this.begins = this.t + (answer.latency?.reduce((sum, p) => sum + p.ms, 0) ?? 900);
        this.status = now.speaker === "person" ? "thinking" : "listening";
        changed = true;
      } else if (line.text[spoken] === " " || spoken < 3) {
        // The words of a person are only known once they are said, those of the agent before
        this.turns = [...this.turns.slice(0, -1), now.speaker === "agent" ? { ...now, spoken } : { ...now, text: line.text.slice(0, spoken) }];
        changed = true;
      }
    } else if (this.t >= this.begins) {
      const line = SCRIPT[this.next % SCRIPT.length];
      this.turns = [...this.turns, { id: `t${this.next}`, speaker: line.speaker, text: line.speaker === "agent" ? line.text : "", spoken: line.speaker === "agent" ? 0 : undefined, at: this.begins, latency: line.latency }];
      this.next++;
      this.status = line.speaker === "agent" ? "speaking" : "listening";
      changed = true;
    }
    const who = this.turns.at(-1);
    const t = this.t;
    const loud = 0.12 + 0.8 * Math.abs(Math.sin(t / 137) * Math.sin(t / 411 + 1)) * (0.55 + 0.45 * Math.sin(t / 1900));
    this.levels.push(t, who && who.endedAt === undefined ? { [who.speaker]: loud } : {});
    return changed;
  }
  bargeIn() {
    const now = this.turns.at(-1);
    if (now?.speaker !== "agent" || now.endedAt !== undefined) return;
    this.turns = [...this.turns.slice(0, -1), { ...now, interrupted: true, endedAt: this.t }];
    this.status = "listening";
    this.begins = this.t + 300;
  }
  until(is: (c: Call) => boolean) {
    for (let i = 0; i < 5000 && !is(this); i++) this.step();
    return this;
  }
}

function Live({ still }: { still?: boolean }) {
  const [call] = useState(() => new Call().until((c) => c.turns.length === 4 && (c.turns[3].spoken ?? 0) > 40));
  const [, draw] = useState(0);
  const [paused, setPaused] = useState(false);
  const [notes, setNotes] = useState(true);
  useEffect(() => {
    if (still || paused) return;
    const id = setInterval(() => call.step() && draw((n) => n + 1), VOICE_SLOT);
    return () => clearInterval(id);
  }, [call, still, paused]);
  return (
    <VoiceSession
      agent={agent} person={{ name: "Mara" }} topic="Billing support" status={call.status} turns={call.turns} levels={call.levels}
      paused={paused} onPauseChange={setPaused} onBargeIn={() => (call.bargeIn(), draw((n) => n + 1))}
      settings={[{ label: "Speak slower", onSelect: () => {} }, { label: "Keep a transcript", type: "checkbox", checked: notes, onSelect: () => setNotes(!notes) }]}
    />
  );
}

/** A call frozen at one moment */
function useMoment(is: (c: Call) => boolean, then?: (c: Call) => void) {
  const made = useRef<Call | null>(null);
  if (!made.current) {
    made.current = new Call().until(is);
    then?.(made.current);
  }
  return made.current;
}
const quiet = voiceLevels();
const many: VoiceTurn[] = Array.from({ length: 120 }, (_, i) => ({ ...SCRIPT[i % 6], id: `m${i}`, at: i * 5000, endedAt: (i + 1) * 5000 - (SCRIPT[(i + 1) % 6].latency?.reduce((sum, p) => sum + p.ms, 0) ?? 700) }));

export default function Demo({ still }: { still?: boolean }) {
  const cut = useMoment((c) => c.turns.length === 2 && (c.turns[1].spoken ?? 0) > 30, (c) => (c.bargeIn(), c.until((d) => d.turns.length === 3 && d.t > d.turns[2].at + 900)));
  const wait = useMoment((c) => c.status === "thinking" && c.t > (c.turns.at(-1)!.endedAt ?? 0) + 380);
  // Escape belongs to whoever speaks, so in the gallery this one only starts when asked
  const [talks, setTalks] = useState(!!still);
  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 380px), 1fr))", gap: 32, alignItems: "start", width: 800, maxWidth: "100%" }}>
      <div style={{ gridColumn: "1 / -1", minWidth: 0 }}><Live still={still} /></div>
      <Stack gap={8}><Label>Somebody barged in</Label><VoiceSession agent={agent} person={{ name: "Mara" }} status={cut.status} turns={cut.turns} levels={cut.levels} onPauseChange={() => {}} onBargeIn={() => {}} /></Stack>
      <Stack gap={8}><Label>Thinking, 400ms so far</Label><VoiceSession agent={agent} person={{ name: "Mara" }} status={wait.status} turns={wait.turns} levels={wait.levels} onPauseChange={() => {}} onBargeIn={() => {}} /></Stack>
      <Stack gap={8}><Label>Connecting, and something is in the way</Label><VoiceSession agent={agent} status="connecting" turns={[]} levels={quiet} note="Your microphone is off. Turn it on in the browser and the call goes on." /></Stack>
      <Stack gap={8}>
        <Label>Barging in doesn't get through</Label>
        <VoiceSession agent={{ id: "x", name: "Kundenstammdatenabgleich", color: "var(--ds-agent-5)" }} person={{ name: "Maximiliane von Hohenlohe" }} topic="Everything about the old shop" status={talks ? "speaking" : "listening"} turns={[{ id: "a", speaker: "agent", at: 0, spoken: 52, text: "Welcome to the Rechnungspositionszusammenfassung for every customer who was moved over from the old shop. Please listen to all of the nine options before you say anything." }]} onBargeIn={async () => { await new Promise((r) => setTimeout(r, 500)); throw new Error("The connection is too weak right now. The agent is still speaking."); }} />
        {!still && <Row><Button size="sm" variant="secondary" onClick={() => setTalks(!talks)}>{talks ? "Let it listen" : "Let it speak"}</Button></Row>}
      </Stack>
      <Stack gap={8} style={{ gridColumn: "1 / -1" }}><Label>Over, after 120 turns</Label><VoiceSession agent={agent} person={{ name: "Mara" }} topic="Billing support" status="ended" turns={many} /></Stack>
    </div>
  );
}
