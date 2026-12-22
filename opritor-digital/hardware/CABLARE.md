# CABLARE — ghid pas cu pas (pentru începători)

> Fișier generat de `tools/gen_cablare.py` (împreună cu desenele). Nu editați manual — modificați scriptul și rulați `python3 hardware/tools/gen_cablare.py`.

Desenul complet, fir cu fir: [`cablare-complet.pdf`](cablare-complet.pdf) / [`cablare-complet.png`](cablare-complet.png). Lista tuturor firelor: [`lista-fire.csv`](lista-fire.csv). Schema electrică: [`schema.pdf`](schema.pdf). Pini: [`PINOUT.md`](PINOUT.md). Piese: [`BOM.md`](BOM.md). Display: [`DISPLAY.md`](DISPLAY.md). Mecanică: [`MECANICA.md`](MECANICA.md).

> **Construiți primul exemplar acasă, fără placa PCB?** Interiorul cutiei se face din **module** (ESP32 pe placă de borne, driver pe placă-adaptor, optocuploare, releu pe șină DIN): urmați [`CABLARE-MODULE.md`](CABLARE-MODULE.md) / [`cablare-module.pdf`](cablare-module.pdf). Placa OD-CTRL desenată aici este varianta „produs asamblat” — **PCB: de proiectat (KiCad) — etapa următoare**. Exteriorul (sursă, motor, senzori, pupitru, display) este identic în ambele variante.

> ⚠ **Reguli de bază**
> 1. Lucrați **numai cu sursa scoasă din priză**. Condensatoarele de 470 µF se descarcă în câteva secunde — așteptați ca LED-ul POWER să se stingă.
> 2. **Nu conectați/deconectați niciodată motorul cu driverul alimentat** — TMC2209 se distruge instantaneu.
> 3. **Zona 230 V** (doar la varianta B de alimentare) — **numai electrician autorizat**. Varianta A (kit) nu cere nicio lucrare la 230 V.
> 4. **Opritorul nu se leagă de fierăstrău**: nu comandă și nu detectează pânza. Fierăstrăul rămâne cablat exact ca de la producător; îl porniți și opriți dumneavoastră.
> 5. Toate firele liţate din borne cu șurub se termină cu **ferule**; fiecare fir primește la ambele capete **inelul de marcaj** cu ID-ul lui (W01…W46).

**Montaj stânga / dreapta, motor la oricare capăt** (MECANICA §3.4): cablarea este identică. Montajul pe stânga = aceeași șină rotită 180°; nu se schimbă niciun fir. Cu motorul la capătul îndepărtat de pânză se folosește prelungitorul de cablu motor de 3 m (BOM, opțional) și se setează `invertDir = true` în aplicație; HOME rămâne la capătul dinspre pânză, limitatorul la capătul îndepărtat. **Nu există niciun cablu spre fierăstrău.**

## Cum folosiți acest ghid
Faceți pașii **în ordine**. La fiecare pas: (1) priviți imaginea — doar firele pasului sunt colorate; (2) puneți firele din tabel, unul câte unul, bifându-le; (3) faceți măsurătorile din caseta **Verifică** — nu treceți mai departe până nu ies valorile corecte.

| Secțiune | Tip | Terminație |
|---|---|---|
| 0,75 mm² (AWG 18) | fir liţat roșu/negru | ferulă 0,75 în borne cu șurub |
| 0,5 mm² (AWG 20) | cablu HMI LiYCY-TP 2×2×0,5 | ferulă 0,5 / lipit |
| 0,34 mm² (AWG 22) | motor (fire interne + cablu LiYCY 4×0,34) | pin JST-XH crimpat / lipit în GX16 |
| 0,25 mm² (AWG 24) | senzori, butoane, LED | pin JST-XH crimpat / ferulă 0,25 |

Unelte generale: multimetru, șurubelnițe mici, clește de dezizolat, clește de sertizat JST-XH (sau mufe gata sertizate), clește ferule 0,25–0,75, ciocan de lipit + fludor, tub termocontractabil 3/6 mm, inele de marcaj, coliere.

## Pasul 1 — Alimentare 230 V → sursa 24 V

![Pasul 1](pasi/pas-01.png)

**Unelte:** niciuna pentru varianta A; varianta B: electrician autorizat (șurubelniță izolată 1000 V, clește ferule, multimetru CAT III).

1. **Varianta A (kit, recomandată)**: sursa desktop GST60A24 are cablul IEC și cablul cu mufă DC montate din fabrică. Nu desfaceți nimic. Deocamdată NU o băgați în priză. Firele W01–W05 nu există — treceți la pasul 2.
2. **Varianta B** (sursă LRS-75-24 în cutie separată, numai electrician autorizat): W01 faza (maro) L→L, W02 nul (albastru) N→N, W03 împământare (verde-galben) PE→PE (FG), toate cu ferule 0,75 mm²; capacul de protecție al bornelor sursei se pune la loc.
3. Varianta B: W04 (+V, roșu) și W05 (−V, negru) 0,75 mm² de la sursă la o mufă DC tată 5,5/2,5 — **centrul = +**.
4. Reglați tensiunea de ieșire la **24,0 V** (potențiometrul V.ADJ) — nu mai mult de 24,5 V.

| Fir | De la (componentă, pin) | La (componentă, pin) | Culoare | Secțiune | Lungime aprox. | Terminații |
|---|---|---|---|---|---:|---|
| **W01** | Modul IEC C14, **L** | Sursa LRS-75-24, **L** | maro | 0,75 mm² (AWG 18) | 0,15 m | ferulă 0,75 / ferulă 0,75 |
| **W02** | Modul IEC C14, **N** | Sursa LRS-75-24, **N** | albastru | 0,75 mm² (AWG 18) | 0,15 m | ferulă 0,75 / ferulă 0,75 |
| **W03** | Modul IEC C14, **PE** | Sursa LRS-75-24, **PE (FG)** | verde-galben | 0,75 mm² (AWG 18) | 0,15 m | ferulă 0,75 / ferulă 0,75 |
| **W04** | Sursa LRS-75-24, **+V** | Mufă DC tată 5,5/2,5, **centru (+)** | roșu | 0,75 mm² (AWG 18) | 1,5 m | ferulă 0,75 / lipit |
| **W05** | Sursa LRS-75-24, **−V** | Mufă DC tată 5,5/2,5, **manta (−)** | negru | 0,75 mm² (AWG 18) | 1,5 m | ferulă 0,75 / lipit |

