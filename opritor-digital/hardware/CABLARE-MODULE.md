# CABLARE — KIT DIY din MODULE (pas cu pas)

> Fișier generat de `tools/gen_cablare_module.py`. Nu editați manual.

Varianta pentru **primul exemplar construit acasă**, fără placa PCB OD-CTRL (PCB: de proiectat în KiCad — etapa următoare; până atunci „produsul asamblat” se face tot din module). Exteriorul cutiei (sursa 24 V, motorul, senzorii, pupitrul, display-ul) este identic cu [`CABLARE.md`](CABLARE.md); aici se cablează **interiorul cutiei, modul cu modul**.

Desen complet: [`cablare-module.pdf`](cablare-module.pdf) / [`cablare-module.png`](cablare-module.png). Lista firelor: [`lista-fire-module.csv`](lista-fire-module.csv). Piese: [`BOM.md`](BOM.md) (secțiunea „Kit DIY din module”).

> ⚠ **Diferențe față de placa PCB — firmware-ul trebuie compilat/configurat pentru varianta DIY** (`hwVariant = DIY`):
> 1. **EN (GPIO6) activ LOW**: LOW = driver pornit, HIGH = oprit (pe PCB e invers, prin tranzistor). Rezistența de 10 kΩ de pe PA1 ține driverul oprit la pornire.
> 2. **VIN_SENSE (GPIO1) măsoară VM, după contactul K1**: cu E-STOP apăsat citește 0 V — normal; tensiune prezentă cu E-STOP apăsat = contact K1 lipit ⇒ `fault`.
> 3. **Buzzer activ** (sună la HIGH, fără tonuri). 4. **RS485 cu direcție automată**: GPIO13 nefolosit. 5. **Senzor HOME PNP** (nivelurile la GPIO rămân ca la PCB).
> Toți ceilalți pini și polarități sunt identici cu [`PINOUT.md`](PINOUT.md).

> ⚠ Varianta DIY **nu are** protecție la polaritate inversă și TVS pe 24 V: verificați polaritatea mufei J1b cu multimetrul înainte de prima alimentare.

## Pasul 1 — Placa de montaj: modulele, șina DIN, șirul de cleme

![Pasul 1](pasi-module/pas-01.png)

**Unelte:** placă de montaj (aluminiu 2 mm / PCB FR4 / placaj 6 mm) 260×200 mm, 15 cm șină DIN 35 mm, distanțiere M3×10, șuruburi M3, burghiu 3,2 mm.

1. Așezați modulele pe placa de montaj exact ca în desen (stânga: PA1, OPT1, Q1, K1; centru: ESP32 pe placa de borne; dreapta: RS1, Q2, adaptor DS18B20; jos: șina DIN cu F1, F2, K1 și șirul de cleme X1). Marcați găurile, găuriți, montați modulele pe distanțiere M3 (nimic metalic sub module!).
2. **Construiți placa-adaptor PA1** (cablaj de test 5×7 cm, lipire ~40 puncte): două barete mamă 1×8 (soclul TMC2209, cu orientarea EN/VM marcată), electrolitic 100 µF/50 V între VM și GND chiar lângă soclu (minus la GND!), 10 kΩ între EN și 3V3, 1 kΩ între borna TX și pinul PDN_UART, fir direct între borna RX și PDN_UART, 100 kΩ între DIAG și GND, MS1 și MS2 la GND (adresa UART 0), divizor VS: 100 kΩ din VM, 10 kΩ la GND, 100 nF pe VS; trecerea encoderului: E+→3V3, E−→GND, EA/EB/EZ direct la bornele ENC_A/ENC_B/ENC_Z, ESH→GND. Borne cu șurub 3,5 mm pe margini, ca în desen; scrieți cu marker numele fiecărei borne.
3. Montați pe șina DIN: portsiguranțele F1 (T 3,15 A) și F2 (F 1 A), soclul PYF08A al lui K1, apoi clemele X1.1…X1.21 cu capetele de capăt; puneți punțile (pieptenii) pe 1–6, 7–11, 12–15, 16–21. Lipiți etichetele de pe desen pe fiecare grup (+24 V / 0 V / +5 V / 0 V).

> **Verifică** (înainte de pasul următor):
> - Ohmmetru, nimic alimentat: între oricare două grupe de cleme X1 (+24, 0 V, +5 V) — întrerupt; în interiorul unui grup ≈ 0 Ω.
> - PA1: VM–GND > 10 kΩ (crește — se încarcă condensatorul); EN–3V3 ≈ 10 kΩ; TX–RX ≈ 1 kΩ; VS–GND ≈ 9 kΩ.

**Greșeli frecvente:** (1) Electrolitul montat invers (explodează la 24 V). (2) Modul cu pini lipiți direct pe placa de montaj metalică — scurtcircuit; folosiți distanțiere. (3) Punte (pieptene) pusă peste două grupe diferite.

## Pasul 2 — Alimentare 24 V: J1b → F1 → șirul de cleme X1

![Pasul 2](pasi-module/pas-02.png)

**Unelte:** ciocan de lipit, tub termo, clește ferule 0,75, multimetru.

1. Mufa J1b în peretele de jos al cutiei. W47: centrul (+) → F1 jos. W48: F1 sus → X1.1 (jos). W49: mantaua (−) → X1.8 (jos).
2. W50: puntea dintre grupele de 0 V: X1.11 (jos) → X1.16 (jos).

| Fir | De la (componentă, pin) | La (componentă, pin) | Culoare | Secțiune | Lungime aprox. | Terminații |
|---|---|---|---|---|---:|---|
| **W47** | Mufă panou J1b, **+ (centru)** | Portsiguranță F1, **1 (jos)** | roșu | 0,75 mm² (AWG 18) | 0,15 m | lipit + termo / ferulă 0,75 |
| **W48** | Portsiguranță F1, **2 (sus)** | Șir cleme X1, **1 (+24 V, jos)** | roșu | 0,75 mm² (AWG 18) | 0,1 m | ferulă 0,75 / ferulă 0,75 |
| **W49** | Mufă panou J1b, **− (manta)** | Șir cleme X1, **8 (0 V, jos)** | negru | 0,75 mm² (AWG 18) | 0,3 m | lipit + termo / ferulă 0,75 |
| **W50** | Șir cleme X1, **11 (0 V, jos)** | Șir cleme X1, **16 (0 V, jos)** | negru | 0,75 mm² (AWG 18) | 0,5 m | ferulă 0,75 / ferulă 0,75 |

Note: W50: leagă cele două grupe de 0 V.

> **Verifică** (înainte de pasul următor):
> - Fără siguranță în F1, sursa conectată: X1.1–X1.8 = 0 V; între intrarea F1 (jos) și X1.8 = 24 V.
> - Cu siguranța pusă: X1.1…X1.6 față de X1.7…X1.11 și X1.16…X1.21 = 23,5–24,5 V.

**Greșeli frecvente:** (1) Plus și minus inversate la J1b (varianta DIY nu are protecție la polaritate inversă!) — verificați cu multimetrul ÎNAINTE de a monta modulele.

