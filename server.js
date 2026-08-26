/* Standio — zero-dependency Node server: static files + GLB uploads + WebSocket sync. */
"use strict";
const http = require("http");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const PORT = process.env.PORT || 8080;
const ROOT = __dirname;
const PUBLIC = path.join(ROOT, "public");
const MODELS = path.join(PUBLIC, "models");
const UPLOADS = path.join(PUBLIC, "uploads");
const os = require("os");
let DATA = path.join(ROOT, "data");
try {
  if (!fs.existsSync(DATA)) fs.mkdirSync(DATA, { recursive: true });
} catch (_) {
  DATA = path.join(os.tmpdir(), "standio-data");
  try { fs.mkdirSync(DATA, { recursive: true }); } catch (_) {}
}
const STATE_FILE = path.join(DATA, "state.json");
const MAX_UPLOAD = 30 * 1024 * 1024;
const MAX_IMAGE = 8 * 1024 * 1024;

function getLandingHtml() {
  try {
    return fs.readFileSync(path.join(PUBLIC, "landing.html"), "utf8");
  } catch (e) {
    return "<!doctype html><html><head><meta charset='utf-8'><title>Standio</title></head><body><h1>Standio</h1><p><a href='/app'>Open 3D Studio</a></p></body></html>";
  }
}

let state = {
  projects: [],
  data: {}, // projectId -> { comments, approvals, models, model, workflow }
};
try {
  if (fs.existsSync(STATE_FILE)) {
    const disk = JSON.parse(fs.readFileSync(STATE_FILE, "utf8"));
    if (disk && disk.data && Array.isArray(disk.projects)) {
      state = disk; // new multi-project shape
    } else if (disk) {
      // migrate legacy flat state -> default project
      state.data["default"] = {
        comments: Array.isArray(disk.comments) ? disk.comments : [],
        approvals: disk.approvals || {},
        models: Array.isArray(disk.models) ? disk.models : [],
        model: disk.model || { name: "event_stand.glb", url: "/models/event_stand.glb" },
        workflow: disk.workflow || { stage: "draft", history: [] },
      };
    }
  }
} catch (e) { console.warn("[state] load failed:", e.message); }

function prjId() { return "prj_" + crypto.randomBytes(5).toString("hex"); }

// ensure default project exists
if (!Array.isArray(state.projects)) state.projects = [];
if (!state.projects.some(p => p.id === "default")) {
  state.projects.unshift({ id: "default", name: "Default Project", createdAt: Date.now(), createdBy: "Standio" });
}
if (!state.data || typeof state.data !== "object") state.data = {};
function projData(id) {
  if (!state.data[id]) {
    state.data[id] = {
      comments: [], approvals: {},
      models: [], model: { name: "event_stand.glb", url: "/models/event_stand.glb" },
      workflow: { stage: "draft", history: [] },
    };
  }
  const d = state.data[id];
  if (!d.workflow || typeof d.workflow.stage !== "string") d.workflow = { stage: "draft", history: [] };
  return d;
}

function fileBytes(name) {
  try { return fs.statSync(path.join(MODELS, name)).size; } catch (_) { return 0; }
}
// seed/migrate version list per project
for (const p of state.projects) {
  const d = projData(p.id);
  if (!Array.isArray(d.models)) d.models = [];
  if (!d.models.some((m) => m.id === "default")) {
    d.models.unshift({
      id: "default", name: "event_stand.glb", url: "/models/event_stand.glb",
      ts: 0, addedBy: "Standio", bytes: fileBytes("event_stand.glb"),
    });
  }
  if (!d.model || !d.models.some((m) => m.url === d.model.url)) {
    d.model = Object.assign({}, d.models[d.models.length - 1]);
  }
}