Note: W01: doar varianta B, electrician; W02: doar varianta B, electrician; W03: doar varianta B, electrician; W04: la varianta A acest cablu vine montat pe sursă; W05: la varianta A acest cablu vine montat pe sursă.

> **Verifică** (înainte de pasul următor):
> - Varianta B, înainte de prima conectare la rețea: continuitate PE între pinul de împământare al ștecherului și borna PE (FG) a sursei: < 0,5 Ω.
> - Mufa DC, sursa în priză, nimic conectat: centru față de manta = **+24,0 V** (±0,3 V). Dacă citiți −24 V, mufa e inversată — refaceți.

**Greșeli frecvente:** (1) Faza și nulul inversate pe o sursă fără siguranță pe nul (varianta B) — electricianul verifică. (2) Mufă DC cu polaritate inversă (centru −): placa e protejată (Q1), dar nimic nu pornește. (3) Sursă fără marcaj CE / ne-SELV — interzis.

## Pasul 2 — Intrarea 24 V în cutie și siguranța F1

![Pasul 2](pasi/pas-02.png)

**Unelte:** clește de dezizolat, clește ferule 0,75, ciocan de lipit, tub termo 6 mm, multimetru.

1. Montați mufa panou J1b în peretele de sus al cutiei (gaură Ø8–12 conform mufei).
2. Lipiți W06 (roșu) pe terminalul **central (+)** și W07 (negru) pe terminalul **manta (−)** al lui J1b; tub termo peste lipituri.
3. Capetele celelalte cu ferule 0,75 în borna J1: W06 în **J1.1 (+24V)**, W07 în **J1.2 (0V)**. Strângeți și trageți ușor de fir.
4. Verificați că siguranța F1 (T 3,15 A) e în suport.

| Fir | De la (componentă, pin) | La (componentă, pin) | Culoare | Secțiune | Lungime aprox. | Terminații |
|---|---|---|---|---|---:|---|
| **W06** | Mufă panou J1b, **+ (pin central)** | Placa J1, **1 +24V** | roșu | 0,75 mm² (AWG 18) | 0,15 m | papuc lipit / ferulă 0,75 |
| **W07** | Mufă panou J1b, **− (manta)** | Placa J1, **2 0V** | negru | 0,75 mm² (AWG 18) | 0,15 m | papuc lipit / ferulă 0,75 |

> **Verifică** (înainte de pasul următor):
> - Fără alimentare: ohmmetru între J1.1 și J1.2: > 1 kΩ (crește pe măsură ce se încarcă condensatoarele).
> - Cu sursa conectată în J1b, **fără devkit și fără driver pe socluri**: J1.1–J1.2 = 24 V, LED1 POWER aprins, curent < 60 mA.
> - Test polaritate inversă (opțional, sursă de laborator): + și − inversate 2 s ⇒ curent ≈ 0, nimic nu se încălzește.

**Greșeli frecvente:** (1) W06/W07 inversate la mufă: placa nu pornește (Q1 blochează) — corectați lipiturile. (2) Fir liţat fără ferulă în bornă: firișoarele se rup/desfac, contact intermitent.

## Pasul 3 — Lanțul E-STOP și releul K1

![Pasul 3](pasi/pas-03.png)

**Unelte:** clește ferule 0,25, șurubelniță mică, multimetru.

1. Cablul pupitrului (LiYY 6×0,25, 2 m) intră în cutie prin presetupa **G3** și în cutia pupitrului prin presetupa ei.
2. **W08 (miez alb)**: J4.1 (ES+) → borna **11** a contactului NC al butonului E-STOP S1.
3. **W09 (miez maro)**: J4.2 (ES−) → borna **12** a aceluiași contact NC.
4. Releul K1 stă pe soclul de pe placă (orientarea dată de soclu). Miezul roz rămâne **rezervă**: tăiat scurt și izolat la ambele capete.

| Fir | De la (componentă, pin) | La (componentă, pin) | Culoare | Secțiune | Lungime aprox. | Terminații |
|---|---|---|---|---|---:|---|
| **W08** | Placa J4, **1 ES+** | E-STOP S1, **11 (NC)** | alb | 0,25 mm² (AWG 24) | 2,0 m | ferulă 0,25 / ferulă 0,25 |
| **W09** | Placa J4, **2 ES−** | E-STOP S1, **12 (NC)** | maro | 0,25 mm² (AWG 24) | 2,0 m | ferulă 0,25 / ferulă 0,25 |

Note: W08: cablu pupitru 6×0,25, miez alb; W09: cablu pupitru 6×0,25, miez maro.

> **Verifică** (înainte de pasul următor):
> - Fără alimentare, cu E-STOP **eliberat**: ohmmetru J4.1–J4.2 ≈ 0 Ω (circuit închis); **apăsat**: întrerupt.
> - Cu alimentare: E-STOP eliberat ⇒ K1 face „clic”, +24V_MOT (TP) ≈ 24 V; apăsat ⇒ K1 cade, +24V_MOT = **0 V**.

**Greșeli frecvente:** (1) Firele pe contactul **NO** al butonului (dacă blocul are și NO): E-STOP-ul ar funcționa invers — măsurați cu ohmmetrul ca mai sus. (2) Butonul E-STOP montat departe de operator: trebuie să fie la îndemână din poziția de lucru.

