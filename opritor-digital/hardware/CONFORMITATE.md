# CONFORMITATE CE — note preliminare

> **AVERTISMENT: acest document NU este consultanță juridică și nu înlocuiește un organism notificat, un laborator acreditat sau un
> consultant în conformitate.** Este o hartă de lucru pentru a pregăti dosarul tehnic. Verificați textele oficiale în vigoare
> (EUR-Lex, Monitorul Oficial) și cereți o evaluare profesională înainte de prima vânzare.
> Stare informații: decembrie 2026.

## 1. Ce este produsul din punct de vedere legal

„Opritor Digital” = ansamblu de piese legate între ele, cu sistem de acționare (motor) și părți în mișcare, pentru o aplicație precisă
(poziționarea unui opritor) ⇒ **mașină în sensul Directivei 2006/42/CE și al Regulamentului (UE) 2023/1230**. Nu este el însuși un fierăstrău
și nu este o componentă de siguranță; se folosește **alături de** fierăstrău (accesoriu), fără să-i modifice funcțiile de siguranță.

**Opritorul nu comandă și nu detectează fierăstrăul.** Nu are nicio legătură electrică, mecanică sau de date cu motorul pânzei: nu pornește,
nu oprește, nu blochează și nu monitorizează fierăstrăul. Este un **accesoriu de poziționare independent**, compatibil cu orice circular
stationar de banc (MECANICA §3); **operatorul comandă fierăstrăul** prin comenzile originale ale acestuia, care rămân neatinse. Consecințe:
(a) fierăstrăul nu devine parte dintr-un „ansamblu de mașini” cu opritorul (nu există comandă comună) — fiecare își păstrează marcajul CE propriu;
(b) nu există cablaj la 230 V realizat de client sau de producător; (c) montajul mecanic (cleme/suport) nu se face prin găurirea sau
modificarea fierăstrăului și nu afectează apărătoarea pânzei, cuțitul divizor sau dispozitivul de împingere — se verifică la instalare (MECANICA §3.6).

| Act | Se aplică? | Observații |
|---|---|---|
| **Directiva Mașini 2006/42/CE** (HG 1029/2008 în RO) | **DA, până la 19.01.2027** | |
| **Regulamentul Mașini (UE) 2023/1230** | **DA, pentru produsele introduse pe piață începând cu 20.01.2027** | aplicabil direct; ținând cont de lansarea comercială, **pregătiți dosarul direct pentru Regulament**. Produsul nu apare în Anexa I (mașini cu risc ridicat) ⇒ evaluare internă (modulul A) |
| **Directiva Echipamente Radio (RED) 2014/53/UE** | **DA** — ESP32-S3 emite Wi-Fi | RED acoperă și siguranța (art. 3.1a) și EMC (art. 3.1b); **înlocuiește Directiva EMC** pentru produsele cu radio |
| **Regulamentul delegat (UE) 2022/30** (RED art. 3.3 d/e/f – securitate cibernetică) | **DA**, aplicabil din 01.08.2025 | echipament radio care poate comunica prin internet (mod STA în rețeaua de acasă/atelier, actualizări). Standarde EN 18031-1 (și -2 dacă se prelucrează date personale, -3 dacă există plăți — ex. licențe „Pro” în aplicație) |
| Directiva EMC 2014/30/UE | doar indirect | pentru variantele fără radio ar fi aplicabilă; produsul are radio ⇒ RED |
| Directiva Joasă Tensiune (LVD) 2014/35/UE | **NU** pentru opritor (24 V DC < 75 V DC) | **DA** pentru sursa de 230 V — se cumpără **componentă cu marcaj CE și declarație de conformitate proprie** (opritorul nu are alte legături la 230 V); riscurile electrice ale mașinii sunt oricum acoperite de cerințele esențiale ale Regulamentului (Anexa III, 1.5.1) |
| **RoHS** 2011/65/UE + (UE) 2015/863 | **DA** | declarații RoHS de la furnizori (TME le oferă pentru fiecare cod); lipire fără plumb; păstrați-le în dosar |
| **DEEE (WEEE)** 2012/19/UE (OUG 5/2015 în RO) | **DA** | înregistrare la **AFM** în Registrul producătorilor de EEE, marcaj „pubelă tăiată”, raportări, finanțarea colectării (prin OTR) |
| Ambalaje (Legea 249/2015) / PPWR (UE) 2025/40 | **DA** | declarație ambalaje la AFM (sau prin OTR); urmăriți calendarul PPWR |
| **GPSR** – Regulamentul (UE) 2023/988 privind siguranța generală a produselor | **DA** pentru vânzarea către consumatori (în special kitul DIY) | identificare produs, date producător, avertismente în limba română, obligații pentru vânzarea online (art. 19), raportare accidente prin Safety Business Gateway |
| Răspunderea pentru produse (Directiva (UE) 2024/2853, Legea 240/2004) | **DA** | software-ul este „produs”; recomandat **asigurare de răspundere civilă a producătorului** |