/* ------------------------------- AI — free models with automatic provider fallback ------------------------------- */
// load .env if present (zero-dep)
(function loadEnv() {
  try {
    const envFile = path.join(ROOT, ".env");
    if (!fs.existsSync(envFile)) return;
    for (const line of fs.readFileSync(envFile, "utf8").split(/\r?\n/)) {
      const t = line.trim();
      if (!t || t.startsWith("#")) continue;
      const i = t.indexOf("=");
      if (i < 1) continue;
      const k = t.slice(0, i).trim();
      let v = t.slice(i + 1).trim().replace(/^["']|["']$/g, "");
      if (!(k in process.env)) process.env[k] = v;
    }
  } catch (_) {}
})();

const AI_PROVIDERS = [
  {
    name: "openrouter",
    base: "https://openrouter.ai/api/v1",
    key: () => process.env.OPENROUTER_API_KEY || "",
    headers: (k) => ({ Authorization: "Bearer " + k, "HTTP-Referer": "https://standio.app", "X-Title": "Standio" }),
    models: [
      "meta-llama/llama-3.3-70b-instruct:free",
      "deepseek/deepseek-chat-v3-0324:free",
      "qwen/qwen-2.5-72b-instruct:free",
      "mistralai/mistral-nemo:free",
    ],
  },
  {
    name: "mistral",
    base: "https://api.mistral.ai/v1",
    key: () => process.env.MISTRAL_API_KEY || "",
    headers: (k) => ({ Authorization: "Bearer " + k }),
    models: ["mistral-small-latest", "open-mistral-nemo"],
  },
  {
    name: "nvidia",
    base: "https://integrate.api.nvidia.com/v1",
    key: () => process.env.NVIDIA_API_KEY || "",
    headers: (k) => ({ Authorization: "Bearer " + k, Accept: "application/json" }),
    models: ["meta/llama-3.1-8b-instruct", "mistralai/mistral-7b-instruct-v0.3"],
  },
];
let aiSticky = { provider: 0, model: 0 }; // remember last working combo
const aiCooldown = new Map(); // "prov:model" -> ts until which we skip it

async function tryChat(base, key, headers, model, messages, maxTokens) {
  const res = await fetch(base + "/chat/completions", {
    method: "POST",
    headers: Object.assign({ "Content-Type": "application/json" }, headers(key)),
    body: JSON.stringify({ model, messages, max_tokens: maxTokens, temperature: 0.3 }),
  });
  if (!res.ok) throw new Error("HTTP " + res.status);
  const j = await res.json();
  const out = j.choices?.[0]?.message?.content?.trim();
  if (!out) throw new Error("empty completion");
  return out;
}
async function chat(messages, maxTokens = 500) {
  const combos = [];
  AI_PROVIDERS.forEach((p, pi) => p.models.forEach((mo, mi) => combos.push({ pi, mi, p, mo })));
  // sticky-first ordering
  combos.sort((a, b) => (a.pi === aiSticky.provider && a.mi === aiSticky.model ? -1 : b.pi === aiSticky.provider && b.mi === aiSticky.model ? 1 : 0));
  let lastErr = new Error("No AI providers configured — add keys to .env");
  let anyKey = false;
  for (const c of combos) {
    const key = c.p.key();
    if (!key) continue;
    anyKey = true;
    const slot = c.p.name + ":" + c.mo;
    const until = aiCooldown.get(slot) || 0;
    if (Date.now() < until) continue;
    try {
      const out = await tryChat(c.p.base, key, c.p.headers, c.mo, messages, maxTokens);
      aiSticky = { provider: c.pi, model: c.mi };
      return out;
    } catch (e) {
      lastErr = e;
      aiCooldown.set(slot, Date.now() + 60 * 1000); // skip this model for 1 min
    }
  }
  throw Object.assign(lastErr instanceof Error ? lastErr : new Error(String(lastErr)), { code: anyKey ? "all-failed" : "no-key" });
}
async function aiDigest(pd) {
  const open = pd.comments.filter(c => c.status !== "resolved" && c.status !== "verified");
  if (!open.length) return { empty: true };
  const lines = open.map(c =>
    `- [${c.severity || "none"}|${c.type}] ${c.author}${c.assignedTo ? "→@" + c.assignedTo : ""}: ${c.text.replace(/\s+/g, " ").slice(0, 300)}`
  ).join("\n");
  const out = await chat([
    { role: "system", content: "You are a project manager for event stand design reviews. Summarize the team's open feedback into a crisp digest for a client call. Reply in this exact markdown-free structure:\nBLOCKERS: <max 3 bullet lines, or 'None'>\nTHEMES: <max 3 short bullets>\nNEXT ACTIONS: <max 4 imperative bullets>. Be concrete, reference authors sparingly, no preamble." },
    { role: "user", content: "Open comments:\n" + lines },
  ], 400);
  return { empty: false, digest: out, count: open.length };
}
async function aiTriage(text) {
  const out = await chat([
    { role: "system", content: "You triage design-review comments for event stands. Classify and reply ONLY compact JSON: {\"severity\":\"blocker|suggestion|question|praise\",\"assignee\":\"<short role like Fabrication|Design|PM|Venue or empty>\",\"duplicate\":true|false,\"reason\":\"<max 12 words>\"}" },
    { role: "user", content: String(text || "").slice(0, 600) },
  ], 120);
  try {
    const m = out.match(/\{[\s\S]*\}/);
    const j = JSON.parse(m ? m[0] : "{}");
    const sev = ["blocker","suggestion","question","praise"].includes(j.severity) ? j.severity : null;
    return { severity: sev, assignee: typeof j.assignee === "string" ? j.assignee.slice(0, 40) : null, duplicate: !!j.duplicate, reason: j.reason || "" };
  } catch { return { severity: null, assignee: null, duplicate: false, reason: "" }; }
}

function persist() {
  try {
    fs.mkdirSync(DATA, { recursive: true });
    state.updatedAt = Date.now();
    const tmp = STATE_FILE + ".tmp";
    fs.writeFileSync(tmp, JSON.stringify(state, null, 2));
    fs.renameSync(tmp, STATE_FILE);
  } catch (e) { console.warn("[state] persist failed:", e.message); }
}
persist();

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".avif": "image/avif",
  ".heic": "image/heic",
  ".heif": "image/heif",
  ".ico": "image/x-icon",
  ".json": "application/json",
  ".glb": "model/gltf-binary",
};

/* ------------------------------- WebSocket ---------------------------------- */
const WS_GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11";
const clients = new Map(); // socket -> {id,name,hue,joined}

function presenceList(projectId = null) {
  return [...clients.values()]
    .filter(c => !projectId || c.projectId === projectId)
    .map((c) => ({ id: c.id, name: c.name, hue: c.hue }));
}
function sendAll(obj, except = null, projectId = null) {
  const s = Buffer.from(JSON.stringify(obj));
  for (const [ws, c] of clients) {
    if (ws === except) continue;
    if (projectId && c.projectId !== projectId) continue;
    try { wsSendFrame(ws, 0x1, s); } catch (_) {}
  }
}
function sendPresence(except = null, projectId = null) { sendAll({ type: "presence", users: presenceList(projectId) }, except, projectId); }

function wsSendFrame(socket, opcode, data) {
  const len = data.length;
  let header;
  if (len < 126) { header = Buffer.alloc(2); header[1] = len; }
  else if (len < 65536) { header = Buffer.alloc(4); header[1] = 126; header.writeUInt16BE(len, 2); }
  else { header = Buffer.alloc(10); header[1] = 127; header.writeBigUInt64BE(BigInt(len), 2); }
  header[0] = 0x80 | opcode;
  socket.write(Buffer.concat([header, data]));
}

// returns {opcode, fin, data, rest} | null (incomplete) | {error:true}
function tryReadFrame(buf) {
  if (buf.length < 2) return null;
  const b0 = buf[0], b1 = buf[1];
  const fin = (b0 & 0x80) !== 0;
  const opcode = b0 & 0x0f;
  const masked = (b1 & 0x80) !== 0;
  let len = b1 & 0x7f;
  let off = 2;
  if (len === 126) {
    if (buf.length < 4) return null;
    len = buf.readUInt16BE(2); off = 4;
  } else if (len === 127) {
    if (buf.length < 10) return null;
    len = Number(buf.readBigUInt64BE(2)); off = 10;
    if (len > 64 * 1024 * 1024) return { error: true };
  }
  const maskLen = masked ? 4 : 0;
  if (buf.length < off + maskLen + len) return null;
  let data;
  if (masked) {
    const mask = buf.subarray(off, off + 4);
    off += 4;
    data = Buffer.alloc(len);
    for (let i = 0; i < len; i++) data[i] = buf[off + i] ^ mask[i % 4];
  } else {
    data = buf.subarray(off, off + len);
  }
  return { opcode, fin, data, rest: buf.subarray(off + len) };
}

function sanitizeReply(r) {
  r = r || {};
  return {
    id: String(r.id || crypto.randomUUID()).slice(0, 40),
    author: String(r.author || "Anonymous").slice(0, 40),
    authorHue: Math.abs(Math.round(Number(r.authorHue) % 360)) || 0,
    text: String(r.text || "").slice(0, 1000),
    ts: Number(r.ts) || Date.now(),
  };
}
function sanitizeComment(c) {
  c = c || {};
  const rawUrl = typeof c.imageUrl === "string" ? c.imageUrl.trim().slice(0, 300) : "";
  const imageUrl = /^\/uploads\/[a-zA-Z0-9._-]+\.(png|jpg|jpeg|webp|gif|avif|heic|heif|svg)$/i.test(rawUrl) ? rawUrl : null;
  const type = ["pin","arrow","freehand","area","dimension","callout"].includes(c.type) ? c.type : "pin";
  const severity = ["blocker","suggestion","praise","question",null].includes(c.severity) ? c.severity : null;
  let status = ["open","resolved","verified"].includes(c.status) ? c.status : null;
  if (!status) status = c.resolved ? "resolved" : "open";
  const normal = Array.isArray(c.normal) && c.normal.length===3 && c.normal.every(n=>isFinite(+n)) ? c.normal.map(n=>+n) : null;
  let camera = null;
  if (c.camera && typeof c.camera==="object") {
    const p = c.camera.pos, t = c.camera.target;
    if (Array.isArray(p) && p.length===3 && Array.isArray(t) && t.length===3 && isFinite(c.camera.fov)) {
      camera = { pos: p.map(n=>+n), target: t.map(n=>+n), fov: Math.min(120, Math.max(10, +c.camera.fov)) };
    }
  }
  let replies = [];
  if (Array.isArray(c.replies)) replies = c.replies.slice(0, 50).map(sanitizeReply);
  // freehand/area data: store points array
  let data = null;
  if (c.data && typeof c.data==="object") {
    if (Array.isArray(c.data.points) && c.data.points.length<=200) {
      const pts = c.data.points.filter(pt => Array.isArray(pt) && pt.length===3 && pt.every(n=>isFinite(+n))).map(pt=>pt.map(n=>+n)).slice(0,200);
      if (pts.length) data = { points: pts };
    }
  }
  const assignedTo = typeof c.assignedTo==="string" && c.assignedTo.trim() ? String(c.assignedTo).slice(0,40) : null;
  return {
    id: String(c.id || crypto.randomUUID()).slice(0, 40),
    author: String(c.author || "Anonymous").slice(0, 40),
    authorHue: Math.abs(Math.round(Number(c.authorHue) % 360)) || 0,
    text: String(c.text || "").slice(0, 2000),
    pos: Array.isArray(c.pos) && c.pos.length === 3
      ? c.pos.slice(0, 3).map((n) => (isFinite(+n) ? +n : 0))
      : [0, 1, 0],
    ts: Number(c.ts) || Date.now(),
    resolved: status==="resolved" || status==="verified",
    status,
    severity,
    assignedTo,
    type,
    normal,
    camera,
    data,
    replies,
    imageUrl,
  };
}

const server = http.createServer((req, res) => {
  try {
    const u = new URL(req.url, "http://localhost");
    if (u.pathname === "/api/state") {
      const pid = u.searchParams.get("p") || "default";
      if (!state.projects.some(p => p.id === pid)) { res.writeHead(404, { "Content-Type": "application/json" }); return res.end(JSON.stringify({ error: "Project not found" })); }
      res.writeHead(200, { "Content-Type": "application/json" });
      return res.end(JSON.stringify(projData(pid)));
    }
    if (u.pathname === "/api/upload" && req.method === "POST") return handleUpload(req, res);
    if (u.pathname === "/api/image" && req.method === "POST") return handleImageUpload(req, res);
    if (u.pathname === "/api/projects" && req.method === "GET") {
      res.writeHead(200, { "Content-Type": "application/json" });
      return res.end(JSON.stringify({ projects: state.projects }));
    }
    if (u.pathname === "/api/projects" && req.method === "POST") {
      let body = "";
      req.on("data", c => { body += c; if (body.length > 4096) req.destroy(); });
      req.on("end", () => {
        try {
          const j = JSON.parse(body || "{}");
          const name = String(j.name || "").trim().slice(0, 60);
          if (!name) { res.writeHead(400, { "Content-Type": "application/json" }); return res.end(JSON.stringify({ error: "Name required" })); }
          const id = prjId();
          const proj = { id, name, createdAt: Date.now(), createdBy: String(j.createdBy || "Team").slice(0, 40) };
          state.projects.push(proj);
          projData(id); // init data bucket
          persist();
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ project: proj }));
        } catch (e) {
          res.writeHead(400, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ error: e.message }));
        }
      });
      return;
    }
    if (u.pathname === "/api/ai/digest" && req.method === "POST") {
      let body = "";
      req.on("data", c => { body += c; if (body.length > 20000) req.destroy(); });
      req.on("end", async () => {
        try {
          const j = JSON.parse(body || "{}");
          let commentsText = typeof j.commentsText === "string" ? j.commentsText.slice(0, 6000) : "";
          if (!commentsText) {
            // fallback: build from local project state (works on disk-backed hosts)
            const pid = j.projectId || "default";
            const out0 = await aiDigest(projData(pid));
            res.writeHead(200, { "Content-Type": "application/json" });
            return res.end(JSON.stringify(out0));
          }
          if (!commentsText.trim()) { res.writeHead(200, { "Content-Type": "application/json" }); return res.end(JSON.stringify({ empty: true })); }
          const out = await chat([
            { role: "system", content: "You are a project manager for event stand design reviews. Summarize the team's open feedback into a crisp digest for a client call. Reply in this exact markdown-free structure:\nBLOCKERS: <max 3 bullet lines, or 'None'>\nTHEMES: <max 3 short bullets>\nNEXT ACTIONS: <max 4 imperative bullets>. Be concrete, reference authors sparingly, no preamble." },
            { role: "user", content: "Open comments:\n" + commentsText },
          ], 400);
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ empty: false, digest: out, count: j.count || 0 }));
        } catch (e) {
          res.writeHead(e.code === "no-key" ? 501 : 502, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ error: e.message }));
        }
      });
      return;
    }
    if (u.pathname === "/api/ai/triage" && req.method === "POST") {
      let body = "";
      req.on("data", c => { body += c; if (body.length > 8192) req.destroy(); });
      req.on("end", async () => {
        try {
          const j = JSON.parse(body || "{}");
          const out = await aiTriage(j.text || "");
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(JSON.stringify(out));
        } catch (e) {
          res.writeHead(e.code === "no-key" ? 501 : 502, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ error: e.message }));
        }
      });
      return;
    }
    // Landing page at root
    if (u.pathname === "/" || u.pathname === "/index.html") {
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      return res.end(getLandingHtml());
    }
    // App at /app
    let p = u.pathname === "/app" ? "/index.html" : u.pathname;
    const fp = path.normalize(path.join(PUBLIC, p));
    if (!fp.startsWith(PUBLIC)) { res.writeHead(403); return res.end("Forbidden"); }
    fs.readFile(fp, (err, buf) => {
      if (err) { res.writeHead(404, { "Content-Type": "text/plain" }); return res.end("Not found: " + u.pathname); }
      const ext = path.extname(fp).toLowerCase();
      res.writeHead(200, { "Content-Type": MIME[ext] || "application/octet-stream", "Cache-Control": "no-cache" });
      res.end(buf);
    });
  } catch (e) {
    res.writeHead(500, { "Content-Type": "text/plain" });
    res.end("Server error: " + e.message);
  }
});

