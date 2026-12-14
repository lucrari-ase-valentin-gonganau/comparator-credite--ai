// Panoul /admin: JavaScript simplu + componente Bootstrap (window.bootstrap din bootstrap.bundle).

const API = "/api/admin";

// ---------- Utilitare ----------

const $ = (sel) => document.querySelector(sel);

const esc = (v) =>
  String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

/** Text pe mai multe randuri -> HTML sigur cu <br>. */
const multiline = (v) => esc(v).replace(/\n/g, "<br>");

async function api(path, options = {}) {
  const res = await fetch(API + path, {
    headers: { "Content-Type": "application/json" },
    ...options,
    body: options.body ? JSON.stringify(options.body) : undefined,
  });
  // Sesiune expirata -> inapoi la pagina de login.
  if (res.status === 401) {
    location.href = "/admin";
    throw new Error("Neautentificat");
  }
  const isJson = res.headers.get("content-type")?.includes("json");
  const data = isJson ? await res.json() : await res.text();
  if (!res.ok) throw new Error(data?.eroare ?? `Eroare ${res.status}`);
  return data;
}

const toastEl = $("#toast");
const toastBs = bootstrap.Toast.getOrCreateInstance(toastEl, { delay: 2500 });

function toast(text, err = false) {
  toastEl.querySelector(".toast-body").textContent = text;
  toastEl.className = `toast align-items-center border-0 ${err ? "text-bg-danger" : "text-bg-success"}`;
  toastBs.show();
}

const lei = (n) => (n == null ? "–" : `${Number(n).toLocaleString("ro-RO")} lei`);

const BADGE = {
  faq: "text-bg-info",
  regula: "text-bg-warning",
  intrebare: "text-bg-success",
  trimis: "text-bg-success",
  simulat: "text-bg-warning",
  eroare: "text-bg-danger",
};
const badge = (v) => `<span class="badge ${BADGE[v] ?? "text-bg-secondary"}">${esc(v)}</span>`;

const btnSterge = (attr) => `<button class="btn btn-outline-danger btn-sm" ${attr}>Sterge</button>`;
const randGol = (cols, text) => `<tr><td colspan="${cols}" class="text-body-secondary">${text}</td></tr>`;

$("#logout").onclick = async () => {
  await fetch(`${API}/logout`, { method: "POST" });
  location.href = "/admin";
};

// ---------- Tab-uri (Bootstrap) ----------

const loaders = {};
document.querySelectorAll('[data-bs-toggle="tab"]').forEach((btn) =>
  btn.addEventListener("shown.bs.tab", () => loaders[btn.dataset.tab]?.()),
);

// ---------- Formulare generice ----------

/** Construieste un formular Bootstrap dintr-o lista de campuri. */
function renderForm(form, fields, { onSubmit, onCancel }) {
  form.innerHTML =
    '<h6 class="form-titlu mb-3"></h6>' +
    fields
      .map((f) => {
        const id = `${form.id}-${f.name}`;
        if (f.type === "checkbox") {
          return `<div class="form-check mb-3">
            <input class="form-check-input" type="checkbox" id="${id}" name="${f.name}" checked />
            <label class="form-check-label" for="${id}">${esc(f.label)}</label></div>`;
        }
        const attrs = `id="${id}" name="${f.name}" ${f.required ? "required" : ""} placeholder="${esc(f.placeholder ?? "")}"`;
        let input;
        if (f.type === "select") {
          input = `<select class="form-select" ${attrs}>${f.options.map((o) => `<option value="${o}">${o}</option>`).join("")}</select>`;
        } else if (f.type === "textarea") {
          input = `<textarea class="form-control" rows="${f.rows ?? 3}" ${attrs}></textarea>`;
        } else {
          input = `<input class="form-control" type="${f.type ?? "text"}" step="any" ${attrs} />`;
        }
        return `<div class="mb-3"><label class="form-label fw-semibold" for="${id}">${esc(f.label)}</label>${input}</div>`;
      })
      .join("") +
    `<div class="d-flex gap-2">
       <button class="btn btn-primary" type="submit">Salveaza</button>
       ${onCancel ? '<button class="btn btn-outline-secondary" type="button" data-cancel>Anuleaza</button>' : ""}
     </div>`;

  form.onsubmit = async (e) => {
    e.preventDefault();
    const data = {};
    for (const f of fields) {
      const el = form.elements[f.name];
      data[f.name] = f.type === "checkbox" ? (el.checked ? 1 : 0) : el.value;
    }
    try {
      await onSubmit(data);
    } catch (err) {
      toast(err.message, true);
    }
  };
  form.querySelector("[data-cancel]")?.addEventListener("click", onCancel);
}

