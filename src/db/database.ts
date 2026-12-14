import { mkdirSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { config } from "../config.js";
import { seed } from "./seed.js";

mkdirSync(path.dirname(config.dbPath), { recursive: true });

export const db = new DatabaseSync(config.dbPath);

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;

  -- Setari generale ale chatbot-ului (nume, mesaj de bun venit, context etc.)
  CREATE TABLE IF NOT EXISTS setari (
    cheie   TEXT PRIMARY KEY,
    valoare TEXT NOT NULL
  );

  -- Baza de cunostinte editata din /admin:
  --   faq       = intrebare frecventa + raspuns potential
  --   regula    = conditie -> ce trebuie sa faca/raspunda agentul
  --   intrebare = intrebare pe care agentul o pune clientului (optional cu conditie)
  CREATE TABLE IF NOT EXISTS cunostinte (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    tip        TEXT NOT NULL CHECK (tip IN ('faq', 'regula', 'intrebare')),
    categorie  TEXT NOT NULL DEFAULT 'general',
    intrebare  TEXT NOT NULL DEFAULT '',
    raspuns    TEXT NOT NULL DEFAULT '',
    conditie   TEXT NOT NULL DEFAULT '',
    prioritate INTEGER NOT NULL DEFAULT 0,
    activ      INTEGER NOT NULL DEFAULT 1,
    creat_la   TEXT NOT NULL DEFAULT (datetime('now'))
  );

  -- Ofertele de credit folosite de comparator
  CREATE TABLE IF NOT EXISTS oferte_credit (
    id                     INTEGER PRIMARY KEY AUTOINCREMENT,
    banca                  TEXT NOT NULL,
    produs                 TEXT NOT NULL,
    tip                    TEXT NOT NULL CHECK (tip IN ('personal', 'ipotecar', 'auto', 'refinantare')),
    dobanda_anuala         REAL NOT NULL,
    tip_dobanda            TEXT NOT NULL DEFAULT 'fixa',
    dae                    REAL NOT NULL,
    comision_analiza       REAL NOT NULL DEFAULT 0,
    comision_administrare  REAL NOT NULL DEFAULT 0,
    suma_min               REAL NOT NULL,
    suma_max               REAL NOT NULL,
    perioada_min_luni      INTEGER NOT NULL,
    perioada_max_luni      INTEGER NOT NULL,
    venit_minim            REAL NOT NULL DEFAULT 0,
    observatii             TEXT NOT NULL DEFAULT '',
    activ                  INTEGER NOT NULL DEFAULT 1
  );

  -- Clientii inregistrati de agent (lead-uri pentru consultanti)
  CREATE TABLE IF NOT EXISTS clienti (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    nume          TEXT NOT NULL,
    email         TEXT NOT NULL,
    telefon       TEXT NOT NULL DEFAULT '',
    venit_lunar   REAL,
    suma_dorita   REAL,
    perioada_luni INTEGER,
    tip_credit    TEXT NOT NULL DEFAULT '',
    note          TEXT NOT NULL DEFAULT '',
    acord_gdpr    INTEGER NOT NULL DEFAULT 0,
    creat_la      TEXT NOT NULL DEFAULT (datetime('now'))
  );

  -- Jurnalul emailurilor trimise (sau simulate) de agent
  CREATE TABLE IF NOT EXISTS emailuri (
    id        INTEGER PRIMARY KEY AUTOINCREMENT,
    catre     TEXT NOT NULL,
    subiect   TEXT NOT NULL,
    continut  TEXT NOT NULL,
    status    TEXT NOT NULL,
    eroare    TEXT NOT NULL DEFAULT '',
    creat_la  TEXT NOT NULL DEFAULT (datetime('now'))
  );

  -- Istoricul conversatiilor (sessionId vine din widget-ul n8n chat)
  CREATE TABLE IF NOT EXISTS mesaje (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    sesiune_id TEXT NOT NULL,
    rol        TEXT NOT NULL CHECK (rol IN ('user', 'assistant')),
    continut   TEXT NOT NULL,
    creat_la   TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE INDEX IF NOT EXISTS idx_mesaje_sesiune ON mesaje (sesiune_id, id);
`);

seed(db);