## Pasul 3 — Convertorul 5 V (LM2596) — reglat la 5,10 V

![Pasul 3](pasi-module/pas-03.png)

**Unelte:** șurubelniță mică pentru potențiometrul modulului, multimetru.

1. **Reglați modulul LM2596 ÎNAINTE de a-l lega de X1**: alimentați-l separat de la 24 V și rotiți potențiometrul până la **5,10 V** pe OUT+/OUT− (fără sarcină). Din fabrică poate scoate 12–20 V!
2. W51: X1.3 (jos) → IN+. W52: X1.7 (jos) → IN−. W53: OUT+ → X1.12 (jos). OUT− nu se leagă (e comun cu IN− pe modul).

| Fir | De la (componentă, pin) | La (componentă, pin) | Culoare | Secțiune | Lungime aprox. | Terminații |
|---|---|---|---|---|---:|---|
| **W51** | Șir cleme X1, **3 (+24 V, jos)** | Modul LM2596 U1, **IN+** | roșu | 0,75 mm² (AWG 18) | 0,15 m | ferulă 0,75 / lipit în pad |
| **W52** | Șir cleme X1, **7 (0 V, jos)** | Modul LM2596 U1, **IN−** | negru | 0,75 mm² (AWG 18) | 0,15 m | ferulă 0,75 / lipit în pad |
| **W53** | Modul LM2596 U1, **OUT+** | Șir cleme X1, **12 (+5 V, jos)** | roșu | 0,75 mm² (AWG 18) | 0,3 m | lipit în pad / ferulă 0,75 |

Note: W53: OUT− nu se leagă (comun intern cu IN−).

> **Verifică** (înainte de pasul următor):
> - Alimentat: X1.12…X1.15 față de 0 V = 5,05–5,15 V.

**Greșeli frecvente:** (1) Modul nereglat: distruge ESP32, display-ul și LED-urile. (2) IN și OUT inversate pe modul.

## Pasul 4 — ESP32-S3 pe placa de borne: 5 V și GND

![Pasul 4](pasi-module/pas-04.png)

**Unelte:** clește ferule 0,5.

1. Introduceți devkit-ul în placa de borne (USB spre marginea de jos, ca în desen).
2. W54: X1.15 (sus) → borna 5V. W55: borna GND (dreapta, jos) → X1.16 (sus).

| Fir | De la (componentă, pin) | La (componentă, pin) | Culoare | Secțiune | Lungime aprox. | Terminații |
|---|---|---|---|---|---:|---|
| **W54** | Șir cleme X1, **15 (+5 V, sus)** | Placă borne ESP32, **5V** | roșu | 0,5 mm² (AWG 20) | 0,15 m | ferulă 0,5 / ferulă 0,5 |
| **W55** | Placă borne ESP32, **GND (dreapta jos)** | Șir cleme X1, **16 (0 V, sus)** | negru | 0,5 mm² (AWG 20) | 0,2 m | ferulă 0,5 / ferulă 0,5 |

> **Verifică** (înainte de pasul următor):
> - Alimentat: LED-ul roșu al devkit-ului aprins; 3V3–GND pe placa de borne = 3,25–3,35 V.
> - Încărcați firmware-ul (sursa 24 V oprită în timpul programării prin USB) cu opțiunea de hardware **DIY**.

**Greșeli frecvente:** (1) Devkit introdus decalat cu un pin în placa de borne.

## Pasul 5 — Placa-adaptor driver PA1 (TMC2209) — semnale

![Pasul 5](pasi-module/pas-05.png)

**Unelte:** clește ferule 0,25, clește Dupont (opțional).

1. TMC2209 pe soclul PA1, cu pinul EN în colțul marcat EN. (Modul: BTT TMC2209 v1.3, puntea PDN_UART închisă.)
2. W56 3V3 → PA1 3V3; W57 GPIO4 → STEP; W58 GPIO5 → DIR; W59 GPIO6 → EN; W60 GPIO7 → DIAG; W61 GPIO17 → TX; W62 GPIO18 → RX; W63 PA1 VS → GPIO1.

| Fir | De la (componentă, pin) | La (componentă, pin) | Culoare | Secțiune | Lungime aprox. | Terminații |
|---|---|---|---|---|---:|---|
| **W56** | Placă borne ESP32, **3V3** | Placă-adaptor PA1, **3V3** | roșu | 0,25 mm² (AWG 24) | 0,12 m | ferulă 0,25 / ferulă 0,25 |
| **W57** | Placă borne ESP32, **4** | Placă-adaptor PA1, **STEP** | galben | 0,25 mm² (AWG 24) | 0,12 m | ferulă 0,25 / ferulă 0,25 |
| **W58** | Placă borne ESP32, **5** | Placă-adaptor PA1, **DIR** | verde | 0,25 mm² (AWG 24) | 0,12 m | ferulă 0,25 / ferulă 0,25 |
| **W59** | Placă borne ESP32, **6** | Placă-adaptor PA1, **EN** | albastru | 0,25 mm² (AWG 24) | 0,12 m | ferulă 0,25 / ferulă 0,25 |
| **W60** | Placă borne ESP32, **7** | Placă-adaptor PA1, **DIAG** | gri | 0,25 mm² (AWG 24) | 0,12 m | ferulă 0,25 / ferulă 0,25 |
| **W61** | Placă borne ESP32, **17** | Placă-adaptor PA1, **TX** | alb | 0,25 mm² (AWG 24) | 0,12 m | ferulă 0,25 / ferulă 0,25 |
| **W62** | Placă borne ESP32, **18** | Placă-adaptor PA1, **RX** | maro | 0,25 mm² (AWG 24) | 0,12 m | ferulă 0,25 / ferulă 0,25 |
| **W63** | Placă-adaptor PA1, **VS** | Placă borne ESP32, **1** | roz | 0,25 mm² (AWG 24) | 0,3 m | ferulă 0,25 / ferulă 0,25 |

Note: W59: EN: activ LOW la GPIO6 în varianta DIY; W63: divizor 100k/10k pe PA1, din VM (după K1).

> **Verifică** (înainte de pasul următor):
> - Fără VM (K1 neconectat încă): EN față de GND = 3,3 V (driver oprit — rezistența de 10 kΩ).
> - Firmware DIY: la comanda „motor activ” EN coboară sub 0,2 V; la oprire revine la 3,3 V.

**Greșeli frecvente:** (1) Firmware compilat pentru PCB (EN activ HIGH) pe un kit DIY: driverul ar fi pornit când ar trebui oprit — verificați EN ca mai sus înainte de pasul 7. (2) Modul TMC2209 rotit 180°.

## Pasul 6 — Lanțul E-STOP, releul K1 și alimentarea motorului

![Pasul 6](pasi-module/pas-06.png)

**Unelte:** clește ferule 0,25 / 0,75, ferulă dublă 2×0,25.

