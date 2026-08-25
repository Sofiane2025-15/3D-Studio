/* Unit test: extract tryReadFrame from server.js and feed it real client frames. */
"use strict";
const fs = require("fs");
const src = fs.readFileSync(__dirname + "/../server.js", "utf8");

// pull out tryReadFrame
const start = src.indexOf("function tryReadFrame");
const end = src.indexOf("\n}", start) + 2;
const fn = src.slice(start, end);
const tryReadFrame = new Function("return " + fn)();

function clientFrame(str) {
  const data = Buffer.from(str);
  const mask = Buffer.from([1, 2, 3, 4]);
  const head = Buffer.alloc(data.length < 126 ? 2 : 4);
  head[0] = 0x81;
  if (data.length < 126) head[1] = 0x80 | data.length;
  else { head[1] = 0x80 | 126; head.writeUInt16BE(data.length, 2); }
  const m = Buffer.alloc(data.length);
  for (let i = 0; i < data.length; i++) m[i] = data[i] ^ mask[i % 4];
  return Buffer.concat([head, mask, m]);
}

const hello = JSON.stringify({ type: "hello", id: "wstest1", name: "WS Tester", hue: 200 });
const cmt = JSON.stringify({ type: "comment:add", comment: { author: "WS Tester", authorHue: 200, text: "smoke test comment", pos: [0, 1, 0], ts: Date.now(), resolved: false } });
console.log("hello len:", hello.length, "cmt len:", cmt.length);

// simulate: chunk1 = hello frame, chunk2 = cmt frame (separate TCP chunks)
let buf = clientFrame(hello);
const f1 = tryReadFrame(buf);
console.log("f1:", f1 && { opcode: f1.opcode, len: f1.data.length, json: f1.data.toString().slice(0, 40) });
buf = f1 ? f1.rest : buf;
buf = Buffer.concat([buf, clientFrame(cmt)]);
console.log("buf before f2:", buf.length, "first bytes:", [...buf.subarray(0, 8)]);
const f2 = tryReadFrame(buf);
if (!f2) { console.log("F2 NULL (incomplete?)"); process.exit(1); }
console.log("f2:", { opcode: f2.opcode, len: f2.data.length });
try {
  const m = JSON.parse(f2.data.toString("utf8"));
  console.log("F2 JSON OK:", m.type, m.comment.text);
} catch (e) {
  console.log("F2 JSON FAIL:", e.message);
  console.log("F2 raw (hex):", f2.data.toString("hex").slice(0, 120));
  console.log("F2 raw:", JSON.stringify(f2.data.toString("utf8").slice(0, 120)));
}
