"use client";

import { DragDropVerticalIcon } from "@hugeicons/core-free-icons";
import { HugeiconsIcon } from "@hugeicons/react";
import { useEffect, useLayoutEffect, useRef, useState, type ComponentPropsWithRef, type CSSProperties, type KeyboardEvent, type ReactNode, type RefObject } from "react";
import { DropdownMenu } from "../components/ui/dropdown-menu-clean";
import { errorText } from "./action";
import { useDrag, type DragState } from "./drag";
import { Announce, cx, Style } from "./ui";

/* ==================================================================================================================
 * The board, for everything whose cards move between columns. Used by agent-queue (columns only), agent-handoff and
 * delegate-board.
 *
 *   const root = useRef<HTMLDivElement>(null);
 *   const board = useBoard({ root, columns, cards, onMove });      // what is in hand, and where it would go
 *   useGlide(root, { enabled: board.held?.by !== "pointer" });     // still while dragging, so a drop glides from the pointer
 *   <BoardColumns ref={root} template="1fr 2fr">                   // one under the other below 560px
 *     <BoardColumn board={board} id="a" title="Waiting">           // the part that lights up as a target
 *       <BoardCard board={board} id={card.id}>…<BoardGrip board={board} id={card.id} /></BoardCard>
 *     </BoardColumn>
 *   </BoardColumns>
 *   <BoardVoice board={board} />
 *
 * Put a card into the column that `board.columnOf(id)` names, not the one in your data: a move that is still on its
 * way counts already, and goes back when the promise from onMove fails. A mouse drags the whole card, a finger only
 * the grip, so a list can still be scrolled. The grip is also the way without dragging: pressed it lists the places,
 * and Space picks the card up for the arrow keys.
 * ================================================================================================================ */

/** `title` is what is said: "moved to Scout" */
export type BoardPlace = { id: string; title: string };
export type BoardThing = { id: string; title: string; column: string };
export type BoardHeld = { id: string; from: string; /** Null over nothing, or over a column that can't take it */ to: string | null; by: "pointer" | "keys"; dx: number; dy: number };

export type BoardOptions = {
  /** The element around all columns, the one that has useGlide */
  root: RefObject<HTMLElement | null>;
  /** In the order the arrow keys go through them */
  columns: readonly BoardPlace[];
  cards: readonly BoardThing[];
  /** Return a promise and the card waits in its new place; a rejection puts it back and shows why. Without it nothing can be moved */
  onMove?: (id: string, column: string) => unknown;
  can?: (id: string, column: string) => boolean;
  /** What a move would lead to, "Busy until 2:20 PM". In the list of places, and read out while choosing by keyboard */
  note?: (id: string, column: string) => string | undefined;
  /** Where the focus goes when the card that had it isn't drawn any more, folded into "more" for example */
  fallback?: () => HTMLElement | null | undefined;
};

export type Board = ReturnType<typeof useBoard>;

