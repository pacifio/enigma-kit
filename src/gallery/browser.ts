import { useSyncExternalStore } from "react";
import { SITE } from "./site";

/* The pages are written to HTML once, without a browser. What only a browser knows comes a moment later, from here */

const never = () => () => {};
/** False in the HTML of the server, true from then on */
export const useInBrowser = () => useSyncExternalStore(never, () => true, () => false);
/** Where this library answers from: the registry lies next to the page, wherever that is hosted */
export const useSite = () => useSyncExternalStore(never, () => location.origin, () => SITE);