/* ------------------------------- GitHub-backed file storage (free, CORS-open via raw.githubusercontent) ------------------------------- */
const GH_TOKEN = process.env.GITHUB_TOKEN || "";
const GH_REPO = process.env.GITHUB_REPO || "Sofiane2025-15/3D-Studio";
const GH_BRANCH = process.env.GITHUB_BRANCH || "main";
async function ghUpload(relPath, buf, message) {
  if (!GH_TOKEN) throw new Error("GITHUB_TOKEN not configured");
  const api = `https://api.github.com/repos/${GH_REPO}/contents/${relPath}`;
  const res = await fetch(api, {
    method: "PUT",
    headers: {
      Authorization: "Bearer " + GH_TOKEN,
      Accept: "application/vnd.github+json",
      "Content-Type": "application/json",
      "User-Agent": "standio",
    },
    body: JSON.stringify({ message: message || "standio upload", content: buf.toString("base64"), branch: GH_BRANCH }),
  });
  if (!res.ok) {
    const t = await res.text().catch(() => "");
    throw new Error("GitHub " + res.status + (t ? ": " + t.slice(0, 160) : ""));
  }
  return `https://raw.githubusercontent.com/${GH_REPO}/${GH_BRANCH}/${relPath}`;
}

function handleUpload(req, res) {
  const chunks = [];
  let size = 0, rejected = false;
  req.on("data", (c) => {
    size += c.length;
    if (size > MAX_UPLOAD) {
      rejected = true;
      res.writeHead(413, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ error: "File too large (max 30 MB)" }));
      req.destroy();
      return;
    }
    chunks.push(c);
  });
  req.on("end", async () => {
    if (rejected) return;
    const buf = Buffer.concat(chunks);
    if (buf.length < 12 || buf.readUInt32LE(0) !== 0x46546c67) {
      res.writeHead(400, { "Content-Type": "application/json" });
      return res.end(JSON.stringify({ error: "Not a valid .glb file" }));
    }
    const provided = String(req.headers["x-file-name"] || "").replace(/[^a-zA-Z0-9._-]/g, "").slice(0, 60);
    const name = provided.toLowerCase().endsWith(".glb")
      ? "upload-" + Date.now() + "-" + provided
      : "upload-" + Date.now() + ".glb";
    const pidRaw = String(req.headers["x-project-id"] || "default").trim();
    const pid = state.projects.some(p => p.id === pidRaw) ? pidRaw : "default";
    const entry = {
      id: "m" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      name, ts: Date.now(),
      addedBy: String(req.headers["x-added-by"] || "Team").slice(0, 40),
      bytes: buf.length,
    };
    // GitHub storage first (works on serverless), disk fallback for local dev
    if (GH_TOKEN) {
      try {
        const url = await ghUpload(`models/${pid}/${name}`, buf, `standio: model ${pid}/${name}`);
        entry.url = url;
      } catch (e) {
        console.error("[gh] glb upload failed:", e.message);
        try { fs.mkdirSync(MODELS, { recursive: true }); fs.writeFileSync(path.join(MODELS, name), buf); entry.url = "/models/" + name; }
        catch (e2) {
          res.writeHead(502, { "Content-Type": "application/json" });
          return res.end(JSON.stringify({ error: "Upload failed: " + e.message }));
        }
      }
    } else {
      fs.mkdirSync(MODELS, { recursive: true });
      fs.writeFileSync(path.join(MODELS, name), buf);
      entry.url = "/models/" + name;
    }
    const d = projData(pid);
    d.models.push(entry);
    if (d.models.length > 30) {
      const old = d.models.shift();
      if (old.id !== "default" && old.url && old.url.startsWith("/models/")) { try { fs.unlinkSync(path.join(MODELS, path.basename(old.url))); } catch (_) {} }
    }
    d.model = Object.assign({}, entry);
    persist();
    sendAll({ type: "models", models: d.models, model: d.model }, null, pid);
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ name, url: d.model.url }));
  });
  req.on("error", () => { try { if (!res.headersSent) { res.writeHead(500); res.end(); } } catch (_) {} });
}