## Pasul 4 — Convertorul 5 V — verificare și reglaj

![Pasul 4](pasi/pas-04.png)

**Unelte:** multimetru, șurubelniță mică (doar pentru modulul LM2596 din varianta „placă făcută acasă”).

1. Pe placa asamblată (PCBA) convertorul U1 este fix (LM2596-5.0) — nu se reglează nimic, doar se verifică.
2. Varianta cu **modul LM2596 reglabil** (placă făcută acasă): reglați modulul la **5,10 V** pe ieșire ÎNAINTE de a-l lega de placă, fără sarcină.
3. Devkit-ul și driverul NU sunt încă montate.

_La acest pas nu se pun fire._

> **Verifică** (înainte de pasul următor):
> - TP **+5V**: 4,9–5,2 V (modul reglabil: 5,05–5,15 V). TP **+24V_IO** ≈ 24 V.
> - Ohmmetru (fără alimentare) +5V–GND: > 300 Ω (nu scurtcircuit).

**Greșeli frecvente:** (1) Modul MP1584 în loc de LM2596 (Vin max 28 V — prea aproape de 24 V): interzis. (2) Modul nereglat (ieșirea poate fi 12–20 V din fabrică!): distruge devkit-ul și display-ul.

## Pasul 5 — Placa ESP32-S3 DevKitC pe soclu

![Pasul 5](pasi/pas-05.png)

**Unelte:** niciuna (atenție la orientare).

1. **Scoateți sursa din priză.** Montați ESP32-S3-DevKitC-1 pe soclurile 2×22, cu **porturile USB spre marginea de jos** a plăcii (ca în desen); pinul J1.1 (3V3) al devkit-ului în colțul marcat pe serigrafie.
2. Alimentați. Încărcați firmware-ul prin USB (vezi `firmware/`); în log apare pornirea și rețeaua Wi-Fi `Opritor-XXXX`.

_La acest pas nu se pun fire._

> **Verifică** (înainte de pasul următor):
> - +5V_DK (pinul 5V al devkit-ului): 4,6–4,9 V; 3V3: 3,25–3,35 V.
> - Aplicația → Diagnoză: HOME, LIMITĂ, CONFIRM, E-STOP comută (LIMITĂ și E-STOP apar „activ” și cu firul deconectat — fail-safe).
> - VIN afișat în aplicație vs. multimetru la J1: diferență < 0,3 V.

**Greșeli frecvente:** (1) Devkit rotit 180°: 5 V ajunge pe GPIO — se distruge. Verificați de două ori înainte de alimentare. (2) Devkit decalat cu un rând de pini pe soclu.

## Pasul 6 — Driverul TMC2209 + Vref

![Pasul 6](pasi/pas-06.png)

**Unelte:** multimetru, șurubelniță ceramică mică (Vref), pastă/radiator pentru driver.

1. **Sursa scoasă din priză.** Verificați modulul TMC2209 nealimentat: ohmmetru între pinul **EN** și **GND** al modulului: **> 10 kΩ sau întrerupt** (module cu EN legat la GND nu sunt acceptate).
2. Pinul **PDN_UART** al modulului trebuie legat la cip (BTT v1.3: implicit; altele: puntea „UART”). Dacă modulul are deja 1 kΩ pe UART, R12 se înlocuiește cu 0 Ω.
3. Montați modulul pe soclu cu **pinul EN în colțul marcat EN** pe placă (VM/GND pe partea opusă). Lipiți radiatorul pe cip.
4. Curentul motorului se setează din aplicație prin UART (`motorCurrent` = 900 mA). Rezervă fără UART: **Vref = 1,27 V** pentru 900 mA (I_RMS ≈ 0,707 × Vref, R_sense 0,11 Ω), măsurat între cursorul potențiometrului și GND, cu motorul **deconectat**.

_La acest pas nu se pun fire._

> **Verifică** (înainte de pasul următor):
> - Alimentat, motor deconectat: log `TMC2209 versiune 0x21`, fără erori `uv_cp`.
> - EN_N (pinul EN al driverului): 3,3 V când driverul e dezactivat / < 0,2 V activ; cu E-STOP apăsat: 3,3 V orice ați comanda.

**Greșeli frecvente:** (1) Modul montat invers: modul și placă distruse instantaneu. (2) Driver alimentat fără motor conectat la mișcare / (de)conectarea motorului cu driverul alimentat: distruge TMC2209.

## Pasul 7 — Motorul NEMA 17

![Pasul 7](pasi/pas-07.png)

**Unelte:** ciocan de lipit, tub termo 3 mm, clește JST-XH, multimetru.

1. **Identificați bobinele motorului** cu ohmmetrul: perechile cu ≈ 1,4 Ω sunt bobinele (tipic negru–verde = A, roșu–albastru = B); între perechi: întrerupt.
2. În cutie: W10…W13 (0,34 mm²) de la mufa panou **GX16-4** pinii 1–4 la **J2.1…J2.4** (A1, A2, B1, B2) — culorile interioare = culorile motorului.
3. W18: papucul ecranului de la GX16 la punctul GND (gaura M3 de lângă J2). Ecranul se leagă **doar aici**.
4. Cablul motorului LiYCY 4×0,34 (2 m): în mufa tată GX16, miezurile alb/maro/verde/galben pe pinii 1/2/3/4 (W14…W17); tresa răsucită și izolată la mufă (ecranul trece în W18 prin carcasa mufei).
5. La motor: alb → negru (A+), maro → verde (A−), verde → roșu (B+), galben → albastru (B−), lipit + tub termo. Tresa se taie și se izolează.

