"use client";

import { useCallback, useEffect, useRef, useState, type RefObject } from "react";

/**
 * Follows the end of a growing list or answer only while the reader is there. Scrolling up stops it at once;
 * `unseen` counts what arrived since, for a "3 new" button that calls jump().
 * `ref` is the element that scrolls; put its content into one wrapper so growth can be noticed.
 */
export function useFollow(ref: RefObject<HTMLElement | null>, count: number): { following: boolean; unseen: number; jump: () => void } {
  const [following, setFollowing] = useState(true);
  const on = useRef(true);
  const seen = useRef(count);
  if (on.current) seen.current = count;
  const toEnd = useCallback(() => {
    const el = ref.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [ref]);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    toEnd();
    const onScroll = () => {
      const now = el.scrollHeight - el.scrollTop - el.clientHeight < 24;
      if (now === on.current) return;
      on.current = now;
      setFollowing(now);
    };
    // Text can grow inside a row without this component rendering, so sizes are watched instead of renders
    const ro = new ResizeObserver(() => on.current && toEnd());
    ro.observe(el);
    if (el.firstElementChild) ro.observe(el.firstElementChild);
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      ro.disconnect();
      el.removeEventListener("scroll", onScroll);
    };
  }, [ref, toEnd]);
  const jump = useCallback(() => {
    on.current = true;
    setFollowing(true);
    toEnd();
  }, [toEnd]);
  return { following, unseen: following ? 0 : Math.max(0, count - seen.current), jump };
}
