# Opritor Digital – afișajul tactil (HMI)

Firmware pentru **Waveshare ESP32-S3-Touch-LCD-4.3** (ecran 4,3″ 800×480, touch capacitiv, RS485 pe placă).
Afișajul se montează lângă circular și comandă opritorul prin cablul RS485, după [`PROTOCOL.md`](../PROTOCOL.md)
(v1.1). Merge cu orice circular de banc: **motorul pânzei nu este comandat** – îl porniți și îl opriți
dumneavoastră, ca de obicei.

> **Afișajul nu are rol de siguranță.** Oprirea de urgență (E-STOP), butonul CONFIRM și limitele cursei sunt
> pe opritor. Afișajul nu mută niciodată opritorul singur: fiecare mutare pornește doar la apăsarea **MUTĂ**,
> apoi opritorul așteaptă **CONFIRM**.

![Debitare](docs/screenshots/01-debitare.png)

## Ce conține

| Director | Rol |
|---|---|
| `src/` | pornirea plăcii (panou, touch, iluminare), LVGL, RS485 (UART1), LittleFS, NVS |
| `lib/hmi_core/` | C++17 pur, testat pe PC: protocolul (cadre, JSON), legătura (hello + token, fereastra de 50 ms, ping, retrimiteri doar pentru comenzile idempotente, „legătură pierdută”), proiectele și calculul cotelor (identic cu aplicația de telefon) |
| `lib/ui/` | interfața LVGL (Debitare, Manual, Proiecte, Setări), română / engleză |
| `sim/` | simulator pe PC (fără placă): generează capturile din `docs/screenshots/` și verifică automat că niciun text nu iese din butoane |
| `test_native/` | teste unitare + test de integrare cu nucleul real al opritorului (`firmware/`) |
| `lib/lvgl`, `lib/ESP32_*`, `lib/esp-lib-utils`, `lib/ArduinoJson` | biblioteci incluse (LVGL **9.5.0**) – nu e nevoie de internet la compilare; licențe în `LICENSES/` |

## 1. Încărcarea firmware-ului (USB-C)

Aveți nevoie de [PlatformIO](https://platformio.org/install/cli) (sau VS Code + extensia PlatformIO).

1. Conectați placa la calculator prin portul **USB-C** (cel marcat „UART”/„USB” – vezi `hardware/DISPLAY.md` §4).
   **Deconectați alimentarea de 5 V din cablul HMI** cât timp e legat calculatorul.
2. În acest director:
   ```bash
   pio run -e waveshare-43 -t upload
   pio device monitor            # opțional: mesajele de pornire, 115200 baud
   ```
3. Dacă încărcarea nu pornește: țineți apăsat **BOOT**, apăsați scurt **RESET**, eliberați **BOOT**, reluați comanda.

Setările plăcii (deja în `platformio.ini`): ESP32-S3, PSRAM **OPI**, flash QIO **8 MB** (`default_8MB.csv`,
merge și pe plăcile cu 16 MB), sistem de fișiere LittleFS, Arduino-ESP32 3.3 (pioarduino).

## 2. Prima pornire: tokenul

Opritorul acceptă afișajul doar cu **tokenul** (parola dispozitivului – aceeași ca pentru aplicația de
telefon, scrisă pe eticheta opritorului sau setată de dumneavoastră ca `apPass`).

1. Porniți opritorul și afișajul. Pe bara de sus apare **„Token greșit”** sau **„Se conectează…”**.
2. Atingeți **Setări** → **Schimbă** (lângă „Token”), scrieți tokenul, apăsați **✓**.
3. În câteva sute de milisecunde starea devine **Pregătit**, iar la „Controler” apare versiunea opritorului.

Tokenul, limba și luminozitatea se păstrează în memoria plăcii (NVS); proiectele în `/projects.json` (LittleFS,
scriere atomică – nu se pierd la o cădere de tensiune).

## 3. Utilizare

**Proiecte** – lista proiectelor salvate pe afișaj. **+ Proiect nou**, apoi **+ Piesă**: nume (tastatură cu
ă â î ș ț), lungime (tastatură numerică; acceptă și calcule, ex. `600-2×18`), bucăți, cant pe capete.
Pe proiect alegeți **Pânza (kerf)**, dacă cotele sunt **finale** (se scade cantul) sau **de debitare**, și
**Ordinea** (lung → scurt, scurt → lung, drum minim, cum au fost introduse). **Începe debitarea**.

![Proiecte](docs/screenshots/10-proiecte.png)

**Debitare** – piesa curentă, cota uriașă, poziția reală. Ciclul pentru fiecare bucată:

1. **MUTĂ → 718** – opritorul primește comanda și așteaptă.
2. Apăsați **CONFIRM** pe opritor (sau **CONFIRMĂ** pe ecran). Opritorul se mișcă; bara arată „În mișcare”.
3. **Ajuns** – tăiați piesa cu circularul, apoi **Tăiat (1/2)**. După ultima bucată trece singur la piesa
   următoare, **dar nu mută** opritorul până nu apăsați din nou MUTĂ.

**STOP** (roșu, mereu vizibil sus) oprește imediat mișcarea. **Înapoi / Sari peste / Următoarea** și
**Lista pieselor** schimbă piesa; **− / +** corectează numărul de bucăți tăiate.

Dacă se întrerupe cablul: bara arată **„Legătură pierdută”**, mutarea în curs este anulată de opritor și
afișajul **nu o reia singur** – verificați cablul și apăsați din nou MUTĂ.

![Legătură pierdută](docs/screenshots/05-debitare-legatura-pierduta.png)

**Manual** – **Mergi la cotă** (tastatură numerică, verifică cursa 130–2130 mm), **Referențiere**, pași
±0,1 / 1 / 10 / 100 mm și **Ține −/+** (mișcare continuă cât țineți degetul; la ridicarea degetului sau la
pierderea legăturii opritorul se oprește). După E-STOP apare **Reset**.

**Setări** – token, starea legăturii (tensiune, temperatură, linii, retrimiteri, pierderi), limba
(Română/English), luminozitatea, **Jurnal de siguranță** (citit din opritor).

Toate capturile (română + engleză): [`docs/screenshots/`](docs/screenshots/).

## 4. RS485 – legături și pini

| Placa Waveshare | Cablul HMI |
|---|---|
| bornă **A** (RS485) | A al opritorului |
| bornă **B** (RS485) | B al opritorului |
| **GND** | GND |
| USB-C (5 V) | +5 V / GND din opritor – vezi `hardware/DISPLAY.md` §4 |

În firmware: UART1, **115200 8N1**, **GPIO15 = RX**, **GPIO16 = TX** (direcția transceiverului SP3485 o
comută automat placa). Așa reiese din schema Waveshare și din exemplul lor `02_RS485_Test`; dacă revizia
voastră are pinii inversați (afișajul nu primește nimic, iar la Setări „Linii primite” rămâne 0), schimbați
`-DHMI_RS485_RX` / `-DHMI_RS485_TX` în `platformio.ini`. Terminarea de 120 Ω și polarizarea liniei:
`hardware/DISPLAY.md` §3.

## 5. Pentru dezvoltatori

```bash
make -C test_native            # teste unitare (nucleul HMI) + integrare cu nucleul real al opritorului
make -C sim                    # simulator: refă capturile și verifică încadrarea textelor (RO + EN)
pio run -e waveshare-43        # firmware
```

Fonturile (Montserrat cu diacritice românești și cifre tabulare + simbolurile LVGL) se regenerează cu
`tools/gen_fonts.sh` (necesită `lv_font_conv` 1.5.3 și fișierele TTF; vezi comentariile din script).
