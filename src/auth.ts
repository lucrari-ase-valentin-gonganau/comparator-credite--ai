import { createHmac, timingSafeEqual } from "node:crypto";
import type { NextFunction, Request, Response } from "express";
import { config } from "./config.js";

// Protectie simpla pentru /admin: PIN din .env (ADMIN_PASSWORD) + cookie de sesiune.

const COOKIE = "admin_sesiune";
const DURATA_SESIUNE_MS = 8 * 60 * 60 * 1000; // 8 ore
const MAX_INCERCARI = 5;
const BLOCARE_MS = 60 * 1000; // dupa 5 parole gresite, IP-ul asteapta 1 minut

/** Tokenul depinde de parola: daca se schimba parola din .env, sesiunile vechi expira. */
const token = createHmac("sha256", config.adminPassword).update("admin-comparator-credite").digest("hex");

const egal = (a: string, b: string) => {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  return ba.length === bb.length && timingSafeEqual(ba, bb);
};

function citesteCookie(req: Request, nume: string): string | undefined {
  for (const parte of (req.headers.cookie ?? "").split(";")) {
    const [cheie, ...valoare] = parte.trim().split("=");
    if (cheie === nume) return decodeURIComponent(valoare.join("="));
  }
  return undefined;
}

export const esteAutentificat = (req: Request) => egal(citesteCookie(req, COOKIE) ?? "", token);

/** Middleware pentru /api/admin/*: raspunde 401 fara sesiune valida. */
export function cereAdmin(req: Request, res: Response, next: NextFunction): void {
  if (esteAutentificat(req)) return next();
  res.status(401).json({ eroare: "Neautentificat" });
}

// ---------- Login / logout ----------

const incercari = new Map<string, { nr: number; blocatPana: number }>();

export function login(req: Request, res: Response): void {
  const ip = req.ip ?? "necunoscut";
  const stare = incercari.get(ip) ?? { nr: 0, blocatPana: 0 };

  if (stare.blocatPana > Date.now()) {
    const sec = Math.ceil((stare.blocatPana - Date.now()) / 1000);
    res.status(429).json({ eroare: `Prea multe incercari. Mai incearca in ${sec} secunde.` });
    return;
  }

  const parola = String((req.body as { parola?: unknown } | undefined)?.parola ?? "");
  if (!egal(parola, config.adminPassword)) {
    stare.nr += 1;
    if (stare.nr >= MAX_INCERCARI) {
      stare.nr = 0;
      stare.blocatPana = Date.now() + BLOCARE_MS;
    }
    incercari.set(ip, stare);
    res.status(401).json({ eroare: "Parola gresita." });
    return;
  }

  incercari.delete(ip);
  res.cookie(COOKIE, token, { httpOnly: true, sameSite: "lax", maxAge: DURATA_SESIUNE_MS, path: "/" });
  res.json({ ok: true });
}

export function logout(_req: Request, res: Response): void {
  res.clearCookie(COOKIE, { path: "/" });
  res.json({ ok: true });
}
