// Beautiful UI's stylesheet, compiled by Tailwind. It styles whole pages, so the gallery must not import it: it fetches
// the text and has it on the page only together with one of these components.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { compile, optimize } from "@tailwindcss/node";
import { Scanner } from "@tailwindcss/oxide";

export async function beautifulCss() {
  const from = resolve("src/beautiful/beautiful.css");
  const compiler = await compile(readFileSync(from, "utf8"), { from, base: resolve("src/beautiful"), onDependency() {} });
  // Only what its own @source names: nothing else in the kit uses Tailwind
  const classes = new Scanner({ sources: compiler.sources }).scan();
  return optimize(compiler.build(classes), { minify: true }).code;
}
