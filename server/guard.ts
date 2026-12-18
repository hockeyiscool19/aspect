import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

// The hosted runner loads URLs anyone can type in, so it refuses every address that isn't on the public
// internet: loopback, private networks, link-local (the cloud metadata server at 169.254.169.254), carrier-grade
// NAT, multicast and reserved space, over IPv4 and IPv6. Checked once for the page URL and again for every
// request the page makes (see engine.ts). Defence in depth: the service also runs as an account that can do
// nothing but read and write its own bucket folder, and Cloud Run without VPC egress can't reach private networks.

const V4: [string, number][] = [
  ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16], ["172.16.0.0", 12],
  ["192.0.0.0", 24], ["192.0.2.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15], ["198.51.100.0", 24],
  ["203.0.113.0", 24], ["224.0.0.0", 4], ["240.0.0.0", 4],
];
const toInt = (ip: string) => ip.split(".").reduce((n, x) => (n << 8) + Number(x), 0) >>> 0;

export function isPrivateIp(ip: string): boolean {
  if (isIP(ip) === 4) {
    const n = toInt(ip);
    return V4.some(([base, bits]) => (n >>> (32 - bits)) === (toInt(base) >>> (32 - bits)));
  }
  const v6 = ip.toLowerCase().replace(/^\[|\]$/g, "");
  const mapped = v6.match(/^(?:0*:)*:?ffff:(\d+\.\d+\.\d+\.\d+)$/);
  if (mapped) return isPrivateIp(mapped[1]);
  if (v6 === "::" || v6 === "::1") return true;
  const first = parseInt(v6.split(":")[0] || "0", 16);
  return (first & 0xfe00) === 0xfc00 /* fc00::/7 */ || (first & 0xffc0) === 0xfe80 /* fe80::/10 */ || (first & 0xff00) === 0xff00 /* multicast */ || v6.startsWith("2001:db8");
}

const BLOCKED_NAMES = /(^|\.)(localhost|internal|local|localdomain|home\.arpa)$/i;
const cache = new Map<string, { ok: boolean; at: number }>();

/** True when every address the host resolves to is public. Cached for a minute. */
export async function publicHost(host: string): Promise<boolean> {
  const h = host.replace(/^\[|\]$/g, "").toLowerCase();
  if (!h || BLOCKED_NAMES.test(h) || h === "metadata.google.internal") return false;
  if (isIP(h)) return !isPrivateIp(h);
  const hit = cache.get(h);
  if (hit && Date.now() - hit.at < 60_000) return hit.ok;
  let ok = false;
  try {
    const all = await lookup(h, { all: true, verbatim: true });
    ok = all.length > 0 && all.every((a) => !isPrivateIp(a.address));
  } catch {
    ok = false;
  }
  if (cache.size > 5000) cache.clear();
  cache.set(h, { ok, at: Date.now() });
  return ok;
}

/** The URL if it is an http(s) page on the public internet; otherwise an error a person can read. */
export async function checkUrl(raw: unknown): Promise<URL> {
  if (typeof raw !== "string" || raw.length > 2048) throw new Error("Give a URL of at most 2048 characters.");
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    throw new Error("That isn't a URL.");
  }
  if (u.protocol !== "https:" && u.protocol !== "http:") throw new Error("Only http and https pages.");
  if (u.username || u.password) throw new Error("URLs with a user name or password aren't accepted.");
  if (!(await publicHost(u.hostname))) throw new Error("That address isn't on the public internet, so the hosted runner won't load it. Run Aspect on your own machine for local and private pages.");
  return u;
}
