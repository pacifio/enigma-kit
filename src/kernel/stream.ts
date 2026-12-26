"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import { prefersReducedMotion } from "./motion";

/** The part of a growing text that ends on a whole word. While more is coming, a half-arrived word waits */
export function wholeWords(text: string, streaming: boolean): string {
  if (!streaming || !text) return text;
  // Scripts without spaces (Chinese, Japanese, Thai …) have no word to wait for
  if (/[\u0e00-\u0eff\u1000-\u109f\u1780-\u17ff\u3040-\u30ff\u3400-\u9fff]$/.test(text)) return text;
  const cut = text.search(/\S+$/);
  return cut < 0 ? text : text.slice(0, cut);
}

/** Splits so that joining gives the text back exactly: every piece is a word with the space after it */
export const words = (text: string): string[] => text.match(/\s*\S+\s*|\s+/g) ?? [];

/**
 * Words appear at a steady pace however unevenly the model sends them. When it gets far behind it speeds up instead
 * of lagging. `done` turns true once everything has been shown.
 */
export function useWordStream(text: string, { streaming, perSecond = 28 }: { streaming: boolean; perSecond?: number }): { shown: string; done: boolean } {
  const ready = words(wholeWords(text, streaming));
  const [count, setCount] = useState(() => (streaming ? 0 : ready.length));
  const goal = useRef(ready.length);
  goal.current = ready.length;
  const behind = count < ready.length;
  useEffect(() => {
    if (!behind) return;
    if (prefersReducedMotion()) {
      setCount(goal.current);
      return;
    }
    const id = setInterval(() => {
      setCount((c) => {
        const left = goal.current - c;
        return left <= 0 ? c : c + Math.max(1, Math.ceil(left / 24));
      });
    }, 1000 / perSecond);
    return () => clearInterval(id);
  }, [behind, perSecond]);
  // A replaced, shorter text (regenerate) starts over rather than slicing past its end
  const visible = Math.min(count, ready.length);
  return { shown: ready.slice(0, visible).join(""), done: !streaming && visible >= ready.length };
}

/**
 * A streaming text that can be read and copied from while it grows: an even pace, no half words before the end, and it
 * stands still while it is stopped or while someone selects in it, because changing a text node throws the selection away.
 */
export function useCalmText(body: RefObject<HTMLElement | null>, text: string, status: "streaming" | "stopped" | "failed" | "done") {
  const streaming = status === "streaming";
  const { shown, done } = useWordStream(status === "done" ? text : wholeWords(text, true), { streaming });
  const [selecting, setSelecting] = useState(false);
  useEffect(() => {
    if (done) return;
    const look = () => {
      const s = document.getSelection();
      setSelecting(!!s && !s.isCollapsed && !!body.current?.contains(s.anchorNode));
    };
    document.addEventListener("selectionchange", look);
    return () => {
      document.removeEventListener("selectionchange", look);
      setSelecting(false);
    };
  }, [done, body]);
  const kept = useRef(shown);
  const held = status === "stopped" || selecting;
  if (!held) kept.current = shown;
  return { visible: held ? kept.current : shown, writing: streaming || (!held && !done) };
}
