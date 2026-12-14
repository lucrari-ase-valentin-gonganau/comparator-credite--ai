import { Client, InMemoryTransport } from "@modelcontextprotocol/client";
import type { McpServer } from "@modelcontextprotocol/server";
import type OpenAi from "openai";
import { debug } from "../utils.js";
import { createClientiServer } from "./clienti.js";
import { createCrediteServer } from "./credite.js";
import { createEmailServer } from "./email.js";

/**
 * Registrul serverelor MCP. Fiecare intrare e o "fabrica" (un server nou la fiecare apel),
 * ca acelasi cod sa poata fi folosit si in-process (de agent) si prin HTTP la /mcp/<nume>.
 */
export const mcpServers: Record<string, () => McpServer> = {
  credite: createCrediteServer,
  clienti: createClientiServer,
  email: createEmailServer,
};

interface ToolInfo {
  server: string;
  client: Client;
  definitie: OpenAi.Chat.ChatCompletionFunctionTool;
}

const tools = new Map<string, ToolInfo>();

/**
 * Agentul se conecteaza ca CLIENT MCP la fiecare server, printr-un transport in memorie,
 * si transforma tool-urile MCP in "function tools" pentru OpenAI.
 */
export async function initMcpHub(): Promise<void> {
  for (const [nume, factory] of Object.entries(mcpServers)) {
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    await factory().connect(serverTransport);

    const client = new Client({ name: `agent-${nume}`, version: "1.0.0" });
    await client.connect(clientTransport);

    const { tools: lista } = await client.listTools();
    for (const t of lista) {
      tools.set(t.name, {
        server: nume,
        client,
        definitie: {
          type: "function",
          function: {
            name: t.name,
            description: t.description ?? t.title ?? t.name,
            parameters: t.inputSchema as Record<string, unknown>,
          },
        },
      });
    }
    debug(`[mcp] ${nume}: ${lista.map((t) => t.name).join(", ")}`);
  }
}

export const openAiTools = () => [...tools.values()].map((t) => t.definitie);

export const listaTools = () =>
  [...tools.entries()].map(([nume, t]) => ({
    nume,
    server: t.server,
    descriere: t.definitie.function.description,
    parametri: t.definitie.function.parameters,
  }));

/** Executa un tool MCP si intoarce rezultatul ca text (pentru mesajul "tool" din OpenAI). */
export async function callMcpTool(nume: string, args: Record<string, unknown>): Promise<string> {
  const tool = tools.get(nume);
  if (!tool) return `Eroare: tool-ul "${nume}" nu exista.`;

  const rezultat = await tool.client.callTool({ name: nume, arguments: args });
  const text = (rezultat.content as Array<{ type: string; text?: string }>)
    .filter((c) => c.type === "text")
    .map((c) => c.text)
    .join("\n");
  return rezultat.isError ? `Eroare: ${text}` : text;
}
