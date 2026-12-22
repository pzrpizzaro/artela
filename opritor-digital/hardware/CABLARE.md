# CABLARE — ghid pas cu pas (pentru începători)

Documente de lângă: schema [`schema.pdf`](schema.pdf) (foaia 1: alimentare, E-STOP, driver; foaia 2: ESP32, intrări, encoder),
pini [`PINOUT.md`](PINOUT.md), piese [`BOM.md`](BOM.md), mecanică [`MECANICA.md`](MECANICA.md).

> ⚠ **Reguli de bază**
> 1. Lucrați **numai cu alimentarea scoasă din priză**. Condensatoarele de 470 µF se descarcă în câteva secunde — așteptați ca LED-ul POWER să se stingă.
> 2. **Nu conectați/deconectați niciodată motorul cu driverul alimentat** — TMC2209 se distruge instantaneu.
> 3. **Nu aduceți 230 V pe placa OD-CTRL.** Detecția „pânză pornită” se face numai prin modulul izolat (`J8` primește doar un contact uscat).
> 4. Toate firele liţate în borne cu șurub se termină cu **papuci (ferule)**.

## 1. Unelte și materiale

Multimetru, șurubelnițe mici, clește de sertizat JST-XH (sau mufe gata sertizate), clește de dezizolat, papuci 0,5 mm², tub termocontractabil, coliere.

| Circuit | Secțiune conductor | Tip cablu |
|---|---|---|
| Alimentare 24 V (sursă → J1) | 0,5–0,75 mm² | cablul sursei / 2×0,75 |
| Motor (J2 → motor) | 4 × 0,34 mm² | **ecranat** (LiYCY), ecran legat la GND **doar la placă** |
| Senzori, butoane, limitator | 0,25 mm² | LiYY 3–6 fire |
| Encoder | 6 × 0,14–0,25 mm² | ecranat, torsadat, ≤ 3 m |

## 2. Tabel de cablare (complet)

| Conector placă | Pin | Semnal | Se leagă la | Culoare / bornă la dispozitiv |
|---|---|---|---|---|
| **J1** (bornă 5,08 / mufă DC) | 1 | +24 V | sursa 24 V „+” | roșu / centrul mufei DC |
| | 2 | 0 V | sursa 24 V „−” | negru |
| **J2** (XH-4 / GX16-4) | 1 | A1 | motor bobina A+ | **negru** (17HS19-2004S1) |
| | 2 | A2 | motor bobina A− | **verde** |
| | 3 | B1 | motor bobina B+ | **roșu** |
| | 4 | B2 | motor bobina B− | **albastru** |
| **J4** (bornă 2p) | 1 | ES+ (24 V prin PTC) | E-STOP contact NC, borna **11** | fir 1 cablu pupitru |
| | 2 | ES− (spre bobina K1) | E-STOP contact NC, borna **12** | fir 2 |
| **J5** (M12 / XH-3) HOME | 1 | +24V_IO | senzor inductiv **maro (BN)** | |
| | 2 | OUT | senzor **negru (BK)** | |
| | 3 | 0 V | senzor **albastru (BU)** | |
| **J6** (XH-3) LIMITĂ | 1 | +24V_IO | microîntrerupător **COM** | |
| | 2 | SW_RET | microîntrerupător **NC** | (NU pe NO!) |
| | 3 | 0 V | — (ecran, dacă există) | |
| **J7** (XH-4) CONFIRM | 1 | +24V_IO | buton: borna **13** (NO) + LED **X1 (+)** | punte între 13 și X1 la buton |
| | 2 | BTN | buton: borna **14** (NO) | |
| | 3 | LED− | buton: LED **X2 (−)** | |
| | 4 | 0 V | ecran (opțional) | |
| **J8** (XH-3) INTERLOCK | 1 | +24V_IO | contact NO al modulului de detecție (borna COM) | |
| | 2 | INT_RET | contact NO al modulului (borna NO) | |
| | 3 | 0 V | — | |
| **J9** (XH-6) ENCODER | 1 | +5 V | encoder VCC | |
| | 2 | 0 V | encoder GND | |
| | 3 / 4 / 5 | A / B / Z | encoder A / B / Z (sau Index) | |
| | 6 | ecran | tresa cablului | |
| **J10** (XH-3) LED | 1 / 2 / 3 | +5 V / DIN / 0 V | bandă WS2812B: 5V / DIN / GND | săgeata benzii dinspre placă |
| **J11** (XH-3) TEMP | 1 / 2 / 3 | +3V3 / DQ / 0 V | DS18B20: roșu / galben / negru | opțional |
| **J12** (XH-4) I²C | 1 / 2 / 3 / 4 | +3V3 / SDA / SCL / 0 V | display / extensie | opțional |