## 2. Standarde utile (pentru prezumția de conformitate și pentru proiectare)

- **EN ISO 12100** — evaluarea și reducerea riscului (baza dosarului).
- **EN 60204-1** — echipamentul electric al mașinilor (circuite PELV/SELV 24 V, culori, protecție, oprire).
- **EN ISO 13849-1/-2** — părți ale sistemelor de comandă legate de securitate: funcția E-STOP și „fără pornire neașteptată”.
  Țintă recomandată: **PL c** (vezi §4). **EN ISO 13850** — oprirea de urgență (buton conform IEC 60947-5-5, cu deschidere forțată).
- **EN ISO 14118** — prevenirea pornirii neașteptate (comenzi de la distanță prin Wi-Fi!).
- **EN ISO 13857** (distanțe de siguranță), **EN ISO 14120** (apărători), **ISO 7010** (pictograme).
- Pentru fierăstrău (contextul de utilizare): seria **EN ISO 19085** (mașini pentru prelucrarea lemnului) — opritorul nu trebuie să
  anuleze protecțiile fierăstrăului și nu trebuie să creeze risc de recul (vezi MECANICA §8).
- Radio/EMC: **EN 300 328** (2,4 GHz), **EN 301 489-1/-17**, **EN 62311** sau EN 50663 (expunere RF), **EN 62368-1** (siguranță electrică, art. 3.1a).
  Modulul ESP32-S3-WROOM-1 are rapoarte RED proprii — ajută, dar **integratorul** răspunde pentru produsul final (testele EMC se fac pe produsul complet, cu motorul în mișcare).
- **Display HMI** (Waveshare ESP32-S3-Touch-LCD-4.3): are radio propriu (Wi-Fi/BLE) ⇒ produsul final conține două echipamente radio; cereți
  furnizorului declarația CE/RED a plăcii și testați EMC/RED ansamblul complet (controler + display + cablu RS485 de 5 m). Dacă firmware-ul HMI nu
  folosește radio-ul, dezactivați-l (simplifică evaluarea RED 3.3 d/e/f pentru placa display).
- EMC mediu: EN IEC 61000-6-1 / 61000-6-3 (rezidențial, atelier mic) — recomandat, piață mai largă.
- Securitate cibernetică: **EN 18031-1** (protecția rețelei: fără parole implicite comune, autentificare, actualizări securizate, jurnalizare).

## 3. Ce trebuie să facă un vânzător/producător din România (pași practici)

1. **Firmă**: SRL/PFA cu cod CAEN potrivit (ex. 2849 – fabricarea altor mașini-unelte sau 2899 – alte mașini specifice; 4791 pentru vânzare online).
2. **Înregistrări**: AFM (producător EEE + ambalaje), contract cu un OTR (organizație de transfer a responsabilității) pentru DEEE și ambalaje.
3. **Evaluarea riscului** (EN ISO 12100) — schița de la §5, completată și semnată.
4. **Proiectare conform** cerințelor esențiale (Anexa III a Regulamentului 2023/1230): inclusiv **1.1.9 protecția împotriva coruperii** și
   **1.2.1 siguranța și fiabilitatea sistemelor de comandă** (comenzi la distanță, comportament la pierderea conexiunii, versiuni software).
5. **Încercări**: EMC/radio la un laborator acreditat (RENAR sau acreditare UE); test funcțional al E-STOP și al funcțiilor de siguranță (fișă de test per bucată).
   Cost orientativ al unei campanii EMC+RED: 15.000–40.000 lei (amortizat în BOM.md).
6. **Dosarul tehnic** (Anexa IV Regulament / Anexa VII Directivă), păstrat **10 ani**: descriere, desene (`schema.pdf`, `mecanica.pdf`),
   calcule (`CALCULE.md`), lista standardelor, evaluarea riscului, rapoarte de încercare, instrucțiuni, copia Declarației UE,
   **descrierea software-ului legat de siguranță și versiunile lui**; la cererea motivată a autorităților — și codul sursă al software-ului de siguranță
   (păstrați istoricul git și hash-urile firmware-ului livrat).