| Fir | De la (componentă, pin) | La (componentă, pin) | Culoare | Secțiune | Lungime aprox. | Terminații |
|---|---|---|---|---|---:|---|
| **W10** | Placa J2, **1 A1** | Mufă panou GX16-4, **1** | negru | 0,34 mm² (AWG 22) | 0,15 m | pin XH crimpat / lipit în GX16 |
| **W11** | Placa J2, **2 A2** | Mufă panou GX16-4, **2** | verde | 0,34 mm² (AWG 22) | 0,15 m | pin XH crimpat / lipit în GX16 |
| **W12** | Placa J2, **3 B1** | Mufă panou GX16-4, **3** | roșu | 0,34 mm² (AWG 22) | 0,15 m | pin XH crimpat / lipit în GX16 |
| **W13** | Placa J2, **4 B2** | Mufă panou GX16-4, **4** | albastru | 0,34 mm² (AWG 22) | 0,15 m | pin XH crimpat / lipit în GX16 |
| **W14** | Mufă cablu GX16-4, **1** | Fir motor, **negru (A+)** | alb | 0,34 mm² (AWG 22) | 2,0 m | lipit în GX16 / lipit + termo |
| **W15** | Mufă cablu GX16-4, **2** | Fir motor, **verde (A−)** | maro | 0,34 mm² (AWG 22) | 2,0 m | lipit în GX16 / lipit + termo |
| **W16** | Mufă cablu GX16-4, **3** | Fir motor, **roșu (B+)** | verde | 0,34 mm² (AWG 22) | 2,0 m | lipit în GX16 / lipit + termo |
| **W17** | Mufă cablu GX16-4, **4** | Fir motor, **albastru (B−)** | galben | 0,34 mm² (AWG 22) | 2,0 m | lipit în GX16 / lipit + termo |
| **W18** | Mufă panou GX16-4, **papuc ecran** | Placa, **GND (papuc M3 lângă J2)** | tresă | 0,25 mm² (AWG 24) | 0,15 m | papuc M3 / papuc M3 |

Note: W14: cablu LiYCY 4×0,34, miez alb; W15: miez maro; W16: miez verde; W17: miez galben; W18: ecranul doar la placă; la motor se taie și se izolează.

> **Verifică** (înainte de pasul următor):
> - Fără alimentare, cu mufa GX16 cuplată, la J2 (mufa scoasă de pe placă): **J2.1–J2.2 ≈ 1,4 Ω**, **J2.3–J2.4 ≈ 1,4 Ω**, J2.1–J2.3 **întrerupt**.
> - Ecran: continuitate între tresa cablului și GND placă; NU între tresă și vreun miez.
> - Alimentat: mișcare de test la 300 mA, 20 mm/s, `jog +10 mm` ⇒ sania se îndepărtează de pânză. Dacă merge invers: `invertDir = true` (sau inversați A1↔A2).

**Greșeli frecvente:** (1) O bobină împărțită între perechi (ex. negru–roșu): motorul vibrează și nu se rotește. (2) Conectarea/deconectarea GX16 cu placa alimentată: distruge driverul. (3) Ecranul legat la ambele capete: bucle de masă, perturbații.

## Pasul 8 — Senzorul HOME

![Pasul 8](pasi/pas-08.png)

**Unelte:** clește JST-XH (sau mufe gata sertizate), cheie 17 pentru piulițele senzorului, multimetru.

1. Montați senzorul M12 în suportul de la capătul dinspre pânză, la **1,5–2 mm** de ținta de oțel de pe sanie.
2. Cablul senzorului intră prin presetupa **G1**; scurtați-l la lungimea necesară.
3. **W19 maro (BN)** → J5.1 (+24V), **W20 negru (BK)** → J5.2 (OUT), **W21 albastru (BU)** → J5.3 (0V).

| Fir | De la (componentă, pin) | La (componentă, pin) | Culoare | Secțiune | Lungime aprox. | Terminații |
|---|---|---|---|---|---:|---|
| **W19** | Placa J5, **1 +24V** | Senzor HOME M12, **maro (BN)** | maro | 0,25 mm² (AWG 24) | 1,0 m | pin XH crimpat / cablul senzorului |
| **W20** | Placa J5, **2 OUT** | Senzor HOME M12, **negru (BK)** | negru | 0,25 mm² (AWG 24) | 1,0 m | pin XH crimpat / cablul senzorului |
| **W21** | Placa J5, **3 0V** | Senzor HOME M12, **albastru (BU)** | albastru | 0,25 mm² (AWG 24) | 1,0 m | pin XH crimpat / cablul senzorului |

Note: W19: cablul propriu al senzorului (scurtat).

> **Verifică** (înainte de pasul următor):
> - Alimentat: LED-ul senzorului se aprinde când apropiați metal; la J5.2 față de 0 V: 22–24 V fără țintă / < 2 V cu țintă.
> - Aplicația → Diagnoză: HOME comută. `home` ⇒ se oprește la senzor, apoi apropiere lentă; `homed: true`.

**Greșeli frecvente:** (1) Senzor PNP în loc de NPN: nu comută intrarea — folosiți NPN NO. (2) Distanță > 3 mm față de țintă: HOME instabil.

## Pasul 9 — Limitatorul de capăt

![Pasul 9](pasi/pas-09.png)

**Unelte:** clește fast-on 2,8 sau ciocan de lipit, multimetru.

1. Montați limitatorul la capătul îndepărtat, astfel încât să declanșeze cu ≥ 10 mm înainte ca sania să atingă tamponul.
2. Cablul 3×0,25 (lungime = profil + 0,5 m) prin presetupa **G2**.
3. **W22 maro**: J6.1 (+24V) → **COM**. **W23 alb**: J6.2 (SW_RET) → **NC**. Miezul verde rămâne liber, izolat. Borna NO a limitatorului rămâne liberă.

