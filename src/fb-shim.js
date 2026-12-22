// Penghubung: program gudang memanggil window.claude.use("db") seperti di Claude.
// Di sini panggilan itu diarahkan ke Firebase Firestore, dengan login Google.
import { initializeApp } from "firebase/app";
import { getAuth, GoogleAuthProvider, signInWithPopup, signInWithRedirect, onAuthStateChanged, signOut } from "firebase/auth";
import { initializeFirestore, persistentLocalCache, persistentMultipleTabManager, doc, collection, getDoc, getDocFromServer, setDoc, deleteDoc, onSnapshot, runTransaction } from "firebase/firestore";

const cfg = window.APP_CONFIG || {};
const app = initializeApp(cfg.firebase);
const auth = getAuth(app);
const fs = initializeFirestore(app, { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) });

function snap(s) { return { exists: s.exists(), id: s.id, cached: !!(s.metadata && s.metadata.fromCache), data: () => s.data() }; }
function ref(path) { return doc(fs, ...path.split("/")); }

let canEdit = false;
let editCb = null;
const viewOnly = () => Promise.reject(Object.assign(new Error("Mode lihat saja"), { code: "view-only" }));
const db = Object.freeze({
  get canEdit() { return canEdit; },
  onEdit(cb) { editCb = cb; },
  // Tulis semua potongan + meta sekaligus, hanya kalau isi server masih versi "expect". Kalau sudah berubah: error "conflict".
  commit(expect, chunks, meta) {
    if (!canEdit) return viewOnly();
    return runTransaction(fs, async (tx) => {
      const s = await tx.get(ref("gudang/meta"));
      const cur = s.exists() ? s.data() : null;
      if ((cur ? cur.r : null) !== expect) throw Object.assign(new Error("conflict"), { code: "conflict", meta: cur });
      chunks.forEach((c, i) => tx.set(ref("gudang/c" + i), c));
      tx.set(ref("gudang/meta"), meta);
    });
  },
  doc(path) {
    return Object.freeze({
      get: async () => snap(await getDoc(ref(path))),
      getFresh: async () => snap(await getDocFromServer(ref(path))),
      set: (data) => canEdit ? setDoc(ref(path), data) : viewOnly(),
      delete: () => canEdit ? deleteDoc(ref(path)) : viewOnly(),
      onSnapshot: (cb, err) => onSnapshot(ref(path), (s) => cb(snap(s)), err || (() => {}))
    });
  },
  collection(name) {
    return Object.freeze({
      onSnapshot: (cb, err) => onSnapshot(collection(fs, name), (qs) => cb({ docs: qs.docs.map(snap) }), err || (() => {}))
    });
  }
});

// ---------- Layar login ----------
const gate = document.getElementById("login-gate");
const msg = document.getElementById("login-msg");
const btn = document.getElementById("login-btn");
const out = document.getElementById("logout-btn");
const provider = new GoogleAuthProvider();
provider.setCustomParameters({ prompt: "select_account" });

btn.addEventListener("click", async () => {
  msg.textContent = "Membuka login Google…";
  try { await signInWithPopup(auth, provider); }
  catch (e) {
    if (e && (e.code === "auth/popup-blocked" || e.code === "auth/operation-not-supported-in-this-environment")) return signInWithRedirect(auth, provider);
    msg.textContent = "Login gagal: " + ((e && e.code) || e);
  }
});
out.addEventListener("click", () => signOut(auth).then(() => location.reload()));

let resolved = false;
onAuthStateChanged(auth, async (user) => {
  if (!user) { gate.hidden = false; out.hidden = true; msg.textContent = "Masuk dengan akun Google yang sudah didaftarkan pemilik toko."; return; }
  // Cek izin: hanya email yang terdaftar di Firestore rules yang bisa membaca data.
  try { await getDoc(ref("gudang/meta")); }
  catch (e) {
    if (!e || e.code !== "permission-denied") { /* internet putus: tetap masuk, data dikirim nanti */ }
    else {
    gate.hidden = false;
    msg.textContent = user.email + " belum diberi akses. Minta pemilik toko menambahkan email ini.";
    btn.textContent = "Masuk dengan akun lain";
    await signOut(auth);
    return;
    }
  }
  // Editor = pemilik atau email di config/users (hanya mereka yang boleh membaca dokumen itu).
  // Kalau internet putus saat memeriksa, pakai izin terakhir yang diketahui di perangkat ini, lalu diperiksa lagi saat online.
  const K = "gudang_izin_" + user.uid;
  const bar = () => {
    let b = document.getElementById("view-only-bar");
    if (canEdit) { if (b) b.remove(); return; }
    if (b) return;
    b = document.createElement("div");
    b.id = "view-only-bar";
    b.textContent = "Mode lihat saja (" + user.email + "). Perubahan tidak disimpan. Minta pemilik toko menambahkan email ini untuk bisa mengedit.";
    document.body.appendChild(b);
  };
  const izin = async () => {
    try { await getDocFromServer(ref("config/users")); canEdit = true; }
    catch (e) {
      if (e && e.code === "permission-denied") canEdit = false;
      else { try { canEdit = localStorage.getItem(K) === "1"; } catch (x) { canEdit = false; } addEventListener("online", async () => { const w = canEdit; await izin(); if (w !== canEdit) { bar(); if (editCb) editCb(canEdit); } }, { once: true }); return; }
    }
    try { localStorage.setItem(K, canEdit ? "1" : "0"); } catch (x) { /* abaikan */ }
  };
  await izin(); bar();
  gate.hidden = true; out.hidden = false; out.title = "Keluar (" + user.email + ")";
  if (!resolved) { resolved = true; window.__fbResolve(db); }
});
