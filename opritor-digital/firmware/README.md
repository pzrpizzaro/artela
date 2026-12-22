# Opritor Digital — firmware ESP32-S3

Firmware pentru opritorul motorizat (cursă 2000 mm, curea GT2 10 mm cu inserție de oțel, fulie 20T,
NEMA 17 + TMC2209, ESP32-S3-DevKitC-1-N8R8, 24 V) — pentru orice fierăstrău circular staționar de banc: opritorul
doar poziționează fața de sprijin; pânza se pornește manual, firmware-ul nu o comandă și nu o monitorizează. Contractul cu aplicația este `../PROTOCOL.md`;
pinii sunt cei din `../hardware/pinout.json` / `PINOUT.md` (copiați în `include/pins.h`).

## Structură

| Cale | Conținut |
|---|---|
| `lib/core/` | logica portabilă C++17 (fără Arduino), testată pe PC: `MotionPlanner` (profil trapezoidal în pași), `PositionController` (automat de stare, homing, anti-backlash, limite, E-STOP, confirmare, encoder, calibrare, compensare termică), `Protocol` (mesaje JSON, independent de transport), `ClientHub` (clienți multipli: sesiuni, status per canal, deconectare/timeout), `LineFramer` (JSON pe linii pentru RS485), `Config`, `License` + `Sha256` (HMAC-SHA256) |
| `src/hal_esp32.*` | FastAccelStepper (MCPWM/PCNT hardware), TMC2209 pe UART, encoder pe PCNT, intrări cu debounce, WS2812, buzzer |
| `src/main.cpp` | task de mișcare 1 kHz, Wi-Fi AP+STA, mDNS `opritor.local`, server HTTP + WebSocket `/ws`, RS485 (UART2) către afișajul local, OTA `/update`, NVS, jurnal de siguranță, watchdog |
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
  dezactivează driverul; `estopReset` este refuzat cât timp butonul este apăsat. Deoarece releul taie
  alimentarea motorului (poziția în micropași se poate deplasa), **E-STOP hardware pierde întotdeauna
  referința**, chiar și în repaus (inclusiv apăsat peste un E-STOP software). E-STOP software (`estop`, OTA):
  referința se pierde doar dacă era ceva în mișcare. La revenire registrele TMC2209 se rescriu.
- Limita de capăt (`LIMIT_FAR`, NC, fail-safe) → `fault`; limitele software `minPos..maxPos`.
- Watchdog jog 500 ms (keep-alive `ping`/`jogStart`), oprire la deconectarea clientului care a pornit jog-ul.
- Fără interlock de pânză (eliminat în v1.1): fierăstrăul e manual; GPIO 13 (fosta intrare) este acum DE/RE RS485.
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

## Transporturi: WebSocket + RS485 (afișaj local)

Nucleul (`Protocol` + `ClientHub`) nu știe de transport: fiecare client are un id. `main.cpp` leagă:

- **WebSocket** `/ws`: id-urile AsyncWebSocket; `status` 10 Hz; deconectare la închiderea socket-ului.
- **RS485** către afișajul tactil Waveshare ESP32-S3-Touch-LCD-4.3 (placă separată, firmware LVGL propriu):
  UART2 115200 8N1, **TX GPIO 39, RX GPIO 40, DE/RE GPIO 13 ca RTS** —
  `Serial2.setPins(RX, TX, -1, DE)` + `Serial2.setMode(UART_MODE_RS485_HALF_DUPLEX)` (= `uart_set_mode(UART_NUM_2,
  UART_MODE_RS485_HALF_DUPLEX)`): hardware-ul UART comandă direcția, fără comutare manuală. Transceiver 3,3 V
  (MAX3485/SP3485), terminație 120 Ω la ambele capete, A/B torsadat + GND comun. Un obiect JSON pe linie (`\n`);
  linie > **512 octeți** sau binară => `ack BAD_REQUEST`. Clientul RS485 (id fix `0x80000001`) se autentifică cu
  `hello` + token ca orice client. Placa e **master**: `status` la **10 Hz** (+ la fiecare schimbare); afișajul
  răspunde cu cel mult o linie în fereastra de 50 ms de după fiecare `status` (firmware-ul tolerează și altfel).
  **Legătură pierdută** = nicio linie validă > **1 s** => sesiune închisă, jog-ul afișajului oprit, mutarea lui în
  așteptare anulată. Afișajul nu are rol de siguranță (CONFIRM rămâne conform `cfg`).
- Deconectarea unui client oprește jog-ul continuu / anulează mișcarea în așteptare doar dacă el a comandat-o.
- Teste native: `test/test_core/test_transport.cpp` (linii parțiale, CRLF, linie > 512 octeți, zgomot binar, doi clienți,
  timeout RS485, jog oprit de deconectarea propriului client).

## Protocol (v1.1) și conformitate cu aplicația

Toate extensiile firmware-ului (`confirm`, `estop`, `getLog`/`safetyLog`, `AUTH`, `status.msg`, `info.proto`,
cheile `staSsid`/`staPass`/`apPass`/`tempComp`/`tempCal`/`stallGuard`/`stallThreshold`, formula de calibrare cu
`homeOffset`, payload-urile evenimentelor, regulile `setConfig`) fac acum parte din `../PROTOCOL.md` (v1.1; `info.proto` = 1). v1.1 a eliminat interlock-ul pânzei și a adăugat
`cfg.installSide` (stânga/dreapta pânzei, șir opac doar pentru afișare; mișcarea nu se schimbă — singura variantă fizică e motorul la capătul opus => `invertDir = true`) și transportul RS485.

Conformitatea cu simulatorul aplicației este verificată automat: `make -C test_native protocol_host` construiește
`test_native/build/protocol_host`, o „placă virtuală” care rulează `PositionController` + `Protocol` + `Config` +
`License` peste simulatorul fizic din teste (ceas virtual 1 ms), citește comenzi JSON pe stdin (plus directive
`_advance`, `_wait`, `_input` (`estop`, `confirm`, `driverFault`), `_disconnect`, `_trace`, `_snapshot`, `_boot`) și scrie fiecare mesaj trimis pe stdout.
`app/src/device/conformance.test.ts` (rulat de `npx vitest run` în `app/`) trece aceleași scenarii prin acest binar
și prin simulatorul TypeScript și compară rezultatele.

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

## Varianta hardware DIY (din module)

Dacă ai construit cutia de comandă din module, după `hardware/CABLARE-MODULE.md`,
compilează și încarcă **varianta DIY**:

```
pio run -e esp32-s3-diy -t upload
pio run -e esp32-s3-diy -t uploadfs
```

Diferențe față de varianta cu PCB (`esp32-s3-devkitc-1`):

- **EN driver activ LOW.** GPIO6 e legat direct la EN-ul TMC2209, cu pull-up de 10 kΩ, deci driverul e oprit la pornire.
  Dacă încarci varianta greșită, driverul va fi pornit exact când firmware-ul vrea să-l oprească.
- **Buzzer activ de 5 V** (prin modul D4184): un singur ton, fără melodii.
- **Tensiunea VIN se măsoară după releul K1.** Cu E-STOP apăsat e normal să citească aproximativ 0 V, deci firmware-ul nu semnalează subtensiune.
  Dacă VM rămâne prezent cu E-STOP apăsat mai mult de 2 s, în jurnal apare un avertisment: contactul releului K1 poate fi sudat. Verifică releul.
- În informațiile dispozitivului, versiunea hardware apare cu sufixul `-DIY`.
