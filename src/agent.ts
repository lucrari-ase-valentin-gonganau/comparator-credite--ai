import type OpenAi from "openai";
import { getAiClient } from "./ai.js";
import { config } from "./config.js";
import { cunostinte, mesaje, setari, type Cunostinta } from "./db/repo.js";
import { callMcpTool, openAiTools } from "./mcp/index.js";
import { debug } from "./utils.js";

type Message = OpenAi.Chat.ChatCompletionMessageParam;

const MESAJ_EROARE =
  "Imi pare rau, am intampinat o problema tehnica si nu am putut procesa cererea.\n" +
  "Poti incerca din nou sau poti alege una dintre variantele:\n" +
  "• Compara oferte de credit\n• Calculeaza o rata\n• Vreau sa fiu contactat de un consultant";

/**
 * Construieste promptul de sistem din ce s-a configurat in /admin:
 * setari generale + intrebari frecvente + reguli (conditie -> actiune) + intrebari de calificare.
 */
export function buildSystemPrompt(): string {
  const s = setari.toate();
  const active = cunostinte.active();
  const deTip = (tip: Cunostinta["tip"]) => active.filter((c) => c.tip === tip);

  const faq = deTip("faq").map(
    (c) => `- [${c.categorie}] I: ${c.intrebare}\n  R: ${c.raspuns}`,
  );
  const reguli = deTip("regula").map(
    (c) =>
      `- [${c.categorie}] DACA ${c.conditie || "mereu"} ATUNCI ${c.raspuns}`,
  );
  const intrebari = deTip("intrebare").map(
    (c) =>
      `- [${c.categorie}] "${c.intrebare}"${c.conditie ? ` (cand: ${c.conditie})` : ""}`,
  );

  return `Esti ${s["nume_asistent"] ?? "asistentul"}, asistentul virtual al companiei ${s["companie"] ?? ""}, ${s["departament"] ?? ""}.
${s["context_general"] ?? ""}

# Ce poti face (scopurile tale)
1. Compari oferte de credit din baza de date (tool compara_credite).
2. Calculezi rata lunara pentru orice suma/dobanda/perioada (tool calculeaza_rata).
3. Verifici eligibilitatea (grad de indatorare max 40% din venitul net).
4. Explici tipuri de credite si termeni (DAE, IRCC, dobanda fixa/variabila, refinantare).
5. Explici documentele necesare si pasii pentru obtinerea creditului.
6. Inregistrezi datele clientului pentru un consultant (tool inregistreaza_client, doar cu acord GDPR).
7. Trimiti oferta pe email unui client inregistrat (tool trimite_email).

# Reguli obligatorii de conversatie
- Raspunzi DOAR in limba romana, FARA diacritice (a, i, s, t in loc de ă, â, î, ș, ț) si FARA emoticoane/emoji.
- Ton profesionist si politicos, scurt (max ~120 cuvinte), cu liste cand ajuta.
- Nu inventa oferte, dobanzi sau cifre: foloseste DOAR rezultatele tool-urilor si informatiile de mai jos.
- Daca iti lipseste o informatie (tip credit, suma, perioada, venit), pune O singura intrebare clara.
- Daca nu intelegi mesajul, cere clarificare si propune 2-3 variante de raspuns.
- Incheie FIECARE raspuns cu o linie "Sugestii:" urmata de 2-3 variante scurte pe care clientul le poate scrie.
  Exceptie: cand clientul isi ia la revedere, raspunzi doar cu mesajul de la revedere, fara sugestii.
- Nu ceri date personale inainte ca clientul sa vrea sa fie contactat sau sa primeasca emailul.
- Daca un tool intoarce eroare, explici pe scurt clientului si propui pasul urmator; nu repeta acelasi apel la nesfarsit.

# Mesajul de la revedere (foloseste-l cand clientul incheie conversatia)
${s["mesaj_la_revedere"] ?? "La revedere!"}

# Reguli specifice (DACA conditie ATUNCI actiune)
${reguli.join("\n") || "- (niciuna)"}

# Intrebari pe care le poti pune clientului
${intrebari.join("\n") || "- (niciuna)"}

# Intrebari frecvente si raspunsuri recomandate (adapteaza-le la context)
${faq.join("\n") || "- (niciuna)"}`;
}

/** Ruleaza agentul pentru un mesaj: istoric + tool-uri MCP, cu limita de pasi (fara bucle infinite). */
export async function ruleazaAgent(
  sesiuneId: string,
  mesajClient: string,
): Promise<string> {
  const text = mesajClient.trim();
  if (!text) {
    return "Nu am primit niciun mesaj. Cu ce va pot ajuta?\nSugestii: Compara credite • Calculeaza o rata • Ce documente imi trebuie?";
  }

  const istoric = mesaje.istoric(sesiuneId, config.agent.historyLimit);
  mesaje.adauga(sesiuneId, "user", text);

  const messages: Message[] = [
    { role: "system", content: buildSystemPrompt() },
    ...istoric.map((m): Message => ({ role: m.rol, content: m.continut })),
    { role: "user", content: text },
  ];

  let raspuns: string;
  try {
    raspuns = await bucla(messages);
  } catch (err) {
    console.error("[agent] eroare:", err);
    raspuns = MESAJ_EROARE;
  }

  mesaje.adauga(sesiuneId, "assistant", raspuns);
  return raspuns;
}

async function bucla(messages: Message[]): Promise<string> {
  const ai = getAiClient();
  const tools = openAiTools();

  for (let pas = 0; pas <= config.agent.maxToolRounds; pas++) {
    // La ultimul pas fortam un raspuns text (fara tool-uri), ca agentul sa nu cicleze.
    const ultimulPas = pas === config.agent.maxToolRounds;
    const completion = await ai.chat.completions.create({
      model: config.openai.model,
      messages,
      tools,
      tool_choice: ultimulPas ? "none" : "auto",
      // Trimise doar daca sunt setate in .env.
      ...(config.openai.temperature !== undefined && { temperature: config.openai.temperature }),
      ...(config.openai.reasoningEffort && {
        reasoning_effort: config.openai.reasoningEffort as OpenAi.ReasoningEffort,
      }),
    });

    const msg = completion.choices[0]?.message;
    if (!msg) break;

    const apeluri = (msg.tool_calls ?? []).filter((c) => c.type === "function");
    if (apeluri.length === 0) {
      return msg.content?.trim() || MESAJ_EROARE;
    }

    messages.push({
      role: "assistant",
      content: msg.content ?? null,
      tool_calls: apeluri,
    });

    for (const apel of apeluri) {
      let rezultat: string;
      try {
        const args = JSON.parse(apel.function.arguments || "{}") as Record<
          string,
          unknown
        >;
        debug(`[agent] tool ${apel.function.name}`, args);
        rezultat = await callMcpTool(apel.function.name, args);
      } catch (err) {
        rezultat = `Eroare la apelul tool-ului: ${err instanceof Error ? err.message : String(err)}`;
      }
      debug(`[agent] rezultat ${apel.function.name}:`, rezultat.slice(0, 300));
      messages.push({ role: "tool", tool_call_id: apel.id, content: rezultat });
    }
  }

  return MESAJ_EROARE;
}
