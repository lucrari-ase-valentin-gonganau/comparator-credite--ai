import { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { clienti } from "../db/repo.js";
import { textResult } from "../utils.js";

// MCP "inregistrare-clienti": salveaza datele clientilor (lead-uri) in SQLite.

export function createClientiServer(): McpServer {
  const server = new McpServer({ name: "inregistrare-clienti", version: "1.0.0" });

  server.registerTool(
    "inregistreaza_client",
    {
      title: "Inregistreaza un client",
      description:
        "Salveaza datele unui client care vrea sa fie contactat de un consultant sau sa primeasca oferta pe email. " +
        "Foloseste-l DOAR dupa ce clientul si-a dat explicit acordul pentru prelucrarea datelor (GDPR). " +
        "Daca exista deja un client cu acelasi email, datele lui sunt actualizate.",
      inputSchema: z.object({
        nume: z.string().min(2).describe("Numele complet"),
        email: z.email().describe("Adresa de email"),
        telefon: z.string().optional().describe("Numar de telefon (optional)"),
        venit_lunar: z.number().positive().optional().describe("Venit net lunar, in lei"),
        suma_dorita: z.number().positive().optional().describe("Suma dorita, in lei"),
        perioada_luni: z.number().int().positive().optional().describe("Perioada dorita, in luni"),
        tip_credit: z.enum(["personal", "ipotecar", "auto", "refinantare"]).optional(),
        note: z.string().optional().describe("Rezumat scurt al discutiei / ofertele preferate"),
        acord_gdpr: z.boolean().describe("true doar daca clientul a confirmat explicit acordul"),
      }),
    },
    async (input) => {
      if (!input.acord_gdpr) {
        return {
          ...textResult("Clientul NU a fost inregistrat: lipseste acordul GDPR. Cere acordul explicit inainte."),
          isError: true,
        };
      }

      const date = {
        nume: input.nume.trim(),
        email: input.email.trim().toLowerCase(),
        telefon: input.telefon?.trim() ?? "",
        venit_lunar: input.venit_lunar ?? null,
        suma_dorita: input.suma_dorita ?? null,
        perioada_luni: input.perioada_luni ?? null,
        tip_credit: input.tip_credit ?? "",
        note: input.note ?? "",
        acord_gdpr: 1,
      };

      const existent = clienti.dupaEmail(date.email);
      if (existent) {
        clienti.modifica(existent.id, date);
        return textResult({ status: "actualizat", id: existent.id });
      }
      const id = clienti.adauga(date);
      return textResult({ status: "inregistrat", id });
    },
  );

  server.registerTool(
    "cauta_client",
    {
      title: "Cauta un client dupa email",
      description: "Verifica daca un client este deja inregistrat si returneaza datele lui.",
      inputSchema: z.object({ email: z.email() }),
      annotations: { readOnlyHint: true },
    },
    async ({ email }) => textResult(clienti.dupaEmail(email) ?? { gasit: false }),
  );

  return server;
}
