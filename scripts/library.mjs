// What makes the kit a component library: for every item its shadcn registry entry, a usage example and its props.
// All of it is read from the source when it is asked for, so nothing here can be out of date.
//   npm run dev      serves /r/<name>.json (registry) and /library/<name>.json (usage, props, files)
//   npm run build    writes the same files into dist/
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { basename, dirname, join, posix } from "node:path";
import { parseSync } from "vite";

export const REGISTRY = "@enigma-kit";
const SKIP = new Set(["react", "react-dom", "react/jsx-runtime"]);
const FOLDERS = ["src/components/ui", "src/blocks", "src/illustrations", "src/motion"];
const nameOf = (file) => basename(file).replace(/(-clean)?\.tsx?$/, "");

export function createLibrary() {
  const catalog = JSON.parse(readFileSync("catalog.json", "utf8")).filter((c) => c.kind !== "beautiful");
  const { dependencies, devDependencies } = JSON.parse(readFileSync("package.json", "utf8"));
  const versions = { ...devDependencies, ...dependencies };
  const byFile = new Map();
  const names = new Map();
  for (const folder of FOLDERS) {
    for (const f of readdirSync(folder)) {
      if (!f.endsWith(".tsx") || f.endsWith(".test.tsx")) continue;
      const file = `${folder}/${f}`;
      // Official Pro files that somebody installed with their license are theirs to use, and not to hand on
      if (f.endsWith("-clean.tsx") && /ui$|blocks$/.test(folder) && !catalog.some((c) => c.file === file && c.tier === "free")) continue;
      // A component and a block can share a name, and an official file can stand next to one built here
      let name = nameOf(file);
      if (names.has(name)) name = f.endsWith("-clean.tsx") && !names.get(name).endsWith("-clean.tsx") ? `${name}-clean` : `${name}-${folder.split("/")[1].replace(/s$/, "")}`;
      names.set(name, file);
      byFile.set(file, name);
    }
  }
  const demoOf = (file) => `src/gallery/demos/${nameOf(file)}.tsx`;
  const infoOf = (file) => catalog.find((c) => c.file === file || c.file.replace(/\.tsx$/, "-clean.tsx") === file);

  const resolve = local;
  const importsOf = (file, code) => parse(file, code).program.body.filter((n) => n.source).map((n) => n.source.value);

  /** One item in shadcn's own format */
  function entry(name) {
    if (name === "tokens") return { ...head("tokens", "registry:style", "Design tokens", "Every color, size and duration of the kit, light and dark."), css: tokensCss() };
    if (name === "kernel") return pack("kernel", "registry:lib", "Kernel", "The shared layer under every component: data model, layouts, clock, motion, status.", kernelFiles(), ["tokens"]);
    const demo = name.endsWith("-demo") ? names.get(name.slice(0, -5)) : null;
    if (demo && existsSync(demoOf(demo))) return pack(name, "registry:example", `${title(demo)} demo`, `The gallery's demo of ${title(demo)}, with its sample data.`, [demoOf(demo)], ["kernel"]);
    const file = names.get(name);
    if (!file) return null;
    return pack(name, file.startsWith("src/blocks/") ? "registry:block" : "registry:ui", title(file), infoOf(file)?.about ?? `Shared by several components of ${REGISTRY}.`, [file], file.endsWith("-clean.tsx") ? ["tokens"] : ["kernel"]);
  }
  const title = (file) => infoOf(file)?.name ?? nameOf(file).split("-").map((w) => w[0].toUpperCase() + w.slice(1)).join(" ");
  const head = (name, type, label, description) => ({ $schema: "https://ui.shadcn.com/schema/registry-item.json", name, type, title: label, description });

  function pack(name, type, label, description, own, needs) {
    const files = new Map();
    const packages = new Set();
    const items = new Set(needs);
    const licenses = new Set();
    const add = (file) => {
      if (files.has(file)) return;
      const code = readFileSync(file, "utf8");
      files.set(file, null);
      let text = code;
      for (const spec of new Set(importsOf(file, code))) {
        const to = resolve(file, spec);
        if (!to) {
          const pkg = spec.split("/").slice(0, spec.startsWith("@") ? 2 : 1).join("/");
          if (!SKIP.has(pkg) && !SKIP.has(spec)) packages.add(versions[pkg] ? `${pkg}@${versions[pkg]}` : pkg);
          continue;
        }
        if (byFile.has(to)) {
          if (byFile.get(to) !== name) items.add(byFile.get(to));
          // Written the way the shadcn CLI understands, so it follows the folders an app has chosen
          if (spec.startsWith("..") || file.startsWith("src/gallery/")) text = swap(text, spec, `@/${to.slice(4).replace(/\.tsx?$/, "")}`);
        } else if (to.startsWith("src/kernel/")) {
          if (name !== "kernel") items.add("kernel");
        } else if (to.startsWith("src/gallery/")) {
          add(to);
          text = swap(text, spec, `./${basename(to).replace(/\.tsx?$/, "")}`);
        } else add(to);
      }
      for (const m of code.matchAll(/licenses\/([\w-]+\.txt)/g)) licenses.add(m[1]);
      if (/-clean\.tsx$|^src\/(illustrations|motion|kernel)\//.test(file)) licenses.add("affectui-MIT.txt");
      files.set(file, text);
    };
    own.forEach(add);
    return {
      ...head(name, type, label, description),
      dependencies: [...packages].sort(),
      registryDependencies: [...items].sort().map((n) => `${REGISTRY}/${n}`),
      files: [
        ...[...files].map(([path, content]) => ({ path: path.slice(4), content, ...placeOf(path) })),
        // MIT asks for the notice to stay with the code
        ...[...licenses].filter((l) => existsSync(`licenses/${l}`)).sort().map((l) => ({ path: `licenses/${l}`, type: "registry:file", target: `~/licenses/enigma-kit/${l}`, content: readFileSync(`licenses/${l}`, "utf8") })),
      ],
    };
  }
  const placeOf = (path) => {
    if (path.startsWith("src/components/ui/")) return { type: "registry:ui" };
    if (path.startsWith("src/gallery/")) return { type: "registry:component", target: `demos/${basename(path)}` };
    return { type: path.startsWith("src/kernel/") ? "registry:lib" : "registry:component", target: path.slice(4) };
  };
  const kernelFiles = () => readdirSync("src/kernel", { recursive: true }).map((f) => `src/kernel/${f.split("\\").join("/")}`).filter((f) => /\.tsx?$/.test(f) && !/\.test\./.test(f)).sort();

  /** What a page about an item shows: how to use it, what it takes, what comes with it */
  function docs(name) {
    const file = names.get(name);
    if (!file) return null;
    const item = entry(name);
    const code = readFileSync(file, "utf8");
    const demo = demoOf(file);
    const { props, types } = describe(file, code, name);
    return {
      name, file, props, types,
      usage: existsSync(demo) ? usageOf(demo, readFileSync(demo, "utf8"), file, name) : null,
      demo: existsSync(demo) ? entry(`${name}-demo`).files[0].content : null,
      source: code,
      dependencies: item.dependencies, items: item.registryDependencies,
    };
  }

  /** The smallest piece of a demo that runs by itself: the first use of the component and everything it refers to */
  function usageOf(demo, code, file, name) {
    const { program } = parse(demo, code);
    const text = (n) => code.slice(n.start, n.end);
    const imports = program.body.filter((n) => n.type === "ImportDeclaration");
    const from = imports.filter((n) => resolve(demo, n.source.value) === file).flatMap((n) => n.specifiers.filter((s) => n.importKind !== "type" && s.importKind !== "type").map((s) => s.local.name));
    const main = program.body.find((n) => n.type === "ExportDefaultDeclaration")?.declaration;
    if (!main?.body || !from.length) return null;
    const tops = new Map();
    for (const n of program.body) {
      const d = n.type === "ExportNamedDeclaration" ? n.declaration : n;
      if (n === main || n.type === "ImportDeclaration" || n.type === "ExportDefaultDeclaration" || !d) continue;
      for (const id of d.type === "VariableDeclaration" ? d.declarations.flatMap((v) => bound(v.id)) : d.id ? [d.id.name] : []) tops.set(id, n);
    }
    // In the demo itself first, then in a helper of the demo
    const places = [main, ...new Set(tops.values())];
    // The component this item is named after, or else the outermost one of its file
    const parts = from.filter((n) => /^[A-Z]/.test(n));
    const same = parts.filter((n) => n.toLowerCase() === name.replaceAll("-", ""));
    let hit = null;
    let owner = null;
    for (const p of places) {
      const hits = (same.length ? same : parts).map((n) => findTag(p, n)).filter(Boolean);
      hit = hits.sort((a, b) => a.path.length - b.path.length || a.node.start - b.node.start)[0] ?? null;
      if (hit) { owner = p; break; }
    }
    // Used inside a helper of the demo: then that helper is the example
    if (hit && owner !== main) hit = findTag(main, (owner.declarations?.[0]?.id ?? owner.id ?? owner.declaration?.id)?.name);
    if (!hit) return null;
    const locals = new Map();
    const statements = main.body.type === "BlockStatement" ? main.body.body.filter((s) => s.type !== "ReturnStatement") : [];
    for (const s of statements) for (const id of s.type === "VariableDeclaration" ? s.declarations.flatMap((v) => bound(v.id)) : s.id ? [s.id.name] : []) locals.set(id, s);
    // Inside a loop, take the whole loop: its variables mean nothing outside
    let node = hit.node;
    const loops = hit.path.filter((p) => /Function/.test(p.type) && p !== main);
    if (loops.length) {
      const at = hit.path.indexOf(loops[0]);
      node = hit.path.slice(0, at).reverse().find((p) => p.type === "CallExpression") ?? node;
      // Written in a handler or a render prop of something else: then that something is the example
      const outer = hit.path.slice(0, at).reverse().find((p) => p.type === "JSXElement");
      if (node.type !== "CallExpression" && outer) node = outer;
    }
    // Something that opens needs what opens it, and something tiny what it lies in
    const opens = hit.node.openingElement.attributes.some((a) => ["open", "anchor", "anchorRef"].includes(a.name?.name));
    if (node === hit.node) {
      for (const up of [...hit.path].reverse()) {
        if (up.type === "JSXExpressionContainer" || up.type === "JSXFragment") continue;
        if (up.type !== "JSXElement" || up.end - up.start > 1600) break;
        const tag = up.openingElement.name.name;
        if (!opens && !(node.end - node.start < 120 && tops.has(tag))) break;
        node = up;
      }
    }
    const known = new Map(imports.flatMap((n) => n.specifiers.map((s) => [s.local.name, { n, s }])));
    const useTop = new Set();
    const useLocal = new Set();
    const useImport = new Set();
    let still = false;
    const visit = (n) => {
      for (const id of names_(n)) {
        if (locals.has(id) && !useLocal.has(locals.get(id))) { useLocal.add(locals.get(id)); visit(locals.get(id)); }
        else if (locals.has(id)) continue;
        else if (tops.has(id)) { if (!useTop.has(tops.get(id))) { useTop.add(tops.get(id)); visit(tops.get(id)); } }
        else if (known.has(id)) useImport.add(id);
        else if (id === "still") still = true;
      }
    };
    visit(node);
    const lines = [];
    for (const n of imports) {
      const used = n.specifiers.filter((s) => useImport.has(s.local.name));
      if (!used.length) continue;
      const to = resolve(demo, n.source.value);
      const spec = !to ? n.source.value : to.startsWith("src/gallery/") ? `@/demos/${basename(to).replace(/\.tsx?$/, "")}` : `@/${to.slice(4).replace(/(\/index)?\.tsx?$/, "")}`;
      const whole = used.find((s) => s.type !== "ImportSpecifier");
      const list = used.filter((s) => s.type === "ImportSpecifier").map((s) => text(s));
      lines.push(`import ${n.importKind === "type" ? "type " : ""}${[whole && text(whole), list.length && `{ ${list.join(", ")} }`].filter(Boolean).join(", ")} from "${spec}";`);
    }
    const top = program.body.filter((n) => useTop.has(n)).map((n) => text(n).replace(/^export /, ""));
    const inner = [still && "const still = false;", ...statements.filter((s) => useLocal.has(s)).map(text)].filter(Boolean).map((s) => `  ${dedent(s, code)}`);
    const jsx = node.type.startsWith("JSX") ? dedent(text(node), code) : `<>{${dedent(text(node), code)}}</>`;
    const body = jsx.includes("\n") ? `(\n    ${jsx.replaceAll("\n", "\n    ")}\n  )` : jsx;
    return `${lines.join("\n")}\n\n${top.length ? `${top.join("\n\n")}\n\n` : ""}export function Example() {\n${inner.length ? `${inner.join("\n")}\n` : ""}  return ${body};\n}\n`;
    /** Later lines of a piece moved left by as much as its first line was in */
    function dedent(piece) {
      const at = code.indexOf(piece);
      const pad = /^[ \t]*/.exec(code.slice(code.lastIndexOf("\n", at) + 1))[0].length;
      return piece.split("\n").map((l, i) => (i ? l.slice(Math.min(pad, /^ */.exec(l)[0].length)) : l)).join("\n");
    }
  }

  return {
    names: () => ["tokens", "kernel", ...names.keys(), ...[...names].filter(([, f]) => existsSync(demoOf(f))).map(([n]) => `${n}-demo`)],
    components: () => [...names.keys()],
    entry, docs,
    index: () => ({ $schema: "https://ui.shadcn.com/schema/registry.json", name: REGISTRY.slice(1), homepage: "https://ui.shadcn.com/docs/registry", items: ["tokens", "kernel", ...names.keys()].map((n) => { const { $schema, css, files, ...rest } = entry(n); return { ...rest, files: (files ?? []).map(({ content, ...f }) => f) }; }) }),
  };
}

/* ---------- Reading source ---------- */

/** "./x", "../y" and "@/z" as a path in this kit, or null for a package */
const local = (from, spec) => {
  if (!/^[.@]\.?\//.test(spec)) return null;
  const base = spec.startsWith("@/") ? `src/${spec.slice(2)}` : posix.join(dirname(from), spec);
  return [base, `${base}.tsx`, `${base}.ts`, `${base}/index.ts`].find((p) => /\.tsx?$/.test(p) && existsSync(p)) ?? base;
};

const parsed = new Map();
function parse(file, code) {
  const had = parsed.get(file);
  if (had?.code === code) return had.ast;
  const out = parseSync(file, code);
  if (out.errors.length) throw new Error(`${file}: ${out.errors[0].message}`);
  const ast = { program: out.program, comments: out.comments };
  parsed.set(file, { code, ast });
  return ast;
}
const swap = (text, from, to) => text.replaceAll(`"${from}"`, `"${to}"`);
const kids = (n) => Object.entries(n).filter(([k]) => k !== "parent").flatMap(([, v]) => (Array.isArray(v) ? v : [v])).filter((v) => v && typeof v === "object" && typeof v.type === "string");
/** The names a pattern binds: { a, b: [c], ...d } */
const bound = (p) => (!p ? [] : p.type === "Identifier" ? [p.name] : p.type === "ObjectPattern" ? p.properties.flatMap((x) => bound(x.type === "RestElement" ? x.argument : x.value)) : p.type === "ArrayPattern" ? p.elements.flatMap(bound) : p.type === "AssignmentPattern" ? bound(p.left) : p.type === "RestElement" ? bound(p.argument) : []);
/** Every name a piece of code refers to. A property (a.b, { b: 1 }) is no reference */
function names_(node, out = new Set()) {
  if (node.type === "Identifier" || node.type === "JSXIdentifier") out.add(node.name);
  for (const k of kids(node)) {
    if ((node.type === "MemberExpression" && k === node.property && !node.computed) || ((node.type === "Property" || node.type === "TSPropertySignature") && k === node.key && !node.computed && !node.shorthand) || (node.type === "JSXAttribute" && k === node.name) || (node.type === "JSXClosingElement")) continue;
    names_(k, out);
  }
  return out;
}
function findTag(node, tag, path = []) {
  if (node.type === "JSXElement" && node.openingElement.name.name === tag) return { node, path };
  for (const k of kids(node)) {
    const hit = findTag(k, tag, [...path, node]);
    if (hit) return hit;
  }
  return null;
}

/** The props of a component as rows, its other exported types as they are written */
function describe(file, code, name) {
  const { program, comments } = parse(file, code);
  const text = (n) => code.slice(n.start, n.end);
  const decls = program.body.map((n) => ({ n, d: n.type === "ExportNamedDeclaration" ? n.declaration : n })).filter((x) => x.d);
  const types = new Map(decls.filter((x) => /^TS(TypeAlias|Interface)Declaration$/.test(x.d.type)).map((x) => [x.d.id.name, x]));
  const compact = `${name.replace(/-(clean|block)$/, "").replaceAll("-", "")}props`;
  const list = [...types.values()].filter((x) => x.n !== x.d);
  const main = list.find((x) => x.d.id.name.toLowerCase() === compact) ?? list.find((x) => x.d.id.name.endsWith("Props"));
  const said = (from, to) => comments.filter((c) => c.type === "Block" && c.value.startsWith("*") && c.start >= from && c.end <= to).map((c) => c.value.replace(/^\*+/, "").replace(/\n\s*\* ?/g, " ").trim()).join(" ");
  const defaults = new Map();
  if (main) {
    const own = main.d.id.name.slice(0, -5);
    const fn = decls.map((x) => x.d).find((d) => d.type === "FunctionDeclaration" && d.id?.name === own);
    const param = fn?.params[0];
    if (param?.type === "ObjectPattern") for (const p of param.properties) if (p.value?.type === "AssignmentPattern") defaults.set(p.key.name ?? p.key.value, text(p.value.right));
  }
  const rows = [];
  const also = [];
  // A props type another file of this kit exports: "Omit<MissionFrameProps, …>"
  const elsewhere = (id) => {
    const from = /Props$/.test(id) && program.body.find((n) => n.type === "ImportDeclaration" && n.specifiers.some((x) => x.local.name === id));
    return from ? local(file, from.source.value) : null;
  };
  const known = (t) => t.type === "TSTypeReference" && (types.has(t.typeName.name) || !!elsewhere(t.typeName.name));
  const read = (t) => {
    if (!t) return;
    if (t.type === "TSIntersectionType") t.types.forEach(read);
    else if (t.type === "TSParenthesizedType") read(t.typeAnnotation);
    else if (t.type === "TSTypeLiteral" || t.type === "TSInterfaceBody") {
      const members = t.members ?? t.body;
      members.forEach((m, i) => {
        const key = m.key ? (m.key.name ?? m.key.value) : null;
        if (key === null) return;
        const after = i ? members[i - 1].end : t.start;
        rows.push({ name: key, type: (m.type === "TSMethodSignature" ? text(m).slice(m.key.end - m.start) : m.typeAnnotation ? text(m.typeAnnotation.typeAnnotation) : "unknown").replace(/\/\*\*[\s\S]*?\*\/\s*/g, "").replace(/\s+/g, " ").replace(/;$/, ""), optional: !!m.optional, default: defaults.get(key) ?? null, about: said(after, m.start) });
      });
    } else if (t.type === "TSTypeReference" && types.has(t.typeName.name)) read(types.get(t.typeName.name).d.typeAnnotation);
    else if (t.type === "TSTypeReference" && /^(Omit|Pick)$/.test(t.typeName.name) && known(t.typeArguments.params[0])) {
      const keys = new Set([...text(t.typeArguments.params[1]).matchAll(/"([^"]+)"/g)].map((m) => m[1]));
      const at = rows.length;
      read(t.typeArguments.params[0]);
      rows.push(...rows.splice(at).filter((x) => keys.has(x.name) === (t.typeName.name === "Pick")));
    } else if (t.type === "TSTypeReference" && elsewhere(t.typeName.name)) {
      const from = elsewhere(t.typeName.name);
      const there = describe(from, readFileSync(from, "utf8"), t.typeName.name.replace(/Props$/, "").toLowerCase());
      rows.push(...(there.props?.name === t.typeName.name ? there.props.rows : []));
    } else also.push(text(t).replace(/\s+/g, " "));
  };
  if (main) read(main.d.typeAnnotation ?? main.d.body);
  return { props: main ? { name: main.d.id.name, rows, also } : null, types: list.filter((x) => x !== main).map((x) => ({ name: x.d.id.name, code: text(x.n) })) };
}

/** tokens.css as the CLI wants it: rules as objects, merged into the app's own stylesheet */
function tokensCss() {
  const css = readFileSync("tokens/tokens.css", "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  const out = {};
  for (const [, sel, body] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const key = sel.trim().replace(/\s+/g, " ");
    out[key] = { ...out[key] };
    for (const [, prop, value] of body.matchAll(/([\w-]+):\s*([^;]+);/g)) out[key][prop] = value.replace(/\s+/g, " ").trim();
  }
  return out;
}

/** Serves everything above while developing and writes it into the build */
export function library() {
  const files = (lib, path) => {
    const m = /^\/?(r|library)\/([\w-]+)\.json$/.exec(path);
    if (!m) return null;
    return m[1] === "r" ? (m[2] === "registry" ? lib.index() : lib.entry(m[2])) : lib.docs(m[2]);
  };
  return {
    name: "enigma-kit:library",
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const path = (req.url ?? "").split("?")[0];
        if (!/^\/(r|library)\//.test(path)) return next();
        try {
          const found = files(createLibrary(), path);
          res.statusCode = found ? 200 : 404;
          res.setHeader("Content-Type", "application/json; charset=utf-8");
          res.end(JSON.stringify(found ?? { error: `Nothing here is called ${path}` }));
        } catch (e) {
          res.statusCode = 500;
          res.end(JSON.stringify({ error: e.message }));
        }
      });
    },
    generateBundle() {
      const lib = createLibrary();
      const emit = (fileName, data) => this.emitFile({ type: "asset", fileName, source: JSON.stringify(data) });
      emit("r/registry.json", lib.index());
      for (const n of lib.names()) emit(`r/${n}.json`, lib.entry(n));
      for (const n of lib.components()) emit(`library/${n}.json`, lib.docs(n));
    },
  };
}
