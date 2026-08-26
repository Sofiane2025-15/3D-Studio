/* ======================= Standio â€” 3D Event Stand Review ======================= */
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { initializeApp } from "firebase/app";
import { getAuth, signInWithPopup, GoogleAuthProvider, onAuthStateChanged, signOut } from "firebase/auth";
import { getStorage, ref as storageRef, uploadBytes, uploadBytesResumable, getDownloadURL } from "firebase/storage";
import {
  getFirestore, collection, doc, onSnapshot, setDoc, addDoc, updateDoc, deleteDoc,
  arrayUnion, serverTimestamp,
} from "firebase/firestore";
import { firebaseConfig } from "./firebase-config.js";

/* ------------------------------- helpers ------------------------------- */
const $ = (s) => document.querySelector(s);
function el(tag, cls, html) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (html != null) n.innerHTML = html;
  return n;
}
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const initials = (name) => (String(name).trim().split(/\s+/).slice(0, 2).map((p) => (p[0] || "").toUpperCase()).join("") || "?");
function timeAgo(ts) {
  const s = Math.max(0, (Date.now() - ts) / 1000);
  if (s < 45) return "just now";
  if (s < 3600) return Math.round(s / 60) + "m ago";
  if (s < 86400) return Math.round(s / 3600) + "h ago";
  return new Date(ts).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}
function toast(msg, kind = "ok") {
  const t = el("div", "toast " + kind, esc(msg));
  $("#toasts").appendChild(t);
  requestAnimationFrame(() => t.classList.add("in"));
  setTimeout(() => { t.classList.remove("in"); setTimeout(() => t.remove(), 300); }, 2600);
}
function uid() {
  return (crypto.randomUUID ? crypto.randomUUID() : "id-" + Date.now() + Math.random().toString(36).slice(2)).replace(/-/g, "").slice(0, 24);
}

const ICONS = {
  pin: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 21s-6.5-5.4-6.5-10.3a6.5 6.5 0 1 1 13 0C18.5 15.6 12 21 12 21z"/><circle cx="12" cy="10.5" r="2.3"/></svg>',
  upload: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"/><path d="M12 15V4m0 0L7 9m5-5 5 5"/></svg>',
  link: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M10 13.5a5 5 0 0 0 7.1 0l2.4-2.4a5 5 0 0 0-7-7.1l-1.4 1.3"/><path d="M14 10.5a5 5 0 0 0-7.1 0l-2.4 2.4a5 5 0 0 0 7 7.1l1.4-1.3"/></svg>',
  rotate: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 1 1-2.6-6.4"/><path d="M21 3v6h-6"/></svg>',
  reset: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="6.5"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3"/></svg>',
  camera: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 8.5h3.2L8.5 5.5h7L17.8 8.5H21a1 1 0 0 1 1 1V19a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V9.5a1 1 0 0 1 1-1z"/><circle cx="12" cy="13.8" r="3.4"/></svg>',
  share: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="18" cy="5" r="2.5"/><circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="19" r="2.5"/><path d="m8.2 10.8 7.6-4.4m-7.6 6.8 7.6 4.4"/></svg>',
  check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="m5 13 4 4L19 7"/></svg>',
  x: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg>',
  clock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/></svg>',
  alert: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M10.3 4.2 2.6 17.6A2 2 0 0 0 4.4 20.5h15.2a2 2 0 0 0 1.8-2.9L13.7 4.2a2 2 0 0 0-3.4 0z"/><path d="M12 9.5v4M12 17h.01"/></svg>',
  locate: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="6.5"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3"/></svg>',
  trash: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16M9.5 7V5a1 1 0 0 1 1-1h3a1 1 0 0 1 1 1v2M6.5 7l.9 12.1a1 1 0 0 0 1 .9h7.2a1 1 0 0 0 1-.9L17.5 7"/><path d="M10 11v6M14 11v6"/></svg>',
  sparkle: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2.6l2 5.1 5.2 2-5.2 2-2 5.1-2-5.1-5.2-2 5.2-2 2-5.1z"/><path d="M19 14l1 2.5 2.5 1-2.5 1-1 2.5-1-2.5-2.5-1 2.5-1 1-2.5z" opacity=".7"/></svg>',
  ruler: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 17 17 3l4 4L7 21l-4-4z"/><path d="m7.5 12.5 1.6 1.6M10.5 9.5l1.6 1.6M13.5 6.5l1.6 1.6"/></svg>',
  layers: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m12 3 9 5-9 5-9-5 9-5z"/><path d="m3 13.5 9 5 9-5"/></svg>',
  image: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3.5" width="18" height="14" rx="2.5"/><path d="M3 15.5l4.2-4 4.2 3.2 3.2-2.4 6.4 5.2"/><circle cx="15.8" cy="8.2" r="1.4" fill="currentColor" stroke="none"/></svg>',
  eye: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M1.5 12s4-5.8 10.5-5.8S22.5 12 22.5 12s-4 5.8-10.5 5.8S1.5 12 1.5 12z"/><circle cx="12" cy="12" r="3.2"/></svg>',
  arrow: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h13"/><path d="M13 6l6 6-6 6"/></svg>',
  callout: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M7 8h10a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2h-3l-3 3v-3H7a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2z"/></svg>',
  area: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="4" width="16" height="16" rx="2"/><path d="M9 9h6v6H9z" opacity=".5"/></svg>',
  dimension: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12h18"/><path d="M7 8l-3 4 3 4"/><path d="M17 8l3 4-3 4"/><path d="M12 3v4M12 17v4"/></svg>',
  reply: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M9 10H7a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2v-2"/><path d="M15 5l4 4-6 6H9v-4l6-6z"/></svg>',
  bookmark: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M7 4a1 1 0 0 1 1-1h8a1 1 0 0 1 1 1v16l-5-3-5 3V4z"/></svg>',
  filter: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M4 6h16l-6 7v4l-4 2v-6L4 6z"/></svg>',
  zap: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M13 2L4 14h6l-1 8 9-12h-6l1-8z"/></svg>',
  shield: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l7 4v5c0 4-2.8 7-7 8-4.2-1-7-4-7-8V7l7-4z"/><path d="M9 12l2 2 4-4"/></svg>',
  human: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="5.2" r="2.8"/><path d="M8.2 10.2a4 4 0 0 0-1.6 3.2v3.8h2v-3.5h6v3.5h2v-3.8a4 4 0 0 0-1.6-3.2l-3.4-1.8-3.4 1.8z"/></svg>',
  ar: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M4 8V6a2 2 0 0 1 2-2h2"/><path d="M16 4h2a2 2 0 0 1 2 2v2"/><path d="M20 16v2a2 2 0 0 1-2 2h-2"/><path d="M8 20H6a2 2 0 0 1-2-2v-2"/><path d="M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z"/><path d="M12 9v-1M12 16v1M9 12H8M16 12h1"/></svg>',
};
$("#shareBtn").innerHTML = ICONS.share;
$("#btnComment").innerHTML = ICONS.pin + "<span>Comment</span>";
$("#btnUpload").innerHTML = ICONS.upload + "<span>Replace</span>";
$("#btnUrl").innerHTML = ICONS.link;
$("#btnRotate").innerHTML = ICONS.rotate;
$("#btnReset").innerHTML = ICONS.reset;
$("#btnShot").innerHTML = ICONS.camera;
$("#btnMeasure").innerHTML = ICONS.ruler + "<span>Measure</span>";
$("#btnVersions").innerHTML = ICONS.layers;
$("#btnAI").innerHTML = ICONS.sparkle + "<span>Run AI review</span>";
$("#btnApprove").innerHTML = ICONS.check + "<span>Approve</span>";
$("#btnChanges").innerHTML = ICONS.alert + "<span>Request changes</span>";

/* ------------------------------- Firebase ------------------------------- */
let firebaseApp = null, firebaseAuth = null, firebaseStorage = null;
let firebaseReady = false;
try {
  if (firebaseConfig.apiKey && !firebaseConfig.apiKey.startsWith("YOUR_")) {
    firebaseApp = initializeApp(firebaseConfig);
    firebaseAuth = getAuth(firebaseApp);
    firebaseStorage = getStorage(firebaseApp);
    firebaseReady = true;
  }
} catch (e) { console.warn("[firebase] init failed:", e.message); }

/* ------------------------------- Firestore realtime layer ------------------------------- */
const fdb = firebaseReady ? getFirestore(firebaseApp) : null;
const fbSync = { on: false, unsubs: [], projectId: null };

function metaRef(pid) { return doc(fdb, "projects", pid, "meta", "main"); }
function commentsCol(pid) { return collection(fdb, "projects", pid, "comments"); }

async function ensureProject(pid, name, createdBy) {
  if (!fdb) return;
  try { await setDoc(doc(fdb, "projects", pid), { name: name || "Default Project", createdAt: Date.now(), createdBy: createdBy || "Standio" }, { merge: true }); }
  catch (e) { console.warn("[fs] ensureProject:", e.message); }
}

function stopFbSync() {
  fbSync.unsubs.forEach(u => { try { u(); } catch {} });
  fbSync.unsubs = [];
  fbSync.on = false;
}

function startFbSync(pid) {
  if (!fdb) return;
  stopFbSync();
  fbSync.on = true;
  fbSync.projectId = pid;
  currentProjectId = pid;

  // projects list
  fbSync.unsubs.push(onSnapshot(collection(fdb, "projects"), (snap) => {
    const list = [];
    snap.forEach(d => list.push({ id: d.id, ...d.data() }));
    list.sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
    if (list.length) {
      projectsList = list;
      const cur = list.find(p => p.id === currentProjectId);
      const chip = $("#projectChipName");
      if (chip && cur) chip.textContent = cur.name;
      if (!list.some(p => p.id === currentProjectId)) {
        location.href = "/app?p=" + encodeURIComponent(list[0].id);
      }
    }
  }, err => console.warn("[fs] projects:", err.message)));

  // meta — approvals / workflow / models / activeModel
  fbSync.unsubs.push(onSnapshot(metaRef(pid), (snap) => {
    const d = snap.data() || {};
    state.approvals = d.approvals || {};
    state.workflow = d.workflow || { stage: "draft", history: [] };
    state.models = d.models || [{ id: "default", name: "event_stand.glb", url: "/models/event_stand.glb" }];
    const prevUrl = state.activeModel ? state.activeModel.url : null;
    state.activeModel = d.activeModel || state.models[state.models.length - 1];
    renderApprovals();
    renderVersions?.();
    if ($("#versionsModal") && !$("#versionsModal").classList.contains("hidden")) renderVersions();
    if (state.activeModel && state.activeModel.url !== loadedModelUrl) {
      $("#aiResults").innerHTML = "";
      loadModel(state.activeModel.url, state.activeModel.name);
    }
    void prevUrl;
  }, err => console.warn("[fs] meta:", err.message)));

  // comments ordered by ts
  fbSync.unsubs.push(onSnapshot(commentsCol(pid), (snap) => {
    const arr = [];
    snap.forEach(d => arr.push(d.data()));
    arr.sort((a, b) => (a.ts || 0) - (b.ts || 0));
    state.comments = arr;
    renderComments();
  }, err => console.warn("[fs] comments:", err.message)));
}

/* route legacy send() messages to Firestore when the FB backend is active */
function fbHandle(m) {
  const pid = fbSync.projectId; 
  if (!pid) return;
  (async () => {
    try {
      if (m.type === "comment:add") {
        const c = m.comment;
        await setDoc(doc(fdb, "projects", pid, "comments", c.id), JSON.parse(JSON.stringify(c)));
      } else if (m.type === "comment:update") {
        const patch = {};
        if ("status" in m.patch) { patch.status = m.patch.status; patch.resolved = m.patch.status !== "open"; }
        if ("resolved" in m.patch) { patch.resolved = !!m.patch.resolved; patch.status = m.patch.resolved ? "resolved" : "open"; }
        if ("assignedTo" in m.patch) patch.assignedTo = m.patch.assignedTo || null;
        if ("severity" in m.patch) patch.severity = m.patch.severity || null;
        if (Object.keys(patch).length) await updateDoc(doc(fdb, "projects", pid, "comments", m.id), patch);
      } else if (m.type === "comment:reply") {
        const r = { id: uid(), author: me.name, authorHue: me.hue, text: String(m.reply.text).slice(0, 1000), ts: Date.now() };
        await updateDoc(doc(fdb, "projects", pid, "comments", m.id), { replies: arrayUnion(r) });
      } else if (m.type === "comment:delete") {
        await deleteDoc(doc(fdb, "projects", pid, "comments", m.id));
      } else if (m.type === "approval:set") {
        if (m.status == null) await updateDoc(metaRef(pid), { [`approvals.${me.id}`]: null });
        else await updateDoc(metaRef(pid), { [`approvals.${me.id}`]: { name: me.name, hue: me.hue, status: m.status, note: String(m.note || "").slice(0, 500), ts: Date.now() } });
      } else if (m.type === "workflow:set-stage") {
        const stages = ["draft","internal","client","venue","fabrication"];
        if (!stages.includes(m.stage)) return;
        const entry = { from: state.workflow?.stage || "draft", to: m.stage, by: me.name, ts: Date.now() };
        const hist = [...(state.workflow?.history || []), entry].slice(-50);
        await updateDoc(metaRef(pid), { workflow: { stage: m.stage, history: hist } });
      } else if (m.type === "model:set-active") {
        const t = state.models.find(x => x.id === m.id);
        if (t) await updateDoc(metaRef(pid), { activeModel: t });
      }
    } catch (e) { toast("Sync failed: " + e.message, "err"); console.warn("[fbHandle]", e); }
  })();
}

