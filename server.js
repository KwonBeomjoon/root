const http = require("http");
const fs = require("fs");
const path = require("path");

const PORT = Number(process.env.PORT) || 43123;
const TARGET = "https://winemoa.de/";
const PUBLIC = path.join(__dirname, "public");

let cache = { at: 0, body: null, pending: null };

function send(res, status, body, type) {
  const data = typeof body === "string" ? body : JSON.stringify(body);
  res.writeHead(status, {
    "Content-Type": type || "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
  res.end(data);
}

async function readServerTime() {
  const started = Date.now();
  const response = await fetch(TARGET, {
    method: "HEAD",
    redirect: "follow",
    headers: { "User-Agent": "winemoa-clock/1.0" },
  });
  const ended = Date.now();
  const dateHeader = response.headers.get("date");
  if (!dateHeader) {
    throw new Error("Date header missing");
  }
  const serverMs = Date.parse(dateHeader);
  if (Number.isNaN(serverMs)) {
    throw new Error("Date header invalid");
  }
  const mid = Math.round((started + ended) / 2);
  return {
    ok: true,
    source: TARGET,
    dateHeader,
    serverMs,
    fetchedAtMs: mid,
    rttMs: ended - started,
    skewMs: serverMs - mid,
    status: response.status,
  };
}

async function handleTime(res) {
  try {
    if (cache.body && Date.now() - cache.at < 200) {
      send(res, 200, cache.body);
      return;
    }
    if (!cache.pending) {
      cache.pending = readServerTime()
        .then((body) => {
          cache = { at: Date.now(), body, pending: null };
          return body;
        })
        .catch((error) => {
          cache.pending = null;
          throw error;
        });
    }
    const body = await cache.pending;
    send(res, 200, body);
  } catch (error) {
    send(res, 502, { ok: false, error: error.message || "fetch failed" });
  }
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || "/", "http://127.0.0.1");
  if (req.method === "GET" && url.pathname === "/api/time") {
    await handleTime(res);
    return;
  }
  if (req.method === "GET" && (url.pathname === "/" || url.pathname === "/index.html")) {
    const html = fs.readFileSync(path.join(PUBLIC, "index.html"));
    res.writeHead(200, {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
    });
    res.end(html);
    return;
  }
  send(res, 404, { ok: false, error: "not found" });
});

server.listen(PORT, "0.0.0.0", () => {
  console.log(`listening on ${PORT}`);
});
