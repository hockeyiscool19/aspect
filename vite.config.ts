import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import { readFile, stat } from "node:fs/promises";
import path from "node:path";

// The viewer lives in src/viewer; it imports the shared matrix from src/matrix.
// fixture/ (static sample pages to test against) is served as-is at /fixture/.

const TYPES: Record<string, string> = { ".html": "text/html", ".css": "text/css", ".js": "text/javascript", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp", ".woff2": "font/woff2", ".json": "application/json" };

function fixtures(): Plugin {
  const root = path.resolve(__dirname, "fixture");
  // Registered without returning anything: a function returned from configureServer would run as a post hook.
  const serve = (server: { middlewares: { use: (fn: (req: any, res: any, next: () => void) => void) => unknown } }) => {
    server.middlewares.use(async (req, res, next) => {
      const url = decodeURIComponent((req.url ?? "").split("?")[0]);
      if (!url.startsWith("/fixture/")) return next();
      let file = path.join(root, url.slice("/fixture/".length));
      if (!file.startsWith(root + path.sep)) return next();
      try {
        if ((await stat(file)).isDirectory()) file = path.join(file, "index.html");
        const body = await readFile(file);
        res.setHeader("Content-Type", TYPES[path.extname(file)] ?? "application/octet-stream");
        res.end(body);
      } catch {
        next();
      }
    });
  };
  return { name: "aspect-fixtures", configureServer: serve, configurePreviewServer: serve };
}

export default defineConfig({
  plugins: [react(), fixtures()],
  root: path.resolve(__dirname, "src/viewer"),
  server: { port: 5190, fs: { allow: [path.resolve(__dirname, "src")] } },
  build: { outDir: path.resolve(__dirname, "dist"), emptyOutDir: true },
});
