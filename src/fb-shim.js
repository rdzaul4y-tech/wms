// Penghubung: program gudang memanggil window.claude.use("db") seperti di Claude.
// Di sini panggilan itu diarahkan ke Firebase Firestore, dengan login Google.
import { initializeApp } from "firebase/app";
import { getAuth, GoogleAuthProvider, signInWithPopup, signInWithRedirect, onAuthStateChanged, signOut } from "firebase/auth";
import { initializeFirestore, persistentLocalCache, persistentMultipleTabManager, doc, collection, getDoc, setDoc, deleteDoc, onSnapshot } from "firebase/firestore";

const cfg = window.APP_CONFIG || {};
const app = initializeApp(cfg.firebase);
const auth = getAuth(app);
const fs = initializeFirestore(app, { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) });

function snap(s) { return { exists: s.exists(), id: s.id, data: () => s.data() }; }
function ref(path) { return doc(fs, ...path.split("/")); }

let canEdit = false;
const viewOnly = () => Promise.reject(Object.assign(new Error("Mode lihat saja"), { code: "view-only" }));
const db = Object.freeze({
  doc(path) {
    return Object.freeze({
      get: async () => snap(await getDoc(ref(path))),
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
    gate.hidden = false;
    msg.textContent = user.email + " belum diberi akses. Minta pemilik toko menambahkan email ini.";
    btn.textContent = "Masuk dengan akun lain";
    await signOut(auth);
    return;
  }
  // Editor = pemilik atau email di config/users (hanya mereka yang boleh membaca dokumen itu).
  try { await getDoc(ref("config/users")); canEdit = true; } catch (e) { canEdit = false; }
  if (!canEdit) {
    const b = document.createElement("div");
    b.id = "view-only-bar";
    b.textContent = "Mode lihat saja (" + user.email + "). Perubahan tidak disimpan. Minta pemilik toko menambahkan email ini untuk bisa mengedit.";
    document.body.appendChild(b);
  }
  gate.hidden = true; out.hidden = false; out.title = "Keluar (" + user.email + ")";
  if (!resolved) { resolved = true; window.__fbResolve(db); }
});