/* ------------------------------- identity ------------------------------- */
const store = {
  get me() { try { return JSON.parse(localStorage.getItem("standio:me") || "null"); } catch { return null; } },
  set me(v) { localStorage.setItem("standio:me", JSON.stringify(v)); },
};
function ensureMe() {
  let me = store.me;
  if (!me || !me.name) {
    me = { id: uid(), name: "Guest " + Math.floor(100 + Math.random() * 900), hue: Math.floor(Math.random() * 360) };
    store.me = me;
  }
  return me;
}
let me = ensureMe();

/* Firebase Auth — Google sign-in + login-first gate */
function showAuthModal() {
  $("#authModal").classList.remove("hidden");
  setTimeout(() => $("#authNameInput").focus(), 50);
}
function hideAuthModal() { $("#authModal").classList.add("hidden"); }

function unlockApp() {
  const gate = $("#authGate");
  if (gate) gate.classList.add("gone");
}
function lockApp() {
  const gate = $("#authGate");
  if (gate) gate.classList.remove("gone");
}

async function signInGoogle() {
  if (!firebaseReady) { toast("Firebase not configured — add config to firebase-config.js", "err"); return; }
  try {
    await signInWithPopup(firebaseAuth, new GoogleAuthProvider());
    hideAuthModal();
    toast("Signed in");
  } catch (e) {
    if (e.code !== "auth/popup-closed-by-user") toast("Sign-in failed: " + e.message, "err");
  }
}

if (firebaseReady) {
  onAuthStateChanged(firebaseAuth, (user) => {
    if (user) {
      const photoURL = user.photoURL || null;
      const displayName = user.displayName || me.name;
      me = { ...me, name: displayName, uid: user.uid, photoURL, email: user.email, isGoogle: true };
      store.me = me;
      renderMe();
      unlockApp();
      if (wsReady) sendRaw({ type: "hello", id: me.id, name: me.name, hue: me.hue, photoURL, projectId: currentProjectId });
    } else {
      lockApp();
    }
  });
} else {
  unlockApp(); // no firebase → app open
}

$("#gateGoogleBtn").addEventListener("click", signInGoogle);
$("#btnGoogleSignIn").addEventListener("click", signInGoogle);
$("#authGuestBtn").addEventListener("click", () => {
  const name = $("#authNameInput").value.trim();
  if (!name) { toast("Enter a name", "err"); return; }
  me = { ...me, name: name.slice(0, 40) };
  store.me = me;
  renderMe();
  hideAuthModal();
  if (wsReady) sendRaw({ type: "hello", id: me.id, name: me.name, hue: me.hue, projectId: currentProjectId });
  toast("Welcome, " + me.name);
});

function handleGuestJoin() {
  const customName = $("#gateGuestName")?.value.trim();
  if (customName) {
    me = { ...me, name: customName.slice(0, 40) };
    store.me = me;
    renderMe();
  }
  unlockApp();
  if (wsReady) sendRaw({ type: "hello", id: me.id, name: me.name, hue: me.hue, projectId: currentProjectId });
  toast("Welcome, " + me.name);
}

$("#gateGuestBtn")?.addEventListener("click", handleGuestJoin);
$("#gateGuestName")?.addEventListener("keydown", (e) => {
  if (e.key === "Enter") {
    e.preventDefault();
    handleGuestJoin();
  }
});
$("#authCancel")?.addEventListener("click", hideAuthModal);
$("#authModal")?.addEventListener("click", (e) => { if (e.target.id === "authModal") hideAuthModal(); });

function renderMe() {
  const img = $("#meAvatarImg");
  const avatar = $("#meAvatar");
  if (me.photoURL && img) {
    img.src = me.photoURL;
    img.classList.remove("hidden");
    avatar.style.display = "none";
  } else {
    if (img) img.classList.add("hidden");
    if (avatar) { avatar.style.display = ""; avatar.textContent = initials(me.name); avatar.style.background = `hsl(${me.hue} 62% 46%)`; }
  }
  const nameEl = $("#meName");
  if (nameEl) nameEl.textContent = me.name;
  const umName = $("#umUserName");
  if (umName) umName.textContent = me.name;
  const umEmail = $("#umUserEmail");
  if (umEmail) umEmail.textContent = me.email || (me.isGoogle ? "Google Account" : "Guest Reviewer");
}

/* ------------------------------- share modal ------------------------------- */
function openShareModal() {
  const curPid = currentProjectId || "default";
  const url = new URL(location.href);
  url.pathname = "/app";
  url.searchParams.set("p", curPid);
  const shareStr = url.toString();
  
  $("#shareUrl").value = shareStr;
  $("#shareCopyBtn").textContent = "Copy link";
  const qr = $("#shareQr");
  if (qr) qr.classList.add("hidden");
  $("#shareModal").classList.remove("hidden");
}
$("#shareBtn")?.addEventListener("click", openShareModal);
$("#shareClose")?.addEventListener("click", () => $("#shareModal").classList.add("hidden"));
$("#shareModal")?.addEventListener("click", (e) => { if (e.target.id === "shareModal") $("#shareModal").classList.add("hidden"); });

$("#shareCopyBtn")?.addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText($("#shareUrl").value);
    $("#shareCopyBtn").textContent = "Copied ✓";
    toast("Share link copied to clipboard");
    setTimeout(() => { const b = $("#shareCopyBtn"); if (b) b.textContent = "Copy link"; }, 2500);
  } catch { toast("Copy failed", "err"); }
});

$("#shareQrBtn")?.addEventListener("click", () => {
  const url = $("#shareUrl").value;
  const qr = $("#shareQr");
  const img = $("#shareQrImg");
  img.src = "https://api.qrserver.com/v1/create-qr-code/?size=240x240&data=" + encodeURIComponent(url);
  qr.classList.toggle("hidden");
});

$("#shareEmailBtn")?.addEventListener("click", () => {
  const url = $("#shareUrl").value;
  const curName = (projectsList.find(p => p.id === currentProjectId) || {}).name || "3D Event Stand";
  window.open("mailto:?subject=" + encodeURIComponent("Review 3D Stand: " + curName) + "&body=" + encodeURIComponent("Hi team,\n\nPlease review the 3D event stand and leave your feedback pins and approvals here:\n\n" + url + "\n\nBest,"), "_blank");
});

$("#shareEmbedBtn")?.addEventListener("click", async () => {
  const url = $("#shareUrl").value;
  const embed = '<iframe src="' + url + '" width="100%" height="600" frameborder="0" allow="accelerometer; autoplay; encrypted-media; gyroscope"></iframe>';
  try {
    await navigator.clipboard.writeText(embed);
    toast("Embed iframe snippet copied");
  } catch { toast("Copy failed", "err"); }
});

/* ------------------------------- projects — multi-project workspace ------------------------------- */
let projectsList = [{ id: "default", name: "Default Project" }];
const urlPid = new URLSearchParams(location.search).get("p");
let currentProjectId = urlPid || "default";

async function fetchProjects() {
  try {
    if (fdb) {
      // Handled via realtime onSnapshot in startFbSync
      return;
    }
    const res = await fetch("/api/projects");
    const j = await res.json();
    if (Array.isArray(j.projects) && j.projects.length) {
      projectsList = j.projects;
      if (!projectsList.some(p => p.id === currentProjectId)) {
        currentProjectId = projectsList[0].id;
      }
      const chipName = projectsList.find(p => p.id === currentProjectId)?.name;
      if (chipName) { const el = $("#projectChipName"); if (el) el.textContent = chipName; }
    }
  } catch {}
}

function renderProjects() {
  const list = $("#projectList");
  if (!list) return;
  list.innerHTML = "";
  projectsList.forEach(p => {
    const isCur = p.id === currentProjectId;
    const row = el("div", "project-row" + (isCur ? " active" : ""));
    const createdStr = p.createdAt ? timeAgo(p.createdAt) : "Default";
    row.innerHTML = `
      <div class="project-row-head">
        <span class="project-name">${esc(p.name)}</span>
        ${isCur ? '<span class="pill ok">Active</span>' : '<button class="btn-ghost vbtn" data-act="switch">Open</button>'}
      </div>
      <div class="project-meta-row">
        <span class="project-id">${esc(p.id)}</span>
        <span>${esc(p.createdBy || "Team")} · ${createdStr}</span>
      </div>
    `;
    row.querySelector('[data-act="switch"]')?.addEventListener("click", (e) => {
      e.stopPropagation();
      location.href = "/app?p=" + encodeURIComponent(p.id);
    });
    if (!isCur) {
      row.addEventListener("click", () => {
        location.href = "/app?p=" + encodeURIComponent(p.id);
      });
    }
    list.appendChild(row);
  });
}

$("#projectChip")?.addEventListener("click", () => {
  renderProjects();
  $("#projectModal").classList.remove("hidden");
});

$("#projectCreateBtn")?.addEventListener("click", async () => {
  const name = $("#projectNameInput").value.trim();
  if (!name) { toast("Please enter a project name", "err"); return; }
  const btn = $("#projectCreateBtn");
  btn.disabled = true;
  try {
    if (fdb) {
      const pid = "prj_" + Math.random().toString(16).slice(2, 12);
      await setDoc(doc(fdb, "projects", pid), { name: name.slice(0, 60), createdAt: Date.now(), createdBy: me.name });
      await setDoc(metaRef(pid), { approvals: {}, workflow: { stage: "draft", history: [] } }, { merge: true });
      $("#projectNameInput").value = "";
      toast("Project created: " + name);
      location.href = "/app?p=" + encodeURIComponent(pid);
    } else {
      const res = await fetch("/api/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: name.slice(0, 60), createdBy: me.name }),
      });
      const j = await res.json();
      if (j.project) {
        $("#projectNameInput").value = "";
        toast("Project created: " + j.project.name);
        location.href = "/app?p=" + encodeURIComponent(j.project.id);
      } else toast(j.error || "Create failed", "err");
    }
  } catch (e) { toast("Create failed: " + e.message, "err"); }
  btn.disabled = false;
});

["projectModal"].forEach(id => {
  const el = $("#" + id);
  if (el) el.addEventListener("click", (e) => { if (e.target.id === id) el.classList.add("hidden"); });
});
$("#projectClose")?.addEventListener("click", () => $("#projectModal").classList.add("hidden"));

/* ------------------------------- user menu — rename / projects / sign out ------------------------------- */
function toggleUserMenu(show) {
  const m = $("#userMenu");
  if (!m) return;
  m.classList.toggle("hidden", show === undefined ? m.classList.contains("hidden") : !show);
}
$("#meChip")?.addEventListener("click", (e) => {
  e.stopPropagation();
  toggleUserMenu();
});
document.addEventListener("click", (e) => {
  if (!e.target.closest("#userMenu") && !e.target.closest("#meChip")) toggleUserMenu(false);
});
$("#umRename")?.addEventListener("click", () => {
  toggleUserMenu(false);
  $("#renameInput").value = me.name;
  $("#renameModal").classList.remove("hidden");
  setTimeout(() => { const i = $("#renameInput"); i.focus(); i.select(); }, 50);
});
$("#umProjects")?.addEventListener("click", () => {
  toggleUserMenu(false);
  renderProjects();
  $("#projectModal").classList.remove("hidden");
});
$("#umSignout")?.addEventListener("click", async () => {
  toggleUserMenu(false);
  try { if (firebaseReady && firebaseAuth?.currentUser) await signOut(firebaseAuth); } catch (_) {}
  localStorage.removeItem("standio:me");
  location.href = "/";
});

/* ------------------------------- AI — digest + smart triage ------------------------------- */
$("#btnDigest").addEventListener("click", async () => {
  const card = $("#digestCard");
  const btn = $("#btnDigest");
  btn.disabled = true;
  card.classList.remove("hidden");
  card.innerHTML = '<div class="digest-loading"><i></i><i></i><i></i></div>';
  try {
    // send rendered open comments in the body — keeps the server proxy stateless
    const open = state.comments.filter(c => c.status !== "resolved" && c.status !== "verified");
    const text = open.map(c =>
      `- [${c.severity || "none"}|${c.type}] ${c.author}${c.assignedTo ? " → @" + c.assignedTo : ""}: ${String(c.text).replace(/\s+/g, " ").slice(0, 300)}`
    ).join("\n").slice(0, 6000);
    const res = await fetch("/api/ai/digest", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ projectId: currentProjectId, commentsText: text, count: open.length }),
    });
    const j = await res.json();
    if (!res.ok) {
      card.innerHTML = '<div class="digest-err">' + esc(j.error || "AI unavailable") + (res.status === 501 ? " — add API keys in .env" : "") + '</div>';
    } else if (j.empty) {
      card.innerHTML = '<div class="digest-empty">No open feedback to summarize — inbox zero.</div>';
    } else {
      const sections = String(j.digest).split(/\n(?=BLOCKERS:|THEMES:|NEXT ACTIONS:)/g);
      const renderSec = (s) => {
        const m = s.match(/^(BLOCKERS|THEMES|NEXT ACTIONS):\s*([\s\S]*)$/);
        if (!m) return "";
        const label = m[1] === "BLOCKERS" ? "Blockers" : m[1] === "THEMES" ? "Themes" : "Next actions";
        const cls = m[1] === "BLOCKERS" ? "d-blockers" : m[1] === "THEMES" ? "d-themes" : "d-actions";
        const items = m[2].split("\n").map(x => x.replace(/^[-•*\d.]+\s*/, "").trim()).filter(Boolean);
        return `<div class="digest-sec ${cls}"><b>${label}</b><ul>${items.map(i => `<li>${esc(i)}</li>`).join("")}</ul></div>`;
      };
      card.innerHTML = `<div class="digest-head"><b>AI Digest</b><span>${j.count} open</span><button class="mini del" id="digestClose">${ICONS.x}</button></div>` +
        sections.map(renderSec).join("");
      $("#digestClose").addEventListener("click", () => card.classList.add("hidden"));
    }
  } catch (e) {
    card.innerHTML = '<div class="digest-err">' + esc(e.message) + '</div>';
  }
  btn.disabled = false;
});

