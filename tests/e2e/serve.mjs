/* `api` is the real server code for each /api/… address, so it is tested for real.
   Minimal static server for the built app, reading files fresh on every request (so a
   rebuild = a "redeploy") and sending the same caching headers as vercel.json. */
import http from "node:http";
import fs from "node:fs";
import path from "node:path";

const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json",
  ".webmanifest": "application/manifest+json", ".png": "image/png", ".svg": "image/svg+xml", ".woff2": "font/woff2", ".wasm": "application/wasm" };

async function runApi(api, req, res) {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  const r = await api(new Request("http://127.0.0.1" + req.url, { method: req.method, headers: req.headers, body: chunks.length ? Buffer.concat(chunks) : undefined }));
  res.writeHead(r.status, Object.fromEntries(r.headers));
  res.end(await r.text());
}

export function serve(dir, port, api) {
  const server = http.createServer((req, res) => {
    const mine = api?.[new URL(req.url, "http://x").pathname];
    if (mine) return void runApi(mine, req, res);
    let p = decodeURIComponent(new URL(req.url, "http://x").pathname);
    if (p === "/") p = "/index.html";
    const file = path.join(dir, p);
    if (!file.startsWith(dir) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); return res.end("not found"); }
    const noCache = ["/sw.js", "/index.html", "/manifest.webmanifest"].includes(p);
    res.writeHead(200, {
      "content-type": TYPES[path.extname(file)] || "application/octet-stream",
      "cache-control": noCache ? "no-cache, no-store, must-revalidate" : p.startsWith("/assets/") ? "public, max-age=31536000, immutable" : "public, max-age=0",
    });
    res.end(fs.readFileSync(file));
  });
  return new Promise((resolve) => server.listen(port, "127.0.0.1", () => resolve(server)));
}
