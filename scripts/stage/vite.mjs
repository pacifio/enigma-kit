// The gallery for scripts/shots.mjs and scripts/perf.mjs. The site itself is Next.js; these two use Vite, which the tests
// need anyway: it reads each file by itself, so a component somebody is still writing doesn't take the others down with
// it, and any number of runs work side by side without touching the files of `npm run dev`.
import { resolve } from "node:path";
import { beautifulCss } from "../beautiful-css.mjs";
import { icons } from "../icons.mjs";

export const PAGE = "scripts/stage/index.html";

const stage = () => ({
  name: "enigma-kit:stage",
  configureServer(server) {
    server.middlewares.use((req, res, next) => {
      const path = (req.url ?? "").split("?")[0];
      if (path === "/") req.url = `/${PAGE}`;
      if (path !== "/library/beautiful.css") return next();
      beautifulCss().then((css) => res.setHeader("Content-Type", "text/css; charset=utf-8").end(css), next);
    });
  },
});

export const config = {
  configFile: false,
  logLevel: "error",
  base: "./",
  plugins: [icons(), stage()],
  resolve: { alias: [{ find: /^@\//, replacement: `${resolve("src")}/` }] },
};