export function useBoard({ root, columns, cards, onMove, can = () => true, note, fallback }: BoardOptions) {
  const [inHand, setHeld] = useState<BoardHeld | null>(null);
  const [sent, setSent] = useState<Readonly<Record<string, string>>>({});
  const [error, setError] = useState<{ id: string; text: string } | null>(null);
  const [said, setSaid] = useState("");
  const locked = useRef(new Set<string>());
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => void (alive.current = false);
  }, []);

  const titleOf = (id: string) => cards.find((c) => c.id === id)?.title ?? id;
  const placeOf = (id: string) => columns.find((c) => c.id === id)?.title ?? id;
  const columnOf = (id: string): string | undefined => sent[id] ?? cards.find((c) => c.id === id)?.column;
  // Somebody else moved the card in hand, or it is gone: there is nothing to hold any more
  const held = inHand && columnOf(inHand.id) === inHand.from ? inHand : null;
  if (inHand && !held) setHeld(null);
  useKeptFocus(root, fallback);

  async function move(id: string, to: string) {
    const from = columnOf(id);
    if (!onMove || from === undefined || from === to || !can(id, to) || locked.current.has(id)) return;
    locked.current.add(id);
    setError(null);
    setSaid(`${titleOf(id)} moved to ${placeOf(to)}`);
    try {
      const answer = onMove(id, to);
      if (answer && typeof (answer as PromiseLike<unknown>).then === "function") {
        setSent((s) => ({ ...s, [id]: to }));
        await answer;
      }
    } catch (e) {
      if (alive.current) setError({ id, text: errorText(e, `That didn't work. It is back in ${placeOf(from)}.`) });
    } finally {
      locked.current.delete(id);
      if (alive.current) setSent(({ [id]: _, ...rest }) => rest);
    }
  }
  const pick = (id: string, by: BoardHeld["by"]) => {
    const from = columnOf(id);
    if (!onMove || from === undefined || locked.current.has(id)) return;
    setError(null);
    setHeld({ id, from, to: by === "keys" ? from : null, by, dx: 0, dy: 0 });
    if (by === "keys") setSaid(`${titleOf(id)} picked up in ${placeOf(from)}. The arrow keys choose a place, Space drops it, Escape puts it back.`);
  };
  const drag = (id: string, { x, y, dx, dy }: DragState) => {
    const over = document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-column]");
    const to = over && root.current?.contains(over) ? over.dataset.column! : null;
    setHeld((h) => (h?.id === id ? { ...h, dx, dy, to: to !== null && (to === h.from || can(id, to)) ? to : null } : h));
  };
  const drop = () => {
    if (!held) return;
    setHeld(null);
    if (held.to !== null && held.to !== held.from) void move(held.id, held.to);
    else if (held.by === "keys") setSaid(`${titleOf(held.id)} is back in ${placeOf(held.from)}`);
  };
  const putBack = () => {
    if (!held) return;
    setHeld(null);
    setSaid(`${titleOf(held.id)} is back in ${placeOf(held.from)}`);
  };
  /** Moves the choice of a card picked up by keyboard. Columns that can't take it are passed over */
  const step = (by: number) => {
    if (!held) return;
    const open = columns.filter((c) => c.id === held.from || can(held.id, c.id));
    const at = open.findIndex((c) => c.id === held.to);
    const to = open[Math.min(open.length - 1, Math.max(0, at + by))];
    if (!to || to.id === held.to) return;
    setHeld({ ...held, to: to.id });
    const leads = to.id === held.from ? undefined : note?.(held.id, to.id);
    setSaid(`${to.title}${to.id === held.from ? ", where it is now" : leads ? `, ${leads}` : ""}`);
  };
  /** Where a card could go, without the column it is in */
  const places = (id: string) => columns.filter((c) => c.id !== columnOf(id) && can(id, c.id)).map((c) => ({ ...c, note: note?.(id, c.id) }));

  return {
    held, error, said, columnOf, titleOf, placeOf, places, move, pick, drag, drop, putBack, step, movable: !!onMove,
    /** A move of this card is still on its way */
    moving: (id: string) => id in sent,
    /** The column the card in hand would go to. Its own doesn't count */
    target: held && held.to !== held.from ? held.to : null,
    clearError: () => setError(null),
  };
}

/**
 * A card that goes to another column is a new element there, and would take the focus out of the page with it.
 * This puts it back on the same part (`data-part`) of the same card (`data-card`), or on `fallback` when the card is gone.
 * A focus that went somewhere else meanwhile is left alone. Runs after every render of the caller.
 */
export function useKeptFocus(root: RefObject<HTMLElement | null>, fallback?: () => HTMLElement | null | undefined) {
  // Read while rendering: afterwards the element is out of the page and nobody has the focus
  const at = typeof document === "undefined" ? null : document.activeElement;
  // On a server there is neither a document nor the class to compare with
  const had = at !== null && at instanceof HTMLElement && root.current?.contains(at) ? { el: at, card: at.closest<HTMLElement>("[data-card]")?.dataset.card, part: at.closest<HTMLElement>("[data-part]")?.dataset.part } : null;
  useLayoutEffect(() => {
    if (!had || had.el.isConnected || (document.activeElement && document.activeElement !== document.body)) return;
    const card = had.card === undefined ? null : root.current?.querySelector<HTMLElement>(`[data-card="${CSS.escape(had.card)}"]`);
    const part = card && ((had.part && card.querySelector<HTMLElement>(`[data-part="${CSS.escape(had.part)}"]`)) || (card.matches("button, [tabindex]") ? card : card.querySelector<HTMLElement>("[data-part]")));
    (part ?? fallback?.())?.focus({ preventScroll: true });
  });
}