7. **Declarația UE de conformitate** (în română): Regulament Mașini + RED (+ RoHS), semnată; **marcaj CE** pe plăcuța produsului.
8. **Plăcuța**: nume și adresă producător, denumire, tip, **număr de serie**, an de fabricație, 24 V DC / putere, marcaj CE, pubelă tăiată.
9. **Instrucțiuni în limba română** (Codul consumului, Legea 296/2004; OG 21/1992): montaj, calibrare, utilizare, întreținere, riscuri reziduale,
   utilizări interzise (ex. opritorul folosit pe partea de evacuare a pânzei împreună cu ghidajul paralel — piesa prinsă între pânză și opritor). Regulamentul permite instrucțiuni digitale, dar la cerere se oferă pe hârtie gratuit.
10. **Vânzare către consumatori**: garanție legală de conformitate 2 ani (OUG 140/2021), drept de retragere 14 zile la distanță (OUG 34/2014),
    informațiile GPSR afișate în anunțul online; număr de contact pentru reclamații de siguranță; procedură de rechemare.
11. **Supraveghere post-vânzare**: registru de reclamații/incidente, actualizări de firmware de securitate (RED 3.3d), notificarea autorităților
    la riscuri grave. Autorități: **Inspecția Muncii** (mașini, utilizare profesională), **ANPC** (consumatori), **ANCOM** (echipamente radio/EMC).

### Kitul DIY — atenție
Un kit vândut pentru asamblare de către client rămâne, de regulă, **mașină introdusă pe piață de vânzător** (vânzătorul e „producătorul”):
- livrați placa OD-CTRL **asamblată și testată**, cu firmware-ul care impune siguranța (nu doar componente libere);
- instrucțiuni de montaj complete și verificări obligatorii (checklist `CABLARE.md` §5), marcaj CE pe placă/cutie și Declarația UE pentru kit;
- **nicio conexiune la 230 V realizată de client** (sursă externă certificată) și **nicio legătură cu fierăstrăul**;
Varianta „open-hardware” (fișiere publice, fără vânzare de kit) nu presupune marcaj CE din partea autorului, dar cine construiește și pune în funcțiune
o mașină pentru uz profesional devine responsabil pentru conformitatea ei.

## 4. Funcțiile de siguranță — evaluare preliminară (EN ISO 13849-1)

| Funcție | Realizare | Categorie / PL estimat | Observații pentru rev. B |
|---|---|---|---|
| **SF1 Oprire de urgență** (categoria 0, EN 60204-1) | S1 (NC, deschidere forțată) → K1 → (a) taie VM, (b) taie EN; citită de MCU | Cat. 1 cu componente „bine încercate” (Eaton M22, Omron G7SA) ⇒ **PL c** | Cat. 3 / PL d: al doilea canal (S1 cu 2 NC) + **monitorizarea contactului NC al lui K1** printr-un expandor I²C pe J12 (toți GPIO-urile devkit-ului sunt alocate) ⇒ detectarea contactelor lipite la reset |
| **SF2 Prevenirea pornirii neașteptate** | mișcare doar după homing + CONFIRM fizic (`requireConfirm`), EN implicit LOW la boot (pull-down hardware), reset E-STOP explicit | PL b–c (software + buton) | jurnal de evenimente; timeout comenzi Wi-Fi; nicio mișcare automată după reconectare |
| **SF3 Limitarea cursei** | limite soft + limitator NC (fail-safe) | PL b | |
| **SF4 Detectare blocare / abatere** | StallGuard / encoder ⇒ stop + fault | PL a | |

Funcția de oprire de urgență trebuie să rămână eficientă **independent de Wi-Fi, aplicație și firmware** — de aceea K1 acționează direct pe VM și pe EN.

## 5. Schița evaluării riscului (EN ISO 12100)

**Limitele mașinii**: utilizare în atelier (lemn, PAL, aluminiu ușor), de către adulți instruiți; operator la fierăstrău, la ≤ 1 m de pupitru;
cursă 2 m, viteză ≤ 250 mm/s, forță ≤ 42 N; 5–35 °C, praf de lemn, fără atmosferă explozivă; durată de viață 10 ani / 1.000.000 poziționări.

