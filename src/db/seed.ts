import type { DatabaseSync } from "node:sqlite";

// Date de pornire pentru demonstratie. Bancile si dobanzile sunt FICTIVE.
// Se insereaza doar daca tabelele sunt goale; apoi totul se editeaza din /admin.

const SETARI: Record<string, string> = {
  nume_asistent: "Credi",
  companie: "CreditCompare Broker (companie fictiva, demo)",
  departament: "Departamentul de Consultanta Credite - Retail",
  mesaj_bun_venit:
    "Buna! Sunt CrediBot, asistentul virtual de consultanta credite.\n" +
    "Te pot ajuta sa:\n" +
    "1. compari oferte de credit\n" +
    "2. calculezi rata lunara\n" +
    "3. verifici daca esti eligibil\n" +
    "4. afli ce documente iti trebuie\n" +
    "5. lasi datele pentru un consultant\n" +
    "6. primesti oferta pe email\n" +
    "Cu ce incepem?",
  mesaj_la_revedere:
    "Multumesc ca ai folosit CrediBot! Daca ai lasat datele, un consultant te contacteaza in cel mult 24 de ore lucratoare. O zi frumoasa!",
  context_general:
    "Esti un consultant de credite prietenos si profesionist. Clientii sunt persoane fizice din Romania " +
    "care cauta un credit (personal, ipotecar, auto sau refinantare). Explici simplu, fara jargon, " +
    "si dai mereu cifre concrete calculate cu tool-urile disponibile. Toate sumele sunt in lei (RON).",
};

type Cunostinta = [
  tip: "faq" | "regula" | "intrebare",
  categorie: string,
  intrebare: string,
  raspuns: string,
  conditie: string,
  prioritate: number,
];

