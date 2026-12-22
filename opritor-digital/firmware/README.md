# Opritor Digital — firmware ESP32-S3

Firmware pentru opritorul motorizat (cursă 2000 mm, curea GT2 10 mm cu inserție de oțel, fulie 20T,
NEMA 17 + TMC2209, ESP32-S3-DevKitC-1-N8R8, 24 V). Contractul cu aplicația este `../PROTOCOL.md`;
pinii sunt cei din `../hardware/pinout.json` / `PINOUT.md` (copiați în `include/pins.h`).

## Structură

| Cale | Conținut |
|---|---|
| `lib/core/` | logica portabilă C++17 (fără Arduino), testată pe PC: `MotionPlanner` (profil trapezoidal în pași), `PositionController` (automat de stare, homing, anti-backlash, limite, E-STOP, confirmare, interlock, encoder, calibrare, compensare termică), `Protocol` (JSON WebSocket), `Config`, `License` + `Sha256` (HMAC-SHA256) |
| `src/hal_esp32.*` | FastAccelStepper (MCPWM/PCNT hardware), TMC2209 pe UART, encoder pe PCNT, intrări cu debounce, WS2812, buzzer |
| `src/main.cpp` | task de mișcare 1 kHz, Wi-Fi AP+STA, mDNS `opritor.local`, server HTTP + WebSocket `/ws`, OTA `/update`, NVS, jurnal de siguranță, watchdog |
| `include/pins.h` | alocarea pinilor și polaritățile (rev. hardware A) |
| `test/` | teste unitare doctest (`test_core/`) + simulator fizic (`support/SimMachine.h`) |
| `test_native/` | `Makefile` care compilează și rulează testele cu g++, fără PlatformIO |
| `tools/` | `keygen.py` (licențe + parole), `copy_app.sh` (PWA → `data/`), `pio_secret.py`, `gen_keygen_vectors.py` |
| `data/` | conținutul LittleFS (aplicația PWA, generat de `tools/copy_app.sh`) |

## Construire

Cerințe: Python 3, `pip install platformio`. Platforma folosită este **pioarduino**
(Arduino-ESP32 3.3 / ESP-IDF 5.5), descărcată automat de pe GitHub; bibliotecile sunt fixate prin git
(ArduinoJson 7.4.2, FastAccelStepper 2.0.2, TMCStepper 0.7.3, AsyncTCP 3.6.1, ESPAsyncWebServer 3.12.1, OneWire 2.3.8).

```bash
cd firmware
pio run -e esp32-s3-devkitc-1                  # firmware
make -C test_native                            # teste native cu g++ (recomandat)
pio test -e native                             # aceleași teste prin PlatformIO (doctest)
```

### Secretul de licențiere (producție)

Fără variabilă de mediu se folosește un secret de **dezvoltare** (avertisment la build și pe serial).
Pentru loturile de producție:

```bash
export OPRITOR_VENDOR_SECRET='un-secret-lung-si-aleator'   # păstrat DOAR la producător
pio run -e esp32-s3-devkitc-1
```

Același secret trebuie folosit la `tools/keygen.py`. Din secret derivă cheile Pro **și** parola unică
a fiecărui dispozitiv (eticheta).

## Programare (flash)

1. Conectați portul USB „UART” (CP2102) al plăcii.
2. Firmware: `pio run -e esp32-s3-devkitc-1 -t upload`
3. Aplicația web în LittleFS:
   ```bash
   tools/copy_app.sh --build     # construiește app/ și copiază app/dist în data/ (gzip)
   pio run -e esp32-s3-devkitc-1 -t uploadfs
   ```
4. Monitor serial: `pio device monitor` (115200). La pornire se afișează `chipId`, starea driverului
   TMC2209 și **parola dispozitivului**.

Actualizări ulterioare fără cablu: `http://192.168.4.1/update` (sau `http://opritor.local/update`),
cu parola dispozitivului; se poate încărca `firmware.bin` sau `littlefs.bin`. Din linia de comandă:

```bash
curl -F "update=@.pio/build/esp32-s3-devkitc-1/firmware.bin" \
     "http://192.168.4.1/update?type=fw&token=PAROLA"        # type=fs pentru littlefs.bin
```

OTA este refuzat cât timp opritorul se mișcă; pe durata scrierii motorul este oprit (E-STOP software).

## Prima configurare