$("#btnTriage").addEventListener("click", async () => {
  const text = $("#composeText").value.trim();
  if (!text) { toast("Write your comment first", "err"); return; }
  const btn = $("#btnTriage");
  btn.disabled = true;
  btn.classList.add("busy");
  try {
    const res = await fetch("/api/ai/triage", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text }),
    });
    const j = await res.json();
    if (!res.ok) { toast(j.error || "AI unavailable", "err"); }
    else {
      if (j.severity) $("#composeSeverity").value = j.severity;
      if (j.assignee) $("#composeAssignee").value = j.assignee;
      toast(j.reason ? "Triaged: " + j.reason : "Triaged");
    }
  } catch (e) { toast("Triage failed: " + e.message, "err"); }
  btn.disabled = false;
  btn.classList.remove("busy");
});

/* ------------------------------- state â€” advanced ------------------------------- */
const state = {
  comments: [],
  approvals: {},
  models: [],
  activeModel: { name: "event_stand.glb", url: "/models/event_stand.glb" },
  users: [],
  workflow: { stage: "draft", history: [] },
};
let compare = { active: false, id: null, name: null, url: null, loadedUrl: null, boxB: null };
let selectedPin = null;
let pendingChoice = null;
let commentMode = false;
let inboxFilter = "all"; // all | mine | open | resolved
const WORKFLOW_STAGES = ["draft","internal","client","venue","fabrication"];
const WORKFLOW_LABELS = { draft:"Draft", internal:"Internal", client:"Client", venue:"Venue", fabrication:"Fab" };

/* ------------------------------- 3D scene ------------------------------- */
const stage = $("#stage");
const canvas = $("#gl");
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setClearColor(0x000000, 0);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0xf7f7f8, 12, 26);

const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 100);
camera.position.set(5.4, 3.0, 6.2);

const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;

const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.target.set(0, 1.05, 0);
controls.minDistance = 2.0;
controls.maxDistance = 18;
controls.maxPolarAngle = Math.PI * 0.52;
controls.autoRotateSpeed = 0.9;
// broadcast camera for live frustum presence (throttled)
let _lastCamSend = 0;
controls.addEventListener("change", ()=>{
  const now = Date.now();
  if (now - _lastCamSend < 180) return;
  _lastCamSend = now;
  if (!fbSync.on && wsReady) sendRaw({ type: "presence:camera", pos: [camera.position.x,camera.position.y,camera.position.z], target: [controls.target.x,controls.target.y,controls.target.z], fov: camera.fov });
});

const hemi = new THREE.HemisphereLight(0xffffff, 0xefeff2, 0.5);
scene.add(hemi);
const key = new THREE.DirectionalLight(0xffffff, 1.15);
key.position.set(5, 8, 4);
key.castShadow = true;
key.shadow.mapSize.set(2048, 2048);
key.shadow.camera.left = -6; key.shadow.camera.right = 6;
key.shadow.camera.top = 6; key.shadow.camera.bottom = -6;
key.shadow.camera.near = 1; key.shadow.camera.far = 25;
key.shadow.bias = -0.0005;
key.shadow.radius = 4;
scene.add(key);
const rim = new THREE.DirectionalLight(0xcbd5e1, 0.22);
rim.position.set(-6, 4, -5);
scene.add(rim);

const groundShadow = new THREE.Mesh(
  new THREE.CircleGeometry(7, 64),
  new THREE.ShadowMaterial({ opacity: 0.09 })
);
groundShadow.rotation.x = -Math.PI / 2;
groundShadow.position.y = 0.002;
groundShadow.receiveShadow = true;
scene.add(groundShadow);

const grid = new THREE.GridHelper(12, 12, 0xd9d9e0, 0xececf1);
grid.position.y = 0.001;
grid.material.transparent = true;
grid.material.opacity = 0.55;
scene.add(grid);

const ring = new THREE.Mesh(
  new THREE.RingGeometry(1.9, 1.94, 64),
  new THREE.MeshBasicMaterial({ color: 0xc9c5c0, transparent: true, opacity: 0.35, side: THREE.DoubleSide })
);
ring.rotation.x = -Math.PI / 2;
ring.position.y = 0.003;
scene.add(ring);

const modelRoot = new THREE.Group();
scene.add(modelRoot);
const rootB = new THREE.Group();
scene.add(rootB);
let modelBox = null;
let loadedModelUrl = null;
let modelStats = null;

const loader = new GLTFLoader();

function clearRoot(root) {
  for (const child of [...root.children]) {
    root.remove(child);
    child.traverse((o) => {
      if (o.isMesh) {
        o.geometry.dispose();
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        mats.forEach((m) => m.dispose());
      }
    });
  }
}

function currentViewBox() {
  if (compare.active && compare.boxB && modelBox) {
    return new THREE.Box3().copy(modelBox).union(compare.boxB);
  }
  return modelBox;
}

function loadModelInto(url, name, root, isCompare) {
  toast("Loading " + name + (isCompare ? " for comparisonâ€¦" : "â€¦"), "info");
  loader.load(
    url,
    (gltf) => {
      clearRoot(root);
      const model = gltf.scene || gltf.scenes[0];
      // keep real-world meters: 1 unit = 1m (human 1.7m). Only normalize extremes to stay viewable.
      const bbox = new THREE.Box3().setFromObject(model);
      let size = bbox.getSize(new THREE.Vector3());
      let maxDim = Math.max(size.x, size.y, size.z) || 1;
      let scale = 1;
      if (maxDim > 16) scale = 12 / maxDim; // huge stands -> fit to 12m
      else if (maxDim < 0.4) scale = 2.2 / maxDim; // tiny -> blow to 2.2m
      if (scale !== 1) model.scale.setScalar(scale);
      const bbox2 = new THREE.Box3().setFromObject(model);
      const c2 = bbox2.getCenter(new THREE.Vector3());
      model.position.x -= c2.x;
      model.position.z -= c2.z;
      model.position.y -= bbox2.min.y;
      root.add(model);
      root.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
      if (isCompare) {
        const sizeA = modelBox ? modelBox.getSize(new THREE.Vector3()) : new THREE.Vector3();
        const sizeB = new THREE.Vector3();
        new THREE.Box3().setFromObject(model).getSize(sizeB);
        root.position.x = -(sizeA.x / 2 + sizeB.x / 2 + 0.9);
        compare.loadedUrl = url;
        compare.boxB = new THREE.Box3().setFromObject(root);
      } else {
        root.position.x = 0;
        modelBox = new THREE.Box3().setFromObject(root);
        loadedModelUrl = url;
        $("#modelName").textContent = name;
        clearMeasurements();
        analyzeModel(model);
        toast("Model loaded: " + name);
      }
      fitCameraTo(currentViewBox(), true);
    },
    undefined,
    () => toast("Failed to load " + name, "err")
  );
}

function loadModel(url, name) {
  if (url === loadedModelUrl) return;
  loadModelInto(url, name, modelRoot, false);
}

function fitCameraTo(bbox, animate) {
  const c = bbox.getCenter(new THREE.Vector3());
  const s = bbox.getSize(new THREE.Vector3());
  const radius = Math.max(s.x, s.y, s.z) * 0.5 + 0.22;
  const dist = (radius / Math.tan(THREE.MathUtils.degToRad(camera.fov * 0.5))) * 0.82;
  const dir = new THREE.Vector3(0.62, 0.38, 0.82).normalize();
  const pos = c.clone().add(dir.multiplyScalar(dist));
  if (animate) tweenCamera(pos, c);
  else { camera.position.copy(pos); controls.target.copy(c); }
}

let camTween = null;
function tweenCamera(toPos, toTarget, toFov = null) {
  camTween = {
    fromPos: camera.position.clone(), toPos,
    fromT: controls.target.clone(), toT: toTarget,
    fromFov: camera.fov, toFov: toFov != null ? toFov : camera.fov,
    t: 0
  };
}
const easeInOutCubic = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
function updateTween(dt) {
  if (!camTween) return;
  camTween.t = Math.min(1, camTween.t + dt / 0.7);
  const k = easeInOutCubic(camTween.t);
  camera.position.lerpVectors(camTween.fromPos, camTween.toPos, k);
  controls.target.lerpVectors(camTween.fromT, camTween.toT, k);
  if (camTween.fromFov !== camTween.toFov) {
    camera.fov = THREE.MathUtils.lerp(camTween.fromFov, camTween.toFov, k);
    camera.updateProjectionMatrix();
  }
  if (camTween.t >= 1) camTween = null;
}
function flyTo(pos) {
  const dir = new THREE.Vector3().subVectors(camera.position, controls.target).normalize();
  tweenCamera(pos.clone().add(dir.multiplyScalar(3.4)), pos.clone(), null);
}

/* pin compose marker â€” Apple blue */
const marker = new THREE.Mesh(
  new THREE.SphereGeometry(0.045, 20, 20),
  new THREE.MeshBasicMaterial({ color: 0x0071e3 })
);
marker.visible = false;
scene.add(marker);
const markerRing = new THREE.Mesh(
  new THREE.TorusGeometry(0.09, 0.008, 8, 40),
  new THREE.MeshBasicMaterial({ color: 0x0071e3, transparent: true, opacity: 0.5 })
);
markerRing.visible = false;
scene.add(markerRing);

/* ------------------------------- picking â€” advanced (point+normal+camera) ------------------------------- */
const raycaster = new THREE.Raycaster();
const ndc = new THREE.Vector2();
function captureCamera() {
  return {
    pos: [camera.position.x, camera.position.y, camera.position.z],
    target: [controls.target.x, controls.target.y, controls.target.z],
    fov: camera.fov,
  };
}
function pickInfo(ev) {
  const r = canvas.getBoundingClientRect();
  ndc.set(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
  raycaster.setFromCamera(ndc, camera);
  const hits = raycaster.intersectObjects(modelRoot.children, true);
  if (hits.length) {
    const h = hits[0];
    const n = h.face ? h.face.normal.clone().transformDirection(h.object.matrixWorld).normalize() : new THREE.Vector3(0,1,0);
    return { point: h.point.clone(), normal: n, camera: captureCamera() };
  }
  const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -1.1);
  const p = new THREE.Vector3();
  if (raycaster.ray.intersectPlane(plane, p) && p.length() < 12) {
    return { point: p.clone(), normal: new THREE.Vector3(0,1,0), camera: captureCamera() };
  }
  return null;
}
function pickPoint(ev) {
  const info = pickInfo(ev);
  return info ? info.point : null;
}

/* ------------------------------- pins ------------------------------- */
const pinLayer = $("#pinLayer");
const pinEls = new Map();
const _v = new THREE.Vector3();

function createPin(c) {
  const hasImg = !!c.imageUrl;
  const t = c.type || "pin";
  const p = el("div", "pin type-" + t + (c.resolved ? " resolved" : "") + (hasImg ? " has-image" : "") + (c.severity==="blocker" ? " severity-blocker" : ""));
  p.style.setProperty("--c", `hsl(${c.authorHue || 220} 62% 46%)`);
  const badge = hasImg ? '<i class="pin-img" aria-hidden="true"><svg viewBox="0 0 16 16" fill="none" stroke="white" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="1.5" y="2.5" width="13" height="9.5" rx="1.8"/><path d="M1.5 9.2l3-2.7 2.8 2 2.1-1.5 4.1 3.2"/><circle cx="11" cy="5.2" r="1" fill="white" stroke="none"/></svg></i>' : "";
  const sevDot = c.severity ? `<i class="pin-sev sev-${c.severity}" title="${c.severity}"></i>` : "";
  p.innerHTML = "<span>1</span>" + badge + sevDot;
  p.title = `[${t}] ${c.author}: ${c.text.slice(0, 80)}` + (hasImg ? " · [Image]" : "") + (c.assignedTo ? ` · @${c.assignedTo}` : "") + (c.severity ? ` · ${c.severity}` : "");
  p.dataset.type = t;
  p.addEventListener("click", (e) => {
    e.stopPropagation();
    selectPin(c.id);
    // exact reproduction including zoom (fov)
    if (c.camera && c.camera.pos && c.camera.target) {
      tweenCamera(new THREE.Vector3(...c.camera.pos), new THREE.Vector3(...c.camera.target), c.camera.fov);
    } else {
      flyTo(new THREE.Vector3(c.pos[0], c.pos[1], c.pos[2]));
    }
  });
  pinLayer.appendChild(p);
  pinEls.set(c.id, { el: p, pos: new THREE.Vector3(c.pos[0], c.pos[1], c.pos[2]), data: c });
  // 3D helper for arrow/type
  if (t==="arrow" && c.normal) {
    const dir = new THREE.Vector3(...c.normal).normalize();
    const origin = new THREE.Vector3(c.pos[0], c.pos[1], c.pos[2]);
    const arrow = new THREE.ArrowHelper(dir, origin, 0.35, 0x10a37f, 0.12, 0.08);
    arrow.cone.material.transparent = true; arrow.cone.material.opacity = 0.9;
    arrow.line.material.transparent = true; arrow.line.material.opacity = 0.9;
    scene.add(arrow);
    p._helper = arrow;
  } else if (t==="area") {
    const geom = new THREE.CircleGeometry(0.22, 24);
    const mat = new THREE.MeshBasicMaterial({ color: 0x10a37f, transparent:true, opacity:0.2, side: THREE.DoubleSide, depthTest:false });
    const mesh = new THREE.Mesh(geom, mat);
    mesh.position.set(c.pos[0], c.pos[1]+0.02, c.pos[2]);
    mesh.rotation.x = -Math.PI/2;
    mesh.renderOrder = 900;
    scene.add(mesh);
    p._helper = mesh;
  }
}

