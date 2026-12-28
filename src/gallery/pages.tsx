"use client";

import { inOrder } from "./entries";
import { Home as Wall } from "./home";

/* What the pages in src/app draw. They are made on the server, and everything in them runs in the browser as well */

export const Home = () => <Wall entries={inOrder} />;
export { Changelog } from "./changes";
export { Install } from "./install";
export { Page } from "./page";
