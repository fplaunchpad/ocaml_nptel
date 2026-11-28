import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { createServer } from "node:http";
import { extname, resolve, sep } from "node:path";

const [site, candidate, baseline, port = 8769] = process.argv.slice(2);
if (!baseline) throw new Error("Usage: node serve.mjs SITE CANDIDATE BASELINE [PORT]");
const roots = { candidate: resolve(candidate), baseline: resolve(baseline) };
const mime = { ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript",
    ".css": "text/css", ".wasm": "application/wasm", ".json": "application/json",
    ".svg": "image/svg+xml" };

createServer(async (request, response) => {
    try {
        const [, first, ...rest] = decodeURIComponent(new URL(request.url, "http://localhost").pathname).split("/");
        const root = roots[first] ?? resolve(site);
        const file = resolve(root, (roots[first] ? rest : [first, ...rest]).join("/") || "index.html");
        if (!file.startsWith(root + sep)) throw new Error("Path outside root");
        const info = await stat(file);
        if (!info.isFile()) throw new Error("Expected a file");
        const { size } = info;
        const headers = { "Content-Type": mime[extname(file)] ?? "application/octet-stream",
            "Accept-Ranges": "bytes" };
        let start = 0, end = size - 1;
        const range = request.headers.range;
        if (range) {
            const match = /^bytes=(\d+)-(\d*)$/.exec(range);
            start = match ? Number(match[1]) : size;
            end = match?.[2] ? Math.min(end, Number(match[2])) : end;
            if (start >= size || start > end) {
                response.writeHead(416, { "Content-Range": `bytes */${size}` }).end();
                return;
            }
            headers["Content-Range"] = `bytes ${start}-${end}/${size}`;
        }
        headers["Content-Length"] = Math.max(0, end - start + 1);
        response.writeHead(range ? 206 : 200, headers);
        if (request.method === "HEAD" || !size) response.end();
        else createReadStream(file, { start, end }).on("error", () => response.destroy()).pipe(response);
    } catch {
        response.writeHead(404).end();
    }
}).listen(Number(port), "127.0.0.1", () => console.log(`http://127.0.0.1:${port}`));