1. Releul K1 (MY2N 24 V c.c.) pe soclul PYF08A. W64: X1.6 (sus) → K1.9 (COM 1). W65: K1.5 (NO 1) → PA1 VM+. W66: PA1 GND → X1.11 (sus). W67: K1.13 (−) → X1.10 (sus).
2. Cablul pupitrului (6×0,25) prin presetupa G3. W08 (alb): X1.1 (sus) → S1.11. W09 (maro): S1.12 → K1.14 (+). W68 (roz, fosta rezervă): S1.12 → OPT1 IN3 — la borna 12 a lui S1 cele două miezuri intră într-o ferulă dublă.
3. Pe releele cu LED/diodă, polaritatea bobinei e tipărită pe carcasă: + la 14, − la 13 (verificați!).

| Fir | De la (componentă, pin) | La (componentă, pin) | Culoare | Secțiune | Lungime aprox. | Terminații |
|---|---|---|---|---|---:|---|
| **W08** | Șir cleme X1, **1 (+24 V, sus)** | E-STOP S1, **11 (NC)** | alb | 0,25 mm² (AWG 24) | 2,0 m | ferulă 0,25 / ferulă 0,25 |
| **W09** | E-STOP S1, **12 (NC)** | Releu K1 (soclu PYF08A), **14 (+)** | maro | 0,25 mm² (AWG 24) | 2,0 m | ferulă 0,25 / ferulă 0,25 |
| **W64** | Șir cleme X1, **6 (+24 V, sus)** | Releu K1 (soclu PYF08A), **9 (COM)** | roșu | 0,75 mm² (AWG 18) | 0,2 m | ferulă 0,75 / ferulă 0,75 |
| **W65** | Releu K1 (soclu PYF08A), **5 (NO)** | Placă-adaptor PA1, **VM+** | roșu | 0,75 mm² (AWG 18) | 0,4 m | ferulă 0,75 / ferulă 0,75 |
| **W66** | Placă-adaptor PA1, **GND** | Șir cleme X1, **11 (0 V, sus)** | negru | 0,75 mm² (AWG 18) | 0,5 m | ferulă 0,75 / ferulă 0,75 |
| **W67** | Releu K1 (soclu PYF08A), **13 (−)** | Șir cleme X1, **10 (0 V, sus)** | negru | 0,25 mm² (AWG 24) | 0,1 m | ferulă 0,25 / ferulă 0,25 |
| **W68** | E-STOP S1, **12 (NC)** | Modul optocuplor OPT1, **IN3** | roz | 0,25 mm² (AWG 24) | 2,0 m | ferulă dublă (cu W09) / ferulă 0,25 |

Note: W08: cablu pupitru 6×0,25, miez alb; W09: miez maro; W68: miezul roz (fostă rezervă), tot din borna 12 a lui S1.

> **Verifică** (înainte de pasul următor):
> - E-STOP eliberat: K1 face „clic”, VM+ pe PA1 = 24 V; apăsat: K1 cade, VM+ = 0 V.
> - OPT1 IN3 față de 0 V: 24 V cu E-STOP eliberat, 0 V apăsat.

**Greșeli frecvente:** (1) Bobina K1 alimentată direct de la +24 V (ocolind S1): E-STOP-ul nu mai oprește motorul. (2) VM luat de pe NC (1) în loc de NO (5).

## Pasul 7 — Motorul NEMA 17 prin GX16

![Pasul 7](pasi-module/pas-07.png)

**Unelte:** ciocan de lipit, tub termo 3 mm, ferule 0,34 (sau 0,25 dublat), multimetru.

1. W69…W72: GX16 pinii 1–4 → PA1 A1, A2, B1, B2 (negru, verde, roșu, albastru). W73: papucul ecranului GX16 → PA1 SH.
2. Cablul motorului (W14…W17) — exact ca la pasul 7 din CABLARE.md.

| Fir | De la (componentă, pin) | La (componentă, pin) | Culoare | Secțiune | Lungime aprox. | Terminații |
|---|---|---|---|---|---:|---|
| **W14** | Mufă cablu GX16-4, **1** | Fir motor, **negru (A+)** | alb | 0,34 mm² (AWG 22) | 2,0 m | lipit în GX16 / lipit + termo |
| **W15** | Mufă cablu GX16-4, **2** | Fir motor, **verde (A−)** | maro | 0,34 mm² (AWG 22) | 2,0 m | lipit în GX16 / lipit + termo |
| **W16** | Mufă cablu GX16-4, **3** | Fir motor, **roșu (B+)** | verde | 0,34 mm² (AWG 22) | 2,0 m | lipit în GX16 / lipit + termo |
| **W17** | Mufă cablu GX16-4, **4** | Fir motor, **albastru (B−)** | galben | 0,34 mm² (AWG 22) | 2,0 m | lipit în GX16 / lipit + termo |
| **W69** | Mufă panou GX16-4, **1** | Placă-adaptor PA1, **A1** | negru | 0,34 mm² (AWG 22) | 0,2 m | lipit în GX16 / ferulă 0,34 |
| **W70** | Mufă panou GX16-4, **2** | Placă-adaptor PA1, **A2** | verde | 0,34 mm² (AWG 22) | 0,2 m | lipit în GX16 / ferulă 0,34 |
| **W71** | Mufă panou GX16-4, **3** | Placă-adaptor PA1, **B1** | roșu | 0,34 mm² (AWG 22) | 0,2 m | lipit în GX16 / ferulă 0,34 |
| **W72** | Mufă panou GX16-4, **4** | Placă-adaptor PA1, **B2** | albastru | 0,34 mm² (AWG 22) | 0,2 m | lipit în GX16 / ferulă 0,34 |
| **W73** | Mufă panou GX16-4, **papuc ecran** | Placă-adaptor PA1, **SH (GND)** | tresă | 0,25 mm² (AWG 24) | 0,2 m | papuc M3 / ferulă 0,25 |

Note: W14: cablu LiYCY 4×0,34; W15: cablu LiYCY 4×0,34; W16: cablu LiYCY 4×0,34; W17: cablu LiYCY 4×0,34.

> **Verifică** (înainte de pasul următor):
> - Fără alimentare, cu mufa GX16 cuplată: PA1 A1–A2 ≈ 1,4 Ω, B1–B2 ≈ 1,4 Ω, A1–B1 întrerupt.
> - Alimentat, curent 300 mA: `jog +10` ⇒ sania se îndepărtează de pânză (altfel `invertDir`).

**Greșeli frecvente:** (1) (De)conectarea motorului cu VM prezent — distruge driverul.

## Pasul 8 — Modulul optocuplor + senzorul HOME

![Pasul 8](pasi-module/pas-08.png)

**Unelte:** clește ferule 0,25, mufe Dupont mamă.

1. W74: PA1 3V3 (jos) → OPT1 VCC; W75: PA1 GND (jos) → OPT1 GND. W76: OUT1 → GPIO8; W77: OUT2 → GPIO9; W78: OUT3 → GPIO10. W80: OPT1 G (intrare) → X1.9 (sus).
2. Senzorul HOME (în varianta DIY: **PNP NO**, LJ12A3-4-Z/BY) prin G1: W19 maro → X1.5 (sus), W20 negru → OPT1 IN1, W21 albastru → X1.7 (sus).

