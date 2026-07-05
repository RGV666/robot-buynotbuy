import http from "node:http";
import https from "node:https";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.dirname(fileURLToPath(import.meta.url));
const port = Number(process.env.PORT || 8787);
const host = process.env.HOST || "0.0.0.0";

const mimeTypes = new Map([
  [".html", "text/html; charset=utf-8"],
  [".css", "text/css; charset=utf-8"],
  [".js", "application/javascript; charset=utf-8"],
  [".mjs", "application/javascript; charset=utf-8"],
  [".png", "image/png"],
  [".md", "text/markdown; charset=utf-8"]
]);

const server = http.createServer(async (req, res) => {
  try {
    const requestUrl = new URL(req.url, `http://${host}:${port}`);

    if (requestUrl.pathname === "/api/gdelt") {
      await proxyGdelt(requestUrl, res);
      return;
    }

    if (requestUrl.pathname === "/api/yahoo") {
      await proxyYahoo(requestUrl, res);
      return;
    }

    await serveStatic(requestUrl, res);
  } catch (error) {
    sendText(res, 500, "Server error");
  }
});

server.listen(port, host, () => {
  console.log(`Robot Fear & Greed running at http://${host}:${port}/`);
});

async function proxyGdelt(requestUrl, res) {
  const target = new URL("https://api.gdeltproject.org/api/v2/doc/doc");
  const allowed = ["query", "mode", "format", "maxrecords", "sort", "timespan"];
  for (const key of allowed) {
    const value = requestUrl.searchParams.get(key);
    if (value) {
      target.searchParams.set(key, value);
    }
  }
  if (!target.searchParams.has("format")) {
    target.searchParams.set("format", "json");
  }
  await proxyJson(target, requestUrl.searchParams.get("callback"), res);
}

async function proxyYahoo(requestUrl, res) {
  const ticker = String(requestUrl.searchParams.get("ticker") || "").toUpperCase();
  if (!/^[A-Z0-9.-]{1,12}$/.test(ticker)) {
    sendText(res, 400, "Bad ticker");
    return;
  }

  const range = requestUrl.searchParams.get("range") || "1mo";
  const interval = requestUrl.searchParams.get("interval") || "1d";
  const target = new URL(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(ticker)}`);
  target.searchParams.set("range", range);
  target.searchParams.set("interval", interval);
  await proxyJson(target, requestUrl.searchParams.get("callback"), res);
}

async function proxyJson(target, callback, res) {
  const text = await getHttpsText(target);
  if (callback) {
    if (!/^[A-Za-z_$][\w$]*(\.[A-Za-z_$][\w$]*)*$/.test(callback)) {
      sendText(res, 400, "Bad callback");
      return;
    }
    send(res, 200, "application/javascript; charset=utf-8", `${callback}(${text});`);
    return;
  }

  send(res, 200, "application/json; charset=utf-8", text);
}

function getHttpsText(url) {
  return new Promise((resolve, reject) => {
    const req = https.get(url, {
      headers: {
        "User-Agent": "RobotFearGreed/1.0"
      }
    }, (response) => {
      let body = "";
      response.setEncoding("utf8");
      response.on("data", (chunk) => {
        body += chunk;
      });
      response.on("end", () => {
        if (response.statusCode < 200 || response.statusCode >= 300) {
          reject(new Error(`HTTP ${response.statusCode}`));
          return;
        }
        resolve(body);
      });
    });
    req.setTimeout(15000, () => req.destroy(new Error("Request timed out")));
    req.on("error", reject);
  });
}

async function serveStatic(requestUrl, res) {
  const pathname = decodeURIComponent(requestUrl.pathname === "/" ? "/index.html" : requestUrl.pathname);
  const fullPath = path.resolve(root, pathname.replace(/^\/+/, ""));
  if (!fullPath.toLowerCase().startsWith(root.toLowerCase())) {
    sendText(res, 403, "Forbidden");
    return;
  }

  try {
    const bytes = await readFile(fullPath);
    const type = mimeTypes.get(path.extname(fullPath).toLowerCase()) || "application/octet-stream";
    send(res, 200, type, bytes);
  } catch (error) {
    sendText(res, 404, "Not found");
  }
}

function sendText(res, status, text) {
  send(res, status, "text/plain; charset=utf-8", text);
}

function send(res, status, type, body) {
  res.writeHead(status, {
    "Content-Type": type,
    "Cache-Control": "no-store",
    "Access-Control-Allow-Origin": "*"
  });
  res.end(body);
}
