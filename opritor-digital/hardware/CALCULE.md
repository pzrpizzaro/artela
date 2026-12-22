# CALCULE DE DIMENSIONARE — Opritor Digital, rev. A

Toate cifrele de mai jos se reproduc cu `python3 hardware/tools/calcule.py`. Valorile marcate *(estimare)* trebuie confirmate pe prototip
(procedurile de măsurare sunt la fiecare secțiune).

**Date de intrare**

| Parametru | Valoare |
|---|---|
| Cursă utilă | 0–2000 mm (poziția FEȚEI opritorului față de pânză) |
| Profil | V-slot 2060, 2200 mm |
| Transmisie | curea GT2 10 mm cu inserție de oțel, buclă deschisă prinsă de sanie |
| Fulie motor | GT2 20T ⇒ 40 mm/rot, Ø primitiv 12,732 mm, r = 6,366 mm |
| Motor de referință | 17HS19-2004S1: 0,59 Nm @ 2,0 A, 1,4 Ω, 3,0 mH, 82 g·cm² |
| Curent de lucru | 0,9 A RMS (`motorCurrent` = 900) |
| Masă sanie + flip-stop + roți | 1,5 kg *(estimare)* |
| Frecare (4 roți V POM + curea) | 5 N *(estimare conservativă; tipic 2–4 N)* |
| Accelerație / viteză | 800 mm/s² / 250 mm/s |
| Alimentare | 24 V DC |

---

## 1. Rezoluție (pași/mm)

pași/mm = (200 pași/rot × microstep) / 40 mm/rot

| Microstep | pași/mm | Rezoluție teoretică | Frecvență STEP la 250 mm/s |
|---|---:|---:|---:|
| 1/8 | 40 | 25,0 µm | 10 kHz |
| **1/16 (implicit)** | **80** | **12,5 µm** | **20 kHz** |
| 1/32 | 160 | 6,25 µm | 40 kHz |

Rezoluția teoretică nu este precizie: un pas întreg (200/rot) = **0,2 mm**, iar eroarea unghiulară a unui motor hibrid este
±3–5 % dintr-un pas întreg, necumulativă ⇒ **±0,01 mm**. 1/16 este compromisul optim (TMC2209 interpolează intern la 1/256 — mișcare lină).
`stepsPerMm` = 80 este valoarea nominală; după `calibrate` (măsurare pe 1500–2000 mm) valoarea reală diferă tipic cu 0,1–0,4 %
(toleranța pasului curelei și a diametrului fuliei) — **calibrarea pe lungime mare este obligatorie** (vezi `MECANICA.md` §6).

## 2. Cuplu necesar și viteză maximă

Masă echivalentă (raportată la sanie):

m_eq = m_sanie + J_rotor/r² + m_curea + J_fulii/r² = 1,5 + 8,2·10⁻⁶/(6,366·10⁻³)² + 0,013·4,5 + ≈0,01 = **1,77 kg**

Forța maximă: F = F_frecare + m_eq·a = 5 + 1,77 × 0,8 = **6,4 N** ⇒ cuplu **T = F·r = 0,041 Nm**.

Cuplul static disponibil la 0,9 A: 0,59 × 0,9/2,0 = **0,266 Nm** ⇒ **factor de siguranță 6,5** în regim static.

Curba cuplu–viteză (model: tensiune disponibilă 23,4 V, E = Kₑ·ω, Z = √(R² + (50ω·L)²), factor 0,85 pentru pierderi dinamice):

| Viteză [mm/s] | rot/min | I posibil [A RMS] | Cuplu disponibil [Nm] | Factor siguranță |
|---:|---:|---:|---:|---:|
| 50 | 75 | 0,90 | 0,226 | 5,5 |
| 150 | 225 | 0,90 | 0,226 | 5,5 |
| **250** | **375** | **0,90** | **0,226** | **5,5** |
| 300 | 450 | 0,90 | 0,226 | 5,5 |
| 350 | 525 | 0,90 | 0,226 | 5,5 |
| 400 | 600 | 0,76 | 0,192 | 4,7 |
| 450 | 675 | 0,57 | 0,143 | 3,5 |
| 500 | 750 | 0,42 | 0,105 | 2,6 |

