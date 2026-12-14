# Asistent AI: Comparator credite – documentatie

> Proiect Inteligenta Artificiala, partea a II-a. Platforma: **n8n (interfata de chat) + cod propriu (Node.js, OpenAI, MCP, SQLite)**.
> Sectiunile marcate cu [captura] trebuie completate cu capturi de ecran.

---

## a. Prezentarea platformei

### n8n
n8n este o platforma open-source de automatizare a fluxurilor de lucru (workflow automation), care poate fi folosita in cloud sau instalata local (self-hosted, inclusiv cu Docker). Facilitati principale:

- **Editor vizual de workflow-uri** – noduri conectate prin drag & drop; fiecare nod primeste si trimite date JSON.
- **Peste 400 de integrari** – Gmail, Slack, Google Sheets, baze de date (Postgres, MySQL, SQLite), HTTP Request, webhook-uri.
- **Triggere** – webhook, programare (cron), evenimente din aplicatii, **Chat Trigger** (punct de intrare pentru chatbot).
- **Noduri AI (LangChain)** – *AI Agent*, modele (OpenAI, Anthropic, Gemini, Ollama), memorie de conversatie, vector stores, *tools*.
- **MCP** – nodul *MCP Client Tool* (agentul n8n foloseste tool-uri de pe un server MCP) si *MCP Server Trigger* (n8n devine server MCP).
- **Cod propriu** – nodurile *Code* (JavaScript/Python) pentru logica personalizata.
- **Credentiale criptate**, istoric de executii, reluarea executiilor esuate, variabile de mediu.
- **Widget-ul `@n8n/chat`** – interfata de chat gata facuta (mod fereastra sau ecran complet), care se conecteaza la un webhook prin protocolul `{ action, sessionId, chatInput } → { output }`, pastreaza sesiunea si afiseaza Markdown.

### Ce folosim din n8n in acest proiect
Folosim **interfata de chat n8n** (`@n8n/chat`). In locul unui workflow n8n, mesajele ajung la un server propriu (Express) care respecta **exact protocolul webhook-ului n8n**. Astfel interfata poate fi mutata oricand pe un workflow n8n real, iar serverele noastre MCP pot fi conectate in n8n prin nodul *MCP Client Tool* (`http://<server>:3000/mcp/credite`).

### Restul platformei (cod propriu)
| Element | Rol |
| --- | --- |
| **Express 5 + TypeScript** | server web: chat, panou admin, MCP prin HTTP |
| **OpenAI (Chat Completions, function calling)** | modelul de limbaj care intelege mesajele si decide ce tool sa apeleze |
| **MCP – Model Context Protocol** | standard deschis prin care modelul primeste "unelte" (tool-uri) |
| **SQLite** | ofertele de credit, baza de cunostinte, clientii, emailurile, conversatiile |
| **Docker compose** | rulare cu o singura comanda (aplicatie + Mailpit pentru emailuri de test) |

---

## b. Tutorial de utilizare

### 1. Instalare
```bash
cp .env.example .env          # se completeaza OPENAI_API_KEY
docker compose up -d --build  # sau: yarn install && yarn dev
```
[captura: terminalul dupa pornire]

### 2. Configurarea chatbot-ului – http://localhost:3000/admin
Accesul se face cu parola de 6 cifre din `.env` (`ADMIN_PASSWORD`, implicit `123456`). [captura]
1. **Context general** – numele asistentului, compania, departamentul, mesajele de bun venit / la revedere, personalitatea. [captura]
2. **Intrebari, raspunsuri & conditii** – se adauga:
   - *FAQ*: intrebare + raspuns recomandat;
   - *Regula*: DACA conditie ATUNCI actiune (ex. "DACA clientul a spus venitul ATUNCI verifica gradul de indatorare de 40%");
   - *Intrebare*: ce intreaba agentul clientul si cand (ex. "Ce avans poti plati?" cand creditul e ipotecar). [captura]
3. **Oferte credit** – bancile/produsele comparate de agent (dobanda, DAE, comisioane, limite). [captura]
4. **MCP & Prompt** – se verifica tool-urile disponibile si promptul final generat. [captura]

### 3. Folosirea chat-ului – http://localhost:3000
Pe site-ul "Comparator credite", chat-ul se deschide intr-o fereastra modala, din butonul "Vorbeste cu un consultant virtual" sau din butonul "Consultanta online" din colt. Clientul scrie liber, in limba romana; agentul raspunde profesionist, fara diacritice si fara emoticoane, si propune sugestii dupa fiecare mesaj. [captura]

