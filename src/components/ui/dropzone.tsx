"use client";

import { useEffect, useId, useLayoutEffect, useRef, useState, type DragEvent, type ReactNode } from "react";
import { Cancel01Icon } from "@hugeicons/core-free-icons";
import { Announce, cx, errorText, plural, STATUS, StatusGlyph, Style, useControllable, useGlide, useNow, formatBytes, formatBytesOf } from "@/kernel";
import { Badge } from "./badge-clean";
import { Button } from "./button-clean";
import { FormField } from "./form-field-clean";
import { IconButton } from "./icon-button-clean";
import { Spinner } from "./spinner-clean";

/*
 * Dropzone – files in, and every one of them on its way in a row of its own.
 * Built for this kit from specs/components/dropzone.md.
 *
 * What can be known before the upload is said before it: the wrong type and too much weight never leave the browser.
 * After that each file goes through on its own, so one that fails stops nobody. What was hard is the edge of the
 * drop: a folder looks like a file until it is opened, the pointer "leaves" the area whenever it crosses something
 * inside it, and a time left that is honest needs a few seconds of watching first.
 */

export type DropzoneFile = {
  id: string;
  name: string;
  /** Bytes */
  size: number;
  status: "queued" | "running" | "done" | "failed";
  /** 0–1 */
  progress?: number;
  /** Why it failed, in words */
  error?: string;
  /** It never left: the wrong type or too large. Trying again would change nothing, so that isn't offered */
  refused?: boolean;
  /** Where it was in a folder that was dropped: "photos/shelf" */
  folder?: string;
  file?: File;
};

export type DropzoneProps = {
  /** Uploads one file. Report 0–1, throw to say why it failed, and stop when `signal` says so. Left out, the files are only collected */
  onUpload?: (file: File, onProgress: (share: number) => void, signal: AbortSignal) => Promise<unknown>;
  /** The rows. A running one without a file is only drawn, for uploads that happen somewhere else */
  files?: DropzoneFile[];
  defaultFiles?: DropzoneFile[];
  onChange?: (files: DropzoneFile[]) => void;
  /** Endings or types: [".pdf", "image/*"]. Everything when left out */
  accept?: string[];
  /** Bytes per file. 1 MB is 1,000,000 */
  maxSize?: number;
  maxFiles?: number;
  /** How many go up at the same time. The others wait */
  parallel?: number;
  /** Above the area */
  label?: ReactNode;
  /** In the area. Default: what is allowed */
  hint?: ReactNode;
  /** Under the area, such as "Add the contract first" */
  error?: ReactNode;
  disabled?: boolean;
  /** Epoch ms, for replays and tests. Only the time left depends on it */
  now?: number;
  className?: string;
};