| Fir | De la (componentă, pin) | La (componentă, pin) | Culoare | Secțiune | Lungime aprox. | Terminații |
|---|---|---|---|---|---:|---|
| **W22** | Placa J6, **1 +24V** | Limitator B2, **COM** | maro | 0,25 mm² (AWG 24) | 2,7 m | pin XH crimpat / papuc fast-on 2,8 / lipit |
| **W23** | Placa J6, **2 SW_RET** | Limitator B2, **NC** | alb | 0,25 mm² (AWG 24) | 2,7 m | pin XH crimpat / papuc fast-on 2,8 / lipit |

Note: W22: cablu 3×0,25; lungime = profil + 0,5 m; W23: pe NC, NU pe NO! Al 3-lea miez (verde) rămâne izolat.

> **Verifică** (înainte de pasul următor):
> - Fără alimentare, cu mufa J6 scoasă: ohmmetru J6.1–J6.2 ≈ 0 Ω cu limitatorul liber, **întrerupt** cu limitatorul apăsat.
> - Alimentat: LIMITĂ „inactiv” normal, „activ” la apăsare **și** cu mufa J6 scoasă (fail-safe). Jog lent spre capăt ⇒ `fault` înainte de tampon.

**Greșeli frecvente:** (1) Fir pe NO în loc de NC: aplicația arată limita mereu activă, iar un fir rupt n-ar mai fi detectat.

## Pasul 10 — Butonul CONFIRM

![Pasul 10](pasi/pas-10.png)

**Unelte:** clește ferule 0,25, clește JST-XH, multimetru.

1. În cutia pupitrului, butonul CONFIRM S2 (NO + LED 24 V): **W24 (miez verde)** J7.1 (+24V) → borna **13**.
2. **W25 (miez galben)** J7.2 (BTN) → borna **14**.
3. **W26 (miez gri)** J7.3 (LED−) → borna **X2 (−)** a LED-ului.
4. **W27 (punte roșie, 6 cm)**: borna **13** → borna **X1 (+)** a LED-ului (ferulă dublă la borna 13). J7.4 (0V) rămâne neconectat.

| Fir | De la (componentă, pin) | La (componentă, pin) | Culoare | Secțiune | Lungime aprox. | Terminații |
|---|---|---|---|---|---:|---|
| **W24** | Placa J7, **1 +24V** | Buton CONFIRM S2, **13 (NO)** | verde | 0,25 mm² (AWG 24) | 2,0 m | pin XH crimpat / ferulă 0,25 |
| **W25** | Placa J7, **2 BTN** | Buton CONFIRM S2, **14 (NO)** | galben | 0,25 mm² (AWG 24) | 2,0 m | pin XH crimpat / ferulă 0,25 |
| **W26** | Placa J7, **3 LED−** | Buton CONFIRM S2, **X2 (−)** | gri | 0,25 mm² (AWG 24) | 2,0 m | pin XH crimpat / ferulă 0,25 |
| **W27** | Buton CONFIRM S2, **13** | Buton CONFIRM S2, **X1 (+)** | roșu | 0,25 mm² (AWG 24) | 0,06 m | ferulă dublă / ferulă 0,25 |

Note: W24: cablu pupitru, miez verde; W25: miez galben; W26: miez gri; miezul roz rămâne rezervă; W27: punte în spatele butonului.

> **Verifică** (înainte de pasul următor):
> - Fără alimentare: ohmmetru J7.1–J7.2: întrerupt; buton apăsat ≈ 0 Ω.
> - Alimentat: aplicația → Diagnoză: CONFIRM comută; comanda de test a LED-ului aprinde butonul (verde).

**Greșeli frecvente:** (1) Punte W27 uitată: LED-ul nu se aprinde niciodată. (2) LED-ul butonului de 230 V / 12 V în loc de 24 V: nu se aprinde sau se arde.

## Pasul 11 — RS485 + display HMI

![Pasul 11](pasi/pas-11.png)

**Unelte:** ciocan de lipit, tub termo, clește ferule 0,5, multimetru.

1. Cablul HMI LiYCY-TP 2×2×0,5 (3 m, max 5 m) intră prin presetupa **G4**; perechea 1 = RS485 (alb/maro), perechea 2 = alimentare (verde/galben).
2. La J13 (bornă detașabilă 5p): **W28 verde** → J13.1 (+5V), **W29 galben** → J13.2 (GND), **W30 tresa** (răsucită, cu tub termo) → J13.3 (SH), **W31 alb** → J13.4 (A), **W32 maro** → J13.5 (B).
3. La display: W31 → borna RS485 **A**, W32 → borna **B**. Tresa se taie și se izolează (ecranul doar la controler).
4. Alimentarea display-ului: W28 lipit de firul **roșu** al pigtail-ului USB-C (W33), W29 de firul **negru** (W34), tub termo pe fiecare; pigtail-ul în portul USB-C al display-ului (vezi DISPLAY.md §4 — de verificat pe placa reală).
5. Jumperul **JP1** (terminare 120 Ω): pus dacă display-ul NU are terminare proprie (DISPLAY.md §3).

| Fir | De la (componentă, pin) | La (componentă, pin) | Culoare | Secțiune | Lungime aprox. | Terminații |
|---|---|---|---|---|---:|---|
| **W28** | Placa J13, **1 +5V** | Îmbinare S+ (pigtail roșu), **—** | verde | 0,5 mm² (AWG 20) | 3,0 m | ferulă 0,5 / lipit + termo |
| **W29** | Placa J13, **2 GND** | Îmbinare S− (pigtail negru), **—** | galben | 0,5 mm² (AWG 20) | 3,0 m | ferulă 0,5 / lipit + termo |
| **W30** | Placa J13, **3 SH** | Cablu HMI, **tresa (ecran)** | tresă | 0,25 mm² (AWG 24) | 0,1 m | ferulă 0,25 / tresă răsucită |
| **W31** | Placa J13, **4 A** | Display HMI, **RS485 A** | alb | 0,5 mm² (AWG 20) | 3,0 m | ferulă 0,5 / ferulă 0,5 |
| **W32** | Placa J13, **5 B** | Display HMI, **RS485 B** | maro | 0,5 mm² (AWG 20) | 3,0 m | ferulă 0,5 / ferulă 0,5 |
| **W33** | Îmbinare S+, **—** | Display HMI, **USB-C VBUS** | roșu | 0,5 mm² (AWG 20) | 0,2 m | lipit + termo / mufă USB-C |
| **W34** | Îmbinare S−, **—** | Display HMI, **USB-C GND** | negru | 0,5 mm² (AWG 20) | 0,2 m | lipit + termo / mufă USB-C |

