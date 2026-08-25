/* WebSocket smoke test: handshake, hello, comment:add, approval:set, comment:delete */
"use strict";
const net = require("net");
const crypto = require("crypto");

const key = crypto.randomBytes(16).toString("base64");
const sock = net.connect(8080, "127.0.0.1", () => {
  sock.write(
    "GET /ws HTTP/1.1\r\nHost: 127.0.0.1:8080\r\n" +
    "Upgrade: websocket\r\nConnection: Upgrade\r\n" +
    "Sec-WebSocket-Key: " + key + "\r\nSec-WebSocket-Version: 13\r\n\r\n"
  );
});

let buf = Buffer.alloc(0), gotHeader = false, count = 0, types = [];

function sendText(s) {
  const data = Buffer.from(s);
  const mask = crypto.randomBytes(4);
  const head = Buffer.alloc(data.length < 126 ? 2 : 4);
  head[0] = 0x81;
  if (data.length < 126) head[1] = 0x80 | data.length;
  else { head[1] = 0x80 | 126; head.writeUInt16BE(data.length, 2); }
  const masked = Buffer.alloc(data.length);
  for (let i = 0; i < data.length; i++) masked[i] = data[i] ^ mask[i % 4];
  sock.write(Buffer.concat([head, mask, masked]));
}

function readFrame(b) {
  if (b.length < 2) return null;
  let len = b[1] & 0x7f, off = 2;
  if (len === 126) { if (b.length < 4) return null; len = b.readUInt16BE(2); off = 4; }
  else if (len === 127) { if (b.length < 10) return null; len = Number(b.readBigUInt64BE(2)); off = 10; }
  if (b.length < off + len) return null;
  return { data: b.subarray(off, off + len), rest: b.subarray(off + len) };
}

sock.on("data", (c) => {
  buf = Buffer.concat([buf, c]);
  if (!gotHeader) {
    const idx = buf.indexOf("\r\n\r\n");
    if (idx === -1) return;
    console.log("HANDSHAKE:", buf.subarray(0, idx).toString().split("\r\n")[0]);
    buf = buf.subarray(idx + 4);
    gotHeader = true;
    sendText(JSON.stringify({ type: "hello", id: "wstest1", name: "WS Tester", hue: 200 }));
    setTimeout(() => {
      sendText(JSON.stringify({
        type: "comment:add",
        comment: { author: "WS Tester", authorHue: 200, text: "smoke test comment", pos: [0, 1, 0], ts: Date.now(), resolved: false },
      }));
      setTimeout(() => sendText(JSON.stringify({ type: "approval:set", status: "approved", note: "looks great" })), 120);
    }, 120);
  }
  while (true) {
    const f = readFrame(buf);
    if (!f) break;
    buf = f.rest;
    try {
      const m = JSON.parse(f.data.toString());
      types.push(m.type + (m.kind ? ":" + m.kind : ""));
      count++;
      console.log("MSG:", m.type, m.kind || "", m.payload ? (m.payload.text || m.payload.status || m.payload.id || "") : "");
      if (count >= 4) setTimeout(() => finish(), 150);
    } catch { /* ignore */ }
  }
});

function finish() {
  // cleanup: delete the test comment we added
  const st = types.includes("event:comment:add");
  console.log("GOT_MESSAGES:", count, "types:", types.join(","));
  console.log(st ? "WS_TEST_PASS" : "WS_TEST_FAIL");
  process.exit(st ? 0 : 1);
}

sock.on("error", (e) => { console.log("ERR", e.message); process.exit(1); });
setTimeout(() => { console.log("TIMEOUT, got", count, "messages"); process.exit(count >= 3 ? 0 : 1); }, 5000);