/** The columns side by side, in one container for useGlide; below 560px one under the other */
export function BoardColumns({ template, className, style, children, ...rest }: ComponentPropsWithRef<"div"> & { /** grid-template-columns */ template: string }) {
  return (
    <div className="ds-columns">
      <Style name="board">{boardCss}</Style>
      <div {...rest} className={cx("ds-columns__in", className)} style={{ ...style, "--cols": template } as CSSProperties}>{children}</div>
    </div>
  );
}

/** A named region of a board. With `board` cards can be dropped anywhere on it */
export function BoardColumn({ board, id, title, count, end, className, children, ...rest }: Omit<ComponentPropsWithRef<"section">, "title"> & { board?: Board; id: string; title: string; /** Next to the title */ count?: ReactNode; /** At the end of the head */ end?: ReactNode }) {
  return (
    <section {...rest} className={cx("ds-column", className)} aria-label={title} data-column={board ? id : undefined} data-target={(board && board.target === id) || undefined}>
      <header className="ds-column__head"><h4 title={title}>{title}</h4>{count !== undefined && <span className="ds-column__count">{count}</span>}{end && <span className="ds-column__end">{end}</span>}</header>
      {children}
    </section>
  );
}

/** One card. The mouse can take it anywhere but on its buttons */
export function BoardCard({ board, id, className, children, ...rest }: Omit<ComponentPropsWithRef<"div">, "id"> & { board: Board; id: string }) {
  const { handle } = useDrag({ onStart: () => board.pick(id, "pointer"), onMove: (s) => board.drag(id, s), onEnd: (_, cancelled) => (cancelled ? board.putBack() : board.drop()) });
  const held = board.held?.id === id ? board.held : null;
  const pulled = held?.by === "pointer";
  return (
    <div
      {...rest} className={cx("ds-bcard", className)} data-card={id} data-glide={id} data-movable={board.movable || undefined} data-held={held?.by} data-moving={board.moving(id) || undefined}
      style={{ ...rest.style, ...(pulled && { transform: `translate(${held.dx}px, ${held.dy}px)` }) }}
      onPointerDown={(e) => {
        if (board.movable && e.pointerType !== "touch" && !(e.target as Element).closest("button, a, input, [popover]")) handle.onPointerDown(e);
      }}
    >
      <Style name="board">{boardCss}</Style>
      {children}
      {board.error?.id === id && <p className="ds-bcard__error" role="alert">{board.error.text}</p>}
    </div>
  );
}

/** Drags with a finger too, lists the places when pressed, and with Space picks the card up for the arrow keys */
export function BoardGrip({ board, id, menuTitle = "Move to", verb = "Move" }: { board: Board; id: string; menuTitle?: string; /** Of its name: "Move Fix the total" */ verb?: string }) {
  const { handle } = useDrag({ onStart: () => board.pick(id, "pointer"), onMove: (s) => board.drag(id, s), onEnd: (_, cancelled) => (cancelled ? board.putBack() : board.drop()) });
  if (!board.movable) return null;
  const held = board.held?.id === id && board.held.by === "keys";
  function onKeyDown(e: KeyboardEvent) {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    if (!held) {
      if (e.key !== " ") return;
      board.pick(id, "keys");
    } else {
      const rtl = getComputedStyle(e.currentTarget).direction === "rtl" ? -1 : 1;
      const by = { ArrowRight: rtl, ArrowDown: 1, ArrowLeft: -rtl, ArrowUp: -1, Home: -Infinity, End: Infinity }[e.key];
      if (by !== undefined) board.step(by);
      else if (e.key === " " || e.key === "Enter") board.drop();
      else if (e.key === "Escape") board.putBack();
      else return;
    }
    e.preventDefault();
    // The arrow keys would open the list of places
    e.stopPropagation();
  }
  return (
    <DropdownMenu
      className="ds-bgrip__menu" title={menuTitle} align="start"
      items={board.places(id).map((p) => ({ label: p.title, description: p.note, onSelect: () => void board.move(id, p.id) }))}
      trigger={({ triggerProps }) => (
        <button
          {...triggerProps} type="button" className="ds-bgrip" data-part="grip" aria-label={`${verb} ${board.titleOf(id)}`} title="Drag it, press for a list, or Space and the arrow keys"
          onPointerDown={handle.onPointerDown} style={handle.style} onKeyDown={onKeyDown}
          // Firefox clicks when Space comes up again, whatever happened when it went down
          onKeyUp={(e) => { if (e.key === " ") e.preventDefault(); }}
          onBlur={() => { if (held) board.putBack(); }}
          onClick={(e) => { if (held) board.putBack(); triggerProps.onClick(e); }}
        >
          <HugeiconsIcon icon={DragDropVerticalIcon} size={16} strokeWidth={1.8} />
        </button>
      )}
    />
  );
}

