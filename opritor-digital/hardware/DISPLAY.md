# DISPLAY HMI — Waveshare ESP32-S3-Touch-LCD-4.3

Ecranul local al opritorului (alternativa la telefon): placa **Waveshare ESP32-S3-Touch-LCD-4.3**, cumpărată de pe eMAG.ro
(≈ 245 lei, BOM poziția `HMI1`). Legătura cu controlerul: **RS485**, cablu ecranat de max. 5 m, prin conectorul **J13** al plăcii OD-CTRL.
Schema: [`schema.pdf`](schema.pdf) foaia 2, bloc 6b. Cablare: [`CABLARE.md`](CABLARE.md) pasul 11 și [`cablare-complet.png`](cablare-complet.png).

> Datele plăcii de mai jos provin din schema oficială Waveshare (github.com/waveshareteam/ESP32-S3-Touch-LCD-4.3) și din descrierea produsului.
> Elementele marcate **„de verificat”** se confirmă pe placa reală (multimetru + serigrafie) înainte de prima alimentare — Waveshare a scos
> mai multe revizii ale plăcii.

## 1. Arhitectura: două plăci

| | Controler OD-CTRL (ESP32-S3-DevKitC) | Display HMI (Waveshare 4,3") |
|---|---|---|
| Rol | **mișcare + siguranță**: STEP/DIR, TMC2209, HOME, limită, E-STOP, CONFIRM, encoder, Wi-Fi/aplicație telefon | **doar interfață**: ecran 800×480 tactil, liste de debitare, proiecte, butoane mari |
| De ce | are toți pinii necesari, E-STOP hardware | ecranul RGB ocupă aproape toți GPIO-urile ESP32-S3 (0,1,2,3,5,7,10,14,17,18,21,38–42,45–48) — **nu rămân pini pentru STEP/DIR** |
| Comunicație | UART2 → SP3485 (U13) → J13 | RS485 de pe placă (SP3485, direcție automată) pe GPIO16 (TXD) / GPIO15 (RXD) — conform schemei Waveshare și exemplului `02_RS485_Test`; touch GT911 folosește și GPIO4 (INT) |
| Alimentare | sursa 24 V | **5 V din J13** (controlerul) |

Display-ul **nu are nicio funcție de siguranță**: E-STOP-ul acționează hardware pe controler, iar mișcarea cere CONFIRM fizic de pe pupitru.
Dacă display-ul se blochează sau cablul se rupe, controlerul oprește orice jog (aceleași reguli ca la pierderea WebSocket-ului).
**Opritorul nu comandă și nu detectează fierăstrăul** — nici display-ul nu afișează „pânză pornită”.

## 2. Pinii plăcii Waveshare (ce e deja folosit pe ea)

| Funcție pe placa Waveshare | GPIO / pin | Observații |
|---|---|---|
| LCD RGB 16 biți + sincronizare | 0, 1, 2, 3, 5, 7, 10, 14, 17, 18, 21, 38, 39, 40, 41, 42, 45, 46, 47, 48 | ocupate — nu se folosesc |
| I²C (touch GT911 + expandor CH422G) | SDA 8 / SCL 9 | |
| CH422G EXIO1…5 | CTP_RST, DISP (iluminare), LCD_RST, SD_CS, USB_SEL | USB_SEL comută GPIO19/20 între USB și CAN |
| **RS485** (SP3485, borne A/B) | **TXD 15 / RXD 16** | **direcție automată** (fără pin DE) — de verificat pe revizia plăcii |
| CAN (TJA1051) | 19 / 20 (partajat cu USB prin USB_SEL) | nefolosit |
| Header senzor ADC | GPIO6 | nefolosit |
| UART0 (USB-UART) | 43 / 44 | consolă / programare |
| Alimentare | USB-C 5 V (+ header baterie Li) | vezi §4 |

## 3. Legătura RS485 (pentru firmware)

- **115200 baud, 8N1, half-duplex**, mesaje **JSON pe linii** (terminate cu `\n`) — **același protocol ca prin WebSocket** (`PROTOCOL.md`).
- Controler: `uart_set_mode(UART_NUM_2, UART_MODE_RS485_HALF_DUPLEX)`, TX = GPIO39, RX = GPIO40, RTS = GPIO13 (DE/RE̅ ai U13; R60 ține linia în recepție la boot).
- Display: UART1: TX = GPIO16, RX = GPIO15 (dacă „Linii primite” rămâne 0 în Setări, inversați `-DHMI_RS485_RX/TX` în `display/platformio.ini`); transceiverul de pe placă își comută singur direcția.
- **Arbitraj (evitarea coliziunilor)**: controlerul este **master**. Trimite `status` la 10 Hz și răspunsurile. Display-ul transmite
  **doar în fereastra de 50 ms de după o linie `status` primită** (o singură linie pe fereastră); controlerul nu trimite nimic în acea fereastră
  în afara răspunsului la comanda primită. Liniile au maxim 512 octeți (≈ 45 ms la 115200).
- **Watchdog**: fără nicio linie validă > 1 s ⇒ controlerul oprește jog-ul și marchează HMI deconectat; display-ul afișează „Legătură pierdută”.
- Autentificare: legătura RS485 este fizică (cablu în atelier) — firmware-ul poate trata display-ul ca sesiune locală autentificată,
  dar comenzile de mișcare cer în continuare CONFIRM fizic (`requireConfirm`).

### Terminare și polarizare
- Pe controler: polarizare 680 Ω (A → 3,3 V, B → GND) și terminare **R63 120 Ω prin jumperul JP1**.
- **Dacă placa Waveshare are deja 120 Ω între A și B** (măsurați cu ohmmetrul între bornele A–B, placa nealimentată: ≈ 120 Ω ⇒ are),
  **scoateți JP1**: la 5 m și 115200 baud o singură terminare e suficientă și polarizarea rămâne corectă.
  Dacă măsurați circuit deschis / zeci de kΩ ⇒ **puneți JP1**.
- Verificare: cu ambele plăci alimentate și linia în repaus, **V(A) − V(B) ≥ +0,2 V** (tipic 0,25–0,3 V). Sub 0,2 V ⇒ două terminări — scoateți JP1.

## 4. Alimentarea display-ului (5 V din J13)

Consum estimat: ≈ 0,5 A tipic, ≈ 0,9 A vârf (iluminare 100 % + Wi-Fi) — **de măsurat pe placa reală**. J13.1 (+5 V) trece prin F5 (PTC 1,1 A);
convertorul de 5 V al controlerului are 3 A (CALCULE §7). Cădere pe 3 m de cablu 0,5 mm²: ≈ 0,2 V.

**Varianta recomandată: pigtail USB-C** (cablu USB-C tată cu capete libere, roșu = VBUS +5 V, negru = GND) introdus în portul USB-C al plăcii;
capetele se lipesc (+ tub termo) de miezurile verde (+5 V, W28) și galben (GND, W29) ale cablului HMI. Avantaje: nu se lipește nimic pe placa
display-ului, protecțiile ei de pe intrarea USB rămân active.

**De verificat pe placa reală înainte de alimentare**:
1. Care port USB-C alimentează placa (unele revizii au două: USB nativ și USB-UART) — folosiți-l pe cel marcat „USB”/„POWER”/„UART” conform serigrafiei;
   măsurați continuitatea între VBUS-ul portului ales și pinul „5V” de pe header-ul plăcii.
2. Alternativă fără USB-C: pinii **5V / GND** de pe header-ul de extensie al plăcii (dacă există și sunt legați direct la șina de 5 V) — atunci
   W28/W29 se termină cu papuci/ferule pe acei pini.
3. **Nu alimentați simultan** din J13 și dintr-un PC prin USB (VBUS-urile s-ar lega între ele). Pentru programare: deconectați J13.1 (+5 V) sau
   folosiți un cablu USB de date fără VBUS. Headerul de baterie Li rămâne **neconectat**.

## 5. Montajul lângă fierăstrău

- **Braț articulat cu clemă** (BOM) prins de masa de sprijin MU5, de piciorul MU3 sau de un perete, pe partea operatorului, la nivelul ochilor
  (1300–1500 mm de la podea), înclinat 15–30°.
- **Niciodată în planul pânzei** (nici în față, nici în spate — zona de recul) și la **≥ 600 mm lateral** de pânză; operatorul nu trebuie să se
  aplece peste masa fierăstrăului ca să atingă ecranul.
- Carcasa display-ului (BOM): ramă frontală cu garnitură, folie de protecție pe ecran (praf, așchii), presetupă M12 pentru cablu în partea de jos
  (scurgerea prafului). Touch-ul este capacitiv — se folosește fără mănuși sau cu mănuși „touchscreen”.
- Cablul HMI: max. 5 m, fixat cu coliere, ferit de traseul pieselor și de cablul de 230 V al fierăstrăului (≥ 100 mm sau încrucișare la 90°).
  Ecranul (tresa) se leagă **doar la controler** (J13.3), la capătul display-ului se taie și se izolează.

## 6. Test după montaj

| # | Ce | Rezultat corect |
|---|---|---|
| 1 | Ohmmetru, totul nealimentat: J13.1–J13.2 (+5 V–GND) | > 100 Ω (fără scurt) |
| 2 | Alimentare: tensiunea la portul USB-C al display-ului (sau pe pinii 5V/GND) | 4,75–5,2 V |
| 3 | Display-ul pornește, iluminarea e stabilă la luminozitate maximă | fără resetări (dacă se resetează: cădere de tensiune — verificați secțiunea cablului) |
| 4 | V(A) − V(B) în repaus (§3) | ≥ 0,2 V |
| 5 | Pe display apare starea controlerului (`needsHoming`), tensiunea VIN, poziția | actualizare ~10 Hz |
| 6 | Deconectați cablul RS485 | în ≤ 1 s: „Legătură pierdută”; un jog în curs se oprește |