Concluzii:
- La 24 V driverul menține curentul nominal până la ≈ 350 mm/s; **`maxSpeed` = 250 mm/s are rezervă mare**; plafon recomandat în UI: 350 mm/s.
- Cursa completă de 2000 mm: accelerare 0,31 s / 39 mm + 1922 mm la 250 mm/s (7,7 s) + frânare 0,31 s ⇒ **≈ 8,3 s**; o mutare tipică de 300 mm ≈ 1,5 s.
- Factorul de siguranță ≥ 3 permite și o frână de fricțiune (§3.5) de până la 10 N.
- Mod recomandat: **StealthChop** pe tot domeniul (silențios, necesar pentru StallGuard4 / `DIAG`). Rezonanța de mijloc (≈ 1–3 rot/s = 40–120 mm/s)
  este atenuată de StealthChop; dacă apare zgomot/vibrație la o viteză anume, firmware-ul o poate evita (accelerare prin bandă).

## 3. Rigiditatea transmisiei și alungirea curelei

### 3.1 Model
Cureaua este prinsă de sanie la ambele capete; motorul ține fulia. Sania „atârnă” între două arcuri **în paralel**:
ramura directă (lungime d₁, sanie→fulie) și ramura de întoarcere (d₂, sanie→rolă→fulie). Cât timp pretensionarea fiecărei ramuri
depășește jumătate din forța aplicată, ambele lucrează:

k_curea = EA·(1/d₁ + 1/d₂),  în serie cu rigiditatea motorului k_motor = T_h·(π/2)/θ_pas / r² 

k_motor la 0,9 A: 0,266 × (π/2)/0,0314 / (6,366·10⁻³)² ≈ **328 N/mm** (IHOLD 100 %) / **164 N/mm** (IHOLD 50 %).

Rigiditatea axială EA *(estimări ±30 %, din aria și modulul inserțiilor; de verificat prin măsurare §3.4)*:
GT2 6 mm fibră de sticlă ≈ 25 kN; GT2 10 mm fibră de sticlă ≈ 42 kN; **GT2 10 mm inserție oțel ≈ 80 kN**.

### 3.2 Rezultate (motorul la capătul dinspre pânză, IHOLD = 100 %)

| Curea | x [mm] | k_curea [N/mm] | k_total [N/mm] | Deplasare la 5 N | la 10 N | la 20 N |
|---|---:|---:|---:|---:|---:|---:|
| GT2 6 mm sticlă | 1000 | 30 | 27,5 | 0,18 mm | 0,36 mm | 0,73 mm |
| GT2 6 mm sticlă | 2000 | 22 | 20,8 | 0,24 mm | 0,48 mm | 0,96 mm |
| GT2 10 mm sticlă | 1000 | 50 | 43,7 | 0,11 mm | 0,23 mm | 0,46 mm |
| GT2 10 mm sticlă | 2000 | 37 | 33,5 | 0,15 mm | 0,30 mm | 0,60 mm |
| **GT2 10 mm oțel** | 500 | 154 | 104,6 | 0,05 mm | 0,10 mm | 0,19 mm |
| **GT2 10 mm oțel** | 1000 | 96 | 74,3 | 0,07 mm | 0,13 mm | 0,27 mm |
| **GT2 10 mm oțel** | **2000** | **71** | **58,5** | **0,09 mm** | **0,17 mm** | **0,34 mm** |

Cu IHOLD = 50 % rigiditatea la 2000 mm scade la 49,6 N/mm (+18 % deplasare). **De aceea, când opritorul a ajuns la cotă pentru tăiere,
firmware-ul menține curentul de lucru (IHOLD ≥ 70 % din IRUN, ideal 100 %)**; reducerea la 30–50 % doar după 5 min de inactivitate.

**Comparație 6 mm vs 10 mm oțel**: cureaua de 10 mm cu oțel este de **≈ 2,8× mai rigidă** decât cea de 6 mm din fibră de sticlă —
la 2 m și 10 N: 0,17 mm față de 0,48 mm. Cu 6 mm, ținta ±0,1 mm nu poate fi atinsă când operatorul împinge piesa în opritor.

