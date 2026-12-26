"use client";

import { MissionFrame, type MissionFrameProps } from "./mission-frame";

/*
 * Mission Control – all agents at a glance: what happened since you looked, who runs under whom, and what needs you.
 * Built for this kit from specs/blocks/mission-control.md.
 *
 * It shares its page with Mission Timeline, mission-frame.tsx, and starts with the tree in the middle. What was hard is
 * that three parts count: they only agree because all of them get cuts of one run that was made to say one thing first.
 */

export type MissionControlProps = MissionFrameProps;

export const MissionControl = ({ defaultView = "tree", title = "Mission control", ...rest }: MissionControlProps) => <MissionFrame defaultView={defaultView} title={title} {...rest} />;
