import { Router, type Request, type Response } from "express";
import { z } from "zod";
import { buildSystemPrompt } from "../agent.js";
import { clienti, cunostinte, emailuri, mesaje, oferte, setari } from "../db/repo.js";
import { listaTools } from "../mcp/index.js";

/** API pentru /admin. Protejat in server.ts cu middleware-ul cereAdmin (PIN din .env). */
export const adminRouter = Router();

// ---------- Validare ----------

const cunostintaSchema = z.object({
  tip: z.enum(["faq", "regula", "intrebare"]),
  categorie: z.string().trim().min(1).default("general"),
  intrebare: z.string().trim().default(""),
  raspuns: z.string().trim().default(""),
  conditie: z.string().trim().default(""),
  prioritate: z.coerce.number().int().default(0),
  activ: z.coerce.number().int().min(0).max(1).default(1),
});

const ofertaSchema = z.object({
  banca: z.string().trim().min(1),
  produs: z.string().trim().min(1),
  tip: z.enum(["personal", "ipotecar", "auto", "refinantare"]),
  dobanda_anuala: z.coerce.number().min(0),
  tip_dobanda: z.enum(["fixa", "variabila"]).default("fixa"),
  dae: z.coerce.number().min(0),
  comision_analiza: z.coerce.number().min(0).default(0),
  comision_administrare: z.coerce.number().min(0).default(0),
  suma_min: z.coerce.number().min(0),
  suma_max: z.coerce.number().min(0),
  perioada_min_luni: z.coerce.number().int().min(1),
  perioada_max_luni: z.coerce.number().int().min(1),
  venit_minim: z.coerce.number().min(0).default(0),
  observatii: z.string().trim().default(""),
  activ: z.coerce.number().int().min(0).max(1).default(1),
});

const setariSchema = z.record(z.string(), z.string());

/** Valideaza body-ul; la eroare raspunde 400 si intoarce undefined. */
function valideaza<T extends z.ZodType>(schema: T, req: Request, res: Response): z.infer<T> | undefined {
  const r = schema.safeParse(req.body);
  if (!r.success) {
    res.status(400).json({ eroare: z.prettifyError(r.error) });
    return undefined;
  }
  return r.data;
}

const idParam = (req: Request) => Number(req.params["id"]);

// ---------- Setari + prompt ----------

adminRouter.get("/setari", (_req, res) => res.json(setari.toate()));
adminRouter.put("/setari", (req, res) => {
  const data = valideaza(setariSchema, req, res);
  if (!data) return;
  setari.salveaza(data);
  res.json(setari.toate());
});

adminRouter.get("/prompt", (_req, res) => res.type("text/plain").send(buildSystemPrompt()));
adminRouter.get("/mcp-tools", (_req, res) => res.json(listaTools()));

// ---------- Cunostinte ----------

adminRouter.get("/cunostinte", (_req, res) => res.json(cunostinte.toate()));
adminRouter.post("/cunostinte", (req, res) => {
  const data = valideaza(cunostintaSchema, req, res);
  if (!data) return;
  res.status(201).json({ id: cunostinte.adauga(data) });
});
adminRouter.put("/cunostinte/:id", (req, res) => {
  const data = valideaza(cunostintaSchema, req, res);
  if (!data) return;
  res.json({ ok: cunostinte.modifica(idParam(req), data) });
});
adminRouter.delete("/cunostinte/:id", (req, res) => res.json({ ok: cunostinte.sterge(idParam(req)) }));

// ---------- Oferte ----------

adminRouter.get("/oferte", (_req, res) => res.json(oferte.toate()));
adminRouter.post("/oferte", (req, res) => {
  const data = valideaza(ofertaSchema, req, res);
  if (!data) return;
  res.status(201).json({ id: oferte.adauga(data) });
});
adminRouter.put("/oferte/:id", (req, res) => {
  const data = valideaza(ofertaSchema, req, res);
  if (!data) return;
  res.json({ ok: oferte.modifica(idParam(req), data) });
});
adminRouter.delete("/oferte/:id", (req, res) => res.json({ ok: oferte.sterge(idParam(req)) }));

// ---------- Clienti, emailuri, conversatii (doar vizualizare / stergere) ----------

adminRouter.get("/clienti", (_req, res) => res.json(clienti.toti()));
adminRouter.delete("/clienti/:id", (req, res) => res.json({ ok: clienti.sterge(idParam(req)) }));

adminRouter.get("/emailuri", (_req, res) => res.json(emailuri.toate()));

adminRouter.get("/conversatii", (_req, res) => res.json(mesaje.sesiuni()));
adminRouter.get("/conversatii/:sid", (req, res) => res.json(mesaje.istoric(req.params["sid"] ?? "", 500)));
adminRouter.delete("/conversatii/:sid", (req, res) => res.json({ sterse: mesaje.stergeSesiune(req.params["sid"] ?? "") }));