/** Says what is picked up, chosen and dropped. Once per board */
export const BoardVoice = ({ board }: { board: Board }) => <Announce wait={0}>{board.said}</Announce>;

const boardCss = `
.ds-columns { container-type: inline-size; font: 400 13px/20px var(--ds-font); color: var(--ds-ink); }
.ds-columns__in { position: relative; display: grid; grid-template-columns: var(--cols); gap: 20px; }
.ds-column { position: relative; min-width: 0; border-radius: var(--ds-radius-lg); transition: background-color var(--ds-dur-1) ease, box-shadow var(--ds-dur-1) ease; }
/* The light reaches 6px out, so it frames the cards instead of touching them */
.ds-column[data-target] { background: var(--ds-accent-soft); box-shadow: 0 0 0 6px var(--ds-accent-soft); }
.ds-column__head { display: flex; align-items: center; gap: 8px; height: 28px; margin-bottom: 4px; }
.ds-column__head h4 { min-width: 0; margin: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 13px; line-height: 20px; font-weight: 500; }
.ds-column__count { flex: none; color: var(--ds-muted); font-variant-numeric: tabular-nums; }
.ds-column__end { display: flex; align-items: center; gap: 4px; min-width: 0; margin-inline-start: auto; }
.ds-bcard { position: relative; box-sizing: border-box; min-width: 0; border-radius: var(--ds-radius-lg); background: var(--ds-surface); box-shadow: var(--ds-shadow-card); outline: 1px solid transparent; }
.ds-bcard[data-movable] { cursor: grab; user-select: none; -webkit-user-select: none; }
.ds-bcard[data-held] { z-index: 5; box-shadow: var(--ds-shadow-popover); }
/* Or the pointer would only ever be over the card itself */
.ds-bcard[data-held="pointer"] { pointer-events: none; cursor: grabbing; }
.ds-bcard[data-held="keys"] { outline: 2px solid var(--ds-focus); outline-offset: 2px; }
.ds-bcard__error { margin: 0; padding: 0 12px 10px; color: var(--ds-danger); font-size: 12px; line-height: 16px; overflow-wrap: anywhere; user-select: text; -webkit-user-select: text; }
.ds-bgrip__menu { flex: none; display: block; }
.ds-bgrip { all: unset; box-sizing: border-box; display: grid; place-items: center; width: 24px; height: 24px; border-radius: var(--ds-radius-sm); color: var(--ds-muted); cursor: grab; }
.ds-bgrip svg { display: block; }
.ds-bgrip:hover, .ds-bgrip[aria-expanded="true"] { background: var(--ds-subtle-strong); color: var(--ds-ink); }
.ds-bgrip:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: -1px; }
@media (pointer: coarse) { .ds-bgrip { width: 32px; height: 32px; } }
@container (max-width: 559px) { .ds-columns__in { grid-template-columns: minmax(0, 1fr); } }
@media (prefers-reduced-motion: reduce) { .ds-column { transition: none; } }
`;