| Fir | De la (componentă, pin) | La (componentă, pin) | Culoare | Secțiune | Lungime aprox. | Terminații |
|---|---|---|---|---|---:|---|
| **W19** | Senzor HOME, **maro (BN)** | Șir cleme X1, **5 (+24 V, sus)** | maro | 0,25 mm² (AWG 24) | 1,0 m | cablul senzorului / ferulă 0,25 |
| **W20** | Senzor HOME, **negru (BK)** | Modul optocuplor OPT1, **IN1** | negru | 0,25 mm² (AWG 24) | 1,0 m | cablul senzorului / ferulă 0,25 |
| **W21** | Senzor HOME, **albastru (BU)** | Șir cleme X1, **7 (0 V, sus)** | albastru | 0,25 mm² (AWG 24) | 1,0 m | cablul senzorului / ferulă 0,25 |
| **W74** | Placă-adaptor PA1, **3V3 (jos)** | Modul optocuplor OPT1, **VCC** | roșu | 0,25 mm² (AWG 24) | 0,05 m | ferulă 0,25 / pin Dupont / ferulă |
| **W75** | Placă-adaptor PA1, **GND (jos)** | Modul optocuplor OPT1, **GND** | negru | 0,25 mm² (AWG 24) | 0,05 m | ferulă 0,25 / pin Dupont / ferulă |
| **W76** | Modul optocuplor OPT1, **OUT1** | Placă borne ESP32, **8** | gri | 0,25 mm² (AWG 24) | 0,12 m | pin Dupont / ferulă / ferulă 0,25 |
| **W77** | Modul optocuplor OPT1, **OUT2** | Placă borne ESP32, **9** | alb | 0,25 mm² (AWG 24) | 0,12 m | pin Dupont / ferulă / ferulă 0,25 |
| **W78** | Modul optocuplor OPT1, **OUT3** | Placă borne ESP32, **10** | roz | 0,25 mm² (AWG 24) | 0,12 m | pin Dupont / ferulă / ferulă 0,25 |
| **W80** | Modul optocuplor OPT1, **G (intrare)** | Șir cleme X1, **9 (0 V, sus)** | negru | 0,25 mm² (AWG 24) | 0,3 m | ferulă 0,25 / ferulă 0,25 |

> **Verifică** (înainte de pasul următor):
> - Metal în fața senzorului: LED-ul canalului 1 de pe OPT1 se aprinde, OUT1 < 0,4 V; fără metal: 3,3 V.
> - Aplicația → Diagnoză: HOME comută; E-STOP apăsat ⇒ ESTOP „activ”.

**Greșeli frecvente:** (1) Senzor NPN (…/BX) pe varianta DIY: nu aprinde optocuplorul (ieșirea NPN trage spre 0 V) — folosiți PNP (…/BY). (2) Modul optocuplor cu serigrafie diferită: intrările sunt pe partea cu bornele mari (24 V), ieșirile pe baretă (3,3 V).

## Pasul 9 — Limitatorul de capăt

![Pasul 9](pasi-module/pas-09.png)

**Unelte:** clește fast-on 2,8, ferule 0,25.

1. Cablul limitatorului prin G2: W22 maro: COM → X1.4 (sus); W23 alb: NC → OPT1 IN2.

| Fir | De la (componentă, pin) | La (componentă, pin) | Culoare | Secțiune | Lungime aprox. | Terminații |
|---|---|---|---|---|---:|---|
| **W22** | Limitator B2, **COM** | Șir cleme X1, **4 (+24 V, sus)** | maro | 0,25 mm² (AWG 24) | 2,7 m | fast-on 2,8 / ferulă 0,25 |
| **W23** | Limitator B2, **NC** | Modul optocuplor OPT1, **IN2** | alb | 0,25 mm² (AWG 24) | 2,7 m | fast-on 2,8 / ferulă 0,25 |

Note: W23: pe NC!.

> **Verifică** (înainte de pasul următor):
> - Limitator liber: canalul 2 aprins, GPIO9 < 0,4 V; apăsat sau fir scos: 3,3 V (fail-safe, ca la PCB).

**Greșeli frecvente:** (1) Fir pe NO în loc de NC.

## Pasul 10 — Butonul CONFIRM + driverul LED Q1

![Pasul 10](pasi-module/pas-10.png)

**Unelte:** clește ferule 0,25.

1. W79: OPT1 OUT4 → GPIO11. W81: GPIO12 → Q1 PWM/TRIG. W82: Q1 VIN− → X1.8 (sus). VIN+ și OUT+ ale lui Q1 rămân libere.
2. Pupitru: W24 verde: X1.2 (sus) → S2.13; W25 galben: S2.14 → OPT1 IN4; W26 gri: S2.X2 → Q1 OUT−; W27: punte S2.13 → S2.X1.

| Fir | De la (componentă, pin) | La (componentă, pin) | Culoare | Secțiune | Lungime aprox. | Terminații |
|---|---|---|---|---|---:|---|
| **W24** | Buton CONFIRM S2, **13 (NO)** | Șir cleme X1, **2 (+24 V, sus)** | verde | 0,25 mm² (AWG 24) | 2,0 m | ferulă 0,25 / ferulă 0,25 |
| **W25** | Buton CONFIRM S2, **14 (NO)** | Modul optocuplor OPT1, **IN4** | galben | 0,25 mm² (AWG 24) | 2,0 m | ferulă 0,25 / ferulă 0,25 |
| **W26** | Buton CONFIRM S2, **X2 (−)** | Modul MOSFET Q1 (D4184), **OUT−** | gri | 0,25 mm² (AWG 24) | 2,0 m | ferulă 0,25 / ferulă 0,25 |
| **W27** | Buton CONFIRM S2, **13** | Buton CONFIRM S2, **X1 (+)** | roșu | 0,25 mm² (AWG 24) | 0,06 m | ferulă dublă / ferulă 0,25 |
| **W79** | Modul optocuplor OPT1, **OUT4** | Placă borne ESP32, **11** | galben | 0,25 mm² (AWG 24) | 0,12 m | pin Dupont / ferulă / ferulă 0,25 |
| **W81** | Placă borne ESP32, **12** | Modul MOSFET Q1 (D4184), **PWM/TRIG** | verde | 0,25 mm² (AWG 24) | 0,12 m | ferulă 0,25 / ferulă 0,25 |
| **W82** | Modul MOSFET Q1 (D4184), **VIN−** | Șir cleme X1, **8 (0 V, sus)** | negru | 0,25 mm² (AWG 24) | 0,3 m | ferulă 0,25 / ferulă 0,25 |

Note: W24: miez verde; W25: cablu pupitru, miez galben; W26: miez gri; W27: punte în spatele butonului.

> **Verifică** (înainte de pasul următor):
> - Buton apăsat: canalul 4 aprins, GPIO11 < 0,4 V. Comanda de test LED: butonul se aprinde.