function handleImageUpload(req, res) {
  const chunks = [];
  let size = 0, rejected = false;
  req.on("data", (c) => {
    size += c.length;
    if (size > MAX_IMAGE) {
      rejected = true;
      if (!res.headersSent) {
        res.writeHead(413, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "Image too large (max 8 MB)" }));
      }
      try { req.destroy(); } catch {}
      return;
    }
    chunks.push(c);
  });
  req.on("end", async () => {
    if (rejected) return;
    try {
      const buf = Buffer.concat(chunks);
      if (!buf.length) {
        res.writeHead(400, { "Content-Type": "application/json" });
        return res.end(JSON.stringify({ error: "Empty image" }));
      }
      // magic byte sniff — be permissive, support more types
      const isPng = buf.length > 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
      const isJpg = buf.length > 2 && buf[0] === 0xff && buf[1] === 0xd8;
      const isGif = buf.length > 3 && buf[0] === 0x47 && buf[1] === 0x49 && buf[2] === 0x46;
      const isWebp = buf.length > 12 && buf.toString("ascii", 0, 4) === "RIFF" && buf.toString("ascii", 8, 12) === "WEBP";
      const isAvif = buf.length > 12 && buf.toString("ascii", 4, 8) === "ftyp" && buf.toString("ascii", 8, 12).includes("avif");
      const isHeic = buf.length > 12 && buf.toString("ascii", 4, 8) === "ftyp" && (buf.toString("ascii", 8, 12).includes("heic") || buf.toString("ascii", 8, 12).includes("heif"));
      const isSvg = buf.length > 5 && buf.toString("utf8", 0, 5).trim().toLowerCase().startsWith("<svg") || buf.toString("utf8", 0, 100).includes("<svg");
      let ext = null;
      if (isPng) ext = ".png";
      else if (isJpg) ext = ".jpg";
      else if (isGif) ext = ".gif";
      else if (isWebp) ext = ".webp";
      else if (isAvif) ext = ".avif";
      else if (isHeic) ext = ".heic";
      else if (isSvg) ext = ".svg";
      else {
        const ct = String(req.headers["content-type"] || "").toLowerCase();
        const xName = String(req.headers["x-file-name"] || "").toLowerCase();
        if (ct.includes("jpeg") || ct.includes("jpg") || xName.endsWith(".jpg") || xName.endsWith(".jpeg")) ext = ".jpg";
        else if (ct.includes("png") || xName.endsWith(".png")) ext = ".png";
        else if (ct.includes("webp") || xName.endsWith(".webp")) ext = ".webp";
        else if (ct.includes("gif") || xName.endsWith(".gif")) ext = ".gif";
        else if (ct.includes("avif") || xName.endsWith(".avif")) ext = ".avif";
        else if (ct.includes("heic") || ct.includes("heif") || xName.endsWith(".heic") || xName.endsWith(".heif")) ext = ".heic";
        else if (ct.includes("svg") || xName.endsWith(".svg")) ext = ".svg";
        else if (ct.startsWith("image/")) ext = ".png"; // generic fallback for any image/*
      }
      if (!ext) {
        res.writeHead(400, { "Content-Type": "application/json" });
        return res.end(JSON.stringify({ error: "Unsupported image — use PNG, JPG, WebP, GIF, HEIC or SVG" }));
      }
      // sanitize filename, keep extension from detected ext, not from user
      const provided = String(req.headers["x-file-name"] || "image").replace(/[^a-zA-Z0-9._-]/g, "").slice(0, 40) || "image";
      const base = provided.replace(/\.[a-z0-9]+$/i, "").slice(0, 24) || "image";
      const name = "img-" + Date.now() + "-" + base + ext;
      let url = null;
      if (GH_TOKEN) {
        try {
          const pidRaw = String(req.headers["x-project-id"] || "default").trim();
          url = await ghUpload(`uploads/${pidRaw}/${name}`, buf, `standio: image ${name}`);
        } catch (e) { console.error("[gh] image upload failed:", e.message); }
      }
      if (!url) {
        fs.mkdirSync(UPLOADS, { recursive: true });
        const outPath = path.join(UPLOADS, name);
        // prevent path traversal and ensure inside UPLOADS
        if (!outPath.startsWith(UPLOADS)) throw new Error("Invalid path");
        fs.writeFileSync(outPath, buf);
        url = "/uploads/" + name;
      }
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ url, name, bytes: buf.length }));
    } catch (e) {
      console.error("[image] upload failed:", e.message, e.stack);
      if (!res.headersSent) {
        res.writeHead(500, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: "Failed to save image: " + e.message }));
      }
    }
  });
  req.on("error", (err) => {
    console.error("[image] req error:", err.message);
    try { if (!res.headersSent) { res.writeHead(500, { "Content-Type": "application/json" }); res.end(JSON.stringify({ error: "Upload error" })); } } catch {}
  });
}

