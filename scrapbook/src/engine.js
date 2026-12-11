(() => {
  "use strict";
  const PRISTINE = "<!doctype html>\n" + document.documentElement.outerHTML;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const DESIGN = document.documentElement.dataset.design || "zine-merah";
  const DEF_MODE = document.documentElement.dataset.mode === "port" ? "port" : "land";
  const book = $("#book");
  /* Setiap halaman di HTML adalah templat. Urutan & salinan halaman disimpan di state.pages. */
  const TPL = new Map(), TPL_ORDER = [];
  $$(".page", book).forEach(p => { TPL.set(p.dataset.id, p.cloneNode(true)); TPL_ORDER.push(p.dataset.id); book.removeChild(p); });
  const defaultPages = () => TPL_ORDER.map(id => ({ tpl: id, uid: id }));
  let pages = [];

  const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
  /* tampilkan / sembunyikan lapisan (lembar bawah) dengan animasi singkat */
  const showLayer = el => { el.classList.remove("closing"); el.hidden = false; };
  const hideLayer = el => {
    if (el.hidden || el.classList.contains("closing")) return;
    if (reduced()) { el.hidden = true; return; }
    el.classList.add("closing");
    setTimeout(() => { el.hidden = true; el.classList.remove("closing"); }, 150);
  };

  let printUrls = [];      // gambar lembar untuk cetak di WebKit; dibuang bila isi berubah
  let framed = false;
  try { framed = window.self !== window.top; } catch (e) { framed = true; }
  if (framed) document.body.classList.add("framed");

  /* ---------- keys & defaults ---------- */
  let defaults = new Map();
  let texts = [], photos = [], checks = [];
  const tidy = s => s.replace(/\r/g, "").replace(/[ \t]+\n/g, "\n").replace(/\n[ \t]+/g, "\n").trim();
  function buildPages() {
    defaults = new Map(); texts = []; photos = []; checks = [];
    pages = state.pages.filter(x => TPL.has(x.tpl)).map(x => {
      const p = TPL.get(x.tpl).cloneNode(true);
      const id = x.uid;
      p.dataset.uid = id;
      $$("[e]", p).forEach((el, i) => { el.dataset.k = id + "-t" + i; const t = tidy(el.textContent); el.textContent = t; defaults.set(el, t); texts.push(el); });
      $$(".ph", p).forEach((el, i) => { el.dataset.k = id + "-p" + i; photos.push(el); });
      $$(".ck", p).forEach((el, i) => { el.dataset.k = id + "-c" + i; checks.push(el); });
      const tools = document.createElement("div");
      tools.className = "pg-tools edit-only";
      tools.innerHTML = '<button type="button" class="pg-btn" data-pg="add">+ Halaman</button><button type="button" class="pg-btn del" data-pg="del">Hapus</button>';
      p.append(tools);
      return p;
    });
    decorate();
  }

  /* ---------- storage ---------- */
  function openDb() {
    return new Promise((res, rej) => {
      const r = indexedDB.open("zine-kita", 1);
      r.onupgradeneeded = () => r.result.createObjectStore("kv");
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
  }
  async function dbGet(k) {
    try { const db = await openDb(); return await new Promise((res, rej) => { const q = db.transaction("kv").objectStore("kv").get(k); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); }); }
    catch (e) { return null; }
  }
  async function dbSet(k, v) {
    try { const db = await openDb(); await new Promise((res, rej) => { const t = db.transaction("kv", "readwrite"); t.objectStore("kv").put(v, k); t.oncomplete = res; t.onerror = () => rej(t.error); }); return true; }
    catch (e) { return false; }
  }

  let embedded = null;
  try { embedded = JSON.parse($("#sb-data").textContent); } catch (e) { embedded = null; }
  const newId = () => Math.random().toString(36).slice(2, 10);
  let state = { sid: newId(), texts: {}, photos: {}, checks: {}, mode: innerWidth < 720 ? "port" : DEF_MODE, edit: !embedded };
  let storeKey = DESIGN === "zine-merah" ? "state" : DESIGN + ":state";
  if (embedded) document.body.classList.add("shared");

  const statusEl = $("#status");
  let saveTimer = null;
  function save() {
    if (printUrls.length) clearPrintImages();
    statusEl.textContent = "Menyimpan…";
    clearTimeout(saveTimer);
    saveTimer = setTimeout(async () => {
      const ok = await dbSet(storeKey, state);
      statusEl.textContent = ok ? "Tersimpan" : "Tidak tersimpan";
    }, 350);
  }
  const toastEl = $("#toast");
  let toastTimer = null;
  function toast(msg) { toastEl.textContent = msg; toastEl.classList.add("show"); clearTimeout(toastTimer); toastTimer = setTimeout(() => toastEl.classList.remove("show"), 2600); }

  /* ---------- render ---------- */
  const CAM = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 8h3l1.6-2.2h6.8L17 8h3v11H4z"/><circle cx="12" cy="13.2" r="3.6"/></svg>';
  function renderPhoto(ph, fresh) {
    const d = state.photos[ph.dataset.k];
    ph.classList.toggle("has", !!d);
    ph.textContent = "";
    if (d) {
      const img = new Image();
      img.alt = ""; img.draggable = false; img.src = d.src;
      if (fresh) img.classList.add("fresh");
      img.style.objectPosition = (d.x ?? 50) + "% " + (d.y ?? 50) + "%";
      const rm = document.createElement("button");
      rm.type = "button"; rm.className = "ph-rm edit-only"; rm.setAttribute("aria-label", "Hapus foto"); rm.textContent = "×";
      ph.append(img, rm);
    } else {
      ph.insertAdjacentHTML("beforeend", '<span class="ph-empty">' + CAM + '</span>');
    }
  }
  const esc = t => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const rawOf = el => { const v = state.texts[el.dataset.k]; return v != null ? v : defaults.get(el); };
  function renderText(el) {
    const raw = rawOf(el);
    if (el.hasAttribute("rich") && document.activeElement !== el) el.innerHTML = esc(raw).replace(/\*([^*\n]+)\*/g, "<b>$1</b>");
    else el.textContent = raw;
  }
  book.addEventListener("focusin", e => { const el = e.target.closest && e.target.closest("[rich]"); if (el && state.edit) el.textContent = rawOf(el); });
  book.addEventListener("focusout", e => { const el = e.target.closest && e.target.closest("[rich]"); if (el) setTimeout(() => renderText(el), 0); });
  function renderAll() {
    texts.forEach(renderText);
    photos.forEach(ph => renderPhoto(ph));
    checks.forEach(el => { const on = !!state.checks[el.dataset.k]; el.classList.toggle("on", on); el.setAttribute("aria-pressed", on); });
  }

  /* ---------- layout ---------- */
  const pageStyle = $("#page-size");
  function layout() {
    const m = state.mode;
    const groups = [];
    /* lanskap: dua halaman per lembar. Halaman bertanda data-solo (mis. sampul) berdiri sendiri; "right" = di sisi kanan lembar, "left" = di sisi kiri */
    if (m === "land") {
      for (let i = 0; i < pages.length; i++) {
        const a = pages[i], b = pages[i + 1];
        if (!a.dataset.solo && b && !b.dataset.solo) { groups.push([a, b]); i++; } else groups.push([a]);
      }
    } else pages.forEach(p => groups.push([p]));
    const frag = document.createDocumentFragment();
    groups.forEach(g => {
      const wrap = document.createElement("div"); wrap.className = "sheet-wrap " + m;
      const lab = document.createElement("div"); lab.className = "sheet-label";
      const nums = g.map(p => pages.indexOf(p) + 1);
      const n = document.createElement("span"); n.className = "lab-n"; n.textContent = "hal. " + nums.join(" & ");
      const t = document.createElement("span"); t.className = "lab-t"; t.textContent = g.map(p => p.dataset.label).join(" · ");
      lab.append(n, t);
      const sheet = document.createElement("div"); sheet.className = "sheet " + m + (g.length === 1 && m === "land" ? " solo-" + (g[0].dataset.solo || "left") : "");
      g.forEach(p => sheet.append(p));
      wrap.append(lab, sheet); frag.append(wrap);
    });
    book.replaceChildren(frag);
    pageStyle.textContent = "@page{size:A4 " + (m === "land" ? "landscape" : "portrait") + ";margin:0}";
    $(".seg").dataset.mode = m;
    $("#m-land").setAttribute("aria-pressed", m === "land");
    $("#m-port").setAttribute("aria-pressed", m === "port");
  }

  /* ---------- edit mode ---------- */
  let plainOnly = null;
  function setEdit(on) {
    const was = document.body.classList.contains("editing");
    if (was && !on && !reduced()) {
      document.body.classList.add("edit-out");
      setTimeout(() => document.body.classList.remove("edit-out"), 240);
    }
    state.edit = on;
    document.body.classList.toggle("editing", on);
    $("#t-edit").setAttribute("aria-pressed", on);
    $("#t-edit").textContent = on ? "Selesai edit" : "Mode edit";
    if (!on) { stopPan(); hideLayer($("#menu")); }
    texts.forEach(el => {
      if (on) {
        if (plainOnly === null) { el.contentEditable = "plaintext-only"; plainOnly = el.contentEditable === "plaintext-only"; }
        el.contentEditable = plainOnly ? "plaintext-only" : "true";
        el.spellcheck = false;
      } else el.removeAttribute("contenteditable");
    });
    photos.forEach(ph => {
      if (on) { ph.tabIndex = 0; ph.setAttribute("role", "button"); ph.setAttribute("aria-label", "Pilih foto"); }
      else { ph.removeAttribute("tabindex"); ph.removeAttribute("role"); ph.removeAttribute("aria-label"); }
    });
  }

  book.addEventListener("input", e => {
    const el = e.target.closest("[e]");
    if (!el) return;
    state.texts[el.dataset.k] = el.innerText.replace(/\n$/, "");
    save();
  });
  book.addEventListener("paste", e => {
    const el = e.target.closest("[e]");
    if (!el || plainOnly) return;
    e.preventDefault();
    const txt = (e.clipboardData || window.clipboardData).getData("text/plain");
    document.execCommand("insertText", false, txt);
  });

  /* ---------- photos ---------- */
  const isHeic = f => /image\/hei[cf]/i.test(f.type) || /\.hei[cf]$/i.test(f.name || "");
  let heicLib = null;
  function loadHeic() {
    const urls = ["https://cdn.jsdelivr.net/npm/heic2any@0.0.4/dist/heic2any.min.js", "https://unpkg.com/heic2any@0.0.4/dist/heic2any.min.js"];
    const tryLoad = i => new Promise((res, rej) => {
      if (i >= urls.length) { rej(new Error("heic")); return; }
      const s = document.createElement("script");
      s.src = urls[i];
      s.onload = () => window.heic2any ? res(window.heic2any) : rej(new Error("heic"));
      s.onerror = () => { s.remove(); tryLoad(i + 1).then(res, rej); };
      document.head.append(s);
    });
    if (!heicLib) heicLib = tryLoad(0).catch(e => { heicLib = null; throw e; });
    return heicLib;
  }
  async function heicToJpeg(file) {
    const conv = await loadHeic();
    const out = await conv({ blob: file, toType: "image/jpeg", quality: 0.9 });
    return Array.isArray(out) ? out[0] : out;
  }
  async function draw(blob) {
    const max = 1600;
    let src = null, w = 0, h = 0, url = null;
    try {
      if (window.createImageBitmap) {
        try { src = await createImageBitmap(blob, { imageOrientation: "from-image" }); w = src.width; h = src.height; } catch (e) { src = null; }
      }
      if (!src) {
        url = URL.createObjectURL(blob);
        const img = new Image(); img.src = url; await img.decode();
        src = img; w = img.naturalWidth; h = img.naturalHeight;
      }
      if (!w || !h) throw new Error("empty");
      const s = Math.min(1, max / Math.max(w, h));
      const c = document.createElement("canvas"); c.width = Math.round(w * s); c.height = Math.round(h * s);
      const ctx = c.getContext("2d");
      ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, c.width, c.height);
      ctx.drawImage(src, 0, 0, c.width, c.height);
      if (src.close) src.close();
      return c.toDataURL("image/jpeg", 0.85);
    } finally { if (url) URL.revokeObjectURL(url); }
  }
  async function compress(file) {
    if (isHeic(file)) {
      try { return await draw(file); } catch (e) { return await draw(await heicToJpeg(file)); }
    }
    try { return await draw(file); }
    catch (e) { return await draw(await heicToJpeg(file)); }
  }
  const imageFiles = list => Array.from(list || []).filter(f => /^image\//.test(f.type) || isHeic(f) || !f.type);

  let busy = false;
  async function placeFiles(files, first) {
    files = imageFiles(files);
    if (!files.length) return;
    if (busy) { toast("Tunggu, foto sebelumnya masih diproses."); return; }
    busy = true;
    const empties = photos.filter(ph => ph !== first && !state.photos[ph.dataset.k]);
    const targets = first ? [first, ...empties] : empties;
    let n = 0, failed = 0, i = 0;
    for (const f of files) {
      const ph = targets[i]; if (!ph) break;
      statusEl.textContent = "Memproses foto " + (n + failed + 1) + "/" + Math.min(files.length, targets.length) + "…";
      ph.classList.add("loading");
      try { state.photos[ph.dataset.k] = { src: await compress(f), x: 50, y: 50 }; renderPhoto(ph, true); n++; i++; }
      catch (e) { failed++; }
      ph.classList.remove("loading");
    }
    busy = false;
    save();
    const left = files.length - n - failed;
    if (failed) toast(failed + " foto tidak bisa dibuka. Foto HEIC perlu koneksi internet; atau simpan ulang sebagai JPG.");
    else if (left > 0) toast(n + " foto dimasukkan. " + left + " foto tidak muat, semua bingkai sudah terisi.");
    else if (files.length > 1) toast(n + " foto dimasukkan.");
  }

  let target = null, lastPh = null;
  const fileOne = $("#file-one"), fileCam = $("#file-cam"), fileMany = $("#file-many");
  const openInput = inp => { inp.value = ""; inp.click(); };
  fileOne.addEventListener("change", () => placeFiles(fileOne.files, target));
  fileCam.addEventListener("change", () => placeFiles(fileCam.files, target));
  fileMany.addEventListener("change", () => placeFiles(fileMany.files, null));
  $("#b-many").addEventListener("click", () => openInput(fileMany));

  /* menu */
  const menu = $("#menu");
  function openMenu(ph) {
    target = lastPh = ph;
    const has = !!state.photos[ph.dataset.k];
    $$("[data-has]", menu).forEach(b => { b.hidden = !has; });
    showLayer(menu);
    $(".mbtn", menu).focus();
  }
  function closeMenu() { hideLayer(menu); if (target) try { target.focus({ preventScroll: true }); } catch (e) {} }
  menu.addEventListener("click", e => {
    if (e.target === menu) { closeMenu(); return; }
    const b = e.target.closest("[data-act]"); if (!b) return;
    const act = b.dataset.act, ph = target;
    hideLayer(menu);
    if (act === "gallery") openInput(fileOne);
    else if (act === "camera") openInput(fileCam);
    else if (act === "pan") startPan(ph);
    else if (act === "remove") { delete state.photos[ph.dataset.k]; renderPhoto(ph); save(); }
  });
  document.addEventListener("keydown", e => {
    if (e.key === "Escape") { if (!menu.hidden) closeMenu(); else if (panPh) stopPan(); }
  });

  /* pan mode (touch needs it so the page still scrolls) */
  let panPh = null;
  const panDone = $("#pan-done");
  function startPan(ph) { stopPan(); panPh = ph; ph.classList.add("panning"); panDone.hidden = false; }
  function stopPan() { if (panPh) panPh.classList.remove("panning"); panPh = null; panDone.hidden = true; }
  panDone.addEventListener("click", () => { stopPan(); save(); });

  let drag = null;
  book.addEventListener("pointerdown", e => {
    if (!state.edit || e.button > 0) return;
    const ph = e.target.closest(".ph");
    if (!ph || e.target.closest(".ph-rm")) return;
    const img = ph.querySelector("img");
    const d = state.photos[ph.dataset.k];
    const canPan = !!img && (e.pointerType === "mouse" || ph === panPh);
    drag = { ph, img, canPan, x: e.clientX, y: e.clientY, moved: false, sx: d ? d.x ?? 50 : 50, sy: d ? d.y ?? 50 : 50 };
    if (canPan) { e.preventDefault(); try { ph.setPointerCapture(e.pointerId); } catch (_) {} }
  });
  book.addEventListener("pointermove", e => {
    if (!drag) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (!drag.moved && Math.hypot(dx, dy) < 6) return;
    drag.moved = true;
    if (!drag.canPan) return;
    const { ph, img } = drag;
    ph.classList.add("grabbing");
    const fw = ph.clientWidth, fh = ph.clientHeight, nw = img.naturalWidth || 1, nh = img.naturalHeight || 1;
    const s = Math.max(fw / nw, fh / nh), ox = nw * s - fw, oy = nh * s - fh;
    const clamp = v => Math.max(0, Math.min(100, v));
    const d = state.photos[ph.dataset.k];
    if (ox > 1) d.x = clamp(drag.sx - dx / ox * 100);
    if (oy > 1) d.y = clamp(drag.sy - dy / oy * 100);
    img.style.objectPosition = d.x + "% " + d.y + "%";
  });
  function endDrag(e) {
    if (!drag) return;
    const dd = drag; drag = null;
    dd.ph.classList.remove("grabbing");
    if (dd.moved) { suppressUntil = Date.now() + 400; if (dd.canPan) save(); }
  }
  let suppressUntil = 0;
  book.addEventListener("pointerup", endDrag);
  book.addEventListener("pointercancel", endDrag);
  book.addEventListener("keydown", e => {
    const ph = e.target.closest(".ph");
    if (state.edit && ph && e.target === ph && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); openMenu(ph); }
  });
  book.addEventListener("focusin", e => { const ph = e.target.closest && e.target.closest(".ph"); if (ph) lastPh = ph; });

  /* drag & drop files */
  let dropPh = null;
  const hasFiles = e => e.dataTransfer && Array.from(e.dataTransfer.types || []).includes("Files");
  book.addEventListener("dragover", e => {
    if (!state.edit || !hasFiles(e)) return;
    e.preventDefault(); e.dataTransfer.dropEffect = "copy";
    const ph = e.target.closest(".ph");
    if (ph !== dropPh) { if (dropPh) dropPh.classList.remove("drop"); dropPh = ph; if (ph) ph.classList.add("drop"); }
  });
  book.addEventListener("dragleave", e => { if (dropPh && !book.contains(e.relatedTarget)) { dropPh.classList.remove("drop"); dropPh = null; } });
  book.addEventListener("drop", e => {
    if (!state.edit || !hasFiles(e)) return;
    e.preventDefault();
    const ph = e.target.closest(".ph");
    if (dropPh) dropPh.classList.remove("drop"); dropPh = null;
    placeFiles(e.dataTransfer.files, ph);
  });
  window.addEventListener("dragover", e => { if (hasFiles(e)) e.preventDefault(); });
  window.addEventListener("drop", e => { if (hasFiles(e) && !book.contains(e.target)) { e.preventDefault(); if (state.edit) placeFiles(e.dataTransfer.files, null); } });

  /* paste an image (Ctrl/Cmd+V) */
  document.addEventListener("paste", e => {
    if (!state.edit || !e.clipboardData) return;
    const files = Array.from(e.clipboardData.items || []).filter(it => it.kind === "file" && /^image\//.test(it.type)).map(it => it.getAsFile()).filter(Boolean);
    if (!files.length) return;
    e.preventDefault(); e.stopPropagation();
    placeFiles(files, lastPh && document.contains(lastPh) ? lastPh : null);
  }, true);

  book.addEventListener("click", e => {
    const rm = e.target.closest(".ph-rm");
    if (rm) { const ph = rm.closest(".ph"); if (ph === panPh) stopPan(); delete state.photos[ph.dataset.k]; renderPhoto(ph); save(); return; }
    const ph = e.target.closest(".ph");
    if (ph && state.edit) {
      if (Date.now() < suppressUntil || ph === panPh) return;
      if (panPh) { stopPan(); save(); }
      openMenu(ph); return;
    }
    const ck = e.target.closest(".ck");
    if (ck) { const k = ck.dataset.k; state.checks[k] = !state.checks[k]; ck.classList.toggle("on", state.checks[k]); ck.setAttribute("aria-pressed", state.checks[k]); save(); }
  });

  /* ---------- toolbar ---------- */
  function switchMode(m) {
    if (state.mode === m) return;
    const anchor = currentPageIndex();
    const run = () => { state.mode = m; layout(); jumpToPage(anchor); updatePager(); save(); };
    if (document.startViewTransition && !reduced()) document.startViewTransition(run); else run();
  }
  $("#m-land").addEventListener("click", () => switchMode("land"));
  $("#m-port").addEventListener("click", () => switchMode("port"));
  $("#t-edit").addEventListener("click", () => { setEdit(!state.edit); save(); });
  /* Safari (macOS/iOS) dan semua browser di iPhone/iPad memakai mesin WebKit yang menambah margin cetak sendiri */
  const ua = navigator.userAgent;
  const webkitPrint = /iP(hone|ad|od)/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)
    || (/Safari\//.test(ua) && !/Chrome|Chromium|Edg|OPR|Android|Firefox/.test(ua));
  const pz = $("#pz"), printMenu = $("#print-menu");
  let zoomPick = "0.80";
  try { const z = localStorage.getItem("zk-print-zoom"); if (z && pz.querySelector('[data-z="' + z + '"]')) zoomPick = z; } catch (e) {}
  function applyZoom() {
    document.documentElement.style.setProperty("--print-zoom", zoomPick);
    $$("button", pz).forEach(b => b.setAttribute("aria-pressed", b.dataset.z === zoomPick));
  }
  applyZoom();
  if (webkitPrint) document.documentElement.classList.add("safe-print");
  const doPrint = () => setTimeout(() => window.print(), 80);
  $("#b-print").addEventListener("click", () => {
    if (document.activeElement) document.activeElement.blur();
    if (webkitPrint) { showLayer(printMenu); $("[data-print]", printMenu).focus({ preventScroll: true }); } else doPrint();
  });
  /* WebKit: mesin cetaknya salah menggambar gradasi/latar dan menambah margin sendiri, jadi yang dicetak adalah gambar
     setiap lembar (hasil foto layar yang sama dengan Unduh PDF), bukan halaman webnya. */
  async function printFlow(strict) {
    try { await printAsImages(!!strict); }
    catch (e) {
      if (e && e.message === "cancel") { hideLayer(expMenu); return; }
      console.error(e); clearPrintImages();
      expOut = { kind: "direct" };
      $("#exp-done").textContent = "Maaf, lembar gagal disiapkan sebagai gambar. Coba mode kompatibel, atau cetak langsung (tampilan di hasil cetak bisa berbeda dari web).";
      const er = $("#exp-err"); er.textContent = (e && e.name ? e.name + ": " : "") + (e && e.message ? e.message : String(e)); er.hidden = false;
      $("#exp-save").textContent = "Cetak langsung (bisa berbeda)"; $("#exp-save").hidden = false; $("#exp-open").hidden = true; $("#exp-how").hidden = true; $("#exp-diag").hidden = true;
      setStage("done"); showLayer(expMenu);
    }
  }
  pz.addEventListener("click", e => {
    const b = e.target.closest("[data-z]"); if (!b) return;
    zoomPick = b.dataset.z; try { localStorage.setItem("zk-print-zoom", zoomPick); } catch (er) {}
    applyZoom();
  });
  printMenu.addEventListener("click", e => {
    if (e.target === printMenu || e.target.closest("[data-cancel]")) { hideLayer(printMenu); return; }
    if (e.target.closest("[data-print]")) { hideLayer(printMenu); setTimeout(printFlow, 260); }
  });
  document.addEventListener("keydown", e => { if (e.key === "Escape" && !printMenu.hidden) hideLayer(printMenu); });
  const resetBtn = $("#b-reset");
  let resetArmed = null;
  resetBtn.addEventListener("click", () => {
    if (!resetArmed) {
      resetBtn.textContent = "Yakin? Klik lagi";
      resetArmed = setTimeout(() => { resetArmed = null; resetBtn.textContent = "Reset"; }, 3500);
      return;
    }
    clearTimeout(resetArmed); resetArmed = null; resetBtn.textContent = "Reset";
    state.texts = {}; state.photos = {}; state.checks = {}; state.pages = defaultPages();
    rebuild(); save(); toast("Semua halaman, foto, dan tulisan kembali ke awal.");
  });

  function download(blob, name) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob); a.download = name;
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }
  $("#b-share").addEventListener("click", async () => {
    const data = Object.assign({}, state, { edit: false });
    const json = JSON.stringify(data).replace(/</g, "\\u003c");
    const open = '<scr' + 'ipt id="sb-data" type="application/json">';
    const a = PRISTINE.indexOf(open), b = PRISTINE.indexOf("</scr" + "ipt>", a);
    if (a < 0 || b < 0) { toast("File tidak bisa dibuat."); return; }
    const html = PRISTINE.slice(0, a + open.length) + json + PRISTINE.slice(b);
    const name = DESIGN + ".html";
    const blob = new Blob([html], { type: "text/html" });
    try {
      const file = new File([blob], name, { type: "text/html" });
      if (matchMedia("(pointer:coarse)").matches && navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: document.title });
        return;
      }
    } catch (e) { if (e && e.name === "AbortError") return; }
    download(blob, name);
    toast("File " + name + " terunduh.");
  });

  /* ---------- unduh PDF / gambar ----------
     Setiap halaman "difoto" dengan mesin render browser sendiri (SVG foreignObject -> canvas), jadi hasilnya sama dengan
     tampilan layar dan tidak bergantung pada mesin cetak Safari/iPhone yang mengubah tampilan. Huruf dan gambar ditanam
     (data URI) karena gambar SVG tidak boleh memuat sumber luar. PDF dicetak dari berkasnya (A4 tepat), bukan dari halaman web. */
  const expMenu = $("#export-menu");
  const expEl = k => $('[data-st="' + k + '"]', expMenu);
  const setStage = k => { ["choose", "busy", "done"].forEach(n => { expEl(n).hidden = n !== k; }); if (k === "choose") $("#exp-prev").hidden = true; };
  const enc = new TextEncoder();
  const A4W = 794, A4H = 1123;            // A4 pada 96 dpi
  const EXP_SCALE = 2;                    // ~192 dpi
  const diag = { fonts: 0, tries: [] };
  let expCancel = false, expBusy = false, expOut = null, expKind = "pdf", fontCssPromise = null, prevUrl = null, openUrl = null;

  const blobToDataUrl = blob => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(r.error); r.readAsDataURL(blob); });
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const coarseShare = () => matchMedia("(pointer:coarse)").matches && !!navigator.canShare;

  /* huruf Google Fonts yang dipakai halaman, ditanam sebagai data URI (hanya subset latin) */
  function embeddedFontCss() {
    if (fontCssPromise) return fontCssPromise;
    fontCssPromise = (async () => {
      let out = "";
      for (const l of $$('link[rel="stylesheet"]').filter(l => /fonts\.googleapis\.com/.test(l.href))) {
        let css; try { css = await (await fetch(l.href)).text(); } catch (e) { continue; }
        const blocks = [...css.matchAll(/\/\*\s*([\w-]+)\s*\*\/\s*(@font-face\s*\{[^}]*\})/g)].filter(m => m[1] === "latin" || m[1] === "latin-ext");
        const done = await Promise.all(blocks.map(async m => {
          const u = m[2].match(/url\((https:[^)]+)\)/);
          if (!u) return "";
          try { const data = await blobToDataUrl(await (await fetch(u[1])).blob()); return m[2].replace(u[1], () => data); } catch (e) { return ""; }
        }));
        out += done.join("\n");
      }
      return out;
    })();
    return fontCssPromise;
  }

  const pageCss = () => $$("style").filter(s => s.id !== "page-size").map(s => s.textContent).join("\n");

  /* gambar latar (data URI besar) hanya disertakan bila dipakai halaman di lembar itu: SVG jauh lebih kecil dan cepat */
  let assetRuleCache = null;
  function assetRules() {
    if (assetRuleCache) return assetRuleCache;
    const out = [];
    const walk = rules => {
      for (const r of rules) {
        if (r.cssRules && !r.selectorText) { walk(r.cssRules); continue; }
        if (!r.selectorText || !r.style) continue;
        const vars = new Set([...r.style.cssText.matchAll(/var\((--asset-[\w-]+)/g)].map(m => m[1]));
        if (vars.size) out.push({ sel: r.selectorText.replace(/::?(before|after|first-letter|first-line|selection|marker)/g, ""), vars });
      }
    };
    for (const sh of Array.from(document.styleSheets)) { try { walk(sh.cssRules); } catch (e) {} }
    return (assetRuleCache = out);
  }
  function usedAssets(pgs) {
    const need = new Set();
    for (const r of assetRules()) {
      let hit = false;
      try { hit = pgs.some(p => p.matches(r.sel) || !!p.querySelector(r.sel)); } catch (e) { hit = true; }
      if (hit) r.vars.forEach(v => need.add(v));
    }
    return need;
  }
  const trimAssets = (css, need) => css.replace(/(--asset-[\w-]+):url\("data:[^"]+"\);?/g, (m, name) => need.has(name) ? m : "");

  function cleanClone(pg, w, h) {
    const c = pg.cloneNode(true);
    $$(".pg-tools,.ph-rm,.ph-empty", c).forEach(n => n.remove());
    ["fresh", "page-new", "leaving", "loading", "drop", "grabbing", "panning"].forEach(k => { c.classList.remove(k); $$("." + k, c).forEach(n => n.classList.remove(k)); });
    $$("[contenteditable],[tabindex]", c).forEach(n => { n.removeAttribute("contenteditable"); n.removeAttribute("tabindex"); });
    c.style.width = w + "px"; c.style.height = h + "px"; c.style.flex = "none";
    return c;
  }

  function sheetSvg(pgs, pw, ph, sheetW, css) {
    const ser = new XMLSerializer();
    const inner = pgs.map(p => ser.serializeToString(cleanClone(p, pw, ph))).join("");
    const W = sheetW, H = ph;
    return '<svg xmlns="http://www.w3.org/2000/svg" width="' + Math.round(W * EXP_SCALE) + '" height="' + Math.round(H * EXP_SCALE) + '" viewBox="0 0 ' + W + " " + H + '">' +
      '<foreignObject x="0" y="0" width="' + W + '" height="' + H + '"><div xmlns="http://www.w3.org/1999/xhtml" style="width:' + W + "px;height:" + H + 'px;display:flex;overflow:hidden;background:#fff">' +
      "<style><![CDATA[" + css + "\n*,*::before,*::after{animation:none!important;transition:none!important}]]></style>" + inner + "</div></foreignObject></svg>";
  }

  async function loadSvgImage(svg) {
    const img = new Image();
    await new Promise((res, rej) => { img.onload = res; img.onerror = () => rej(new Error("svg-load")); img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg); });
    try { await img.decode(); } catch (e) {}
    return img;
  }
  /* Safari/WebKit memuat huruf dan gambar di dalam SVG secara asinkron, jadi gambar pertama bisa belum lengkap.
     Di sana halaman digambar berulang sampai dua gambar berturut-turut identik (maks. 5x; mode kompatibel maks. 8x dengan jeda lebih panjang). */
  async function rasterize(svg, w, h, strict) {
    const cv = document.createElement("canvas"); cv.width = w; cv.height = h;
    const cx = cv.getContext("2d");
    const probe = document.createElement("canvas"); probe.width = 24; probe.height = 34;
    const px = probe.getContext("2d", { willReadFrequently: true });
    const sig = () => { px.drawImage(cv, 0, 0, 24, 34); const d = px.getImageData(0, 0, 24, 34).data; let s = 7; for (let i = 0; i < d.length; i += 4) s = (s * 31 + d[i] * 3 + d[i + 1] * 5 + d[i + 2] * 7) >>> 0; return s; };
    const tries = strict ? 8 : (webkitPrint ? 5 : 1);
    let prev = -1, used = 0;
    for (let k = 0; k < tries; k++) {
      used++;
      const img = await loadSvgImage(svg);
      cx.fillStyle = "#fff"; cx.fillRect(0, 0, w, h); cx.drawImage(img, 0, 0, w, h);
      if (tries === 1) break;
      const s = sig();
      if (s === prev) break;
      prev = s;
      await wait(strict ? 450 : 220);
    }
    diag.tries.push(used);
    return cv;
  }

  const canvasJpeg = cv => new Promise((res, rej) => cv.toBlob(b => b ? b.arrayBuffer().then(a => res(new Uint8Array(a))) : rej(new Error("jpeg")), "image/jpeg", 0.92));

  function buildPdf(items, ptW, ptH) {
    const chunks = []; let pos = 0; const offs = [];
    const push = d => { const u = typeof d === "string" ? enc.encode(d) : d; chunks.push(u); pos += u.length; };
    const obj = (n, body) => { offs[n] = pos; push(n + " 0 obj\n" + body + "\nendobj\n"); };
    push("%PDF-1.4\n%âãÏÓ\n");
    const N = items.length;
    obj(1, "<< /Type /Catalog /Pages 2 0 R >>");
    obj(2, "<< /Type /Pages /Count " + N + " /Kids [" + items.map((_, i) => (3 + 3 * i) + " 0 R").join(" ") + "] >>");
    items.forEach((it, i) => {
      const p = 3 + 3 * i, c = p + 1, im = p + 2;
      obj(p, "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 " + ptW + " " + ptH + "] /Resources << /XObject << /Im0 " + im + " 0 R >> >> /Contents " + c + " 0 R >>");
      const cs = "q " + ptW + " 0 0 " + ptH + " 0 0 cm /Im0 Do Q";
      obj(c, "<< /Length " + cs.length + " >>\nstream\n" + cs + "\nendstream");
      offs[im] = pos;
      push(im + " 0 obj\n<< /Type /XObject /Subtype /Image /Width " + it.w + " /Height " + it.h + " /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length " + it.bytes.length + " >>\nstream\n");
      push(it.bytes); push("\nendstream\nendobj\n");
    });
    const total = 3 + 3 * N, xref = pos;
    let x = "xref\n0 " + total + "\n0000000000 65535 f \n";
    for (let n = 1; n < total; n++) x += String(offs[n]).padStart(10, "0") + " 00000 n \n";
    push(x + "trailer\n<< /Size " + total + " /Root 1 0 R >>\nstartxref\n" + xref + "\n%%EOF\n");
    return new Blob(chunks, { type: "application/pdf" });
  }

  const crcTable = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  const crc32 = u8 => { let c = 0xFFFFFFFF; for (let i = 0; i < u8.length; i++) c = crcTable[(c ^ u8[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
  function buildZip(files) {
    const parts = [], central = []; let off = 0;
    const d = new Date(), time = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1), date = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
    files.forEach(f => {
      const nm = enc.encode(f.name), crc = crc32(f.bytes), sz = f.bytes.length;
      const lh = new DataView(new ArrayBuffer(30));
      lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x0800, true); lh.setUint16(10, time, true); lh.setUint16(12, date, true);
      lh.setUint32(14, crc, true); lh.setUint32(18, sz, true); lh.setUint32(22, sz, true); lh.setUint16(26, nm.length, true);
      parts.push(new Uint8Array(lh.buffer), nm, f.bytes);
      const ch = new DataView(new ArrayBuffer(46));
      ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint16(8, 0x0800, true); ch.setUint16(12, time, true); ch.setUint16(14, date, true);
      ch.setUint32(16, crc, true); ch.setUint32(20, sz, true); ch.setUint32(24, sz, true); ch.setUint16(28, nm.length, true); ch.setUint32(42, off, true);
      central.push(new Uint8Array(ch.buffer), nm);
      off += 30 + nm.length + sz;
    });
    const csize = central.reduce((a, b) => a + b.length, 0);
    const end = new DataView(new ArrayBuffer(22));
    end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true); end.setUint32(12, csize, true); end.setUint32(16, off, true);
    return new Blob([...parts, ...central, new Uint8Array(end.buffer)], { type: "application/zip" });
  }

  function sheetGroups() {
    const land = state.mode === "land", g = [];
    if (land) for (let i = 0; i < pages.length; i += 2) g.push(pages.slice(i, i + 2)); else pages.forEach(p => g.push([p]));
    return g;
  }
  function expInfo() {
    const land = state.mode === "land";
    $("#exp-info").textContent = "Halaman dipotret persis seperti tampilan di layar, jadi isinya sama dengan template, lalu dirakit menjadi PDF A4. Susunan saat ini: " +
      (land ? "Lanskap, 2 halaman per lembar (" : "Potret, 1 halaman per lembar (") + sheetGroups().length + " lembar A4). Ganti Lanskap/Potret di toolbar bila perlu.";
  }
  const expProgress = (i, n, msg) => { $("#exp-msg").textContent = msg; $("#exp-bar").style.transform = "scaleX(" + Math.min(1, i / n).toFixed(3) + ")"; };
  function showPrev(bytes) {
    if (prevUrl) URL.revokeObjectURL(prevUrl);
    prevUrl = URL.createObjectURL(new Blob([bytes], { type: "image/jpeg" }));
    const im = $("#exp-prev"); im.src = prevUrl; im.hidden = false;
  }
  function howToPrint() {
    const ua2 = navigator.userAgent;
    if (/iP(hone|ad|od)/.test(ua2) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)) return "Cetak dari PDF: ketuk Buka PDF, lalu Bagikan, Cetak. Pilih kertas A4. Skala 100% (jangan Fit).";
    if (/Android/.test(ua2)) return "Cetak dari PDF: ketuk Buka PDF atau buka dari Unduhan, lalu menu titik tiga, Cetak. Pilih kertas A4, skala 100%.";
    return "Cetak dari PDF: buka PDF, tekan Ctrl+P (Cmd+P di Mac). Pilih kertas A4, skala 100% atau Actual size, margin None.";
  }

  function fillDiag(extra) {
    const t = diag.tries, avg = t.length ? (t.reduce((a, b) => a + b, 0) / t.length).toFixed(1) : "-";
    const el = $("#exp-diag");
    el.textContent = "huruf tertanam: " + diag.fonts + " | lembar: " + t.length + " | percobaan gambar rata-rata: " + avg + " | " + (webkitPrint ? "WebKit" : "Chromium/Gecko") + (extra ? " | " + extra : "");
    el.hidden = false;
    if (!diag.fonts) { $("#exp-how").textContent = "Peringatan: huruf Google gagal diunduh sehingga huruf di hasil bisa berbeda dari web. Periksa koneksi internet lalu coba lagi. " + $("#exp-how").textContent; }
  }

  /* memotret semua lembar -> [{bytes,w,h}] */
  async function captureSheets(strict) {
    expProgress(0, 1, "Menyiapkan huruf dan gambar…");
    const fonts = await embeddedFontCss();
    diag.fonts = (fonts.match(/@font-face/g) || []).length; diag.tries = [];
    const baseCss = pageCss();
    // gambar latar sudah dimuat di dokumen utama supaya siap saat SVG dirender
    await Promise.all([...baseCss.matchAll(/url\("(data:image\/(?:jpeg|webp|png)[^"]+)"\)/g)].map(m => { const im = new Image(); im.src = m[1]; return im.decode().catch(() => {}); }));
    const land = state.mode === "land";
    const pw = land ? A4H / 2 : A4W, ph = land ? A4W : A4H, sheetW = land ? A4H : A4W;
    const cw = Math.round(sheetW * EXP_SCALE), ch = Math.round(ph * EXP_SCALE);
    const groups = sheetGroups(), shots = [];
    for (let i = 0; i < groups.length; i++) {
      if (expCancel) throw new Error("cancel");
      expProgress(i, groups.length, (strict ? "Mode kompatibel: " : "") + "memotret lembar " + (i + 1) + " dari " + groups.length + "…");
      await wait(30);
      const css = fonts + "\n" + trimAssets(baseCss, usedAssets(groups[i]));
      const cv = await rasterize(sheetSvg(groups[i], pw, ph, sheetW, css), cw, ch, strict);
      const bytes = await canvasJpeg(cv);
      shots.push({ bytes, w: cw, h: ch });
      cv.width = cv.height = 0;
      if (i === 0 || i === groups.length - 1 || i % 3 === 0) showPrev(bytes);
    }
    return { shots, land };
  }

  /* cetak (WebKit): lembar dipotret lalu dicetak sebagai gambar */
  const pimgBox = document.createElement("div");
  pimgBox.id = "print-images"; pimgBox.setAttribute("aria-hidden", "true");
  document.body.append(pimgBox);
  function clearPrintImages() {
    document.documentElement.classList.remove("print-images");
    pimgBox.replaceChildren();
    printUrls.forEach(u => URL.revokeObjectURL(u));
    printUrls = [];
  }
  function sizePrintImages() {
    const z = parseFloat(zoomPick) || 0.8;
    $$(".pimg", pimgBox).forEach(w => {
      const land = w.classList.contains("land");
      w.style.width = ((land ? 297 : 210) * z).toFixed(2) + "mm";
      w.style.height = ((land ? 209.6 : 296.6) * z).toFixed(2) + "mm";
    });
  }
  async function printAsImages(strict) {
    expCancel = false; expBusy = true; expKind = "print"; expOut = null;
    $("#export-title").textContent = "Menyiapkan cetak";
    $("#exp-err").hidden = true; $("#exp-prev").hidden = true; setStage("busy"); showLayer(expMenu);
    try {
      clearPrintImages();
      const { shots, land } = await captureSheets(strict);
      expProgress(1, 1, "Menyiapkan jendela cetak…");
      const imgs = shots.map(s => { const u = URL.createObjectURL(new Blob([s.bytes], { type: "image/jpeg" })); printUrls.push(u); const w = document.createElement("div"); w.className = "pimg " + (land ? "land" : "port"); const im = new Image(); im.alt = ""; im.src = u; w.append(im); return { w, im }; });
      pimgBox.replaceChildren(...imgs.map(x => x.w));
      sizePrintImages();
      await Promise.all(imgs.map(x => x.im.decode().catch(() => {})));
      expOut = { kind: "print" };
      showPrev(shots[0].bytes);
      $("#exp-done").textContent = "Periksa pratinjau lembar 1 di atas: itulah yang akan dicetak (" + shots.length + " lembar). Kalau sudah sesuai dengan template, ketuk Cetak sekarang.";
      $("#exp-save").textContent = "Cetak sekarang"; $("#exp-save").hidden = false; $("#exp-open").hidden = true;
      $("#exp-how").textContent = "Di jendela cetak pilih kertas A4. Untuk menyimpan sebagai PDF: cubit pratinjau halaman, lalu ketuk Bagikan dan Simpan ke Berkas."; $("#exp-how").hidden = false;
      fillDiag(); setStage("done");
    } finally { expBusy = false; }
  }

  async function runExport(kind, strict) {
    expCancel = false; expBusy = true; expOut = null; expKind = kind;
    $("#exp-err").hidden = true; $("#exp-save").hidden = false; $("#exp-open").hidden = kind !== "pdf";
    setStage("busy"); $("#exp-prev").hidden = true;
    try {
      const { shots, land } = await captureSheets(strict);
      expProgress(shots.length, shots.length, "Merakit file…");
      await wait(30);
      const base = DESIGN + (land ? "-lanskap" : "-potret");
      if (kind === "pdf") {
        const blob = buildPdf(shots, land ? 841.89 : 595.28, land ? 595.28 : 841.89);
        expOut = { kind, blob, name: base + ".pdf", mb: blob.size / 1048576, n: shots.length };
      } else {
        const files = shots.map((s, i) => ({ name: base + "-" + String(i + 1).padStart(2, "0") + ".jpg", bytes: s.bytes }));
        expOut = { kind, files, name: base + ".zip", mb: files.reduce((a, f) => a + f.bytes.length, 0) / 1048576, n: files.length };
      }
      showPrev(shots[0].bytes);
      const share = coarseShare();
      $("#exp-done").textContent = "Periksa pratinjau lembar 1 di atas. " + expOut.n + (kind === "pdf" ? " halaman" : " gambar") + " siap (" + expOut.mb.toFixed(1) + " MB). " +
        (share ? "Ketuk tombol di bawah, lalu pilih Simpan ke Berkas" + (kind === "img" ? " atau Simpan Gambar." : ".") : "Ketuk tombol di bawah untuk mengunduh.");
      $("#exp-save").textContent = kind === "pdf" ? (share ? "Simpan / bagikan PDF" : "Unduh PDF") : (share ? "Simpan gambar" : "Unduh semua gambar (ZIP)");
      $("#exp-how").textContent = kind === "pdf" ? howToPrint() : "Gambar JPG berukuran A4 (sekitar 190 dpi), siap dicetak dari aplikasi Foto atau dibagikan.";
      $("#exp-how").hidden = false;
      fillDiag();
      setStage("done");
    } catch (e) {
      if (e && e.message === "cancel") { setStage("choose"); }
      else {
        console.error(e);
        $("#exp-done").textContent = "Maaf, browser ini gagal membuat file. Tutup tab lain lalu coba lagi, atau coba mode kompatibel di bawah. Kalau tetap gagal, kirim tangkapan layar pesan ini.";
        const er = $("#exp-err"); er.textContent = (e && e.name ? e.name + ": " : "") + (e && e.message ? e.message : String(e)); er.hidden = false;
        $("#exp-save").hidden = true; $("#exp-open").hidden = true; $("#exp-how").hidden = true;
        setStage("done");
      }
    } finally { expBusy = false; }
  }

  async function deliverExport() {
    if (!expOut) return;
    if (expOut.kind === "print") { sizePrintImages(); document.documentElement.classList.add("print-images"); hideLayer(expMenu); setTimeout(() => window.print(), 350); return; }
    if (expOut.kind === "direct") { hideLayer(expMenu); setTimeout(() => window.print(), 350); return; }
    const share = coarseShare();
    try {
      if (expOut.kind === "pdf") {
        const f = new File([expOut.blob], expOut.name, { type: "application/pdf" });
        if (share && navigator.canShare({ files: [f] })) { await navigator.share({ files: [f], title: document.title }); return; }
        download(expOut.blob, expOut.name);
      } else {
        const fs = expOut.files.map(x => new File([x.bytes], x.name, { type: "image/jpeg" }));
        if (share && navigator.canShare({ files: fs })) { await navigator.share({ files: fs, title: document.title }); return; }
        download(buildZip(expOut.files), expOut.name);
      }
    } catch (e) { if (e && e.name === "AbortError") return; download(expOut.kind === "pdf" ? expOut.blob : buildZip(expOut.files), expOut.name); }
  }
  function openExport() {
    if (!expOut || expOut.kind !== "pdf") return;
    if (openUrl) URL.revokeObjectURL(openUrl);
    openUrl = URL.createObjectURL(expOut.blob);
    if (!window.open(openUrl, "_blank")) location.href = openUrl;
  }

  $("#b-pdf").addEventListener("click", () => { $("#export-title").textContent = "Unduh template"; expOut = null; $("#exp-diag").hidden = true; $("#exp-save").hidden = false; expInfo(); setStage("choose"); showLayer(expMenu); $("[data-make]", expMenu).focus({ preventScroll: true }); });
  expMenu.addEventListener("click", e => {
    if (e.target === expMenu || e.target.closest("[data-cancel]")) { if (expBusy) { expCancel = true; return; } hideLayer(expMenu); return; }
    const mk = e.target.closest("[data-make]"); if (mk && !expBusy) { runExport(mk.dataset.make, false); return; }
    if (e.target.closest("[data-retry]") && !expBusy) { if (expKind === "print") printFlow(true); else runExport(expKind, true); return; }
    if (e.target.closest("[data-open]")) { openExport(); return; }
    if (e.target.closest("[data-save]")) deliverExport();
  });
  document.addEventListener("keydown", e => { if (e.key === "Escape" && !expMenu.hidden) { if (expBusy) expCancel = true; else hideLayer(expMenu); } });

  /* ---------- decorations ---------- */
  function decorate() {
    const W = 100, H = 141.42, m = 4.5, amp = 1.1, len = 6.2;
    const pts = [];
    const edge = (x1, y1, x2, y2, nx, ny) => {
      const L = Math.hypot(x2 - x1, y2 - y1), n = Math.max(2, Math.round(L / len)), steps = n * 12;
      for (let i = 0; i < steps; i++) {
        const t = i / steps, o = Math.sin(t * n * Math.PI * 2) * amp;
        pts.push([x1 + (x2 - x1) * t + nx * o, y1 + (y2 - y1) * t + ny * o]);
      }
    };
    edge(m, m, W - m, m, 0, -1); edge(W - m, m, W - m, H - m, 1, 0);
    edge(W - m, H - m, m, H - m, 0, 1); edge(m, H - m, m, m, -1, 0);
    const d = "M" + pts.map(p => p[0].toFixed(2) + " " + p[1].toFixed(2)).join("L") + "Z";
    pages.forEach(pg => $$(".wave path", pg).forEach(wp => wp.setAttribute("d", d)));
    const burst = [], k = 14;
    for (let i = 0; i < k * 2; i++) { const r = i % 2 ? 30 : 50, a = Math.PI * i / k; burst.push((50 + r * Math.cos(a)).toFixed(1) + "% " + (50 + r * Math.sin(a)).toFixed(1) + "%"); }
    pages.forEach(pg => $$(".burst", pg).forEach(bu => { bu.style.clipPath = "polygon(" + burst.join(",") + ")"; }));
  }

  /* ---------- tambah & hapus halaman ---------- */
  function rebuild() { buildPages(); renderAll(); layout(); setEdit(!!state.edit); updatePager(); }
  const pgMenu = document.createElement("div");
  pgMenu.className = "menu"; pgMenu.hidden = true;
  pgMenu.innerHTML = '<div class="menu-card pg-menu" role="dialog" aria-modal="true" aria-labelledby="pg-menu-title"><p class="menu-title" id="pg-menu-title">Tambah halaman</p><div class="pg-list"></div><button class="mbtn ghost" type="button" data-cancel>Batal</button></div>';
  document.body.append(pgMenu);
  const pgList = $(".pg-list", pgMenu);
  TPL_ORDER.forEach((id, i) => {
    const b = document.createElement("button");
    b.type = "button"; b.className = "mbtn pg-opt"; b.dataset.tpl = id;
    const n = document.createElement("span"); n.className = "pg-n"; n.textContent = i + 1;
    b.append(n, TPL.get(id).dataset.label || id);
    pgList.append(b);
  });
  let pgAfter = null;
  pgMenu.addEventListener("click", e => {
    if (e.target === pgMenu || e.target.closest("[data-cancel]")) { hideLayer(pgMenu); return; }
    const b = e.target.closest("[data-tpl]"); if (!b) return;
    hideLayer(pgMenu);
    const at = state.pages.findIndex(x => x.uid === pgAfter);
    const uid = b.dataset.tpl + "~" + newId();
    state.pages.splice(at < 0 ? state.pages.length : at + 1, 0, { tpl: b.dataset.tpl, uid });
    rebuild(); save();
    const np = pages.find(p => p.dataset.uid === uid);
    if (np) {
      np.classList.add("page-new");
      np.addEventListener("animationend", ev => { if (ev.target === np) np.classList.remove("page-new"); });
      const r = np.getBoundingClientRect(), bh = barEl.offsetHeight;
      const y = r.height > innerHeight * 0.8 ? r.top + scrollY - bh - 12 : r.top + scrollY - (innerHeight / 2 - r.height / 2);
      smoothScrollTo(y);
    }
    toast("Halaman ditambahkan.");
  });
  document.addEventListener("keydown", e => { if (e.key === "Escape" && !pgMenu.hidden) hideLayer(pgMenu); });
  let delArmed = null;
  book.addEventListener("click", e => {
    const b = e.target.closest(".pg-btn"); if (!b) return;
    e.stopPropagation();
    const uid = b.closest(".page").dataset.uid;
    if (b.dataset.pg === "add") { pgAfter = uid; showLayer(pgMenu); $(".pg-opt", pgMenu).focus(); return; }
    if (state.pages.length <= 1) { toast("Minimal harus ada satu halaman."); return; }
    if (!delArmed || delArmed.btn !== b) {
      if (delArmed) { clearTimeout(delArmed.t); delArmed.btn.textContent = "Hapus"; delArmed.btn.classList.remove("armed"); }
      b.textContent = "Yakin hapus?"; b.classList.add("armed");
      delArmed = { btn: b, t: setTimeout(() => { b.textContent = "Hapus"; b.classList.remove("armed"); delArmed = null; }, 3500) };
      return;
    }
    clearTimeout(delArmed.t); delArmed = null;
    const el = b.closest(".page");
    const doDelete = () => {
      state.pages = state.pages.filter(x => x.uid !== uid);
      const pre = uid + "-";
      ["texts", "photos", "checks"].forEach(k => Object.keys(state[k]).forEach(key => { if (key.startsWith(pre)) delete state[k][key]; }));
      rebuild(); save(); toast("Halaman dihapus.");
    };
    if (reduced()) doDelete(); else { el.classList.add("leaving"); setTimeout(doDelete, 170); }
  }, true);

  /* ---------- navigasi halaman (bawah layar) + progres gulir ---------- */
  const barEl = $(".bar"), pgPrev = $("#pg-prev"), pgNext = $("#pg-next"), pgCur = $("#pg-cur");
  let curSheet = 0, lastSheet = null, ticking = false;
  const sheetWraps = () => $$(".sheet-wrap", book);
  const pageNums = wrap => $$(".page", wrap).map(p => pages.indexOf(p) + 1);
  function updatePager() {
    ticking = false;
    const list = sheetWraps();
    if (!list.length) return;
    const mid = innerHeight * 0.5;
    let best = 0, bd = Infinity;
    list.forEach((w, i) => {
      const r = w.getBoundingClientRect();
      const d = r.top <= mid && r.bottom >= mid ? 0 : Math.min(Math.abs(r.top - mid), Math.abs(r.bottom - mid));
      if (d < bd) { bd = d; best = i; }
    });
    curSheet = best;
    const numEl = $("#pg-num"), label = "hal. " + pageNums(list[best]).join(" & ");
    if (numEl.textContent !== label) {
      numEl.textContent = label;
      if (lastSheet !== null && !reduced()) {
        numEl.classList.remove("tick-up", "tick-down"); void numEl.offsetWidth;
        numEl.classList.add(best >= lastSheet ? "tick-up" : "tick-down");
      }
    }
    lastSheet = best;
    $("#pg-of").textContent = " / " + pages.length;
    pgPrev.disabled = best === 0;
    pgNext.disabled = best === list.length - 1;
    const max = document.documentElement.scrollHeight - innerHeight;
    barEl.style.setProperty("--p", max > 0 ? Math.min(1, scrollY / max).toFixed(4) : "0");
  }
  /* gulir halus: durasi menyesuaikan jarak, mulai dan berhenti perlahan; berhenti jika pengguna menyentuh layar/roda */
  let scrollRaf = 0, stopScroll = null;
  function smoothScrollTo(target) {
    cancelAnimationFrame(scrollRaf);
    if (stopScroll) stopScroll();
    const max = document.documentElement.scrollHeight - innerHeight;
    target = Math.max(0, Math.min(max, target));
    const start = scrollY, dist = target - start;
    if (reduced() || Math.abs(dist) < 2) { scrollTo(0, target); return; }
    const dur = Math.min(1200, Math.max(480, 320 + Math.sqrt(Math.abs(dist)) * 19));
    const t0 = performance.now();
    const ease = t => t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
    const evs = ["wheel", "touchstart", "pointerdown"];
    stopScroll = () => { cancelAnimationFrame(scrollRaf); evs.forEach(ev => removeEventListener(ev, stopScroll)); stopScroll = null; };
    evs.forEach(ev => addEventListener(ev, stopScroll, { passive: true }));
    const step = now => {
      const p = Math.min(1, (now - t0) / dur);
      scrollTo(0, start + dist * ease(p));
      if (p < 1) scrollRaf = requestAnimationFrame(step); else if (stopScroll) stopScroll();
    };
    scrollRaf = requestAnimationFrame(step);
  }
  function goSheet(i, instant) {
    const list = sheetWraps();
    const w = list[Math.max(0, Math.min(list.length - 1, i))];
    if (!w) return;
    const y = Math.max(0, w.getBoundingClientRect().top + scrollY - (barEl.offsetHeight + 12));
    if (instant) { cancelAnimationFrame(scrollRaf); if (stopScroll) stopScroll(); scrollTo(0, y); } else smoothScrollTo(y);
  }
  function currentPageIndex() { const w = sheetWraps()[curSheet]; return w ? pages.indexOf($(".page", w)) : 0; }
  function jumpToPage(idx) {
    const list = sheetWraps();
    const i = list.findIndex(w => $$(".page", w).some(p => pages.indexOf(p) === idx));
    goSheet(i < 0 ? 0 : i, true);
  }
  addEventListener("scroll", () => { if (!ticking) { ticking = true; requestAnimationFrame(updatePager); } }, { passive: true });
  addEventListener("resize", updatePager);
  pgPrev.addEventListener("click", () => goSheet(curSheet - 1));
  pgNext.addEventListener("click", () => goSheet(curSheet + 1));
  document.addEventListener("keydown", e => {
    if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.target.closest && e.target.closest("[contenteditable],input,textarea,button,a,[role=button]")) return;
    if (e.key === "ArrowRight" || e.key === "j") { e.preventDefault(); goSheet(curSheet + 1); }
    else if (e.key === "ArrowLeft" || e.key === "k") { e.preventDefault(); goSheet(curSheet - 1); }
  });

  /* loncat ke halaman */
  const jumpMenu = document.createElement("div");
  jumpMenu.className = "menu"; jumpMenu.hidden = true;
  jumpMenu.innerHTML = '<div class="menu-card pg-menu" role="dialog" aria-modal="true" aria-labelledby="jump-title"><p class="menu-title" id="jump-title">Loncat ke halaman</p><div class="pg-list"></div><button class="mbtn ghost" type="button" data-cancel>Tutup</button></div>';
  document.body.append(jumpMenu);
  pgCur.addEventListener("click", () => {
    const list = $(".pg-list", jumpMenu);
    list.replaceChildren(...sheetWraps().map((w, i) => {
      const b = document.createElement("button");
      b.type = "button"; b.className = "mbtn pg-opt"; b.dataset.i = i;
      if (i === curSheet) b.setAttribute("aria-current", "true");
      const n = document.createElement("span"); n.className = "pg-n"; n.textContent = pageNums(w).join("–");
      b.append(n, $$(".page", w).map(p => p.dataset.label).join(" · "));
      return b;
    }));
    showLayer(jumpMenu);
    const cur = $("[aria-current]", jumpMenu) || $(".pg-opt", jumpMenu);
    if (cur) { cur.focus({ preventScroll: true }); cur.scrollIntoView({ block: "center" }); }
  });
  jumpMenu.addEventListener("click", e => {
    if (e.target === jumpMenu || e.target.closest("[data-cancel]")) { hideLayer(jumpMenu); return; }
    const b = e.target.closest("[data-i]"); if (!b) return;
    hideLayer(jumpMenu); goSheet(+b.dataset.i);
  });
  document.addEventListener("keydown", e => { if (e.key === "Escape" && !jumpMenu.hidden) hideLayer(jumpMenu); });

  /* momen utama: lembar yang terlihat saat dibuka "dijatuhkan" ke meja */
  function dealIn() {
    document.body.classList.add("ready");
    if (reduced()) return;
    let i = 0;
    $$(".sheet", book).forEach(sh => {
      const r = sh.getBoundingClientRect();
      if (i < 3 && r.top < innerHeight && r.bottom > 0) {
        sh.style.setProperty("--i", i);
        sh.style.setProperty("--rot", ((i % 2 ? 1 : -1) * (0.8 + i * 0.3)).toFixed(1) + "deg");
        sh.classList.add("deal");
        sh.addEventListener("animationend", ev => { if (ev.target === sh) sh.classList.remove("deal"); });
        i++;
      }
    });
  }

  /* ---------- boot ---------- */
  (async () => {
    if (embedded && embedded.sid) storeKey = "shared-" + embedded.sid;
    const stored = await dbGet(storeKey);
    state = Object.assign(state, embedded || {}, stored || {});
    state.texts = state.texts || {}; state.photos = state.photos || {}; state.checks = state.checks || {};
    if (!Array.isArray(state.pages) || !state.pages.some(x => TPL.has(x.tpl))) state.pages = defaultPages();
    /* templat baru (data-new) disisipkan ke susunan yang sudah tersimpan, setelah templat pendahulunya */
    state.known = Array.isArray(state.known) ? state.known : [];
    let grew = false;
    TPL_ORDER.forEach((id, idx) => {
      if (!TPL.get(id).hasAttribute("data-new") || state.known.includes(id)) return;
      state.known.push(id); grew = true;
      if (state.pages.some(x => x.tpl === id)) return;
      let at = 0;
      for (let k = idx - 1; k >= 0; k--) {
        const pos = state.pages.findIndex(x => x.uid === TPL_ORDER[k]);
        if (pos >= 0) { at = pos + 1; break; }
      }
      state.pages.splice(at, 0, { tpl: id, uid: id });
    });
    if (grew) save();
    if (!stored && embedded) state.edit = false;
    rebuild();
    requestAnimationFrame(dealIn);
    statusEl.textContent = stored ? "Tersimpan" : "";
  })();
})();