function fillForm(form, fields, values) {
  for (const f of fields) {
    const el = form.elements[f.name];
    if (f.type === "checkbox") el.checked = values ? Boolean(values[f.name]) : true;
    else el.value = values?.[f.name] ?? f.default ?? (f.type === "select" ? f.options[0] : "");
  }
}

/** Sectiune CRUD: tabel + formular de adaugare/editare (click pe un rand = editare). */
function crud({ endpoint, table, form, fields, columns, title, filter }) {
  let items = [];
  let editId = null;

  const setMode = (item) => {
    editId = item?.id ?? null;
    form.querySelector(".form-titlu").textContent = editId ? `Editeaza ${title} #${editId}` : `Adauga ${title}`;
    fillForm(form, fields, item);
    table.querySelectorAll("tr[data-id]").forEach((tr) => tr.classList.toggle("table-active", Number(tr.dataset.id) === editId));
  };

  renderForm(form, fields, {
    onCancel: () => setMode(null),
    onSubmit: async (data) => {
      if (editId) await api(`${endpoint}/${editId}`, { method: "PUT", body: data });
      else await api(endpoint, { method: "POST", body: data });
      toast("Salvat");
      setMode(null);
      await load();
    },
  });
  setMode(null);

  function render() {
    const visible = filter ? items.filter(filter) : items;
    table.innerHTML =
      `<thead class="table-light sticky-top"><tr>${columns.map((c) => `<th>${esc(c.label)}</th>`).join("")}<th></th></tr></thead><tbody>` +
      (visible
        .map(
          (it) => `<tr role="button" data-id="${it.id}" class="${it.id === editId ? "table-active" : ""} ${it.activ === 0 ? "opacity-50" : ""}">
            ${columns.map((c) => `<td class="${c.wrap ? "small" : ""}">${c.render ? c.render(it) : multiline(it[c.key])}</td>`).join("")}
            <td>${btnSterge(`data-del="${it.id}"`)}</td>
          </tr>`,
        )
        .join("") || randGol(columns.length + 1, "Nicio inregistrare.")) +
      "</tbody>";
  }

  table.onclick = async (e) => {
    const delId = e.target.dataset?.del;
    if (delId) {
      if (!confirm("Stergi inregistrarea?")) return;
      await api(`${endpoint}/${delId}`, { method: "DELETE" });
      toast("Sters");
      if (Number(delId) === editId) setMode(null);
      return load();
    }
    const row = e.target.closest("tr[data-id]");
    if (row) setMode(items.find((i) => i.id === Number(row.dataset.id)));
  };

  async function load() {
    items = await api(endpoint);
    render();
  }

  return { load, render };
}

// ---------- Context general (setari) ----------

const CAMPURI_SETARI = [
  { name: "nume_asistent", label: "Numele asistentului" },
  { name: "companie", label: "Compania" },
  { name: "departament", label: "Departamentul / activitatea" },
  { name: "mesaj_bun_venit", label: "Mesaj de bun venit (inceputul conversatiei)", type: "textarea", rows: 8 },
  { name: "mesaj_la_revedere", label: "Mesaj de la revedere (sfarsitul conversatiei)", type: "textarea" },
  { name: "context_general", label: "Context general / personalitate (prompt)", type: "textarea", rows: 5 },
];

loaders.context = async () => {
  const form = $("#form-setari");
  renderForm(form, CAMPURI_SETARI, {
    onSubmit: async (data) => {
      await api("/setari", { method: "PUT", body: data });
      toast("Context salvat");
    },
  });
  form.querySelector(".form-titlu").remove();
  fillForm(form, CAMPURI_SETARI, await api("/setari"));
};

// ---------- Cunostinte ----------

