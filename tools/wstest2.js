/* Tests: hello -> init (with models), upload -> models event, set-active -> models event */
"use strict";
const net = require("net");
const http = require("http");
const crypto = require("crypto");
const fs = require("fs");

const key = crypto.randomBytes(16).toString("base64");
const sock = net.connect(8080, "127.0.0.1", () => {
  sock.write("GET /ws HTTP/1.1\r\nHost: 127.0.0.1:8080\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: " + key + "\r\nSec-WebSocket-Version: 13\r\n\r\n");
});
let buf = Buffer.alloc(0), header = false, count = 0;
let modelsEvents = 0, sawUploadModel = false, didSetActive = false;

function sendText(s) {
  const data = Buffer.from(s), mask = crypto.randomBytes(4);
  const head = Buffer.alloc(data.length < 126 ? 2 : 4);
  head[0] = 0x81;
  if (data.length < 126) head[1] = 0x80 | data.length;
  else { head[1] = 0x80 | 126; head.writeUInt16BE(data.length, 2); }
  const m = Buffer.alloc(data.length);
  for (let i = 0; i < data.length; i++) m[i] = data[i] ^ mask[i % 4];
  sock.write(Buffer.concat([head, mask, m]));
}
function readFrame(b) {
  if (b.length < 2) return null;
  let len = b[1] & 0x7f, off = 2;
  if (len === 126) { if (b.length < 4) return null; len = b.readUInt16BE(2); off = 4; }
  if (b.length < off + len) return null;
  return { data: b.subarray(off, off + len), rest: b.subarray(off + len) };
}
function uploadGlb(cb) {
  const data = fs.readFileSync(__dirname + "/../public/models/event_stand.glb");
  const req = http.request({ host: "127.0.0.1", port: 8080, path: "/api/upload", method: "POST", headers: { "Content-Type": "model/gltf-binary", "X-File-Name": "wstest-version.glb", "X-Added-By": "WS Tester" } }, (res) => {
    let b = "";
    res.on("data", (c) => (b += c));
    res.on("end", () => cb(res.statusCode === 200, b));
  });
  req.on("error", () => cb(false, ""));
  req.end(data);
}

sock.on("data", (c) => {
  buf = Buffer.concat([buf, c]);
  if (!header) {
    const idx = buf.indexOf("\r\n\r\n");
    if (idx === -1) return;
    buf = buf.subarray(idx + 4); header = true;
    sendText(JSON.stringify({ type: "hello", id: "vt2", name: "WS Tester", hue: 200 }));
    setTimeout(() => {
      if (count >= 1) uploadGlb((ok, body) => {
        if (!ok) { console.log("UPLOAD FAIL"); finish(false); return; }
        console.log("UPLOAD OK:", body.slice(0, 80));
      });
    }, 250);
  }
  while (true) {
    const f = readFrame(buf);
    if (!f) break;
    buf = f.rest;
    let m; try { m = JSON.parse(f.data.toString()); } catch { continue; }
    count++;
    if (m.type === "models") {
      modelsEvents++;
      const names = m.models.map((x) => x.name).join(",");
      console.log("MODELS#" + modelsEvents + ": count=" + m.models.length + " active=" + m.model.name + " [" + names + "]");
      if (modelsEvents === 1) {
        sawUploadModel = m.models.length === 2 && m.model.name.includes("wstest-version");
        sendText(JSON.stringify({ type: "model:set-active", id: "default" }));
      } else if (modelsEvents === 2 && m.model.id === "default") {
        finish(sawUploadModel);
      }
    }
  }
});
function finish(ok) {
  console.log(ok ? "MODELS_TEST_PASS" : "MODELS_TEST_FAIL");
  process.exit(ok ? 0 : 1);
}
sock.on("error", (e) => { console.log("ERR", e.message); process.exit(1); });
setTimeout(() => { console.log("TIMEOUT count=" + count + " modelsEvents=" + modelsEvents); process.exit(1); }, 8000);
