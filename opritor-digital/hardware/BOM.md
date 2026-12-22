# Lista de componente (BOM) — Opritor Digital, rev. hardware A

> Fișier generat de `tools/gen_bom.py` (sursa: funcția `rows()`; firele interne din `lista-fire.csv`). Nu editați manual tabelele —
> modificați scriptul și rulați `python3 hardware/tools/gen_cablare.py && python3 hardware/tools/gen_cablare_module.py && python3 hardware/tools/gen_bom.py`.
> Varianta CSV pentru import în foi de calcul: [`BOM.csv`](BOM.csv) (șina de referință 2000 mm).

**Prețurile sunt ESTIMĂRI orientative** (lei, cu TVA, decembrie 2026, cantități de 1–10 buc.). Verificați la furnizori înainte de comandă.
Coloana **V**: `A` = în ambele variante, `D` = doar kit DIY, `P` = doar produs asamblat, `O` = opțional (nu intră în total).

Opritorul **nu se leagă de fierăstrău** (nicio piesă de detecție/comandă a pânzei): este un accesoriu independent, montat cu kitul universal
pe orice circular stationar de banc (vezi `MECANICA.md` §3).

## 1. Privire de ansamblu — pe subsisteme (șină 2000 mm)

| # | Subsistem | Ce conține | Poziții | Kit DIY (lei) | Produs asamblat (lei) |
|---|---|---|---:|---:|---:|
| 1 | **Electronică control** | ESP32-S3-DevKitC, TMC2209, sursă 24 V; kit DIY: module pe șină DIN (placă borne, PA1, buck, 4× optocuplor, 2× MOSFET, RS485, cleme); produs: placa OD-CTRL (PCB: de proiectat (KiCad) — etapa următoare) | 67 | 468 | 401 |
| 2 | **Siguranță, comenzi & senzori** | E-STOP + releu K1, buton CONFIRM iluminat, senzor HOME M12, limitator capăt, LED-uri stare | 10 | 129 | 573 |
| 3 | **Display HMI** | Waveshare ESP32-S3-Touch-LCD-4.3 (4,3" 800×480 tactil), carcasă, braț articulat, alimentare 5 V | 4 | 367 | 367 |
| 4 | **Motor & transmisie** | NEMA 17 0,59 Nm, curea GT2 10 mm oțel, fulie + rolă 20T, plăci capăt, cleme curea | 6 | 220 | 220 |
| 5 | **Mecanică & montaj universal** | profil V-slot 2060, sanie cu 4 roți V, flip-stop reversibil, capac praf, kit montaj universal (bride, picioare, tălpi, grindă) | 12 | 885 | 885 |
| 6 | **Cabluri & conectori** | cablu motor ecranat + GX16, cablu senzori/pupitru, cablu HMI ecranat, fire interne, papuci, marcaje fire | 16 | 209 | 177 |
| 7 | **Carcase & documente** | cutie electronică (DIY: IP65 cu placă de montaj, produs: IP54), cutie pupitru, consumabile, etichete, manual tipărit | 5 | 145 | 105 |
| | **TOTAL materiale (șină 2000 mm)** | | | **2423** | **2728** |

Opționale (nu intră în total): encoder riglă DRO ≈ 421 lei; encoder AS5311 ≈ 522 lei; Lanț portcablu 10×15 mm ≈ 28 lei; sondă DS18B20 ≈ 14 lei; Prelungitor cablu motor 3 m ≈ 30 lei; alimentare varianta B (electrician) ≈ 140 lei.

## 2. Variante de lungime a șinei și prețuri sugerate

Diferențele provin din profil, curea, capac anti-praf, grinda suport, masa de sprijin, numărul de picioare, cabluri și (la 3000 mm) kitul de
îmbinare. Prețul sugerat se calculează din costul de producție (lot 50 buc.) pentru o marjă brută țintă după comisioane de
38 % (kit) / 45 % (produs), rotunjit la „…90 lei”.

| Cursă utilă | Profil | Curea (cumpărat) | Picioare | Materiale kit DIY | Materiale produs | Δ față de 2000 (DIY/produs) | Cost producție DIY / produs (fără TVA) | **Preț sugerat kit DIY** | **Preț sugerat produs** | Marjă DIY / produs |
|---:|---|---|---:|---:|---:|---|---|---:|---:|---|
| 1000 mm | 1200 | 2,53 m (3 m) | 1 | 2126 | 2431 | -297 / -297 | 1674 / 2349 | **3790 lei** | **6090 lei** | 39 % / 45 % |
| 1500 mm | 1700 | 3,53 m (4 m) | 2 | 2334 | 2639 | -89 / -89 | 1816 / 2494 | **4090 lei** | **6490 lei** | 38 % / 46 % |
| **2000 mm** | 2200 | 4,53 m (5 m) | 2 | 2423 | 2728 | — | 1876 / 2556 | **4290 lei** | **6590 lei** | 39 % / 45 % |
| 3000 mm | 2×1600 | 6,53 m (7 m) | 3 | 2810 | 3115 | +387 / +387 | 2166 / 2924 | **4890 lei** | **7590 lei** | 38 % / 45 % |

**La 3000 mm se recomandă encoderul liniar** (CALCULE §8) — adăugați ≈ 476 lei (riglă DRO) la materiale.

### Ce diferă între kit DIY și produs asamblat
| Element | Kit DIY | Produs asamblat |
|---|---|---|
| Releu E-STOP K1 | Omron MY2N + soclu DIN PYF08A | **Omron G7SA** – contacte ghidate forțat (EN 61810-3) |
| Buton E-STOP | generic 22 mm, 1NC | Eaton M22 conform EN ISO 13850, 2NC |
| Electronica din cutie | **module** pe placă de montaj + șină DIN, cablate de client (`CABLARE-MODULE.md`) | placa OD-CTRL — **PCB: de proiectat (KiCad) — etapa următoare** (`CABLARE.md`) |
| Senzor HOME | LJ12A3-4-Z/**BY** — PNP (repetabilitate ≈ 0,04 mm) | Omron E2B (≤ 0,01 mm), conector M12 |
| Buton CONFIRM | generic LA38 | Schneider XB5 |
| Firmware | opțiunea hardware **DIY** (EN activ LOW, buzzer activ, RS485 cu direcție automată) | opțiunea hardware **PCB** |
| Montaj | clientul montează modulele și face cablajul (CABLARE-MODULE.md) | montat, cablat, calibrat, instalat pe fierăstrău |

## 3. Model de cost (șină 2000 mm, lot 50 buc.)

| Element | Kit DIY | Produs asamblat |
|---|---:|---:|
| Materiale la preț de listă (cu TVA) | 2423 | 2728 |
| Materiale în lot, fără TVA (−20 % volum) | 1602 | 1804 |
| Manoperă (70 lei/h: kitting 1,5 h / montaj + cablare + calibrare + test 5 h) | 105 | 350 |
| Ambalaj | 55 | 85 |
| Amortizare certificare / încercări EMC / documentație | 60 | 125 |
| Transport inclus | 0 | 70 |
| Rezervă garanție (3 % / 5 %) | inclusă | inclusă |
| **Cost de producție estimat (fără TVA)** | **1876** | **2556** |
| **Preț de vânzare sugerat (cu TVA 21 %)** | **4290 lei** | **6590 lei** |
| Preț fără TVA | 3545 | 5446 |
| Marjă brută după comisioane 8 % | 39 % | 45 % |

Poziționare: opritoarele automate industriale (TigerStop, Razorgage etc.) costă de 5–15 ori mai mult; opritoarele manuale cu riglă
digitală costă 800–2.000 lei dar nu poziționează singure și nu au ecran cu liste de debitare. Prețul lasă loc pentru reduceri de lansare (−10 %)
și reselleri (−20 %). Funcțiile „Pro” (licență: liste de debitare nelimitate, optimizare, export) se pot vinde separat (ex. 199–299 lei).

## 4. Listă completă (șină 2000 mm)

| V | Subsistem | Ref | Descriere | Valoare | Cod exemplu | Furnizor | Cant | Preț | Total |
|---|---|---|---|---|---|---|---:|---:|---:|
| A | Electronică control | U4 | Placă dezvoltare ESP32-S3 | DevKitC-1 N8R8 | ESP32-S3-DevKitC-1-N8R8 | Optimus Digital / TME / AliExpress | 1 | 75 | 75.00 |
| A | Electronică control | U3 | Driver motor pas cu pas, UART | TMC2209 v1.3, R_sense 0,11 Ω | BTT TMC2209 V1.3 | AliExpress / Bitmi | 1 | 35 | 35.00 |
| P | Electronică control | U1 | Regulator buck 5 V 3 A | LM2596S-5.0 | LM2596S-5.0/NOPB | TME | 1 | 9 | 9.00 |
| P | Electronică control | L1 | Inductor de putere | 33 µH, 3 A | Bourns SRR1260-330M | TME | 1 | 6 | 6.00 |
| P | Electronică control | D2 | Diodă Schottky | 40 V 3 A | SS34 | TME | 1 | 0.6 | 0.60 |
| P | Electronică control | Q1 | P-MOSFET protecție polaritate | -40 V, -50 A | AOD4185 | TME | 1 | 3 | 3.00 |
| P | Electronică control | DZ1 | Diodă Zener | 12 V | BZT52C12 | TME | 1 | 0.3 | 0.30 |
| P | Electronică control | D1 | TVS unidirecțional | 28 V, 600 W | SMBJ28A | TME | 1 | 1.5 | 1.50 |
| P | Electronică control | F1 | Siguranță lentă + suport PCB | T 3,15 A 250 V | Littelfuse 0215003.15 + suport | TME / Conexelectronic | 1 | 6 | 6.00 |
| P | Electronică control | F2 | Siguranță resetabilă PTC | 0,3 A hold | MF-MSMF030-2 | TME | 1 | 1.2 | 1.20 |
| P | Electronică control | F3 | Siguranță resetabilă PTC | 0,1 A hold | MF-MSMF010-2 | TME | 1 | 1.2 | 1.20 |
| P | Electronică control | F4 | Siguranță resetabilă PTC | 0,2 A hold | MF-MSMF020-2 | TME | 1 | 1.2 | 1.20 |
| P | Electronică control | F5 | Siguranță resetabilă PTC (ieșire +5V spre display) | 1,1 A hold / 2,2 A trip | Littelfuse 1812L110/16DR | TME | 1 | 2 | 2.00 |
| P | Electronică control | C1,C12 | Condensator electrolitic low-ESR | 470 µF 35 V | Panasonic EEU-FR1V471 | TME | 2 | 2.5 | 5.00 |
| P | Electronică control | C13 | Condensator electrolitic low-ESR | 100 µF 35 V | Panasonic EEU-FR1V101 | TME | 1 | 1.2 | 1.20 |
| P | Electronică control | C3 | Condensator electrolitic | 100 µF 50 V | EEU-FR1H101 | TME | 1 | 1.5 | 1.50 |
| P | Electronică control | C4 | Condensator electrolitic low-ESR | 220 µF 10 V | EEU-FR1A221 | TME | 1 | 1 | 1.00 |
| P | Electronică control | C2,C8,C14,C60,+decuplare | Condensator ceramic X7R | 100 nF 50 V | CL21B104KBCNNNC | TME | 11 | 0.15 | 1.65 |
| P | Electronică control | C11,C20,C23,C26 | Condensator ceramic X7R | 10 nF 50 V | CL21B103KBANNNC | TME | 4 | 0.15 | 0.60 |
| P | Electronică control | C40–C42 | Condensator ceramic C0G | 100 pF 50 V | CL21C101JBANNNC | TME | 3 | 0.15 | 0.45 |
| P | Electronică control | R5,R6,R20,R23,R26 | Rezistor 0,25 W | 4,7 kΩ 1 % | RC1206FR-074K7L | TME | 5 | 0.1 | 0.50 |
| P | Electronică control | R4,R7,R13,R21,R24,R27,R60 | Rezistor | 10 kΩ 1 % | RC0805FR-0710KL | TME | 7 | 0.08 | 0.56 |
| P | Electronică control | R3,R9,R15,R30,R49 | Rezistor | 100 kΩ 1 % | RC0805FR-07100KL | TME | 5 | 0.08 | 0.40 |
| P | Electronică control | R12,R22,R25,R28,R40–R42 | Rezistor | 1 kΩ 1 % | RC0805FR-071KL | TME | 7 | 0.08 | 0.56 |
| P | Electronică control | R43,R44,R46–R48,R51 | Rezistor pull-up | 4,7 kΩ 1 % | RC0805FR-074K7L | TME | 6 | 0.08 | 0.48 |
| P | Electronică control | R14,R29,R50 | Rezistor gate | 100 Ω | RC0805FR-07100RL | TME | 3 | 0.08 | 0.24 |
| P | Electronică control | R45 | Rezistor serie date LED | 330 Ω | RC0805FR-07330RL | TME | 1 | 0.08 | 0.08 |
| P | Electronică control | R2 | Rezistor gate Q1 | 47 kΩ | RC0805FR-0747KL | TME | 1 | 0.08 | 0.08 |
| P | Electronică control | R61,R62 | Rezistor polarizare RS485 | 680 Ω 1 % | RC0805FR-07680RL | TME | 2 | 0.08 | 0.16 |
| P | Electronică control | R63 | Rezistor terminare RS485 | 120 Ω 1 % | RC0805FR-07120RL | TME | 1 | 0.08 | 0.08 |
| P | Electronică control | JP1 | Jumper terminare 120 Ω (baretă 2p 2,54 + jumper) | — | generic | Optimus Digital | 1 | 1 | 1.00 |
| P | Electronică control | U13 | Transceiver RS485 half-duplex 3,3 V | SP3485 / MAX3485 | SP3485EN-L/TR | TME | 1 | 6 | 6.00 |
| P | Electronică control | D60 | Protecție TVS linii RS485 | SM712 (−7/+12 V) | SM712-02HTG | TME | 1 | 2 | 2.00 |
| P | Electronică control | U5–U8 | Optocuplor | PC817C (CTR 200–400 %) | Sharp PC817X3NSZ9F | TME / Conexelectronic | 4 | 0.8 | 3.20 |
| P | Electronică control | D6,D20,D23,D26 | Diodă semnal | 1N4148W | 1N4148W | TME | 4 | 0.15 | 0.60 |
| P | Electronică control | D4 | Diodă redresoare (flyback releu) | 1N4007 | 1N4007 / M7 | TME | 1 | 0.2 | 0.20 |
| P | Electronică control | D5 | Diodă Schottky alimentare devkit | 40 V 1 A | SS14 | TME | 1 | 0.4 | 0.40 |
| P | Electronică control | D40–D42 | Protecție ESD linii encoder | 5 V | PESD5V0S1BL | TME | 3 | 0.6 | 1.80 |
| P | Electronică control | Q3,Q4 | N-MOSFET logic-level | 30 V 5,8 A | AO3400A | TME | 2 | 0.5 | 1.00 |
| P | Electronică control | Q5 | N-MOSFET semnal | 60 V 0,3 A | 2N7002 | TME | 1 | 0.3 | 0.30 |
| P | Electronică control | U10 | Buffer triplu Schmitt, intrări 5 V tolerante | 74LVC3G17 | SN74LVC3G17DCUR | TME | 1 | 2.5 | 2.50 |
| P | Electronică control | U12 | Buffer translatare 3,3→5 V | 74AHCT1G125 | SN74AHCT1G125DBVR | TME | 1 | 1.5 | 1.50 |
| P | Electronică control | BZ1 | Buzzer pasiv magnetic (pe placă) | 5 V, 2,7 kHz, Ø12 mm | CUI CEM-1203(42) | TME / Optimus Digital | 1 | 3 | 3.00 |
| P | Electronică control | LED1 | LED verde POWER | verde | LTST-C171GKT | TME | 1 | 0.3 | 0.30 |
| P | Electronică control | J1,J4 | Bornă PCB cu șurub 2 poli | 5,08 mm | Phoenix MKDS 1,5/2-5,08 (sau echiv.) | TME / Conexelectronic | 2 | 2.5 | 5.00 |
| P | Electronică control | J13 | Bornă PCB 5 poli cu mufă detașabilă (HMI: +5V, GND, SH, A, B) | 3,5 mm | Phoenix MC 1,5/5-G-3,5 + MC 1,5/5-ST-3,5 | TME | 1 | 8 | 8.00 |
| P | Electronică control | J2,J7,J12 | Conector JST XH 4 poli (soclu + mufă + pini) | 2,5 mm | B4B-XH-A + XHP-4 | TME / Optimus Digital | 3 | 1.2 | 3.60 |
| P | Electronică control | J5,J6,J10,J11 | Conector JST XH 3 poli (soclu + mufă + pini) | 2,5 mm | B3B-XH-A + XHP-3 | TME / Optimus Digital | 4 | 1 | 4.00 |
| P | Electronică control | J9 | Conector JST XH 6 poli | 2,5 mm | B6B-XH-A + XHP-6 | TME | 1 | 1.5 | 1.50 |
| P | Electronică control | — | Barete mamă pentru devkit și driver | 2×22 + 2×8 (+1×2 DIAG) | generic | Optimus Digital | 1 | 6 | 6.00 |
| P | Electronică control | PCB | Placă PCB OD-CTRL 2 straturi, 1,6 mm, 1 oz — PCB: de proiectat (KiCad) — etapa următoare | ≈ 120×100 mm | JLCPCB / PCBWay (lot 5–10 buc.) | online | 1 | 20 | 20.00 |
| P | Electronică control | PCBA | Asamblare SMD la fabricant + test (cost / placă la 50 buc.) | — | JLCPCB PCBA | online | 1 | 48 | 48.00 |
| A | Electronică control | PS1 | Sursă externă 24 V 2,5 A, SELV, CE, cablu IEC (se conectează doar în priză) | 60 W | Mean Well GST60A24-P1J | TME | 1 | 125 | 125.00 |
| D | Electronică control | BK1 | Placă de borne cu șurub pentru ESP32-S3-DevKitC-1 (44 pini, cu găuri de fixare) | 2,54 / 3,5 mm | ESP32-S3 DevKitC terminal adapter | AliExpress / Optimus Digital | 1 | 25 | 25.00 |
| D | Electronică control | PA1 | Placă-adaptor driver (construită de client): cablaj de test 5×7 cm, 2 barete mamă 1×8, 5 borne KF301-3P + 3 KF301-2P 5 mm, 4 borne 3,5 mm | — | perfboard 5×7 + KF301 | Optimus Digital | 1 | 18 | 18.00 |
| D | Electronică control | PA1-C | Electrolitic VM pe PA1 | 100 µF 50 V | EEU-FR1H101 | TME / Optimus Digital | 1 | 1.5 | 1.50 |
| D | Electronică control | PA1-R | Rezistoare PA1: 10 kΩ (EN pull-up, divizor), 1 kΩ (UART), 100 kΩ (DIAG, divizor) + 100 nF | THT 0,25 W | kit rezistoare | Optimus Digital | 1 | 3 | 3.00 |
| D | Electronică control | U1 | Modul buck LM2596 reglabil, reglat la 5,10 V | 3 A | LM2596 DC-DC module | Optimus Digital / Bitmi | 1 | 12 | 12.00 |
| D | Electronică control | OPT1 | Modul optocuplor 4 canale PC817, intrare 24 V (3,6–30 V), ieșire 3,3 V | 4 canale | PC817 4-ch optocoupler isolation board | AliExpress / Bitmi | 1 | 15 | 15.00 |
| D | Electronică control | Q1,Q2 | Modul MOSFET D4184 (AOD4184A), comandă 3,3 V (LED CONFIRM, buzzer) | 15 A | D4184 MOSFET trigger module | Optimus Digital / AliExpress | 2 | 6 | 12.00 |
| D | Electronică control | RS1 | Modul TTL ↔ RS485 3,3 V cu direcție automată (VCC, TXD, RXD, GND / A+, B−) | 3,3 V | XY-017 / „auto direction” RS485 | AliExpress / Optimus Digital | 1 | 12 | 12.00 |
| D | Electronică control | BZ1 | Buzzer ACTIV 5 V (sună la tensiune continuă) | 5 V | buzzer activ 5 V | Optimus Digital | 1 | 3 | 3.00 |
| D | Electronică control | D1 | Diodă Schottky în firul +5 V al LED-urilor WS2812 (nivel logic 3,3 V) | 1N5819 | 1N5819 | Optimus Digital | 1 | 0.5 | 0.50 |
| D | Electronică control | X1 | Cleme DIN 2,5 mm² (21 buc.) + 2 capete + 4 punți pieptene + etichete grupe | 2,5 mm² | Phoenix UT 2,5 / Wago 2002 sau generic | TME / Dedeman | 1 | 65 | 65.00 |
| D | Electronică control | X3 | Conector WAGO 221-413 (distribuție 3,3 V) | 3 poli | WAGO 221-413 | Dedeman | 1 | 3 | 3.00 |
| D | Electronică control | F1,F2 | Portsiguranță DIN 5×20 + siguranțe T 3,15 A (F1) și F 1 A (F2), câte 2 buc. | 5×20 | generic DIN 5×20 | TME / Conexelectronic | 2 | 14 | 28.00 |
| D | Electronică control | — | Șină DIN 35 mm 30 cm + placă de montaj (Al 2 mm / FR4 / placaj 6 mm) 260×200 mm, distanțiere M3×10 (20 buc.) | — | — | Dedeman / TME | 1 | 35 | 35.00 |
| D | Cabluri & conectori | — | Mufe Dupont mamă + carcase 1 pin (set 40 buc.) + clește sertizare (sau lipire directă) | 2,54 mm | Dupont kit | Optimus Digital | 1 | 25 | 25.00 |
| D | Siguranță, comenzi & senzori | K1 | Releu 24 V DC, 2 contacte comutatoare, montat pe soclu DIN | 5 A | Omron MY2N-D2 DC24 + soclu PYF08A-E | TME / Conexelectronic | 1 | 45 | 45.00 |
| P | Siguranță, comenzi & senzori | K1 | Releu de siguranță cu contacte ghidate forțat | 24 V DC, 2NO+2NC | Omron G7SA-2A2B DC24 | TME | 1 | 140 | 140.00 |
| D | Siguranță, comenzi & senzori | S1 | Buton E-STOP ciupercă 40 mm, cu reținere, 1NC | 22 mm | LAY37-11ZS / XB2-ES542 | AliExpress / Conexelectronic | 1 | 30 | 30.00 |
| P | Siguranță, comenzi & senzori | S1 | Buton E-STOP (EN ISO 13850), 2NC | 22 mm | Eaton M22-PVT + M22-K02 + M22-I1-Y | TME | 1 | 160 | 160.00 |
| D | Siguranță, comenzi & senzori | S2 | Buton CONFIRM iluminat NO, LED 24 V verde | 22 mm | LA38-11D / XB2-EW3361 | AliExpress / Conexelectronic | 1 | 18 | 18.00 |
| P | Siguranță, comenzi & senzori | S2 | Buton CONFIRM iluminat NO, LED 24 V verde | 22 mm | Schneider XB5AW33B5 | TME | 1 | 95 | 95.00 |
| A | Siguranță, comenzi & senzori | LED-uri | Bandă/placă WS2812B, 3 LED (în capacul cutiei) | 5 V | WS2812B 3 px | Optimus Digital | 1 | 6 | 6.00 |
| D | Siguranță, comenzi & senzori | B1 | Senzor inductiv M12 PNP NO, 4 mm, 10–30 V (HOME) — PNP obligatoriu pe kitul din module | Sn 4 mm | LJ12A3-4-Z/BY | AliExpress / Optimus Digital | 1 | 18 | 18.00 |
| P | Siguranță, comenzi & senzori | B1 | Senzor inductiv M12 NPN NO, conector M12 (HOME) | Sn 4 mm, repetabilitate ≤ 0,01 mm | Omron E2B-M12KS04-M1-C1 + cablu M12 | TME | 1 | 160 | 160.00 |
| A | Siguranță, comenzi & senzori | B2 | Microîntrerupător cu rolă (LIMITĂ capăt), folosit pe NC | 5 A | Omron V-156-1C25 | TME | 1 | 12 | 12.00 |
| A | Display HMI | HMI1 | Placă display Waveshare ESP32-S3-Touch-LCD-4.3 (4,3" 800×480 IPS, touch capacitiv GT911, RS485 + CAN pe placă, ESP32-S3 N16R8) | 5 V, ≈ 0,5 A | Waveshare ESP32-S3-Touch-LCD-4.3 (SKU 25948) | eMAG.ro / Waveshare / TME | 1 | 245 | 245.00 |
| A | Display HMI | — | Carcasă display 4,3" (print 3D PETG/ASA sau cutie ABS cu decupaj 96×56), garnitură, presetupă M12, șuruburi M2,5 | IP40 față | execuție proprie / Kradex | atelier local / TME | 1 | 45 | 45.00 |
| A | Display HMI | — | Braț articulat cu clemă de masă (0–60 mm) și prindere VESA 75 / M6, lungime 300–400 mm | — | suport tabletă / monitor mic | eMAG / AliExpress / Dedeman | 1 | 65 | 65.00 |
| A | Display HMI | — | Cablu USB-C tată cu capete libere (pigtail) pentru intrarea 5 V a display-ului — vezi DISPLAY.md §4 (de verificat pe placa reală) | 2 × 0,5 mm² | USB-C pigtail 5 V | Optimus Digital / AliExpress | 1 | 12 | 12.00 |
| A | Motor & transmisie | M1 | Motor NEMA 17, 0,59 Nm, 2,0 A, ax 5 mm | 48 mm | 17HS19-2004S1 | StepperOnline / Bitmi | 1 | 65 | 65.00 |
| A | Motor & transmisie | — | Curea GT2 10 mm cu inserție OȚEL, 5 m (necesar ≈ 4,53 m) | pas 2 mm | GT2-10 steel core | AliExpress / Bitmi | 5 | 9 | 45.00 |
| A | Motor & transmisie | — | Fulie GT2 20T, lățime curea 10 mm, alezaj 5 mm, 2 șuruburi | Ø primitiv 12,73 | GT2-20T-10-5 | AliExpress / Bitmi | 1 | 15 | 15.00 |
| A | Motor & transmisie | — | Rolă de întoarcere GT2 20T CU DINȚI, 10 mm, alezaj 5 mm, rulmenți | — | GT2-20T idler 10 mm | AliExpress / Bitmi | 1 | 15 | 15.00 |
| A | Motor & transmisie | — | Placă motor NEMA 17 pentru 2060 + placă capăt rolă cu tensionare (Al 5 mm), găuri simetrice (montaj stânga/dreapta) | — | debitare laser / CNC | atelier local | 1 | 70 | 70.00 |
| A | Motor & transmisie | — | Cleme curea pe sanie (2 buc.) | 10 mm | belt clamp GT2-10 | AliExpress / print 3D | 1 | 10 | 10.00 |
| A | Mecanică & montaj universal | — | Profil aluminiu V-slot 2060, 2200 mm | 6063-T5 | V-slot 20×60 | Bitmi / AliExpress / ITEM local | 1 | 140 | 140.00 |
| A | Mecanică & montaj universal | — | Placă sanie (gantry plate 20-80) + 4 roți V POM cu 625ZZ + distanțiere (2 excentrice) | — | V-slot gantry kit | Bitmi / AliExpress | 1 | 75 | 75.00 |
| A | Mecanică & montaj universal | — | Flip-stop reversibil (st./dr.): cornier Al 40×40×4, ax Ø6 inox, bilă cu arc (2 poziții), paletă culisantă 0–150 mm, pastilă reglaj M6×0,75 | — | execuție proprie | atelier local | 1 | 55 | 55.00 |
| A | Mecanică & montaj universal | — | Țintă oțel pentru senzorul HOME + suport senzor M12 cu fantă | — | — | atelier local | 1 | 10 | 10.00 |
| A | Mecanică & montaj universal | — | Capac anti-praf curea: profil U PVC/Al 2,2 m + perie etanșare 2×2,2 m | — | — | Dedeman / AliExpress | 1 | 70 | 70.00 |
| A | Mecanică & montaj universal | — | Fixare profil 2060 pe grinda suport: piulițe T M5, șuruburi M5×12, șaibe de calare 0,1/0,2/0,5 mm | — | — | Bitmi / AliExpress | 1 | 52 | 52.00 |
| A | Mecanică & montaj universal | — | Tampoane de capăt cauciuc (2), riglă autoadezivă (vizual) | — | — | Dedeman / AliExpress | 1 | 26 | 26.00 |
| A | Mecanică & montaj universal | MU1 | Bridă universală de prindere pe masa/aripa fierăstrăului: cornier oțel 5 mm cu fante (±30 mm orizontal, ±20 mm vertical) + menghină M10 cu talpă rotativă (deschidere 10–60 mm) | zincat | execuție proprie (debitare laser) | atelier local / Dedeman (menghine) | 2 | 60 | 120.00 |
| A | Mecanică & montaj universal | MU2 | Grindă suport: țeavă rectangulară oțel 80×40×2 zincată, 2,2 m, cu găuri pentru piulițele T | S235 | țeavă 80×40×2 | Dedeman / depozit metalurgic | 1 | 55 | 55.00 |
| A | Mecanică & montaj universal | MU3 | Picior telescopic reglabil 750–1000 mm: țeavă 40×40×2 în 50×50×2, bolț Ø8 (găuri la 25 mm), placă cap cu fante ±20 mm, talpă T 500 mm | oțel vopsit | execuție proprie | atelier local | 2 | 95 | 190.00 |
| A | Mecanică & montaj universal | MU4 | Talpă de nivelare articulată M10×60, Ø50, anti-alunecare | ±20 mm reglaj fin | talpă nivelare M10 | Dedeman / Bitmi | 4 | 12 | 48.00 |
| A | Mecanică & montaj universal | MU5 | Masă de sprijin a piesei (prelungire): bandă PAL melaminat / MDF 18 mm × 200 mm × 2,2 m + cant | — | debitare la magazin | Dedeman / Hornbach | 1 | 44 | 44.00 |
| A | Cabluri & conectori | J1b | Mufă panou DC 5,5/2,5 (intrare 24 V în cutie) | 5 A | Lumberg 1613 14 | TME | 1 | 8 | 8.00 |
| A | Cabluri & conectori | — | Cablu motor ecranat 4×0,34 mm² (2 m) + mufă panou GX16-4 (tată + mamă) | — | LiYCY 4×0,34 + GX16-4 | TME / Conexelectronic | 1 | 30 | 30.00 |
| A | Cabluri & conectori | — | Cablu senzori 3×0,25 mm² (3 m HOME + 2,7 m LIMITĂ), cablu pupitru 6×0,25 (2 m) | — | LiYY | TME | 1 | 31 | 31.00 |
| A | Cabluri & conectori | — | Cablu HMI ecranat 2×2×0,5 mm², perechi torsadate (A/B + 5V/GND), 3 m (max. 5 m) | LiYCY-TP | LAPP UNITRONIC LiYCY (TP) 2×2×0,5 | TME / Conexelectronic | 3 | 9 | 27.00 |
| A | Cabluri & conectori | — | Papuci (ferule) izolați 0,25 / 0,5 / 0,75 mm², set 100 buc. + clește | — | set ferule | Dedeman / TME | 1 | 25 | 25.00 |
| A | Cabluri & conectori | — | Marcaje fire (inele numerotate W01…W60) + tub termocontractabil 3/6 mm | — | — | AliExpress / TME | 1 | 20 | 20.00 |
| A | Cabluri & conectori | — | Presetupe M16 (×6) și M12 (×2) cu contrapiuliță | IP68 | LAPP SKINTOP | TME | 1 | 30 | 30.00 |
| P | Cabluri & conectori | — | Fir liţat 0,25 mm², 0,5 m din fiecare culoare: galben (W36), negru (W18 W37), roșu (W27 W35) | 0,25 mm² | H05V-K / LiY | Dedeman / Conexelectronic / TME | 1.5 | 1 | 1.50 |
| P | Cabluri & conectori | — | Fir liţat 0,34 mm², 0,5 m din fiecare culoare: albastru (W13), negru (W10), roșu (W12), verde (W11) | 0,34 mm² | H05V-K / LiY | Dedeman / Conexelectronic / TME | 2 | 1.2 | 2.40 |
| P | Cabluri & conectori | — | Fir liţat 0,75 mm², 0,5 m din fiecare culoare: negru (W07), roșu (W06) | 0,75 mm² | H05V-K / LiY | Dedeman / Conexelectronic / TME | 1 | 2 | 2.00 |
| D | Cabluri & conectori | — | Fir liţat 0,14 mm², 0,5 m din fiecare culoare: alb (W96), galben (W97), verde (W98) | 0,14 mm² | H05V-K / LiY | Dedeman / Conexelectronic / TME | 1.5 | 1.5 | 2.25 |
| D | Cabluri & conectori | — | Fir liţat 0,25 mm², 0,5 m din fiecare culoare: alb (W61 W77), albastru (W59), galben (W57 W79 W86 W89 W93 W100), gri (W60 W76), maro (W62), negru (W67 W73 W75 W80 W82 W87 W90 W91 W95 W101), roz (W63 W78), roșu (W56 W74 W27 W83 W84 W92 W94 W99), verde (W58 W81 W85) | 0,25 mm² | H05V-K / LiY | Dedeman / Conexelectronic / TME | 4.5 | 1 | 4.50 |
| D | Cabluri & conectori | — | Fir liţat 0,34 mm², 0,5 m din fiecare culoare: albastru (W72), negru (W69), roșu (W71), verde (W70) | 0,34 mm² | H05V-K / LiY | Dedeman / Conexelectronic / TME | 2 | 1.2 | 2.40 |
| D | Cabluri & conectori | — | Fir liţat 0,5 mm², 0,5 m din fiecare culoare: negru (W55), roșu (W54 W88) | 0,5 mm² | H05V-K / LiY | Dedeman / Conexelectronic / TME | 1 | 1.5 | 1.50 |
| D | Cabluri & conectori | — | Fir liţat 0,75 mm², 0,5 m din fiecare culoare: negru (W49 W50 W52 W66), roșu (W47 W48 W51 W53 W64 W65) | 0,75 mm² | H05V-K / LiY | Dedeman / Conexelectronic / TME | 1 | 2 | 2.00 |
| P | Carcase & documente | — | Cutie electronică ABS IP54 ≈ 160×110×70 (cu găuri pentru GX16, DC, presetupe) | IP54 | Gainta G2108 / Kradex Z74 | TME | 1 | 45 | 45.00 |
| D | Carcase & documente | — | Cutie electronică ABS IP65 ≈ 280×220×130 cu placă de montaj (module + șină DIN) | IP65 | Gainta G2118 / generic IP65 + placă | TME / Dedeman | 1 | 85 | 85.00 |
| A | Carcase & documente | — | Cutie pupitru (E-STOP + CONFIRM), 2 găuri 22 mm, cu clemă | IP65 | Gainta / generic 2 posturi | TME / Conexelectronic | 1 | 30 | 30.00 |
| A | Carcase & documente | — | Consumabile: coliere, distanțiere M3, șuruburi | — | — | — | 1 | 15 | 15.00 |
| A | Carcase & documente | — | Etichete avertizare (prindere mâini), plăcuță marcaj, manual tipărit | — | — | tipografie | 1 | 15 | 15.00 |
| O | Opțional | ENC | Riglă magnetică DRO 5 µm, cap citire TTL A/B 5 V + bandă 2,2 m (recomandat la 3000 mm) | 5 µm/impuls x4 | Ditron / Sino magnetic scale TTL | AliExpress | 1 | 421 | 421.00 |
| O | Opțional | ENC-alt | Alternativă: senzor AS5311 (placă adaptor) + bandă magnetică 2 mm/pereche poli 2,2 m | 1,953 µm/numărare | ams AS5311-TS_EK_AB + MS10-20 | TME / Mouser | 1 | 522 | 522.00 |
| O | Opțional | — | Lanț portcablu 10×15 mm, jumătate din cursă (doar cu encoder) | — | — | AliExpress | 1 | 28 | 28.00 |
| O | Opțional | B3 | Sondă temperatură DS18B20 (compensare termică) + adaptor cu borne și 4,7 kΩ (la kitul din module) | — | DS18B20 capsulat + adaptor | Optimus Digital | 1 | 14 | 14.00 |
| O | Opțional | — | Prelungitor cablu motor 3 m (montaj cu motorul la capătul îndepărtat de pânză) | 4×0,34 ecranat | LiYCY + GX16-4 | TME | 1 | 30 | 30.00 |
| O | Opțional | PS1-B | Alimentare varianta B: sursă LRS-75-24 cu borne + modul IEC C14 cu siguranță și întrerupător + cutie — DOAR ELECTRICIAN AUTORIZAT | 75 W | Mean Well LRS-75-24 + Schurter KD | TME | 1 | 140 | 140.00 |

## 5. Note de achiziție

1. **Fulia motor: alezaj 5 mm** (axul NEMA 17 are Ø5 mm cu teșitură „D”); o fulie cu alezaj 8 mm NU se potrivește. Strângeți un șurub pe teșitură, celălalt la 90°, cu Loctite 243.
2. **Rola de întoarcere**: curea înfășurată 180° cu dinții spre rolă ⇒ folosiți rolă **cu dinți** 20T. O rolă fără dinți se folosește doar pe spatele curelei.
3. **Curea**: cu inserție de OȚEL (nu fibră de sticlă), lățime 10 mm; lungimea pe variantă în tabelul §2 (2000 mm: ≈ 4,53 m ⇒ 5 m).
4. Profilul V-slot 2060: debitare la lungime ± 0,5 mm cu capete perpendiculare (plăcile de capăt se prind frontal). La 3000 mm: 2 × 1600 mm,
   capetele de îmbinare **frezate plan** (vezi MECANICA §3.7).
5. Driverul TMC2209: module cu pinul **PDN_UART** accesibil (BTT v1.3, FYSETC v3.1). Verificați EN (CABLARE.md pasul 6 / CABLARE-MODULE.md pasul 5 — la kitul din module EN e activ LOW).
6. Sursa de alimentare: **SELV, cu marcaj CE**; pe varianta recomandată nu se lucrează deloc la 230 V (sursa se bagă în priză).
7. **Display Waveshare ESP32-S3-Touch-LCD-4.3**: verificați la cumpărare că este versiunea cu RS485 pe bornă (modelul „-4.3”, nu „-4.3B”/alt
   model cu alt pinout); intrarea de 5 V și borna RS485 se verifică pe placa reală înainte de cablare (`DISPLAY.md` §4).
8. **Kit montaj universal**: bridele și picioarele se pot comanda la un atelier de debitare laser/îndoire (desenele în `mecanica.pdf`, foaia 2);
   tălpile de nivelare M10, menghinele M10 și țeava 80×40 se găsesc la Dedeman/Hornbach.