Pupitrul operatorului (cutie cu 2 găuri de 22 mm) primește un singur cablu de 6 fire: 2 pentru E-STOP (J4) și 4 pentru CONFIRM (J7).

## 3. Ordinea de montaj

1. **Mecanica gata** (MECANICA.md §3–4), sania se mișcă liber cu mâna, cureaua tensionată.
2. Montați placa OD-CTRL în cutie pe distanțiere M3; presetupe pentru: alimentare, motor, senzori (HOME + LIMITĂ), pupitru, (encoder), (interlock).
3. Montați **fără** devkit și **fără** modulul TMC2209 pe socluri.
4. Cablați J1, J4 (E-STOP), J5, J6, J7, J8 conform tabelului. Lăsați J2 (motor) deconectat deocamdată.
5. Faceți verificările de la §5 pașii 1–4, apoi montați devkit-ul, apoi (cu alimentarea scoasă) driverul și motorul.

## 4. Driverul TMC2209 — verificări și curent

**Orientarea modulului**: pinul **EN** al modulului în soclul marcat EN pe placă (colțul cu GND/VM e pe partea opusă). Montat invers ⇒ modul + placă distruse.

**Verificare EN (înainte de montare)**: cu multimetrul pe Ω, între pinul EN și GND al modulului nealimentat: trebuie să fie **> 10 kΩ sau întrerupt**.
Unele module au EN legat la GND pe placa lor (driver mereu activ) — acestea **nu sunt acceptate**: dezactivarea hardware la E-STOP nu ar mai
funcționa prin EN (ar rămâne doar tăierea VM prin K1).

**PDN_UART**: verificați în documentația modulului că pinul 4 din stânga (PDN/UART) este legat la PDN_UART al cipului (la BTT V1.3 e implicit;
la altele există o punte de lipit „UART”). Dacă modulul are deja rezistența de 1 kΩ pe UART, R12 de pe placă se înlocuiește cu o punte (0 Ω).

**Curentul motorului** — două metode:

| Metodă | Cum | Valoare |
|---|---|---|
| **UART (implicit)** | firmware-ul scrie `IHOLD_IRUN` cu `I_scale_analog = 0` (referință internă); se setează din aplicație: `motorCurrent` = 900 mA | 900 mA RMS (IRUN), IHOLD = 100 % la poziționare, 30 % după 5 min inactiv |
| **Vref (rezervă, fără UART)** | potențiometrul modulului; măsurați tensiunea între cursorul potențiometrului și GND, cu placa alimentată și motorul **deconectat** | **Vref = I_RMS × 2,5 / 1,77 = 1,27 V** pentru 900 mA (R_sense 0,11 Ω) |

Formula (TMC2209, R_sense = 0,11 Ω): I_RMS = Vref/2,5 × 0,325/(R_sense + 0,02) / √2 ≈ 0,707 × Vref.
Nu depășiți 1,2 A RMS cu radiatorul standard fără ventilație. Temperatura radiatorului după 15 min la cursă continuă: < 70 °C.

## 5. Prima punere sub tensiune — checklist

Folosiți, dacă aveți, o **sursă de laborator 24 V cu limitare la 150 mA** pentru pașii 1–4.