const CUNOSTINTE: Cunostinta[] = [
  // --- Scop 1: comparare oferte ---
  [
    "regula",
    "comparare",
    "",
    "Foloseste tool-ul compara_credite si prezinta primele 3 oferte intr-o lista, cu rata lunara, DAE si costul total.",
    "Clientul vrea sa compare oferte si ai aflat tipul creditului, suma si perioada",
    10,
  ],
  [
    "intrebare",
    "comparare",
    "Ce tip de credit te intereseaza: personal, ipotecar, auto sau refinantare?",
    "",
    "Clientul vrea o oferta dar nu a spus tipul creditului",
    9,
  ],
  [
    "intrebare",
    "comparare",
    "Ce suma ai vrea sa imprumuti?",
    "",
    "Lipseste suma dorita",
    9,
  ],
  [
    "intrebare",
    "comparare",
    "Pe ce perioada ai vrea sa rambursezi creditul (in luni sau ani)?",
    "",
    "Lipseste perioada",
    9,
  ],
  [
    "faq",
    "comparare",
    "Care este cea mai buna oferta?",
    "Cea mai buna oferta este cea cu costul total cel mai mic (suma tuturor ratelor si comisioanelor), nu neaparat cea cu dobanda cea mai mica. Compar ofertele dupa DAE si cost total.",
    "",
    5,
  ],
  [
    "faq",
    "comparare",
    "De ce difera dobanda de DAE?",
    "Dobanda este doar costul banilor imprumutati. DAE (Dobanda Anuala Efectiva) include si comisioanele si asigurarile obligatorii, deci arata costul real. Compara intotdeauna DAE.",
    "",
    5,
  ],

  // --- Scop 2: calcul rata ---
  [
    "regula",
    "calcul",
    "",
    "Foloseste tool-ul calculeaza_rata si explica rata lunara, totalul de plata si costul total.",
    "Clientul cere rata pentru o suma, o dobanda si o perioada date",
    8,
  ],
  [
    "faq",
    "calcul",
    "Cum se calculeaza rata lunara?",
    "Pentru rate egale se foloseste formula anuitatii: rata = S x r / (1 - (1 + r)^-n), unde S este suma, r dobanda lunara si n numarul de luni. Iti pot face calculul pe loc.",
    "",
    4,
  ],
  [
    "faq",
    "calcul",
    "Ce inseamna rate egale si rate descrescatoare?",
    "La rate egale plata lunara e aceeasi pe toata perioada. La rate descrescatoare principalul se ramburseaza in transe egale, deci primele rate sunt mai mari, dar costul total e mai mic.",
    "",
    3,
  ],

  // --- Scop 3: eligibilitate ---
  [
    "regula",
    "eligibilitate",
    "",
    "Rata lunara totala (inclusiv alte credite) nu poate depasi 40% din venitul net lunar (limita BNR pentru grad de indatorare). Daca este depasita, propune o suma mai mica sau o perioada mai lunga.",
    "Clientul a spus venitul lunar",
    10,
  ],
  [
    "intrebare",
    "eligibilitate",
    "Care este venitul tau net lunar? Ai si alte credite in derulare (ce rata platesti)?",
    "",
    "Clientul vrea sa stie daca este eligibil sau ai nevoie de venit pentru comparatie",
    8,
  ],
  [
    "faq",
    "eligibilitate",
    "Ce este gradul de indatorare?",
    "Gradul de indatorare este procentul din venitul net lunar folosit pentru plata ratelor. In Romania, limita este 40% pentru credite in lei (20% pentru credite in valuta).",
    "",
    5,
  ],
  [
    "faq",
    "eligibilitate",
    "Pot lua credit daca am istoric negativ la Biroul de Credit?",
    "Este mai dificil. Bancile verifica istoricul din ultimii 4 ani. Un consultant iti poate analiza situatia: lasa-mi datele de contact si te va suna.",
    "",
    4,
  ],
  [
    "faq",
    "eligibilitate",
    "Pot lua credit daca lucrez in strainatate sau am venituri din PFA?",
    "Da, multe banci accepta si venituri din strainatate, PFA, drepturi de autor sau chirii, dar cer documente suplimentare. Un consultant iti poate spune exact ce banca accepta situatia ta.",
    "",
    3,
  ],
  [
    "regula",
    "eligibilitate",
    "",
    "Spune-i politicos ca nu poate contracta un credit si incheie subiectul.",
    "Clientul spune ca are sub 18 ani",
    10,
  ],

  // --- Scop 4: informatii despre credite si termeni ---
  [
    "faq",
    "informatii",
    "Ce este IRCC?",
    "IRCC (Indicele de Referinta pentru Creditele Consumatorilor) este indicele folosit pentru dobanzile variabile in lei. Dobanda variabila = IRCC + marja fixa a bancii.",
    "",
    4,
  ],
  [
    "faq",
    "informatii",
    "Dobanda fixa sau variabila?",
    "Dobanda fixa iti da rate previzibile, dar de obicei e putin mai mare la inceput. Dobanda variabila poate scadea sau creste in functie de IRCC. Pentru perioade lungi multi clienti aleg fixa primii 3-5 ani.",
    "",
    4,
  ],
  [
    "faq",
    "informatii",
    "Ce este creditul ipotecar?",
    "Creditul ipotecar finanteaza cumpararea sau constructia unei locuinte, are o ipoteca pe imobil ca garantie si se acorda pe perioade lungi (pana la 30 de ani), cu dobanzi mai mici. Avansul minim este de obicei 15%.",
    "",
    4,
  ],
  [
    "faq",
    "informatii",
    "Ce este creditul de nevoi personale?",
    "Este un credit fara garantii, pentru orice scop, cu sume de pana la cateva sute de mii de lei si perioade de pana la 5-10 ani. Dobanda este mai mare decat la ipotecar.",
    "",
    4,
  ],
  [
    "faq",
    "informatii",
    "Ce este refinantarea?",
    "Refinantarea inseamna sa iei un credit nou, de obicei cu dobanda mai mica, din care inchizi unul sau mai multe credite existente. Poti reduce rata lunara sau costul total.",
    "",
    4,
  ],
  [
    "intrebare",
    "informatii",
    "Ce avans poti plati (procent sau suma)?",
    "",
    "Clientul vrea credit ipotecar sau auto",
    7,
  ],

  // --- Scop 5: documente si pasi ---
  [
    "faq",
    "documente",
    "Ce documente imi trebuie pentru credit?",
    "De regula: act de identitate, adeverinta de venit sau extrase de cont (pentru salariati), iar pentru ipotecar si documentele imobilului (contract de vanzare, extras de carte funciara, evaluare). Lista exacta depinde de banca.",
    "",
    5,
  ],
  [
    "faq",
    "documente",
    "Care sunt pasii pentru a obtine un credit?",
    "1) Alegi oferta potrivita, 2) depui documentele, 3) banca face analiza (1-5 zile), 4) primesti aprobarea, 5) semnezi contractul si primesti banii. Te putem ajuta cu fiecare pas.",
    "",
    5,
  ],
  [
    "faq",
    "documente",
    "Cat dureaza aprobarea unui credit?",
    "Pentru un credit de nevoi personale aprobarea poate dura de la cateva ore la 2-3 zile. Pentru un credit ipotecar, 1-3 saptamani, inclusiv evaluarea imobilului.",
    "",
    4,
  ],

  // --- Scop 6: inregistrare date / consultant ---
  [
    "regula",
    "consultant",
    "",
    "Cere numele, emailul si telefonul, apoi cere explicit acordul pentru prelucrarea datelor (GDPR). Doar dupa acord foloseste tool-ul inregistreaza_client.",
    "Clientul vrea sa fie contactat de un consultant sau sa aplice",
    10,
  ],
  [
    "intrebare",
    "consultant",
    "Imi poti spune numele, adresa de email si un numar de telefon la care te poate contacta un consultant?",
    "",
    "Clientul vrea sa fie contactat",
    8,
  ],
  [
    "intrebare",
    "consultant",
    "Esti de acord ca datele tale sa fie prelucrate de CreditCompare pentru a fi contactat de un consultant? (da/nu)",
    "",
    "Ai primit datele de contact dar nu ai acordul GDPR",
    9,
  ],
  [
    "faq",
    "consultant",
    "Cat costa consultanta?",
    "Consultanta este gratuita pentru client; brokerul este platit de banca partenera.",
    "",
    4,
  ],

  // --- Scop 7: oferta pe email ---
  [
    "regula",
    "email",
    "",
    "Inregistreaza intai clientul (cu acord GDPR), apoi trimite cu tool-ul trimite_email un rezumat clar al ofertelor discutate.",
    "Clientul vrea oferta pe email",
    10,
  ],
  [
    "faq",
    "email",
    "Imi puteti trimite oferta pe email?",
    "Sigur! Am nevoie de numele tau, adresa de email si acordul pentru prelucrarea datelor, apoi iti trimit rezumatul ofertelor.",
    "",
    5,
  ],

  // --- Scop 8: rambursare anticipata ---
  [
    "faq",
    "rambursare",
    "Pot rambursa creditul inainte de termen?",
    "Da. La creditele cu dobanda variabila rambursarea anticipata este fara comision; la cele cu dobanda fixa comisionul este de maximum 1% (sau 0,5% daca a mai ramas sub 1 an).",
    "",
    4,
  ],

  // --- Reguli de conversatie (cerinte: fara blocaje, clarificare, salut, la revedere) ---
  [
    "regula",
    "conversatie",
    "",
    "Cere politicos o clarificare si ofera 2-3 variante de raspuns posibile.",
    "Mesajul clientului este neclar, ambiguu sau prea scurt",
    10,
  ],
  [
    "regula",
    "conversatie",
    "",
    "Spune ca subiectul nu tine de credite si readu discutia catre cele 6 lucruri cu care poti ajuta.",
    "Clientul intreaba ceva care nu are legatura cu creditele",
    9,
  ],
  [
    "regula",
    "conversatie",
    "",
    "Raspunde cu mesajul de la revedere din setari si nu mai pune alte intrebari.",
    "Clientul isi ia la revedere, multumeste si spune ca a terminat, sau scrie 'pa'",
    10,
  ],
  [
    "regula",
    "conversatie",
    "",
    "Ramai calm si politicos, nu raspunde la provocari si ofera din nou ajutor cu creditele.",
    "Clientul este nepoliticos sau foloseste limbaj vulgar",
    8,
  ],
  [
    "regula",
    "conversatie",
    "",
    "Nu oferi garantii de aprobare. Spune ca decizia finala apartine bancii.",
    "Clientul intreaba daca este sigur ca va primi creditul",
    7,
  ],
];

