#!/usr/bin/env node
/** Zero-dependency static server for dist/. Usage: npm start  (PORT env overrides 4173) */
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DIST = path.join(ROOT, "dist");
const PORT = Number(process.env.PORT) || 4173;
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8", ".json": "application/json; charset=utf-8", ".png": "image/png", ".jpg": "image/jpeg", ".webp": "image/webp", ".svg": "image/svg+xml", ".m4a": "audio/mp4" };

if (!fs.existsSync(path.join(DIST, "index.html"))) {
  console.log("dist/index.html missing, building...");
  const r = spawnSync(process.execPath, [path.join(ROOT, "scripts", "build.mjs")], { stdio: "inherit" });
  if (r.status !== 0) process.exit(r.status || 1);
}

http.createServer((req, res) => {
  let urlPath;
  try {
    urlPath = decodeURIComponent(new URL(req.url, "http://localhost").pathname);
  } catch {
    res.writeHead(400, { "content-type": "text/plain" });
    return res.end("Bad request");
  }
  const file = path.normalize(path.join(DIST, urlPath.endsWith("/") ? urlPath + "index.html" : urlPath));
  if (!file.startsWith(DIST + path.sep) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    res.writeHead(404, { "content-type": "text/plain" });
    return res.end("Not found");
  }
  res.writeHead(200, { "content-type": TYPES[path.extname(file)] || "application/octet-stream" });
  fs.createReadStream(file).pipe(res);
}).on("error", (e) => {
  console.error(e.code === "EADDRINUSE" ? `Port ${PORT} in use, try PORT=4174 npm start` : e.message);
  process.exit(1);
}).listen(PORT, () => console.log(`Serving dist/ at http://localhost:${PORT}`));