**Greșeli frecvente:** (1) Punte W27 uitată: LED-ul nu se aprinde.

## Pasul 11 — RS485 + display HMI

![Pasul 11](pasi-module/pas-11.png)

**Unelte:** ciocan de lipit, tub termo, ferule 0,5, multimetru.

1. W83: 3V3 (al doilea pin) → WAGO X3; W84: X3 → RS1 VCC. W85: GPIO40 → RS1 RXD; W86: GPIO39 → RS1 TXD; W87: RS1 GND → X1.17 (sus). GPIO13 (DE) rămâne liber (modul cu direcție automată).
2. W88: X1.14 (jos) → F2. Cablul HMI prin G4: W28 verde F2 → pigtail roșu (W33), W29 galben X1.20 (jos) → pigtail negru (W34), W30 tresa → X1.21 (jos), W31 alb RS1 A+ → display A, W32 maro RS1 B− → display B.

| Fir | De la (componentă, pin) | La (componentă, pin) | Culoare | Secțiune | Lungime aprox. | Terminații |
|---|---|---|---|---|---:|---|
| **W28** | Siguranță F2 1 A, **2** | Îmbinare S+ (pigtail roșu), **—** | verde | 0,5 mm² (AWG 20) | 3,0 m | ferulă 0,5 / lipit + termo |
| **W29** | Șir cleme X1, **20 (0 V, jos)** | Îmbinare S− (pigtail negru), **—** | galben | 0,5 mm² (AWG 20) | 3,0 m | ferulă 0,5 / lipit + termo |
| **W30** | Șir cleme X1, **21 (0 V, jos)** | Cablu HMI, **tresa** | tresă | 0,25 mm² (AWG 24) | 0,1 m | ferulă 0,25 / — |
| **W31** | Modul TTL-RS485 RS1, **A+** | Display HMI, **RS485 A** | alb | 0,5 mm² (AWG 20) | 3,0 m | șurub modul / ferulă 0,5 |
| **W32** | Modul TTL-RS485 RS1, **B−** | Display HMI, **RS485 B** | maro | 0,5 mm² (AWG 20) | 3,0 m | șurub modul / ferulă 0,5 |
| **W33** | Îmbinare S+, **—** | Display HMI, **USB-C VBUS** | roșu | 0,5 mm² (AWG 20) | 0,2 m | lipit + termo / mufă USB-C |
| **W34** | Îmbinare S−, **—** | Display HMI, **USB-C GND** | negru | 0,5 mm² (AWG 20) | 0,2 m | lipit + termo / mufă USB-C |
| **W83** | Placă borne ESP32, **3V3 (al 2-lea)** | WAGO X3, **1** | roșu | 0,25 mm² (AWG 24) | 0,3 m | ferulă 0,25 / direct în WAGO |
| **W84** | WAGO X3, **3** | Modul TTL-RS485 RS1, **VCC** | roșu | 0,25 mm² (AWG 24) | 0,12 m | direct în WAGO / pin Dupont |
| **W85** | Placă borne ESP32, **40** | Modul TTL-RS485 RS1, **RXD** | verde | 0,25 mm² (AWG 24) | 0,1 m | ferulă 0,25 / pin Dupont |
| **W86** | Placă borne ESP32, **39** | Modul TTL-RS485 RS1, **TXD** | galben | 0,25 mm² (AWG 24) | 0,1 m | ferulă 0,25 / pin Dupont |
| **W87** | Modul TTL-RS485 RS1, **GND** | Șir cleme X1, **17 (0 V, sus)** | negru | 0,25 mm² (AWG 24) | 0,5 m | pin Dupont / ferulă 0,25 |
| **W88** | Șir cleme X1, **14 (+5 V, jos)** | Siguranță F2 1 A, **1** | roșu | 0,5 mm² (AWG 20) | 0,05 m | ferulă 0,5 / ferulă 0,5 |

Note: W28: cablu HMI 2×2×0,5, perechea 2, miez verde; W29: perechea 2, miez galben; W30: ecranul doar la cutie; la display se taie; W31: perechea 1, miez alb; W32: perechea 1, miez maro; W33: pigtail USB-C (DISPLAY.md §4); W86: dacă nu comunică: inversați TXD/RXD (nu se strică nimic).

> **Verifică** (înainte de pasul următor):
> - Display alimentat 4,75–5,2 V; afișează starea controlerului; cablul scos ⇒ „Legătură pierdută” în ≤ 1 s.
> - Fără comunicație: inversați W85/W86 la RS1 (unele module marchează TXD/RXD invers), apoi A/B la display.

**Greșeli frecvente:** (1) RS1 alimentat la 5 V: ieșirea RXD ar da 5 V în GPIO40 (nu e tolerant 5 V) — numai 3,3 V.

## Pasul 12 — Buzzer + LED-uri de stare

![Pasul 12](pasi-module/pas-12.png)

**Unelte:** ciocan de lipit, tub termo.

1. W89: GPIO21 → Q2 PWM; W90: Q2 VIN− → X1.18 (sus); W92: X1.13 (sus) → BZ1 +; W91: BZ1 − → Q2 OUT−.
2. W93: GPIO47 → DIN bandă LED; W94: X1.12 (sus) → **dioda D1 (1N5819, inelul spre bandă)** → 5V bandă; W95: GND bandă → X1.19 (sus).

| Fir | De la (componentă, pin) | La (componentă, pin) | Culoare | Secțiune | Lungime aprox. | Terminații |
|---|---|---|---|---|---:|---|
| **W89** | Placă borne ESP32, **21** | Modul MOSFET Q2 (D4184), **PWM/TRIG** | galben | 0,25 mm² (AWG 24) | 0,1 m | ferulă 0,25 / ferulă 0,25 |
| **W90** | Modul MOSFET Q2 (D4184), **VIN−** | Șir cleme X1, **18 (0 V, sus)** | negru | 0,25 mm² (AWG 24) | 0,3 m | ferulă 0,25 / ferulă 0,25 |
| **W91** | Buzzer activ 5 V BZ1, **−** | Modul MOSFET Q2 (D4184), **OUT−** | negru | 0,25 mm² (AWG 24) | 0,1 m | lipit + termo / ferulă 0,25 |
| **W92** | Șir cleme X1, **13 (+5 V, sus)** | Buzzer activ 5 V BZ1, **+** | roșu | 0,25 mm² (AWG 24) | 0,5 m | ferulă 0,25 / lipit + termo |
| **W93** | Placă borne ESP32, **47** | Bandă WS2812B, **DIN** | galben | 0,25 mm² (AWG 24) | 0,3 m | ferulă 0,25 / lipit |
| **W94** | Șir cleme X1, **12 (+5 V, sus)** | Bandă WS2812B, **5V** | roșu | 0,25 mm² (AWG 24) | 0,5 m | ferulă 0,25 / lipit |
| **W95** | Bandă WS2812B, **GND** | Șir cleme X1, **19 (0 V, sus)** | negru | 0,25 mm² (AWG 24) | 0,5 m | lipit / ferulă 0,25 |

