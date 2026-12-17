import { createRequire } from "node:module";
import path from "node:path";
import { createMcpHandler } from "@modelcontextprotocol/server";
import { toNodeHandler } from "@modelcontextprotocol/node";
import express from "express";
import { cereAdmin, esteAutentificat, login, logout } from "./auth.js";
import { config } from "./config.js";
import "./db/database.js";
import { verificaSmtp } from "./mcp/email.js";
import { initMcpHub, mcpServers } from "./mcp/index.js";
import { adminRouter } from "./routes/admin.js";
import { chatRouter } from "./routes/chat.js";

const require = createRequire(import.meta.url);
const publicDir = path.resolve("public");
// Widget-ul n8n chat si Bootstrap sunt servite local din node_modules (fara CDN).
const n8nChatDir = path.dirname(require.resolve("@n8n/chat/style.css"));
const bootstrapDir = path.join(path.dirname(require.resolve("bootstrap/package.json")), "dist");

await initMcpHub();

const app = express();

// Serverele MCP expuse si prin HTTP (Streamable HTTP), ex. pentru nodul "MCP Client Tool" din n8n
// sau pentru MCP Inspector: http://localhost:3000/mcp/credite
// Sunt montate INAINTE de express.json(), pentru ca handler-ul MCP citeste singur body-ul cererii.
for (const [nume, factory] of Object.entries(mcpServers)) {
  app.all(`/mcp/${nume}`, toNodeHandler(createMcpHandler(() => factory())));
}

app.use(express.json({ limit: "1mb" }));
app.use("/api", chatRouter);

// /admin este protejat cu PIN (ADMIN_PASSWORD din .env).
app.post("/api/admin/login", login);
app.post("/api/admin/logout", logout);
app.use("/api/admin", cereAdmin, adminRouter);
app.get(["/admin", "/admin.html"], (req, res) =>
  res.sendFile(path.join(publicDir, esteAutentificat(req) ? "admin.html" : "login.html")),
);

app.use("/vendor/n8n-chat", express.static(n8nChatDir));
app.use("/vendor/bootstrap", express.static(bootstrapDir));
app.use(express.static(publicDir));

app.get("/health", (_req, res) => res.json({ ok: true }));

app.listen(config.port, () => {
  console.log(`Asistent AI: Comparator credite -> http://localhost:${config.port}`);
  console.log(`Admin -> http://localhost:${config.port}/admin`);
  console.log(`AI -> ${config.openai.baseURL ?? "OpenAI"} | model ${config.openai.model}`);
  if (!config.openai.apiKey) console.warn("ATENTIE: OPENAI_API_KEY lipseste, chat-ul nu va raspunde.");
  void verificaSmtp();
});
