# Opritor Digital — contract de sistem (sursa unică de adevăr)

Produs: opritor pe lungime motorizat pentru fierăstrău circular staționar.
Cursă utilă 0–2000 mm, curea GT2 10 mm (inserție oțel), fulie 20T (40 mm/rot),
NEMA 17 (0,45–0,6 Nm), TMC2209 la 1/16 microstep => 80 pași/mm (configurabil).
Controler ESP32-S3 (Arduino/PlatformIO), alimentare 24 V DC.
Opțional: encoder magnetic liniar (bandă magnetică + senzor AS5311/AS5306, cuadratură) pentru buclă închisă.

## Componente software
| Folder | Conținut |
|---|---|
| `hardware/` | schemă electrică (SVG + PDF), BOM, cablare, mecanică, calcule |
| `firmware/` | PlatformIO ESP32-S3. Logica pură (C++17, fără Arduino) în `firmware/lib/core/` testată nativ cu g++ |
| `app/` | PWA (Vite + React + TS) servită de ESP32 din LittleFS; rulează și standalone cu simulator |
| `docs/` | manual utilizator, siguranță, ghid montaj, monetizare |

## Comunicare
WebSocket la `ws://<ip>/ws` (AP implicit: SSID `Opritor-XXXX`, IP 192.168.4.1; mDNS `opritor.local`).
Mesaje JSON, UTF-8, câte un obiect per frame. Toate cotele în **mm** (float), vitezele în mm/s.
Aplicația calculează lista de debitare (kerf, offseturi, ordine); placa execută doar mișcarea
și impune siguranța. Fiecare comandă are `id` (int) iar placa răspunde cu `{"t":"ack","id":..,"ok":true}`
sau `{"t":"ack","id":..,"ok":false,"err":"COD","msg":"..."}`.

### App -> placă (`"t"` = tip)
| t | câmpuri | efect |
|---|---|---|
| `hello` | `app`, `ver`, `token?` (cod de împerechere per dispozitiv; ack err `AUTH` dacă lipsește/greșit) | handshake; placa răspunde `info` |
| `home` | | referențiere (homing) la senzorul de 0 |
| `move` | `pos` (mm, poziția FEȚEI opritorului față de pânză), `speed?` | mișcare absolută; apropiere finală mereu din aceeași direcție (anti-backlash) |
| `jog` | `dist` (mm, +/-), `speed?` | mișcare relativă |
| `jogStart` / `jogStop` | `dir` (+1/-1), `speed?` | jog continuu (oprit și de watchdog dacă nu vine `jogStop` sau `ping` în 500 ms) |
| `stop` | | oprire cu decelerare |
| `estopReset` | | reset după E-STOP software (E-STOP hardware cere și eliberarea butonului) |
| `setZero` | `pos` | declară poziția curentă = `pos` (calibrare față de pânză) |
| `getConfig` / `setConfig` | `cfg` (obiect parțial) | configurare (vezi mai jos), persistată în NVS |
| `calibrate` | `commanded`, `measured` | corectează pașii/mm: steps_per_mm *= commanded/measured |
| `ping` | | keep-alive |
| `license` | `key` | activare funcții Pro |

### Placă -> app
| t | câmpuri |
|---|---|
| `info` | `fw`, `hw`, `chipId`, `pro` (bool), `cfg` |
| `status` (5–10 Hz, și la schimbare) | `state` (`boot`,`needsHoming`,`homing`,`idle`,`moving`,`jogging`,`estop`,`fault`), `pos` (mm), `target` (mm/null), `homed` (bool), `encPos?` (mm), `err?` (abatere encoder mm), `interlock` (bool: pânza pornită), `confirmRequired` (bool) |
| `ack` | `id`, `ok`, `err?`, `msg?` |
| `event` | `ev` (`arrived`,`homed`,`limit`,`estop`,`stall`,`followingError`,`confirmPressed`), `data?` |
| `log` | `level`, `msg` |

### Config (`cfg`)
`stepsPerMm` (80), `maxSpeed` (250 mm/s, max 350), `accel` (800 mm/s²), `homingSpeed` (40), `homingDir` (-1),
`homeOffset` (mm, poziția feței la senzor), `minPos` (130), `maxPos` (2130) — cursă 2000 mm, valorile exacte depind de montaj, `backlash` (mm, 0.05),
`approachDir` (-1, apropiere finală spre pânză), `approachDist` (2 mm), `invertDir` (false), `motorCurrent` (mA RMS, 900),
`microsteps` (16), `useEncoder` (false), `encoderMmPerCount` (0.005), `maxFollowingError` (0.3 mm),
`requireConfirm` (true: mișcarea pornește doar după butonul fizic CONFIRM sau confirmare în app),
`interlockEnabled` (false: nu se mișcă dacă intrarea „pânză pornită” e activă), `units` ("mm"|"in").

### Coduri eroare
`AUTH`, `NOT_HOMED`, `OUT_OF_RANGE`, `ESTOP`, `BUSY`, `INTERLOCK`, `BAD_REQUEST`, `FAULT`, `NOT_PRO`.

## Reguli de siguranță (impuse de firmware, nu de app)
1. După pornire: stare `needsHoming`; `move` refuzat până la homing.
2. E-STOP hardware taie ENABLE la driver prin circuit (nu doar GPIO) și e citit de firmware.
3. Limite software minPos..maxPos; limită hardware la capătul opus → `fault`.
4. Pierderea conexiunii în timpul jog => stop.
5. Cu encoder: abatere > maxFollowingError => stop + `fault`.
6. După reconectare sau repornire nu se reia NICIO mișcare automat.
7. Status poate include opțional `vin` (V) și `temp` (°C).