type Oferta = [
  banca: string,
  produs: string,
  tip: string,
  dobanda: number,
  tipDobanda: string,
  dae: number,
  comAnaliza: number,
  comAdmin: number,
  sumaMin: number,
  sumaMax: number,
  perMin: number,
  perMax: number,
  venitMin: number,
  obs: string,
];

const OFERTE: Oferta[] = [
  [
    "Banca Alfa",
    "Alfa Nevoi Personale",
    "personal",
    8.9,
    "fixa",
    9.6,
    0,
    0,
    5000,
    200000,
    12,
    60,
    2500,
    "Fara comision de analiza; aprobare online",
  ],
  [
    "Banca Beta",
    "Beta Credit Rapid",
    "personal",
    9.5,
    "fixa",
    10.4,
    250,
    10,
    3000,
    100000,
    6,
    60,
    2000,
    "Aprobare in aceeasi zi",
  ],
  [
    "Banca Gama",
    "Gama Personal Flex",
    "personal",
    7.99,
    "variabila",
    9.1,
    300,
    15,
    10000,
    250000,
    12,
    120,
    3000,
    "Dobanda variabila IRCC + marja",
  ],
  [
    "Banca Delta",
    "Delta Easy Credit",
    "personal",
    10.9,
    "fixa",
    11.8,
    0,
    0,
    1000,
    50000,
    6,
    48,
    1500,
    "Accepta venituri mici",
  ],
  [
    "Banca Alfa",
    "Alfa Casa Mea",
    "ipotecar",
    5.9,
    "fixa",
    6.4,
    500,
    0,
    50000,
    1500000,
    60,
    360,
    4000,
    "Dobanda fixa primii 5 ani; avans minim 15%",
  ],
  [
    "Banca Gama",
    "Gama Ipotecar Verde",
    "ipotecar",
    5.4,
    "variabila",
    6.1,
    800,
    0,
    80000,
    2000000,
    60,
    360,
    5000,
    "Pentru locuinte cu certificat energetic A",
  ],
  [
    "Banca Epsilon",
    "Epsilon Locuinta",
    "ipotecar",
    6.2,
    "fixa",
    6.9,
    0,
    20,
    50000,
    1200000,
    60,
    300,
    3500,
    "Fara comision de analiza",
  ],
  [
    "Banca Beta",
    "Beta Auto Nou",
    "auto",
    7.5,
    "fixa",
    8.3,
    200,
    0,
    10000,
    300000,
    12,
    84,
    3000,
    "Avans minim 10%",
  ],
  [
    "Banca Delta",
    "Delta Auto Rulat",
    "auto",
    8.9,
    "fixa",
    9.8,
    150,
    10,
    5000,
    150000,
    12,
    72,
    2500,
    "Masini de maxim 10 ani",
  ],
  [
    "Banca Epsilon",
    "Epsilon Refinantare",
    "refinantare",
    7.2,
    "fixa",
    7.9,
    0,
    0,
    10000,
    300000,
    12,
    120,
    3000,
    "Preia credite de la alte banci fara comision",
  ],
  [
    "Banca Alfa",
    "Alfa Refinantare Plus",
    "refinantare",
    6.9,
    "variabila",
    7.6,
    300,
    0,
    20000,
    400000,
    12,
    120,
    3500,
    "Poate include si cardurile de credit",
  ],
];

export function seed(db: DatabaseSync): void {
  const insertSetare = db.prepare(
    "INSERT OR IGNORE INTO setari (cheie, valoare) VALUES (?, ?)",
  );
  for (const [cheie, valoare] of Object.entries(SETARI))
    insertSetare.run(cheie, valoare);

  const { n: nrCunostinte } = db
    .prepare("SELECT COUNT(*) AS n FROM cunostinte")
    .get() as { n: number };
  if (nrCunostinte === 0) {
    const ins = db.prepare(
      "INSERT INTO cunostinte (tip, categorie, intrebare, raspuns, conditie, prioritate) VALUES (?, ?, ?, ?, ?, ?)",
    );
    for (const c of CUNOSTINTE) ins.run(...c);
  }

  const { n: nrOferte } = db
    .prepare("SELECT COUNT(*) AS n FROM oferte_credit")
    .get() as { n: number };
  if (nrOferte === 0) {
    const ins = db.prepare(`
      INSERT INTO oferte_credit (banca, produs, tip, dobanda_anuala, tip_dobanda, dae, comision_analiza,
        comision_administrare, suma_min, suma_max, perioada_min_luni, perioada_max_luni, venit_minim, observatii)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    for (const o of OFERTE) ins.run(...o);
  }
}