### 3.3 Pretensionare
- Ținta: **25–30 N pe ramură** (> forța maximă de împingere așteptată / 2 = 10 N ⇒ nicio ramură nu devine slăbită).
- Sarcina radială pe axul motorului ≈ 2 × 30 = 60 N: montați fulia **cât mai aproape de flanșa motorului** (≤ 8 mm); varianta produs: lagăr
  exterior (rulment 625 în placa motor) pentru ax.
- Măsurare: frecvența ramurii libere de întoarcere (L ≈ 2,2 m, μ = 0,013 kg/m): f = (1/2L)·√(T/μ) ⇒ **T = 25 N ↔ f ≈ 10 Hz; T = 30 N ↔ f ≈ 11 Hz**
  (aplicație de telefon tip spectru audio / „Gates Carbon Drive”, ciupiți cureaua la mijloc).

### 3.4 Verificarea rigidității pe prototip
Sania la x = 2000 mm, motorul activ (IHOLD 100 %), comparator cu cadran pe sanie, dinamometru (cântar de bagaje) împingând fața opritorului:
k = ΔF/Δx la 5, 10, 20 N, în ambele sensuri. Rezultatul se notează în fișa de test; dacă k < 45 N/mm la 2 m, verificați cureaua/pretensionarea.

### 3.5 De ce apropierea finală dintr-o singură direcție (și care)
Sania se oprește cu frecarea statică F_s „blocată” în curea: deplasarea reziduală este ±F_s/k, **cu semnul dat de sensul ultimei mișcări**.
Apropiind din ambele sensuri apare o histerezis de 2·F_s/k ≈ 2 × 5/58,5 = **0,17 mm** (plus jocul dinte–fulie 0,02–0,05 mm).
Apropiind mereu din același sens, eroarea devine un **offset constant** care se elimină la calibrare (`setZero`/`calibrate`).

**Recomandare pentru firmware/app (`approachDir`)**: operatorul împinge piesa în fața opritorului, adică spre **+X** (departe de pânză).
- Cu apropiere finală spre pânză (`approachDir = -1`), cureaua rămâne tensionată spre pânză, iar frecarea statică lucrează **împotriva** împingerii:
  opritorul nu se mișcă deloc până la o împingere de ≈ 2·F_s (≈ 10 N), apoi cedează cu (P − F_s)/k.
- Cu `approachDir = +1`, orice împingere mută imediat sania cu până la (P + F_s)/k − F_s/k.
⇒ **recomandăm `approachDir = -1`** (ultima mișcare spre pânză, `approachDist` 2 mm). Implicitul din PROTOCOL (+1) funcționează, dar e mai sensibil la împingere.

Opțiune mecanică pentru produs: **frână de fricțiune reglabilă** (pastilă PTFE/pâslă apăsată cu arc pe profil) care ridică F_s la ≈ 10 N:
banda „moartă” la împingere devine 20 N, cuplul necesar 0,073 Nm (factor de siguranță 3,1 la 0,9 A), costul ≈ 10 lei. Dezavantaj: variația frecării
(±30 %) dă ±0,05 mm — recomandat doar împreună cu encoderul.

## 4. Bugetul de precizie (după calibrare, apropiere dintr-o direcție, 2000 mm)

| Sursă de eroare | Valoare | Observații |
|---|---:|---|
| Unghi pas / microstep (motor + TMC2209) | ±0,015 mm | necumulativ, periodic la 0,2 mm |
| Excentricitate fulie (TIR 0,03–0,05 mm) | ±0,03 mm | periodic la 40 mm; fulie de calitate ⇒ ±0,015 |
| Neuniformitatea pasului curelei (după calibrare liniară) | ±0,075 mm | curele ieftine: până la ±0,15 mm |
| Termic ±5 K față de temperatura de calibrare | ±0,115 mm | α oțel ≈ 11,5·10⁻⁶/K × 2000 mm × 5 K |
| Variația frecării ±1,5 N | ±0,025 mm | la k = 58,5 N/mm |
| Repetabilitate HOME (inductiv, apropiere lentă 2 mm/s) | ±0,03 mm | Omron E2B: ±0,01 |
| Joc articulație flip-stop | ±0,02 mm | bucșă + ax rectificat |
| Pierdere de pași | 0 | detectată (StallGuard/encoder) ⇒ fault |
| **Total RSS** | **±0,15 mm** | sumă aritmetică (cel mai rău caz) ±0,31 mm |
| **RSS cu compensare termică (DS18B20, ±1 K)** | **±0,10 mm** | |
| **Repetabilitate la aceeași cotă (fără re-homing)** | **±0,035 mm** | |

