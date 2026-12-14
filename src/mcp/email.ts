import { McpServer } from "@modelcontextprotocol/server";
import nodemailer from "nodemailer";
import { z } from "zod";
import { config } from "../config.js";
import { clienti, emailuri } from "../db/repo.js";
import { textResult } from "../utils.js";

// MCP "trimitere-email": trimite emailuri clientilor inregistrati.
// Fara SMTP configurat, emailul e doar "simulat" (salvat in baza de date, vizibil in /admin).

const transporter = config.smtp.host
  ? nodemailer.createTransport({
      host: config.smtp.host,
      port: config.smtp.port,
      secure: config.smtp.secure,
      auth: config.smtp.user ? { user: config.smtp.user, pass: config.smtp.pass } : undefined,
    })
  : undefined;

/** La pornire: afiseaza SMTP-ul citit din .env si verifica daca se poate conecta (fara a trimite nimic). */
export async function verificaSmtp(): Promise<void> {
  if (!transporter) {
    console.log("Email -> SMTP_HOST gol in .env: emailurile sunt doar simulate (vezi /admin -> Emailuri)");
    return;
  }
  const { host, port, secure, user } = config.smtp;
  const descriere = `${host}:${port}${secure ? " (SSL)" : ""}${user ? `, user ${user}` : ""}`;
  try {
    await transporter.verify();
    console.log(`Email -> SMTP ${descriere}: conexiune OK`);
  } catch (err) {
    console.warn(`Email -> SMTP ${descriere}: EROARE la conectare: ${err instanceof Error ? err.message : String(err)}`);
  }
}

export function createEmailServer(): McpServer {
  const server = new McpServer({ name: "trimitere-email", version: "1.0.0" });

  server.registerTool(
    "trimite_email",
    {
      title: "Trimite email clientului",
      description:
        "Trimite un email unui client deja inregistrat (cu inregistreaza_client). " +
        "Foloseste-l pentru a trimite rezumatul ofertelor discutate. Continutul este text simplu, in romana.",
      inputSchema: z.object({
        catre: z.email().describe("Emailul clientului (trebuie sa fie inregistrat)"),
        subiect: z.string().min(3).max(150),
        continut: z.string().min(10).describe("Textul emailului"),
      }),
    },
    async ({ catre, subiect, continut }) => {
      // Protectie: agentul nu poate trimite emailuri la adrese oarecare.
      if (!clienti.dupaEmail(catre)) {
        return {
          ...textResult("Emailul NU a fost trimis: adresa nu apartine unui client inregistrat. Inregistreaza intai clientul."),
          isError: true,
        };
      }

      if (!transporter) {
        emailuri.adauga({ catre, subiect, continut, status: "simulat" });
        return textResult({ status: "simulat", mesaj: "SMTP nu este configurat; emailul a fost salvat in jurnal." });
      }

      try {
        await transporter.sendMail({ from: config.smtp.from, to: catre, subject: subiect, text: continut });
        emailuri.adauga({ catre, subiect, continut, status: "trimis" });
        return textResult({ status: "trimis" });
      } catch (err) {
        const eroare = err instanceof Error ? err.message : String(err);
        emailuri.adauga({ catre, subiect, continut, status: "eroare", eroare });
        return { ...textResult(`Emailul nu a putut fi trimis: ${eroare}`), isError: true };
      }
    },
  );

  return server;
}