export function Dropzone({
  onUpload, files: filesProp, defaultFiles = [], onChange, accept, maxSize = 25_000_000, maxFiles = 100, parallel = 3,
  label, hint, error, disabled = false, now, className,
}: DropzoneProps) {
  const uid = useId();
  const root = useRef<HTMLDivElement>(null);
  const area = useRef<HTMLButtonElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const [files, setFiles] = useControllable(filesProp, defaultFiles, onChange);
  /** How many are over the area. -1: some, the browser doesn't say how many */
  const [over, setOver] = useState<number | null>(null);
  const [reading, setReading] = useState(false);
  const [note, setNote] = useState("");
  const count = useRef(0);
  const depth = useRef(0);
  const uploads = useRef(new Map<string, AbortController>());
  const update = (id: string, next: Partial<DropzoneFile>) => setFiles((all) => all.map((f) => (f.id === id ? { ...f, ...next } : f)));

  function add(found: Found[], cut = false) {
    const room = Math.max(0, maxFiles - files.length);
    const news = found.filter(({ file }) => !files.some((f) => f.file && sameFile(f.file, file)));
    const taken = news.slice(0, room);
    const said = [
      cut || news.length > room ? `${taken.length ? `Only ${plural(taken.length, "more file")} fit` : "No more files fit"}. The limit is ${maxFiles}.` : "",
      found.length > news.length ? `${plural(found.length - news.length, "file")} ${found.length - news.length === 1 ? "was" : "were"} here already.` : "",
      found.length ? "" : "There are no files in it.",
    ];
    setNote(said.filter(Boolean).join(" "));
    if (!taken.length) return;
    setFiles((all) => [
      ...all,
      ...taken.map(({ file, folder }): DropzoneFile => {
        const why = refusal(file, accept, maxSize);
        return { id: `${uid}${(count.current += 1)}`, name: file.name, size: file.size, folder, file, status: why ? "failed" : onUpload ? "queued" : "done", ...(why ? { error: why, refused: true } : {}) };
      }),
    ]);
  }

  // Whoever waits goes up as soon as there is room
  useEffect(() => {
    if (!onUpload || disabled) return;
    for (const f of files) {
      if (uploads.current.size >= parallel) break;
      if (f.status !== "queued" || !f.file || uploads.current.has(f.id)) continue;
      const stop = new AbortController();
      uploads.current.set(f.id, stop);
      // Taken out of the list, or tried again since: whatever this one still has to say is about nothing
      const current = () => uploads.current.get(f.id) === stop;
      let last = 0;
      update(f.id, { status: "running", progress: 0, error: undefined });
      Promise.resolve()
        .then(() => onUpload(f.file!, (share) => {
          // It never goes backwards, and a hundred steps are enough for a bar
          if (!current() || !(share >= last + 0.01 || share >= 1)) return;
          last = Math.min(1, share);
          update(f.id, { progress: last });
        }, stop.signal))
        .then(() => [{ status: "done", progress: 1 } as const, true] as const, (e) => [{ status: "failed", error: errorText(e, "The upload didn't get through.") } as const, false] as const)
        .then(([next]) => {
          if (!current()) return;
          uploads.current.delete(f.id);
          update(f.id, next);
        });
    }
  }, [files]); // eslint-disable-line react-hooks/exhaustive-deps
  // Nobody is left to hear about them
  useEffect(() => {
    const running = uploads.current;
    return () => {
      for (const stop of running.values()) stop.abort();
      running.clear();
    };
  }, []);

  const again = (which: DropzoneFile[]) => setFiles((all) => all.map((f) => (which.some((w) => w.id === f.id) ? { ...f, status: "queued", error: undefined, progress: 0 } : f)));
  /** After Remove the focus goes to the next row, or back to the area */
  const goTo = useRef<string | null>(null);
  function remove(f: DropzoneFile) {
    uploads.current.get(f.id)?.abort();
    uploads.current.delete(f.id);
    const i = files.findIndex((x) => x.id === f.id);
    goTo.current = (files[i + 1] ?? files[i - 1])?.id ?? "";
    setNote("");
    setFiles((all) => all.filter((x) => x.id !== f.id));
  }
  /** Try again takes its own button away. What stays is the same row's Cancel */
  function retry(which: DropzoneFile[]) {
    goTo.current = which[0].id;
    again(which);
  }
  useLayoutEffect(() => {
    if (goTo.current === null) return;
    const row = [...(list.current?.children ?? [])].find((li) => (li as HTMLElement).dataset.glide === goTo.current);
    goTo.current = null;
    (row?.querySelector<HTMLElement>("[data-remove]") ?? area.current)?.focus({ preventScroll: true });
  });
  useGlide(list);

  /* Dragging. The area is left only when every element that was entered has been left */
  const takes = (e: DragEvent) => !disabled && e.dataTransfer.types.includes("Files");
  const drag = {
    onDragEnter: (e: DragEvent) => {
      if (!takes(e)) return;
      e.preventDefault();
      depth.current += 1;
      setOver(e.dataTransfer.items?.length || -1);
    },
    onDragOver: (e: DragEvent) => {
      if (!takes(e)) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = "copy";
    },
    onDragLeave: (e: DragEvent) => {
      if (!takes(e)) return;
      depth.current = Math.max(0, depth.current - 1);
      if (!depth.current) setOver(null);
    },
    onDrop: async (e: DragEvent) => {
      if (!takes(e)) return;
      e.preventDefault();
      depth.current = 0;
      setOver(null);
      const dropped = readDropped(e.dataTransfer, maxFiles);
      if (!(dropped instanceof Promise)) return add(dropped);
      setReading(true);
      const { found, cut } = await dropped;
      setReading(false);
      add(found, cut);
    },
  };

  const failed = files.filter((f) => f.status === "failed" && !f.refused);
  const some = (s: DropzoneFile["status"]) => files.filter((f) => f.status === s).length;
  const done = some("done");
  const summary = [
    some("running") + some("queued") ? `${done} of ${plural(files.length - files.filter((f) => f.refused).length, "file")} uploaded` : done ? `${plural(done, "file")} ${onUpload ? "uploaded" : "added"}` : "",
    failed.length ? `${failed.length} failed` : "",
    files.some((f) => f.refused) ? `${files.filter((f) => f.refused).length} not accepted` : "",
  ].filter(Boolean).join(", ");
  return (
    <div ref={root} className={cx("ds-drop", className)} data-over={over !== null || undefined} data-disabled={disabled || undefined} {...drag}>
      <Style name="dropzone">{css}</Style>
      <FormField label={label} error={error}>
        {({ labelId, "aria-describedby": message, ...control }) => (
          <div className="ds-drop__card">
            <button
              {...control} ref={area} type="button" className="ds-drop__area" disabled={disabled} onClick={() => picker.current?.click()}
              aria-labelledby={label != null ? `${labelId} ${uid}-title` : `${uid}-title`} aria-describedby={cx(`${uid}-hint`, message)}
            >
              <span className="ds-drop__sheets" aria-hidden="true"><i /><i /><i /></span>
              <span id={`${uid}-title`} className="ds-drop__title">
                {reading ? <><Spinner size={14} /> Opening the folder</> : over === null ? <>{maxFiles > 1 ? "Drop files here, or " : "Drop a file here, or "}<u>{maxFiles > 1 ? "choose them" : "choose one"}</u></> : over > 1 ? `Let go to add all ${over}` : "Let go to add it"}
              </span>
              <span id={`${uid}-hint`} className="ds-drop__hint">{hint ?? `${allowed(accept, maxSize)}${maxFiles > 1 ? " each" : ""}`}</span>
            </button>
            <input
              ref={picker} type="file" multiple={maxFiles > 1} hidden accept={accept?.join(",")} tabIndex={-1} aria-label="Choose files"
              onChange={(e) => {
                const chosen = [...(e.target.files ?? [])].map((file) => ({ file }));
                // Empty again, so the same file can be chosen twice in a row
                e.target.value = "";
                if (chosen.length) add(chosen);
              }}
            />
            {files.length > 0 && (
              <ul ref={list} className="ds-drop__list" aria-label="Files">
                {files.map((f) => <Row key={f.id} file={f} now={now} disabled={disabled} onRemove={() => remove(f)} onRetry={f.file && !f.refused ? () => retry([f]) : undefined} />)}
              </ul>
            )}
            {(note || files.length > 1) && (
              <div className="ds-drop__foot">
                <p role="status">{note || summary}</p>
                {failed.length > 1 && !disabled && failed.every((f) => f.file) && <Button size="sm" variant="secondary" onClick={() => retry(failed)}>{`Try ${failed.length} again`}</Button>}
              </div>
            )}
          </div>
        )}
      </FormField>
      <Announce>{summary}</Announce>
    </div>
  );
}