const cunostinte = crud({
  endpoint: "/cunostinte",
  title: "intrare",
  table: $("#tabel-cunostinte"),
  form: $("#form-cunostinte"),
  fields: [
    { name: "tip", label: "Tip", type: "select", options: ["faq", "regula", "intrebare"] },
    { name: "categorie", label: "Categorie", placeholder: "ex. comparare, eligibilitate, documente", default: "general" },
    { name: "intrebare", label: "Intrebare (FAQ / intrebare pentru client)", type: "textarea" },
    { name: "raspuns", label: "Raspuns potential / actiune (FAQ / regula)", type: "textarea" },
    { name: "conditie", label: "Conditie (cand se aplica)", type: "textarea", placeholder: "ex. Clientul a spus venitul lunar" },
    { name: "prioritate", label: "Prioritate (mai mare = mai important)", type: "number", default: 0 },
    { name: "activ", label: "Activ", type: "checkbox" },
  ],
  columns: [
    { label: "Tip", render: (c) => badge(c.tip) },
    { label: "Categorie", key: "categorie" },
    { label: "Intrebare", key: "intrebare", wrap: true },
    { label: "Raspuns / actiune", key: "raspuns", wrap: true },
    { label: "Conditie", key: "conditie", wrap: true },
    { label: "Prio", key: "prioritate" },
  ],
  filter: (c) => {
    const tip = $("#filtru-tip").value;
    const q = $("#filtru-text").value.toLowerCase();
    return (!tip || c.tip === tip) && (!q || `${c.intrebare} ${c.raspuns} ${c.conditie} ${c.categorie}`.toLowerCase().includes(q));
  },
});
$("#filtru-tip").onchange = () => cunostinte.render();
$("#filtru-text").oninput = () => cunostinte.render();
loaders.cunostinte = cunostinte.load;

// ---------- Oferte ----------

const oferte = crud({
  endpoint: "/oferte",
  title: "oferta",
  table: $("#tabel-oferte"),
  form: $("#form-oferte"),
  fields: [
    { name: "banca", label: "Banca", required: true },
    { name: "produs", label: "Produs", required: true },
    { name: "tip", label: "Tip credit", type: "select", options: ["personal", "ipotecar", "auto", "refinantare"] },
    { name: "dobanda_anuala", label: "Dobanda anuala (%)", type: "number", required: true },
    { name: "tip_dobanda", label: "Tip dobanda", type: "select", options: ["fixa", "variabila"] },
    { name: "dae", label: "DAE (%)", type: "number", required: true },
    { name: "comision_analiza", label: "Comision analiza (lei)", type: "number", default: 0 },
    { name: "comision_administrare", label: "Comision administrare lunar (lei)", type: "number", default: 0 },
    { name: "suma_min", label: "Suma minima (lei)", type: "number", required: true },
    { name: "suma_max", label: "Suma maxima (lei)", type: "number", required: true },
    { name: "perioada_min_luni", label: "Perioada minima (luni)", type: "number", required: true },
    { name: "perioada_max_luni", label: "Perioada maxima (luni)", type: "number", required: true },
    { name: "venit_minim", label: "Venit minim (lei)", type: "number", default: 0 },
    { name: "observatii", label: "Observatii", type: "textarea" },
    { name: "activ", label: "Activa", type: "checkbox" },
  ],
  columns: [
    { label: "Banca", key: "banca" },
    { label: "Produs", key: "produs" },
    { label: "Tip", render: (o) => badge(o.tip) },
    { label: "Dobanda", render: (o) => `${o.dobanda_anuala}% ${esc(o.tip_dobanda)}` },
    { label: "DAE", render: (o) => `${o.dae}%` },
    { label: "Suma", render: (o) => `${lei(o.suma_min)} – ${lei(o.suma_max)}` },
    { label: "Perioada", render: (o) => `${o.perioada_min_luni}–${o.perioada_max_luni} luni` },
  ],
});
loaders.oferte = oferte.load;

// ---------- Clienti ----------

loaders.clienti = async () => {
  const rows = await api("/clienti");
  const table = $("#tabel-clienti");
  table.innerHTML =
    '<thead class="table-light"><tr><th>#</th><th>Nume</th><th>Email</th><th>Telefon</th><th>Tip</th><th>Suma</th><th>Perioada</th><th>Venit</th><th>Note</th><th>Data</th><th></th></tr></thead><tbody>' +
    (rows
      .map(
        (c) => `<tr><td>${c.id}</td><td>${esc(c.nume)}</td><td>${esc(c.email)}</td><td>${esc(c.telefon)}</td>
          <td>${c.tip_credit ? badge(c.tip_credit) : "–"}</td><td>${lei(c.suma_dorita)}</td><td>${c.perioada_luni ?? "–"}</td><td>${lei(c.venit_lunar)}</td>
          <td class="small">${multiline(c.note)}</td><td class="small">${esc(c.creat_la)}</td>
          <td>${btnSterge(`data-del="${c.id}"`)}</td></tr>`,
      )
      .join("") || randGol(11, "Niciun client inca.")) +
    "</tbody>";
  table.onclick = async (e) => {
    const id = e.target.dataset?.del;
    if (id && confirm("Stergi clientul?")) {
      await api(`/clienti/${id}`, { method: "DELETE" });
      loaders.clienti();
    }
  };
};