Note: W94: dioda D1 1N5819 lipită în fir (anod spre X1), tub termo.

> **Verifică** (înainte de pasul următor):
> - La pornire buzzerul face un bip; LED-urile arată starea (galben = homing necesar).
> - 5V pe bandă ≈ 4,7 V (după D1).

**Greșeli frecvente:** (1) D1 montată invers: LED-urile nu se aprind. (2) Fir pe DOUT în loc de DIN.

## Pasul 13 — Encoder și DS18B20 (opționale)

![Pasul 13](pasi-module/pas-13.png)

**Unelte:** clește ferule 0,25; fișa tehnică a encoderului.

1. Encoder (opțional) prin G5 pe PA1: W38 +3V3 → E+, W39 0V → E−, W40 A → EA, W41 B → EB, W42 Z → EZ, W43 ecran → ESH. Pe placa de montaj: W96 PA1 ENC_B → GPIO15, W97 ENC_Z → GPIO16, W98 ENC_A → GPIO14. În varianta DIY encoderul (AS5311) se alimentează la **3,3 V**; o riglă DRO de 5 V cere un convertor de nivel 4 canale (BSS138) între PA1 și ESP32.
2. DS18B20 (opțional) prin G6: sonda pe adaptor (W44…W46); W99 X3 → VCC, W100 GPIO2 → DAT, W101 GND (dreapta sus) → GND.

| Fir | De la (componentă, pin) | La (componentă, pin) | Culoare | Secțiune | Lungime aprox. | Terminații |
|---|---|---|---|---|---:|---|
| **W38** | Cap encoder, **+3V3** | Placă-adaptor PA1, **E+** | roșu | 0,14 mm² (AWG 26) | 1,5 m | cablul encoderului / ferulă 0,25 |
| **W39** | Cap encoder, **0V** | Placă-adaptor PA1, **E−** | negru | 0,14 mm² (AWG 26) | 1,5 m | cablul encoderului / ferulă 0,25 |
| **W40** | Cap encoder, **A** | Placă-adaptor PA1, **EA** | verde | 0,14 mm² (AWG 26) | 1,5 m | cablul encoderului / ferulă 0,25 |
| **W41** | Cap encoder, **B** | Placă-adaptor PA1, **EB** | alb | 0,14 mm² (AWG 26) | 1,5 m | cablul encoderului / ferulă 0,25 |
| **W42** | Cap encoder, **Z** | Placă-adaptor PA1, **EZ** | galben | 0,14 mm² (AWG 26) | 1,5 m | cablul encoderului / ferulă 0,25 |
| **W43** | Cap encoder, **ecran** | Placă-adaptor PA1, **ESH** | tresă | 0,14 mm² (AWG 26) | 1,5 m | cablul encoderului / ferulă 0,25 |
| **W44** | Sondă DS18B20, **VDD** | Adaptor DS18B20, **t+** | roșu | 0,14 mm² (AWG 26) | 0,5 m | cablul sondei / șurub adaptor |
| **W45** | Sondă DS18B20, **DQ** | Adaptor DS18B20, **tD** | galben | 0,14 mm² (AWG 26) | 0,5 m | cablul sondei / șurub adaptor |
| **W46** | Sondă DS18B20, **GND** | Adaptor DS18B20, **t−** | negru | 0,14 mm² (AWG 26) | 0,5 m | cablul sondei / șurub adaptor |
| **W96** | Placă-adaptor PA1, **ENC_B** | Placă borne ESP32, **15** | alb | 0,14 mm² (AWG 26) | 0,12 m | ferulă 0,25 / ferulă 0,25 |
| **W97** | Placă-adaptor PA1, **ENC_Z** | Placă borne ESP32, **16** | galben | 0,14 mm² (AWG 26) | 0,12 m | ferulă 0,25 / ferulă 0,25 |
| **W98** | Placă-adaptor PA1, **ENC_A** | Placă borne ESP32, **14** | verde | 0,14 mm² (AWG 26) | 0,3 m | ferulă 0,25 / ferulă 0,25 |
| **W99** | WAGO X3, **2** | Adaptor DS18B20, **VCC** | roșu | 0,25 mm² (AWG 24) | 0,05 m | direct în WAGO / pin Dupont |
| **W100** | Placă borne ESP32, **2** | Adaptor DS18B20, **DAT** | galben | 0,25 mm² (AWG 24) | 0,1 m | ferulă 0,25 / pin Dupont |
| **W101** | Placă borne ESP32, **GND (dreapta sus)** | Adaptor DS18B20, **GND** | negru | 0,25 mm² (AWG 24) | 0,1 m | ferulă 0,25 / pin Dupont |

Note: W38: OPȚIONAL; AS5311 alimentat la 3,3 V (fără convertor de nivel); W39: OPȚIONAL; AS5311 alimentat la 3,3 V (fără convertor de nivel); W40: OPȚIONAL; AS5311 alimentat la 3,3 V (fără convertor de nivel); W41: OPȚIONAL; AS5311 alimentat la 3,3 V (fără convertor de nivel); W42: OPȚIONAL; AS5311 alimentat la 3,3 V (fără convertor de nivel); W43: OPȚIONAL; AS5311 alimentat la 3,3 V (fără convertor de nivel); W44: opțional; W45: opțional; W46: opțional; W96: opțional; W97: opțional; W98: opțional; W99: opțional; W100: opțional; W101: opțional.

> **Verifică** (înainte de pasul următor):
> - `encPos` crește la deplasare spre +X; temperatura afișată plauzibilă.

**Greșeli frecvente:** (1) Encoder de 5 V legat direct la ESP32 — distruge intrările.

## Pasul 14 — Verificări finale

![Pasul 14](pasi-module/pas-14.png)

**Unelte:** multimetru.

1. Prindeți firele cu coliere pe placa de montaj, fără să treacă peste radiatorul driverului sau peste LM2596.
2. Puneți etichetele cu ID-ul pe fiecare fir (ambele capete). Verificați că niciun fir nu merge spre fierăstrău.
3. Faceți verificările finale din CABLARE.md pasul 14 (E-STOP în mișcare, homing, limită, stall, calibrare).

> **Verifică** (înainte de pasul următor):
> - Curent total din sursă în repaus, motor ținut, display aprins: 0,3–0,5 A.
> - Radiatorul TMC2209 după 10 curse complete: < 70 °C (altfel ventilator 40 mm 24 V pe X1).

**Greșeli frecvente:** (1) Fire Dupont nesertizate / răsucite pe pini — contacte intermitente la vibrații.

## Lista completă a firelor (varianta cu module)