Note: W28: cablu HMI 2×2×0,5, perechea 2, miez verde; W29: perechea 2, miez galben; W30: ecranul DOAR la controler; la display se taie; W31: perechea 1, miez alb (torsadat cu B); W32: perechea 1, miez maro; W33: pigtail USB-C (de verificat pe placa reală, DISPLAY.md §4); W34: pigtail USB-C.

> **Verifică** (înainte de pasul următor):
> - Fără alimentare: J13.1–J13.2 > 100 Ω; continuitate J13.4 → borna A a display-ului și J13.5 → B (A–B nu sunt inversate).
> - Alimentat: la portul display-ului 4,75–5,2 V; V(A) − V(B) în repaus ≥ 0,2 V.
> - Display-ul afișează starea controlerului; scoaterea cablului ⇒ „Legătură pierdută” în ≤ 1 s.

**Greșeli frecvente:** (1) A și B inversate: nu există comunicație (nu se strică nimic) — inversați W31/W32 la display. (2) Display alimentat simultan din J13 și din PC prin USB: VBUS-uri legate între ele — deconectați J13.1 la programare. (3) Cablu de 0,25 mm² pentru alimentare la 5 m: cădere prea mare, display-ul se resetează la luminozitate maximă.

## Pasul 12 — LED-uri de stare + buzzer

![Pasul 12](pasi/pas-12.png)

**Unelte:** ciocan de lipit, clește JST-XH.

1. Banda cu 3 LED-uri WS2812B se lipește în capacul cutiei (sub o fereastră difuză), cu **săgeata benzii dinspre placă**.
2. **W35 roșu** J10.1 → 5V, **W36 galben** J10.2 → DIN, **W37 negru** J10.3 → GND (lipite pe pad-urile benzii).
3. Buzzerul BZ1 este pe placă — nu are fire.

| Fir | De la (componentă, pin) | La (componentă, pin) | Culoare | Secțiune | Lungime aprox. | Terminații |
|---|---|---|---|---|---:|---|
| **W35** | Placa J10, **1 +5V** | Bandă WS2812B, **5V** | roșu | 0,25 mm² (AWG 24) | 0,15 m | pin XH crimpat / lipit |
| **W36** | Placa J10, **2 DIN** | Bandă WS2812B, **DIN** | galben | 0,25 mm² (AWG 24) | 0,15 m | pin XH crimpat / lipit |
| **W37** | Placa J10, **3 0V** | Bandă WS2812B, **GND** | negru | 0,25 mm² (AWG 24) | 0,15 m | pin XH crimpat / lipit |

Note: W35: săgeata benzii dinspre placă.

> **Verifică** (înainte de pasul următor):
> - La pornire: LED-urile se aprind conform stării (galben = trebuie homing); buzzerul face un bip scurt.
> - Dacă LED-urile nu se aprind: verificați sensul săgeții (DIN, nu DOUT) și 5 V la pad.

**Greșeli frecvente:** (1) Fir pe DOUT în loc de DIN. (2) 5 V și GND inversate pe bandă: LED-urile se ard.

## Pasul 13 — Encoder și sondă DS18B20 (opționale)

![Pasul 13](pasi/pas-13.png)

**Unelte:** clește JST-XH, multimetru; fișa tehnică a encoderului.

1. **Encoder (opțional, recomandat la 3000 mm)**: cablul capului de citire prin presetupa **G5**; W38…W43 conform fișei producătorului (+5V → J9.1, 0V → J9.2, A → J9.3, B → J9.4, Z → J9.5, ecran → J9.6). Culorile din desen sunt doar exemple — **verificați fișa**.
2. **Sondă DS18B20 (opțional)** prin presetupa **G6**: W44 roșu → J11.1 (+3V3), W45 galben → J11.2 (DQ), W46 negru → J11.3 (0V). Sonda se lipește pe profil, la mijloc.

| Fir | De la (componentă, pin) | La (componentă, pin) | Culoare | Secțiune | Lungime aprox. | Terminații |
|---|---|---|---|---|---:|---|
| **W38** | Placa J9, **1 +5V** | Cap encoder, **+5V** | roșu | 0,14 mm² (AWG 26) | 1,5 m | pin XH crimpat / cablul encoderului |
| **W39** | Placa J9, **2 0V** | Cap encoder, **0V** | negru | 0,14 mm² (AWG 26) | 1,5 m | pin XH crimpat / cablul encoderului |
| **W40** | Placa J9, **3 A** | Cap encoder, **A** | verde | 0,14 mm² (AWG 26) | 1,5 m | pin XH crimpat / cablul encoderului |
| **W41** | Placa J9, **4 B** | Cap encoder, **B** | alb | 0,14 mm² (AWG 26) | 1,5 m | pin XH crimpat / cablul encoderului |
| **W42** | Placa J9, **5 Z** | Cap encoder, **Z** | galben | 0,14 mm² (AWG 26) | 1,5 m | pin XH crimpat / cablul encoderului |
| **W43** | Placa J9, **6 SH** | Cap encoder, **ecran** | tresă | 0,14 mm² (AWG 26) | 1,5 m | pin XH crimpat / — |
| **W44** | Placa J11, **1 +3V3** | Sondă DS18B20, **VDD** | roșu | 0,14 mm² (AWG 26) | 0,5 m | pin XH crimpat / cablul sondei |
| **W45** | Placa J11, **2 DQ** | Sondă DS18B20, **DQ** | galben | 0,14 mm² (AWG 26) | 0,5 m | pin XH crimpat / cablul sondei |
| **W46** | Placa J11, **3 0V** | Sondă DS18B20, **GND** | negru | 0,14 mm² (AWG 26) | 0,5 m | pin XH crimpat / cablul sondei |