server.on("upgrade", (req, socket, head) => {
  let u;
  try { u = new URL(req.url, "http://localhost"); } catch (_) { socket.destroy(); return; }
  if (u.pathname !== "/ws" || !/websocket/i.test(req.headers.upgrade || "")) { socket.destroy(); return; }
  const key = req.headers["sec-websocket-key"];
  if (!key) { socket.destroy(); return; }
  const accept = crypto.createHash("sha1").update(key + WS_GUID).digest("base64");
  socket.write(
    "HTTP/1.1 101 Switching Protocols\r\n" +
    "Upgrade: websocket\r\n" +
    "Connection: Upgrade\r\n" +
    "Sec-WebSocket-Accept: " + accept + "\r\n\r\n"
  );
  socket.setNoDelay(true);

  const conn = { id: null, name: "Guest", hue: 220, projectId: "default", joined: Date.now() };
  clients.set(socket, conn);

  let buf = head && head.length ? Buffer.from(head) : Buffer.alloc(0);
  let frag = null;

  function handleText(data) {
    let m;
    try { m = JSON.parse(data.toString("utf8")); } catch (_) { return; }
    const c = clients.get(socket);
    if (!c) return;
    // resolve this connection's project data
    const pd = () => projData(c.projectId || "default");
    if (m.type === "hello") {
      c.id = String(m.id || "").slice(0, 32);
      c.name = String(m.name || "Guest").slice(0, 40) || "Guest";
      c.hue = Math.abs(Math.round(Number(m.hue) % 360)) || 0;
      const wantPid = String(m.projectId || "").trim();
      c.projectId = state.projects.some(p => p.id === wantPid) ? wantPid : "default";
      const d = pd();
      const a = d.approvals[c.id];
      if (a) { a.name = c.name; a.hue = c.hue; }
      wsSendFrame(socket, 0x1, Buffer.from(JSON.stringify({
        type: "init", state: d, projectId: c.projectId, presence: presenceList(c.projectId),
      })));
      sendPresence(null, c.projectId);
      persist();
    } else if (m.type === "comment:add") {
      const cmt = sanitizeComment(m.comment);
      if (!cmt.text.trim()) return;
      const d = pd();
      d.comments.push(cmt);
      persist();
      sendAll({ type: "event", kind: "comment:add", payload: cmt }, null, c.projectId);
    } else if (m.type === "comment:update") {
      const d = pd();
      const t = d.comments.find((x) => x.id === m.id);
      if (t && m.patch) {
        let changed=false;
        if ("resolved" in m.patch) { const s = !!m.patch.resolved ? "resolved" : "open"; if (t.status!==s){ t.status=s; t.resolved=s!=="open"; changed=true; } }
        if ("status" in m.patch && ["open","resolved","verified"].includes(m.patch.status)) { t.status=m.patch.status; t.resolved=m.patch.status!=="open"; changed=true; }
        if ("assignedTo" in m.patch) { const v = typeof m.patch.assignedTo==="string" && m.patch.assignedTo.trim() ? String(m.patch.assignedTo).slice(0,40) : null; if (t.assignedTo!==v){ t.assignedTo=v; changed=true; } }
        if ("severity" in m.patch) { const v = ["blocker","suggestion","praise","question",null].includes(m.patch.severity) ? m.patch.severity : null; if (t.severity!==v){ t.severity=v; changed=true; } }
        if (changed){ persist(); sendAll({ type: "event", kind: "comment:update", payload: t }, null, c.projectId); }
      }
    } else if (m.type === "comment:reply") {
      const d = pd();
      const t = d.comments.find((x) => x.id === m.id);
      if (t && m.reply && typeof m.reply.text==="string" && m.reply.text.trim()) {
        const r = sanitizeReply({ ...m.reply, author: c.name, authorHue: c.hue });
        // enforce author is sender unless AI
        if (m.reply.author && m.reply.author!=="Standio AI") { r.author=c.name; r.authorHue=c.hue; }
        t.replies = t.replies || [];
        if (t.replies.length<50) t.replies.push(r);
        persist();
        sendAll({ type: "event", kind: "comment:update", payload: t }, null, c.projectId);
      }
    } else if (m.type === "comment:delete") {
      const d = pd();
      const before = d.comments.length;
      d.comments = d.comments.filter((x) => x.id !== m.id);
      if (d.comments.length !== before) {
        persist();
        sendAll({ type: "event", kind: "comment:delete", payload: { id: m.id } }, null, c.projectId);
      }
    } else if (m.type === "approval:set") {
      if (!c.id) return;
      const d = pd();
      if (m.status === null || m.status === undefined) {
        delete d.approvals[c.id];
      } else if (m.status === "approved" || m.status === "changes") {
        d.approvals[c.id] = { name: c.name, hue: c.hue, status: m.status, note: String(m.note || "").slice(0, 500), ts: Date.now() };
      }
      persist();
      sendAll({ type: "event", kind: "approval:set", payload: { id: c.id, approval: d.approvals[c.id] || null } }, null, c.projectId);
    } else if (m.type === "model:set-active") {
      const d = pd();
      const t = d.models.find((x) => x.id === m.id);
      if (t) {
        d.model = Object.assign({}, t);
        persist();
        sendAll({ type: "models", models: d.models, model: d.model }, null, c.projectId);
      }
    } else if (m.type === "model:delete") {
      const d = pd();
      const t = d.models.find((x) => x.id === m.id);
      if (!t || t.id === "default" || (d.model && d.model.id === t.id)) return;
      d.models = d.models.filter((x) => x.id !== m.id);
      try { fs.unlinkSync(path.join(MODELS, path.basename(t.url))); } catch (_) {}
      persist();
      sendAll({ type: "models", models: d.models, model: d.model }, null, c.projectId);
    } else if (m.type === "workflow:set-stage") {
      const stages = ["draft","internal","client","venue","fabrication"];
      if (!stages.includes(m.stage)) return;
      const d = pd();
      if (d.workflow.stage !== m.stage) {
        d.workflow.history = d.workflow.history || [];
        d.workflow.history.push({ from: d.workflow.stage, to: m.stage, by: c.name, ts: Date.now() });
        if (d.workflow.history.length>50) d.workflow.history.shift();
        d.workflow.stage = m.stage;
        persist();
        sendAll({ type: "event", kind: "workflow:update", payload: d.workflow }, null, c.projectId);
      }
    } else if (m.type === "presence:camera") {
      if (Array.isArray(m.pos) && Array.isArray(m.target)) {
        sendAll({ type: "event", kind: "presence:camera", payload: { id: c.id, name: c.name, hue: c.hue, pos: m.pos, target: m.target, fov: m.fov } }, socket, c.projectId);
      }
    }
  }

  socket.on("data", (chunk) => {
    buf = buf.length ? Buffer.concat([buf, chunk]) : chunk;
    while (true) {
      let f;
      try { f = tryReadFrame(buf); } catch (_) { socket.destroy(); return; }
      if (!f) break;
      if (f.error) { socket.destroy(); return; }
      buf = f.rest;
      if (f.opcode === 0x8) { socket.end(); return; }
      if (f.opcode === 0x9) { wsSendFrame(socket, 0xA, f.data); continue; }
      if (f.opcode === 0xA) continue;
      if (f.opcode === 0x1) {
        if (frag) {
          frag.data = Buffer.concat([frag.data, f.data]);
          if (f.fin) { handleText(frag.data); frag = null; }
        } else if (f.fin) {
          handleText(f.data);
        } else {
          frag = { data: f.data };
        }
      }
    }
  });
  const drop = () => {
    const projId = conn.projectId || "default";
    if (!clients.delete(socket)) return;
    sendPresence(null, projId);
    persist();
  };
  socket.on("close", drop);
  socket.on("error", drop);
});

// liveness pings
setInterval(() => {
  for (const ws of clients.keys()) {
    try { wsSendFrame(ws, 0x9, Buffer.alloc(0)); } catch (_) { clients.delete(ws); }
  }
}, 25000).unref();

if (require.main === module) {
  server.listen(PORT, "0.0.0.0", () => {
    console.log("Standio server on http://0.0.0.0:" + PORT);
  });
}

module.exports = server;
