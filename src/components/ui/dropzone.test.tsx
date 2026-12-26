// @vitest-environment jsdom
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { formatBytes } from "@/kernel";
import { Dropzone, estimateLeft, readDropped, refusal, sayLeft, type DropzoneFile } from "./dropzone";

const file = (name: string, size = 10, type = "") => {
  const f = new File(["x"], name, { type, lastModified: 1 });
  Object.defineProperty(f, "size", { value: size });
  return f;
};
const area = () => screen.getByRole("button", { name: /Drop|Let go|Opening/ });
const rows = () => within(screen.getByRole("list", { name: "Files" })).getAllByRole("listitem");
const row = (name: string) => rows().find((r) => r.textContent!.includes(name))!;
const drop = (files: File[], items?: unknown[]) => fireEvent.drop(area(), { dataTransfer: { types: ["Files"], files, items } });
/** What a browser hands out for a folder: entries that answer later, at most two at a time */
const entry = (e: File | [string, (File | [string, unknown[]])[]]): unknown => {
  if (e instanceof File) return { isFile: true, isDirectory: false, name: e.name, file: (ok: (f: File) => void) => ok(e) };
  const rest = e[1].map((x) => entry(x as File));
  return { isFile: false, isDirectory: true, name: e[0], createReader: () => ({ readEntries: (ok: (e: unknown[]) => void) => setTimeout(() => ok(rest.splice(0, 2))) }) };
};
const item = (e: Parameters<typeof entry>[0]) => ({ kind: "file", webkitGetAsEntry: () => entry(e) });
/** Uploads that are answered by hand */
function uploader() {
  const calls: { name: string; progress: (n: number) => void; ok: () => void; fail: (e: Error) => void; signal: AbortSignal }[] = [];
  const onUpload = vi.fn((f: File, progress: (n: number) => void, signal: AbortSignal) => new Promise<void>((ok, fail) => void calls.push({ name: f.name, progress, ok, fail, signal })));
  return { onUpload, calls, of: (name: string) => calls.findLast((c) => c.name === name)! };
}

describe("before the upload", () => {
  it("knows the wrong type by its ending or its kind, and what is too large", () => {
    expect(refusal(file("a.PDF"), [".pdf"], 100)).toBeUndefined();
    expect(refusal(file("a.png", 10, "image/png"), ["image/*"], 100)).toBeUndefined();
    expect(refusal(file("a.mov"), [".pdf", ".png"], 100)).toBe("Only PDF and PNG can be added here");
    expect(refusal(file("a.pdf", 48_000_000), undefined, 25_000_000)).toBe("48 MB is too large. 25 MB is the most");
  });
  it("counts sizes in thousands", () => {
    expect([0, 999, 480_000, 999_600, 8_400_000, 1_200_000_000].map(formatBytes)).toEqual(["0 bytes", "999 bytes", "480 KB", "1 MB", "8.4 MB", "1.2 GB"]);
  });
  it("says a time left only once it has watched for a while, and roughly", () => {
    expect(estimateLeft([{ at: 0, share: 0 }, { at: 1000, share: 0.1 }])).toBeNull();
    expect(estimateLeft([{ at: 0, share: 0.1 }, { at: 4000, share: 0.3 }])).toBeCloseTo(14_000);
    expect(estimateLeft([{ at: 0, share: 0.3 }, { at: 4000, share: 0.3 }])).toBeNull();
    expect([2000, 14_000, 57_000, 130_000, 7_300_000].map(sayLeft)).toEqual(["a few seconds left", "about 20 seconds left", "about 1 minute left", "about 2 minutes left", "about 2 hours left"]);
  });
});