Efect termic detaliat (2000 mm): 1 K → 0,023 mm; 5 K → 0,115 mm; 10 K → 0,23 mm; 15 K → 0,35 mm (iarnă vs. vară în atelier neîncălzit!).
Și lemnul se mișcă mult mai mult cu umiditatea — dar asta e în afara mașinii. Recomandare: recalibrare sezonieră sau compensare automată
(sonda DS18B20 opțională pe `TEMP_1WIRE`: `scale = 1 + 11,5·10⁻⁶·(T − T_cal)` aplicat cotei).

### 4.1 Cu encoder magnetic liniar (opțional)
Encoderul măsoară direct sania ⇒ elimină: microstep, excentricitate, neuniformitatea curelei, alungirea elastică (corectată activ la poziționare),
pierderea de pași. Rămân: precizia benzii, termica benzii, HOME (sau indexul benzii), jocul flip-stop.

| Variantă | Rezoluție | Precizie bandă | Buget RSS la 2 m (±5 K) |
|---|---:|---:|---:|
| AS5311 + bandă 2 mm/pereche poli | 1,953 µm (1024 numărări / 2 mm) | ±(0,02 + 0,02/m) mm *(clasă bandă)* | ±0,08 mm (±0,05 cu compensare termică) |
| Riglă magnetică DRO TTL 5 µm | 5 µm | ±(0,03 + 0,03/m) mm | ±0,10 mm (±0,06 cu compensare termică) |

**De ce ±0,1 mm e realist**: fără encoder, cu curea de oțel 10 mm, IHOLD 100 %, apropiere spre pânză și compensare termică ⇒ ±0,10 mm RSS;
cu encoder ±0,05–0,08 mm, plus detectarea oricărei abateri > `maxFollowingError` (0,3 mm) ⇒ fault (piesa greșită nu se mai taie).

## 5. Encoder: parametri pentru firmware
- AS5311: 1024 fronturi cuadratură / 2 mm ⇒ `encoderMmPerCount = 0.001953125`; la 250 mm/s ⇒ 128.000 numărări/s (PCNT suportă MHz).
- Riglă DRO 5 µm (TTL A/B) ⇒ `encoderMmPerCount = 0.005` (implicitul din PROTOCOL corespunde acestui tip).
- Filtru glitch PCNT ≈ 1 µs (perioada minimă între fronturi la 250 mm/s: 7,8 µs pentru AS5311).

## 6. Intrări optocuplate
- I_LED = (24 − 1,2 V)/4,7 kΩ = **4,9 mA** (P_R = 0,11 W ⇒ 1206 de 0,25 W). PC817C CTR ≥ 100 % ⇒ I_C ≥ 4,9 mA ≫ 0,33 mA cerut de pull-up-ul de 10 kΩ
  ⇒ saturație sigură chiar la CTR degradat 50 % după 10 ani.
- Prag de comutare: ≈ 2–3 V la intrare (LED-ul conduce de la ~1,1 V, iar CTR-ul mare saturează ieșirea de la I_LED ≈ 0,2 mA). Pentru conformitate strictă
  IEC 61131-2 tip 1 (OFF sub 5 V) se poate adăuga în revizia B un zener de 5,1 V în serie cu R20/R23/R26 (și rezistența de intrare a canalului E-STOP); în aplicația de față nu e necesar.
- Curentul de scurgere al senzorului NPN în stare OFF (< 0,1 mA) produce I_C < 0,05 mA ⇒ cădere < 0,5 V pe 10 kΩ ⇒ citit corect HIGH.
- Timp de răspuns: PC817 t_off ≈ 20 µs + RC 10 kΩ·10 nF = 0,1 ms ⇒ la homing cu 2 mm/s întârzierea echivalentă = **0,2 µm** (neglijabil);
  la 40 mm/s = 4 µm. Firmware: homing în două treceri (rapid 40 mm/s, retragere 3 mm, lent 2 mm/s).

