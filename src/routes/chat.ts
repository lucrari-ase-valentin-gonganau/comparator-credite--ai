import { Router } from "express";
import { ruleazaAgent } from "../agent.js";
import { mesaje, setari } from "../db/repo.js";

/**
 * Endpoint compatibil cu widget-ul @n8n/chat (acelasi protocol ca un webhook "Chat Trigger" din n8n):
 *   { action: "sendMessage", sessionId, chatInput }   -> { output: "..." }
 *   { action: "loadPreviousSession", sessionId }      -> { data: [mesaje in format LangChain] }
 */
export const chatRouter = Router();

chatRouter.get("/config", (_req, res) => {
  const s = setari.toate();
  res.json({
    numeAsistent: s["nume_asistent"] ?? "Asistent",
    companie: s["companie"] ?? "",
    mesajBunVenit: s["mesaj_bun_venit"] ?? "Buna!",
  });
});

chatRouter.post("/chat", async (req, res) => {
  const { action, sessionId, chatInput } = (req.body ?? {}) as {
    action?: string;
    sessionId?: string;
    chatInput?: string;
  };

  if (!sessionId || typeof sessionId !== "string") {
    res.status(400).json({ output: "Lipseste sessionId." });
    return;
  }

  if (action === "loadPreviousSession") {
    const data = mesaje.istoric(sessionId, 200).map((m) => ({
      lc: 1,
      type: "constructor",
      id: ["langchain_core", "messages", m.rol === "user" ? "HumanMessage" : "AIMessage"],
      kwargs: { content: m.continut, additional_kwargs: {}, response_metadata: {} },
    }));
    res.json({ data });
    return;
  }

  const output = await ruleazaAgent(sessionId, typeof chatInput === "string" ? chatInput : "");
  res.json({ output });
});