1. Alimentați la 24 V. LED-urile: galben = necesită referențiere.
2. Pe telefon conectați-vă la rețeaua **`Opritor-XXXX`** (ultimele 4 caractere din chipId). Parola este
   cea de pe etichetă (10 litere/cifre, derivată din chipId; `tools/keygen.py --ap CHIPID`).
3. Deschideți `http://192.168.4.1` (sau `http://opritor.local`). Aplicația cere aceeași parolă ca
   **token de împerechere** (vezi „Autentificare”).
4. Opțional, la Setări → Wi-Fi atelier: `staSsid` / `staPass`; placa rămâne și AP (192.168.4.1) și se
   conectează la router (găsiți-o la `opritor.local`).
5. Verificați sensul: un jog scurt `+` trebuie să depărteze opritorul de pânză. Dacă nu, `invertDir=true`.
6. Apăsați **Home**. Referențierea face două treceri: rapid 40 mm/s spre senzor, retragere 3 mm,
   apoi lent 2 mm/s; poziția devine `homeOffset`.

## Calibrare

Ordinea recomandată (opritorul referențiat, pânza oprită):

1. **Zero față de pânză** – mutați opritorul la o cotă mică (ex. 200 mm), măsurați cu șubler/ruleta
   distanța reală pânză–fața opritorului (de preferat tăiați o probă și măsurați piesa) și trimiteți
   `setZero` cu valoarea măsurată. Se ajustează și se salvează `homeOffset`.
2. **Scara (pași/mm)** – mutați la o cotă mare (ex. 2000 mm), măsurați distanța reală și trimiteți
   `calibrate {commanded, measured}`. Formula: `stepsPerMm *= (commanded − homeOffset)/(measured − homeOffset)`
   (identică cu `stepsPerMm *= commanded/measured` din PROTOCOL când homeOffset = 0; varianta față de
   referință elimină eroarea introdusă de offset). Raportul trebuie să fie între 0,8 și 1,25, iar ambele
   cote la cel puțin 10 mm de referință.
3. Repetați pasul 1 (o verificare la cotă mică) și o tăiere de probă la cote diferite.
4. **Jocul (backlash)** – cu `approachDir` (apropiere finală mereu din același sens) jocul nu afectează
   cota; `backlash` contează doar pentru jog/mișcări fără depășire.
5. **Compensare termică** (opțional, sonda DS18B20 pe GPIO2): `tempComp=true`, `tempCal` = temperatura
   din atelier la momentul calibrării. Scara efectivă: `pași/mm / (1 + 11,5·10⁻⁶·(T − tempCal))`
   (≈ 0,23 mm la 2000 mm și 10 K). Temperatura nouă se aplică doar în repaus.

## Licență Pro

1. Citiți `chipId` (aplicație → Dispozitiv, sau serial).
2. La producător: `python3 tools/keygen.py CHIPID` → cheie `XXXX-XXXX-XXXX-XXXX`
   (`--csv fisier.txt` pentru loturi; `--verify CHIPID CHEIE` pentru verificare).
3. În aplicație → Licență: introduceți cheia (sunt acceptate litere mici, spații, `0/1/8` în loc de `O/I/B`).
   Mesajul `license` → `info.pro = true`; cheia se salvează în NVS.

Funcții blocate fără Pro în firmware: `useEncoder` (bucla închisă cu encoder liniar) → `NOT_PRO`.

## Siguranță (impusă de firmware)

- După pornire/repornire: `needsHoming`; **nicio mișcare nu este reluată automat** (nici după
  reconectarea aplicației: o mișcare care aștepta confirmarea este anulată la deconectare).
- E-STOP hardware (`ESTOP_SENSE`, fail-safe): taie VM și EN prin releu; firmware-ul trece în `estop`,
  dezactivează driverul; `estopReset` este refuzat cât timp butonul este apăsat. Dacă E-STOP a apărut în
  mișcare, referința se pierde; în repaus se păstrează. La revenire registrele TMC2209 se rescriu.
- Limita de capăt (`LIMIT_FAR`, NC, fail-safe) → `fault`; limitele software `minPos..maxPos`.
- Watchdog jog 500 ms (keep-alive `ping`/`jogStart`), oprire la deconectarea clientului.
- Interlock „pânză pornită” (`interlockEnabled`): refuz `INTERLOCK`, oprire cu decelerare dacă pornește.
- `requireConfirm`: mișcarea pornește doar la butonul CONFIRM (LED-ul clipește) sau `{"t":"confirm"}`.
- Encoder (Pro): abatere > `maxFollowingError` → `fault`; la sosire max. 2 corecții în buclă închisă.
- Subtensiune 24 V: sub 20 V avertisment, sub 18 V `fault`.
- Watchdog de task (3 s) pe ambele bucle; la reset hardware driverul rămâne dezactivat (pull-down EN).
- **Jurnal de siguranță**: E-STOP, defecte, limite, resetări, OTA, motivul fiecărei reporniri
  (inclusiv watchdog/brownout) – în `/safety.log` (LittleFS, ultimele ~200 intrări în RAM). Citire: `{"t":"getLog"}`.
