// Browser code for the Staff Portal service-page builder and photo library.
// Plain ES5-style JavaScript in a string (no build step), inserted into the
// staff pages. It never touches customer files: photographs come from and
// go to the marketing photo library only.
export const MEDIA_UPLOAD_JS = String.raw`
window.FISMedia = (function () {
  var WIDTHS = [1600, 960, 480];
  function bitmap(file) {
    if (window.createImageBitmap) return createImageBitmap(file, { imageOrientation: "from-image" }).catch(function () { return viaImg(URL.createObjectURL(file)); });
    return viaImg(URL.createObjectURL(file));
  }
  function viaImg(src) { return new Promise(function (ok, no) { var i = new Image(); i.onload = function () { ok(i); }; i.onerror = function () { no(new Error("This file could not be opened as a picture.")); }; i.src = src; }); }
  // source rectangle -> JPEG variants at up to three widths, never upscaled
  function variantsFrom(img, sx, sy, sw, sh) {
    var top = Math.min(1600, Math.round(sw));
    var ws = WIDTHS.filter(function (w) { return w < top; }); ws.unshift(top);
    return ws.map(function (w) {
      var h = Math.round(w * sh / sw), c = document.createElement("canvas"); c.width = w; c.height = h;
      var x = c.getContext("2d"); x.fillStyle = "#fff"; x.fillRect(0, 0, w, h); x.imageSmoothingQuality = "high";
      x.drawImage(img, sx, sy, sw, sh, 0, 0, w, h);
      return { dataUrl: c.toDataURL("image/jpeg", 0.86) };
    });
  }
  function post(url, body) {
    return fetch(url, { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })
      .then(function (r) { return r.text().then(function (t) { var j; try { j = JSON.parse(t); } catch (e) { j = { error: t }; } if (!r.ok) throw new Error(j.error || ("HTTP " + r.status)); return j; }); });
  }
  function uploadFile(file) {
    if (!/^image\//.test(file.type)) return Promise.reject(new Error(file.name + ": only photographs can be uploaded here."));
    if (file.size > 25 * 1024 * 1024) return Promise.reject(new Error(file.name + ": larger than 25 MB."));
    return bitmap(file).then(function (img) {
      var w = img.width || img.naturalWidth, h = img.height || img.naturalHeight;
      if (w < 200 || h < 200) throw new Error(file.name + ": too small (at least 200 × 200 pixels).");
      return post("/staff/media", { title: file.name.replace(/\.[^.]+$/, "").slice(0, 120), variants: variantsFrom(img, 0, 0, w, h) });
    });
  }
  function cropUpload(media, rect, aspectLabel) {
    var largest = media.variants[media.variants.length - 1];
    return viaImg("/api/media/" + media.id + "/" + largest.w + ".jpg").then(function (img) {
      var k = img.naturalWidth / media.width;
      return post("/staff/media", { title: (media.title || "photo") + " (" + aspectLabel + ")", derivedFrom: media.id, alt: media.alt, caption: media.caption,
        variants: variantsFrom(img, rect.x * k, rect.y * k, rect.w * k, rect.h * k) });
    });
  }
  function thumb(media) { return "/api/media/" + media.id + "/" + media.variants[0].w + ".jpg"; }
  return { uploadFile: uploadFile, cropUpload: cropUpload, post: post, thumb: thumb, viaImg: viaImg };
})();
`;