function syncPins() {
  const sorted = [...state.comments].sort((a, b) => a.ts - b.ts);
  for (const c of sorted) if (!pinEls.has(c.id)) createPin(c);
  // remove deleted or recreate if visual state changed
  for (const [id, p] of [...pinEls]) {
    const still = state.comments.find((x) => x.id === id);
    if (!still) {
      if (p.el._helper) { scene.remove(p.el._helper); if(p.el._helper.geometry) p.el._helper.geometry.dispose(); }
      else if (p._helper) { scene.remove(p._helper); if(p._helper.geometry) p._helper.geometry.dispose(); }
      p.el.remove(); pinEls.delete(id); continue;
    }
    const needsImg = !!still.imageUrl;
    const hasImgEl = !!p.el.querySelector(".pin-img");
    const typeMismatch = (p.el.dataset.type || "pin") !== (still.type || "pin");
    const sevMismatch = !!p.el.querySelector(".pin-sev") !== !!still.severity;
    if (needsImg !== hasImgEl || typeMismatch || sevMismatch) {
      if (p.el._helper) scene.remove(p.el._helper);
      if (p._helper) scene.remove(p._helper);
      p.el.remove(); pinEls.delete(id); createPin(still);
    }
  }
  sorted.forEach((c, i) => {
    const p = pinEls.get(c.id);
    if (!p) return;
    p.pos.set(c.pos[0], c.pos[1], c.pos[2]);
    p.el.classList.toggle("resolved", c.status==="resolved" || c.status==="verified");
    p.el.classList.toggle("verified", c.status==="verified");
    p.el.classList.toggle("sel", c.id === selectedPin);
    p.el.querySelector("span").textContent = i + 1;
    p.el.classList.toggle("has-image", !!c.imageUrl);
    p.el.classList.toggle("severity-blocker", c.severity==="blocker");
    p.el.title = `[${c.type||"pin"}] ${c.author}: ${c.text.slice(0, 80)}` + (c.imageUrl ? " · [Image]" : "") + (c.assignedTo ? ` · @${c.assignedTo}` : "") + (c.severity ? ` · ${c.severity}` : "") + ` · ${c.status}`;
  });
  if (selectedPin && !state.comments.some((c) => c.id === selectedPin)) selectedPin = null;
}

function updatePinTransforms() {
  const w = stage.clientWidth, h = stage.clientHeight;
  for (const p of pinEls.values()) {
    _v.copy(p.pos).applyMatrix4(camera.matrixWorldInverse);
    const behind = _v.z > -0.05;
    if (behind) { p.el.style.display = "none"; continue; }
    _v.copy(p.pos).project(camera);
    p.el.style.display = "";
    p.el.style.left = ((_v.x * 0.5 + 0.5) * w) + "px";
    p.el.style.top = ((-_v.y * 0.5 + 0.5) * h) + "px";
  }
}

function selectPin(id) {
  selectedPin = id;
  // if pin is filtered out by inbox, reset to All so it becomes visible
  if (id) {
    const c = state.comments.find(x=>x.id===id);
    if (c) {
      let needAll = false;
      if (inboxFilter==="mine" && c.author!==me.name && c.assignedTo!==me.name && !(c.replies||[]).some(r=>r.author===me.name)) needAll = true;
      else if (inboxFilter==="open" && c.status!=="open") needAll = true;
      else if (inboxFilter==="blocker" && !(c.severity==="blocker" && c.status==="open")) needAll = true;
      if (needAll) {
        inboxFilter = "all";
        document.querySelectorAll(".inbox-btn").forEach(b=> b.classList.toggle("active", b.dataset.filter==="all"));
      }
    }
  }
  renderComments();
  document.querySelector('.tab[data-tab="comments"]')?.click();
  requestAnimationFrame(()=>{
    const item = document.querySelector("#cmtList .cmt.sel");
    if (item) item.scrollIntoView({ behavior: "smooth", block: "center" });
  });
}

/* ------------------------------- render: comments — with image reference ------------------------------- */
function openLightbox(url, caption) {
  const lb = $("#imageLightbox");
  if (!lb) return;
  $("#lightboxImg").src = url;
  $("#lightboxCaption").textContent = caption || "";
  lb.classList.remove("hidden");
}
function closeLightbox() {
  const lb = $("#imageLightbox");
  if (lb) lb.classList.add("hidden");
  const img = $("#lightboxImg");
  if (img) img.removeAttribute("src");
}

function renderComments() {
  const list = $("#cmtList");
  list.innerHTML = "";
  const allSorted = [...state.comments].sort((a, b) => a.ts - b.ts);
  $("#cmtCount").textContent = String(allSorted.length);
  // filter
  const filtered = allSorted.filter(c=>{
    if (inboxFilter==="mine") return c.author===me.name || c.assignedTo===me.name || (c.replies||[]).some(r=>r.author===me.name);
    if (inboxFilter==="open") return c.status==="open";
    if (inboxFilter==="blocker") return c.severity==="blocker" && c.status!=="resolved" && c.status!=="verified";
    return true;
  });
  const inboxCount = $("#inboxCount");
  if (inboxCount) inboxCount.textContent = filtered.length!==allSorted.length ? `${filtered.length} / ${allSorted.length}` : `${allSorted.length}`;
  $("#cmtEmpty").style.display = filtered.length ? "none" : "";
  if (!filtered.length && allSorted.length) {
    const empty = $("#cmtEmpty");
    empty.style.display = "";
    empty.querySelector("b").textContent = "No matches";
    empty.querySelector("span").textContent = `No ${inboxFilter} items — try All.`;
  } else if (filtered.length) {
    const empty = $("#cmtEmpty");
    empty.querySelector("b").textContent = "No feedback yet";
    empty.querySelector("span").textContent = "Click the stand to pin a comment. Precise, contextual feedback — synced live.";
  }
  filtered.forEach((c, idx) => {
    const i = allSorted.indexOf(c);
    const mine = c.author === me.name;
    const hasImg = !!c.imageUrl;
    const isOpen = c.status==="open";
    const isVerified = c.status==="verified";
    const typeLabel = c.type || "pin";
    const sev = c.severity;
    const sevClass = sev ? ` sev-${sev}` : "";
    const sevIcon = sev==="blocker" ? "■" : sev==="suggestion" ? "●" : sev==="question" ? "?" : sev==="praise" ? "★" : "";
    const item = el("div", "cmt" + (c.id === selectedPin ? " sel" : "") + (c.status==="resolved" ? " resolved" : "") + (isVerified ? " verified" : "") + (hasImg ? " has-image" : "") + ` type-${typeLabel}`);
    const safeImg = hasImg ? esc(c.imageUrl) : "";
    const alt = hasImg ? `Reference for pin #${i + 1}` : "";
    const replies = Array.isArray(c.replies) ? c.replies : [];
    item.innerHTML =
      `<div class="cmt-avatar" style="background:hsl(${c.authorHue || 220} 62% 46%)">${esc(initials(c.author))}</div>
       <div class="cmt-main">
         <div class="cmt-head">
           <span class="cmt-author">${esc(c.author)}</span>
           <span class="cmt-num">#${i + 1}</span>
           <span class="cmt-type type-${typeLabel}" title="${typeLabel}">${typeLabel==="pin"?ICONS.pin:typeLabel==="arrow"?ICONS.arrow:typeLabel==="callout"?ICONS.callout:typeLabel==="area"?ICONS.area:ICONS.dimension}</span>
           ${hasImg ? `<span class="cmt-img-badge" title="Has reference image">${ICONS.image}</span>` : ""}
           ${sev ? `<span class="cmt-sev${sevClass}" title="${sev}">${esc(sevIcon)} ${esc(sev)}</span>` : ""}
           ${c.assignedTo ? `<span class="cmt-assign" title="Assigned to ${esc(c.assignedTo)}">@${esc(c.assignedTo)}</span>` : ""}
           <span class="cmt-status s-${c.status||"open"}">${esc(c.status||"open")}</span>
           <span class="cmt-time">${timeAgo(c.ts)}</span>
         </div>
         <div class="cmt-text">${esc(c.text)}</div>
         ${hasImg ? `<button class="cmt-thumb" data-act="image" title="View reference image" aria-label="View image"><img src="${safeImg}" alt="${esc(alt)}" loading="lazy"/><span class="cmt-thumb-zoom">${ICONS.eye}</span></button>` : ""}
         ${c.camera ? `<div class="cmt-camera" title="Exact camera saved — click locate to replay">◉ Camera saved · ${c.camera.fov?Math.round(c.camera.fov):42}°</div>` : ""}
         ${replies.length ? `<div class="cmt-replies">${replies.map(r=>`<div class="cmt-reply"><div class="cmt-reply-head"><span class="cmt-reply-author" style="color:hsl(${r.authorHue||220} 62% 46%)">${esc(r.author)}</span><span class="cmt-reply-time">${timeAgo(r.ts)}</span></div><div class="cmt-reply-text">${esc(r.text)}</div></div>`).join("")}</div>` : ""}
         <div class="cmt-reply-box hidden" data-reply-box="${c.id}">
           <input class="cmt-reply-input" placeholder="Reply... @name" maxlength="500" data-reply-input="${c.id}"/>
           <button class="btn-ghost vbtn" data-act="send-reply">Reply</button>
         </div>
         ${c.normal ? `<div class="cmt-meta">normal (${c.normal.map(n=>n.toFixed(2)).join(", ")})</div>` : ""}
       </div>
       <div class="cmt-actions">
         <button class="mini" data-act="locate" title="Replay camera">${ICONS.locate}</button>
         <button class="mini" data-act="reply" title="Reply">${ICONS.callout}</button>
         <button class="mini${c.status!=="open" ? " on" : ""}" data-act="resolve" title="${c.status==="open" ? "Resolve" : c.status==="resolved" ? "Verify" : "Reopen"}">${c.status==="verified"?ICONS.shield:c.status==="resolved"?ICONS.check:ICONS.check}</button>
         ${mine || c.author === "Standio AI" ? `<button class="mini del" data-act="del" title="Delete">${ICONS.trash}</button>` : ""}
       </div>`;
    const thumb = item.querySelector('[data-act="image"]');
    if (thumb) thumb.addEventListener("click", (e) => { e.stopPropagation(); openLightbox(c.imageUrl, `${c.author} · #${i+1} ${c.type||"pin"} — ${c.text.slice(0,90)}`); });
    const replyBox = item.querySelector(`[data-reply-box="${c.id}"]`);
    const replyInput = item.querySelector(`[data-reply-input="${c.id}"]`);
    item.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-act]");
      const act = btn ? btn.dataset.act : null;
      if (act === "image") return;
      if (act === "locate") {
        selectPin(c.id);
        if (c.camera) tweenCamera(new THREE.Vector3(...c.camera.pos), new THREE.Vector3(...c.camera.target));
        else flyTo(new THREE.Vector3(c.pos[0], c.pos[1], c.pos[2]));
        return;
      }
      if (act === "reply") {
        replyBox.classList.toggle("hidden");
        if (!replyBox.classList.contains("hidden")) replyInput.focus();
        return;
      }
      if (act === "send-reply") {
        const txt = replyInput.value.trim();
        if (!txt) return;
        send({ type: "comment:reply", id: c.id, reply: { text: txt } });
        replyInput.value = "";
        replyBox.classList.add("hidden");
        return;
      }
      if (act === "resolve") {
        const next = c.status==="open" ? "resolved" : c.status==="resolved" ? "verified" : "open";
        send({ type: "comment:update", id: c.id, patch: { status: next } });
        return;
      }
      if (act === "del") { send({ type: "comment:delete", id: c.id }); return; }
      if (e.target.closest(".cmt-reply-box")) return;
      selectPin(c.id);
    });
    if (replyInput) {
      replyInput.addEventListener("keydown", (e)=>{
        if (e.key==="Enter" && !e.shiftKey) {
          e.preventDefault();
          const txt = replyInput.value.trim();
          if (!txt) return;
          send({ type: "comment:reply", id: c.id, reply: { text: txt } });
          replyInput.value=""; replyBox.classList.add("hidden");
        }
        if (e.key==="Escape") replyBox.classList.add("hidden");
      });
      replyInput.addEventListener("click", e=>e.stopPropagation());
    }
    list.appendChild(item);
  });
  syncPins();
}

