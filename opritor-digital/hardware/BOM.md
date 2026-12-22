# BOM — Opritor Digital, rev. hardware A

> Fișier generat de `tools/gen_bom.py` (sursa: lista `ROWS`). Nu editați manual tabelele — modificați scriptul și rulați `python3 hardware/tools/gen_bom.py`.
> Varianta CSV pentru import în foi de calcul: [`BOM.csv`](BOM.csv).

**Prețurile sunt ESTIMĂRI orientative** (lei, cu TVA, decembrie 2026, cantități de 1–10 buc.). Verificați la furnizori înainte de comandă.
Coloana **V**: `A` = în ambele variante, `D` = doar kit DIY, `P` = doar produs asamblat, `O` = opțional (nu intră în total).

Furnizori sugerați (România): **TME** (tme.eu/ro – componente de marcă, livrare 1–2 zile), **Optimus Digital** (module, ESP32, conectori),
**Conexelectronic** (București – componente, butoane, relee), **Bitmi** (V-slot, curele, fulii), **AliExpress** (profile, roți, curele – 2–4 săpt.),
**Dedeman** (perie, profile PVC), atelier local de debitare laser/CNC (plăci aluminiu 5 mm).

## 1. Totaluri pe categorii

| Categorie | Kit DIY (lei) | Produs asamblat – materiale (lei) |
|---|---:|---:|
| Electronică | 254 | 254 |
| Siguranță | 80 | 300 |
| Comenzi | 48 | 125 |
| Indicare | 6 | 6 |
| Senzori | 30 | 172 |
| Alimentare | 133 | 133 |
| Cabluri | 55 | 55 |
| Carcasă | 75 | 75 |
| Motor | 65 | 65 |
| Mecanică | 560 | 560 |
| Documente | 15 | 15 |
| **TOTAL materiale** | **1321** | **1760** |

Opționale (fiecare se adaugă separat): encoder magnetic 420–520 lei, interlock pânză 85–260 lei, DS18B20 10 lei, display 60 lei.

### Ce diferă între variante
| Element | Kit DIY | Produs asamblat |
|---|---|---|
| Releu E-STOP K1 | Finder 40.52 (releu industrial) | **Omron G7SA** – contacte ghidate forțat (EN 61810-3), necesar pentru evaluarea funcției de siguranță |
| Buton E-STOP | generic 22 mm, 1NC | Eaton M22 conform EN ISO 13850, 2NC, carcasă galbenă |
| Senzor HOME | LJ12A3-4-Z/BX (repetabilitate ≈ 0,04 mm) | Omron E2B (repetabilitate ≤ 0,01 mm), conector M12 |
| Buton CONFIRM | generic LA38 | Schneider XB5 |
| Placa OD-CTRL | asamblată SMD (PCBA) și testată, livrată în kit | idem, montată în cutie, cablată, calibrată |

## 2. Model de cost și preț de vânzare sugerat (lot 50 buc.)

| Element | Kit DIY | Produs asamblat |
|---|---:|---:|
| Materiale la preț de listă (cu TVA) | 1321 | 1760 |
| Materiale în lot, fără TVA (−20 % volum) | 874 | 1164 |
| Manoperă (70 lei/h: kitting 1 h / montaj+calibrare+test 4 h) | 70 | 280 |
| Ambalaj | 45 | 70 |
| Amortizare certificare / încercări EMC / documentație | 60 | 125 |
| Transport inclus | 0 | 60 |
| Rezervă garanție (3 % / 5 %) | inclusă | inclusă |
| **Cost de producție estimat (fără TVA)** | **1080** | **1784** |
| **Preț de vânzare sugerat (cu TVA 21 %)** | **2290 lei** | **4490 lei** |
| Preț fără TVA | 1893 | 3711 |
| Marjă brută după comisioane 8 % | 35 % | 44 % |

Poziționare: opritoarele automate industriale (TigerStop, Razorgage etc.) costă de 5–15 ori mai mult; opritoarele manuale cu riglă
digitală costă 800–2.000 lei dar nu poziționează singure. Prețul recomandat lasă loc pentru reduceri de lansare (−10 %) și reselleri (−20 %).
Funcțiile „Pro” (licență în firmware: liste de debitare nelimitate, optimizare, export) pot fi vândute separat (ex. 199–299 lei).

## 3. Listă completă