- IHOLD = 100 % din IRUN cât opritorul stă la cotă (rigiditate); redus la 50 % după 5 min de inactivitate,
  revine la prima comandă.

## Autentificare (împerechere)

Tokenul este **parola dispozitivului** (`apPass` dacă a fost setată, altfel parola de pe etichetă,
derivată din chipId). Aplicația trimite `{"t":"hello","id":1,"app":"...","ver":"...","token":"..."}`.
Până la un `hello` cu token corect, orice altă comandă în afară de `hello`/`ping` primește
`{"t":"ack","ok":false,"err":"AUTH"}`, iar clientul nu primește `status`/`event`/`log`.
Același token autorizează OTA (`/update?token=` sau antet `X-OTA-Token`).

## Diferențe și extensii față de PROTOCOL.md

Valori implicite modificate (cerință hardware rev. A, `hardware/CALCULE.md`):

| Cheie | PROTOCOL | Firmware | Motiv |
|---|---|---|---|
| `approachDir` | +1 | **−1** | apropiere finală spre pânză: piesa împinsă nu mișcă opritorul |
| `homeOffset` | 0 | **130** | fața opritorului nu poate ajunge mai aproape de ~130 mm (de măsurat cu `setZero`) |
| `minPos` / `maxPos` | 0 / 2000 | **130 / 2130** | cursă 2000 mm |
| `maxSpeed` (maxim) | – | limitat la **350** mm/s | |
| homing | – | 40 mm/s, retragere 3 mm, 2 mm/s | repetabilitate ±0,03 mm |

Extensii (aditive):

- Comenzi: `confirm` (confirmă mișcarea în așteptare), `estop` (E-STOP software), `getLog` → `{"t":"safetyLog","entries":[...]}`; `hello.token`.
- Cod de eroare nou: `AUTH`.
- `status`: `msg` (motivul la `fault`/`estop`), `vin` (V), `temp` (°C, dacă există sonda).
- `info`: `proto` (=1). `getConfig` → `ack` cu `cfg` + `info`. `setConfig`, `setZero`, `calibrate` → `ack` + `info`.
- `cfg`: `staSsid`, `staPass`, `apPass` (citite înapoi mascat `********`; trimiterea măștii nu le schimbă),
  `tempComp`, `tempCal`, `stallGuard`, `stallThreshold`.
- Schimbarea `microsteps` scalează automat `stepsPerMm` (dacă nu e trimis explicit) și cere o nouă
  referențiere (la fel `invertDir`, `homingDir`).
- `move` în timpul mișcării → `BUSY` (nu există re-țintire); `jog` nu cere confirmare; înainte de homing
  jog-ul e permis la max. 20 mm/s, fără limite software; `stop` anulează și mișcarea în așteptare.
- Evenimente – `data`: `arrived/homed {pos}`, `limit {sw:"far"|"home", pos}`, `estop {src:"hw"|"sw"}`,
  `stall {src, pos}`, `followingError {err}`, `confirmPressed {pending}`.

## LED-uri și sunete

LED 1–2: galben = necesită home, albastru clipit = homing, albastru pulsat = mișcare, cyan = jog,
verde = la cotă, alb clipit = așteaptă CONFIRM, roșu = E-STOP, roșu clipit = defect.
LED 3: verde = aplicație conectată, albastru = Wi-Fi atelier, mov = doar AP.
Buzzer: 1 bip = sosit, 2 = referențiat, 3 lungi = E-STOP, 4 lungi = defect.

## Depanare

- `TMC2209: NU RASPUNDE` – lipsă 24 V pe VM sau UART (GPIO17/18, rezistența 1 kΩ). Driverul nu
  primește registre până la apariția VM; după E-STOP se reconfigurează automat la `estopReset`.
- Homing eșuat → `fault` cu mesaj în `status.msg` și în jurnalul de siguranță; verificați senzorul
  (LOW = activ) și `homingDir`.
- `fault` imediat la pornire: limita NC e deschisă (fir rupt) sau DIAG activ.