/* ------------------------------- render: approvals ------------------------------- */
function overallStatus() {
  const list = Object.values(state.approvals);
  const approved = list.filter((a) => a.status === "approved").length;
  if (list.some((a) => a.status === "changes")) return { label: "Changes requested", tone: "warn", approved, total: list.length, icon: ICONS.alert };
  if (approved >= 2) return { label: "Approved", tone: "ok", approved, total: list.length, icon: ICONS.check };
  return { label: "In review", tone: "neutral", approved, total: list.length, icon: ICONS.clock };
}

function renderApprovals() {
  const entries = Object.entries(state.approvals).sort((a, b) => b[1].ts - a[1].ts);
  const os = overallStatus();
  const banner = $("#approvalBanner");
  banner.className = "approval-banner " + os.tone;
  banner.innerHTML = os.icon +
    `<div><b>${os.label}</b><span>${os.total ? os.approved + " of " + os.total + " reviewer" + (os.total === 1 ? "" : "s") + " approved" : "No decisions yet — be the first to review the stand"}</span></div>`;
  $("#approvalList").innerHTML = "";
  $("#apprEmpty").classList.toggle("hidden", entries.length > 0);
  for (const [id, a] of entries) {
    const row = el("div", "appr-row");
    row.innerHTML =
      `<div class="cmt-avatar" style="background:hsl(${a.hue || 220} 62% 46%)">${esc(initials(a.name))}</div>
       <div class="appr-main">
         <div class="appr-name">${esc(a.name)}${id === me.id ? '<span class="you">you</span>' : ""}</div>
         ${a.note ? `<div class="appr-note">${esc(a.note)}</div>` : ""}
         <div class="appr-time">${timeAgo(a.ts)}</div>
       </div>
       <span class="pill ${a.status === "approved" ? "ok" : "warn"}">${a.status === "approved" ? "Approved" : "Changes"}</span>`;
    $("#approvalList").appendChild(row);
  }
  const mine = state.approvals[me.id];
  $("#btnApprove").classList.toggle("active", mine && mine.status === "approved");
  $("#btnApprove").classList.toggle("ok", mine && mine.status === "approved");
  $("#btnChanges").classList.toggle("active", mine && mine.status === "changes");
  $("#btnChanges").classList.toggle("warn", mine && mine.status === "changes");
  $("#btnClearApproval").classList.toggle("hidden", !mine);
  if (pendingChoice === null && mine) pendingChoice = mine.status;
  renderWorkflow();
}

function renderWorkflow(){
  const wrap = $("#workflowStepper");
  const hist = $("#workflowHistory");
  if (!wrap) return;
  const cur = state.workflow?.stage || "draft";
  const idx = WORKFLOW_STAGES.indexOf(cur);
  wrap.innerHTML = "";
  WORKFLOW_STAGES.forEach((s,i)=>{
    const btn = el("button", "wf-step" + (i===idx ? " active" : "") + (i<idx ? " done" : ""));
    btn.dataset.stage = s;
    btn.innerHTML = `<span class="wf-dot">${i<idx ? ICONS.check : i+1}</span><span class="wf-label">${WORKFLOW_LABELS[s]}</span>`;
    btn.title = `Move to ${WORKFLOW_LABELS[s]}`;
    btn.addEventListener("click", ()=> send({ type: "workflow:set-stage", stage: s }));
    wrap.appendChild(btn);
    if (i < WORKFLOW_STAGES.length-1) {
      const line = el("div", "wf-line" + (i < idx ? " done" : ""));
      wrap.appendChild(line);
    }
  });
  if (hist) {
    const h = state.workflow?.history || [];
    if (!h.length) hist.innerHTML = `<div class="wf-history-empty">Draft → ship when ready. Click a stage above.</div>`;
    else {
      const last = h[h.length-1];
      hist.innerHTML = `<div class="wf-history-row">${esc(last.by)} moved <b>${esc(WORKFLOW_LABELS[last.from]||last.from)}</b> → <b>${esc(WORKFLOW_LABELS[last.to]||last.to)}</b> · ${timeAgo(last.ts)}</div>`;
    }
  }
}

/* peer camera frustum â€” lightweight ghost */
const peerCameras = new Map();
function updatePeerCamera(p){
  // p: {id, name, hue, pos, target}
  if (!p || !p.pos) return;
  let entry = peerCameras.get(p.id);
  if (!entry) {
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.22, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(`hsl(${p.hue} 62% 46%)`), transparent:true, opacity:0.28, depthTest:false }));
    const line = new THREE.Line(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: `hsl(${p.hue} 62% 46%)`, transparent:true, opacity:0.5 }));
    cone.renderOrder = 800; line.renderOrder = 800;
    scene.add(cone); scene.add(line);
    entry = { cone, line, last: Date.now() };
    peerCameras.set(p.id, entry);
  }
  const pos = new THREE.Vector3(...p.pos);
  const target = new THREE.Vector3(...p.target);
  const dir = new THREE.Vector3().subVectors(target,pos).normalize();
  entry.cone.position.copy(pos);
  entry.cone.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0), dir);
  entry.cone.material.color.setHSL(p.hue/360, 0.62, 0.46);
  // line from pos to target
  entry.line.geometry.setFromPoints([pos, target]);
  entry.line.material.color.setHSL(p.hue/360, 0.62, 0.46);
  entry.last = Date.now();
  // auto cleanup after 12s
  setTimeout(()=>{ if (Date.now()-entry.last>10000) { scene.remove(entry.cone); scene.remove(entry.line); peerCameras.delete(p.id); } }, 12000);
}

/* ------------------------------- render: presence ------------------------------- */
function renderPresence() {
  const wrap = $("#presence");
  wrap.innerHTML = "";
  const users = state.users || [];
  users.slice(0, 4).forEach((u) => {
    const a = el("div", "avatar", esc(initials(u.name)));
    a.style.background = `hsl(${u.hue || 220} 62% 46%)`;
    a.title = u.name;
    wrap.appendChild(a);
  });
  if (users.length > 4) wrap.appendChild(el("div", "avatar more", "+" + (users.length - 4)));
  wrap.appendChild(el("div", "live-dot", ""));
  wrap.querySelector(".live-dot").textContent = users.length + " online";
}

function renderAll() {
  renderMe();
  renderPresence();
  renderComments();
  renderApprovals();
  $("#modelName").textContent = state.activeModel ? state.activeModel.name : "";
}

/* ------------------------------- WebSocket ------------------------------- */
let ws = null, wsReady = false;
const outbox = [];

function sendRaw(o) { if (ws && ws.readyState === 1) ws.send(JSON.stringify(o)); }
function send(o) {
  if (fbSync.on) return fbHandle(o);
  if (wsReady) sendRaw(o); else outbox.push(o);
}

function connect() {
  const proto = location.protocol === "https:" ? "wss" : "ws";
  ws = new WebSocket(proto + "://" + location.host + "/ws");
  ws.onopen = () => {
    wsReady = true;
    sendRaw({ type: "hello", id: me.id, name: me.name, hue: me.hue, projectId: currentProjectId });
    while (outbox.length) sendRaw(outbox.shift());
  };
  ws.onmessage = (m) => {
    let msg;
    try { msg = JSON.parse(m.data); } catch { return; }
    if (msg.type === "init") {
      state.comments = msg.state.comments || [];
      state.approvals = msg.state.approvals || {};
      state.models = msg.state.models || [];
      state.activeModel = msg.state.model || state.activeModel;
      state.workflow = msg.state.workflow || { stage: "draft", history: [] };
      state.users = msg.presence || [];
      renderAll();
      if (state.activeModel.url !== loadedModelUrl) loadModel(state.activeModel.url, state.activeModel.name);
    } else if (msg.type === "presence") {
      state.users = msg.users || [];
      renderPresence();
    } else if (msg.type === "event") {
      applyEvent(msg.kind, msg.payload);
    } else if (msg.type === "models") {
      state.models = msg.models || [];
      state.activeModel = msg.model || state.activeModel;
      if (state.activeModel) $("#modelName").textContent = state.activeModel.name;
      if (compare.active && compare.id && !state.models.some((m) => m.id === compare.id)) stopCompare();
      if (compare.active && compare.id === state.activeModel.id) stopCompare();
      if (state.activeModel && state.activeModel.url !== loadedModelUrl) {
        $("#aiResults").innerHTML = "";
        loadModel(state.activeModel.url, state.activeModel.name);
      }
      renderCompareChip();
      if (!$("#versionsModal").classList.contains("hidden")) renderVersions();
    }
  };
  ws.onclose = () => { wsReady = false; setTimeout(connect, 1200); };
  ws.onerror = () => { try { ws.close(); } catch {} };
}

function applyEvent(kind, p) {
  if (kind === "comment:add") {
    if (!state.comments.some((c) => c.id === p.id)) { state.comments.push(p); renderComments(); }
  } else if (kind === "comment:update") {
    const c = state.comments.find((x) => x.id === p.id);
    if (c) Object.assign(c, p);
    renderComments();
  } else if (kind === "comment:delete") {
    state.comments = state.comments.filter((c) => c.id !== p.id);
    renderComments();
  } else if (kind === "approval:set") {
    if (p.approval) state.approvals[p.id] = p.approval;
    else delete state.approvals[p.id];
    renderApprovals();
  } else if (kind === "workflow:update") {
    state.workflow = p;
    renderWorkflow();
  } else if (kind === "presence:camera") {
    updatePeerCamera(p);
  }
}

/* ------------------------------- compose â€” advanced markup + image ------------------------------- */
let pendingPoint = null;
let pendingNormal = null;
let pendingCamera = null;
let pendingMarkupType = "pin";
let pendingImageFile = null;
let pendingImageObjectUrl = null;

function fmtImageSize(n) {
  if (n >= 1048576) return (n / 1048576).toFixed(1) + " MB";
  if (n >= 1024) return (n / 1024).toFixed(0) + " KB";
  return n + " B";
}
function clearComposeImage() {
  pendingImageFile = null;
  if (pendingImageObjectUrl) { URL.revokeObjectURL(pendingImageObjectUrl); pendingImageObjectUrl = null; }
  const empty = $("#composeImageEmpty");
  const preview = $("#composeImagePreview");
  const thumb = $("#composeImageThumb");
  const nameEl = $("#composeImageName");
  const sizeEl = $("#composeImageSize");
  const fileInput = $("#composeImageInput");
  if (fileInput) fileInput.value = "";
  if (thumb) thumb.removeAttribute("src");
  if (nameEl) nameEl.textContent = "";
  if (sizeEl) sizeEl.textContent = "";
  if (empty) empty.classList.remove("hidden");
  if (preview) preview.classList.add("hidden");
  const zone = $("#composeImageZone");
  if (zone) zone.classList.remove("has-file", "drag-over");
}
function setComposeImageFile(file) {
  if (!file) return;
  const okTypes = ["image/png", "image/jpeg", "image/jpg", "image/webp", "image/gif", "image/avif", "image/heic", "image/heif", "image/svg+xml"];
  const isImage = okTypes.includes(file.type) || /\.(png|jpe?g|webp|gif|avif|heic|heif|svg)$/i.test(file.name);
  if (!isImage) { toast("Please attach a PNG, JPG, WebP or GIF", "err"); return; }
  if (file.size > 8 * 1024 * 1024) { toast("Image too large â€” max 8 MB", "err"); return; }
  if (pendingImageObjectUrl) URL.revokeObjectURL(pendingImageObjectUrl);
  pendingImageFile = file;
  pendingImageObjectUrl = URL.createObjectURL(file);
  $("#composeImageThumb").src = pendingImageObjectUrl;
  $("#composeImageName").textContent = file.name.slice(0, 36);
  $("#composeImageSize").textContent = fmtImageSize(file.size);
  $("#composeImageEmpty").classList.add("hidden");
  $("#composeImagePreview").classList.remove("hidden");
  $("#composeImageZone").classList.add("has-file");
}

async function uploadPendingImage() {
  if (!pendingImageFile) return null;
  if (firebaseReady && firebaseStorage) {
    try {
      const fileRef = storageRef(firebaseStorage, "images/" + Date.now() + "-" + (pendingImageFile.name || "ref.png"));
      const snap = await uploadBytes(fileRef, pendingImageFile, { contentType: pendingImageFile.type || "image/png" });
      return await getDownloadURL(snap.ref);
    } catch (e) {
      console.warn("[firebase] image upload failed, falling back to server:", e.message);
    }
  }
  const buf = await pendingImageFile.arrayBuffer();
  const res = await fetch("/api/image", {
    method: "POST",
    headers: {
      "Content-Type": pendingImageFile.type || "image/png",
      "X-File-Name": pendingImageFile.name || "reference.png",
    },
    body: buf,
  });
  if (!res.ok) {
    let msg = "HTTP " + res.status;
    try { const j = await res.json(); if (j.error) msg = j.error; } catch {}
    throw new Error(msg);
  }
  const j = await res.json();
  return j.url;
}

