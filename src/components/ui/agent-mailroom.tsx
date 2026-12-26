"use client";

import { useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { Mail01Icon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { agentColor, AgentMark, Announce, boxStep, cx, DIAGRAM_FROM, DiagramHead, formatAgo, formatCount, Hidden, listed, NODE_GAP, NODE_INDENT, NodeCard, NodeDetails, NodeMore, StatusGlyph, StatusTag, Style, useControllable, useGlide, useNodeBoxes, useNow, usePassed, useReducedMotion, useRowActions, useSize, Wires, type Agent, type Fact, type RunStatus, type WireLink } from "@/kernel";
import { Button } from "./button-clean";
import { Skeleton } from "./skeleton-clean";

/*
 * Agent Mailroom – incoming mail that sorts itself: the inbox on top, the agent that reads it in the middle, the teams
 * as columns below, and a column of your own for what it wasn't sure about.
 * Built for this kit from specs/components/agent-mailroom.md.
 *
 * Mail comes in bursts and people can follow one card at a time. So what is shown runs behind the data: whatever was
 * sorted lines up, a light runs to the team, its card follows, then the next one goes. A line that gets too long is let
 * through at once, or the picture would tell old news. What a person sends goes right away, and what someone is reading
 * stays where it is until they close it.
 */

export type MailroomMail = {
  id: string;
  subject: string;
  /** Who wrote it */
  from: string;
  /** Where it came in: "Chat", "Tickets" */
  source?: string;
  /** 16px */
  icon?: ReactNode;
  /** Epoch ms */
  at?: number;
  /** new: in the inbox · reading: the dispatcher has it · routed: went to `to` · unsure: waits for you */
  state: "new" | "reading" | "routed" | "unsure";
  /** Id of a team, or of an agent in one */
  to?: string;
  /** For an unsure one: ids of teams, the likeliest first. Two are shown on the card, every team in its details */
  guesses?: string[];
  /** Why it went there, or what it isn't sure about: "Refund or bug?" */
  why?: string;
  /** The message, shown when it is opened */
  body?: string;
};
export type MailroomTeam = {
  id: string;
  name: string;
  agents?: Pick<Agent, "id" | "name" | "color">[];
  /** What it had before the mail given here */
  count?: number;
};

export type AgentMailroomProps = {
  /** All of it with its current state, oldest first */
  mail: MailroomMail[];
  teams: MailroomTeam[];
  /** Its status is only needed when it doesn't sort: paused, failed, stopped */
  dispatcher?: Pick<Agent, "id" | "name" | "color" | "model"> & { status?: RunStatus };
  /** Shows the guesses as buttons. Then hand in the mail as routed. Return a promise and the button waits for it */
  onSend?: (mailId: string, teamId: string) => void | Promise<unknown>;
  /** Cards shown at once in the inbox, for you, and per team */
  limit?: number;
  title?: string;
  /** The mail whose details are open */
  open?: string | null;
  defaultOpen?: string | null;
  onOpenChange?: (mailId: string | null) => void;
  /** For stories and tests */
  now?: number;
  loading?: boolean;
  className?: string;
};

const INBOX = "inbox";
const YOU = "you";
const column = (teamId: string) => `team ${teamId}`;
/** The light has this long before the card follows */
const BEAT = 300;
/** So many may wait in line. What came before them takes its place at once */
const LINE = 20;

const teamOf = (teams: MailroomTeam[], to?: string) => teams.find((t) => t.id === to) ?? teams.find((t) => t.agents?.some((a) => a.id === to));

/** Where a mail belongs. One sent to a team that isn't here waits for you: nobody else would ever see it */
export function placeOf(mail: MailroomMail, teams: MailroomTeam[]): string {
  if (mail.state === "new" || mail.state === "reading") return INBOX;
  const team = mail.state === "routed" ? teamOf(teams, mail.to) : undefined;
  return team ? column(team.id) : YOU;
}

/**
 * From where the cards are to where they belong. Out of the inbox they go one by one: those are the `line`. Everything
 * else changes at once. What is new always starts in the inbox, also when it was sorted before it got here. The order
 * of `places` is the order in which the cards got there. `places` comes back as it is when nothing changes
 */
export function lineUp(places: ReadonlyMap<string, string>, wanted: ReadonlyMap<string, string>, { held, most = LINE }: { held?: string | null; most?: number } = {}): { places: ReadonlyMap<string, string>; line: string[] } {
  const next = new Map([...places].filter(([id]) => wanted.has(id)));
  let changed = next.size < places.size;
  const move = (id: string, to: string) => {
    next.delete(id);
    next.set(id, to);
    changed = true;
  };
  const line: string[] = [];
  for (const [id, to] of wanted) {
    if (!next.has(id)) move(id, INBOX);
    if (next.get(id) === to || id === held) continue;
    if (next.get(id) === INBOX) line.push(id);
    else move(id, to);
  }
  for (const id of line.splice(0, Math.max(0, line.length - most))) move(id, wanted.get(id)!);
  return { places: changed ? next : places, line };
}

const BONES = ["a", "b", "c"];
const icon = <HugeiconsIcon icon={Mail01Icon} size={16} strokeWidth={1.8} />;
const once = <T extends { id: string }>(list: T[]) => list.filter((x, i) => list.findIndex((y) => y.id === x.id) === i);

export function AgentMailroom({ mail: given, teams: givenTeams, dispatcher = { id: "dispatcher", name: "Dispatcher" }, onSend, limit = 3, title = "Mailroom", open: openProp, defaultOpen = null, onOpenChange, now: nowProp, loading, className }: AgentMailroomProps) {
  const root = useRef<HTMLElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const canvas = useRef<HTMLDivElement>(null);
  const { width } = useSize(root);
  const still = useReducedMotion();
  const now = useNow(given.some((m) => m.at !== undefined), 60_000, nowProp);
  const [openId, setOpen] = useControllable<string | null>(openProp, defaultOpen, onOpenChange);
  const [openTeam, setOpenTeam] = useState<string | null>(null);
  const [focused, setFocused] = useState<string | null>(null);
  const [all, setAll] = useState<string[]>([]);
  const { busy, errors, run } = useRowActions();

  const bones = !!loading && !given.length;
  const mail = once(given);
  const teams = bones && !givenTeams.length ? BONES.map((id): MailroomTeam => ({ id, name: "" })) : once(givenTeams);

  /* ---- Who is where: one step behind the data, and one card at a time ---- */
  const wanted = new Map(mail.map((m) => [m.id, placeOf(m, teams)]));
  const [places, setPlaces] = useState<ReadonlyMap<string, string>>(wanted);
  const [empty, setEmpty] = useState(bones);
  const [sent, setSent] = useState<{ id: string; to: string }[]>([]);
  const plan = lineUp(empty && !bones ? wanted : places, wanted, { held: openId, most: still ? 0 : LINE });
  const moving = plan.line[0];
  if (empty && !bones) setEmpty(false);
  if (plan.places !== places) setPlaces(plan.places);
  const follow = (id: string) => {
    const next = new Map(plan.places);
    next.delete(id);
    setPlaces(next.set(id, wanted.get(id)!));
    setSent([...sent.slice(-2), { id, to: wanted.get(id)! }]);
  };
  const at = (place: string) => [...plan.places].filter(([, p]) => p === place).flatMap(([id]) => mail.find((m) => m.id === id) ?? []);

  // The front of the inbox is next to the dispatcher: who is on the way, then who is being read, then the oldest
  const rank = (m: MailroomMail) => (plan.line.includes(m.id) ? 0 : m.state === "reading" ? 1 : 2);
  const inbox = at(INBOX).sort((a, b) => rank(a) - rank(b) || mail.indexOf(a) - mail.indexOf(b));
  const yours = at(YOU).sort((a, b) => mail.indexOf(a) - mail.indexOf(b));
  const cut = (list: MailroomMail[], place: string) => (all.includes(place) || list.length <= limit + 1 ? list : list.slice(0, limit));
  const [inboxShown, yoursShown] = [cut(inbox, INBOX), cut(yours, YOU)];
  // It keeps the height it once had, or the whole picture would go up and down with it
  const rows = Math.max(1, inboxShown.length);
  const [tall, setTall] = useState(rows);
  if (rows > tall) setTall(rows);

  const fits = width >= Math.max(DIAGRAM_FROM, 168 + teams.length * (132 + NODE_GAP));
  const wide = fits && teams.length > 0;
  useGlide(canvas, { enabled: wide });

  /* ---- Wires ---- */
  const [boxes] = useNodeBoxes(canvas, `${wide}|${bones}|${inboxShown.map((m) => m.id).join("\n")}|${teams.map((t) => `${t.id} ${at(column(t.id)).slice(0, limit).map((m) => m.id).join()}`).join("\n")}|${yoursShown.map((m) => m.id).join("\n")}`);
  const goes = moving === undefined ? undefined : wanted.get(moving);
  const links: WireLink[] = [
    { id: INBOX, from: INBOX, to: "dispatcher", active: moving !== undefined },
    { id: YOU, from: "dispatcher", to: YOU, active: goes === YOU, status: yours.length ? "waiting" : "done" },
    ...teams.map((t): WireLink => ({ id: column(t.id), from: "dispatcher", to: column(t.id), active: goes === column(t.id) })),
  ];
  const lights = [...sent, ...(moving !== undefined ? [{ id: moving, to: goes! }] : [])].map((l) => ({ id: `${l.id} ${l.to}`, through: [INBOX, "dispatcher", l.to] }));

  /* ---- Keyboard: all cards are one stop. Buttons on them are stops of their own ---- */
  const node = (id: string) => canvas.current?.querySelector<HTMLElement>(`[data-node="${CSS.escape(id)}"]`) ?? null;
  const target = (id: string) => { const el = node(id); return el?.matches("button") ? el : el?.querySelector<HTMLElement>("button") ?? null; };
  const mailNode = (m: { id: string }) => `mail ${m.id}`;
  const order = bones ? [] : [...[...inboxShown].reverse(), ...yoursShown].map(mailNode).concat(teams.flatMap((t) => [column(t.id), ...at(column(t.id)).reverse().slice(0, limit).map(mailNode)]));
  const stop = focused && order.includes(focused) ? focused : yoursShown[0] ? mailNode(yoursShown[0]) : order[0];
  function onKeyDown(e: KeyboardEvent, id: string) {
    if (e.altKey || e.ctrlKey || e.metaKey || !/^(Arrow|Home$|End$)/.test(e.key)) return;
    e.preventDefault();
    const i = order.indexOf(id);
    const to = wide ? boxStep(e.key, id, order, boxes) : { ArrowDown: order[i + 1], ArrowUp: order[i - 1], Home: order[0], End: order[order.length - 1] }[e.key];
    if (to) target(to)?.focus();
  }
  // A card that moves on takes its button with it: the focus goes along, or to your next one after you sent it
  const held = useRef<string | null>(null);
  const gone = useRef<{ id: string; index: number } | null>(null);
  useLayoutEffect(() => {
    const id = held.current;
    if (!id || (document.activeElement && document.activeElement !== document.body)) return;
    const [mailId, sending] = [id.slice("mail ".length), gone.current?.id === id];
    const now = plan.places.get(mailId);
    // On its way: the button is only switched off
    if (sending && now === YOU && busy[mailId]) return;
    const next = sending && now !== YOU ? yoursShown[Math.min(gone.current!.index, yoursShown.length - 1)] : undefined;
    held.current = gone.current = null;
    ((sending && now !== YOU ? next && target(mailNode(next)) : target(id) ?? (now ? target(now) : null)) ?? heading.current)?.focus();
  });
  const keep = (id: string) => ({
    onFocus: () => { setFocused(id); held.current = id; },
    onBlur: () => { held.current = null; },
  });
  const card = (id: string, isOpen: boolean, press: () => void) => ({
    tabIndex: id === stop ? 0 : -1, "aria-haspopup": "dialog" as const, "aria-expanded": isOpen, onKeyDown: (e: KeyboardEvent) => onKeyDown(e, id), onClick: press,
  });

  /* ---- Sending ---- */
  const pressed = useRef(-Infinity);
  const send = (m: MailroomMail, teamId: string, time: number) => {
    // The next card moves up under the pointer: the second half of a double click must not send that one
    if (time - pressed.current < 400) return;
    pressed.current = time;
    gone.current = { id: mailNode(m), index: yoursShown.indexOf(m) };
    void run(m.id, teamId, () => onSend!(m.id, teamId), { fallback: "It couldn't be sent. It still waits for you.", done: () => { if (openId === m.id) setOpen(null); } });
  };
  const sendButton = (m: MailroomMail, t: MailroomTeam) => (
    <Button key={t.id} size="sm" variant="secondary" loading={busy[m.id] === t.id} disabled={!!busy[m.id] && busy[m.id] !== t.id} aria-label={`Send “${m.subject}” to ${t.name}`} onClick={(e) => send(m, t.id, e.timeStamp)}>{t.name}</Button>
  );
  const guesses = (m: MailroomMail) => once((m.guesses ?? []).flatMap((id) => teamOf(teams, id) ?? [])).slice(0, 2);

  /* ---- Words ---- */
  const nameOf = (place: string) => teams.find((t) => column(t.id) === place)?.name ?? "you";
  const agents = teams.flatMap((t) => t.agents ?? []);
  const agentOf = (m: MailroomMail) => agents.find((a) => a.id === m.to);
  const total = (t: MailroomTeam) => (t.count ?? 0) + at(column(t.id)).length;
  const reading = inbox.find((m) => m.state === "reading");
  const latest = sent[sent.length - 1];
  const quote = (id?: string) => `“${mail.find((m) => m.id === id)?.subject}”`;
  const idle = dispatcher.status !== undefined && !["running", "done", "queued"].includes(dispatcher.status);
  const does = idle ? (inbox.length ? `${inbox.length} ${inbox.length === 1 ? "waits" : "wait"} until it goes on` : "Nothing waits")
    : moving !== undefined ? (goes === YOU ? `Asking you about ${quote(moving)}` : `Sending ${quote(moving)} to ${nameOf(goes!)}`)
    : reading ? `Reading ${quote(reading.id)}` : latest && plan.places.has(latest.id) ? (latest.to === YOU ? `Asked you about ${quote(latest.id)}` : `Sent ${quote(latest.id)} to ${nameOf(latest.to)}`) : "Waits for mail";
  const need = yours.length ? `${yours.length} ${yours.length === 1 ? "needs" : "need"} you` : "";
  const sorted = teams.reduce((n, t) => n + total(t), 0);
  const summary = [sorted ? `${formatCount(sorted)} sorted` : "", need].filter(Boolean).join(", ");
  const said = [inbox.length ? `${inbox.length} in the inbox` : "Inbox empty", summary].filter(Boolean).join(", ");
  const ago = (m: MailroomMail) => (m.at === undefined ? undefined : formatAgo(m.at, now));

  const toggle = (id: string) => { setOpenTeam(null); setOpen(openId === id ? null : id); };
  const more = (list: MailroomMail[], shown: MailroomMail[], place: string) => list.length > shown.length && <NodeMore className="ds-mailroom__more" onClick={() => { setAll([...all, place]); target(mailNode(shown[shown.length - 1]))?.focus(); }}>{`${list.length - shown.length} more`}</NodeMore>;
  const waiting = (m: MailroomMail) => (
    <li key={m.id} data-glide={m.id} {...keep(mailNode(m))}>
      <NodeCard node={mailNode(m)} open={openId === m.id} className="ds-mailroom__ask" name={<button type="button" className="ds-mailroom__open" title={m.subject} {...card(mailNode(m), openId === m.id, () => toggle(m.id))}>{m.subject}</button>}
        line={m.state === "routed" ? `Meant for ${m.to ? `“${m.to}”` : "a team"}, which isn't here` : m.why ?? `From ${m.from}`}>
        {onSend && <div className="ds-node__actions">{guesses(m).map((t) => sendButton(m, t))}{!guesses(m).length && <Button size="sm" variant="secondary" aria-label={`Choose a team for “${m.subject}”`} onClick={() => toggle(m.id)}>Choose a team</Button>}</div>}
        {errors[m.id] && openId !== m.id && <span className="ds-node__error" role="alert">{errors[m.id].text}</span>}
      </NodeCard>
    </li>
  );
  const bone = (id: string, w: number) => <li key={id}><NodeCard node={`mail ${id}`} name={<Skeleton line="20px" width={w} height={10} />} line={<Skeleton line="16px" width={w - 24} height={8} />} /></li>;

  const current = mail.find((m) => m.id === openId);
  const place = current && plan.places.get(current.id);
  const team = teams.find((t) => t.id === openTeam);
  const facts = (m: MailroomMail): Fact[] => {
    const to = teamOf(teams, m.to);
    return [
      { label: "Where", value: m.state === "new" ? "In the inbox" : m.state === "reading" ? `${dispatcher.name} reads it` : m.state === "unsure" || !to ? "Waits for you" : [to.name, agentOf(m)?.name].filter(Boolean).join(", ") },
      ...(m.why ? [{ label: m.state === "unsure" ? "Unsure" : "Why", value: m.why }] : []),
      ...(ago(m) ? [{ label: "Came", value: ago(m) === "now" ? "Just now" : `${ago(m)} ago` }] : []),
    ];
  };

  return (
    <section className={cx("ds-mailroom", className)} ref={root} aria-label={title} aria-busy={loading || undefined}>
      <Style name="agent-mailroom">{css}</Style>
      <DiagramHead title={title} summary={bones ? "" : summary} headingRef={heading} />
      {!bones && !mail.length && !sorted ? <p className="ds-diagram__none">No mail yet. {dispatcher.name} reads what comes in and sends it to {teams.length ? listed(teams.map((t) => t.name)) : "your teams, as soon as there are some"}.</p> : (
        <div className="ds-mailroom__canvas" ref={canvas} data-wide={wide || undefined}>
          {wide && <Wires boxes={boxes} links={links} lights={lights} glide />}
          <div className="ds-mailroom__inbox" style={wide ? { minHeight: tall * 48 - 8 + (inbox.length > inboxShown.length ? 36 : 0) } : undefined}>
            {more(inbox, inboxShown, INBOX)}
            <ul aria-label={bones ? undefined : "Inbox"} data-node={INBOX}>
              {bones ? BONES.slice(0, 2).map((b) => <li key={b}><NodeCard node={`in ${b}`} lead={<Skeleton width={16} height={16} radius={4} />} name={<Skeleton line="20px" width={172} height={10} />} /></li>) : [...inboxShown].reverse().map((m) => (
                <li key={m.id} data-glide={m.id} {...keep(mailNode(m))}>
                  <NodeCard as="button" node={mailNode(m)} open={openId === m.id} {...card(mailNode(m), openId === m.id, () => toggle(m.id))} lead={m.icon ?? icon} name={m.subject} aside={m.from}
                    end={m.state === "reading" && !idle ? <StatusGlyph status="running" title="Being read" /> : <span className="ds-mailroom__ago">{ago(m)}</span>} />
                </li>
              ))}
              {!bones && !inbox.length && <li className="ds-mailroom__none">Inbox empty</li>}
            </ul>
          </div>
          <div className="ds-mailroom__agent" data-glide="dispatcher">
            {bones ? <NodeCard node="dispatcher" lead={<Skeleton width={16} height={16} radius={4} />} name={<Skeleton line="20px" width={84} height={10} />} line={<Skeleton line="16px" width={150} height={8} />} />
              : <NodeCard node="dispatcher" lead={<AgentMark id={dispatcher.id} color={dispatcher.color} working={!idle && (moving !== undefined || !!reading)} />} name={dispatcher.name} aside={dispatcher.model} end={idle ? <StatusTag status={dispatcher.status!} /> : undefined} line={does} />}
          </div>
          <div className="ds-mailroom__columns" style={wide ? { gridTemplateColumns: `minmax(152px, 1.2fr) repeat(${teams.length}, minmax(0, 1fr))` } : undefined}>
            <div className="ds-mailroom__column">
              <div data-glide={YOU}>{bones ? <NodeCard node={YOU} lead={<Skeleton width={16} height={16} radius={4} />} name={<Skeleton line="20px" width={40} height={10} />} /> : <NodeCard node={YOU} lead={<AgentMark id="you" person />} name="You" end={yours.length > 0 && <StatusTag status="waiting" />} />}</div>
              {yours.length > 0 ? <ul aria-label="Needs you">{yoursShown.map(waiting)}</ul> : !bones && <p className="ds-mailroom__none">Nothing to decide</p>}
              {more(yours, yoursShown, YOU)}
            </div>
            {teams.map((t) => {
              const id = column(t.id);
              const latestFirst = at(id).reverse();
              if (bones) return <div className="ds-mailroom__column" key={t.id}><NodeCard node={id} name={<Skeleton line="20px" width={64} height={10} />} /><ul>{bone(`${t.id} 1`, 96)}{bone(`${t.id} 2`, 80)}</ul></div>;
              return (
                <div className="ds-mailroom__column" key={t.id}>
                  <div data-glide={id} {...keep(id)}>
                    <NodeCard as="button" node={id} open={openTeam === t.id} {...card(id, openTeam === t.id, () => { setOpen(null); setOpenTeam(openTeam === t.id ? null : t.id); })} name={t.name} end={<span className="ds-mailroom__count">{formatCount(total(t))}<Hidden> sorted here</Hidden></span>} />
                  </div>
                  {latestFirst.length > 0 ? (
                    <ul aria-label={`Latest for ${t.name}`}>
                      {latestFirst.slice(0, limit).map((m) => {
                        const who = agentOf(m);
                        return (
                          <li key={m.id} data-glide={m.id} {...keep(mailNode(m))}>
                            <NodeCard as="button" node={mailNode(m)} open={openId === m.id} {...card(mailNode(m), openId === m.id, () => toggle(m.id))} name={m.subject} line={m.from}
                              end={who && <span className="ds-mailroom__who" title={who.name}><AgentMark id={who.id} name={`Taken by ${who.name}`} color={who.color ?? agentColor(agents.indexOf(who))} /></span>} />
                          </li>
                        );
                      })}
                    </ul>
                  ) : wide && <p className="ds-mailroom__none">{t.count ? "Nothing new" : "Nothing yet"}</p>}
                </div>
              );
            })}
          </div>
        </div>
      )}
      <NodeDetails title={current?.subject ?? ""} note={current && [current.from, current.source].filter(Boolean).join(", ")} width={300} open={!!current} onClose={() => setOpen(null)} rows={current && facts(current)}
        anchor={{ get current() { return current ? node(mailNode(current)) ?? node(place ?? INBOX) : null; } }}>
        {current?.body && <p className="ds-mailroom__body" tabIndex={0} role="group" aria-label="Message">{current.body}</p>}
        {current && place === YOU && onSend && teams.length > 0 && (
          <div className="ds-mailroom__send">
            <p>Send to</p>
            <div className="ds-node__actions">{once([...guesses(current), ...teams]).map((t) => sendButton(current, t))}</div>
            {errors[current.id] && <span className="ds-node__error" role="alert">{errors[current.id].text}</span>}
          </div>
        )}
      </NodeDetails>
      <NodeDetails title={team?.name ?? ""} note={team?.agents?.length ? listed(team.agents.map((a) => a.name)) : undefined} width={300} open={!!team} onClose={() => setOpenTeam(null)} anchor={{ get current() { return team ? node(column(team.id)) : null; } }}>
        {team && (at(column(team.id)).length ? (
          <ul className="ds-mailroom__list" aria-label="Latest first">
            {at(column(team.id)).reverse().map((m) => <li key={m.id}><button type="button" onClick={() => toggle(m.id)}><span title={m.subject}>{m.subject}</span><em title={m.from}>{m.from}</em></button></li>)}
          </ul>
        ) : <p className="ds-mailroom__none">{team.count ? "Nothing new" : "Nothing yet"}</p>)}
      </NodeDetails>
      <Announce>{bones ? "" : said}</Announce>
      {moving !== undefined && <Beat key={moving} onPassed={() => follow(moving)} />}
    </section>
  );
}

/** Waits until the light has run. A part of its own, so that its clock doesn't draw all the cards again with every tick */
function Beat({ onPassed }: { onPassed: () => void }) {
  const passed = usePassed("light", BEAT);
  const done = useRef(false);
  useLayoutEffect(() => {
    if (!passed || done.current) return;
    done.current = true;
    onPassed();
  });
  return null;
}

const css = `
.ds-mailroom { font: 400 13px/20px var(--ds-font); color: var(--ds-ink); min-width: 0; }
.ds-mailroom__canvas { position: relative; display: grid; grid-template-columns: minmax(0, 1fr); gap: 12px; }
.ds-mailroom__canvas[data-wide] { gap: 36px; }
/* Over the wires: a light runs through behind the dispatcher */
.ds-mailroom__canvas > :not(.ds-wires) { position: relative; }
.ds-mailroom ul { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: minmax(0, 1fr); gap: 8px; }
.ds-mailroom li, .ds-mailroom__column { min-width: 0; }
.ds-mailroom__inbox { display: flex; flex-direction: column; justify-content: flex-end; min-width: 0; }
.ds-mailroom__canvas[data-wide] > .ds-mailroom__inbox, .ds-mailroom__canvas[data-wide] > .ds-mailroom__agent { width: 100%; max-width: 380px; margin-inline: auto; }
/* One line, whatever it does, so nothing below it has to move */
.ds-mailroom__agent .ds-node__line { display: block; white-space: nowrap; text-overflow: ellipsis; }
.ds-mailroom__columns { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 200px), 1fr)); gap: 24px ${NODE_GAP}px; align-items: start; min-width: 0; }
.ds-mailroom__canvas[data-wide] > .ds-mailroom__columns { gap: ${NODE_GAP}px; }
.ds-mailroom__column > ul { margin-top: 8px; }
.ds-mailroom__canvas:not([data-wide]) .ds-mailroom__column > ul, .ds-mailroom__canvas:not([data-wide]) .ds-mailroom__column > p { margin-inline-start: ${NODE_INDENT}px; }
.ds-mailroom__column li .ds-node__line { display: block; white-space: nowrap; text-overflow: ellipsis; }
.ds-mailroom__column .ds-mailroom__ask .ds-node__line { display: -webkit-box; white-space: normal; }
.ds-mailroom__ago, .ds-mailroom__count { color: var(--ds-muted); font-size: 12px; line-height: 20px; font-variant-numeric: tabular-nums; }
.ds-mailroom__who { display: flex; }
.ds-mailroom__none { margin: 0; padding: 10px 12px; color: var(--ds-muted); font-size: 12px; line-height: 20px; }
.ds-mailroom__inbox .ds-mailroom__none { text-align: center; }
.ds-mailroom__inbox > .ds-mailroom__more { margin: 0 auto 8px; }
/* The whole card opens it, its buttons lie on top */
.ds-mailroom .ds-mailroom__ask { position: relative; cursor: pointer; }
.ds-mailroom__ask:hover { background: linear-gradient(var(--ds-subtle), var(--ds-subtle)), var(--ds-surface); }
.ds-mailroom__open { all: unset; display: block; width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; cursor: pointer; }
.ds-mailroom__open::after { content: ""; position: absolute; inset: 0; border-radius: var(--ds-radius-lg); }
.ds-mailroom__open:focus-visible::after { outline: 2px solid var(--ds-focus); outline-offset: 2px; }
.ds-mailroom__ask .ds-node__actions { position: relative; z-index: 1; width: fit-content; max-width: 100%; }
.ds-mailroom .ds-node__actions > button { min-width: 0; max-width: 100%; }
.ds-mailroom__body { margin: 0; padding-top: 12px; border-top: 1px solid var(--ds-border); max-height: 200px; overflow-y: auto; white-space: pre-wrap; overflow-wrap: anywhere; }
.ds-mailroom__body:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: 2px; }
.ds-mailroom__send > p { margin: 0; color: var(--ds-muted); font-size: 12px; line-height: 16px; }
.ds-mailroom .ds-mailroom__list { gap: 0; margin: 0 -8px; max-height: 240px; overflow-y: auto; }
.ds-mailroom__list button { all: unset; box-sizing: border-box; display: flex; align-items: center; gap: 8px; width: 100%; height: 28px; padding: 0 8px; border-radius: var(--ds-radius); font-size: 12px; line-height: 16px; cursor: pointer; }
.ds-mailroom__list button:hover { background: var(--ds-subtle); }
.ds-mailroom__list button:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: -2px; }
.ds-mailroom__list span, .ds-mailroom__list em { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-mailroom__list em { flex: 0 1000 auto; margin-inline-start: auto; font-style: normal; color: var(--ds-muted); }
`;
