"use client";

import { MissionFrame, type MissionFrameProps } from "./mission-frame";

/*
 * Mission Timeline – all agents at a glance on one clock: what happened, every agent on its own lane, and what needs you.
 * Built for this kit from specs/blocks/mission-timeline.md.
 *
 * It is Mission Control with a clock in the middle, so both are one page, mission-frame.tsx, and this is the way it
 * starts. What was hard is there too: the curve and the lanes share a window of time and both edges, so one moment
 * under the pointer is one line through both.
 */

export type MissionTimelineProps = MissionFrameProps;

export const MissionTimeline = ({ defaultView = "clock", title = "Mission timeline", ...rest }: MissionTimelineProps) => <MissionFrame defaultView={defaultView} title={title} {...rest} />;