| Fir | Pas | Circuit | De la | La | Culoare | mm² | Lungime |
|---|---:|---|---|---|---|---:|---:|
| W47 | 2 | +24 V intrare | Mufă panou J1b + (centru) | Portsiguranță F1 1 (jos) | roșu | 0,75 | 0,15 m |
| W48 | 2 | +24 V după F1 | Portsiguranță F1 2 (sus) | Șir cleme X1 1 (+24 V, jos) | roșu | 0,75 | 0,1 m |
| W49 | 2 | 0 V intrare | Mufă panou J1b − (manta) | Șir cleme X1 8 (0 V, jos) | negru | 0,75 | 0,3 m |
| W50 | 2 | punte 0 V stânga → dreapta | Șir cleme X1 11 (0 V, jos) | Șir cleme X1 16 (0 V, jos) | negru | 0,75 | 0,5 m |
| W51 | 3 | +24 V → buck | Șir cleme X1 3 (+24 V, jos) | Modul LM2596 U1 IN+ | roșu | 0,75 | 0,15 m |
| W52 | 3 | 0 V → buck | Șir cleme X1 7 (0 V, jos) | Modul LM2596 U1 IN− | negru | 0,75 | 0,15 m |
| W53 | 3 | +5 V din buck | Modul LM2596 U1 OUT+ | Șir cleme X1 12 (+5 V, jos) | roșu | 0,75 | 0,3 m |
| W54 | 4 | +5 V ESP32 | Șir cleme X1 15 (+5 V, sus) | Placă borne ESP32 5V | roșu | 0,5 | 0,15 m |
| W55 | 4 | GND ESP32 | Placă borne ESP32 GND (dreapta jos) | Șir cleme X1 16 (0 V, sus) | negru | 0,5 | 0,2 m |
| W56 | 5 | 3,3 V driver | Placă borne ESP32 3V3 | Placă-adaptor PA1 3V3 | roșu | 0,25 | 0,12 m |
| W57 | 5 | STEP | Placă borne ESP32 4 | Placă-adaptor PA1 STEP | galben | 0,25 | 0,12 m |
| W58 | 5 | DIR | Placă borne ESP32 5 | Placă-adaptor PA1 DIR | verde | 0,25 | 0,12 m |
| W59 | 5 | EN | Placă borne ESP32 6 | Placă-adaptor PA1 EN | albastru | 0,25 | 0,12 m |
| W60 | 5 | DIAG | Placă borne ESP32 7 | Placă-adaptor PA1 DIAG | gri | 0,25 | 0,12 m |
| W61 | 5 | TX | Placă borne ESP32 17 | Placă-adaptor PA1 TX | alb | 0,25 | 0,12 m |
| W62 | 5 | RX | Placă borne ESP32 18 | Placă-adaptor PA1 RX | maro | 0,25 | 0,12 m |
| W63 | 5 | măsurare VM | Placă-adaptor PA1 VS | Placă borne ESP32 1 | roz | 0,25 | 0,3 m |
| W08 | 6 | lanț E-STOP | Șir cleme X1 1 (+24 V, sus) | E-STOP S1 11 (NC) | alb | 0,25 | 2,0 m |
| W09 | 6 | lanț E-STOP → bobină K1 | E-STOP S1 12 (NC) | Releu K1 (soclu PYF08A) 14 (+) | maro | 0,25 | 2,0 m |
| W64 | 6 | +24 V la contactul K1 | Șir cleme X1 6 (+24 V, sus) | Releu K1 (soclu PYF08A) 9 (COM) | roșu | 0,75 | 0,2 m |
| W65 | 6 | VM motor (după K1) | Releu K1 (soclu PYF08A) 5 (NO) | Placă-adaptor PA1 VM+ | roșu | 0,75 | 0,4 m |
| W66 | 6 | 0 V driver | Placă-adaptor PA1 GND | Șir cleme X1 11 (0 V, sus) | negru | 0,75 | 0,5 m |
| W67 | 6 | bobină K1 − | Releu K1 (soclu PYF08A) 13 (−) | Șir cleme X1 10 (0 V, sus) | negru | 0,25 | 0,1 m |
| W68 | 6 | E-STOP sens | E-STOP S1 12 (NC) | Modul optocuplor OPT1 IN3 | roz | 0,25 | 2,0 m |
| W14 | 7 | motor 1 | Mufă cablu GX16-4 1 | Fir motor negru (A+) | alb | 0,34 | 2,0 m |
| W15 | 7 | motor 2 | Mufă cablu GX16-4 2 | Fir motor verde (A−) | maro | 0,34 | 2,0 m |
| W16 | 7 | motor 3 | Mufă cablu GX16-4 3 | Fir motor roșu (B+) | verde | 0,34 | 2,0 m |
| W17 | 7 | motor 4 | Mufă cablu GX16-4 4 | Fir motor albastru (B−) | galben | 0,34 | 2,0 m |
| W69 | 7 | motor A1 | Mufă panou GX16-4 1 | Placă-adaptor PA1 A1 | negru | 0,34 | 0,2 m |
| W70 | 7 | motor A2 | Mufă panou GX16-4 2 | Placă-adaptor PA1 A2 | verde | 0,34 | 0,2 m |
| W71 | 7 | motor B1 | Mufă panou GX16-4 3 | Placă-adaptor PA1 B1 | roșu | 0,34 | 0,2 m |
| W72 | 7 | motor B2 | Mufă panou GX16-4 4 | Placă-adaptor PA1 B2 | albastru | 0,34 | 0,2 m |
| W73 | 7 | ecran motor | Mufă panou GX16-4 papuc ecran | Placă-adaptor PA1 SH (GND) | tresă | 0,25 | 0,2 m |
| W19 | 8 | HOME +24 V | Senzor HOME maro (BN) | Șir cleme X1 5 (+24 V, sus) | maro | 0,25 | 1,0 m |
| W20 | 8 | HOME semnal | Senzor HOME negru (BK) | Modul optocuplor OPT1 IN1 | negru | 0,25 | 1,0 m |
| W21 | 8 | HOME 0 V | Senzor HOME albastru (BU) | Șir cleme X1 7 (0 V, sus) | albastru | 0,25 | 1,0 m |
| W74 | 8 | 3,3 V optocuplor | Placă-adaptor PA1 3V3 (jos) | Modul optocuplor OPT1 VCC | roșu | 0,25 | 0,05 m |
| W75 | 8 | GND optocuplor | Placă-adaptor PA1 GND (jos) | Modul optocuplor OPT1 GND | negru | 0,25 | 0,05 m |
| W76 | 8 | HOME → GPIO8 | Modul optocuplor OPT1 OUT1 | Placă borne ESP32 8 | gri | 0,25 | 0,12 m |
| W77 | 8 | LIMIT → GPIO9 | Modul optocuplor OPT1 OUT2 | Placă borne ESP32 9 | alb | 0,25 | 0,12 m |
| W78 | 8 | ESTOP → GPIO10 | Modul optocuplor OPT1 OUT3 | Placă borne ESP32 10 | roz | 0,25 | 0,12 m |
| W80 | 8 | 0 V intrări opto | Modul optocuplor OPT1 G (intrare) | Șir cleme X1 9 (0 V, sus) | negru | 0,25 | 0,3 m |
| W22 | 9 | LIMITĂ COM | Limitator B2 COM | Șir cleme X1 4 (+24 V, sus) | maro | 0,25 | 2,7 m |
| W23 | 9 | LIMITĂ NC | Limitator B2 NC | Modul optocuplor OPT1 IN2 | alb | 0,25 | 2,7 m |
| W24 | 10 | CONFIRM +24 V | Buton CONFIRM S2 13 (NO) | Șir cleme X1 2 (+24 V, sus) | verde | 0,25 | 2,0 m |
| W25 | 10 | CONFIRM semnal | Buton CONFIRM S2 14 (NO) | Modul optocuplor OPT1 IN4 | galben | 0,25 | 2,0 m |
| W26 | 10 | LED buton − | Buton CONFIRM S2 X2 (−) | Modul MOSFET Q1 (D4184) OUT− | gri | 0,25 | 2,0 m |
| W27 | 10 | punte LED + | Buton CONFIRM S2 13 | Buton CONFIRM S2 X1 (+) | roșu | 0,25 | 0,06 m |
| W79 | 10 | CONFIRM → GPIO11 | Modul optocuplor OPT1 OUT4 | Placă borne ESP32 11 | galben | 0,25 | 0,12 m |
| W81 | 10 | CONF_L → driver LED | Placă borne ESP32 12 | Modul MOSFET Q1 (D4184) PWM/TRIG | verde | 0,25 | 0,12 m |
| W82 | 10 | 0 V driver LED | Modul MOSFET Q1 (D4184) VIN− | Șir cleme X1 8 (0 V, sus) | negru | 0,25 | 0,3 m |
| W28 | 11 | +5 V display | Siguranță F2 1 A 2 | Îmbinare S+ (pigtail roșu) — | verde | 0,5 | 3,0 m |
| W29 | 11 | GND display | Șir cleme X1 20 (0 V, jos) | Îmbinare S− (pigtail negru) — | galben | 0,5 | 3,0 m |
| W30 | 11 | ecran cablu HMI | Șir cleme X1 21 (0 V, jos) | Cablu HMI tresa | tresă | 0,25 | 0,1 m |
| W31 | 11 | RS485 A | Modul TTL-RS485 RS1 A+ | Display HMI RS485 A | alb | 0,5 | 3,0 m |
| W32 | 11 | RS485 B | Modul TTL-RS485 RS1 B− | Display HMI RS485 B | maro | 0,5 | 3,0 m |
| W33 | 11 | +5 V display | Îmbinare S+ — | Display HMI USB-C VBUS | roșu | 0,5 | 0,2 m |
| W34 | 11 | GND display | Îmbinare S− — | Display HMI USB-C GND | negru | 0,5 | 0,2 m |
| W83 | 11 | 3,3 V → WAGO X3 | Placă borne ESP32 3V3 (al 2-lea) | WAGO X3 1 | roșu | 0,25 | 0,3 m |
| W84 | 11 | 3,3 V RS485 | WAGO X3 3 | Modul TTL-RS485 RS1 VCC | roșu | 0,25 | 0,12 m |
| W85 | 11 | RS485 RX | Placă borne ESP32 40 | Modul TTL-RS485 RS1 RXD | verde | 0,25 | 0,1 m |
| W86 | 11 | RS485 TX | Placă borne ESP32 39 | Modul TTL-RS485 RS1 TXD | galben | 0,25 | 0,1 m |
| W87 | 11 | GND RS485 | Modul TTL-RS485 RS1 GND | Șir cleme X1 17 (0 V, sus) | negru | 0,25 | 0,5 m |
| W88 | 11 | +5 V display | Șir cleme X1 14 (+5 V, jos) | Siguranță F2 1 A 1 | roșu | 0,5 | 0,05 m |
| W89 | 12 | BUZ → driver | Placă borne ESP32 21 | Modul MOSFET Q2 (D4184) PWM/TRIG | galben | 0,25 | 0,1 m |
| W90 | 12 | 0 V driver buzzer | Modul MOSFET Q2 (D4184) VIN− | Șir cleme X1 18 (0 V, sus) | negru | 0,25 | 0,3 m |
| W91 | 12 | buzzer − | Buzzer activ 5 V BZ1 − | Modul MOSFET Q2 (D4184) OUT− | negru | 0,25 | 0,1 m |
| W92 | 12 | buzzer +5 V | Șir cleme X1 13 (+5 V, sus) | Buzzer activ 5 V BZ1 + | roșu | 0,25 | 0,5 m |
| W93 | 12 | LED date | Placă borne ESP32 47 | Bandă WS2812B DIN | galben | 0,25 | 0,3 m |
| W94 | 12 | LED +5 V (prin D1) | Șir cleme X1 12 (+5 V, sus) | Bandă WS2812B 5V | roșu | 0,25 | 0,5 m |
| W95 | 12 | LED 0 V | Bandă WS2812B GND | Șir cleme X1 19 (0 V, sus) | negru | 0,25 | 0,5 m |
| W38 | 13 | encoder +3V3 | Cap encoder +3V3 | Placă-adaptor PA1 E+ | roșu | 0,14 | 1,5 m |
| W39 | 13 | encoder 0V | Cap encoder 0V | Placă-adaptor PA1 E− | negru | 0,14 | 1,5 m |
| W40 | 13 | encoder A | Cap encoder A | Placă-adaptor PA1 EA | verde | 0,14 | 1,5 m |
| W41 | 13 | encoder B | Cap encoder B | Placă-adaptor PA1 EB | alb | 0,14 | 1,5 m |
| W42 | 13 | encoder Z | Cap encoder Z | Placă-adaptor PA1 EZ | galben | 0,14 | 1,5 m |
| W43 | 13 | encoder ecran | Cap encoder ecran | Placă-adaptor PA1 ESH | tresă | 0,14 | 1,5 m |
| W44 | 13 | DS18B20 VDD | Sondă DS18B20 VDD | Adaptor DS18B20 t+ | roșu | 0,14 | 0,5 m |
| W45 | 13 | DS18B20 DQ | Sondă DS18B20 DQ | Adaptor DS18B20 tD | galben | 0,14 | 0,5 m |
| W46 | 13 | DS18B20 GND | Sondă DS18B20 GND | Adaptor DS18B20 t− | negru | 0,14 | 0,5 m |
| W96 | 13 | ENC_B | Placă-adaptor PA1 ENC_B | Placă borne ESP32 15 | alb | 0,14 | 0,12 m |
| W97 | 13 | ENC_Z | Placă-adaptor PA1 ENC_Z | Placă borne ESP32 16 | galben | 0,14 | 0,12 m |
| W98 | 13 | ENC_A | Placă-adaptor PA1 ENC_A | Placă borne ESP32 14 | verde | 0,14 | 0,3 m |
| W99 | 13 | 3,3 V sondă | WAGO X3 2 | Adaptor DS18B20 VCC | roșu | 0,25 | 0,05 m |
| W100 | 13 | TEMP | Placă borne ESP32 2 | Adaptor DS18B20 DAT | galben | 0,25 | 0,1 m |
| W101 | 13 | GND sondă | Placă borne ESP32 GND (dreapta sus) | Adaptor DS18B20 GND | negru | 0,25 | 0,1 m |
