import { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { oferte, type OfertaCredit } from "../db/repo.js";
import { rataLunara, round2, textResult } from "../utils.js";

// MCP "comparator-credite": interogheaza ofertele din SQLite si face calculele financiare.

const GRAD_INDATORARE_MAX = 0.4; // limita BNR pentru credite in lei

const tipCredit = z.enum(["personal", "ipotecar", "auto", "refinantare"]);

/** Calculeaza costurile unei oferte pentru o suma si o perioada date. */
function evalueazaOferta(o: OfertaCredit, suma: number, luni: number, venit?: number, alteRate = 0) {
  const rata = rataLunara(suma, o.dobanda_anuala, luni) + o.comision_administrare;
  const totalPlata = rata * luni + o.comision_analiza;
  const grad = venit ? (rata + alteRate) / venit : undefined;

  const motive: string[] = [];
  if (venit !== undefined && venit < o.venit_minim) motive.push(`venit minim cerut ${o.venit_minim} lei`);
  if (grad !== undefined && grad > GRAD_INDATORARE_MAX) motive.push(`grad de indatorare ${Math.round(grad * 100)}% > 40%`);

  return {
    id: o.id,
    banca: o.banca,
    produs: o.produs,
    dobanda_anuala: o.dobanda_anuala,
    tip_dobanda: o.tip_dobanda,
    dae: o.dae,
    rata_lunara: round2(rata),
    comision_analiza: o.comision_analiza,
    total_de_plata: round2(totalPlata),
    cost_total_credit: round2(totalPlata - suma),
    grad_indatorare_procent: grad === undefined ? null : Math.round(grad * 100),
    eligibil: venit === undefined ? "necunoscut (lipseste venitul)" : motive.length === 0,
    motive_neeligibil: motive,
    observatii: o.observatii,
  };
}

export function createCrediteServer(): McpServer {
  const server = new McpServer({ name: "comparator-credite", version: "1.0.0" });

  server.registerTool(
    "compara_credite",
    {
      title: "Compara ofertele de credit",
      description:
        "Cauta in baza de date ofertele active pentru tipul de credit, suma si perioada cerute, calculeaza rata lunara, " +
        "costul total si eligibilitatea (grad de indatorare max 40%). Returneaza ofertele ordonate dupa costul total.",
      inputSchema: z.object({
        tip: tipCredit.describe("Tipul creditului"),
        suma: z.number().positive().describe("Suma dorita, in lei"),
        perioada_luni: z.number().int().positive().describe("Perioada de rambursare, in luni"),
        venit_lunar: z.number().positive().optional().describe("Venitul net lunar al clientului, in lei (optional)"),
        alte_rate_lunare: z.number().min(0).optional().describe("Ratele lunare la alte credite existente, in lei (optional)"),
        limita: z.number().int().min(1).max(10).optional().describe("Cate oferte sa returneze (implicit 3)"),
      }),
      annotations: { readOnlyHint: true },
    },
    async ({ tip, suma, perioada_luni, venit_lunar, alte_rate_lunare, limita }) => {
      const toate = oferte.active(tip);
      const potrivite = toate.filter(
        (o) => suma >= o.suma_min && suma <= o.suma_max && perioada_luni >= o.perioada_min_luni && perioada_luni <= o.perioada_max_luni,
      );

      if (potrivite.length === 0) {
        const limite = toate.map((o) => `${o.produs}: ${o.suma_min}-${o.suma_max} lei, ${o.perioada_min_luni}-${o.perioada_max_luni} luni`);
        return textResult({
          gasite: 0,
          mesaj: "Nicio oferta nu acopera suma si perioada cerute. Propune clientului alte valori.",
          limite_oferte_disponibile: limite,
        });
      }

      const evaluate = potrivite
        .map((o) => evalueazaOferta(o, suma, perioada_luni, venit_lunar, alte_rate_lunare ?? 0))
        .sort((a, b) => a.total_de_plata - b.total_de_plata);

      return textResult({
        cerere: { tip, suma, perioada_luni, venit_lunar: venit_lunar ?? null },
        gasite: evaluate.length,
        oferte: evaluate.slice(0, limita ?? 3),
      });
    },
  );

  server.registerTool(
    "calculeaza_rata",
    {
      title: "Calculeaza rata lunara",
      description: "Calculeaza rata lunara (rate egale), totalul de plata si dobanda totala pentru o suma, o dobanda anuala si o perioada.",
      inputSchema: z.object({
        suma: z.number().positive().describe("Suma imprumutata, in lei"),
        dobanda_anuala: z.number().min(0).max(100).describe("Dobanda anuala, in procente (ex. 8.5)"),
        perioada_luni: z.number().int().positive().describe("Perioada, in luni"),
      }),
      annotations: { readOnlyHint: true },
    },
    async ({ suma, dobanda_anuala, perioada_luni }) => {
      const rata = rataLunara(suma, dobanda_anuala, perioada_luni);
      return textResult({
        rata_lunara: round2(rata),
        total_de_plata: round2(rata * perioada_luni),
        dobanda_totala: round2(rata * perioada_luni - suma),
        venit_minim_recomandat: round2(rata / GRAD_INDATORARE_MAX),
      });
    },
  );

  server.registerTool(
    "lista_oferte",
    {
      title: "Listeaza ofertele disponibile",
      description: "Listeaza ofertele de credit active (optional filtrate dupa tip), cu dobanda, DAE si limitele de suma/perioada.",
      inputSchema: z.object({
        tip: tipCredit.optional().describe("Filtru dupa tipul creditului (optional)"),
      }),
      annotations: { readOnlyHint: true },
    },
    async ({ tip }) => textResult(oferte.active(tip)),
  );

  return server;
}
