"use strict";
/* VPDK Aija — kolektīva iekšējais portāls.
   Frontend: GitHub Pages. Backend: Supabase (Auth + PostgreSQL + Storage).
   Drošība: lietotāju tiesības pārbauda Supabase Row Level Security servera pusē;
   šeit pogas tikai paslēptas ērtībai. Skat. supabase/schema.sql un docs/UZSTADISANA.md. */

const CFG = window.VPDK_CONFIG || {};
const CONFIGURED = /^https:\/\/.+\.supabase\.co/.test(CFG.SUPABASE_URL || "") &&
  (CFG.SUPABASE_ANON_KEY || "").length > 30 && !String(CFG.SUPABASE_ANON_KEY).startsWith("IEVIETO");
const sb = CONFIGURED && window.supabase
  ? window.supabase.createClient(CFG.SUPABASE_URL, CFG.SUPABASE_ANON_KEY)
  : null;

/* Esošais jubilāru saraksts no iepriekšējās lapas — rādās, kamēr Supabase nav
   pieslēgts; pēc pieslēgšanas tie paši dati nāk no datubāzes (schema.sql seed). */
const SEED_BIRTHDAYS = [
  ...[[9,1,"Kaspars"],[14,1,"Roberts"],[21,1,"Agnese"],[27,1,"Ilze"],[12,3,"Aija"],[16,3,"Guntars"],
      [28,3,"Gunta"],[23,4,"Juris"],[18,5,"Inese"],[19,6,"Viktors"],[1,7,"Intars"],[4,7,"Sandis"],
      [14,7,"Oskars M."],[14,7,"Oskars E."],[21,8,"Linda"],[1,9,"Iluta"],[14,9,"Sanita"],[14,9,"Santa"],
      [15,9,"Sandra Z."],[15,9,"Sandra G."],[22,9,"Māris"],[1,10,"Zanda"],[27,11,"Lauris"],[3,12,"Jogita"],
      [24,12,"Ieva"],[28,12,"Inga"],[30,12,"Dāvids"],[31,12,"Silvis"]]
      .map(([day,month,full_name]) => ({day,month,full_name,kind:"vardadiena"})),
  ...[[6,1,"Aija"],[10,1,"Zanda"],[14,1,"Roberts"],[26,1,"Ilze"],[26,1,"Agnese"],[4,2,"Jogita"],
      [9,3,"Sandis"],[10,3,"Juris"],[3,4,"Juris Brauca"],[12,4,"Iluta"],[26,4,"Lauris"],[3,5,"Linda"],
      [12,5,"Māris"],[19,5,"Sanita"],[20,5,"Sandra G."],[6,6,"Oskars M."],[6,6,"Santa"],[14,6,"Kaspars"],
      [1,7,"Intars"],[12,8,"Inese"],[12,8,"Oskars E."],[12,8,"Ieva"],[9,9,"Gunta"],[29,10,"Lelde"],
      [20,11,"Sandra Z."],[6,12,"Viktors"]]
      .map(([day,month,full_name]) => ({day,month,full_name,kind:"dzimsdiena"})),
];

const EVENT_TYPES = {
  rehearsal: "Mēģinājums", concert: "Koncerts", review: "Deju skate",
  festival: "Deju svētki", trip: "Izbraukums", social: "Kolektīva pasākums", other: "Cits",
};
const ROLE_LABELS = { visitor: "Apmeklētājs", member: "Kolektīva biedrs", admin: "Administrators" };
const MONTHS = ["janvāris","februāris","marts","aprīlis","maijs","jūnijs","jūlijs",
  "augusts","septembris","oktobris","novembris","decembris"];
const MONTHS_GEN = ["janvāra","februāra","marta","aprīļa","maija","jūnija","jūlija",
  "augusta","septembra","oktobra","novembra","decembra"];
const DOW = ["Pirmdiena","Otrdiena","Trešdiena","Ceturtdiena","Piektdiena","Sestdiena","Svētdiena"];

const state = {
  user: null, profile: null, page: "sakums", recovery: false,
  data: { news: [], events: [], attendance: [], birthdays: [], members: [], albums: [], dances: [],
          photos: [], notifications: [], reads: [], profiles: [], invitations: [], attendanceCounts: [],
          audit: [], settings: {} },
  signed: new Map(), // storage_path -> signed URL
  ui: { newsQ: "", eventQ: "", eventType: "all", eventView: "list",
        calCursor: null, jubilQ: "", jubilFilter: "all", jubilSort: "next",
        memberQ: "", danceQ: "", adminTab: "parskats", albumId: null },
};
const isAdmin = () => state.profile?.role === "admin" && state.profile?.is_active;
const isMember = () => ["member","admin"].includes(state.profile?.role) && state.profile?.is_active;

