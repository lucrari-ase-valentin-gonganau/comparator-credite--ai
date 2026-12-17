# Asistent AI: Comparator credite

Chatbot demonstrativ pentru **Departamentul de Consultanta Credite** al unui broker de credite (fictiv).
Clientul discuta cu asistentul "Credi", care compara oferte de credit dintr-o baza de date SQLite,
calculeaza rate, verifica eligibilitatea, inregistreaza datele clientului si ii trimite oferta pe email.

| Componenta | Tehnologie |
| --- | --- |
| Interfata de chat | widget-ul [`@n8n/chat`](https://www.npmjs.com/package/@n8n/chat) (doar UI-ul n8n), intr-un modal |
| Tema | Bootstrap 5 (site, login, /admin) |
| Server | Node.js 24 LTS, Express 5, TypeScript |
| AI | OpenAI Chat Completions + function calling |
| Tool-uri | 3 servere **MCP** (Model Context Protocol) |
| Baza de date | SQLite (`node:sqlite`, fara dependente native) |
| Deploy | Dockerfile + docker compose (+ Mailpit pentru emailuri de test) |

## Arhitectura

```mermaid
flowchart LR
  U[Client in browser] -->|n8n chat widget| C["/api/chat<br/>(protocol webhook n8n)"]
  A[Administrator] --> AD["/admin"]
  C --> AG[Agent OpenAI]
  AG -->|prompt de sistem| DB[(SQLite)]
  AG -->|client MCP| M1[MCP comparator-credite]
  AG -->|client MCP| M2[MCP inregistrare-clienti]
  AG -->|client MCP| M3[MCP trimitere-email]
  M1 --> DB
  M2 --> DB
  M3 --> DB
  M3 -->|SMTP| MP[Mailpit / SMTP real]
  AD --> DB
```

- Widget-ul n8n chat trimite mesajele la `/api/chat` folosind **acelasi protocol ca un webhook "Chat Trigger" din n8n**
  (`{ action, sessionId, chatInput }` → `{ output }`).
- Agentul construieste promptul de sistem din ce s-a configurat in **/admin** (context, intrebari, raspunsuri, conditii).
- Agentul este **client MCP** pentru cele 3 servere MCP si le expune modelului OpenAI ca "function tools".
- Aceleasi servere MCP sunt disponibile si prin HTTP la `/mcp/credite`, `/mcp/clienti`, `/mcp/email`
  (pot fi folosite din n8n cu nodul *MCP Client Tool*, din MCP Inspector sau din Claude Desktop).

### Tool-uri MCP

| Server | Tool | Ce face |
| --- | --- | --- |
| `comparator-credite` | `compara_credite` | cauta ofertele potrivite, calculeaza rata, costul total si eligibilitatea (grad de indatorare ≤ 40%) |
| | `calculeaza_rata` | rata lunara, total de plata, dobanda totala, venitul minim recomandat |
| | `lista_oferte` | listeaza ofertele active |
| `inregistrare-clienti` | `inregistreaza_client` | salveaza datele clientului (doar cu acord GDPR) |
| | `cauta_client` | cauta un client dupa email |
| `trimitere-email` | `trimite_email` | trimite email **doar** clientilor inregistrati (SMTP sau simulat) |

## Pornire locala

```bash
cp .env.example .env      # completeaza OPENAI_API_KEY
yarn install
yarn dev                  # http://localhost:3000  si  http://localhost:3000/admin
```

Fara cheie OpenAI se poate testa cu [Ollama](https://ollama.com) local (orice model cu suport "tools"):

```bash
OPENAI_BASE_URL=http://localhost:11434/v1
OPENAI_MODEL=qwen3.8:27b-mlx
OPENAI_REASONING_EFFORT=none
AGENT_TIMEOUT_MS=120000
```

In Docker, adresa devine `http://host.docker.internal:11434/v1`.

Baza de date se creeaza automat in `data/app.db`, cu date demo (oferte fictive + 36 de intrebari/reguli).
Pentru a reporni de la zero, sterge folderul `data/`.

## Deploy cu Docker

```bash
cp .env.example .env      # completeaza OPENAI_API_KEY
docker compose up -d --build
```

- Chat: http://localhost:3000
- Admin: http://localhost:3000/admin
- Mailpit (inbox de test): http://localhost:8025

Datele SQLite sunt pastrate in volumul `app-data`.

### Deploy pe VPS (productie)

```bash
./build.sh
```

Scriptul construieste imaginea `linux/amd64` pe calculatorul local, o copiaza pe VPS prin docker context-ul
`personal-vps` (`docker save | docker load` peste SSH) si porneste `docker-compose.prod.yml`.
Containerul `comparator-credite--ai` intra in reteaua `apps-network`, unde Caddy face
`reverse_proxy comparator-credite--ai:3000` pentru https://comparator-credite--ai.gonganau.ro.
Variabilele din `.env` sunt citite local si trimise containerului; fisierul `.env` nu se copiaza pe VPS.

## Email (SMTP)

Toate setarile se iau din `.env`. La pornire, serverul afiseaza ce SMTP a citit si daca se poate conecta.

| Varianta | `.env` |
| --- | --- |
| simulat (implicit) | `SMTP_HOST=` gol → emailurile apar doar in /admin → Emailuri |
| Mailpit + `yarn dev` | `SMTP_HOST=localhost`, `SMTP_PORT=1025` (porneste Mailpit cu `docker compose up -d mailpit`) |
| Mailpit + docker compose | `SMTP_HOST=mailpit`, `SMTP_PORT=1025` |
| Gmail (emailuri reale) | `SMTP_HOST=smtp.gmail.com`, `SMTP_PORT=587`, `SMTP_USER=adresa@gmail.com`, `SMTP_PASS=` [parola de aplicatie](https://myaccount.google.com/apppasswords) |

Agentul trimite emailuri doar clientilor inregistrati in chat (cu acord GDPR).

## Panoul /admin

Protejat cu o parola de 6 cifre: `ADMIN_PASSWORD` din `.env`, implicit `123456`. Dupa 5 parole gresite, accesul se blocheaza 1 minut. Taburi:

- **Context general** – numele asistentului, compania, departamentul, mesajul de bun venit si de la revedere, personalitatea.
- **Intrebari, raspunsuri & conditii** – trei tipuri de intrari:
  - `faq` – intrebare frecventa + raspuns recomandat;
  - `regula` – **DACA** conditie **ATUNCI** actiune/raspuns;
  - `intrebare` – intrebare pe care agentul o pune clientului (optional, doar cand e indeplinita o conditie).
- **Oferte credit** – datele folosite de MCP-ul comparator.
- **Clienti**, **Emailuri**, **Conversatii** – ce a inregistrat agentul.
- **MCP & Prompt** – lista tool-urilor MCP si promptul de sistem generat.

## Robustete (cerintele agentului)

- mesaj de intampinare la deschiderea chat-ului si mesaj de la revedere la final;
- maxim `AGENT_MAX_TOOL_ROUNDS` apeluri de tool-uri pe mesaj, apoi raspuns fortat (fara bucle infinite);
- timeout la OpenAI + mesaj de rezerva cu sugestii daca apare o eroare (agentul nu se blocheaza);
- fiecare raspuns se incheie cu "Sugestii:"; la mesaje neclare agentul cere clarificari;
- raspunsuri profesionale, fara diacritice si fara emoticoane.

## Structura proiectului

```
src/
  server.ts          Express: chat, admin, MCP prin HTTP, fisiere statice
  agent.ts           promptul de sistem + bucla OpenAI cu tool-uri
  config.ts          variabile de mediu
  ai.ts              clientul OpenAI
  db/                SQLite: schema, date demo, interogari
  mcp/               serverele MCP + hub-ul (client MCP in-process)
  routes/            /api/chat (protocol n8n) si /api/admin
  auth.ts            parola (PIN) pentru /admin
public/              site-ul (chat n8n in modal), login si panoul /admin – Bootstrap
docs/                documentatia proiectului
```