function setComposeMarkupType(type) {
  pendingMarkupType = ["pin","arrow","callout","area","dimension"].includes(type) ? type : "pin";
  document.querySelectorAll(".markup-type-btn").forEach(b => {
    b.classList.toggle("active", b.dataset.type===pendingMarkupType);
  });
}
function openCompose(info, preset = "") {
  // info can be THREE.Vector3 (legacy) or {point, normal, camera}
  if (info instanceof THREE.Vector3) {
    pendingPoint = info.clone();
    pendingNormal = new THREE.Vector3(0,1,0);
    pendingCamera = captureCamera();
  } else if (info && info.point) {
    pendingPoint = info.point.clone();
    pendingNormal = info.normal ? info.normal.clone() : new THREE.Vector3(0,1,0);
    pendingCamera = info.camera || captureCamera();
  } else return;
  marker.position.copy(pendingPoint);
  markerRing.position.copy(pendingPoint);
  marker.visible = markerRing.visible = true;
  const n = pendingNormal;
  $("#composePos").textContent = `Pinned at (${pendingPoint.x.toFixed(1)}, ${pendingPoint.y.toFixed(1)}, ${pendingPoint.z.toFixed(1)}) Â· n(${n.x.toFixed(1)},${n.y.toFixed(1)},${n.z.toFixed(1)})`;
  $("#composeText").value = preset;
  clearComposeImage();
  setComposeMarkupType(pendingMarkupType);
  // severity + assignee
  const sev = $("#composeSeverity"); if (sev) sev.value = "";
  const ass = $("#composeAssignee"); if (ass) ass.value = "";
  $("#composeModal").classList.remove("hidden");
  $("#composeSend").disabled = false;
  $("#composeSend").textContent = "Pin markup";
  setTimeout(() => $("#composeText").focus(), 50);
}
function closeCompose() {
  pendingPoint = null;
  pendingNormal = null;
  pendingCamera = null;
  marker.visible = markerRing.visible = false;
  $("#composeModal").classList.add("hidden");
  clearComposeImage();
  $("#composeSend").disabled = false;
  $("#composeSend").textContent = "Pin markup";
}
async function submitCompose() {
  const text = $("#composeText").value.trim();
  if (!text || !pendingPoint) return;
  const btn = $("#composeSend");
  const hadImage = !!pendingImageFile;
  btn.disabled = true;
  btn.textContent = hadImage ? "Uploadingâ€¦" : "Pinningâ€¦";
  let imageUrl = null;
  try {
    if (pendingImageFile) {
      toast("Uploading referenceâ€¦", "info");
      imageUrl = await uploadPendingImage();
    }
  } catch (err) {
    toast("Image upload failed: " + err.message, "err");
    btn.disabled = false;
    btn.textContent = "Pin markup";
    return;
  }
  const severity = $("#composeSeverity")?.value || null;
  const assignedTo = $("#composeAssignee")?.value?.trim() || null;
  send({
    type: "comment:add",
    comment: {
      id: uid(), author: me.name, authorHue: me.hue, text,
      pos: [pendingPoint.x, pendingPoint.y, pendingPoint.z],
      normal: pendingNormal ? [pendingNormal.x, pendingNormal.y, pendingNormal.z] : null,
      camera: pendingCamera,
      type: pendingMarkupType,
      severity: severity || null,
      assignedTo: assignedTo || null,
      status: "open",
      ts: Date.now(), resolved: false,
      imageUrl,
      replies: [],
    },
  });
  closeCompose();
  toast(pendingMarkupType!=="pin" ? `${pendingMarkupType} pinned` : hadImage ? "Comment + image pinned" : "Pin added");
}

/* compose image interactions â€” Apple minimal drag/paste/file */
(function initComposeImageUI() {
  const zone = $("#composeImageZone");
  const input = $("#composeImageInput");
  const removeBtn = $("#composeImageRemove");
  if (!zone || !input) return;
  zone.addEventListener("click", (e) => {
    if (e.target.closest("#composeImageRemove")) return;
    input.click();
  });
  zone.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") { e.preventDefault(); input.click(); }
  });
  input.addEventListener("change", () => {
    if (input.files && input.files[0]) setComposeImageFile(input.files[0]);
    input.value = "";
  });
  zone.addEventListener("dragover", (e) => { e.preventDefault(); zone.classList.add("drag-over"); });
  zone.addEventListener("dragleave", () => zone.classList.remove("drag-over"));
  zone.addEventListener("drop", (e) => {
    e.preventDefault();
    zone.classList.remove("drag-over");
    const f = e.dataTransfer?.files?.[0];
    if (f) setComposeImageFile(f);
  });
  if (removeBtn) {
    removeBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      clearComposeImage();
    });
  }
  // paste image when compose modal is open
  window.addEventListener("paste", (e) => {
    const modalHidden = $("#composeModal")?.classList.contains("hidden");
    if (modalHidden) return;
    const items = e.clipboardData?.items;
    if (!items) return;
    for (const it of items) {
      if (it.type.startsWith("image/")) {
        const f = it.getAsFile();
        if (f) { e.preventDefault(); setComposeImageFile(f); toast("Image pasted", "info"); break; }
      }
    }
  });
})();

// markup type + inbox filter wiring
(function initMarkupTypes(){
  const map = { pin: ICONS.pin, arrow: ICONS.arrow, callout: ICONS.callout, area: ICONS.area, dimension: ICONS.dimension };
  document.querySelectorAll(".markup-type-btn").forEach(btn=>{
    const t = btn.dataset.type;
    const icon = map[t] || "";
    const label = btn.textContent.trim();
    btn.innerHTML = icon + "<span>" + label + "</span>";
    btn.addEventListener("click", ()=> setComposeMarkupType(t));
  });
  document.querySelectorAll(".inbox-btn").forEach(btn=>{
    btn.addEventListener("click", ()=>{
      document.querySelectorAll(".inbox-btn").forEach(b=>b.classList.remove("active"));
      btn.classList.add("active");
      inboxFilter = btn.dataset.filter;
      renderComments();
    });
  });
})();

// lightbox wiring
(function initLightbox() {
  const lb = $("#imageLightbox");
  const close = $("#lightboxClose");
  if (!lb) return;
  const hide = () => closeLightbox();
  lb.addEventListener("click", (e) => { if (e.target === lb) hide(); });
  if (close) close.addEventListener("click", hide);
})();

/* click vs drag on canvas */
let downPos = null;
canvas.addEventListener("pointerdown", (e) => { downPos = { x: e.clientX, y: e.clientY, t: Date.now() }; });
canvas.addEventListener("pointerup", (e) => {
  if (!downPos) return;
  const dx = e.clientX - downPos.x, dy = e.clientY - downPos.y;
  const isClick = Math.hypot(dx, dy) < 6 && Date.now() - downPos.t < 500;
  downPos = null;
  if (!isClick) return;
  if (!commentMode && !measureMode) return;
  const info = pickInfo(e);
  if (!info) return;
  if (commentMode) { openCompose(info); return; }
  const p = info.point;
  if (!measFirst) {
    measFirst = p.clone();
    marker.position.copy(p);
    marker.visible = markerRing.visible = true;
    return;
  }
  createMeasurement(measFirst, p);
});

let measureMode = false;
function setMode(mode) {
  commentMode = mode === "comment";
  measureMode = mode === "measure";
  $("#stage").classList.toggle("comment-mode", commentMode);
  $("#stage").classList.toggle("measure-mode", measureMode);
  $("#btnComment").classList.toggle("active", commentMode);
  $("#btnMeasure").classList.toggle("active", measureMode);
  $("#hint").innerHTML = measureMode
    ? "<b>Measure:</b> click two points on the stand to get the distance"
    : commentMode
      ? "<b>Comment mode ON:</b> click the stand to pin â€” Esc to exit"
      : "Drag to orbit Â· Scroll to zoom Â· Press <b>C</b> or tap <b>Comment</b> to pin feedback";
  if (!measureMode) clearMeasurements();
}

/* ------------------------------- measurement ------------------------------- */
let measFirst = null;
let measObj = null;
const measLabel = el("div", "meas-label hidden");
pinLayer.appendChild(measLabel);

function createMeasurement(a, b) {
  clearMeasurements();
  const line = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints([a, b]),
    new THREE.LineBasicMaterial({ color: 0x0071e3, depthTest: false, transparent: true, opacity: 0.95 })
  );
  line.renderOrder = 999;
  const mkDot = (p) => {
    const d = new THREE.Mesh(
      new THREE.SphereGeometry(0.035, 16, 16),
      new THREE.MeshBasicMaterial({ color: 0x0071e3, depthTest: false })
    );
    d.position.copy(p);
    d.renderOrder = 999;
    scene.add(d);
    return d;
  };
  scene.add(line);
  const dotA = mkDot(a), dotB = mkDot(b);
  measLabel.textContent = a.distanceTo(b).toFixed(2) + " m";
  measLabel.classList.remove("hidden");
  measObj = { line, dotA, dotB, mid: a.clone().add(b).multiplyScalar(0.5) };
  marker.visible = markerRing.visible = false;
  measFirst = null;
}

function clearMeasurements() {
  if (measObj) {
    scene.remove(measObj.line, measObj.dotA, measObj.dotB);
    measObj.line.geometry.dispose();
    measObj.line.material.dispose();
    measObj.dotA.geometry.dispose();
    measObj.dotA.material.dispose();
    measObj.dotB.geometry.dispose();
    measObj.dotB.material.dispose();
    measObj = null;
  }
  measFirst = null;
  measLabel.classList.add("hidden");
  if (!pendingPoint) { marker.visible = markerRing.visible = false; }
}

function updateMeasureLabel() {
  if (!measObj) return;
  _v.copy(measObj.mid).applyMatrix4(camera.matrixWorldInverse);
  const behind = _v.z > -0.05;
  measLabel.style.opacity = behind ? "0" : "1";
  _v.copy(measObj.mid).project(camera);
  measLabel.style.left = ((_v.x * 0.5 + 0.5) * stage.clientWidth) + "px";
  measLabel.style.top = ((-_v.y * 0.5 + 0.5) * stage.clientHeight) + "px";
}

/* ------------------------------- toolbar ------------------------------- */
$("#btnComment").addEventListener("click", () => setMode(commentMode ? null : "comment"));
$("#btnMeasure").addEventListener("click", () => setMode(measureMode ? null : "measure"));
$("#btnVersions").addEventListener("click", openVersions);
$("#btnUpload").addEventListener("click", () => $("#fileInput").click());
$("#fileInput").addEventListener("change", (e) => { uploadGLB(e.target.files[0]); e.target.value = ""; });
$("#btnUrl").addEventListener("click", () => { $("#urlInput").value = ""; $("#urlModal").classList.remove("hidden"); setTimeout(() => $("#urlInput").focus(), 50); });
$("#urlCancel").addEventListener("click", () => $("#urlModal").classList.add("hidden"));
$("#urlLoad").addEventListener("click", async () => {
  const url = $("#urlInput").value.trim();
  if (!url) return;
  $("#urlModal").classList.add("hidden");
  toast("Fetching modelâ€¦", "info");
  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error("HTTP " + res.status);
    const buf = await res.arrayBuffer();
    const name = decodeURIComponent(url.split("/").pop() || "model.glb").slice(0, 60);
    await postUpload(buf, name);
  } catch (err) {
    toast("Could not load URL: " + err.message, "err");
  }
});
$("#btnRotate").addEventListener("click", () => {
  controls.autoRotate = !controls.autoRotate;
  $("#btnRotate").classList.toggle("active", controls.autoRotate);
});
$("#btnReset").addEventListener("click", () => { if (modelBox) fitCameraTo(modelBox, true); });
$("#btnShot").addEventListener("click", () => {
  renderer.render(scene, camera);
  const a = document.createElement("a");
  a.download = "standio-" + new Date().toISOString().slice(0, 16).replace(/[:T]/g, "") + ".png";
  a.href = renderer.domElement.toDataURL("image/png");
  a.click();
  toast("Snapshot saved");
});

/* drag & drop */
let dragDepth = 0;
stage.addEventListener("dragenter", (e) => { e.preventDefault(); dragDepth++; $("#dropOverlay").classList.remove("hidden"); });
stage.addEventListener("dragover", (e) => e.preventDefault());
stage.addEventListener("dragleave", () => { dragDepth = Math.max(0, dragDepth - 1); if (!dragDepth) $("#dropOverlay").classList.add("hidden"); });
stage.addEventListener("drop", (e) => {
  e.preventDefault();
  dragDepth = 0;
  $("#dropOverlay").classList.add("hidden");
  uploadGLB(e.dataTransfer.files[0]);
});

async function uploadGLB(file) {
  if (!file) return;
  const isGlb = file.name.toLowerCase().endsWith(".glb") || file.type === "model/gltf-binary";
  if (!isGlb) return toast("Please drop a .glb file", "err");
  if (file.size > 30 * 1024 * 1024) return toast("File too large (max 30 MB)", "err");
  toast("Uploading " + file.name + "â€¦", "info");
  try {
    await postUpload(await file.arrayBuffer(), file.name);
  } catch (err) {
    toast("Upload failed: " + err.message, "err");
  }
}