| V | Ref | Descriere | Valoare | Cod exemplu | Furnizor | Cant | Preț | Total |
|---|---|---|---|---|---|---:|---:|---:|
| A | U4 | Placă dezvoltare ESP32-S3 | DevKitC-1 N8R8 | ESP32-S3-DevKitC-1-N8R8 | Optimus Digital / TME / AliExpress | 1 | 75 | 75.00 |
| A | U3 | Driver motor pas cu pas, UART | TMC2209 v1.3, R_sense 0,11 Ω | BTT TMC2209 V1.3 | AliExpress / Bitmi | 1 | 35 | 35.00 |
| A | U1 | Regulator buck 5 V 3 A | LM2596S-5.0 | LM2596S-5.0/NOPB | TME | 1 | 9 | 9.00 |
| A | L1 | Inductor de putere | 33 µH, 3 A | Bourns SRR1260-330M | TME | 1 | 6 | 6.00 |
| A | D2 | Diodă Schottky | 40 V 3 A | SS34 | TME | 1 | 0.6 | 0.60 |
| O | U1-mod | Modul buck LM2596 reglabil (doar pentru PCB realizat acasă, în locul U1/L1/D2/C3/C4) | ieșire reglată 5,10 V | LM2596 DC-DC module | Optimus Digital / Bitmi | 1 | 12 | 12.00 |
| A | Q1 | P-MOSFET protecție polaritate | -40 V, -50 A | AOD4185 | TME | 1 | 3 | 3.00 |
| A | DZ1 | Diodă Zener | 12 V | BZT52C12 | TME | 1 | 0.3 | 0.30 |
| A | D1 | TVS unidirecțional | 28 V, 600 W | SMBJ28A | TME | 1 | 1.5 | 1.50 |
| A | F1 | Siguranță lentă + suport PCB | T 3,15 A 250 V | Littelfuse 0215003.15 + suport | TME / Conexelectronic | 1 | 6 | 6.00 |
| A | F2 | Siguranță resetabilă PTC | 0,3 A hold | MF-MSMF030-2 | TME | 1 | 1.2 | 1.20 |
| A | F3 | Siguranță resetabilă PTC | 0,1 A hold | MF-MSMF010-2 | TME | 1 | 1.2 | 1.20 |
| A | F4 | Siguranță resetabilă PTC | 0,2 A hold | MF-MSMF020-2 | TME | 1 | 1.2 | 1.20 |
| A | C1,C12 | Condensator electrolitic low-ESR | 470 µF 35 V | Panasonic EEU-FR1V471 | TME | 2 | 2.5 | 5.00 |
| A | C13 | Condensator electrolitic low-ESR | 100 µF 35 V | Panasonic EEU-FR1V101 | TME | 1 | 1.2 | 1.20 |
| A | C3 | Condensator electrolitic | 100 µF 50 V | EEU-FR1H101 | TME | 1 | 1.5 | 1.50 |
| A | C4 | Condensator electrolitic low-ESR | 220 µF 10 V | EEU-FR1A221 | TME | 1 | 1 | 1.00 |
| A | C2,C8,C14,+decuplare | Condensator ceramic X7R | 100 nF 50 V | CL21B104KBCNNNC | TME | 10 | 0.15 | 1.50 |
| A | C11,C20,C23,C26,C31 | Condensator ceramic X7R | 10 nF 50 V | CL21B103KBANNNC | TME | 5 | 0.15 | 0.75 |
| A | C40–C42 | Condensator ceramic C0G | 100 pF 50 V | CL21C101JBANNNC | TME | 3 | 0.15 | 0.45 |
| A | R6,R20,R23,R26,R31,R5 | Rezistor 0,25 W | 4,7 kΩ 1 % | RC1206FR-074K7L | TME | 6 | 0.1 | 0.60 |
| A | R7,R13,R21,R24,R27,R32 | Rezistor | 10 kΩ 1 % | RC0805FR-0710KL | TME | 6 | 0.08 | 0.48 |
| A | R4 | Rezistor | 10 kΩ 1 % | RC0805FR-0710KL | TME | 1 | 0.08 | 0.08 |
| A | R3,R9,R15,R30,R49 | Rezistor | 100 kΩ 1 % | RC0805FR-07100KL | TME | 5 | 0.08 | 0.40 |
| A | R12,R22,R25,R28,R33,R40–R42 | Rezistor | 1 kΩ 1 % | RC0805FR-071KL | TME | 8 | 0.08 | 0.64 |
| A | R46–R48,R43,R44,R51 | Rezistor pull-up | 4,7 kΩ 1 % | RC0805FR-074K7L | TME | 6 | 0.08 | 0.48 |
| A | R14,R29,R50 | Rezistor gate | 100 Ω | RC0805FR-07100RL | TME | 3 | 0.08 | 0.24 |
| A | R45 | Rezistor serie date LED | 330 Ω | RC0805FR-07330RL | TME | 1 | 0.08 | 0.08 |
| A | R2 | Rezistor gate Q1 | 47 kΩ | RC0805FR-0747KL | TME | 1 | 0.08 | 0.08 |
| A | U5–U9 | Optocuplor | PC817C (CTR 200–400 %) | Sharp PC817X3NSZ9F | TME / Conexelectronic | 5 | 0.8 | 4.00 |
| A | D20,D23,D26,D31,D6 | Diodă semnal | 1N4148W | 1N4148W | TME | 5 | 0.15 | 0.75 |
| A | D4 | Diodă redresoare (flyback releu) | 1N4007 | 1N4007 / M7 | TME | 1 | 0.2 | 0.20 |
| A | D5 | Diodă Schottky alimentare devkit | 40 V 1 A | SS14 | TME | 1 | 0.4 | 0.40 |
| A | D40–D42 | Protecție ESD linii encoder | 5 V | PESD5V0S1BL | TME | 3 | 0.6 | 1.80 |
| A | Q3,Q4 | N-MOSFET logic-level | 30 V 5,8 A | AO3400A | TME | 2 | 0.5 | 1.00 |
| A | Q5 | N-MOSFET semnal | 60 V 0,3 A | 2N7002 | TME | 1 | 0.3 | 0.30 |
| A | U10 | Buffer triplu Schmitt, intrări 5 V tolerante | 74LVC3G17 | SN74LVC3G17DCUR | TME | 1 | 2.5 | 2.50 |
| A | U12 | Buffer translatare 3,3→5 V | 74AHCT1G125 | SN74AHCT1G125DBVR | TME | 1 | 1.5 | 1.50 |
| A | BZ1 | Buzzer pasiv magnetic | 5 V, 2,7 kHz, Ø12 mm | CUI CEM-1203(42) | TME / Optimus Digital | 1 | 3 | 3.00 |
| A | LED1 | LED verde POWER | verde | LTST-C171GKT | TME | 1 | 0.3 | 0.30 |
| A | J1,J4 | Bornă PCB cu șurub 2 poli | 5,08 mm | Phoenix MKDS 1,5/2-5,08 (sau echiv.) | TME / Conexelectronic | 2 | 2.5 | 5.00 |
| A | J2,J7,J12 | Conector JST XH 4 poli (soclu + mufă + pini) | 2,5 mm | B4B-XH-A + XHP-4 | TME / Optimus Digital | 3 | 1.2 | 3.60 |
| A | J5,J6,J8,J10,J11 | Conector JST XH 3 poli (soclu + mufă + pini) | 2,5 mm | B3B-XH-A + XHP-3 | TME / Optimus Digital | 5 | 1 | 5.00 |
| A | J9 | Conector JST XH 6 poli | 2,5 mm | B6B-XH-A + XHP-6 | TME | 1 | 1.5 | 1.50 |
| A | — | Barete mamă pentru devkit și driver | 2×22 + 2×8 (+1×2 DIAG) | generic | Optimus Digital | 1 | 6 | 6.00 |
| A | PCB | Placă PCB 2 straturi, 1,6 mm, 1 oz | ≈ 120×90 mm | JLCPCB / PCBWay (lot 5–10 buc.) | online | 1 | 18 | 18.00 |
| A | PCBA | Asamblare SMD la fabricant + test (cost / placă la 50 buc.) | — | JLCPCB PCBA | online | 1 | 45 | 45.00 |
| D | K1 | Releu 24 V DC, 2 contacte (NO) + soclu | 8 A | Finder 40.52.9.024.0000 + 95.85.3 | TME / Conexelectronic | 1 | 45 | 45.00 |
| P | K1 | Releu de siguranță cu contacte ghidate forțat | 24 V DC, 2NO+2NC | Omron G7SA-2A2B DC24 | TME | 1 | 140 | 140.00 |
| D | S1 | Buton E-STOP ciupercă 40 mm, cu reținere, 1NC, în carcasă | 22 mm | LAY37-11ZS / XB2-ES542 + cutie | AliExpress / Conexelectronic | 1 | 35 | 35.00 |
| P | S1 | Buton E-STOP (EN ISO 13850), carcasă galbenă, 2NC | 22 mm | Eaton M22-PVT + M22-K02 + M22-I1-Y | TME | 1 | 160 | 160.00 |
| D | S2 | Buton CONFIRM iluminat NO, LED 24 V verde | 22 mm | LA38-11D / XB2-EW3361 | AliExpress / Conexelectronic | 1 | 18 | 18.00 |
| P | S2 | Buton CONFIRM iluminat NO, LED 24 V verde | 22 mm | Schneider XB5AW33B5 | TME | 1 | 95 | 95.00 |
| A | — | Cutie pupitru (E-STOP + CONFIRM), 2 găuri 22 mm | IP65 | Gainta / generic 2 posturi | TME / Conexelectronic | 1 | 30 | 30.00 |
| A | LED-uri | Bandă/placă WS2812B, 3 LED | 5 V | WS2812B 3 px | Optimus Digital | 1 | 6 | 6.00 |
| D | B1 | Senzor inductiv M12 NPN NO, 4 mm, 10–30 V (HOME) | Sn 4 mm | LJ12A3-4-Z/BX | AliExpress / Optimus Digital | 1 | 18 | 18.00 |
| P | B1 | Senzor inductiv M12 NPN NO, conector M12 (HOME) | Sn 4 mm, repetabilitate ≤ 0,01 mm | Omron E2B-M12KS04-M1-C1 + cablu M12 | TME | 1 | 160 | 160.00 |
| A | B2 | Microîntrerupător cu rolă (LIMITĂ capăt), folosit pe NC | 5 A | Omron V-156-1C25 | TME | 1 | 12 | 12.00 |
| A | PS1 | Sursă externă 24 V 2,5 A, SELV, CE, cablu IEC | 60 W | Mean Well GST60A24-P1J | TME | 1 | 125 | 125.00 |
| A | J1b | Mufă panou DC 5,5/2,5 (pentru sursa desktop) | 5 A | Lumberg 1613 14 | TME | 1 | 8 | 8.00 |
| A | — | Cablu motor ecranat 4×0,35 mm² (2 m) + mufă GX16-4 | — | LiYCY 4×0,34 + GX16-4 | TME / Conexelectronic | 1 | 30 | 30.00 |
| A | — | Cablu senzori 3×0,25 mm² (3 m), cablu pupitru 6×0,25 (2 m) | — | LiYY | TME | 1 | 25 | 25.00 |
| A | — | Cutie electronică ABS IP54 ≈ 160×110×70 + presetupe M16 (×5) | IP54 | Gainta G2108 / Kradex Z74 | TME | 1 | 55 | 55.00 |
| A | — | Consumabile: papuci, tub termo, coliere, distanțiere M3 | — | — | — | 1 | 20 | 20.00 |
| A | M1 | Motor NEMA 17, 0,59 Nm, 2,0 A, ax 5 mm | 48 mm | 17HS19-2004S1 | StepperOnline / Bitmi | 1 | 65 | 65.00 |
| A | — | Profil aluminiu V-slot 2060, debitat 2200 mm | 6063-T5 | V-slot 20×60 | Bitmi / AliExpress / ITEM local | 1 | 140 | 140.00 |
| A | — | Placă sanie (gantry plate 20-80) + 4 roți V POM cu 625ZZ + distanțiere (2 excentrice) | — | V-slot gantry kit | Bitmi / AliExpress | 1 | 75 | 75.00 |
| A | — | Curea GT2 10 mm cu inserție OȚEL, 5 m (necesar ≈ 4,6 m) | pas 2 mm | GT2-10 steel core | AliExpress / Bitmi | 5 | 9 | 45.00 |
| A | — | Fulie GT2 20T, lățime curea 10 mm, alezaj 5 mm, 2 șuruburi | Ø primitiv 12,73 | GT2-20T-10-5 | AliExpress / Bitmi | 1 | 15 | 15.00 |
| A | — | Rolă de întoarcere GT2 20T CU DINȚI, 10 mm, alezaj 5 mm, rulmenți | — | GT2-20T idler 10 mm | AliExpress / Bitmi | 1 | 15 | 15.00 |
| A | — | Placă motor NEMA 17 pentru 2060 + placă capăt rolă cu tensionare (Al 5 mm) | — | debitare laser / CNC | atelier local | 1 | 70 | 70.00 |
| A | — | Cleme curea pe sanie (2 buc.) | 10 mm | belt clamp GT2-10 | AliExpress / print 3D | 1 | 10 | 10.00 |
| A | — | Ansamblu flip-stop: cornier Al 40×40×4, ax Ø6 inox, pastilă de contact, șurub reglaj M6×0,75 | — | execuție proprie | atelier local | 1 | 45 | 45.00 |
| A | — | Țintă oțel pentru senzorul HOME + suport senzor M12 | — | — | atelier local | 1 | 10 | 10.00 |
| A | — | Capac anti-praf curea: profil U PVC/Al 2,2 m + perie etanșare 2×2,2 m | — | — | Dedeman / AliExpress | 1 | 70 | 70.00 |
| A | — | Prindere pe masă/suport: 4 colțare 2060, piulițe T M5 ×30, șuruburi M5 | — | — | Bitmi / AliExpress | 1 | 40 | 40.00 |
| A | — | Tampoane de capăt cauciuc (2), riglă autoadezivă 2 m (vizual) | — | — | Dedeman / AliExpress | 1 | 25 | 25.00 |
| A | — | Etichete avertizare (prindere mâini, tensiune), plăcuță marcaj, manual tipărit | — | — | tipografie | 1 | 15 | 15.00 |
| O | ENC | Riglă magnetică DRO 5 µm, cap citire TTL A/B 5 V + bandă 2,2 m | 5 µm/impuls x4 | Ditron / Sino magnetic scale TTL | AliExpress | 1 | 420 | 420.00 |
| O | ENC-alt | Alternativă: senzor AS5311 (placă adaptor) + bandă magnetică 2 mm/pereche poli 2,2 m | 1,953 µm/numărare | ams AS5311-TS_EK_AB + MS10-20 | TME / Mouser | 1 | 520 | 520.00 |
| O | — | Lanț portcablu 10×15 mm, 1,2 m (doar cu encoder) | — | — | AliExpress | 1 | 30 | 30.00 |
| O | INT-A | Releu de curent cu miez deschis autoalimentat, ieșire contact NO + adaptor „line splitter” certificat | 1–50 A | Senva C-2320 / CR Magnetics CR9321 + splitter | online | 1 | 260 | 260.00 |
| O | INT-B | Releu interfață 230 V AC pe șină DIN + cutie, montaj de electrician autorizat | 6 kV izolație | Finder 38.51.0.240.0060 + 93.01 | TME / Conexelectronic | 1 | 85 | 85.00 |
| O | B3 | Sondă temperatură DS18B20 (compensare termică) | — | DS18B20 capsulat | Optimus Digital | 1 | 10 | 10.00 |
| O | DISP | Display tactil I²C/SPI (alternativă la telefon) – vezi app | — | ex. 2,8" / OLED 1,3" | Optimus Digital | 1 | 60 | 60.00 |