Note: W38: OPȚIONAL; culorile diferă după producător — verificați fișa; W39: opțional; W40: opțional; W41: opțional; W42: opțional; W43: opțional; ecranul doar la placă; W44: opțional; W45: opțional; W46: opțional.

> **Verifică** (înainte de pasul următor):
> - Encoder: aplicația → Diagnoză: `encPos` crește când împingeți sania spre +X; la 100 mm de deplasare diferența față de poziția motorului < 0,2 mm (înainte de calibrare).
> - DS18B20: temperatura afișată plauzibilă (±1 K față de un termometru).

**Greșeli frecvente:** (1) Encoder alimentat la 24 V: distrus — doar 5 V (J9.1). (2) Encoder cu ieșiri diferențiale RS422 (A/A̅): necesită adaptor; folosiți variante TTL/open-collector.

## Pasul 14 — Verificări finale

![Pasul 14](pasi/pas-14.png)

**Unelte:** multimetru, dinamometru (cântar de bagaje), șubler.

1. Puneți capacul cutiei; strângeți toate presetupele; trageți ușor de fiecare cablu (nu trebuie să se miște în presetupă).
2. Verificați că **niciun fir nu merge spre fierăstrău** — opritorul este independent.
3. Parcurgeți tabelul de mai jos (prima punere în funcțiune), apoi calibrarea din MECANICA §6.

> **Verifică** (înainte de pasul următor):
> - E-STOP în timpul unui jog ⇒ oprire imediată, motorul liber, stare `estop`.
> - Homing, limita de capăt, stall (țineți ușor sania cu o bucată de lemn la jog lent ⇒ `stall`).
> - Curent nominal 900 mA, 800 mm/s², cursă completă de 10 ori: fără pași pierduți (re-homing: abatere < 0,05 mm), radiator driver < 70 °C.
> - Calibrare: abateri ≤ ±0,1 mm la 300 / 1000 / 1800 mm.

**Greșeli frecvente:** (1) Lipsa ferulelor, presetupe nestrânse, cabluri care ating cureaua sau sania în mișcare.

### Măsurători de referință (placă funcțională)

| Punct | Condiție | Valoare |
|---|---|---|
| J1.1–J1.2 | alimentat | 23,5–24,5 V |
| TP +5V / +3V3 | alimentat | 4,9–5,2 V / 3,25–3,35 V |
| EN_N (pinul EN al driverului) | driver dezactivat / activat / E-STOP apăsat | 3,3 V / < 0,2 V / 3,3 V |
| GPIO intrare optocuplată (ex. HOME) | inactiv / activ | 3,3 V / < 0,4 V |
| J5.2 față de 0 V | fără țintă / cu țintă | 22–24 V / < 2 V |
| VIN_SENSE (GPIO1) | Vin = 24 V | 2,18 V |
| Bobina K1 | E-STOP eliberat | ≈ 23 V |
| J13.1 (+5V display) | alimentat | 5,0–5,2 V (la display ≥ 4,75 V) |
| V(A) − V(B) RS485 | repaus | ≥ 0,2 V |
| Curent total din sursă | repaus, motor ținut, display aprins | 0,3–0,45 A |

### Probleme frecvente

| Simptom | Cauză probabilă | Remediere |
|---|---|---|
| Motorul vibrează dar nu se rotește | o bobină inversată sau întreruptă | pasul 7: perechile ≈ 1,4 Ω |
| Sens greșit | ordinea bobinelor / motor montat la capătul îndepărtat | `invertDir` în aplicație (MECANICA §3.4) |
| Driverul nu răspunde pe UART | VM lipsă (E-STOP apăsat), PDN_UART nelegat | eliberați E-STOP; pasul 6 |
| Pași pierduți la viteză mare | curent mic, frecare mare, rezonanță | 900 → 1100 mA, excentricele roților, `maxSpeed` mai mic |
| Lungimi greșite constant / proporțional | zero / scală necalibrate | `setZero` / `calibrate` (MECANICA §6) |
| Display-ul se resetează | cădere de tensiune pe cablul HMI | secțiune 0,5 mm², cablu ≤ 5 m, J13.1 ≥ 5,0 V |
| Display fără date | A/B inversate, JP1 greșit | pasul 11 |
| HOME instabil | senzor prea departe de țintă (> 3 mm) | 1,5–2 mm |

## Lista completă a firelor