## 7. Bugetul de putere și siguranțele

| Consumator | Șină | Tipic | Vârf |
|---|---|---:|---:|
| Motor + TMC2209 (cupru 2×0,9²×1,4 Ω = 2,3 W, mecanic 1,6 W, driver 0,6 W) | +24V_MOT | 4,5 W / 0,19 A | 10 W / 0,45 A (accelerare) |
| ESP32-S3 (Wi-Fi AP) prin LDO devkit | +5V | 0,5 W | 1,8 W (350 mA vârfuri Wi-Fi) |
| 3× WS2812B (limitat soft la 30 % luminozitate) | +5V | 0,1 W | 0,9 W |
| Encoder + buffere + buzzer | +5V | 0,2 W | 0,4 W |
| **Display HMI Waveshare 4,3" (ESP32-S3 + LCD 800×480, iluminare 100 %)** prin J13 / F5 *(estimare, de măsurat pe placa reală)* | +5V_HMI | 2,5 W / 0,5 A | 4,5 W / 0,9 A |
| SP3485 + polarizare RS485 (680 Ω) | +3V3 | 0,02 W | 0,05 W |
| Convertor LM2596 (η ≈ 80 %) — pierderi | — | 0,2 W | 0,8 W |
| Optocuploare (4 × 4,9 mA) + K1 (≈ 20 mA) + senzor (10 mA) + LED buton (20 mA) | +24V_IO | 1,7 W / 0,07 A | 2,3 W / 0,1 A |
| **Total intrare 24 V** | | **≈ 10 W / 0,45 A** | **≈ 22 W / 0,95 A** |

- **Convertorul 5 V** (LM2596, 3 A): +5V total ≈ 0,75 A tipic / 1,9 A vârf (devkit + LED-uri + encoder + display HMI) ⇒ rezervă 1,6× la vârf;
  pierderi ≈ 1,5 W tipic ⇒ TO-263 pe 6 cm² de cupru (≤ 60 °C). Modulul LM2596 din kit: cu radiator, reglat la **5,10 V**.
- **F5 = PTC 1,1 A** (1812L110, declanșare 2,2 A) pe ieșirea +5V spre J13: un scurtcircuit pe cablul display-ului nu oprește controlerul.
- **Cădere pe cablul HMI**: 2 × 5 m × 0,039 Ω/m (0,5 mm²) × 0,9 A = **0,35 V** ⇒ la display ≥ 4,75 V (5,10 − 0,35). Cu 0,25 mm²: 0,7 V — prea mult;
  de aceea perechea de alimentare din cablul HMI este de **0,5 mm²** (sau două fire de 0,25 mm² în paralel), lungime maximă 5 m.
- **Sursa**: 24 V / 2,5 A (60 W) ⇒ rezervă 2,6× pentru vârfuri și încărcarea condensatoarelor (1,04 mF total).
- **F1 = T 3,15 A** (lentă): > 2× curentul de vârf (0,7 A), tolerează curentul de pornire, protejează cablajul de 0,5 mm² și placa la scurtcircuit
  dacă se folosește o sursă mai mare decât cea recomandată. Conductoare alimentare ≥ 0,5 mm²; motor 4 × 0,34 mm² ecranat.
- **F2 = PTC 0,3 A** pe +24V_IO: senzorii și butoanele ies din carcasă — un scurtcircuit pe cablul unui senzor nu oprește placa.
- **F3 = PTC 0,1 A** pe lanțul E-STOP (bobină K1 ≈ 15–21 mA + optocuplor 5 mA).
- **F4 = PTC 0,2 A** pe alimentarea encoderului.
- **Energia de frânare**: 0,5 × 1,77 kg × (0,25 m/s)² = 0,055 J. Dacă ar ajunge integral în C1+C12+C13 (1,04 mF): ΔV = √(24² + 2·0,055/1,04·10⁻³) − 24 = **+2,1 V** ⇒ 26,1 V < 29 V (limita TMC2209).
  În realitate o mare parte se disipă în bobinaj și frecare; Q1 (P-MOSFET) conduce în ambele sensuri, deci și condensatoarele sursei absorb. **Nu montați diodă serie în locul lui Q1.**