describe("Dropzone", () => {
  it("opens a dropped folder with everything under it, and leaves out what the system keeps there", async () => {
    vi.useFakeTimers();
    const onChange = vi.fn();
    render(<Dropzone onChange={onChange} />);
    drop([file("photos")], [item(["photos", [file(".DS_Store"), file("a.jpg"), file("b.jpg"), ["shelf", [file("c.jpg")]]]]), item(file("note.txt"))]);
    expect(area().textContent).toContain("Opening the folder");
    await act(() => vi.advanceTimersByTimeAsync(100));
    vi.useRealTimers();
    expect((onChange.mock.lastCall![0] as DropzoneFile[]).map((f) => [f.folder, f.name])).toEqual([["photos", "a.jpg"], ["photos", "b.jpg"], ["photos/shelf", "c.jpg"], [undefined, "note.txt"]]);
  });

  it("says so when the folder is empty or holds too much", async () => {
    vi.useFakeTimers();
    render(<Dropzone maxFiles={2} />);
    drop([], [item(["empty", []])]);
    await act(() => vi.advanceTimersByTimeAsync(100));
    expect(screen.getByText("There are no files in it.")).toBeTruthy();
    drop([], [item(["many", [file("1"), file("2"), file("3"), file("4"), file("5")]])]);
    await act(() => vi.advanceTimersByTimeAsync(100));
    vi.useRealTimers();
    expect(rows()).toHaveLength(2);
    expect(screen.getByText("Only 2 more files fit. The limit is 2.")).toBeTruthy();
    const huge = await readDropped({ files: [] as unknown as FileList, items: [item(["f", [file("1"), file("2"), file("3")]])] as unknown as DataTransferItemList }, 1);
    expect(huge).toMatchObject({ cut: true, found: [{ folder: "f" }] });
  });

  it("sends only what failed again, one row or all of them", async () => {
    const { onUpload, of } = uploader();
    render(<Dropzone onUpload={onUpload} accept={[".pdf"]} />);
    drop([file("a.pdf"), file("b.pdf"), file("c.pdf"), file("film.mov")]);
    expect(onUpload).toHaveBeenCalledTimes(0);
    await act(async () => {});
    expect(onUpload).toHaveBeenCalledTimes(3);
    await act(async () => (of("a.pdf").ok(), of("b.pdf").fail(new Error("The server is full.")), of("c.pdf").fail(new Error("Offline."))));
    expect(row("b.pdf").textContent).toContain("The server is full.");
    // The wrong type can't be tried again
    expect(within(row("film.mov")).queryByRole("button", { name: /Try again/ })).toBeNull();
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Try 2 again" })));
    expect(onUpload.mock.calls.slice(3).map(([f]) => f.name)).toEqual(["b.pdf", "c.pdf"]);
    await act(async () => (of("b.pdf").ok(), of("c.pdf").fail(new Error("Offline."))));
    const again = screen.getByRole("button", { name: "Try again: c.pdf" });
    again.focus();
    await act(async () => fireEvent.click(again));
    expect(onUpload.mock.calls.slice(5).map(([f]) => f.name)).toEqual(["c.pdf"]);
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Cancel c.pdf" }));
  });

  it("sends a few at a time, and a failure lets the next one through", async () => {
    const { onUpload, of } = uploader();
    render(<Dropzone onUpload={onUpload} parallel={2} />);
    await act(async () => void drop([file("a"), file("b"), file("c")]));
    expect(onUpload).toHaveBeenCalledTimes(2);
    expect(row("c").textContent).toContain("waits for its turn");
    await act(async () => of("a").fail(new Error("Offline.")));
    expect(onUpload.mock.lastCall![0].name).toBe("c");
    expect(within(row("b")).getByRole("progressbar")).toBeTruthy();
  });

  it("shows how far a file is and never goes back; what is cancelled stops and has nothing more to say", async () => {
    const { onUpload, of } = uploader();
    const onChange = vi.fn();
    render(<Dropzone onUpload={onUpload} onChange={onChange} />);
    await act(async () => void drop([file("a.pdf", 8_000_000), file("b.pdf")]));
    act(() => of("a.pdf").progress(0.5));
    act(() => of("a.pdf").progress(0.2));
    expect(within(row("a.pdf")).getByRole("progressbar").getAttribute("aria-valuenow")).toBe("50");
    expect(row("a.pdf").textContent).toContain("4.0 of 8 MB");
    fireEvent.click(screen.getByRole("button", { name: "Cancel a.pdf" }));
    expect(of("a.pdf").signal.aborted).toBe(true);
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Cancel b.pdf" }));
    const calls = onChange.mock.calls.length;
    await act(async () => (of("a.pdf").progress(0.9), of("a.pdf").ok()));
    expect(onChange).toHaveBeenCalledTimes(calls);
    fireEvent.click(screen.getByRole("button", { name: "Cancel b.pdf" }));
    expect(document.activeElement).toBe(area());
  });

  it("stays lit while the pointer crosses what is inside, and ignores text that is dragged", () => {
    render(<Dropzone />);
    const over = { dataTransfer: { types: ["Files"], items: [{}, {}, {}] } };
    fireEvent.dragEnter(area(), { dataTransfer: { types: ["text/plain"], items: [{}] } });
    expect(area().textContent).toContain("Drop files here");
    fireEvent.dragEnter(area(), over);
    fireEvent.dragEnter(screen.getByText(/Let go/), over);
    fireEvent.dragLeave(area(), over);
    expect(area().textContent).toContain("Let go to add all 3");
    fireEvent.dragLeave(area(), over);
    expect(area().textContent).toContain("Drop files here");
  });

  it("is a button that opens the file dialog, described by what is allowed", () => {
    render(<Dropzone label="Contract" accept={[".pdf", ".png"]} />);
    const click = vi.spyOn(HTMLInputElement.prototype, "click").mockImplementation(() => {});
    fireEvent.click(screen.getByRole("button", { name: "Contract Drop files here, or choose them" }));
    expect(click).toHaveBeenCalledTimes(1);
    click.mockRestore();
    expect(document.getElementById(area().getAttribute("aria-describedby")!)!.textContent).toBe("PDF or PNG, up to 25 MB each");
  });

  it("doesn't take the same file twice", async () => {
    render(<Dropzone />);
    drop([file("a.pdf")]);
    drop([file("a.pdf"), file("b.pdf")]);
    expect(rows()).toHaveLength(2);
    expect(screen.getByText("1 file was here already.")).toBeTruthy();
  });

  it("works controlled, and takes nothing while it is disabled", () => {
    const onChange = vi.fn();
    const { rerender } = render(<Dropzone files={[]} onChange={onChange} />);
    drop([file("a.pdf")]);
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("list")).toBeNull();
    rerender(<Dropzone files={[]} onChange={onChange} disabled />);
    drop([file("a.pdf")]);
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it("tells the time left from the clock it is given", () => {
    const at = (progress: number, now: number) => <Dropzone now={now} files={[{ id: "a", name: "a.pdf", size: 1_000_000, status: "running", progress }]} />;
    const { rerender } = render(at(0, 0));
    for (const [p, t] of [[0.1, 1000], [0.2, 2000], [0.3, 3000]]) rerender(at(p, t));
    expect(rows()[0].textContent).toContain("0.3 of 1 MB, about 10 seconds left");
  });
});