export const PAGE_BUILDER_JS = String.raw`
(function () {
  var root = document.querySelector("[data-page-builder]"); if (!root) return;
  var SID = root.getAttribute("data-service"), SITE = root.getAttribute("data-site"), ADMIN = root.getAttribute("data-admin") === "1";
  var LANGS = ["en", "zh-CN", "zh-Hant", "ko", "ja", "vi"];
  var LANG_NAMES = { en: "English", "zh-CN": "简体中文", "zh-Hant": "繁體中文", ko: "한국어", ja: "日本語", vi: "Tiếng Việt" };
  var TYPES = {
    heading: { label: "Heading", fields: [["text", "Heading", 200, "input"]] },
    text: { label: "Paragraph / rich text", fields: [["body", "Text (blank line = new paragraph; **bold**, *italic*, - list item, [link](https://…))", 6000, "area"]] },
    image: { label: "Photograph", fields: [["alt", "Description for screen readers (alt text)", 300, "input"], ["caption", "Caption (optional)", 300, "input"]], photo: true },
    gallery: { label: "Photo gallery", fields: [], items: [["alt", "Alt text", 300, "input"], ["caption", "Caption", 300, "input"]] },
    image_text: { label: "Photograph with text", fields: [["heading", "Heading", 200, "input"], ["body", "Text", 4000, "area"], ["alt", "Alt text", 300, "input"], ["caption", "Caption", 300, "input"]], photo: true },
    cards: { label: "Information cards", fields: [], items: [["title", "Card title", 200, "input"], ["body", "Card text", 1500, "area"]] },
    faq: { label: "Questions and answers", fields: [], items: [["q", "Question", 300, "input"], ["a", "Answer", 3000, "area"]] },
    notice: { label: "Notice", fields: [["title", "Title", 200, "input"], ["body", "Text", 2000, "area"]] },
    divider: { label: "Divider", fields: [] },
    spacer: { label: "Spacing", fields: [] },
    order: { label: "Order panel (price, processing, fees, delivery, notices, order button) — required", fields: [], locked: true, data: true },
    eligibility: { label: "Eligibility (from the catalogue)", fields: [["heading", "Heading (optional)", 200, "input"]], data: true },
    scope: { label: "Included / not included (from the catalogue)", fields: [["heading", "Heading (optional)", 200, "input"]], data: true },
    requirements: { label: "Documents you will need (from the catalogue)", fields: [["heading", "Heading (optional)", 200, "input"]], data: true }
  };
  var OPTS = {
    width: [["full", "Full width"], ["half", "Half width"]],
    align: [["left", "Left"], ["center", "Centre"], ["right", "Right"]],
    size: [["small", "Small"], ["medium", "Medium"], ["large", "Large"], ["full", "Full width"]],
    aspect: [["original", "Original shape"], ["16:9", "16:9"], ["4:3", "4:3"], ["1:1", "Square"], ["3:4", "Portrait 3:4"]],
    tone: [["info", "Information"], ["warning", "Important"]], space: [["s", "Small"], ["m", "Medium"], ["l", "Large"]],
    columns: [[2, "2 columns"], [3, "3 columns"], [4, "4 columns"]], imageSide: [["left", "Photo left"], ["right", "Photo right"]], level: [[2, "Large"], [3, "Smaller"]]
  };
  var TYPE_OPTS = { heading: ["level", "align", "width"], text: ["align", "width"], image: ["size", "aspect", "align", "width"], gallery: ["columns", "aspect", "width"],
    image_text: ["imageSide", "aspect", "width"], cards: ["columns", "width"], faq: ["width"], notice: ["tone", "width"], divider: [], spacer: ["space"],
    order: [], eligibility: ["width"], scope: ["width"], requirements: ["width"] };
  var state = { layout: null, published: null, media: [], lang: "en", previewLang: "en", device: "desktop", open: {}, dirty: false, saving: false };
  var $ = function (s, el) { return (el || root).querySelector(s); };
  var esc = function (s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); };
  var uid = function () { return "b-" + Math.random().toString(36).slice(2, 10); };
  function msg(t, bad) { var m = $("[data-pb-msg]"); m.textContent = t; m.className = "pb-msg" + (bad ? " pb-msg--bad" : ""); }
  function mediaById(id) { for (var i = 0; i < state.media.length; i++) if (state.media[i].id === id) return state.media[i]; return null; }
  function getText(obj, lang, f) { return (obj && obj[lang] && obj[lang][f]) || ""; }
  function setText(obj, lang, f, v) { obj[lang] = obj[lang] || {}; if (v) obj[lang][f] = v; else delete obj[lang][f]; }

  // ---------- loading and saving
  function load() {
    return fetch("/staff/instant-services/catalogue/" + SID + "/page.json", { credentials: "same-origin" }).then(function (r) { return r.json(); }).then(function (j) {
      state.layout = j.draft || j.published || j.defaultLayout; state.published = j.published; state.media = j.media; state.meta = j;
      render(); refreshPreview();
    });
  }
  var timer = null;
  var edits = 0;
  function changed() { edits++; state.dirty = true; $("[data-pb-status]").textContent = "Unsaved changes…"; clearTimeout(timer); if (ADMIN) timer = setTimeout(function () { save(false); }, 1500); }
  function save(revision) {
    if (!ADMIN) return Promise.resolve();
    clearTimeout(timer); state.saving = true;
    var sentAt = edits;
    return FISMedia.post("/staff/instant-services/catalogue/" + SID + "/page/draft" + (revision ? "?revision=1" : ""), { layout: state.layout })
      .then(function () {
        // edits made while this save was in flight are kept and saved next
        if (edits !== sentAt) { changed(); return; }
        state.dirty = false; $("[data-pb-status]").textContent = "Draft saved " + new Date().toLocaleTimeString() + (revision ? " (kept in history)" : ""); msg(""); refreshPreview(); if (revision) loadRevisions(); })
      .catch(function (e) { $("[data-pb-status]").textContent = "Not saved"; msg(e.message, true); })
      .then(function () { state.saving = false; });
  }

  // ---------- preview
  var previewToken = null;
  function refreshPreview() {
    var get = previewToken ? Promise.resolve(previewToken) : FISMedia.post("/staff/instant-services/catalogue/" + SID + "/page/preview-token", {}).then(function (j) { previewToken = j.token; return previewToken; });
    get.then(function (tok) {
      var f = $("[data-pb-frame]");
      f.src = SITE + "/instant-services/service/?id=" + encodeURIComponent(SID) + "&lang=" + encodeURIComponent(state.previewLang) + "&preview=" + encodeURIComponent(tok) + (state.device === "card" ? "&view=card" : "") + "&v=" + Date.now();
      $("[data-pb-frame-wrap]").setAttribute("data-device", state.device);
    }).catch(function (e) { msg("Preview unavailable: " + e.message, true); });
  }

  // ---------- rendering the editor
  function optSelect(b, key) {
    return '<label class="pb-opt">' + esc({ width: "Width", align: "Alignment", size: "Size", aspect: "Shape", tone: "Style", space: "Height", columns: "Columns", imageSide: "Photo side", level: "Size" }[key]) +
      ' <select data-opt="' + key + '">' + OPTS[key].map(function (o) { var cur = b[key] == null ? OPTS[key][0][0] : b[key]; return '<option value="' + o[0] + '"' + (String(cur) === String(o[0]) ? " selected" : "") + ">" + esc(o[1]) + "</option>"; }).join("") + "</select></label>";
  }
  function field(obj, f, lang, idx) {
    var v = getText(obj, lang, f[0]), en = lang !== "en" ? getText(obj, "en", f[0]) : "";
    var attrs = ' data-text="' + f[0] + '"' + (idx != null ? ' data-item="' + idx + '"' : "") + ' maxlength="' + f[2] + '" placeholder="' + esc(en ? "English: " + en.slice(0, 80) : "") + '"';
    return '<label class="pb-field">' + esc(f[1]) + (lang !== "en" ? " — " + LANG_NAMES[lang] : "") + (f[3] === "area" ? "<textarea rows=\"3\"" + attrs + ">" + esc(v) + "</textarea>" : '<input type="text"' + attrs + ' value="' + esc(v) + '">') + "</label>";
  }
  function photoSlot(mediaId, slot, label) {
    var m = mediaId && mediaById(mediaId);
    return '<div class="pb-slot" data-slot="' + slot + '" tabindex="0">' + (m ? '<img src="' + FISMedia.thumb(m) + '" alt="" draggable="true" data-drag-slot="' + slot + '">' : '<span class="muted">' + esc(label || "Drop a photograph here") + "</span>") +
      '<div class="pb-slot-actions"><button type="button" class="secondary small" data-choose="' + slot + '">' + (m ? "Replace" : "Choose photo") + "</button>" + (m ? '<button type="button" class="secondary small" data-crop="' + slot + '">Crop</button><button type="button" class="secondary small" data-clear="' + slot + '">Remove</button>' : "") + "</div></div>";
  }
  function summary(b) {
    var t = b.text && b.text.en ? (b.text.en.text || b.text.en.heading || b.text.en.title || b.text.en.body || "") : "";
    if (b.items) t = b.items.length + " item" + (b.items.length === 1 ? "" : "s");
    return esc(String(t).slice(0, 70));
  }
  function blockHtml(b, i) {
    var T = TYPES[b.type], open = state.open[b.id], n = state.layout.blocks.length;
    var head = '<div class="pb-block-head" draggable="true" data-drag-block="' + i + '"><span class="pb-handle" title="Drag to move" aria-hidden="true">⠿</span>' +
      '<button type="button" class="pb-toggle" data-toggle="' + b.id + '" aria-expanded="' + (open ? "true" : "false") + '"><strong>' + esc(T.label.split(" (")[0]) + "</strong> <span class=\"muted\">" + summary(b) + (b.width === "half" ? " · half width" : "") + "</span></button>" +
      '<span class="pb-block-actions"><button type="button" class="secondary small" data-move="' + i + '" data-dir="-1" aria-label="Move up"' + (i === 0 ? " disabled" : "") + '>↑</button><button type="button" class="secondary small" data-move="' + i + '" data-dir="1" aria-label="Move down"' + (i === n - 1 ? " disabled" : "") + ">↓</button>" +
      (T.locked ? '<span class="pb-lock" title="Required — can be moved, not removed">🔒</span>' : '<button type="button" class="secondary small" data-dup="' + i + '" aria-label="Duplicate">⧉</button><button type="button" class="secondary small" data-del="' + i + '" aria-label="Remove">✕</button>') + "</span></div>";
    if (!open) return '<li class="pb-block" data-block="' + i + '" data-type="' + b.type + '">' + head + "</li>";
    var body = "";
    if (T.data) body += '<p class="muted small">' + (b.type === "order" ? "Shows the approved price, Express and Regular options, what the processing time covers, government charges, delivery, notices and the order or enquiry button. It always appears and cannot be edited here." : "The wording comes from the service's catalogue entry (edit it there; changes to approved terms need re-approval).") + "</p>";
    var opts = TYPE_OPTS[b.type]; if (opts.length) body += '<div class="pb-opts">' + opts.map(function (k) { return optSelect(b, k); }).join("") + "</div>";
    if (T.photo) body += photoSlot(b.mediaId, "block:" + i) + (state.lang !== "en" ? '<details class="pb-locale"><summary>Different photograph for ' + LANG_NAMES[state.lang] + ' (optional)</summary>' + photoSlot(b.localeMedia && b.localeMedia[state.lang], "locale:" + i, "Same as English unless you drop another photograph here") + "</details>" : "");
    b.text = b.text || {};
    body += T.fields.map(function (f) { return field(b.text, f, state.lang); }).join("");
    if (T.items) {
      body += '<ol class="pb-items" data-items="' + i + '">' + (b.items || []).map(function (it, k) {
        it.text = it.text || {};
        return '<li class="pb-item" data-item-row="' + k + '"' + (b.type === "gallery" ? ' draggable="true" data-drag-item="' + i + ":" + k + '"' : "") + ">" +
          (b.type === "gallery" ? photoSlot(it.mediaId, "item:" + i + ":" + k) : "") +
          T.items.map(function (f) { return field(it.text, f, state.lang, k); }).join("") +
          '<div class="pb-item-actions"><button type="button" class="secondary small" data-item-move="' + i + ":" + k + '" data-dir="-1" aria-label="Move earlier"' + (k === 0 ? " disabled" : "") + '>' + (b.type === "gallery" ? "←" : "↑") + '</button><button type="button" class="secondary small" data-item-move="' + i + ":" + k + '" data-dir="1" aria-label="Move later"' + (k === b.items.length - 1 ? " disabled" : "") + '>' + (b.type === "gallery" ? "→" : "↓") + '</button><button type="button" class="secondary small" data-item-del="' + i + ":" + k + '">Remove</button></div></li>';
      }).join("") + "</ol>" + (b.type === "gallery" ? '<div class="pb-slot pb-slot--add" data-slot="add:' + i + '"><span class="muted">Drop photographs here to add them</span> <button type="button" class="secondary small" data-choose="add:' + i + '">Add photo</button></div>' : '<button type="button" class="secondary small" data-item-add="' + i + '">+ Add ' + (b.type === "faq" ? "question" : "card") + "</button>");
    }
    return '<li class="pb-block pb-block--open" data-block="' + i + '" data-type="' + b.type + '">' + head + '<div class="pb-block-body">' + body + "</div></li>";
  }
  function render() {
    var L = state.layout;
    $("[data-pb-langs]").innerHTML = LANGS.map(function (l) { return '<button type="button" data-lang="' + l + '"' + (l === state.lang ? ' aria-pressed="true"' : "") + ">" + LANG_NAMES[l] + "</button>"; }).join("");
    $("[data-pb-cover]").innerHTML = "<h3>Cover photograph</h3><p class=\"muted small\">Shown on the catalogue card and at the top of the service page. Separate from photographs inside the page.</p>" + photoSlot(L.cover && L.cover.mediaId, "cover") +
      (L.cover ? field(L.cover.text = L.cover.text || {}, ["alt", "Cover alt text", 300, "input"], state.lang) : "");
    $("[data-pb-blocks]").innerHTML = L.blocks.map(blockHtml).join("");
    $("[data-pb-add]").innerHTML = "<span class=\"muted\">Add a block:</span> " + Object.keys(TYPES).filter(function (t) { return !TYPES[t].locked && !(TYPES[t].data && L.blocks.some(function (b) { return b.type === t; })); }).map(function (t) { return '<button type="button" class="secondary small" data-add="' + t + '">' + esc(TYPES[t].label.split(" (")[0]) + "</button>"; }).join(" ");
    renderLanguages(); renderLibrary();
    root.querySelectorAll("input,textarea,select,button[data-add],button[data-del],button[data-dup],button[data-move],button[data-item-add],button[data-item-del],button[data-item-move],button[data-clear],button[data-choose],button[data-crop]").forEach(function (el) { if (!ADMIN && !el.closest("[data-pb-langs]")) el.disabled = true; });
  }
  function renderLanguages() {
    var L = state.layout; L.languages = L.languages || {};
    $("[data-pb-language-status]").innerHTML = LANGS.filter(function (l) { return l !== "en"; }).map(function (l) {
      var p = L.languages[l] || {}, src = p.source || "staff";
      return '<tr data-lang-row="' + l + '"><td>' + LANG_NAMES[l] + '</td><td><select data-prov="' + l + '"' + (ADMIN ? "" : " disabled") + ">" + [["staff", "Written by FIS"], ["machine", "Automatic translation — needs review"], ["owner_approved_ai", "AI translation, approved by the owner"], ["professional", "Professional translator"]].map(function (o) { return '<option value="' + o[0] + '"' + (o[0] === src ? " selected" : "") + ">" + o[1] + "</option>"; }).join("") + "</select>" + (src === "machine" ? ' <span class="pb-flag">needs review</span>' : "") + "</td><td>" +
        (p.verification === "native_speaker_verified" ? "Native-speaker verified by " + esc(p.verifiedBy) + ' <button type="button" class="secondary small" data-unverify="' + l + '">Withdraw</button>' : 'Not native-speaker verified <input type="text" data-verifier="' + l + '" placeholder="Native speaker\'s name" style="width:11rem"> <button type="button" class="secondary small" data-verify="' + l + '">Record</button>') + "</td></tr>";
    }).join("");
  }
  function renderLibrary() {
    $("[data-pb-library]").innerHTML = state.media.length ? state.media.map(function (m) { return '<button type="button" class="pb-thumb" draggable="true" data-drag-media="' + m.id + '" data-pick="' + m.id + '" title="' + esc(m.title || "") + '"><img draggable="false" src="' + FISMedia.thumb(m) + '" alt="' + esc(m.alt.en || m.title || "") + '"></button>'; }).join("") : '<p class="muted">No photographs yet — drop some here or use “Upload photographs”.</p>';
  }

  // ---------- slots
  function slotGet(slot) {
    var p = slot.split(":"), L = state.layout;
    if (p[0] === "cover") return L.cover && L.cover.mediaId;
    if (p[0] === "block") return L.blocks[+p[1]].mediaId;
    if (p[0] === "locale") { var b = L.blocks[+p[1]]; return b.localeMedia && b.localeMedia[state.lang]; }
    if (p[0] === "item") return L.blocks[+p[1]].items[+p[2]].mediaId;
    return null;
  }
  function slotSet(slot, id) {
    var p = slot.split(":"), L = state.layout;
    if (p[0] === "cover") { if (id) { L.cover = L.cover || { text: {} }; L.cover.mediaId = id; } else L.cover = null; }
    else if (p[0] === "block") { if (id) L.blocks[+p[1]].mediaId = id; else delete L.blocks[+p[1]].mediaId; }
    else if (p[0] === "locale") { var b = L.blocks[+p[1]]; b.localeMedia = b.localeMedia || {}; if (id) b.localeMedia[state.lang] = id; else delete b.localeMedia[state.lang]; }
    else if (p[0] === "item") { if (id) L.blocks[+p[1]].items[+p[2]].mediaId = id; else L.blocks[+p[1]].items.splice(+p[2], 1); }
    else if (p[0] === "add") { var g = L.blocks[+p[1]]; g.items = g.items || []; if (id) g.items.push({ mediaId: id, text: {} }); }
  }
  var picking = null;
  function choose(slot) { picking = slot; root.classList.add("pb-picking"); msg("Click a photograph in the library below to place it (Esc to cancel)."); $("[data-pb-library]").scrollIntoView({ block: "nearest" }); }

  // ---------- events
  root.addEventListener("click", function (e) {
    var t = e.target.closest("button"); if (!t) return;
    var L = state.layout, a;
    if ((a = t.getAttribute("data-lang"))) { state.lang = a; state.previewLang = a; $("[data-pb-preview-lang]").value = a; render(); refreshPreview(); return; }
    if ((a = t.getAttribute("data-toggle"))) { state.open[a] = !state.open[a]; render(); return; }
    if ((a = t.getAttribute("data-device"))) { state.device = a; root.querySelectorAll("[data-device]").forEach(function (x) { x.setAttribute("aria-pressed", x === t ? "true" : "false"); }); refreshPreview(); return; }
    if (!ADMIN) return;
    if (t.hasAttribute("data-move")) { var i = +t.getAttribute("data-move"), j = i + +t.getAttribute("data-dir"); var x = L.blocks.splice(i, 1)[0]; L.blocks.splice(j, 0, x); render(); changed(); var nb = root.querySelector('[data-block="' + j + '"] [data-move][data-dir="' + t.getAttribute("data-dir") + '"]'); if (nb && !nb.disabled) nb.focus(); return; }
    if (t.hasAttribute("data-del")) { var d = L.blocks[+t.getAttribute("data-del")]; if (TYPES[d.type].locked) return; if (!confirm("Remove this " + TYPES[d.type].label.split(" (")[0].toLowerCase() + "?")) return; L.blocks.splice(+t.getAttribute("data-del"), 1); render(); changed(); return; }
    if (t.hasAttribute("data-dup")) { var k = +t.getAttribute("data-dup"), c = JSON.parse(JSON.stringify(L.blocks[k])); c.id = uid(); L.blocks.splice(k + 1, 0, c); state.open[c.id] = true; render(); changed(); return; }
    if ((a = t.getAttribute("data-add"))) { var nbk = { id: uid(), type: a, text: {} }; if (TYPES[a].items) nbk.items = a === "gallery" ? [] : [{ text: {} }]; L.blocks.push(nbk); state.open[nbk.id] = true; render(); changed(); var el = root.querySelector('[data-block="' + (L.blocks.length - 1) + '"]'); if (el) el.scrollIntoView({ block: "center" }); return; }
    if ((a = t.getAttribute("data-item-add"))) { L.blocks[+a].items.push({ text: {} }); render(); changed(); return; }
    if ((a = t.getAttribute("data-item-del"))) { var q = a.split(":"); L.blocks[+q[0]].items.splice(+q[1], 1); render(); changed(); return; }
    if ((a = t.getAttribute("data-item-move"))) { var r = a.split(":"), items = L.blocks[+r[0]].items, from = +r[1], to = from + +t.getAttribute("data-dir"); var it = items.splice(from, 1)[0]; items.splice(to, 0, it); render(); changed(); return; }
    if ((a = t.getAttribute("data-clear"))) { slotSet(a, null); render(); changed(); return; }
    if ((a = t.getAttribute("data-choose"))) { choose(a); return; }
    if ((a = t.getAttribute("data-crop"))) { openCrop(a); return; }
    if ((a = t.getAttribute("data-pick"))) { if (picking) { slotSet(picking, a); picking = null; root.classList.remove("pb-picking"); msg(""); render(); changed(); } return; }
    if ((a = t.getAttribute("data-verify"))) { var name = root.querySelector('[data-verifier="' + a + '"]').value.trim(); if (!name) { msg("Enter the native speaker's name first.", true); return; } L.languages[a] = L.languages[a] || { source: "staff" }; L.languages[a].verification = "native_speaker_verified"; L.languages[a].verifiedBy = name; L.languages[a].verifiedAt = new Date().toISOString().slice(0, 10); renderLanguages(); changed(); return; }
    if ((a = t.getAttribute("data-unverify"))) { L.languages[a].verification = "unverified"; delete L.languages[a].verifiedBy; renderLanguages(); changed(); return; }
  });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape" && picking) { picking = null; root.classList.remove("pb-picking"); msg(""); } });
  root.addEventListener("input", function (e) {
    var el = e.target, L = state.layout, blk = el.closest("[data-block]");
    if (el.hasAttribute("data-text")) {
      var f = el.getAttribute("data-text"), v = el.value;
      if (el.closest("[data-pb-cover]")) setText(L.cover.text, state.lang, f, v);
      else if (blk) { var b = L.blocks[+blk.getAttribute("data-block")]; var holder = el.hasAttribute("data-item") ? b.items[+el.getAttribute("data-item")] : b; holder.text = holder.text || {}; setText(holder.text, state.lang, f, v); }
      // typing in a language means FIS wrote it, unless it was approved as an AI translation
      if (state.lang !== "en") { L.languages[state.lang] = L.languages[state.lang] || {}; if (L.languages[state.lang].source === "machine") { L.languages[state.lang].source = "staff"; } if (L.languages[state.lang].verification === "native_speaker_verified") { L.languages[state.lang].verification = "unverified"; delete L.languages[state.lang].verifiedBy; } }
      changed(); return;
    }
  });
  root.addEventListener("change", function (e) {
    var el = e.target, L = state.layout, blk = el.closest("[data-block]");
    if (el.hasAttribute("data-opt") && blk) { var b = L.blocks[+blk.getAttribute("data-block")], k = el.getAttribute("data-opt"); b[k] = /^(columns|level)$/.test(k) ? +el.value : el.value; render(); changed(); return; }
    if (el.hasAttribute("data-prov")) { var l = el.getAttribute("data-prov"); L.languages[l] = L.languages[l] || {}; L.languages[l].source = el.value; renderLanguages(); changed(); return; }
    if (el.hasAttribute("data-pb-preview-lang")) { state.previewLang = el.value; refreshPreview(); return; }
    if (el.hasAttribute("data-pb-files")) { uploadFiles(el.files, null); el.value = ""; }
  });

  // ---------- drag and drop (blocks, photographs, files); buttons do the same without a mouse
  var drag = null;
  root.addEventListener("dragstart", function (e) {
    // the browser starts drags on the innermost draggable element (often an <img>)
    var t = e.target && e.target.closest ? e.target : e.target.parentElement, el;
    if ((el = t.closest("[data-drag-slot]"))) drag = { kind: "slot", slot: el.getAttribute("data-drag-slot"), id: slotGet(el.getAttribute("data-drag-slot")) };
    else if ((el = t.closest("[data-drag-media]"))) drag = { kind: "media", id: el.getAttribute("data-drag-media") };
    else if ((el = t.closest("[data-drag-block]"))) drag = { kind: "block", from: +el.getAttribute("data-drag-block") };
    else if ((el = t.closest("[data-drag-item]"))) drag = { kind: "item", ref: el.getAttribute("data-drag-item") };
    else return;
    e.dataTransfer.effectAllowed = "move"; try { e.dataTransfer.setData("text/plain", "fis"); } catch (x) {}
  });
  root.addEventListener("dragend", function () { drag = null; root.querySelectorAll(".pb-over").forEach(function (x) { x.classList.remove("pb-over"); }); });
  root.addEventListener("dragover", function (e) {
    var target = e.target.closest("[data-slot],[data-block],[data-item-row],[data-pb-library],[data-pb-dropzone]"); if (!target || !ADMIN) return;
    var files = e.dataTransfer && Array.prototype.indexOf.call(e.dataTransfer.types || [], "Files") >= 0;
    if (!drag && !files) return;
    e.preventDefault(); root.querySelectorAll(".pb-over").forEach(function (x) { if (x !== target) x.classList.remove("pb-over"); }); target.classList.add("pb-over");
  });
  root.addEventListener("drop", function (e) {
    if (!ADMIN) return;
    var L = state.layout, slotEl = e.target.closest("[data-slot]"), blockEl = e.target.closest("[data-block]"), itemEl = e.target.closest("[data-item-row]");
    var files = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length ? e.dataTransfer.files : null;
    if (!drag && !files) return;
    e.preventDefault(); root.querySelectorAll(".pb-over").forEach(function (x) { x.classList.remove("pb-over"); });
    if (files) { uploadFiles(files, slotEl ? slotEl.getAttribute("data-slot") : null); return; }
    var d = drag; drag = null;
    if (d.kind === "block" && blockEl) { var to = +blockEl.getAttribute("data-block"); var x = L.blocks.splice(d.from, 1)[0]; L.blocks.splice(to, 0, x); render(); changed(); return; }
    if (d.kind === "item" && itemEl && blockEl) { var r = d.ref.split(":"), bi = +blockEl.getAttribute("data-block"); if (+r[0] === bi) { var items = L.blocks[bi].items, it = items.splice(+r[1], 1)[0]; items.splice(+itemEl.getAttribute("data-item-row"), 0, it); render(); changed(); return; } }
    var mediaId = d.kind === "media" ? d.id : d.kind === "slot" ? d.id : d.kind === "item" ? L.blocks[+d.ref.split(":")[0]].items[+d.ref.split(":")[1]].mediaId : null;
    if (!mediaId) return;
    var target = slotEl ? slotEl.getAttribute("data-slot") : null;
    if (!target && blockEl && !itemEl) { var idx = +blockEl.getAttribute("data-block") + 1; L.blocks.splice(idx, 0, { id: uid(), type: "image", mediaId: mediaId, text: {} }); target = "__inserted"; }
    if (target && target !== "__inserted") slotSet(target, mediaId);
    // photographs dragged out of a page slot move rather than copy
    if (d.kind === "slot" && d.slot !== target) slotSet(d.slot, null);
    if (d.kind === "item" && target) { var rr = d.ref.split(":"); if (target.indexOf("item:" + rr[0] + ":") !== 0 && target !== "add:" + rr[0]) L.blocks[+rr[0]].items.splice(+rr[1], 1); }
    render(); changed();
  });
  function uploadFiles(fileList, slot) {
    if (!ADMIN) return;
    var files = Array.prototype.slice.call(fileList || []); if (!files.length) return;
    msg("Uploading " + files.length + " photograph" + (files.length > 1 ? "s" : "") + "…");
    var chain = Promise.resolve(), done = 0, errors = [];
    files.forEach(function (f) { chain = chain.then(function () { return FISMedia.uploadFile(f).then(function (j) { state.media.unshift(j.media); done++; if (slot) { slotSet(slot, j.media.id); if (slot.indexOf("add:") !== 0) slot = null; } }).catch(function (e) { errors.push(e.message); }); }); });
    chain.then(function () { render(); if (done) changed(); msg(done + " uploaded" + (errors.length ? "; " + errors.join(" ") : ""), !!errors.length); });
  }

  // ---------- crop
  function openCrop(slot) {
    var m = mediaById(slotGet(slot)); if (!m) return;
    var dlg = $("[data-pb-crop]"), cv = $("[data-crop-canvas]"), ctx = cv.getContext("2d");
    var largest = m.variants[m.variants.length - 1];
    FISMedia.viaImg("/api/media/" + m.id + "/" + largest.w + ".jpg").then(function (img) {
      dlg.hidden = false;
      var W = img.naturalWidth, H = img.naturalHeight;
      function rect() {
        var ar = $("[data-crop-aspect]").value, r = ar === "original" ? W / H : ar === "16:9" ? 16 / 9 : ar === "4:3" ? 4 / 3 : ar === "1:1" ? 1 : 3 / 4;
        var maxW = Math.min(W, H * r), w = maxW * $("[data-crop-zoom]").value / 100, h = w / r;
        return { x: (W - w) * $("[data-crop-x]").value / 100, y: (H - h) * $("[data-crop-y]").value / 100, w: w, h: h };
      }
      function draw() { var s = Math.min(480 / W, 360 / H); cv.width = W * s; cv.height = H * s; ctx.drawImage(img, 0, 0, cv.width, cv.height); var c = rect(); ctx.fillStyle = "rgba(0,0,0,.5)"; ctx.fillRect(0, 0, cv.width, cv.height); ctx.drawImage(img, c.x, c.y, c.w, c.h, c.x * s, c.y * s, c.w * s, c.h * s); ctx.strokeStyle = "#c3963b"; ctx.lineWidth = 2; ctx.strokeRect(c.x * s, c.y * s, c.w * s, c.h * s);
        $("[data-crop-info]").textContent = Math.round(c.w * m.width / W) + " × " + Math.round(c.h * m.width / W) + " px (never enlarged)"; }
      dlg.querySelectorAll("input,select").forEach(function (el) { el.oninput = draw; });
      $("[data-crop-cancel]").onclick = function () { dlg.hidden = true; };
      $("[data-crop-apply]").onclick = function () {
        var c = rect(), k = m.width / W; msg("Saving the cropped photograph…");
        FISMedia.cropUpload(m, { x: c.x * k, y: c.y * k, w: c.w * k, h: c.h * k }, $("[data-crop-aspect]").value).then(function (j) { state.media.unshift(j.media); slotSet(slot, j.media.id); dlg.hidden = true; render(); changed(); msg("Cropped copy saved; the original stays in the library."); }).catch(function (e) { msg(e.message, true); });
      };
      draw();
    });
  }

  // ---------- toolbar
  $("[data-pb-save]").addEventListener("click", function () { save(true); });
  $("[data-pb-publish]").addEventListener("click", function () {
    save(false).then(function () { if (state.dirty) return; if (!confirm("Publish this page? Customers will see it immediately (the order panel always shows the approved price and terms).")) return;
      FISMedia.post("/staff/instant-services/catalogue/" + SID + "/page/publish", {}).then(function () { msg("Published."); $("[data-pb-published]").textContent = "Published just now"; loadRevisions(); }).catch(function (e) { msg(e.message, true); }); });
  });
  $("[data-pb-unpublish]").addEventListener("click", function () { if (!confirm("Return this service to the standard page?")) return; FISMedia.post("/staff/instant-services/catalogue/" + SID + "/page/unpublish", {}).then(function () { msg("Unpublished — customers see the standard page."); $("[data-pb-published]").textContent = "Not published (standard page)"; loadRevisions(); }).catch(function (e) { msg(e.message, true); }); });
  $("[data-pb-translate]").addEventListener("click", function () {
    save(false).then(function () { msg("Translating the missing text (automatic translation — please review)…");
      FISMedia.post("/staff/instant-services/catalogue/" + SID + "/page/translate", {}).then(function (j) { state.layout = j.layout; render(); refreshPreview(); msg(j.translated + " text field(s) translated automatically and marked “needs review”" + (j.failed ? "; " + j.failed + " could not be translated" : "") + "."); }).catch(function (e) { msg(e.message, true); }); });
  });
  function loadRevisions() {
    fetch("/staff/instant-services/catalogue/" + SID + "/page.json", { credentials: "same-origin" }).then(function (r) { return r.json(); }).then(function (j) {
      $("[data-pb-revisions]").innerHTML = j.revisions.length ? j.revisions.map(function (r) { return "<li>" + esc(r.created_at) + " — " + esc(r.action) + " by " + esc(r.staff_email) + (ADMIN ? ' <button type="button" class="secondary small" data-revert="' + r.id + '">Restore into draft</button>' : "") + "</li>"; }).join("") : '<li class="muted">No history yet.</li>';
    });
  }
  $("[data-pb-revisions]").addEventListener("click", function (e) { var b = e.target.closest("[data-revert]"); if (!b) return; if (!confirm("Replace the current draft with this version? (The published page does not change until you publish.)")) return;
    FISMedia.post("/staff/instant-services/catalogue/" + SID + "/page/revert/" + b.getAttribute("data-revert"), {}).then(function () { return load(); }).then(function () { msg("Restored into the draft."); loadRevisions(); }).catch(function (er) { msg(er.message, true); }); });
  var dz = $("[data-pb-dropzone]");
  $("[data-pb-upload]").addEventListener("click", function () { $("[data-pb-files]").click(); });
  window.addEventListener("beforeunload", function (e) { if (state.dirty) { e.preventDefault(); e.returnValue = ""; } });
  load().then(loadRevisions);
})();
`;
