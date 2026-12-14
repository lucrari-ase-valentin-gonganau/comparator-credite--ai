import type { SQLInputValue } from "node:sqlite";
import { db } from "./database.js";

// ---------- Tipuri ----------

export type TipCunostinta = "faq" | "regula" | "intrebare";
export type TipCredit = "personal" | "ipotecar" | "auto" | "refinantare";

export interface Cunostinta {
  id: number;
  tip: TipCunostinta;
  categorie: string;
  intrebare: string;
  raspuns: string;
  conditie: string;
  prioritate: number;
  activ: number;
}

export interface OfertaCredit {
  id: number;
  banca: string;
  produs: string;
  tip: TipCredit;
  dobanda_anuala: number;
  tip_dobanda: string;
  dae: number;
  comision_analiza: number;
  comision_administrare: number;
  suma_min: number;
  suma_max: number;
  perioada_min_luni: number;
  perioada_max_luni: number;
  venit_minim: number;
  observatii: string;
  activ: number;
}

export interface Client {
  id: number;
  nume: string;
  email: string;
  telefon: string;
  venit_lunar: number | null;
  suma_dorita: number | null;
  perioada_luni: number | null;
  tip_credit: string;
  note: string;
  acord_gdpr: number;
  creat_la: string;
}

export interface Mesaj {
  id: number;
  sesiune_id: string;
  rol: "user" | "assistant";
  continut: string;
  creat_la: string;
}

// ---------- Helperi generici ----------

const all = <T>(sql: string, ...params: SQLInputValue[]) => db.prepare(sql).all(...params) as unknown as T[];
const get = <T>(sql: string, ...params: SQLInputValue[]) => db.prepare(sql).get(...params) as unknown as T | undefined;

/** INSERT generic dintr-un obiect (coloanele sunt chei fixe din cod, nu din input). */
function insert(table: string, data: Record<string, SQLInputValue>): number {
  const cols = Object.keys(data);
  const sql = `INSERT INTO ${table} (${cols.join(", ")}) VALUES (${cols.map(() => "?").join(", ")})`;
  return Number(db.prepare(sql).run(...Object.values(data)).lastInsertRowid);
}

function update(table: string, id: number, data: Record<string, SQLInputValue>): boolean {
  const cols = Object.keys(data);
  if (cols.length === 0) return false;
  const sql = `UPDATE ${table} SET ${cols.map((c) => `${c} = ?`).join(", ")} WHERE id = ?`;
  return db.prepare(sql).run(...Object.values(data), id).changes > 0;
}

const remove = (table: string, id: number) => db.prepare(`DELETE FROM ${table} WHERE id = ?`).run(id).changes > 0;

// ---------- Setari ----------

export const setari = {
  toate: (): Record<string, string> =>
    Object.fromEntries(all<{ cheie: string; valoare: string }>("SELECT cheie, valoare FROM setari").map((r) => [r.cheie, r.valoare])),
  salveaza: (valori: Record<string, string>) => {
    const stmt = db.prepare(
      "INSERT INTO setari (cheie, valoare) VALUES (?, ?) ON CONFLICT(cheie) DO UPDATE SET valoare = excluded.valoare",
    );
    for (const [k, v] of Object.entries(valori)) stmt.run(k, v);
  },
};

// ---------- Cunostinte (context chatbot) ----------

export const cunostinte = {
  toate: () => all<Cunostinta>("SELECT * FROM cunostinte ORDER BY tip, categorie, prioritate DESC, id"),
  active: () => all<Cunostinta>("SELECT * FROM cunostinte WHERE activ = 1 ORDER BY prioritate DESC, id"),
  adauga: (c: Omit<Cunostinta, "id">) => insert("cunostinte", { ...c }),
  modifica: (id: number, c: Partial<Omit<Cunostinta, "id">>) => update("cunostinte", id, { ...c }),
  sterge: (id: number) => remove("cunostinte", id),
};

// ---------- Oferte credit ----------

export const oferte = {
  toate: () => all<OfertaCredit>("SELECT * FROM oferte_credit ORDER BY tip, dae"),
  active: (tip?: TipCredit) =>
    tip
      ? all<OfertaCredit>("SELECT * FROM oferte_credit WHERE activ = 1 AND tip = ? ORDER BY dae", tip)
      : all<OfertaCredit>("SELECT * FROM oferte_credit WHERE activ = 1 ORDER BY tip, dae"),
  dupaId: (id: number) => get<OfertaCredit>("SELECT * FROM oferte_credit WHERE id = ?", id),
  adauga: (o: Omit<OfertaCredit, "id">) => insert("oferte_credit", { ...o }),
  modifica: (id: number, o: Partial<Omit<OfertaCredit, "id">>) => update("oferte_credit", id, { ...o }),
  sterge: (id: number) => remove("oferte_credit", id),
};

// ---------- Clienti ----------

export const clienti = {
  toti: () => all<Client>("SELECT * FROM clienti ORDER BY id DESC"),
  dupaEmail: (email: string) =>
    get<Client>("SELECT * FROM clienti WHERE lower(email) = lower(?) ORDER BY id DESC LIMIT 1", email.trim()),
  adauga: (c: Omit<Client, "id" | "creat_la">) => insert("clienti", { ...c }),
  modifica: (id: number, c: Partial<Omit<Client, "id" | "creat_la">>) => update("clienti", id, { ...c }),
  sterge: (id: number) => remove("clienti", id),
};

// ---------- Emailuri ----------

export const emailuri = {
  toate: () => all<Record<string, unknown>>("SELECT * FROM emailuri ORDER BY id DESC"),
  adauga: (e: { catre: string; subiect: string; continut: string; status: string; eroare?: string }) =>
    insert("emailuri", { ...e, eroare: e.eroare ?? "" }),
};

// ---------- Mesaje / conversatii ----------

export const mesaje = {
  adauga: (sesiuneId: string, rol: Mesaj["rol"], continut: string) =>
    insert("mesaje", { sesiune_id: sesiuneId, rol, continut }),
  /** Ultimele `limit` mesaje ale unei sesiuni, in ordine cronologica. */
  istoric: (sesiuneId: string, limit: number) =>
    all<Mesaj>(
      "SELECT * FROM (SELECT * FROM mesaje WHERE sesiune_id = ? ORDER BY id DESC LIMIT ?) ORDER BY id",
      sesiuneId,
      limit,
    ),
  sesiuni: () =>
    all<{ sesiune_id: string; nr_mesaje: number; inceput: string; ultimul: string }>(`
      SELECT sesiune_id, COUNT(*) AS nr_mesaje, MIN(creat_la) AS inceput, MAX(creat_la) AS ultimul
      FROM mesaje GROUP BY sesiune_id ORDER BY ultimul DESC`),
  stergeSesiune: (sesiuneId: string) => db.prepare("DELETE FROM mesaje WHERE sesiune_id = ?").run(sesiuneId).changes,
};