// ---------- Emailuri ----------

loaders.emailuri = async () => {
  const rows = await api("/emailuri");
  $("#tabel-emailuri").innerHTML =
    '<thead class="table-light"><tr><th>#</th><th>Catre</th><th>Subiect</th><th>Continut</th><th>Status</th><th>Data</th></tr></thead><tbody>' +
    (rows
      .map(
        (m) => `<tr><td>${m.id}</td><td>${esc(m.catre)}</td><td>${esc(m.subiect)}</td><td class="small">${multiline(m.continut)}</td>
          <td>${badge(m.status)} <span class="small text-danger">${esc(m.eroare)}</span></td><td class="small">${esc(m.creat_la)}</td></tr>`,
      )
      .join("") || randGol(6, "Niciun email inca.")) +
    "</tbody>";
};

// ---------- Conversatii ----------

loaders.conversatii = async () => {
  const rows = await api("/conversatii");
  const table = $("#tabel-conversatii");
  table.innerHTML =
    '<thead class="table-light"><tr><th>Sesiune</th><th>Mesaje</th><th>Ultima activitate</th><th></th></tr></thead><tbody>' +
    (rows
      .map(
        (s) => `<tr role="button" data-sid="${esc(s.sesiune_id)}"><td><code>${esc(s.sesiune_id.slice(0, 8))}…</code></td>
          <td><span class="badge text-bg-secondary">${s.nr_mesaje}</span></td><td class="small">${esc(s.ultimul)}</td>
          <td>${btnSterge(`data-del="${esc(s.sesiune_id)}"`)}</td></tr>`,
      )
      .join("") || randGol(4, "Nicio conversatie inca.")) +
    "</tbody>";

  table.onclick = async (e) => {
    const del = e.target.dataset?.del;
    if (del) {
      if (confirm("Stergi conversatia?")) {
        await api(`/conversatii/${encodeURIComponent(del)}`, { method: "DELETE" });
        loaders.conversatii();
      }
      return;
    }
    const row = e.target.closest("tr[data-sid]");
    if (!row) return;
    table.querySelectorAll("tr[data-sid]").forEach((tr) => tr.classList.toggle("table-active", tr === row));
    const msgs = await api(`/conversatii/${encodeURIComponent(row.dataset.sid)}`);
    $("#detalii-conversatie").innerHTML = msgs
      .map((m) => {
        const client = m.rol === "user";
        return `<div class="d-flex ${client ? "justify-content-end" : ""} mb-2">
          <div class="p-2 rounded-3 w-75 ${client ? "text-bg-primary" : "bg-body-secondary"}">
            <div class="small opacity-75 mb-1">${client ? "Client" : "Asistent"} · ${esc(m.creat_la)}</div>${multiline(m.continut)}
          </div></div>`;
      })
      .join("");
  };
};

// ---------- MCP & prompt ----------

loaders.mcp = async () => {
  const tools = await api("/mcp-tools");
  $("#tabel-mcp").innerHTML =
    '<thead class="table-light"><tr><th>Server MCP</th><th>Endpoint HTTP</th><th>Tool</th><th>Descriere</th><th>Parametri</th></tr></thead><tbody>' +
    tools
      .map(
        (t) => `<tr><td class="fw-semibold">${esc(t.server)}</td><td><code>/mcp/${esc(t.server)}</code></td><td><code>${esc(t.nume)}</code></td>
          <td class="small">${esc(t.descriere)}</td>
          <td class="small">${esc(Object.keys(t.parametri?.properties ?? {}).join(", "))}</td></tr>`,
      )
      .join("") +
    "</tbody>";
  $("#prompt").textContent = await api("/prompt");
};

loaders.context();