function postUpload(buf, fileName) {
  // GitHub-backed server upload is primary: free, no CORS, no Blaze billing.
  // Firebase Storage kept as fallback only.
  return postUploadServer(buf, fileName).catch(async (e) => {
    if (!firebaseReady || !firebaseStorage) throw e;
    console.warn("[upload] server failed, trying Firebase:", e.message);
    return new Promise((resolve, reject) => {
      const name = "models/" + currentProjectId + "/" + Date.now() + "-" + String(fileName || "model.glb").replace(/[^a-zA-Z0-9._-]/g, "").slice(-60);
      const task = uploadBytesResumable(storageRef(firebaseStorage, name), buf, { contentType: "model/gltf-binary" });
      const t = toast("Uploading 0%", "info");
      const tEl = $("#toasts").lastElementChild;
      task.on("state_changed",
        (snap) => { if (tEl) tEl.textContent = "Uploading " + Math.round((snap.bytesTransferred / snap.totalBytes) * 100) + "%"; },
        (err) => { t.remove(); reject(err); },
        async () => {
          t.remove();
          try {
            const url = await getDownloadURL(task.snapshot.ref);
            const entry = {
              id: "m" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
              name: fileName || "model.glb", url, ts: Date.now(),
              addedBy: me.name, bytes: buf.byteLength || buf.length || 0,
            };
            await updateDoc(metaRef(currentProjectId), {
              models: arrayUnion(entry),
              activeModel: entry,
            }).catch(async () => {
              await setDoc(metaRef(currentProjectId), { models: [entry], activeModel: entry, approvals: {}, workflow: { stage: "draft", history: [] } }, { merge: true });
            });
            toast("Model uploaded ✓");
            resolve(url);
          } catch (err2) { reject(err2); }
        }
      );
    });
  });
}
async function postUploadServer(buf, fileName) {
  const res = await fetch("/api/upload", {
    method: "POST",
    headers: { "Content-Type": "model/gltf-binary", "X-File-Name": fileName || "model.glb", "X-Added-By": me.name, "X-Project-Id": currentProjectId },
    body: buf,
  });
  if (!res.ok) {
    let msg = "HTTP " + res.status;
    try { msg = (await res.json()).error || msg; } catch {}
    throw new Error(msg);
  }
  const j = await res.json();
  // Firebase backend: register the version in Firestore (server WS broadcast won't reach us)
  if (fbSync.on && fdb) {
    const entry = {
      id: "m" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      name: j.name || fileName || "model.glb",
      url: j.url,
      ts: Date.now(), addedBy: me.name,
      bytes: buf.byteLength || buf.length || 0,
    };
    try {
      await updateDoc(metaRef(currentProjectId), { models: arrayUnion(entry), activeModel: entry });
    } catch {
      await setDoc(metaRef(currentProjectId), { models: [entry], activeModel: entry }, { merge: true });
    }
  }
  return j.url;
}

/* ------------------------------- versions & compare ------------------------------- */
const vlabelA = el("div", "vlabel hidden");
const vlabelB = el("div", "vlabel hidden");
pinLayer.append(vlabelA, vlabelB);
const _v2 = new THREE.Vector3();

const fmtBytes = (n) => (n >= 1048576 ? (n / 1048576).toFixed(1) + " MB" : n >= 1024 ? (n / 1024).toFixed(0) + " KB" : n + " B");

function openVersions() {
  renderVersions();
  $("#versionsModal").classList.remove("hidden");
}

function renderVersionDiff(){
  const diffEl = $("#versionDiff");
  if (!diffEl) return;
  if (!compare.active || !modelBox || !compare.boxB) { diffEl.classList.add("hidden"); diffEl.innerHTML=""; return; }
  const sA = modelBox.getSize(new THREE.Vector3());
  const sB = compare.boxB.getSize(new THREE.Vector3());
  const dW = ((sB.x - sA.x)).toFixed(2), dH = ((sB.y - sA.y)).toFixed(2), dD = ((sB.z - sA.z)).toFixed(2);
  const dFoot = (sB.x*sB.z - sA.x*sA.z).toFixed(2);
  const warn = Math.abs(+dH) > 0.15 || Math.abs(+dW) > 0.2;
  diffEl.classList.remove("hidden");
  diffEl.innerHTML = `<div class="vd-head"><b>Diff A → B</b><span class="${warn?"vd-warn":"vd-ok"}">${warn?"Review needed":"Minor change"}</span></div>
    <div class="vd-grid"><span>W ${sA.x.toFixed(2)} → ${sB.x.toFixed(2)} <em>Δ${dW}m</em></span><span>H ${sA.y.toFixed(2)} → ${sB.y.toFixed(2)} <em>Δ${dH}m</em></span><span>D ${sA.z.toFixed(2)} → ${sB.z.toFixed(2)} <em>Δ${dD}m</em></span><span>Foot ${(sA.x*sA.z).toFixed(2)} → ${(sB.x*sB.z).toFixed(2)} <em>Δ${dFoot}m²</em></span></div>
    <div class="vd-note">Green = compare B side-by-side. Verify aisle clearances if dimensions increased.</div>`;
}
function renderVersions() {
  renderVersionDiff();
  const list = $("#versionsList");
  list.innerHTML = "";
  const models = [...state.models].reverse(); // newest first
  if (!models.length) { list.innerHTML = '<div class="empty-sm">No versions yet.</div>'; return; }
  models.forEach((m) => {
    const isActive = state.activeModel && state.activeModel.id === m.id;
    const row = el("div", "vrow" + (isActive ? " active" : "") + (compare.id === m.id ? " comparing" : ""));
    row.innerHTML =
      `<div class="vrow-main">
         <div class="vrow-name">${esc(m.name)}</div>
         <div class="vrow-meta">${m.ts ? timeAgo(m.ts) : "built-in"} · ${esc(m.addedBy || "Team")}${m.bytes ? " · " + fmtBytes(m.bytes) : ""}</div>
       </div>
       ${isActive ? '<span class="pill ok">Active</span>' : m.id === "default" ? '<span class="pill">default</span>' : ""}
       ${!isActive ? '<button class="btn-ghost vbtn" data-act="activate">Activate</button>' : ""}
       ${!isActive ? `<button class="btn-ghost vbtn" data-act="compare">${compare.id === m.id ? "Stop" : "Compare"}</button>` : ""}
       ${!isActive && m.id !== "default" ? `<button class="mini del" data-act="del" title="Delete version">${ICONS.trash}</button>` : ""}`;
    row.querySelector('[data-act="activate"]')?.addEventListener("click", () => {
      send({ type: "model:set-active", id: m.id });
      $("#versionsModal").classList.add("hidden");
    });
    row.querySelector('[data-act="compare"]')?.addEventListener("click", () => {
      if (compare.id === m.id) stopCompare();
      else startCompare(m);
      renderVersions();
      if (!compare.active) $("#versionsModal").classList.add("hidden");
    });
    row.querySelector('[data-act="del"]')?.addEventListener("click", () => send({ type: "model:delete", id: m.id }));
    list.appendChild(row);
  });
}

function startCompare(m) {
  compare = { active: true, id: m.id, name: m.name, url: m.url, loadedUrl: null, boxB: null };
  renderCompareChip();
  $("#versionsModal").classList.add("hidden");
  loadModelInto(m.url, m.name, rootB, true);
}

function stopCompare() {
  const had = compare.active;
  compare = { active: false, id: null, name: null, url: null, loadedUrl: null, boxB: null };
  if (had) {
    clearRoot(rootB);
    clearMeasurements();
    renderCompareChip();
    if (modelBox) fitCameraTo(currentViewBox(), true);
  }
}

function renderCompareChip() {
  const chip = $("#compareChip");
  if (!compare.active) { chip.classList.add("hidden"); return; }
  chip.classList.remove("hidden");
  chip.innerHTML =
    '<span class="cc-tag">A</span><span class="cc-name">' + esc(state.activeModel ? state.activeModel.name : "active") + "</span>" +
    '<span class="cc-vs">vs</span><span class="cc-tag b">B</span><span class="cc-name">' + esc(compare.name) + "</span>" +
    '<span class="cc-exit">✕ Exit</span>';
}
$("#compareChip")?.addEventListener("click", stopCompare);

function placeLabel(node, worldPos) {
  _v2.copy(worldPos).applyMatrix4(camera.matrixWorldInverse);
  if (_v2.z > -0.05) { node.style.opacity = "0"; return; }
  _v2.copy(worldPos).project(camera);
  node.style.opacity = "1";
  node.style.left = ((_v2.x * 0.5 + 0.5) * stage.clientWidth) + "px";
  node.style.top = ((-_v2.y * 0.5 + 0.5) * stage.clientHeight) + "px";
}

function updateVersionLabels() {
  if (!(compare.active && modelBox)) {
    vlabelA.classList.add("hidden");
    vlabelB.classList.add("hidden");
    return;
  }
  vlabelA.classList.remove("hidden");
  vlabelA.innerHTML = "<b>A</b>" + esc(state.activeModel ? state.activeModel.name : "active");
  placeLabel(vlabelA, new THREE.Vector3(0, modelBox.max.y + 0.55, 0));
  if (compare.boxB) {
    vlabelB.classList.remove("hidden");
    vlabelB.innerHTML = "<b>B</b>" + esc(compare.name);
    const c = compare.boxB.getCenter(new THREE.Vector3());
    placeLabel(vlabelB, new THREE.Vector3(c.x, compare.boxB.max.y + 0.55, c.z));
  } else {
    vlabelB.classList.add("hidden");
  }
}

$("#versionsClose").addEventListener("click", () => $("#versionsModal").classList.add("hidden"));

/* ------------------------------- approvals UI ------------------------------- */
function setPendingChoice(status) {
  pendingChoice = status;
  $("#btnApprove").classList.toggle("active", status === "approved");
  $("#btnApprove").classList.toggle("ok", status === "approved");
  $("#btnChanges").classList.toggle("active", status === "changes");
  $("#btnChanges").classList.toggle("warn", status === "changes");
}
$("#btnApprove").addEventListener("click", () => setPendingChoice("approved"));
$("#btnChanges").addEventListener("click", () => setPendingChoice("changes"));
$("#btnSubmitApproval").addEventListener("click", () => {
  if (!pendingChoice) return toast("Pick a decision first", "err");
  send({ type: "approval:set", status: pendingChoice, note: $("#approvalNote").value.trim() });
  toast(pendingChoice === "approved" ? "Decision saved â€” approved" : "Decision saved â€” changes requested");
});
$("#btnClearApproval").addEventListener("click", () => {
  send({ type: "approval:set", status: null });
  pendingChoice = null;
  $("#approvalNote").value = "";
  toast("Decision cleared", "info");
});

/* ------------------------------- tabs ------------------------------- */
document.querySelectorAll(".tab").forEach((t) => {
  t.addEventListener("click", () => {
    document.querySelectorAll(".tab").forEach((x) => x.classList.remove("active"));
    t.classList.add("active");
    document.querySelectorAll(".tab-body").forEach((b) => b.classList.add("hidden"));
    $("#tab-" + t.dataset.tab).classList.remove("hidden");
  });
});

/* ------------------------------- modals: rename ------------------------------- */
$("#renameCancel").addEventListener("click", () => $("#renameModal").classList.add("hidden"));
$("#renameSave").addEventListener("click", () => {
  const name = $("#renameInput").value.trim();
  if (!name) return;
  me = { ...me, name: name.slice(0, 40) };
  store.me = me;
  renderMe();
  $("#renameModal").classList.add("hidden");
  sendRaw({ type: "hello", id: me.id, name: me.name, hue: me.hue, projectId: currentProjectId });
  toast("Welcome, " + me.name);
});
["composeModal", "renameModal", "urlModal", "versionsModal", "imageLightbox", "shareModal", "projectModal", "authModal"].forEach((id) => {
  const el = $("#" + id);
  if (!el) return;
  el.addEventListener("click", (e) => { if (e.target.id === id) { el.classList.add("hidden"); if (id === "composeModal") closeCompose(); if (id === "imageLightbox") closeLightbox(); } });
});
$("#composeCancel").addEventListener("click", closeCompose);
$("#composeSend").addEventListener("click", submitCompose);
$("#composeText").addEventListener("keydown", (e) => { if ((e.metaKey || e.ctrlKey) && e.key === "Enter") submitCompose(); });
["renameInput", "urlInput"].forEach((id) => $("#" + id).addEventListener("keydown", (e) => { if (e.key === "Enter") { $("#" + id).dispatchEvent(new KeyboardEvent("click", { bubbles: true })); (id === "renameInput" ? $("#renameSave") : $("#urlLoad")).click(); } }));

/* keyboard */
window.addEventListener("keydown", (e) => {
  const typing = /^(INPUT|TEXTAREA)$/.test(document.activeElement?.tagName || "");
  if (e.key === "Escape") {
    const lb = $("#imageLightbox");
    if (lb && !lb.classList.contains("hidden")) { closeLightbox(); return; }
    const wasCompose = !$("#composeModal").classList.contains("hidden");
    ["composeModal", "renameModal", "urlModal", "versionsModal", "shareModal", "projectModal", "authModal"].forEach((id) => $("#" + id).classList.add("hidden"));
    if (wasCompose) closeCompose();
    if (commentMode || measureMode) setMode(null);
    if (selectedPin) { selectedPin = null; renderComments(); } else { syncPins(); }
    return;
  }
  if (typing) return;
  if (e.key === "c" || e.key === "C") setMode(commentMode ? null : "comment");
  if (e.key === "m" || e.key === "M") setMode(measureMode ? null : "measure");
  if (e.key === "r" || e.key === "R") { if (modelBox) fitCameraTo(currentViewBox(), true); }
});