- **VIN_SENSE**: Vadc = Vin/11 ⇒ 24 V → 2,18 V; domeniu util până la ≈ 34 V (ADC 11 dB).
- **Reglaj sursă**: 24,0 V. Nu ridicați trimmer-ul sursei peste 24,5 V (TMC2209 VM max absolut 29 V; D1 SMBJ28A începe să conducă la 31 V și protejează doar la supratensiuni tranzitorii).

## 8. Variante de lungime a șinei: 1000 / 1500 / 2000 / 3000 mm

Același motor, aceeași curea GT2 10 mm cu oțel, aceeași sanie; se schimbă doar profilul, cureaua și capacul (MECANICA §3.7).
Reproducere: `python3 hardware/tools/calcule.py` (funcția `variant_table`). Rigiditatea este calculată la **capătul cursei** (cazul cel mai defavorabil).

| Cursă utilă | Profil | Curea necesară (se cumpără) | k la capăt [N/mm] | Deplasare la 10 N | f ramură liberă 25 / 30 N | Săgeată ramură liberă la 25 N | Precizie RSS ±5 K | RSS cu DS18B20 (±1 K) | RSS cu encoder AS5311 |
|---:|---:|---|---:|---:|---|---:|---:|---:|---:|
| 1000 | 1200 | 2,53 m (3 m) | 92,6 | 0,11 mm | 18,3 / 20,0 Hz | 0,9 mm | **±0,09 mm** | ±0,07 mm | ±0,06 mm |
| 1500 | 1700 | 3,53 m (4 m) | 71,6 | 0,14 mm | 12,9 / 14,1 Hz | 1,8 mm | **±0,12 mm** | ±0,08 mm | ±0,06 mm |
| **2000** | **2200** | **4,53 m (5 m)** | **58,5** | **0,17 mm** | **10,0 / 10,9 Hz** | **3,1 mm** | **±0,15 mm** | **±0,10 mm** | **±0,07 mm** |
| 3000 | 3200 (2 × 1600 îmbinat) | 6,53 m (7 m) | 42,8 | 0,23 mm | 6,9 / 7,5 Hz | 6,5 mm (4,7 mm la 35 N) | **±0,22 mm** | ±0,13 mm | **±0,10 mm** |

Ipoteze: neuniformitatea pasului curelei după calibrare liniară crește proporțional cu lungimea (±0,075 mm la 2 m, minim ±0,04 mm);
dilatarea curelei 11,5·10⁻⁶/K × L; frecare variabilă ±1,5 N / k; la 3000 mm se adaugă ±0,02 mm pentru îmbinarea profilului
(treaptă ≤ 0,05 mm, roțile trec peste ea; vezi MECANICA §3.7). Săgeata ramurii libere: f = μ·g·L²/(8·T).

Concluzii:
- **Alungirea curelei crește cu lungimea**: rigiditatea la capăt scade de la 93 N/mm (1 m) la 43 N/mm (3 m) — la aceeași împingere de 10 N
  deplasarea crește de ~2,2×. Apropierea finală dintr-o singură direcție (`approachDir`) și împingerea ușoară a piesei devin mai importante pe șinele lungi.
- **Termic**: la 3 m, ±5 K înseamnă ±0,17 mm doar din dilatare ⇒ fără compensare, ținta ±0,1 mm nu se poate atinge.
- **Recomandare pentru 3000 mm: encoder liniar obligatoriu în varianta „produs” (recomandat ferm în kit)** + DS18B20; pretensionare 30–35 N;
  ramura de retur se sprijină pe banda de alunecare PTFE din canalul superior (săgeata de 5–6 mm ar atinge altfel fața profilului); cursa completă ≈ 12,3 s la 250 mm/s.
- 1000 și 1500 mm ating ±0,1 mm fără encoder (cu compensare termică); 2000 mm atinge ±0,1 mm cu DS18B20 (§4).
- Firmware/app: `maxPos` diferă pe variantă (≈ 1130 / 1630 / 2130 / 3130 mm la A = 100 mm); valorile se setează la calibrare (MECANICA §6).