| # | Pericol | Situație | Gravitate | Măsuri (proiectare → protecție → informare) | Risc rezidual |
|---|---|---|---|---|---|
| 1 | Strivire/forfecare între sanie și capete | mâna pe profil în timpul mișcării | ușoară (forță ≤ 42 N) | tampoane, limitator, viteză redusă la capăt, CONFIRM fizic, E-STOP | scăzut |
| 2 | Prindere în curea/fulie/rolă | degete la capete | medie | apărători fixe, deschideri ≤ 4 mm, curea sub capac | foarte scăzut |
| 3 | Lovire de braț flip-stop | mișcare neașteptată | ușoară | SF2, avertizare sonoră (buzzer) înainte de mișcare, LED | scăzut |
| 4 | **Recul piesă** (indirect) | piesă prinsă între pânză și opritor (opritor pe evacuare + ghidaj paralel) | gravă | montaj A: opritorul doar pe partea de **alimentare**, contact paletă ≤ 40 mm, piesa iese din contact înainte de pânză (MECANICA §3.5); flip-stop; avertizare pe produs | mediu → informare obligatorie |
| 5 | Tăiere la cotă greșită ⇒ manevre suplimentare lângă pânză | pași pierduți, calibrare greșită | medie | StallGuard/encoder ⇒ fault, homing obligatoriu, verificare calibrare | scăzut |
| 6 | **Comandă de la distanță neautorizată / eronată** | alt telefon în rețea, aplicație defectă | medie | autentificare, parolă AP unică per aparat, CONFIRM fizic, watchdog jog 500 ms | scăzut |
| 7 | Electrocutare | sursa 230 V | gravă | sursă externă certificată, SELV 24 V pe placă, nicio legătură cu instalația fierăstrăului | foarte scăzut |
| 8 | Incendiu / supraîncălzire | scurtcircuit, driver | medie | siguranțe F1–F4, PTC, cutie V-0/ABS ignifug, monitorizare temperatură driver (`otpw`) | foarte scăzut |
| 9 | Perturbații EMC | motorul fierăstrăului (în apropiere, fără legătură galvanică), contactoare | — | optocuploare, filtre RC, cablu motor ecranat, test EN 61000-6-1 | scăzut |
| 10 | Praf, uzură | roți, curea | — | perii, capac, IP54, plan de întreținere | scăzut |
| 11 | Utilizare greșită previzibilă | copii, persoane neinstruite, ocolirea E-STOP | gravă | instrucțiuni, pictograme, cheie/PIN aplicație (opțional) | mediu |

**Riscuri reziduale** de trecut în manual: recul la utilizare neconformă, precizia depinde de calibrare/temperatură, piesa poate fi împinsă dacă
forța de împingere depășește ≈ 10–20 N, necesitatea opririi fierăstrăului înainte de intervenții. **Opritorul nu știe dacă pânza se rotește** — mișcările sunt permise oricând, dar doar
cu CONFIRM fizic; manualul cere: mâinile în afara traiectoriei saniei, nu reglați flip-stop-ul și nu scoateți resturi lângă pânză cu pânza în mișcare.
Montaj neconform (cleme nestrânse, șină neparalelă, suport instabil) ⇒ cote greșite — procedura de aliniere și verificare din MECANICA §3.6 este obligatorie.

## 6. Cerințe rezultate pentru echipele de firmware și aplicație

1. **Fără parole implicite comune**: parola AP Wi-Fi unică per aparat (derivată securizat/aleatoare, tipărită pe etichetă), schimbabilă de utilizator.
2. Configurația și comenzile de mișcare doar după autentificare (token de sesiune); limitarea încercărilor.
3. **Actualizări firmware semnate** (secure boot / OTA cu verificare semnătură); versiunea firmware raportată în `info` și păstrată în dosar.
4. Pierderea conexiunii ⇒ stop (deja în PROTOCOL); fără reluare automată a unei mișcări după reconectare/reboot.
5. Jurnal local al evenimentelor de siguranță (E-STOP, fault, limit, stall) cu marcaj de timp — util pentru service și supraveghere post-vânzare.
6. Datele utilizatorului (proiecte, liste) — fără date personale sau, dacă există cont/licență, politică GDPR și EN 18031-2.
7. Texte de avertizare în aplicație (prima pornire): utilizări interzise, E-STOP, calibrare.
8. **Nicio funcție legată de starea fierăstrăului** (fără interlock, fără afișare „pânză pornită”): aplicația nu trebuie să sugereze că opritorul
   oprește sau supraveghează pânza. Textul de prima pornire spune explicit: „Opritorul nu comandă fierăstrăul. Porniți și opriți pânza din comenzile fierăstrăului.”
