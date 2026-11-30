// Builds demo/dist/carematch-demo.html: one self-contained page (JS + CSS inlined).
import { build } from "esbuild";
import postcss from "postcss";
import tailwind from "@tailwindcss/postcss";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const js = await build({
  entryPoints: [join(here, "app.tsx")], bundle: true, minify: true, write: false, format: "iife",
  jsx: "automatic", target: "es2020", define: { "process.env.NODE_ENV": '"production"' }, loader: { ".json": "json" },
});
const cssIn = readFileSync(join(here, "demo.css"), "utf8");
const css = await postcss([tailwind()]).process(cssIn, { from: join(here, "demo.css") });
const code = js.outputFiles[0].text.replace(/<\/script/gi, "<\\/script");
const html = `<!doctype html><html lang="en-AU"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>CareMatch demo</title><style>${css.css}</style></head><body><div id="root"></div><script>${code}</script></body></html>`;
mkdirSync(join(here, "dist"), { recursive: true });
writeFileSync(join(here, "dist", "carematch-demo.html"), html);
console.log("wrote", (html.length / 1024).toFixed(0), "KB");
