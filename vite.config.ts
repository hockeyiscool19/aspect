import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import { cp, readFile, stat } from "node:fs/promises";
import path from "node:path";

// The viewer lives in src/viewer; it imports the shared matrix from src/matrix.
// fixture/ (static sample pages to test against) is served as-is at /fixture/, and aspect-results/ (what
// `aspect audit` and `aspect stress` write) at /results/, so the viewer can show their reports.

const TYPES: Record<string, string> = { ".html": "text/html", ".css": "text/css", ".js": "text/javascript", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp", ".woff2": "font/woff2", ".json": "application/json" };

/** Serve a folder as-is under a URL prefix. */
function folder(prefix: string, dir: string, headers: Record<string, string> = {}): Plugin {
  const root = path.resolve(__dirname, dir);
  // Registered without returning anything: a function returned from configureServer would run as a post hook.
  const serve = (server: { middlewares: { use: (fn: (req: any, res: any, next: () => void) => void) => unknown } }) => {
    server.middlewares.use(async (req, res, next) => {
      const url = decodeURIComponent((req.url ?? "").split("?")[0]);
      if (!url.startsWith(prefix)) return next();
      let file = path.join(root, url.slice(prefix.length));
      if (!file.startsWith(root + path.sep)) return next();
      try {
        if ((await stat(file)).isDirectory()) file = path.join(file, "index.html");
        const body = await readFile(file);
        res.setHeader("Content-Type", TYPES[path.extname(file)] ?? "application/octet-stream");
        for (const [k, v] of Object.entries(headers)) res.setHeader(k, v);
        res.end(body);
      } catch {
        res.statusCode = 404;
        res.end();
      }
    });
  };
  return { name: `aspect-folder${prefix}`, configureServer: serve, configurePreviewServer: serve };
}

/** A build carries the sample pages too, so a hosted viewer opens on one. Audit results stay local. */
function copyFixtures(): Plugin {
  return {
    name: "aspect-copy-fixtures",
    apply: "build",
    closeBundle: () => cp(path.resolve(__dirname, "fixture"), path.resolve(__dirname, "dist/fixture"), { recursive: true, filter: (f) => !f.endsWith(".md") }),
  };
}

export default defineConfig({
  plugins: [react(), folder("/fixture/", "fixture"), folder("/results/", "aspect-results", { "Cache-Control": "no-store" }), copyFixtures()],
  root: path.resolve(__dirname, "src/viewer"),
  server: { port: 5190, fs: { allow: [path.resolve(__dirname, "src")] } },
  build: { outDir: path.resolve(__dirname, "dist"), emptyOutDir: true },
});