/* ---------- Palīgfunkcijas ---------- */
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = s => String(s ?? "").replace(/[&<>"']/g,
  c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const nl2br = s => esc(s).replace(/\n/g, "<br>");
const pad = n => String(n).padStart(2, "0");
const todayStart = () => { const d = new Date(); d.setHours(0,0,0,0); return d; };
const fmtDate = iso => {
  if (!iso) return "";
  const d = new Date(iso);
  return `${d.getDate()}. ${MONTHS_GEN[d.getMonth()]} ${d.getFullYear()}.`;
};
const fmtDateTime = iso => {
  if (!iso) return "";
  const d = new Date(iso);
  return `${fmtDate(iso)} plkst. ${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
const fmtDayMonth = (day, month) => `${pad(day)}. ${MONTHS_GEN[month - 1]}`;
const daysLabel = n => n === 0 ? "Šodien" : n === 1 ? "Rīt" : `Pēc ${n} dienām`;
function nextBirthdayDate(b) {
  const t = todayStart();
  let d = new Date(t.getFullYear(), b.month - 1, b.day);
  if (d < t) d = new Date(t.getFullYear() + 1, b.month - 1, b.day);
  return d;
}
const birthdayDays = b => Math.round((nextBirthdayDate(b) - todayStart()) / 86400000);
const initials = name => String(name || "?").trim().split(/\s+/)
  .map(w => w[0]).slice(0, 2).join("").toUpperCase();
const toLocalInput = iso => {
  if (!iso) return "";
  const d = new Date(iso);
  return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};
function toast(msg, isError = false) {
  const el = document.createElement("div");
  el.className = "toast" + (isError ? " error" : "");
  el.textContent = msg;
  $("#toasts").appendChild(el);
  setTimeout(() => el.remove(), isError ? 6000 : 3800);
}
function downloadFile(name, content, type = "application/json") {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([content], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
const csvCell = v => `"${String(v ?? "").replace(/"/g, '""')}"`;

/* ---------- Storage (privāts bucket "media", parakstītas saites) ---------- */
async function signedUrl(path) {
  if (!path || !sb) return "";
  if (/^https?:\/\//.test(path)) return path;
  if (state.signed.has(path)) return state.signed.get(path);
  const { data, error } = await sb.storage.from("media").createSignedUrl(path, 3600);
  const url = error ? "" : data.signedUrl;
  state.signed.set(path, url);
  return url;
}
async function resolvePaths(rows, fields) {
  const paths = new Set();
  rows.forEach(r => fields.forEach(f => { if (r[f] && !/^https?:/.test(r[f])) paths.add(r[f]); }));
  await Promise.all([...paths].map(p => signedUrl(p)));
}
const imgSrc = path => !path ? "" : /^https?:/.test(path) ? path : (state.signed.get(path) || "");
async function uploadFile(file, folder) {
  const safe = file.name.normalize("NFKD").replace(/[^\w.\-]+/g, "_");
  const path = `${folder}/${crypto.randomUUID()}-${safe}`;
  const { error } = await sb.storage.from("media").upload(path, file, { upsert: false });
  if (error) throw error;
  return path;
}
async function removeFiles(paths) {
  const real = paths.filter(p => p && !/^https?:/.test(p));
  if (real.length) await sb.storage.from("media").remove(real).catch(() => {});
}

/* ---------- Datu ielāde ---------- */
async function loadData() {
  if (!sb) return;
  const member = isMember();
  const q = (table, build) => {
    let query = sb.from(table).select("*");
    if (build) query = build(query);
    return query.then(({ data, error }) => {
      if (error) { console.warn(table, error.message); return []; }
      return data || [];
    });
  };
  const [news, events, attendance, attendanceCounts, birthdays, members, albums, dances, photos,
         notifications, reads, settingsRows] = await Promise.all([
    q("news", x => x.order("published_at", { ascending: false })),
    q("events", x => x.order("starts_at", { ascending: true })),
    member ? q("event_attendance") : Promise.resolve([]),
    q("public_attendance_counts"),
    q("birthdays", x => x.order("month").order("day")),
    // Kontakti (telefons, e-pasts) tikai ielogotiem biedriem; skatītājiem
    // publiskais skats ar vārdiem, lomām un fotogrāfijām.
    q(member ? "members" : "public_members", x => x.order("first_name")),
    q("albums", x => x.order("event_date", { ascending: false, nullsFirst: false })),
    q("dances", x => x.order("sort_order").order("title")),
    q("album_photos", x => x.order("sort_order").order("created_at")),
    member ? q("notifications", x => x.order("created_at", { ascending: false }).limit(50))
           : Promise.resolve([]),
    member ? q("notification_reads", x => x.eq("user_id", state.user.id))
           : Promise.resolve([]),
    q("settings"),
  ]);
  Object.assign(state.data, { news, events, attendance, attendanceCounts, dances,
    // Kamēr datubāzē nav publiskās skatīšanās tiesību, rāda esošo sarakstu.
    birthdays: birthdays.length ? birthdays : SEED_BIRTHDAYS,
    members, albums, photos, notifications, reads });
  state.data.settings = Object.fromEntries(settingsRows.map(r => [r.key, r.value]));
  if (isAdmin()) {
    const [profiles, invitations, audit] = await Promise.all([
      q("profiles", x => x.order("created_at")),
      q("invitations", x => x.order("created_at", { ascending: false })),
      q("audit_log", x => x.order("created_at", { ascending: false }).limit(100)),
    ]);
    Object.assign(state.data, { profiles, invitations, audit });
  }
  await Promise.all([
    resolvePaths(news, ["image_path", "attachment_path"]),
    resolvePaths(events, ["image_path", "attachment_path"]),
    resolvePaths(members, ["photo_path"]),
    resolvePaths(albums, ["cover_path"]),
    resolvePaths(dances, ["video_path"]),
    resolvePaths(photos, ["storage_path"]),
  ]);
}
async function audit(action, entity, entityId, details = {}) {
  if (!sb || !state.user) return;
  await sb.from("audit_log").insert({
    actor_id: state.user.id, action, entity,
    entity_id: entityId ? String(entityId) : null, details,
  }).then(() => {}, () => {});
}
async function notify(title, body, linkPage) {
  if (!sb || !isAdmin()) return;
  await sb.from("notifications").insert({
    title, body, kind: "info", link_page: linkPage, created_by: state.user.id,
  }).then(() => {}, () => {});
}

/* ---------- Navigācija un maršrutēšana ---------- */
const PAGES = [
  ["sakums", "Sākums"], ["aktuals", "Aktuāli"], ["pasakumi", "Pasākumi"],
  ["dejas", "Dejas"], ["jubilari", "Jubilāri"], ["albumi", "Albumi"], ["biedri", "Biedri"],
];
const MEMBER_PAGES = [["profils", "Mans profils"]];
const OLD_HASH = { aktual: "aktuals", aktuals: "aktuals", sakums: "sakums",
  pasakumi: "pasakumi", dejas: "dejas", jubilari: "jubilari", albumi: "albumi", biedri: "biedri" };
function currentPageFromHash() {
  const h = location.hash.replace(/^#\/?/, "").split("?")[0];
  if (h === "admin") return "admin";
  return OLD_HASH[h] || ([...PAGES, ...MEMBER_PAGES].some(p => p[0] === h) ? h : "sakums");
}
function go(page) {
  if (currentPageFromHash() === page) { render(); return; }
  location.hash = "#/" + page;
}
function renderNav() {
  const pages = [...PAGES, ...(state.user ? MEMBER_PAGES : []),
    ...(isAdmin() ? [["admin", "Administrēšana"]] : [])];
  $("#main-nav").innerHTML = pages.map(([id, label]) =>
    `<a href="#/${id}" data-page="${id}" class="${state.page === id ? "active" : ""}"
       ${state.page === id ? 'aria-current="page"' : ""}>${label}</a>`).join("");
}
function renderChrome() {
  const logged = !!state.user;
  $("#login-open").hidden = logged;
  $("#logout").hidden = !logged;
  $("#bell").hidden = !isMember();
  $("#global-search-wrap").hidden = !CONFIGURED;
  $("#auth-status").textContent = !logged ? "Skatīšanās režīms"
    : isAdmin() ? "Administrators"
    : isMember() ? (state.profile.full_name || state.user.email)
    : "Gaida apstiprinājumu";
  const unread = state.data.notifications.filter(
    n => !state.data.reads.some(r => r.notification_id === n.id)).length;
  const badge = $("#bell-badge");
  badge.hidden = unread === 0;
  badge.textContent = unread;
  renderNav();
}

/* ---------- Modāļi un veidlapas ---------- */
function openModal(html, { wide = false } = {}) {
  $("#modal-root").innerHTML =
    `<div class="modalback" id="modalback"><div class="modal${wide ? " wide" : ""}" role="dialog" aria-modal="true">${html}</div></div>`;
  $("#modalback").addEventListener("click", e => { if (e.target.id === "modalback") closeModal(); });
  const first = $("#modal-root input, #modal-root textarea, #modal-root select, #modal-root button");
  if (first) first.focus();
  return $("#modal-root .modal");
}
function closeModal() { $("#modal-root").innerHTML = ""; }
document.addEventListener("keydown", e => {
  if (e.key === "Escape") { closeModal(); closeLightbox(); hideNotifications(); }
});
function confirmModal(title, text, confirmLabel = "Dzēst") {
  return new Promise(resolve => {
    const m = openModal(`
      <div class="modal-head"><h2>${esc(title)}</h2>
        <button class="close-x" data-x aria-label="Aizvērt">×</button></div>
      <p class="modal-sub">${esc(text)}</p>
      <div class="modal-foot"><button class="btn" data-x>Atcelt</button>
        <span class="right"><button class="btn btn-danger" id="confirm-yes">${esc(confirmLabel)}</button></span></div>`);
    $$("[data-x]", m).forEach(b => b.addEventListener("click", () => { closeModal(); resolve(false); }));
    $("#confirm-yes", m).addEventListener("click", () => { closeModal(); resolve(true); });
  });
}

/* Vispārīga CRUD veidlapa. fields: {name,label,type,required,options,hint,accept,folder}
   type: text|textarea|email|tel|date|datetime-local|number|select|checkbox|file */
const ENTITY_FORMS = {
  news: { table: "news", label: "jaunumu", page: "aktuals", fields: [
    { name: "title", label: "Virsraksts", type: "text", required: true },
    { name: "body", label: "Teksts", type: "textarea" },
    { name: "published_at", label: "Publicēšanas datums un laiks", type: "datetime-local" },
    { name: "is_important", label: "Svarīgs paziņojums (izcelt)", type: "checkbox" },
    { name: "image_path", label: "Attēls", type: "file", accept: "image/*", folder: "news" },
    { name: "attachment_path", label: "Pielikums (PDF, dokuments)", type: "file", folder: "news" },
  ]},
  events: { table: "events", label: "pasākumu", page: "pasakumi", fields: [
    { name: "title", label: "Nosaukums", type: "text", required: true },
    { name: "event_type", label: "Veids", type: "select",
      options: Object.entries(EVENT_TYPES).map(([v, l]) => [v, l]) },
    { name: "starts_at", label: "Sākums", type: "datetime-local", required: true },
    { name: "ends_at", label: "Beigas", type: "datetime-local" },
    { name: "location", label: "Norises vieta", type: "text" },
    { name: "address", label: "Adrese", type: "text" },
    { name: "description", label: "Apraksts", type: "textarea" },
    { name: "extra_info", label: "Papildu informācija", type: "textarea" },
    { name: "image_path", label: "Attēls", type: "file", accept: "image/*", folder: "events" },
    { name: "attachment_path", label: "Pielikums (PDF, dokuments)", type: "file", folder: "events" },
  ]},
  dances: { table: "dances", label: "deju", page: "dejas", fields: [
    { name: "title", label: "Dejas nosaukums", type: "text", required: true },
    { name: "choreographer", label: "Horeogrāfs", type: "text" },
    { name: "music", label: "Mūzika", type: "text" },
    { name: "description", label: "Apraksts", type: "textarea" },
    { name: "video_path", label: "Video fails (MP4/WebM, līdz 50 MB)", type: "file",
      accept: "video/*", folder: "dances" },
    { name: "video_url", label: "Vai video saite (YouTube / Vimeo)", type: "url",
      hint: "Ja video jau ir YouTube, ielīmē saiti — fails nav jāaugšupielādē." },
  ]},
  birthdays: { table: "birthdays", label: "jubilāru", page: "jubilari", fields: [
    { name: "full_name", label: "Vārds un uzvārds", type: "text", required: true },
    { name: "kind", label: "Svētku veids", type: "select",
      options: [["vardadiena", "Vārda diena"], ["dzimsdiena", "Dzimšanas diena"]] },
    { name: "day", label: "Diena (1–31)", type: "number", required: true },
    { name: "month", label: "Mēnesis (1–12)", type: "number", required: true },
    { name: "birth_year", label: "Dzimšanas gads (nav obligāts)", type: "number" },
    { name: "notes", label: "Piezīmes", type: "textarea" },
  ]},
  members: { table: "members", label: "biedru", page: "biedri", fields: [
    { name: "first_name", label: "Vārds", type: "text", required: true },
    { name: "last_name", label: "Uzvārds", type: "text" },
    { name: "group_role", label: "Loma kolektīvā", type: "text",
      hint: "piem., dejotājs, vadītājs, repetitors" },
    { name: "phone", label: "Telefona numurs", type: "tel" },
    { name: "email", label: "E-pasts", type: "email" },
    { name: "joined_on", label: "Pievienošanās datums", type: "date" },
    { name: "photo_path", label: "Fotogrāfija", type: "file", accept: "image/*", folder: "members" },
    { name: "notes", label: "Papildu informācija", type: "textarea" },
    { name: "is_active", label: "Aktīvs biedrs", type: "checkbox", default: true },
  ]},
  albums: { table: "albums", label: "albumu", page: "albumi", fields: [
    { name: "title", label: "Nosaukums", type: "text", required: true },
    { name: "event_date", label: "Pasākuma datums", type: "date" },
    { name: "description", label: "Apraksts", type: "textarea" },
    { name: "external_url", label: "Ārējā albuma saite (Google Photos u. tml.)", type: "text" },
    { name: "cover_path", label: "Vāka attēls", type: "file", accept: "image/*", folder: "albums" },
  ]},
};
function fieldHtml(f, row) {
  const v = row?.[f.name];
  if (f.type === "checkbox") {
    const checked = row ? !!v : !!f.default;
    return `<label class="check-field"><input type="checkbox" name="${f.name}" ${checked ? "checked" : ""}> ${esc(f.label)}</label>`;
  }
  let input;
  if (f.type === "textarea") {
    input = `<textarea name="${f.name}">${esc(v || "")}</textarea>`;
  } else if (f.type === "select") {
    input = `<select name="${f.name}">` + f.options.map(([val, lab]) =>
      `<option value="${esc(val)}" ${String(v ?? f.options[0][0]) === String(val) ? "selected" : ""}>${esc(lab)}</option>`).join("") + `</select>`;
  } else if (f.type === "file") {
    input = `<input type="file" name="${f.name}" ${f.accept ? `accept="${f.accept}"` : ""}>` +
      (v ? `<span class="hint">Pašreizējais fails tiks aizstāts, ja izvēlēsies jaunu.</span>` : "");
  } else {
    let val = v ?? "";
    if (f.type === "datetime-local") val = toLocalInput(v);
    if (f.type === "date" && v) val = String(v).slice(0, 10);
    input = `<input type="${f.type}" name="${f.name}" value="${esc(val)}" ${f.required ? "required" : ""}>`;
  }
  return `<label class="field"><span>${esc(f.label)}${f.required ? " *" : ""}` +
    (f.hint ? ` <span class="hint">(${esc(f.hint)})</span>` : "") + `</span>${input}</label>`;
}
function openEntityForm(entityKey, row = null) {
  if (!isAdmin()) { toast("Šo darbību drīkst veikt tikai administrators.", true); return; }
  const cfg = ENTITY_FORMS[entityKey];
  const m = openModal(`
    <div class="modal-head"><h2>${row ? "Rediģēt" : "Pievienot"} ${esc(cfg.label)}</h2>
      <button class="close-x" data-x aria-label="Aizvērt">×</button></div>
    <form id="entity-form">${cfg.fields.map(f => fieldHtml(f, row)).join("")}
      <div class="form-error" id="form-error"></div>
      <div class="modal-foot"><button type="button" class="btn" data-x>Atcelt</button>
        <span class="right"><button type="submit" class="btn btn-primary" id="form-save">Saglabāt</button></span></div>
    </form>`, { wide: entityKey === "events" });
  $$("[data-x]", m).forEach(b => b.addEventListener("click", closeModal));
  $("#entity-form", m).addEventListener("submit", async e => {
    e.preventDefault();
    const btn = $("#form-save", m), err = $("#form-error", m);
    btn.disabled = true; btn.textContent = "Saglabā…"; err.textContent = "";
    try {
      const fd = new FormData(e.target);
      const payload = {};
      for (const f of cfg.fields) {
        if (f.type === "file") {
          const file = fd.get(f.name);
          if (file && file.size > 0) {
            payload[f.name] = await uploadFile(file, f.folder || entityKey);
            if (f.name === "attachment_path") payload.attachment_name = file.name;
            if (row?.[f.name]) await removeFiles([row[f.name]]);
          }
          continue;
        }
        if (f.type === "checkbox") { payload[f.name] = fd.get(f.name) === "on"; continue; }
        let val = (fd.get(f.name) ?? "").toString().trim();
        if (f.required && !val) throw new Error(`Lauks „${f.label}” ir obligāts.`);
        if (f.type === "number") val = val === "" ? null : Number(val);
        if (f.type === "datetime-local") val = val === "" ? null : new Date(val).toISOString();
        if (f.type === "date") val = val === "" ? null : val;
        // Tukši izvēles lauki (telefons, e-pasts u.c.) saglabājas kā tukšs teksts,
        // nevis null — datubāzes kolonnas ir NOT NULL.
        payload[f.name] = val;
      }
      if (entityKey === "news" && !row) payload.author_id = state.user.id;
      if (entityKey === "news" && !payload.published_at) payload.published_at = new Date().toISOString();
      if (entityKey === "events" && !row) payload.created_by = state.user.id;
      if (entityKey === "birthdays") {
        if (!(payload.day >= 1 && payload.day <= 31)) throw new Error("Dienai jābūt no 1 līdz 31.");
        if (!(payload.month >= 1 && payload.month <= 12)) throw new Error("Mēnesim jābūt no 1 līdz 12.");
      }
      let saved;
      if (row) {
        const { data, error } = await sb.from(cfg.table).update(payload).eq("id", row.id).select().single();
        if (error) throw error;
        saved = data;
      } else {
        const { data, error } = await sb.from(cfg.table).insert(payload).select().single();
        if (error) throw error;
        saved = data;
      }
      await audit(row ? "update" : "create", cfg.table, saved.id,
        { title: saved.title || saved.full_name || saved.first_name || "" });
      if (!row && entityKey === "news")
        await notify("Jauns paziņojums: " + saved.title, (saved.body || "").slice(0, 160), "aktuals");
      if (!row && entityKey === "events")
        await notify("Jauns pasākums: " + saved.title,
          `${fmtDateTime(saved.starts_at)}${saved.location ? " · " + saved.location : ""}`, "pasakumi");
      closeModal();
      toast("Saglabāts.");
      await loadData();
      render();
    } catch (ex) {
      err.textContent = ex.message || "Neizdevās saglabāt.";
      btn.disabled = false; btn.textContent = "Saglabāt";
    }
  });
}
async function deleteEntity(entityKey, row, displayName) {
  if (!isAdmin()) return;
  const cfg = ENTITY_FORMS[entityKey];
  const ok = await confirmModal("Dzēst ierakstu?",
    `Vai tiešām dzēst „${displayName}”? Šo darbību nevar atsaukt.`);
  if (!ok) return;
  const fileFields = cfg.fields.filter(f => f.type === "file").map(f => row[f.name]);
  if (entityKey === "albums") {
    const photos = state.data.photos.filter(p => p.album_id === row.id);
    fileFields.push(...photos.map(p => p.storage_path));
  }
  const { error } = await sb.from(cfg.table).delete().eq("id", row.id);
  if (error) { toast("Neizdevās dzēst: " + error.message, true); return; }
  await removeFiles(fileFields);
  await audit("delete", cfg.table, row.id, { title: displayName });
  toast("Ieraksts dzēsts.");
  if (entityKey === "albums") state.ui.albumId = null;
  await loadData();
  render();
}
const adminButtons = (entityKey, row, name) => isAdmin() ? `
  <div class="card-actions">
    <button class="btn btn-small" data-edit="${entityKey}:${row.id}">Rediģēt</button>
    <button class="btn btn-small btn-danger" data-del="${entityKey}:${row.id}">Dzēst</button>
  </div>` : "";
function bindAdminButtons(root, lookup) {
  $$("[data-edit]", root).forEach(b => b.addEventListener("click", () => {
    const [entity, id] = b.dataset.edit.split(":");
    openEntityForm(entity, lookup(entity, id));
  }));
  $$("[data-del]", root).forEach(b => b.addEventListener("click", () => {
    const [entity, id] = b.dataset.del.split(":");
    const row = lookup(entity, id);
    deleteEntity(entity, row, row.title || row.full_name ||
      `${row.first_name || ""} ${row.last_name || ""}`.trim());
  }));
}
const findRow = (entity, id) => (state.data[entity] || []).find(r => r.id === id);

/* ---------- Skati ---------- */
const view = () => $("#view");
const pageHead = (title, sub, actions = "") => `
  <div class="page-head"><h1>${esc(title)}</h1><span class="spacer"></span>${actions}
  ${sub ? `<p class="sub">${esc(sub)}</p>` : ""}</div>`;
const addBtn = (entity, label) => isAdmin()
  ? `<button class="btn btn-primary" data-add="${entity}">${esc(label)}</button>` : "";
function bindAddButtons(root) {
  $$("[data-add]", root).forEach(b =>
    b.addEventListener("click", () => openEntityForm(b.dataset.add)));
}
const upcomingEvents = () => state.data.events
  .filter(e => new Date(e.starts_at) >= new Date(Date.now() - 12 * 3600e3))
  .sort((a, b) => new Date(a.starts_at) - new Date(b.starts_at));
const upcomingBirthdays = (n) => [...state.data.birthdays]
  .sort((a, b) => birthdayDays(a) - birthdayDays(b) || a.full_name.localeCompare(b.full_name, "lv"))
  .slice(0, n);

const QUICK_LINKS = [
  ["aktuals", "📣", "Jaunumi", "Aktuālā informācija"],
  ["pasakumi", "🗓️", "Kalendārs", "Mēģinājumi un koncerti"],
  ["jubilari", "🎂", "Jubilāri", "Vārda un dzimšanas dienas"],
  ["dejas", "💃", "Dejas", "Repertuārs un video"],
  ["albumi", "📷", "Foto galerijas", "Kopīgie piedzīvojumi"],
];
const quickHtml = (extra = []) => `<div class="quick">${[...QUICK_LINKS, ...extra]
  .map(([page, ico, title, sub]) => `<a href="#/${page}">
    <span class="qicon">${ico}</span><span><b>${title}</b><small>${sub}</small></span></a>`).join("")}</div>`;

function renderHome() {
  const site = state.data.settings.site || {};
  const next = upcomingEvents()[0];
  view().innerHTML = `
    <div class="home-hero">
      <img class="hero-img" src="${window.HERO_IMG || ""}" alt="VPDK Aija kolektīvs tautastērpos">
      <div class="welcome">
        <h2>${esc(site.welcome_title || "Sveicināti, dejotāji!")}</h2>
        <p>${esc(site.welcome_text || "Viss svarīgais kolektīvam vienuviet.")}</p>
      </div>
    </div>
    ${quickHtml([["biedri", "👥", "Biedri", "Kolektīva saraksts"]])}
    ${next ? `<div class="card">
      <div class="when">Tuvākais pasākums · ${esc(fmtDateTime(next.starts_at))}</div>
      <h3>${esc(next.title)}</h3>
      ${next.location ? `<p><b>Vieta:</b> ${esc(next.location)}</p>` : ""}
      <div class="card-actions">
        <button class="btn btn-primary" data-open-event="${next.id}">Atvērt un atzīmēt dalību</button>
        <a class="btn" href="#/pasakumi">Visi pasākumi</a>
      </div>
    </div>` : ""}
    ${isAdmin() ? `<div class="card"><h3>Administrēšana</h3>
      <p>Administratora piekļuve ir aktīva — saturu vari pievienot un labot katrā sadaļā
      vai administrēšanas panelī.</p>
      <div class="card-actions"><a class="btn btn-primary" href="#/admin">Atvērt administrēšanas paneli</a></div>
    </div>` : ""}`;
  $$("[data-open-event]", view()).forEach(b =>
    b.addEventListener("click", () => openEventDetail(b.dataset.openEvent)));
}

/* ----- Jaunumi ----- */
function newsCard(n, compact = false) {
  const img = imgSrc(n.image_path);
  return `<article class="card">
    <div class="when">${esc(fmtDate(n.published_at))}
      ${n.is_important ? `<span class="tag tag-important">Svarīgi</span>` : ""}</div>
    <h3>${esc(n.title)}</h3>
    ${img && !compact ? `<img class="news-img" src="${esc(img)}" alt="" loading="lazy">` : ""}
    <p>${esc((n.body || "").slice(0, compact ? 180 : 400))}${(n.body || "").length > (compact ? 180 : 400) ? "…" : ""}</p>
    <div class="card-actions">
      <button class="btn btn-small" data-open-news="${n.id}">Lasīt visu</button>
      ${n.attachment_path ? `<a class="btn btn-small" href="${esc(imgSrc(n.attachment_path))}" target="_blank" rel="noopener">📎 ${esc(n.attachment_name || "Pielikums")}</a>` : ""}
    </div>
    ${adminButtons("news", n)}
  </article>`;
}
function bindNewsCards(root) {
  $$("[data-open-news]", root).forEach(b =>
    b.addEventListener("click", () => openNewsDetail(b.dataset.openNews)));
  bindAdminButtons(root, findRow);
}
function openNewsDetail(id) {
  const n = findRow("news", id);
  if (!n) return;
  const img = imgSrc(n.image_path);
  const m = openModal(`
    <div class="modal-head"><div><div class="when" style="color:var(--red);font-weight:750;font-size:.85rem">
      ${esc(fmtDateTime(n.published_at))} ${n.is_important ? `<span class="tag tag-important">Svarīgi</span>` : ""}</div>
      <h2>${esc(n.title)}</h2></div>
      <button class="close-x" data-x aria-label="Aizvērt">×</button></div>
    ${img ? `<img class="news-img" src="${esc(img)}" alt="">` : ""}
    <p>${nl2br(n.body || "")}</p>
    ${n.attachment_path ? `<p><a class="btn" href="${esc(imgSrc(n.attachment_path))}" target="_blank" rel="noopener">📎 ${esc(n.attachment_name || "Lejupielādēt pielikumu")}</a></p>` : ""}`,
    { wide: true });
  $$("[data-x]", m).forEach(b => b.addEventListener("click", closeModal));
}
function renderNews() {
  const q = state.ui.newsQ.toLowerCase();
  const items = [...state.data.news]
    .filter(n => !q || (n.title + " " + (n.body || "")).toLowerCase().includes(q))
    .sort((a, b) => (b.is_important - a.is_important) ||
      new Date(b.published_at) - new Date(a.published_at));
  view().innerHTML = pageHead("Aktuāli", "Kolektīva jaunumi un svarīgākā informācija",
      addBtn("news", "+ Pievienot jaunumu")) + `
    <div class="toolbar"><input class="search" id="news-search" type="search"
      placeholder="Meklēt jaunumos…" value="${esc(state.ui.newsQ)}" aria-label="Meklēt jaunumos"></div>
    <div id="news-list">${items.length ? items.map(n => newsCard(n)).join("")
      : `<div class="card empty">Jaunumu nav${q ? " pēc šī meklējuma" : ""}.</div>`}</div>`;
  bindAddButtons(view());
  bindNewsCards(view());
  $("#news-search").addEventListener("input", e => {
    state.ui.newsQ = e.target.value;
    const pos = e.target.selectionStart;
    renderNews();
    const input = $("#news-search");
    input.focus(); input.setSelectionRange(pos, pos);
  });
}

/* ----- Pasākumi un kalendārs ----- */
const attendanceFor = eventId => state.data.attendance.filter(a => a.event_id === eventId);
function attendanceCounts(eventId) {
  const counts = { yes: 0, no: 0, maybe: 0 };
  const rows = attendanceFor(eventId);
  if (rows.length || isMember()) rows.forEach(a => counts[a.status]++);
  else state.data.attendanceCounts
    .filter(c => c.event_id === eventId)
    .forEach(c => { counts[c.status] = c.total; });
  return counts;
}
const myAttendance = eventId => attendanceFor(eventId).find(a => a.user_id === state.user?.id);
function eventCard(e) {
  const yes = attendanceCounts(e.id).yes;
  return `<article class="card">
    <div class="when">${esc(fmtDateTime(e.starts_at))}${e.ends_at ? " – " + esc(fmtDateTime(e.ends_at)) : ""}
      <span class="tag">${esc(EVENT_TYPES[e.event_type] || "Pasākums")}</span></div>
    <h3>${esc(e.title)}</h3>
    ${e.location ? `<p><b>Vieta:</b> ${esc(e.location)}${e.address ? ", " + esc(e.address) : ""}</p>` : ""}
    ${e.description ? `<p>${esc(e.description.slice(0, 240))}${e.description.length > 240 ? "…" : ""}</p>` : ""}
    <p class="att-counts">Piedalīsies: <b>${yes}</b>${myAttendance(e.id)
      ? ` · Tava atbilde: <b>${{yes:"Piedalīšos",no:"Nepiedalīšos",maybe:"Vēl nezinu"}[myAttendance(e.id).status]}</b>` : ""}</p>
    <div class="card-actions"><button class="btn btn-small btn-primary" data-open-event="${e.id}">Atvērt</button></div>
    ${adminButtons("events", e)}
  </article>`;
}
function filteredEvents() {
  const q = state.ui.eventQ.toLowerCase();
  return state.data.events.filter(e =>
    (state.ui.eventType === "all" || e.event_type === state.ui.eventType) &&
    (!q || (e.title + " " + (e.location || "") + " " + (e.description || "")).toLowerCase().includes(q)));
}
function renderEvents() {
  const v = state.ui.eventView;
  view().innerHTML = pageHead("Pasākumi", "Mēģinājumi, koncerti, skates un kopīgi notikumi",
      addBtn("events", "+ Pievienot pasākumu")) + `
    <div class="toolbar">
      <input class="search" id="event-search" type="search" placeholder="Meklēt pasākumos…"
        value="${esc(state.ui.eventQ)}" aria-label="Meklēt pasākumos">
      <select id="event-type" style="width:auto" aria-label="Filtrēt pēc veida">
        <option value="all">Visi veidi</option>
        ${Object.entries(EVENT_TYPES).map(([val, lab]) =>
          `<option value="${val}" ${state.ui.eventType === val ? "selected" : ""}>${lab}</option>`).join("")}
      </select>
      <div class="filters">
        ${[["list","Saraksts"],["month","Mēnesis"],["week","Nedēļa"]].map(([val, lab]) =>
          `<button data-view="${val}" class="${v === val ? "active" : ""}">${lab}</button>`).join("")}
      </div>
    </div>
    <div id="events-body"></div>`;
  bindAddButtons(view());
  $("#event-search").addEventListener("input", e => {
    state.ui.eventQ = e.target.value;
    const pos = e.target.selectionStart;
    renderEventsBody();
    const input = $("#event-search");
    if (document.activeElement !== input) { /* saglabā fokusu rakstot */ }
    input.focus(); input.setSelectionRange(pos, pos);
  });
  $("#event-type").addEventListener("change", e => { state.ui.eventType = e.target.value; renderEventsBody(); });
  $$("[data-view]", view()).forEach(b => b.addEventListener("click", () => {
    state.ui.eventView = b.dataset.view; renderEvents();
  }));
  renderEventsBody();
}
function renderEventsBody() {
  const body = $("#events-body");
  if (!body) return;
  const events = filteredEvents();
  if (state.ui.eventView === "list") {
    const upcoming = events.filter(e => new Date(e.starts_at) >= new Date(Date.now() - 12 * 3600e3));
    const past = events.filter(e => new Date(e.starts_at) < new Date(Date.now() - 12 * 3600e3)).reverse();
    body.innerHTML =
      (upcoming.length ? upcoming.map(eventCard).join("")
        : `<div class="card empty">Tuvākie pasākumi nav atrasti.</div>`) +
      (past.length ? `<div class="section-title"><h2>Pagājušie pasākumi</h2></div>` +
        past.slice(0, 20).map(eventCard).join("") : "");
  } else if (state.ui.eventView === "month") {
    body.innerHTML = monthCalendarHtml(events);
    bindCalendarNav(body);
  } else {
    body.innerHTML = weekCalendarHtml(events);
    bindCalendarNav(body);
  }
  $$("[data-open-event]", body).forEach(b =>
    b.addEventListener("click", () => openEventDetail(b.dataset.openEvent)));
  bindAdminButtons(body, findRow);
}
function calCursor() {
  if (!state.ui.calCursor) {
    const d = new Date();
    state.ui.calCursor = new Date(d.getFullYear(), d.getMonth(), 1);
  }
  return state.ui.calCursor;
}
function monthCalendarHtml(events) {
  const cur = calCursor();
  const year = cur.getFullYear(), month = cur.getMonth();
  const first = new Date(year, month, 1);
  const startOffset = (first.getDay() + 6) % 7; // pirmdiena = 0
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const byDay = {};
  events.forEach(e => {
    const d = new Date(e.starts_at);
    const key = `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
    (byDay[key] ||= []).push(e);
  });
  let cells = DOW.map(d => `<div class="cal-dow">${d.slice(0, 2)}</div>`).join("");
  const total = Math.ceil((startOffset + daysInMonth) / 7) * 7;
  for (let i = 0; i < total; i++) {
    const date = new Date(year, month, i - startOffset + 1);
    const key = `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
    const isToday = date.toDateString() === new Date().toDateString();
    cells += `<div class="cal-day ${date.getMonth() !== month ? "other" : ""} ${isToday ? "today" : ""}">
      <div class="num">${date.getDate()}</div>
      ${(byDay[key] || []).map(e => `<button class="cal-event ev-${esc(e.event_type)}"
        data-open-event="${e.id}" title="${esc(e.title)}">${pad(new Date(e.starts_at).getHours())}:${pad(new Date(e.starts_at).getMinutes())} ${esc(e.title)}</button>`).join("")}
    </div>`;
  }
  return `<div class="cal-head">
      <button class="btn btn-small" data-cal="-1">← Iepriekšējais</button>
      <h2>${MONTHS[month]} ${year}</h2>
      <button class="btn btn-small" data-cal="1">Nākamais →</button>
      <button class="btn btn-small" data-cal="0">Šodien</button></div>
    <div class="calendar">${cells}</div>`;
}
function weekCalendarHtml(events) {
  const cur = calCursor();
  const monday = new Date(cur);
  monday.setDate(cur.getDate() - ((cur.getDay() + 6) % 7));
  let cols = "";
  for (let i = 0; i < 7; i++) {
    const date = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + i);
    const dayEvents = events.filter(e => new Date(e.starts_at).toDateString() === date.toDateString());
    cols += `<div class="week-day ${date.toDateString() === new Date().toDateString() ? "today" : ""}">
      <h4>${DOW[i]}<br>${date.getDate()}. ${MONTHS_GEN[date.getMonth()]}</h4>
      ${dayEvents.length ? dayEvents.map(e => `<button class="cal-event ev-${esc(e.event_type)}"
        data-open-event="${e.id}">${pad(new Date(e.starts_at).getHours())}:${pad(new Date(e.starts_at).getMinutes())} ${esc(e.title)}</button>`).join("")
        : `<small style="color:var(--muted)">—</small>`}
    </div>`;
  }
  return `<div class="cal-head">
      <button class="btn btn-small" data-cal="-7">← Iepriekšējā nedēļa</button>
      <h2>${monday.getDate()}. ${MONTHS_GEN[monday.getMonth()]} – ${new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + 6).getDate()}. ${MONTHS_GEN[new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + 6).getMonth()]}</h2>
      <button class="btn btn-small" data-cal="7">Nākamā nedēļa →</button>
      <button class="btn btn-small" data-cal="0">Šodien</button></div>
    <div class="week-grid">${cols}</div>`;
}
function bindCalendarNav(root) {
  $$("[data-cal]", root).forEach(b => b.addEventListener("click", () => {
    const step = Number(b.dataset.cal);
    if (step === 0) state.ui.calCursor = null;
    else if (state.ui.eventView === "month") {
      const c = calCursor();
      state.ui.calCursor = new Date(c.getFullYear(), c.getMonth() + step, 1);
    } else {
      const c = calCursor();
      state.ui.calCursor = new Date(c.getFullYear(), c.getMonth(), c.getDate() + step);
    }
    renderEventsBody();
  }));
}
function openEventDetail(id) {
  const e = findRow("events", id);
  if (!e) return;
  const att = attendanceFor(id);
  const counts = attendanceCounts(id);
  const mine = myAttendance(id)?.status;
  const img = imgSrc(e.image_path);
  const nameOf = uid => {
    const p = state.data.profiles.find(x => x.id === uid);
    return p ? (p.full_name || p.email) : "Biedrs";
  };
  const attList = isAdmin() && att.length ? `
    <h3>Dalībnieku atbildes</h3>
    <ul class="mini-list">${att.map(a => `<li><span>${esc(nameOf(a.user_id))}</span>
      <span class="days">${{yes:"Piedalīsies",no:"Nepiedalīsies",maybe:"Vēl nezina"}[a.status]}</span></li>`).join("")}</ul>` : "";
  const m = openModal(`
    <div class="modal-head"><div>
      <div style="color:var(--red);font-weight:750;font-size:.85rem">${esc(fmtDateTime(e.starts_at))}
        ${e.ends_at ? " – " + esc(fmtDateTime(e.ends_at)) : ""}
        <span class="tag">${esc(EVENT_TYPES[e.event_type] || "")}</span></div>
      <h2>${esc(e.title)}</h2></div>
      <button class="close-x" data-x aria-label="Aizvērt">×</button></div>
    ${img ? `<img class="event-img" src="${esc(img)}" alt="">` : ""}
    ${e.location ? `<p><b>Vieta:</b> ${esc(e.location)}${e.address ? ", " + esc(e.address) : ""}</p>` : ""}
    ${e.description ? `<p>${nl2br(e.description)}</p>` : ""}
    ${e.extra_info ? `<p><b>Papildu informācija:</b><br>${nl2br(e.extra_info)}</p>` : ""}
    ${e.attachment_path ? `<p><a class="btn" href="${esc(imgSrc(e.attachment_path))}" target="_blank" rel="noopener">📎 ${esc(e.attachment_name || "Pielikums")}</a></p>` : ""}
    ${isMember() ? `<h3>Vai piedalīsies?</h3>
    <div class="attendance">
      ${[["yes","Piedalīšos"],["no","Nepiedalīšos"],["maybe","Vēl nezinu"]].map(([val, lab]) =>
        `<button data-att="${val}" class="${mine === val ? "sel-" + val : ""}">${lab}</button>`).join("")}
    </div>` : ""}
    <p class="att-counts">Piedalīsies: <b>${counts.yes}</b> · Nepiedalīsies: <b>${counts.no}</b> · Vēl nezina: <b>${counts.maybe}</b></p>
    ${attList}
    ${isAdmin() ? `<div class="card-actions">
      <button class="btn btn-small" id="ev-edit">Rediģēt</button>
      <button class="btn btn-small btn-danger" id="ev-del">Dzēst</button></div>` : ""}`,
    { wide: true });
  $$("[data-x]", m).forEach(b => b.addEventListener("click", closeModal));
  $$("[data-att]", m).forEach(b => b.addEventListener("click", async () => {
    const { error } = await sb.from("event_attendance").upsert(
      { event_id: id, user_id: state.user.id, status: b.dataset.att,
        updated_at: new Date().toISOString() },
      { onConflict: "event_id,user_id" });
    if (error) { toast("Neizdevās saglabāt atbildi: " + error.message, true); return; }
    toast("Dalības atbilde saglabāta.");
    await loadData();
    openEventDetail(id);
    if (state.page === "pasakumi") renderEventsBody();
    if (state.page === "sakums") renderHome();
  }));
  if (isAdmin()) {
    $("#ev-edit", m).addEventListener("click", () => openEntityForm("events", e));
    $("#ev-del", m).addEventListener("click", () => { closeModal(); deleteEntity("events", e, e.title); });
  }
}

/* ----- Jubilāri ----- */
function birthdaysTable(items, { readOnly = false } = {}) {
  if (!items.length) return `<div class="card empty">Neviens ieraksts nav atrasts.</div>`;
  const today = new Date();
  return `<div class="table-wrap"><table>
    <thead><tr><th>Vārds un uzvārds</th><th>Svētki</th><th>Datums</th><th>Atlikušās dienas</th>${readOnly ? "" : "<th></th>"}</tr></thead>
    <tbody>${items.map(b => {
      const days = birthdayDays(b);
      const turning = b.kind === "dzimsdiena" && b.birth_year
        ? nextBirthdayDate(b).getFullYear() - b.birth_year : null;
      return `<tr class="${days === 0 ? "today-row" : ""}">
        <td><b>${esc(b.full_name)}</b>${turning ? ` <span class="tag tag-gold">paliek ${turning}</span>` : ""}</td>
        <td>${b.kind === "vardadiena" ? "Vārda diena" : "Dzimšanas diena"}</td>
        <td>${esc(fmtDayMonth(b.day, b.month))}</td>
        <td>${days === 0 ? "<b>Šodien 🎉</b>" : esc(daysLabel(days))}</td>
        ${readOnly ? "" : `<td><div class="row-actions">${isAdmin() ? `
          <button class="btn btn-small" data-edit="birthdays:${b.id}">Rediģēt</button>
          <button class="btn btn-small btn-danger" data-del="birthdays:${b.id}">Dzēst</button>` : ""}</div></td>`}
      </tr>`;
    }).join("")}</tbody></table></div>`;
}
function renderJubilari(readOnlyData = null) {
  const source = readOnlyData || state.data.birthdays;
  const q = state.ui.jubilQ.toLowerCase();
  let items = source.filter(b =>
    (state.ui.jubilFilter === "all" || b.kind === state.ui.jubilFilter) &&
    (!q || b.full_name.toLowerCase().includes(q)));
  items = state.ui.jubilSort === "next"
    ? [...items].sort((a, b) => birthdayDays(a) - birthdayDays(b) ||
        a.full_name.localeCompare(b.full_name, "lv"))
    : [...items].sort((a, b) => a.month - b.month || a.day - b.day ||
        a.full_name.localeCompare(b.full_name, "lv"));
  const next5 = [...source].sort((a, b) => birthdayDays(a) - birthdayDays(b)).slice(0, 5);
  view().innerHTML = pageHead("Jubilāri", "Kolektīva biedru vārda un dzimšanas dienas",
      readOnlyData ? "" : addBtn("birthdays", "+ Pievienot jubilāru")) + `
    <div class="card"><h3>Tuvākie jubilāri</h3>
      <ul class="mini-list">${next5.map(b => `
        <li><span class="d">${esc(fmtDayMonth(b.day, b.month))}</span>
          <span><b>${esc(b.full_name)}</b> — ${b.kind === "vardadiena" ? "vārda diena" : "dzimšanas diena"}</span>
          <span class="days">${esc(daysLabel(birthdayDays(b)))}</span></li>`).join("")}</ul></div>
    <div class="toolbar">
      <input class="search" id="jubil-search" type="search" placeholder="Meklēt pēc vārda…"
        value="${esc(state.ui.jubilQ)}" aria-label="Meklēt jubilāru">
      <div class="filters">
        ${[["all","Visi"],["vardadiena","Vārda dienas"],["dzimsdiena","Dzimšanas dienas"]].map(([val, lab]) =>
          `<button data-jfilter="${val}" class="${state.ui.jubilFilter === val ? "active" : ""}">${lab}</button>`).join("")}
      </div>
      <div class="filters">
        ${[["next","Pēc tuvuma"],["calendar","Pēc kalendāra"]].map(([val, lab]) =>
          `<button data-jsort="${val}" class="${state.ui.jubilSort === val ? "active" : ""}">${lab}</button>`).join("")}
      </div>
    </div>
    ${birthdaysTable(items, { readOnly: !!readOnlyData })}`;
  bindAddButtons(view());
  bindAdminButtons(view(), findRow);
  $("#jubil-search").addEventListener("input", e => {
    state.ui.jubilQ = e.target.value;
    const pos = e.target.selectionStart;
    renderJubilari(readOnlyData);
    const input = $("#jubil-search");
    input.focus(); input.setSelectionRange(pos, pos);
  });
  $$("[data-jfilter]", view()).forEach(b => b.addEventListener("click", () => {
    state.ui.jubilFilter = b.dataset.jfilter; renderJubilari(readOnlyData);
  }));
  $$("[data-jsort]", view()).forEach(b => b.addEventListener("click", () => {
    state.ui.jubilSort = b.dataset.jsort; renderJubilari(readOnlyData);
  }));
}

/* ----- Fotoalbumi ----- */
const isVideo = p => p.media_type === "video" ||
  /\.(mp4|webm|mov|m4v)$/i.test(p.storage_path || "");
function videoEmbed(url) {
  if (!url) return "";
  let m = url.match(/(?:youtube\.com\/(?:watch\?v=|shorts\/|embed\/)|youtu\.be\/)([\w-]{6,})/);
  if (m) return `https://www.youtube-nocookie.com/embed/${m[1]}`;
  m = url.match(/vimeo\.com\/(\d+)/);
  if (m) return `https://player.vimeo.com/video/${m[1]}`;
  return "";
}
function danceVideoHtml(d) {
  const embed = videoEmbed(d.video_url);
  if (embed) return `<div class="video-wrap"><iframe src="${esc(embed)}" allowfullscreen
    loading="lazy" title="${esc(d.title)}"></iframe></div>`;
  const src = imgSrc(d.video_path);
  if (src) return `<div class="video-wrap"><video controls preload="metadata" src="${esc(src)}"></video></div>`;
  if (d.video_url) return `<p><a href="${esc(d.video_url)}" target="_blank" rel="noopener">Skatīties video ↗</a></p>`;
  return "";
}
function renderDances() {
  const q = state.ui.danceQ.toLowerCase();
  const dances = state.data.dances.filter(d =>
    !q || `${d.title} ${d.choreographer} ${d.music} ${d.description}`.toLowerCase().includes(q));
  view().innerHTML = pageHead("Dejas", "Kolektīva repertuārs un deju video",
      addBtn("dances", "+ Pievienot deju")) +
    `<div class="toolbar"><input type="search" id="dance-q" placeholder="Meklēt deju…"
       value="${esc(state.ui.danceQ)}"></div>` +
    (dances.length ? `<div class="grid">${dances.map(d => `
      <article class="card">
        ${danceVideoHtml(d)}
        <div class="body">
          <h3>${esc(d.title)}</h3>
          ${d.choreographer ? `<p><b>Horeogrāfs:</b> ${esc(d.choreographer)}</p>` : ""}
          ${d.music ? `<p><b>Mūzika:</b> ${esc(d.music)}</p>` : ""}
          ${d.description ? `<p>${esc(d.description)}</p>` : ""}
          ${adminButtons("dances", d)}
        </div></article>`).join("")}</div>`
    : `<div class="card empty">Dejas vēl nav pievienotas.${isAdmin() ? " Pievieno pirmo ar pogu augšā!" : ""}</div>`);
  bindAddButtons(view());
  bindAdminButtons(view(), findRow);
  $("#dance-q").addEventListener("input", e => {
    state.ui.danceQ = e.target.value;
    const pos = e.target.selectionStart;
    renderDances();
    const input = $("#dance-q"); input.focus(); input.setSelectionRange(pos, pos);
  });
}
function renderAlbums() {
  if (state.ui.albumId) return renderAlbumDetail(state.ui.albumId);
  const albums = state.data.albums;
  view().innerHTML = pageHead("Albumi", "Fotogrāfijas un video no koncertiem, skatēm un kolektīva pasākumiem",
      addBtn("albums", "+ Izveidot albumu")) +
    (albums.length ? `<div class="grid">${albums.map(a => {
      const count = state.data.photos.filter(p => p.album_id === a.id).length;
      const coverPhoto = state.data.photos.find(p => p.album_id === a.id && !isVideo(p));
      const cover = imgSrc(a.cover_path) || imgSrc(coverPhoto?.storage_path);
      return `<article class="card album-card">
        ${cover ? `<img class="cover" src="${esc(cover)}" alt="" loading="lazy">`
                : `<div class="cover-placeholder">📷</div>`}
        <div class="body">
          <div class="when">${a.event_date ? esc(fmtDate(a.event_date)) : ""}</div>
          <h3>${esc(a.title)}</h3>
          ${a.description ? `<p>${esc(a.description.slice(0, 140))}</p>` : ""}
          <p class="att-counts">${count} foto un video</p>
          <div class="card-actions">
            <button class="btn btn-small btn-primary" data-open-album="${a.id}">Atvērt albumu</button>
            ${a.external_url ? `<a class="btn btn-small" href="${esc(a.external_url)}" target="_blank" rel="noopener">Ārējais albums ↗</a>` : ""}
          </div>
          ${adminButtons("albums", a)}
        </div></article>`;
    }).join("")}</div>`
    : `<div class="card empty">Albumi vēl nav pievienoti.</div>`);
  bindAddButtons(view());
  bindAdminButtons(view(), findRow);
  $$("[data-open-album]", view()).forEach(b => b.addEventListener("click", () => {
    state.ui.albumId = b.dataset.openAlbum; renderAlbums();
  }));
}
function renderAlbumDetail(id) {
  const a = findRow("albums", id);
  if (!a) { state.ui.albumId = null; return renderAlbums(); }
  const photos = state.data.photos.filter(p => p.album_id === id);
  view().innerHTML = `
    <p><button class="btn btn-small" id="album-back">← Visi albumi</button></p>
    ${pageHead(a.title, [a.event_date ? fmtDate(a.event_date) : "", a.description || ""]
        .filter(Boolean).join(" · "),
      (a.external_url ? `<a class="btn" href="${esc(a.external_url)}" target="_blank" rel="noopener">Ārējais albums ↗</a>` : "") +
      (isAdmin() ? `<label class="btn btn-primary" style="cursor:pointer">+ Augšupielādēt foto / video
        <input type="file" id="photo-upload" accept="image/*,video/*" multiple hidden></label>` : ""))}
    ${photos.length ? `<div class="photo-grid">${photos.map((p, i) => `
      <figure>
        ${isVideo(p)
          ? `<div class="video-thumb" data-photo="${i}">
               <video src="${esc(imgSrc(p.storage_path))}" preload="metadata" muted playsinline></video>
               <span class="play-badge">▶</span></div>`
          : `<img src="${esc(imgSrc(p.storage_path))}" alt="${esc(p.caption || a.title)}" loading="lazy" data-photo="${i}">`}
        ${isAdmin() ? `<div class="photo-tools">
          ${isVideo(p) ? "" : `<button data-cover="${p.id}" title="Padarīt par vāka attēlu">Vāks</button>`}
          <button data-del-photo="${p.id}" title="Dzēst">Dzēst</button></div>` : ""}
        ${p.caption ? `<figcaption>${esc(p.caption)}</figcaption>` : ""}
      </figure>`).join("")}</div>`
    : `<div class="card empty">Šajā albumā vēl nav foto vai video.${isAdmin() ? " Augšupielādē pirmos!" : ""}</div>`}
    ${adminButtons("albums", a)}`;
  $("#album-back").addEventListener("click", () => { state.ui.albumId = null; renderAlbums(); });
  bindAdminButtons(view(), findRow);
  $$("[data-photo]", view()).forEach(img => img.addEventListener("click", () =>
    openLightbox(photos, Number(img.dataset.photo))));
  if (isAdmin()) {
    $("#photo-upload").addEventListener("change", async e => {
      const files = [...e.target.files];
      if (!files.length) return;
      toast(`Augšupielādē ${files.length} failus…`);
      try {
        for (const [i, file] of files.entries()) {
          const path = await uploadFile(file, `albums/${id}`);
          const { error } = await sb.from("album_photos").insert({
            album_id: id, storage_path: path, sort_order: photos.length + i,
            media_type: file.type.startsWith("video/") ? "video" : "photo" });
          if (error) throw error;
        }
        await audit("create", "album_photos", id, { count: files.length });
        toast("Faili augšupielādēti.");
        await loadData(); renderAlbums();
      } catch (ex) { toast("Augšupielāde neizdevās: " + ex.message, true); }
    });
    $$("[data-cover]", view()).forEach(b => b.addEventListener("click", async () => {
      const photo = state.data.photos.find(p => p.id === b.dataset.cover);
      const { error } = await sb.from("albums")
        .update({ cover_path: photo.storage_path }).eq("id", id);
      if (error) { toast(error.message, true); return; }
      toast("Vāka attēls nomainīts.");
      await loadData(); renderAlbums();
    }));
    $$("[data-del-photo]", view()).forEach(b => b.addEventListener("click", async () => {
      const photo = state.data.photos.find(p => p.id === b.dataset.delPhoto);
      if (!await confirmModal("Dzēst failu?", "Fails tiks dzēsts no albuma un krātuves.")) return;
      const { error } = await sb.from("album_photos").delete().eq("id", photo.id);
      if (error) { toast(error.message, true); return; }
      await removeFiles([photo.storage_path]);
      await audit("delete", "album_photos", photo.id, {});
      toast("Fails dzēsts.");
      await loadData(); renderAlbums();
    }));
  }
}
let lightboxState = null;
function openLightbox(photos, index) {
  lightboxState = { photos, index };
  drawLightbox();
}
function drawLightbox() {
  const { photos, index } = lightboxState;
  const p = photos[index];
  const url = imgSrc(p.storage_path);
  $("#lightbox-root").innerHTML = `<div class="lightbox" id="lightbox">
    ${isVideo(p)
      ? `<video src="${esc(url)}" controls autoplay playsinline></video>`
      : `<img src="${esc(url)}" alt="${esc(p.caption || "")}">`}
    <div class="lb-bar">
      <button id="lb-prev">← Iepriekšējā</button>
      <span>${index + 1} / ${photos.length}${p.caption ? " · " + esc(p.caption) : ""}</span>
      <button id="lb-next">Nākamā →</button>
      <a href="${esc(url)}" download target="_blank" rel="noopener">Lejupielādēt</a>
      <button id="lb-close">Aizvērt ✕</button>
    </div></div>`;
  $("#lb-close").addEventListener("click", closeLightbox);
  $("#lb-prev").addEventListener("click", () => {
    lightboxState.index = (index - 1 + photos.length) % photos.length; drawLightbox();
  });
  $("#lb-next").addEventListener("click", () => {
    lightboxState.index = (index + 1) % photos.length; drawLightbox();
  });
  $("#lightbox").addEventListener("click", e => { if (e.target.id === "lightbox") closeLightbox(); });
}
function closeLightbox() { $("#lightbox-root").innerHTML = ""; lightboxState = null; }
document.addEventListener("keydown", e => {
  if (!lightboxState) return;
  if (e.key === "ArrowLeft") $("#lb-prev")?.click();
  if (e.key === "ArrowRight") $("#lb-next")?.click();
});

/* ----- Biedri ----- */
function renderMembers() {
  const q = state.ui.memberQ.toLowerCase();
  const items = state.data.members.filter(m =>
    !q || `${m.first_name} ${m.last_name} ${m.group_role}`.toLowerCase().includes(q));
  view().innerHTML = pageHead("Kolektīva biedri",
      isMember() ? "Kolektīva biedru saraksts ar kontaktiem"
                 : "Kolektīva biedru saraksts",
      addBtn("members", "+ Pievienot biedru")) + `
    <div class="toolbar"><input class="search" id="member-search" type="search"
      placeholder="Meklēt pēc vārda…" value="${esc(state.ui.memberQ)}" aria-label="Meklēt biedru"></div>
    ${items.length ? `<div class="grid">${items.map(m => {
      const photo = imgSrc(m.photo_path);
      const name = `${m.first_name} ${m.last_name}`.trim();
      return `<article class="card member-card">
        ${photo ? `<img class="avatar" src="${esc(photo)}" alt="${esc(name)}" loading="lazy">`
                : `<div class="avatar avatar-initials">${esc(initials(name))}</div>`}
        <h3>${esc(name)}</h3>
        ${m.group_role ? `<span class="tag">${esc(m.group_role)}</span>` : ""}
        ${!m.is_active ? `<span class="tag">Neaktīvs</span>` : ""}
        <p class="contact">
          ${isMember() && m.phone ? `<a href="tel:${esc(m.phone.replace(/\s/g, ""))}">📞 ${esc(m.phone)}</a><br>` : ""}
          ${isMember() && m.email ? `<a href="mailto:${esc(m.email)}">✉️ ${esc(m.email)}</a><br>` : ""}
          ${m.joined_on ? `<small>Kolektīvā kopš ${esc(fmtDate(m.joined_on))}</small>` : ""}
        </p>
        ${isMember() && m.notes ? `<p>${esc(m.notes)}</p>` : ""}
        ${adminButtons("members", m)}
      </article>`;
    }).join("")}</div>`
    : `<div class="card empty">Biedri nav atrasti.${isAdmin() ? " Pievieno pirmos ar pogu augšā." : ""}</div>`}`;
  bindAddButtons(view());
  bindAdminButtons(view(), findRow);
  $("#member-search").addEventListener("input", e => {
    state.ui.memberQ = e.target.value;
    const pos = e.target.selectionStart;
    renderMembers();
    const input = $("#member-search");
    input.focus(); input.setSelectionRange(pos, pos);
  });
}

/* ----- Profils ----- */
function renderProfile() {
  const p = state.profile;
  view().innerHTML = pageHead("Mans profils", "") + `
    <div class="home-grid">
      <div class="card">
        <h3>Informācija</h3>
        <p><b>E-pasts:</b> ${esc(state.user.email)}<br>
           <b>Loma:</b> ${esc(ROLE_LABELS[p.role] || p.role)}</p>
        <form id="profile-form">
          <label class="field"><span>Vārds un uzvārds</span>
            <input type="text" name="full_name" value="${esc(p.full_name || "")}"></label>
          <div class="form-error" id="profile-error"></div>
          <button class="btn btn-primary" type="submit">Saglabāt</button>
        </form>
      </div>
      <div class="card">
        <h3>Paroles maiņa</h3>
        <form id="password-form">
          <label class="field"><span>Jaunā parole</span>
            <input type="password" name="password" autocomplete="new-password" required minlength="8"></label>
          <label class="field"><span>Atkārtot paroli</span>
            <input type="password" name="password2" autocomplete="new-password" required minlength="8"></label>
          <div class="form-error" id="password-error"></div>
          <button class="btn btn-primary" type="submit">Mainīt paroli</button>
        </form>
      </div>
    </div>`;
  $("#profile-form").addEventListener("submit", async e => {
    e.preventDefault();
    const fullName = new FormData(e.target).get("full_name").toString().trim();
    const { error } = await sb.from("profiles")
      .update({ full_name: fullName }).eq("id", state.user.id);
    if (error) { $("#profile-error").textContent = error.message; return; }
    state.profile.full_name = fullName;
    toast("Profils saglabāts.");
    renderChrome();
  });
  $("#password-form").addEventListener("submit", async e => {
    e.preventDefault();
    const fd = new FormData(e.target);
    if (fd.get("password") !== fd.get("password2")) {
      $("#password-error").textContent = "Paroles nesakrīt."; return;
    }
    const { error } = await sb.auth.updateUser({ password: fd.get("password").toString() });
    if (error) { $("#password-error").textContent = error.message; return; }
    e.target.reset();
    toast("Parole nomainīta.");
  });
}

/* ----- Administrēšana ----- */
const ADMIN_TABS = [
  ["parskats", "Pārskats"], ["jaunumi", "Jaunumi"], ["pasakumi", "Pasākumi"],
  ["dejas", "Dejas"], ["jubilari", "Jubilāri"], ["albumi", "Albumi"], ["biedri", "Biedri"],
  ["lietotaji", "Lietotāji"], ["iestatijumi", "Iestatījumi"], ["vesture", "Darbību vēsture"],
];
function adminTable(rows, cols, entity) {
  if (!rows.length) return `<div class="card empty">Ierakstu nav.</div>`;
  return `<div class="table-wrap"><table><thead><tr>${cols.map(c => `<th>${esc(c[0])}</th>`).join("")}<th></th></tr></thead>
    <tbody>${rows.map(r => `<tr>${cols.map(c => `<td>${c[1](r)}</td>`).join("")}
      <td><div class="row-actions">
        <button class="btn btn-small" data-edit="${entity}:${r.id}">Rediģēt</button>
        <button class="btn btn-small btn-danger" data-del="${entity}:${r.id}">Dzēst</button>
      </div></td></tr>`).join("")}</tbody></table></div>`;
}
function renderAdmin() {
  if (!isAdmin()) { go("sakums"); return; }
  const tab = state.ui.adminTab;
  const d = state.data;
  let body = "";
  if (tab === "parskats") {
    body = `<div class="stat-row">
        ${[[d.news.length, "Jaunumi"], [d.events.length, "Pasākumi"],
           [d.birthdays.length, "Jubilāri"], [d.members.length, "Biedri"],
           [d.albums.length, "Albumi"], [d.profiles.length, "Lietotāji"]]
          .map(([n, l]) => `<div class="stat"><b>${n}</b><span>${l}</span></div>`).join("")}
      </div>
      <div class="card"><h3>Ātrās darbības</h3>
        <div class="card-actions">
          <button class="btn" data-add="news">+ Jaunums</button>
          <button class="btn" data-add="events">+ Pasākums</button>
          <button class="btn" data-add="birthdays">+ Jubilārs</button>
          <button class="btn" data-add="members">+ Biedrs</button>
          <button class="btn" data-add="albums">+ Albums</button>
        </div>
        <h3>Rezerves kopija un eksports</h3>
        <div class="card-actions">
          <button class="btn" id="export-json">Lejupielādēt visu datu kopiju (JSON)</button>
          <button class="btn" id="export-jubilari">Jubilāri (CSV)</button>
          <button class="btn" id="export-biedri">Biedri (CSV)</button>
        </div>
        <p class="att-counts">JSON kopijā ir jaunumi, pasākumi, jubilāri, biedri, albumi un paziņojumi.
        Fotogrāfijas glabājas Supabase Storage bucket „media”.</p>
      </div>`;
  } else if (tab === "jaunumi") {
    body = `<div class="toolbar">${addBtn("news", "+ Pievienot jaunumu")}</div>` +
      adminTable(d.news, [["Datums", r => esc(fmtDate(r.published_at))],
        ["Virsraksts", r => `<b>${esc(r.title)}</b>${r.is_important ? ` <span class="tag tag-important">Svarīgi</span>` : ""}`]], "news");
  } else if (tab === "pasakumi") {
    body = `<div class="toolbar">${addBtn("events", "+ Pievienot pasākumu")}</div>` +
      adminTable([...d.events].reverse(), [["Laiks", r => esc(fmtDateTime(r.starts_at))],
        ["Nosaukums", r => `<b>${esc(r.title)}</b>`],
        ["Veids", r => esc(EVENT_TYPES[r.event_type] || "")],
        ["Dalība", r => {
          const att = attendanceFor(r.id);
          return `✓ ${att.filter(a => a.status === "yes").length} · ✕ ${att.filter(a => a.status === "no").length} · ? ${att.filter(a => a.status === "maybe").length}`;
        }]], "events");
  } else if (tab === "jubilari") {
    body = `<div class="toolbar">${addBtn("birthdays", "+ Pievienot jubilāru")}</div>` +
      adminTable([...d.birthdays].sort((a, b) => a.month - b.month || a.day - b.day),
        [["Vārds", r => `<b>${esc(r.full_name)}</b>`],
         ["Svētki", r => r.kind === "vardadiena" ? "Vārda diena" : "Dzimšanas diena"],
         ["Datums", r => esc(fmtDayMonth(r.day, r.month))]], "birthdays");
  } else if (tab === "dejas") {
    body = addBtn("dances", "+ Pievienot deju") +
      adminTable(d.dances, [["Nosaukums", r => `<b>${esc(r.title)}</b>`],
        ["Horeogrāfs", r => esc(r.choreographer || "—")],
        ["Video", r => (r.video_path || r.video_url) ? "ir" : "—"]], "dances");
  } else if (tab === "albumi") {
    body = `<div class="toolbar">${addBtn("albums", "+ Izveidot albumu")}</div>` +
      adminTable(d.albums, [["Datums", r => r.event_date ? esc(fmtDate(r.event_date)) : "—"],
        ["Nosaukums", r => `<b>${esc(r.title)}</b>`],
        ["Foto", r => d.photos.filter(p => p.album_id === r.id).length]], "albums");
  } else if (tab === "biedri") {
    body = `<div class="toolbar">${addBtn("members", "+ Pievienot biedru")}</div>` +
      adminTable(d.members, [["Vārds", r => `<b>${esc(r.first_name)} ${esc(r.last_name)}</b>`],
        ["Loma", r => esc(r.group_role || "—")],
        ["Kontakti", r => [r.phone, r.email].filter(Boolean).map(esc).join("<br>") || "—"],
        ["Aktīvs", r => r.is_active ? "Jā" : "Nē"]], "members");
  } else if (tab === "lietotaji") {
    body = `
      <div class="notice"><h3>Jauna biedra uzaicināšana</h3>
        <p>1) Supabase panelī: <b>Authentication → Users → Invite user</b> — ievadi biedra e-pastu.<br>
        2) Kad biedrs būs izveidojis paroli un ielogojies, viņš parādīsies sarakstā zemāk ar lomu
        „Apmeklētājs” un saturu vēl neredzēs.<br>
        3) Šeit nomaini viņa lomu uz „Kolektīva biedrs” (vai „Administrators”).</p>
        <form id="invite-form" style="display:flex;gap:.6rem;flex-wrap:wrap">
          <input type="email" name="email" placeholder="biedra@epasts.lv" required style="flex:1;min-width:220px">
          <select name="role" style="width:auto">
            <option value="member">Kolektīva biedrs</option>
            <option value="admin">Administrators</option>
            <option value="visitor">Apmeklētājs</option>
          </select>
          <button class="btn btn-primary" type="submit">Reģistrēt uzaicinājumu</button>
        </form>
        <p class="att-counts">Uzaicinājuma reģistrēšana saglabā ierakstu un sagatavo e-pasta tekstu;
        pašu konta izveidi veic Supabase (drošības dēļ kontus no pārlūka izveidot nedrīkst).</p>
      </div>
      <div class="table-wrap"><table>
        <thead><tr><th>Lietotājs</th><th>E-pasts</th><th>Loma</th><th>Aktīvs</th><th></th></tr></thead>
        <tbody>${d.profiles.map(p => `<tr>
          <td><b>${esc(p.full_name || "—")}</b>${p.id === state.user.id ? ` <span class="tag">Tu</span>` : ""}</td>
          <td>${esc(p.email || "")}</td>
          <td><select data-role="${p.id}" style="width:auto" ${p.id === state.user.id ? "disabled" : ""}>
            ${Object.entries(ROLE_LABELS).map(([val, lab]) =>
              `<option value="${val}" ${p.role === val ? "selected" : ""}>${lab}</option>`).join("")}
          </select></td>
          <td><input type="checkbox" data-active="${p.id}" ${p.is_active ? "checked" : ""}
            ${p.id === state.user.id ? "disabled" : ""} style="width:19px;height:19px"></td>
          <td><div class="row-actions">${p.id !== state.user.id
            ? `<button class="btn btn-small btn-danger" data-del-user="${p.id}">Dzēst profilu</button>` : ""}</div></td>
        </tr>`).join("")}</tbody></table></div>
      ${d.invitations.length ? `<div class="section-title"><h2>Uzaicinājumi</h2></div>
        <div class="table-wrap"><table><thead><tr><th>E-pasts</th><th>Loma</th><th>Datums</th></tr></thead>
        <tbody>${d.invitations.map(i => `<tr><td>${esc(i.email)}</td>
          <td>${esc(ROLE_LABELS[i.role] || i.role)}</td><td>${esc(fmtDate(i.created_at))}</td></tr>`).join("")}
        </tbody></table></div>` : ""}`;
  } else if (tab === "iestatijumi") {
    const site = d.settings.site || {};
    body = `<div class="card"><h3>Sākumlapas sveiciens</h3>
      <form id="settings-form">
        <label class="field"><span>Virsraksts</span>
          <input type="text" name="welcome_title" value="${esc(site.welcome_title || "")}"></label>
        <label class="field"><span>Teksts</span>
          <textarea name="welcome_text">${esc(site.welcome_text || "")}</textarea></label>
        <button class="btn btn-primary" type="submit">Saglabāt iestatījumus</button>
      </form></div>
      <div class="card"><h3>Sistēmas informācija</h3>
        <p>Datubāze un autentifikācija: Supabase<br>
        Fotogrāfiju krātuve: Supabase Storage (privāts bucket „media”)<br>
        Lapas adrese: ${esc(location.origin + location.pathname)}</p>
        <p class="att-counts">Konfigurācija: <code>assets/config.js</code> · Uzstādīšanas instrukcija:
        <code>docs/UZSTADISANA.md</code></p></div>`;
  } else if (tab === "vesture") {
    body = d.audit.length ? `<div class="table-wrap"><table>
      <thead><tr><th>Laiks</th><th>Lietotājs</th><th>Darbība</th><th>Sadaļa</th><th>Ieraksts</th></tr></thead>
      <tbody>${d.audit.map(a => {
        const actor = d.profiles.find(p => p.id === a.actor_id);
        return `<tr><td>${esc(fmtDateTime(a.created_at))}</td>
          <td>${esc(actor?.full_name || actor?.email || "—")}</td>
          <td>${{create:"Pievienoja",update:"Rediģēja",delete:"Dzēsa"}[a.action] || esc(a.action)}</td>
          <td>${esc(a.entity)}</td><td>${esc(a.details?.title || a.entity_id || "")}</td></tr>`;
      }).join("")}</tbody></table></div>`
      : `<div class="card empty">Darbību vēsture vēl ir tukša.</div>`;
  }
  view().innerHTML = pageHead("Administrēšana", "Saturu var mainīt tikai administratori — tiesības pārbauda datubāze") + `
    <div class="admin-tabs">${ADMIN_TABS.map(([val, lab]) =>
      `<button data-atab="${val}" class="${tab === val ? "active" : ""}">${lab}</button>`).join("")}</div>
    ${body}`;
  $$("[data-atab]", view()).forEach(b => b.addEventListener("click", () => {
    state.ui.adminTab = b.dataset.atab; renderAdmin();
  }));
  bindAddButtons(view());
  bindAdminButtons(view(), findRow);
  if (tab === "parskats") {
    $("#export-json").addEventListener("click", () => {
      const { news, events, attendance, birthdays, members, albums, photos, notifications } = state.data;
      downloadFile(`vpdk-aija-rezerves-kopija-${new Date().toISOString().slice(0, 10)}.json`,
        JSON.stringify({ exported_at: new Date().toISOString(), news, events, attendance,
          birthdays, members, albums, album_photos: photos, notifications }, null, 2));
      toast("Rezerves kopija lejupielādēta.");
    });
    $("#export-jubilari").addEventListener("click", () => {
      const rows = [["Vārds", "Svētki", "Diena", "Mēnesis", "Dzimšanas gads"],
        ...state.data.birthdays.map(b => [b.full_name,
          b.kind === "vardadiena" ? "Vārda diena" : "Dzimšanas diena", b.day, b.month, b.birth_year || ""])];
      downloadFile("jubilari.csv", "﻿" + rows.map(r => r.map(csvCell).join(";")).join("\n"), "text/csv");
    });
    $("#export-biedri").addEventListener("click", () => {
      const rows = [["Vārds", "Uzvārds", "Loma", "Telefons", "E-pasts", "Pievienojās"],
        ...state.data.members.map(m => [m.first_name, m.last_name, m.group_role, m.phone, m.email, m.joined_on || ""])];
      downloadFile("biedri.csv", "﻿" + rows.map(r => r.map(csvCell).join(";")).join("\n"), "text/csv");
    });
  }
  if (tab === "lietotaji") {
    $("#invite-form").addEventListener("submit", async e => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const email = fd.get("email").toString().trim();
      const role = fd.get("role").toString();
      const { error } = await sb.from("invitations")
        .insert({ email, role, created_by: state.user.id });
      if (error) { toast(error.message, true); return; }
      await audit("create", "invitations", null, { title: email });
      const subject = encodeURIComponent("VPDK Aija kolektīva portāls");
      const text = encodeURIComponent(
        `Sveiks!\n\nTev ir izveidota piekļuve VPDK Aija kolektīva portālam: ${location.origin}${location.pathname}\n` +
        `Atsevišķā e-pastā no Supabase saņemsi uzaicinājumu izveidot paroli. ` +
        `Pēc pirmās ielogošanās administrators piešķirs tev biedra tiesības.\n`);
      window.open(`mailto:${email}?subject=${subject}&body=${text}`, "_self");
      toast("Uzaicinājums reģistrēts. Neaizmirsti nosūtīt arī Supabase uzaicinājumu!");
      await loadData(); renderAdmin();
    });
    $$("[data-role]", view()).forEach(sel => sel.addEventListener("change", async () => {
      const { error } = await sb.from("profiles")
        .update({ role: sel.value }).eq("id", sel.dataset.role);
      if (error) { toast(error.message, true); return; }
      await audit("update", "profiles", sel.dataset.role, { title: "loma: " + sel.value });
      toast("Loma nomainīta.");
      await loadData(); renderAdmin();
    }));
    $$("[data-active]", view()).forEach(chk => chk.addEventListener("change", async () => {
      const { error } = await sb.from("profiles")
        .update({ is_active: chk.checked }).eq("id", chk.dataset.active);
      if (error) { toast(error.message, true); chk.checked = !chk.checked; return; }
      await audit("update", "profiles", chk.dataset.active,
        { title: chk.checked ? "aktivizēts" : "deaktivizēts" });
      toast(chk.checked ? "Lietotājs aktivizēts." : "Lietotājs deaktivizēts.");
      await loadData();
    }));
    $$("[data-del-user]", view()).forEach(b => b.addEventListener("click", async () => {
      const p = state.data.profiles.find(x => x.id === b.dataset.delUser);
      if (!await confirmModal("Dzēst lietotāja profilu?",
        `Profils „${p.full_name || p.email}” tiks dzēsts. Lai pilnībā dzēstu arī kontu, ` +
        `tas jāizdzēš Supabase panelī (Authentication → Users).`)) return;
      const { error } = await sb.from("profiles").delete().eq("id", p.id);
      if (error) { toast(error.message, true); return; }
      await audit("delete", "profiles", p.id, { title: p.email });
      toast("Profils dzēsts.");
      await loadData(); renderAdmin();
    }));
  }
  if (tab === "iestatijumi") {
    $("#settings-form").addEventListener("submit", async e => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const value = { welcome_title: fd.get("welcome_title").toString().trim(),
                      welcome_text: fd.get("welcome_text").toString().trim() };
      const { error } = await sb.from("settings")
        .upsert({ key: "site", value, updated_at: new Date().toISOString() });
      if (error) { toast(error.message, true); return; }
      await audit("update", "settings", "site", {});
      toast("Iestatījumi saglabāti.");
      await loadData();
    });
  }
}

/* ----- Paziņojumi ----- */
function hideNotifications() { $("#notif-panel")?.remove(); }
async function toggleNotifications() {
  if ($("#notif-panel")) { hideNotifications(); return; }
  const panel = document.createElement("div");
  panel.className = "notif-panel";
  panel.id = "notif-panel";
  const items = state.data.notifications;
  panel.innerHTML = `<h3>Paziņojumi</h3>` + (items.length ? items.map(n => {
    const unread = !state.data.reads.some(r => r.notification_id === n.id);
    return `<button class="notif-item ${unread ? "unread" : ""}" data-notif="${n.id}" data-page="${esc(n.link_page || "sakums")}">
      ${esc(n.title)}<small>${esc(fmtDateTime(n.created_at))}${n.body ? " · " + esc(n.body) : ""}</small></button>`;
  }).join("") : `<p class="empty">Paziņojumu nav.</p>`) +
    (items.length ? `<p style="text-align:center"><button class="btn btn-small" id="notif-read-all">Atzīmēt visus kā izlasītus</button></p>` : "");
  document.body.appendChild(panel);
  $$("[data-notif]", panel).forEach(b => b.addEventListener("click", async () => {
    await markNotificationsRead([b.dataset.notif]);
    hideNotifications();
    go(b.dataset.page || "sakums");
  }));
  $("#notif-read-all", panel)?.addEventListener("click", async () => {
    await markNotificationsRead(items.map(n => n.id));
    hideNotifications();
    renderChrome();
  });
  setTimeout(() => document.addEventListener("click", function outside(e) {
    if (!panel.contains(e.target) && e.target.id !== "bell" && !e.target.closest("#bell")) {
      hideNotifications();
      document.removeEventListener("click", outside);
    }
  }), 0);
}
async function markNotificationsRead(ids) {
  const rows = ids
    .filter(id => !state.data.reads.some(r => r.notification_id === id))
    .map(id => ({ notification_id: id, user_id: state.user.id }));
  if (!rows.length) return;
  const { error } = await sb.from("notification_reads").insert(rows);
  if (!error) {
    state.data.reads.push(...rows);
    renderChrome();
  }
}

/* ----- Globālā meklēšana ----- */
function setupGlobalSearch() {
  const input = $("#global-search"), box = $("#search-results");
  input.addEventListener("input", () => {
    const q = input.value.trim().toLowerCase();
    if (q.length < 2) { box.hidden = true; return; }
    const d = state.data;
    const results = [
      ...d.news.filter(n => (n.title + " " + (n.body || "")).toLowerCase().includes(q))
        .map(n => ({ kind: "Jaunums", label: n.title, page: "aktuals", id: n.id, type: "news" })),
      ...d.events.filter(e => (e.title + " " + (e.location || "")).toLowerCase().includes(q))
        .map(e => ({ kind: "Pasākums", label: `${e.title} (${fmtDate(e.starts_at)})`, page: "pasakumi", id: e.id, type: "events" })),
      ...d.birthdays.filter(b => b.full_name.toLowerCase().includes(q))
        .map(b => ({ kind: "Jubilārs", label: `${b.full_name} — ${fmtDayMonth(b.day, b.month)}`, page: "jubilari" })),
      ...d.members.filter(m => `${m.first_name} ${m.last_name}`.toLowerCase().includes(q))
        .map(m => ({ kind: "Biedrs", label: `${m.first_name} ${m.last_name}`, page: "biedri" })),
      ...d.albums.filter(a => a.title.toLowerCase().includes(q))
        .map(a => ({ kind: "Albums", label: a.title, page: "albumi", id: a.id, type: "albums" })),
      ...state.data.dances.filter(d => d.title.toLowerCase().includes(q))
        .map(d => ({ kind: "Deja", label: d.title, page: "dejas" })),
    ].slice(0, 12);
    box.innerHTML = results.length
      ? results.map((r, i) => `<button data-sr="${i}"><span class="sr-kind">${esc(r.kind)}</span><span>${esc(r.label)}</span></button>`).join("")
      : `<div class="sr-empty">Nekas nav atrasts.</div>`;
    box.hidden = false;
    $$("[data-sr]", box).forEach(b => b.addEventListener("click", () => {
      const r = results[Number(b.dataset.sr)];
      box.hidden = true; input.value = "";
      if (r.type === "albums") state.ui.albumId = r.id;
      go(r.page);
      if (r.type === "news") setTimeout(() => openNewsDetail(r.id), 50);
      if (r.type === "events") setTimeout(() => openEventDetail(r.id), 50);
    }));
  });
  input.addEventListener("blur", () => setTimeout(() => { box.hidden = true; }, 200));
}

/* ----- Pieteikšanās un sākotnējā uzstādīšana ----- */
function renderSetup() {
  const page = state.page;
  if (page === "jubilari") return renderJubilari(SEED_BIRTHDAYS);
  if (page === "aktuals" || page === "pasakumi" || page === "albumi" || page === "biedri") {
    const info = {
      aktuals: ["Aktuāli", "Kolektīva jaunumi un svarīgākā informācija",
        "Jaunumi šeit parādīsies, tiklīdz administrators tos publicēs."],
      pasakumi: ["Pasākumi", "Mēģinājumi, koncerti, skates un kopīgi notikumi",
        "Pasākumu kalendārs šeit parādīsies, tiklīdz administrators pievienos pirmos pasākumus."],
      albumi: ["Albumi", "Fotogrāfijas no koncertiem, skatēm un kolektīva pasākumiem",
        "Fotoalbumi šeit parādīsies, tiklīdz administrators augšupielādēs pirmās fotogrāfijas."],
      biedri: ["Kolektīva biedri", "Kolektīva biedru saraksts",
        "Biedru saraksts šeit parādīsies, tiklīdz administrators to pievienos."],
    }[page];
    view().innerHTML = pageHead(info[0], info[1]) +
      `<div class="card empty">${info[2]}</div>`;
    return;
  }
  view().innerHTML = `
    <div class="welcome">
      <h2>Sveicināti, dejotāji!</h2>
      <p>Viss svarīgais kolektīvam vienuviet.</p>
    </div>
    ${quickHtml()}
    <div class="notice">
      <h3>Atlicis viens solis — pieslēgt Supabase</h3>
      <p>Lapa un visas sadaļas ir gatavas. Lai biedri varētu ielogoties un
      administrators pievienot jaunumus, pasākumus un bildes, jāizveido bezmaksas
      Supabase projekts pēc instrukcijas <code>docs/UZSTADISANA.md</code> repozitorijā
      un jāieraksta tā adrese failā <code>assets/config.js</code>.
      Jubilāru saraksts jau ir pieejams sadaļā <a href="#/jubilari">Jubilāri</a>.</p>
    </div>`;
}
function renderLogin() {
  view().innerHTML = `
    <div class="auth-wrap"><div class="card">
      <div class="eyebrow" style="text-transform:uppercase;letter-spacing:.18em;font-size:.74rem;color:var(--gold);font-weight:750">
        VPDK Aija · Kolektīva portāls</div>
      <h1>Ielogoties</h1>
      <p class="modal-sub">Saturu skatīties var bez ielogošanās. Ielogošanās paredzēta
      administratoram, kurš pievieno un labo informāciju.</p>
      <form id="login-form">
        <label class="field"><span>E-pasts</span>
          <input type="email" name="email" autocomplete="username" required placeholder="vards@epasts.lv"></label>
        <label class="field"><span>Parole</span>
          <input type="password" name="password" autocomplete="current-password" required placeholder="Parole"></label>
        <div class="form-error" id="login-error"></div>
        <button class="btn btn-primary" type="submit" id="login-submit" style="width:100%">Ielogoties</button>
      </form>
      <div class="auth-links">
        <button class="link-btn" id="forgot">Aizmirsu paroli</button>
      </div>
    </div></div>`;
  $("#login-form").addEventListener("submit", async e => {
    e.preventDefault();
    const fd = new FormData(e.target);
    const btn = $("#login-submit");
    btn.disabled = true; btn.textContent = "Ielogojas…";
    const { error } = await sb.auth.signInWithPassword({
      email: fd.get("email").toString().trim(),
      password: fd.get("password").toString(),
    });
    if (error) {
      $("#login-error").textContent =
        "Neizdevās ielogoties. Pārbaudi e-pastu un paroli.";
      btn.disabled = false; btn.textContent = "Ielogoties";
    }
    // Veiksmīgas ielogošanās gadījumā skatu pārslēdz onAuthStateChange.
  });
  $("#forgot").addEventListener("click", async () => {
    const email = prompt("Ievadi savu e-pastu paroles atjaunošanai:");
    if (!email) return;
    const { error } = await sb.auth.resetPasswordForEmail(email.trim(), {
      redirectTo: location.origin + location.pathname,
    });
    toast(error ? "Neizdevās nosūtīt: " + error.message
                : "Paroles atjaunošanas saite nosūtīta uz e-pastu.", !!error);
  });
}
function renderRecovery() {
  view().innerHTML = `
    <div class="auth-wrap"><div class="card">
      <h1>Jauna parole</h1>
      <p class="modal-sub">Ievadi jaunu paroli savam kontam.</p>
      <form id="recovery-form">
        <label class="field"><span>Jaunā parole</span>
          <input type="password" name="password" autocomplete="new-password" required minlength="8"></label>
        <label class="field"><span>Atkārtot paroli</span>
          <input type="password" name="password2" autocomplete="new-password" required minlength="8"></label>
        <div class="form-error" id="recovery-error"></div>
        <button class="btn btn-primary" type="submit" style="width:100%">Saglabāt paroli</button>
      </form>
    </div></div>`;
  $("#recovery-form").addEventListener("submit", async e => {
    e.preventDefault();
    const fd = new FormData(e.target);
    if (fd.get("password") !== fd.get("password2")) {
      $("#recovery-error").textContent = "Paroles nesakrīt."; return;
    }
    const { error } = await sb.auth.updateUser({ password: fd.get("password").toString() });
    if (error) { $("#recovery-error").textContent = error.message; return; }
    state.recovery = false;
    toast("Parole nomainīta. Esi ielogojies.");
    await refreshSession();
  });
}
function renderWaitingApproval() {
  const p = state.profile;
  view().innerHTML = `
    <div class="auth-wrap"><div class="card">
      <h1>${p && !p.is_active ? "Konts ir deaktivizēts" : "Gaidām administratora apstiprinājumu"}</h1>
      <p class="modal-sub">${p && !p.is_active
        ? "Tavs konts pašlaik ir deaktivizēts. Sazinies ar kolektīva administratoru."
        : "Tu esi ielogojies, bet administrators tev vēl nav piešķīris biedra tiesības. " +
          "Kad tas būs izdarīts, šeit parādīsies jaunumi, pasākumi, jubilāri un albumi."}</p>
      <p><b>E-pasts:</b> ${esc(state.user.email)}</p>
      <form id="waiting-name-form">
        <label class="field"><span>Tavs vārds un uzvārds (palīdzēs administratoram tevi atpazīt)</span>
          <input type="text" name="full_name" value="${esc(p?.full_name || "")}"></label>
        <button class="btn btn-primary" type="submit">Saglabāt vārdu</button>
        <button class="btn" type="button" id="waiting-reload">Pārbaudīt vēlreiz</button>
      </form>
    </div></div>`;
  $("#waiting-name-form").addEventListener("submit", async e => {
    e.preventDefault();
    const fullName = new FormData(e.target).get("full_name").toString().trim();
    const { error } = await sb.from("profiles")
      .update({ full_name: fullName }).eq("id", state.user.id);
    toast(error ? error.message : "Vārds saglabāts.", !!error);
    if (!error) state.profile.full_name = fullName;
  });
  $("#waiting-reload").addEventListener("click", refreshSession);
}

/* ----- Galvenais renderētājs ----- */
function render() {
  state.page = currentPageFromHash();
  renderChrome();
  if (!CONFIGURED || !sb) return renderSetup();
  if (state.recovery) return renderRecovery();
  if (!state.user && (state.page === "profils" || state.page === "admin"))
    return renderLogin();
  if (state.user && !isMember() && (state.page === "profils" || state.page === "admin"))
    return renderWaitingApproval();
  renderNav();
  const pages = { sakums: renderHome, aktuals: renderNews, pasakumi: renderEvents,
    dejas: renderDances, jubilari: () => renderJubilari(), albumi: renderAlbums, biedri: renderMembers,
    profils: renderProfile, admin: renderAdmin };
  (pages[state.page] || renderHome)();
  document.title = ({ sakums: "Sākums", aktuals: "Aktuāli", pasakumi: "Pasākumi",
    jubilari: "Jubilāri", albumi: "Albumi", biedri: "Biedri", profils: "Mans profils",
    admin: "Administrēšana" }[state.page] || "Sākums") + " | VPDK Aija";
}
async function refreshSession() {
  if (!sb) { render(); return; }
  const { data } = await sb.auth.getSession();
  state.user = data.session?.user || null;
  state.profile = null;
  if (state.user) {
    const { data: profile } = await sb.from("profiles")
      .select("*").eq("id", state.user.id).single();
    state.profile = profile || { role: "visitor", is_active: true, full_name: "" };
  }
  await loadData();
  render();
}

/* ----- Inicializācija ----- */
function init() {
  $("#footer-date").textContent =
    new Date().toLocaleDateString("lv-LV", { day: "numeric", month: "long", year: "numeric" });
  $("#theme-toggle").addEventListener("click", () => {
    const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    try { localStorage.setItem("vpdk-theme", next); } catch (e) {}
  });
  $("#login-open").addEventListener("click", () => {
    if (!CONFIGURED || !sb) {
      const m = openModal(`
        <div class="modal-head"><h2>Ielogoties</h2>
          <button class="close-x" data-x aria-label="Aizvērt">×</button></div>
        <p class="modal-sub">Ielogošanās būs pieejama, tiklīdz būs pieslēgts Supabase
        projekts (skat. <code>docs/UZSTADISANA.md</code> repozitorijā). Tikmēr vari
        apskatīt sadaļas augšējā izvēlnē — jubilāru saraksts jau darbojas.</p>
        <div class="modal-foot"><span class="right">
          <button class="btn btn-primary" data-x>Sapratu</button></span></div>`);
      $$("[data-x]", m).forEach(b => b.addEventListener("click", closeModal));
      return;
    }
    if (currentPageFromHash() === "profils") render();
    else location.hash = "#/profils";
  });
  $("#logout").addEventListener("click", async () => {
    if (sb) await sb.auth.signOut();
    state.user = null; state.profile = null;
    state.data.profiles = []; state.data.invitations = []; state.data.audit = [];
    state.data.notifications = []; state.data.reads = []; state.data.attendance = [];
    location.hash = "#/sakums";
    await loadData();
    render();
  });
  $("#bell").addEventListener("click", toggleNotifications);
  setupGlobalSearch();
  window.addEventListener("hashchange", () => {
    if (state.page !== "albumi") state.ui.albumId = null;
    render();
  });
  if (sb) {
    sb.auth.onAuthStateChange(async (event, session) => {
      if (event === "PASSWORD_RECOVERY") {
        state.recovery = true;
        state.user = session?.user || state.user;
        render();
        return;
      }
      if (event === "SIGNED_IN" || event === "SIGNED_OUT" || event === "TOKEN_REFRESHED") {
        const newId = session?.user?.id || null;
        if (newId !== state.user?.id || event === "SIGNED_OUT") await refreshSession();
      }
    });
  }
  refreshSession();
}
document.addEventListener("DOMContentLoaded", init);
