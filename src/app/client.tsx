"use client";

import dynamic from "next/dynamic";

// Which page it is stands behind the # and the theme in the browser's storage. A server knows neither
export const Client = dynamic(() => import("@/gallery/app").then((m) => m.App), { ssr: false });