| Fir | Pas | Circuit | De la | La | Culoare | mm² | Lungime |
|---|---:|---|---|---|---|---:|---:|
| W01 | 1 | 230 V faza | Modul IEC C14 L | Sursa LRS-75-24 L | maro | 0,75 | 0,15 m |
| W02 | 1 | 230 V nul | Modul IEC C14 N | Sursa LRS-75-24 N | albastru | 0,75 | 0,15 m |
| W03 | 1 | împământare | Modul IEC C14 PE | Sursa LRS-75-24 PE (FG) | verde-galben | 0,75 | 0,15 m |
| W04 | 1 | +24 V | Sursa LRS-75-24 +V | Mufă DC tată 5,5/2,5 centru (+) | roșu | 0,75 | 1,5 m |
| W05 | 1 | 0 V | Sursa LRS-75-24 −V | Mufă DC tată 5,5/2,5 manta (−) | negru | 0,75 | 1,5 m |
| W06 | 2 | +24 V intrare | Mufă panou J1b + (pin central) | Placa J1 1 +24V | roșu | 0,75 | 0,15 m |
| W07 | 2 | 0 V intrare | Mufă panou J1b − (manta) | Placa J1 2 0V | negru | 0,75 | 0,15 m |
| W08 | 3 | lanț E-STOP | Placa J4 1 ES+ | E-STOP S1 11 (NC) | alb | 0,25 | 2,0 m |
| W09 | 3 | lanț E-STOP | Placa J4 2 ES− | E-STOP S1 12 (NC) | maro | 0,25 | 2,0 m |
| W10 | 7 | motor A+ | Placa J2 1 A1 | Mufă panou GX16-4 1 | negru | 0,34 | 0,15 m |
| W11 | 7 | motor A− | Placa J2 2 A2 | Mufă panou GX16-4 2 | verde | 0,34 | 0,15 m |
| W12 | 7 | motor B+ | Placa J2 3 B1 | Mufă panou GX16-4 3 | roșu | 0,34 | 0,15 m |
| W13 | 7 | motor B− | Placa J2 4 B2 | Mufă panou GX16-4 4 | albastru | 0,34 | 0,15 m |
| W14 | 7 | motor A+ | Mufă cablu GX16-4 1 | Fir motor negru (A+) | alb | 0,34 | 2,0 m |
| W15 | 7 | motor A− | Mufă cablu GX16-4 2 | Fir motor verde (A−) | maro | 0,34 | 2,0 m |
| W16 | 7 | motor B+ | Mufă cablu GX16-4 3 | Fir motor roșu (B+) | verde | 0,34 | 2,0 m |
| W17 | 7 | motor B− | Mufă cablu GX16-4 4 | Fir motor albastru (B−) | galben | 0,34 | 2,0 m |
| W18 | 7 | ecran motor | Mufă panou GX16-4 papuc ecran | Placa GND (papuc M3 lângă J2) | tresă | 0,25 | 0,15 m |
| W19 | 8 | HOME +24 V | Placa J5 1 +24V | Senzor HOME M12 maro (BN) | maro | 0,25 | 1,0 m |
| W20 | 8 | HOME semnal | Placa J5 2 OUT | Senzor HOME M12 negru (BK) | negru | 0,25 | 1,0 m |
| W21 | 8 | HOME 0 V | Placa J5 3 0V | Senzor HOME M12 albastru (BU) | albastru | 0,25 | 1,0 m |
| W22 | 9 | LIMITĂ COM | Placa J6 1 +24V | Limitator B2 COM | maro | 0,25 | 2,7 m |
| W23 | 9 | LIMITĂ NC | Placa J6 2 SW_RET | Limitator B2 NC | alb | 0,25 | 2,7 m |
| W24 | 10 | CONFIRM +24 V | Placa J7 1 +24V | Buton CONFIRM S2 13 (NO) | verde | 0,25 | 2,0 m |
| W25 | 10 | CONFIRM semnal | Placa J7 2 BTN | Buton CONFIRM S2 14 (NO) | galben | 0,25 | 2,0 m |
| W26 | 10 | LED buton − | Placa J7 3 LED− | Buton CONFIRM S2 X2 (−) | gri | 0,25 | 2,0 m |
| W27 | 10 | punte LED + | Buton CONFIRM S2 13 | Buton CONFIRM S2 X1 (+) | roșu | 0,25 | 0,06 m |
| W28 | 11 | +5 V display | Placa J13 1 +5V | Îmbinare S+ (pigtail roșu) — | verde | 0,5 | 3,0 m |
| W29 | 11 | GND display | Placa J13 2 GND | Îmbinare S− (pigtail negru) — | galben | 0,5 | 3,0 m |
| W30 | 11 | ecran RS485 | Placa J13 3 SH | Cablu HMI tresa (ecran) | tresă | 0,25 | 0,1 m |
| W31 | 11 | RS485 A | Placa J13 4 A | Display HMI RS485 A | alb | 0,5 | 3,0 m |
| W32 | 11 | RS485 B | Placa J13 5 B | Display HMI RS485 B | maro | 0,5 | 3,0 m |
| W33 | 11 | +5 V display | Îmbinare S+ — | Display HMI USB-C VBUS | roșu | 0,5 | 0,2 m |
| W34 | 11 | GND display | Îmbinare S− — | Display HMI USB-C GND | negru | 0,5 | 0,2 m |
| W35 | 12 | LED +5 V | Placa J10 1 +5V | Bandă WS2812B 5V | roșu | 0,25 | 0,15 m |
| W36 | 12 | LED date | Placa J10 2 DIN | Bandă WS2812B DIN | galben | 0,25 | 0,15 m |
| W37 | 12 | LED 0 V | Placa J10 3 0V | Bandă WS2812B GND | negru | 0,25 | 0,15 m |
| W38 | 13 | encoder +5 V | Placa J9 1 +5V | Cap encoder +5V | roșu | 0,14 | 1,5 m |
| W39 | 13 | encoder 0 V | Placa J9 2 0V | Cap encoder 0V | negru | 0,14 | 1,5 m |
| W40 | 13 | encoder A | Placa J9 3 A | Cap encoder A | verde | 0,14 | 1,5 m |
| W41 | 13 | encoder B | Placa J9 4 B | Cap encoder B | alb | 0,14 | 1,5 m |
| W42 | 13 | encoder Z | Placa J9 5 Z | Cap encoder Z | galben | 0,14 | 1,5 m |
| W43 | 13 | encoder ecran | Placa J9 6 SH | Cap encoder ecran | tresă | 0,14 | 1,5 m |
| W44 | 13 | DS18B20 +3V3 | Placa J11 1 +3V3 | Sondă DS18B20 VDD | roșu | 0,14 | 0,5 m |
| W45 | 13 | DS18B20 date | Placa J11 2 DQ | Sondă DS18B20 DQ | galben | 0,14 | 0,5 m |
| W46 | 13 | DS18B20 0 V | Placa J11 3 0V | Sondă DS18B20 GND | negru | 0,14 | 0,5 m |