| # | Pas | Ce măsurați / observați | Valoare corectă |
|---|---|---|---|
| 1 | Inspecție vizuală | punți de cositor, polaritate electrolitice (banda „−”), diode, PC817 (punct = pin 1) | totul conform serigrafiei |
| 2 | Rezistențe la rece (fără alimentare) | Ω între +24V_P și GND / +5V și GND / +3V3 și GND (TP-uri) | > 1 kΩ (crește pe măsură ce se încarcă C) / > 300 Ω / > 300 Ω |
| 3 | Test polaritate inversă | alimentați cu + și − inversate, 2 s | curent ≈ 0, nimic nu se încălzește (Q1 blochează) |
| 4 | Alimentare corectă, fără devkit/driver | LED1 POWER aprins; tensiuni la TP | J1: 23,5–24,5 V; +24V_P: Vin − 0,05 V; **+5V: 4,9–5,2 V**; +24V_IO ≈ 24 V; curent < 60 mA |
| 5 | Lanț E-STOP | E-STOP eliberat: releul K1 face „clic”; măsurați +24V_MOT | ≈ 24 V; apăsat: **0 V** și K1 cade |
| 6 | Montați devkit-ul (fără driver) | +5V_DK, +3V3 | 4,6–4,9 V; 3,25–3,35 V |
| 7 | Încărcați firmware-ul (USB) | log serial: pornire, Wi-Fi AP `Opritor-XXXX` | aplicația se conectează |
| 8 | Test intrări (aplicație → Diagnoză) | apropiați metal de senzorul HOME; apăsați limitatorul; CONFIRM; E-STOP | fiecare intrare comută; LIMITĂ și E-STOP apar „activ” și la **fir deconectat** |
| 9 | VIN_SENSE | tensiunea afișată în aplicație vs. multimetru la J1 | diferență < 0,3 V |
| 10 | **Opriți alimentarea**, montați TMC2209 și conectați motorul | rezistența bobinelor la mufa motorului: A1–A2 și B1–B2 | ≈ 1,4 Ω fiecare; între bobine (A1–B1): **întrerupt** |
| 11 | Alimentați; comunicare UART | log: versiune driver `0x21`, fără erori `uv_cp` | OK |
| 12 | Mișcare de test, curent redus (300 mA), viteză 20 mm/s | `jog +10 mm` | sania se îndepărtează de pânză. Dacă merge invers: `invertDir = true` (sau inversați A1↔A2) |
| 13 | E-STOP în mișcare | apăsați E-STOP în timpul unui jog | oprire imediată, motorul liber (se poate împinge sania), stare `estop` |
| 14 | Homing | `home` | se oprește la senzor, apoi apropiere lentă; stare `idle`, `homed: true` |
| 15 | Limita de capăt | jog lent spre capătul îndepărtat dincolo de `maxPos` (temporar mărit) | `fault` la limitator, înainte de tampon |
| 16 | Stall | țineți ușor sania cu o bucată de lemn în timpul unui jog lent | eveniment `stall`, oprire |
| 17 | Curent nominal 900 mA, accelerație 800 mm/s², cursă completă de 10 ori | zgomot, vibrații, temperatură driver | fără pași pierduți (re-homing: abatere < 0,05 mm) |
| 18 | Calibrare | MECANICA.md §6 | abateri ≤ ±0,1 mm la 300 / 1000 / 1800 mm |

## 6. Măsurători de referință cu multimetrul (placă funcțională)

| Punct | Condiție | Valoare |
|---|---|---|
| EN_N (TP, pinul EN al driverului) | driver dezactivat / activat | 3,3 V / < 0,2 V |
| EN_N | E-STOP apăsat, orice comandă | 3,3 V (K1-B deschis) |
| PDN_UART | repaus | ≈ 3,3 V |
| GPIO intrare optocuplată (ex. HOME pe J1.12 devkit) | inactiv / activ | 3,3 V / < 0,4 V |
| J5.2 (ieșire senzor HOME) față de 0 V | fără țintă / cu țintă | 22–24 V / < 2 V |
| VIN_SENSE (GPIO1) | Vin = 24 V | 2,18 V |
| Bobină K1 | E-STOP eliberat | ≈ 23 V |
| Curent total din sursă | repaus, motor ținut | 0,15–0,3 A |

## 7. Probleme frecvente

| Simptom | Cauză probabilă | Remediere |
|---|---|---|
| Motorul vibrează dar nu se rotește | o bobină inversată sau întreruptă | verificați perechile cu ohmmetrul (§5 pas 10) |
| Sens greșit | ordinea bobinelor | `invertDir` în aplicație |
| Driverul nu răspunde pe UART | VM lipsă (E-STOP apăsat), PDN_UART nelegat, adresa ≠ 0 | eliberați E-STOP; verificați puntea UART; MS1/MS2 la GND |
| Pași pierduți la viteză mare | curent prea mic, frecare mare, rezonanță | 900 → 1100 mA, reglați roțile excentrice, `maxSpeed` mai mic |
| Lungimi greșite constant (offset) | zero necalibrat | `setZero` (MECANICA §6) |
| Lungimi greșite proporțional cu cota | scală | `calibrate` pe cotă lungă |
| Variații ±0,2 mm la aceeași cotă | joc roți / flip-stop, curea slăbită | reglați excentricele, tensiunea curelei (10–11 Hz) |
| HOME instabil | senzor prea departe de țintă (> 3 mm) | apropiați la 1,5–2 mm |