## 4. Note de achiziție

1. **Fulia motor: alezaj 5 mm** (axul NEMA 17 are Ø5 mm cu teșitură „D”); o fulie cu alezaj 8 mm NU se potrivește. Strângeți un șurub pe teșitură, celălalt la 90°, cu Loctite 243.
2. **Rola de întoarcere**: curea înfășurată 180° cu dinții spre rolă ⇒ folosiți rolă **cu dinți** 20T (aceeași rază primitivă ca fulia ⇒ curele paralele cu profilul). O rolă fără dinți se folosește doar pe spatele curelei.
3. **Curea**: verificați să fie cu inserție de OȚEL (nu fibră de sticlă) și lățime 10 mm; necesar ≈ 4,6 m pentru profil 2200 mm (se cumpără 5 m).
4. Profilul V-slot 2060: cereți debitare la 2200 ± 0,5 mm cu capete perpendiculare (plăcile de capăt se prind frontal).
5. Driverul TMC2209: alegeți module cu pinul **PDN_UART** accesibil (BTT v1.3, FYSETC v3.1). La unele module EN are pull-down intern (driver mereu activ) — verificați cu ohmmetrul (vezi `CABLARE.md` §4).
6. Sursa de alimentare trebuie să fie **SELV, cu marcaj CE**, iar pe varianta DIY nu se cablează niciodată 230 V pe placa OD-CTRL.