### 4. Urmarirea rezultatelor
- **Clienti** – datele lasate de clienti pentru consultanti. [captura]
- **Emailuri** – ofertele trimise (in Docker se vad si in Mailpit: http://localhost:8025). [captura]
- **Conversatii** – istoricul complet al fiecarei sesiuni. [captura]

---

## c. Agentul chatbot "Credi"

### Scop
Faciliteaza activitatea **Departamentului de Consultanta Credite – Retail** al unui broker de credite: preia primul contact cu clientul, compara automat ofertele bancilor partenere, calculeaza costurile, verifica eligibilitatea si transmite consultantilor clientii calificati (lead-uri), impreuna cu oferta trimisa pe email.

### Obiective
1. Reducerea timpului petrecut de consultanti cu intrebari repetitive (FAQ, calcule de rata).
2. Compararea obiectiva a ofertelor dupa **costul total**, nu doar dupa dobanda.
3. Calificarea clientilor (tip credit, suma, perioada, venit) inainte de contactul cu un consultant.
4. Colectarea datelor de contact cu **acord GDPR** explicit.
5. Disponibilitate 24/7 si raspunsuri consecvente, configurabile din /admin fara programare.

### Scopurile utilizatorului (minim 6)
| # | Scopul clientului | Cum il rezolva agentul |
| --- | --- | --- |
| 1 | Sa compare oferte de credit | MCP `compara_credite` |
| 2 | Sa afle rata lunara | MCP `calculeaza_rata` |
| 3 | Sa verifice daca e eligibil | grad de indatorare ≤ 40% din venit (in `compara_credite`) |
| 4 | Sa inteleaga termenii (DAE, IRCC, fixa/variabila, refinantare) | baza de cunostinte (FAQ) |
| 5 | Sa afle documentele si pasii necesari | baza de cunostinte (FAQ) |
| 6 | Sa fie contactat de un consultant | MCP `inregistreaza_client` (cu acord GDPR) |
| 7 | Sa primeasca oferta pe email | MCP `trimite_email` |
| 8 | Sa afle despre rambursarea anticipata | baza de cunostinte (FAQ) |

### Proiectare
```mermaid
sequenceDiagram
  participant C as Client (n8n chat)
  participant S as Server Express
  participant DB as SQLite
  participant AI as OpenAI
  participant MCP as Servere MCP
  C->>S: POST /api/chat {sessionId, chatInput}
  S->>DB: istoric conversatie + context/reguli din /admin
  S->>AI: prompt de sistem + istoric + mesaj + lista tool-uri MCP
  loop max 5 runde
    AI-->>S: cere un tool (ex. compara_credite)
    S->>MCP: callTool
    MCP->>DB: interogare / inserare
    MCP-->>S: rezultat
    S->>AI: rezultatul tool-ului
  end
  AI-->>S: raspuns final + sugestii
  S->>DB: salveaza mesajele
  S-->>C: { output }
```

### Elemente de AI
- **Model de limbaj (LLM)** – intelegerea limbajului natural, inclusiv mesaje incomplete sau cu greseli.
- **Function calling / agent cu tool-uri** – modelul decide singur ce tool MCP sa apeleze si cu ce parametri.
- **Prompt engineering** – promptul de sistem este generat din baza de cunostinte (FAQ, reguli DACA–ATUNCI, intrebari de calificare).
- **Memorie conversationala** – istoricul sesiunii este trimis modelului, deci agentul isi aminteste suma, venitul etc.
- **Reguli de siguranta** – fara date personale fara acord, fara garantii de aprobare, emailuri doar catre clienti inregistrati.

### Schema interactiunilor
```mermaid
stateDiagram-v2
  [*] --> Intampinare
  Intampinare --> Intentie: mesaj client
  Intentie --> Comparare: vrea oferte
  Intentie --> CalculRata: vrea rata
  Intentie --> Informatii: intrebare FAQ
  Intentie --> Clarificare: mesaj neclar
  Intentie --> InAfaraSubiectului: alt subiect
  Clarificare --> Intentie
  InAfaraSubiectului --> Intentie
  Comparare --> DateLipsa: lipsesc tip/suma/perioada/venit
  DateLipsa --> Comparare
  Comparare --> Eligibilitate
  Eligibilitate --> Consultant: vrea sa fie contactat
  Comparare --> Email: vrea oferta pe email
  Consultant --> AcordGDPR
  Email --> AcordGDPR
  AcordGDPR --> Inregistrare: da
  AcordGDPR --> Intentie: nu
  Inregistrare --> TrimiteEmail
  TrimiteEmail --> Intentie
  CalculRata --> Intentie
  Informatii --> Intentie
  Intentie --> LaRevedere: multumesc / pa
  LaRevedere --> [*]
```

### Respectarea cerintelor minime
| Cerinta | Implementare |
| --- | --- |
| nu se blocheaza | timeout la OpenAI, reincercare, mesaj de rezerva cu sugestii la orice eroare |
| nu cicleaza la infinit | maxim 5 runde de tool-uri pe mesaj, apoi raspuns fortat fara tool-uri |
| raspunde orice ar scrie utilizatorul | regula "in afara subiectului", mesaj gol tratat separat, sugestii la fiecare raspuns |
| clarificare daca nu intelege | regula "mesaj neclar → cere clarificare + 2–3 variante" |
| mesaj de intampinare | `mesaj_bun_venit` din /admin, afisat la deschiderea chat-ului |
| mesaj de la revedere | `mesaj_la_revedere` din /admin, folosit cand clientul incheie |

### Exemplu de rulare – scenariu de test (30+ interactiuni)
[capturi din chat pentru fiecare grup de interactiuni]

| # | Mesajul clientului | Comportament asteptat |
| --- | --- | --- |
| 1 | *(deschide chat-ul)* | mesajul de bun venit cu cele 6 optiuni |
| 2 | salut | salut + intreaba cu ce poate ajuta, sugestii |
| 3 | vreau un credit | intreaba tipul creditului |
| 4 | personal | intreaba suma |
| 5 | 40 de mii | intreaba perioada |
| 6 | 4 ani | intreaba venitul (sau compara direct) |
| 7 | castig 5000 net | `compara_credite` → top 3 oferte, rata, DAE, cost total, eligibil |
| 8 | care e cea mai buna? | explica alegerea dupa costul total |
| 9 | ce inseamna DAE? | FAQ DAE |
| 10 | si daca iau pe 5 ani? | recalculeaza pentru 60 de luni |
| 11 | cat as plati pentru 100000 cu 7% pe 10 ani? | `calculeaza_rata` |
| 12 | sunt eligibil pentru 200000? | grad de indatorare > 40% → propune suma mai mica / perioada mai lunga |
| 13 | am si un card cu rata 500 lei | recalculeaza eligibilitatea cu alte rate |
| 14 | fixa sau variabila? | FAQ dobanda fixa/variabila |
| 15 | ce e IRCC? | FAQ IRCC |
| 16 | vreau sa-mi cumpar o casa | intreaba suma, perioada, avansul |
| 17 | 350000, 30 de ani, avans 20% | `compara_credite` ipotecar |
| 18 | ce acte imi trebuie? | FAQ documente |
| 19 | cat dureaza aprobarea? | FAQ durata |
| 20 | pot da banii mai repede inapoi? | FAQ rambursare anticipata |
| 21 | am un credit vechi cu dobanda mare | explica refinantarea, intreaba suma ramasa |
| 22 | asdfgh | cere clarificare + variante |
| 23 | care e capitala Frantei? | in afara subiectului → revine la credite |
| 24 | esti prost | ramane politicos, ofera ajutor |
| 25 | e sigur ca primesc creditul? | nu garanteaza; decizia apartine bancii |
| 26 | am 17 ani | nu poate contracta credit |
| 27 | trimite-mi oferta pe mail | cere nume, email, acord GDPR |
| 28 | Ion Popescu, ion@exemplu.ro, 0722000000 | cere acordul GDPR |
| 29 | da, sunt de acord | `inregistreaza_client` |
| 30 | *(continuare)* | `trimite_email` cu rezumatul ofertelor |
| 31 | vreau sa ma sune un consultant | confirma ca datele sunt inregistrate |
| 32 | cat costa consultanta? | FAQ: gratuita |
| 33 | mersi, asta e tot | mesajul de la revedere, fara sugestii |

### Link pentru rulare
- Local: http://localhost:3000 (chat) si http://localhost:3000/admin
- Online: *(se completeaza dupa deploy)*
