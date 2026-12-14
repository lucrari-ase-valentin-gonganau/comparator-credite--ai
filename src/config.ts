import { existsSync } from "node:fs";
import path from "node:path";

// In local se citeste .env; in Docker variabilele vin din docker-compose (env_file).
if (existsSync(".env")) {
  process.loadEnvFile(".env");
}

// O variabila goala (ex. "SMTP_PORT=") e tratata ca lipsa, deci se foloseste valoarea implicita.
const env = (name: string, fallback = ""): string => process.env[name] || fallback;

export const config = {
  port: Number(env("PORT", "3000")),
  dbPath: path.resolve(env("DB_PATH", "data/app.db")),
  debug: env("DEBUG") === "true",

  // Parola (PIN) pentru /admin.
  adminPassword: env("ADMIN_PASSWORD", "123456"),

  openai: {
    apiKey: env("OPENAI_API_KEY"),
    model: env("OPENAI_MODEL", "gpt-4o-mini"),
  },

  // Limite care impiedica agentul sa se blocheze sau sa cicleze la infinit.
  agent: {
    maxToolRounds: Number(env("AGENT_MAX_TOOL_ROUNDS", "5")),
    timeoutMs: Number(env("AGENT_TIMEOUT_MS", "45000")),
    historyLimit: Number(env("AGENT_HISTORY_LIMIT", "20")),
  },

  // Daca SMTP_HOST lipseste, emailurile sunt doar simulate (salvate in baza de date).
  smtp: {
    host: env("SMTP_HOST"),
    port: Number(env("SMTP_PORT", "587")),
    secure: env("SMTP_SECURE") === "true",
    user: env("SMTP_USER"),
    pass: env("SMTP_PASS"),
    // Fara SMTP_FROM, expeditorul este chiar SMTP_USER (Gmail cere asta oricum).
    from: env(
      "SMTP_FROM",
      env("SMTP_USER") ? `Asistent Credite <${env("SMTP_USER")}>` : "Asistent Credite <asistent@comparator-credite.local>",
    ),
  },
};