function Row({ file: f, now: nowProp, disabled, onRemove, onRetry }: { file: DropzoneFile; now?: number; disabled: boolean; onRemove: () => void; onRetry?: () => void }) {
  const live = f.status === "running";
  const share = Math.min(1, Math.max(0, f.progress ?? 0));
  const left = useTimeLeft(share, live, useNow(live, 1000, nowProp));
  const says =
    f.status === "failed" ? (f.error ?? "The upload didn't get through.")
    : live ? `${share > 0 ? formatBytesOf(f.size * share, f.size) : formatBytes(f.size)}${share >= 1 ? ", almost there" : left ? `, ${left}` : ""}`
    : f.status === "queued" ? `${formatBytes(f.size)}, waits for its turn`
    : formatBytes(f.size);
  return (
    <li data-glide={f.id} className="ds-drop__row" data-status={f.status}>
      <StatusGlyph status={f.status} title={STATUS[f.status].label} />
      <span className="ds-drop__text">
        <span className="ds-drop__name" title={f.folder ? `${f.folder}/${f.name}` : f.name}>{f.folder && <span>{f.folder}/</span>}{f.name}</span>
        <span className="ds-drop__sub">
          <Badge size="sm">{ending(f.name) || "File"}</Badge>
          <span title={f.error}>{says}</span>
        </span>
      </span>
      {f.status === "failed" && onRetry && !disabled && <Button size="sm" variant="secondary" aria-label={`Try again: ${f.name}`} onClick={onRetry}>Try again</Button>}
      {!disabled && <IconButton size="sm" icon={Cancel01Icon} data-remove="" label={`${live || f.status === "queued" ? "Cancel" : "Remove"} ${f.name}`} onClick={onRemove} />}
      {live && (
        <span className="ds-drop__bar" role="progressbar" aria-label={`Uploading ${f.name}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.floor(share * 100)}>
          <i style={{ transform: `scaleX(${share})` }} />
        </span>
      )}
    </li>
  );
}

/* ---------- Time left ---------- */

export type UploadSample = { at: number; share: number };
/** Ms until it is done, from how fast it was over the last samples. null while it is too early to say, or it stands still */
export function estimateLeft(samples: UploadSample[]): number | null {
  const a = samples[0];
  const b = samples.at(-1);
  if (!a || !b || b.at - a.at < 1500 || b.share <= a.share) return null;
  return ((1 - b.share) * (b.at - a.at)) / (b.share - a.share);
}
/** In steps coarse enough to stand still for a while */
export function sayLeft(msLeft: number | null): string {
  if (msLeft === null) return "";
  const s = msLeft / 1000;
  if (s < 5) return "a few seconds left";
  if (s < 55) return `about ${Math.ceil(s / 10) * 10} seconds left`;
  return s < 3300 ? `about ${plural(Math.max(1, Math.round(s / 60)), "minute")} left` : `about ${plural(Math.round(s / 3600), "hour")} left`;
}
function useTimeLeft(share: number, live: boolean, now: number): string {
  const seen = useRef<{ first: number | null; samples: UploadSample[] }>({ first: null, samples: [] });
  const s = seen.current;
  if (!live || (s.samples.length && share < s.samples.at(-1)!.share)) seen.current = { first: null, samples: [] };
  // The first moment the shared clock shows may be an old one, from when nobody was listening
  else if (s.first === null) s.first = now;
  else if (now !== s.first && now !== s.samples.at(-1)?.at) s.samples = [...s.samples, { at: now, share }].slice(-8);
  return sayLeft(estimateLeft(seen.current.samples));
}

/* ---------- Files ---------- */

const ending = (name: string) => (/\.([a-z0-9]{1,5})$/i.exec(name)?.[1] ?? "").toUpperCase();
const kindName = (a: string) => (a.startsWith(".") ? a.slice(1).toUpperCase() : a.endsWith("/*") ? `${a.slice(0, -2)} files` : (a.split("/")[1] ?? a).toUpperCase());
const listed = (words: string[], last: string) => (words.length < 2 ? words.join("") : `${words.slice(0, -1).join(", ")} ${last} ${words.at(-1)}`);
const allowed = (accept: string[] | undefined, maxSize: number) => `${accept?.length ? listed(accept.map(kindName), "or") : "Any file"}, up to ${formatBytes(maxSize)}`;

/** Why a file can't go up, said with what can. undefined when it can */
export function refusal(file: { name: string; size: number; type: string }, accept: string[] | undefined, maxSize: number): string | undefined {
  const name = file.name.toLowerCase();
  const fits = !accept?.length || accept.some((a) => (a.startsWith(".") ? name.endsWith(a.toLowerCase()) : a.endsWith("/*") ? file.type.startsWith(a.slice(0, -1)) : file.type === a));
  if (!fits) return `Only ${listed(accept!.map(kindName), "and")} can be added here`;
  if (file.size > maxSize) return `${formatBytes(file.size)} is too large. ${formatBytes(maxSize)} is the most`;
  return undefined;
}
const sameFile = (a: File, b: File) => a.name === b.name && a.size === b.size && a.lastModified === b.lastModified;

type Found = { file: File; folder?: string };
/**
 * What was dropped. Folders are opened, with everything under them, and leave out what the system keeps in there
 * (names that begin with a dot). Stops at `limit`. Without folders the answer is there at once.
 */
export function readDropped(data: Pick<DataTransfer, "files" | "items">, limit: number): Found[] | Promise<{ found: Found[]; cut: boolean }> {
  const plain = [...data.files].map((file) => ({ file }));
  // The browser empties the list as soon as this event is over: everything has to be taken out of it now
  const entries = [...(data.items ?? [])].map((i) => (i.kind === "file" ? i.webkitGetAsEntry?.() : null)).filter((e): e is FileSystemEntry => !!e);
  if (!entries.some((e) => e.isDirectory)) return plain;
  const found: Found[] = [];
  let cut = false;
  const walk = async (entry: FileSystemEntry, folder: string): Promise<void> => {
    if (cut) return;
    if (entry.isFile) {
      if (folder && (entry.name.startsWith(".") || entry.name === "Thumbs.db")) return;
      const file = await new Promise<File | null>((ok) => (entry as FileSystemFileEntry).file(ok, () => ok(null)));
      if (found.length >= limit) cut = true;
      else if (file) found.push(folder ? { file, folder } : { file });
      return;
    }
    const reader = (entry as FileSystemDirectoryEntry).createReader();
    // One call gives at most a hundred; an empty answer is the end
    for (;;) {
      const some = await new Promise<FileSystemEntry[]>((ok) => reader.readEntries(ok, () => ok([])));
      if (!some.length || cut) return;
      for (const e of some) await walk(e, folder ? `${folder}/${entry.name}` : entry.name);
    }
  };
  return (async () => {
    for (const e of entries) await walk(e, "");
    return { found, cut };
  })();
}

const css = `
.ds-drop { min-width: 0; font: 400 13px/20px var(--ds-font); color: var(--ds-ink); }
.ds-drop p { margin: 0; }
.ds-drop__card { container-type: inline-size; padding: 4px; border-radius: var(--ds-radius-lg); background: var(--ds-surface); box-shadow: var(--ds-shadow-card); outline: 1px solid transparent; }
/* The hint says why, so it stays readable */
.ds-drop[data-disabled] :is(.ds-drop__title, .ds-drop__sheets) { opacity: 0.55; }
.ds-drop__area {
  display: grid; justify-items: center; gap: 2px; box-sizing: border-box; width: 100%; min-width: 0; margin: 0; padding: 20px 16px; font: inherit; color: inherit; text-align: center; cursor: pointer;
  border: 1px dashed var(--ds-border-strong); border-radius: calc(var(--ds-radius-lg) - 3px); background: none; transition: background-color var(--ds-dur-1) ease, border-color var(--ds-dur-1) ease;
}
.ds-drop__area:hover:not(:disabled) { background: var(--ds-subtle); }
.ds-drop__area:focus-visible { outline: 2px solid var(--ds-focus); outline-offset: 0; }
.ds-drop__area:disabled { cursor: not-allowed; }
.ds-drop__area[aria-invalid] { border-color: color-mix(in srgb, var(--ds-red) 55%, transparent); }
.ds-drop[data-over] .ds-drop__area { border-color: var(--ds-accent); background: var(--ds-accent-soft); }
.ds-drop__title { display: flex; align-items: center; gap: 6px; font-weight: 500; }
.ds-drop__title u { text-decoration-color: var(--ds-border-strong); text-underline-offset: 3px; }
.ds-drop__title:has(u) { display: block; }
.ds-drop__hint { max-width: 100%; font-size: 12px; line-height: 16px; color: var(--ds-muted); overflow-wrap: anywhere; }

/* Three sheets that lie on each other, and fan out for what is held over them */
.ds-drop__sheets { position: relative; width: 28px; height: 36px; margin-bottom: 8px; }
.ds-drop__sheets i { position: absolute; inset: 0; border-radius: 4px; background: linear-gradient(var(--ds-border-strong) 0 0) 6px 9px / 10px 1.5px no-repeat, linear-gradient(var(--ds-border-strong) 0 0) 6px 14px / 16px 1.5px no-repeat, linear-gradient(var(--ds-border-strong) 0 0) 6px 19px / 13px 1.5px no-repeat, var(--ds-surface); box-shadow: 0 0 0 1px var(--ds-wire); transform-origin: 50% 100%; transition: transform var(--ds-dur-4) var(--ds-ease); }
.ds-drop__sheets i:nth-child(1) { transform: rotate(-4deg); }
.ds-drop__sheets i:nth-child(2) { transform: rotate(4deg); }
.ds-drop[data-over] .ds-drop__sheets i:nth-child(1) { transform: translateX(-12px) rotate(-16deg); }
.ds-drop[data-over] .ds-drop__sheets i:nth-child(2) { transform: translateX(12px) rotate(16deg); }
.ds-drop[data-over] .ds-drop__sheets i:nth-child(3) { transform: translateY(-4px); }

.ds-drop__list { position: relative; list-style: none; margin: 4px 0 0; padding: 0; max-height: 312px; overflow: hidden auto; overscroll-behavior: contain; scrollbar-width: thin; }
.ds-drop__row { position: relative; display: flex; align-items: center; gap: 10px; box-sizing: border-box; height: 48px; padding: 0 8px 0 12px; border-radius: var(--ds-radius); background: var(--ds-surface); }
.ds-drop__text { flex: 1; display: grid; min-width: 0; }
.ds-drop__name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ds-drop__name > span { color: var(--ds-muted); }
.ds-drop__sub { display: flex; align-items: center; gap: 6px; min-width: 0; height: 18px; font-size: 12px; line-height: 16px; color: var(--ds-muted); font-variant-numeric: tabular-nums; }
.ds-drop__sub > :first-child { flex: none; }
.ds-drop__sub > :last-child { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
/* Why it failed is worth a second line */
.ds-drop__row[data-status="failed"] { height: auto; min-height: 48px; padding-block: 5px; }
.ds-drop__row[data-status="failed"] .ds-drop__sub { align-items: flex-start; height: auto; min-height: 18px; }
.ds-drop__row[data-status="failed"] .ds-drop__sub > :last-child { padding-top: 1px; white-space: normal; text-wrap: pretty; overflow-wrap: anywhere; color: var(--ds-danger); }
.ds-drop__row > button { flex: none; }
.ds-drop__bar { position: absolute; inset-inline: 38px 12px; bottom: 0; height: 2px; border-radius: 1px; overflow: hidden; background: var(--ds-subtle-strong); }
.ds-drop__bar i { display: block; height: 100%; border-radius: 1px; background: var(--ds-accent); transform-origin: 0 50%; transition: transform var(--ds-dur-3) linear; }
.ds-drop__bar i:dir(rtl) { transform-origin: 100% 50%; }
.ds-drop__foot { display: flex; align-items: center; gap: 12px; min-height: 24px; margin: 4px -4px 0; padding: 8px 12px 4px; border-top: 0.5px solid var(--ds-border); font-size: 12px; line-height: 16px; color: var(--ds-muted); font-variant-numeric: tabular-nums; }
.ds-drop__foot > p { flex: 1; min-width: 0; }
@media (pointer: coarse) { .ds-drop__row { height: 56px; } }
@media (prefers-reduced-motion: reduce) { .ds-drop__sheets i, .ds-drop__bar i { transition: none; } }
`;
