import OpenAi from "openai";
import { config } from "./config.js";

let client: OpenAi | undefined;

// Clientul se creeaza la prima folosire, ca serverul sa porneasca si fara cheie (ex. doar /admin).
export const getAiClient = (): OpenAi => {
  if (!config.openai.apiKey) {
    throw new Error("OPENAI_API_KEY (sau OPENAI_BASE_URL pentru Ollama) lipseste din .env");
  }
  client ??= new OpenAi({
    apiKey: config.openai.apiKey,
    baseURL: config.openai.baseURL,
    timeout: config.agent.timeoutMs,
    maxRetries: 1,
  });
  return client;
};
