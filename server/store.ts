import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import path from "node:path";

// Where hosted results and measurements live: the app's folder in the platform bucket (aspect/ in
// ASPECT_BUCKET, through Cloud Storage's JSON API with the service's own token from the metadata server), or a
// local folder when ASPECT_BUCKET is unset (development). Keys are paths under that folder.

export type Store = {
  put(key: string, body: Buffer | string, type: string): Promise<void>;
  get(key: string): Promise<{ body: Buffer; type: string } | null>;
  list(prefix: string, max?: number): Promise<string[]>;
};

const TYPES: Record<string, string> = { ".json": "application/json", ".jpg": "image/jpeg", ".png": "image/png" };

export function localStore(dir: string): Store {
  return {
    async put(key, body) {
      const file = path.join(dir, key);
      await mkdir(path.dirname(file), { recursive: true });
      await writeFile(file, body);
    },
    async get(key) {
      const file = path.join(dir, key);
      if (!file.startsWith(path.resolve(dir) + path.sep)) return null;
      try {
        return { body: await readFile(file), type: TYPES[path.extname(file)] ?? "application/octet-stream" };
      } catch {
        return null;
      }
    },
    async list(prefix, max = 1000) {
      const base = path.join(dir, prefix);
      const out: string[] = [];
      const walk = async (d: string) => {
        for (const e of await readdir(d, { withFileTypes: true }).catch(() => [])) {
          if (out.length >= max) return;
          const p = path.join(d, e.name);
          if (e.isDirectory()) await walk(p);
          else out.push(path.relative(dir, p).split(path.sep).join("/"));
        }
      };
      await walk(base);
      return out;
    },
  };
}

let token: { value: string; until: number } | null = null;
async function accessToken() {
  if (token && Date.now() < token.until) return token.value;
  const r = await fetch("http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token", { headers: { "Metadata-Flavor": "Google" } });
  if (!r.ok) throw new Error(`metadata token: ${r.status}`);
  const j = (await r.json()) as { access_token: string; expires_in: number };
  token = { value: j.access_token, until: Date.now() + (j.expires_in - 120) * 1000 };
  return token.value;
}

export function bucketStore(bucket: string, folder = "aspect/"): Store {
  const api = "https://storage.googleapis.com";
  const name = (key: string) => encodeURIComponent(folder + key);
  return {
    async put(key, body, type) {
      const r = await fetch(`${api}/upload/storage/v1/b/${bucket}/o?uploadType=media&name=${name(key)}`, {
        method: "POST",
        headers: { Authorization: `Bearer ${await accessToken()}`, "Content-Type": type },
        body: typeof body === "string" ? body : new Uint8Array(body),
      });
      if (!r.ok) throw new Error(`storage put ${key}: ${r.status}`);
    },
    async get(key) {
      const r = await fetch(`${api}/storage/v1/b/${bucket}/o/${name(key)}?alt=media`, { headers: { Authorization: `Bearer ${await accessToken()}` } });
      if (r.status === 404) return null;
      if (!r.ok) throw new Error(`storage get ${key}: ${r.status}`);
      return { body: Buffer.from(await r.arrayBuffer()), type: r.headers.get("content-type") ?? "application/octet-stream" };
    },
    async list(prefix, max = 1000) {
      const out: string[] = [];
      let page = "";
      do {
        const q = new URLSearchParams({ prefix: folder + prefix, maxResults: "1000", fields: "items(name),nextPageToken" });
        if (page) q.set("pageToken", page);
        const r = await fetch(`${api}/storage/v1/b/${bucket}/o?${q}`, { headers: { Authorization: `Bearer ${await accessToken()}` } });
        if (!r.ok) throw new Error(`storage list ${prefix}: ${r.status}`);
        const j = (await r.json()) as { items?: { name: string }[]; nextPageToken?: string };
        for (const it of j.items ?? []) out.push(it.name.slice(folder.length));
        page = j.nextPageToken ?? "";
      } while (page && out.length < max);
      return out.slice(0, max);
    },
  };
}