/* ------------------------------- AI review â€” advanced co-designer ------------------------------- */
function analyzeModel(root) {
  const box = new THREE.Box3().setFromObject(modelRoot);
  const s = box.getSize(new THREE.Vector3());
  const c = box.getCenter(new THREE.Vector3());
  const stats = {
    w: s.x, h: s.y, d: s.z, cx: c.x, cy: c.y, cz: c.z,
    nodes: 0, meshes: 0, materials: new Set(), textures: 0,
    counter: false, header: false, totem: false, table: false,
    footprint: s.x * s.z,
    volume: s.x * s.y * s.z,
    tallElements: 0, lowElements: 0,
    areas: { white: 0, dark: 0, saturated: 0, muted: 0, total: 0 },
    avgY: 0, maxY: box.max.y, minY: box.min.y,
    bounds: { min: box.min.clone(), max: box.max.clone() },
  };
  const hsl = { h: 0, s: 0, l: 0 };
  let sumY = 0;
  root.traverse((o) => {
    if (!o.isMesh) return;
    stats.meshes++;
    stats.nodes++;
    const b = new THREE.Box3().setFromObject(o);
    const hs = b.getSize(new THREE.Vector3());
    sumY += b.getCenter(new THREE.Vector3()).y;
    if (hs.y > 1.6) stats.tallElements++;
    if (hs.y < 0.6 && hs.x > 0.5) stats.lowElements++;
    if (hs.y > 0.7 && hs.y < 1.25 && b.max.y > 0.8 && b.max.y < 1.2 && hs.z < 1.0 && hs.x > 0.8) stats.counter = true;
    if (hs.x > hs.y * 2 && b.max.y > s.y * 0.75) stats.header = true;
    if (hs.y > s.y * 0.6 && hs.x < 0.8 && hs.z < 0.8) stats.totem = true;
    if (hs.y < 0.85 && hs.y > 0.4 && hs.x > 0.9 && hs.z > 0.6) stats.table = true;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    mats.forEach(m=>{
      if (!m) return;
      if (m.name) stats.materials.add(m.name);
      if (m.map) stats.textures++;
      const col = m.color ? m.color : new THREE.Color(0xffffff);
      col.getHSL(hsl);
      stats.areas.total++;
      if (hsl.l > 0.82 && hsl.s < 0.18) stats.areas.white++;
      else if (hsl.l < 0.22) stats.areas.dark++;
      else if (hsl.s > 0.35 && hsl.l > 0.25 && hsl.l < 0.75) stats.areas.saturated++;
      else if (hsl.s < 0.15) stats.areas.muted++;
    });
  });
  stats.avgY = stats.meshes ? sumY / stats.meshes : 0;
  stats.materialCount = stats.materials.size;
  modelStats = stats;
}

function buildFindings(st) {
  const F = [];
  const cats = { compliance: "Compliance", ergonomics:"Ergonomics", brand:"Brand", hierarchy:"Hierarchy", density:"Density", lighting:"Lighting" };
  // 1 compliance height
  if (st.h >= 2.0 && st.h <= 3.3) {
    F.push({ tone:"ok", cat: cats.compliance, conf: 92, title:"Height compliant â€” sweet spot", body:`Total ${st.h.toFixed(2)}m is in 2.0â€“3.3m aisle window. Tall enough for sightlines, under most hall caps (3.5m).`, anchor:[0,st.h,0], fix:"No action. Keep 2.2â€“3.0m for invite feel." });
  } else if (st.h < 2.0) {
    F.push({ tone:"warn", cat: cats.compliance, conf: 88, title:"Short â€” may disappear in aisle", body:`${st.h.toFixed(2)}m reads low. In 2.2â€“3.0m sweet spot stands signal presence.`, anchor:[0,st.h,0], fix:"Raise header/totem +0.4m, preserve 1.0m counter." });
  } else {
    F.push({ tone:"warn", cat: cats.compliance, conf: 96, title:"Tall â€” check venue cap", body:`${st.h.toFixed(2)}m exceeds 3.3m comfort, risks 3.5m hall cap.`, anchor:[0,st.h,0], fix:"Confirm venue clearance; shave 0.2m or make top demountable." });
  }
  // 2 footprint
  if (st.footprint > 12) F.push({ tone:"warn", cat:cats.compliance, conf:78, title:"Large footprint â€” aisle risk", body:`Footprint ${st.footprint.toFixed(1)}mÂ² with ${st.w.toFixed(1)}Ã—${st.d.toFixed(1)}m may encroach 1.2m aisle.`, anchor:[st.w*0.4,0.1,st.d*0.4], fix:"Pull 0.15m inset, verify floor plan." });
  else if (st.footprint < 4) F.push({ tone:"info", cat:cats.density, conf:71, title:"Compact â€” maximize vertical", body:`Small ${st.footprint.toFixed(1)}mÂ² footprint is efficient. Use height + totem for visibility.`, anchor:[0,st.h*0.5,0], fix:"Add 2.4m totem at rear." });
  // 3 palette
  const sat = st.areas.saturated / Math.max(1, st.areas.total);
  const satPct = Math.round(sat*100);
  if (sat >= 0.14) F.push({ tone:"ok", cat:cats.brand, conf:84, title:"Strong brand punch", body:`${satPct}% saturated surfaces â€” will pop from 10m.`, anchor:[0,st.h*0.5,0], fix:"Keep saturated on header + totems, not floor." });
  else if (sat < 0.08) F.push({ tone:"warn", cat:cats.brand, conf:90, title:"Low brand punch", body:`Only ${satPct}% saturated â€” risks blending into neutral hall.`, anchor:[0,st.h*0.92,-st.d*0.35], fix:"Swap one white panel to brand Pantone, matte laminate." });
  else F.push({ tone:"info", cat:cats.brand, conf:76, title:"Balanced palette", body:`${satPct}% saturated is restrained. Works if hall lighting is warm.`, anchor:[0,st.h*0.6,0], fix:"Test under 3000K expo lights; add accent if washes out." });
  // 4 counter ergonomics
  if (st.counter) F.push({ tone:"ok", cat:cats.ergonomics, conf:91, title:"Counter at 1.0m â€” ergonomic", body:"Standing 50/50 height avoids lean. Good for 3-min pitches.", anchor:[st.w*0.25,1.0,st.d*0.3], fix:"Keep knee clearance 0.6m, add bag shelf." });
  else F.push({ tone:"info", cat:cats.ergonomics, conf:68, title:"No clear counter detected", body:"No 1.0m surface found. Reception needs a defined transaction point.", anchor:[0,0.95,0], fix:"Add 0.9â€“1.1m counter â‰¥0.8m wide near entry." });
  // 5 header hierarchy
  if (st.header) F.push({ tone:"ok", cat:cats.hierarchy, conf:82, title:"Header hierarchy anchored", body:"Wide top element establishes signage line. Logo legible if â‰¥60mm cap-height at 3m.", anchor:[0,st.h*0.95,-st.d*0.4], fix:"Place logo left 1/3, tagline â‰¤12 chars, 300mm tall." });
  else F.push({ tone:"info", cat:cats.hierarchy, conf:74, title:"Header not dominant", body:"No wide header â€” hierarchy may float. Eye needs an anchor.", anchor:[0,st.h*0.85,0], fix:"Add 2.8m Ã—0.35m fascia, dark on light or vice versa." });
  // 6 density / sparseness
  if (st.nodes < 8) F.push({ tone:"info", cat:cats.density, conf:80, title:`Sparse â€” ${st.nodes} elements`, body:"Feels empty at 3m. Engagement needs 2â€“3 focal assets.", anchor:[0,st.h*0.5,0], fix:"Add totem + product table + greenery trio." });
  else if (st.nodes > 18) F.push({ tone:"warn", cat:cats.density, conf:77, title:`Dense â€” ${st.nodes} elements`, body:"Risk clutter; sightlines may block. Check 1.2m circulation.", anchor:[0,st.h*0.5,0], fix:"Remove one low element, keep 1.2m clear corridor." });
  else F.push({ tone:"ok", cat:cats.density, conf:73, title:`Balanced density â€” ${st.nodes} elements`, body:"Count is in sweet spot for a 3Ã—3m stand.", anchor:[0,st.h*0.5,0], fix:"Maintain negative space 30%." });
  // 7 dark base
  if (st.areas.dark / Math.max(1, st.areas.total) > 0.08) F.push({ tone:"ok", cat:cats.lighting, conf:79, title:"Dark base grounds palette", body:"Dark platform creates contrast; brand colors pop (gallery trick).", anchor:[0,0.15,st.d*0.25], fix:"Keep base dark, add 5mm shadow gap light strip." });
  // 8 white balance
  if (st.areas.white / Math.max(1, st.areas.total) > 0.45) F.push({ tone:"info", cat:cats.lighting, conf:72, title:"High white ratio", body:"Premium but can wash out under dim hall 150lux.", anchor:[0,st.h*0.5,-st.d*0.4], fix:"Switch one wall to warm white or add texture." });
  // 9 totem/table presence
  if (!st.totem) F.push({ tone:"info", cat:cats.hierarchy, conf:69, title:"No vertical totem", body:"Vertical element helps 10m aisle visibility.", anchor:[st.w*0.4,st.h*0.6,0], fix:"Add 0.5×2.4m totem rear corner." });
  // 10 legibility
  F.push({ tone:"info", cat:cats.hierarchy, conf:85, title:"3m legibility check", body:"Stand back 3m — tagline must read in 2s. If not, pin it now.", anchor:[0,st.h*0.6,0], fix:"60mm cap-height minimum, high contrast." });
  // confidence sort: warn first
  return F.sort((a,b)=> (b.tone==="warn")-(a.tone==="warn") || b.conf - a.conf).slice(0, 8);
}

$("#btnAI")?.addEventListener("click", () => {
  const box = $("#aiResults");
  if (!modelStats) return toast("Load a model first", "err");
  $("#btnAI").disabled = true;
  box.innerHTML = '<div class="ai-loading"><i></i><i></i><i></i></div>';
  setTimeout(() => {
    box.innerHTML = "";
    const findings = buildFindings(modelStats);
    // header summary
    const warnCount = findings.filter(f=>f.tone==="warn").length;
    const okCount = findings.filter(f=>f.tone==="ok").length;
    const summary = el("div","ai-summary");
    summary.innerHTML = `<span class="ai-summary-badge warn">${warnCount} warn</span><span class="ai-summary-badge ok">${okCount} ok</span><span class="ai-summary-meta">${findings.length} checks · ${modelStats.nodes} elements</span>`;
    box.appendChild(summary);
    findings.forEach((f) => {
      const item = el("div", "ai-item");
      const confColor = f.conf>=85 ? "high" : f.conf>=70 ? "mid" : "low";
      item.innerHTML =
        `<div class="ai-item-head">
           <div class="ai-icon ${f.tone}">${f.tone === "ok" ? ICONS.check : f.tone === "warn" ? ICONS.alert : ICONS.sparkle}</div>
           <div class="ai-item-title"><b>${esc(f.title)}</b><span class="ai-cat">${esc(f.cat||"")}</span></div>
           <span class="ai-conf ${confColor}" title="Confidence">${f.conf||""}%</span>
         </div>
         <p>${esc(f.body)}</p>
         ${f.fix ? `<div class="ai-fix"><b>Fix:</b> ${esc(f.fix)}</div>` : ""}
         <div class="ai-item-foot">
           <button class="ai-pin">${ICONS.pin} Pin as markup</button>
           <span class="ai-anchor">anchor ${f.anchor.map(v=>v.toFixed(1)).join(", ")}</span>
         </div>`;
      item.querySelector(".ai-pin").addEventListener("click", (e) => {
        e.target.disabled = true;
        e.target.innerHTML = ICONS.check + " Pinned";
        send({
          type: "comment:add",
          comment: {
            id: uid(), author: "Standio AI", authorHue: 262,
            text: f.title + ": " + f.body + (f.fix ? " Fix: "+f.fix : ""),
            pos: f.anchor, ts: Date.now(), status:"open", resolved:false,
            type:"callout", severity: f.tone==="warn" ? "blocker" : f.tone==="ok" ? "praise" : "suggestion",
            imageUrl: null,
          },
        });
        toast("AI finding pinned");
      });
      box.appendChild(item);
    });
    $("#btnAI").disabled = false;
  }, 700);
});

/* ------------------------------- resize + loop ------------------------------- */
function resize() {
  const w = stage.clientWidth, h = stage.clientHeight;
  if (!w || !h) return;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
new ResizeObserver(resize).observe(stage);
resize();

const clock = new THREE.Clock();
let pulse = 0;
function tick() {
  requestAnimationFrame(tick);
  const dt = Math.min(clock.getDelta(), 0.1);
  updateTween(dt);
  controls.update();
  if (marker.visible) {
    pulse += dt * 4;
    const k = 1 + Math.sin(pulse) * 0.18;
    marker.scale.setScalar(k);
    markerRing.rotation.x = Math.PI / 2;
    markerRing.rotation.z = pulse * 0.7;
    markerRing.scale.setScalar(k);
  }
  updatePinTransforms();
  updateMeasureLabel();
  updateVersionLabels();
  renderer.render(scene, camera);
}
tick();

/* ------------------------------- boot ------------------------------- */
fetchProjects();
renderAll();
if (firebaseReady) {
  // Firebase backend — ensure default project exists, then sync
  (async () => {
    let pid = currentProjectId;
    try {
      const res = await fetch("/api/projects");
      const j = await res.json();
      if (Array.isArray(j.projects) && j.projects.length && !j.projects.some(p => p.id === pid)) pid = j.projects[0].id;
    } catch {}
    await ensureProject(pid, (projectsList.find(p => p.id === pid) || {}).name || "Default Project", me.name);
    startFbSync(pid);
    unlockApp();
  })();
} else {
  connect();
}
loadModel(state.activeModel.url, state.activeModel.name);
setInterval(() => { renderComments(); renderApprovals(); }, 60000); // refresh relative times
