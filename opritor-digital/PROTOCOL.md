# Opritor Digital — contract de sistem (sursa unică de adevăr) — protocol v1.1

**Istoric:** v1.1 (2026-12) — eliminat complet interlock-ul pânzei (`interlockEnabled`, `status.interlock`,
codul `INTERLOCK`): opritorul nu comandă și nu citește fierăstrăul, pânza se pornește manual, deci funcționează cu
orice circular staționar de banc; adăugat `cfg.installSide` (stânga/dreapta, doar pentru afișare); adăugat transportul RS485 (afișaj local)
și reguli pentru clienți multipli. `info.proto` rămâne **1**: setul de câmpuri doar s-a micșorat / a primit chei
opționale, iar cheile necunoscute sunt ignorate în ambele sensuri, deci aplicațiile v1.0 și v1.1 rămân compatibile
(o aplicație v1.0 vede `interlock` lipsă = fals; o placă v1.1 ignoră `interlockEnabled` trimis de o aplicație veche).

Produs: opritor pe lungime motorizat pentru fierăstrău circular staționar (orice model de banc: pânza se
pornește/oprește manual de operator, independent de opritor; opritorul doar poziționează fața de sprijin).
Cursă utilă 2000 mm (implicit 130–2130 mm față de pânză), curea GT2 10 mm (inserție oțel), fulie 20T (40 mm/rot),
NEMA 17 (0,45–0,6 Nm), TMC2209 la 1/16 microstep => 80 pași/mm (configurabil).
Controler ESP32-S3 (Arduino/PlatformIO), alimentare 24 V DC. Afișaj local opțional (Waveshare ESP32-S3-Touch-LCD-4.3) pe RS485.
Opțional (Pro): encoder magnetic liniar AS5311 + bandă magnetică cu pol 2 mm (cuadratură, 0,001953125 mm/impuls) pentru buclă închisă.

Implementări care respectă acest contract și sunt verificate între ele:
- firmware: `firmware/lib/core/` (C++17, testat nativ: `make -C firmware/test_native`);
- simulatorul aplicației: `app/src/device/simulator.ts` + `app/src/device/config.ts`;
- testul de conformitate `app/src/device/conformance.test.ts` rulează aceleași scenarii prin nucleul real
  al firmware-ului (binarul nativ `firmware/test_native/build/protocol_host`, `make -C firmware/test_native protocol_host`)
  și prin simulator și compară ack-urile, stările, evenimentele, pozițiile (±0,01 mm) și `info.cfg`.

## Componente software
| Folder | Conținut |
|---|---|
| `hardware/` | schemă electrică (SVG + PDF), BOM, cablare, mecanică, calcule |
| `firmware/` | PlatformIO ESP32-S3. Logica pură (C++17, fără Arduino) în `firmware/lib/core/` testată nativ cu g++ |
| `app/` | PWA (Vite + React + TS) servită de ESP32 din LittleFS; rulează și standalone cu simulator |
| `docs/` | manual utilizator, siguranță, ghid montaj, monetizare |

## Comunicare
Mesaje JSON, UTF-8, identice pe toate transporturile (vezi „Transporturi”).
Toate cotele în **mm** (float), vitezele în mm/s. Cotele sunt poziția FEȚEI opritorului față de pânză.
Aplicația calculează lista de debitare (kerf, offseturi, ordine); placa execută doar mișcarea și impune siguranța.

Fiecare comandă are `id` (întreg). Placa răspunde cu `{"t":"ack","id":..,"ok":true}` (opțional `msg`) sau
`{"t":"ack","id":..,"ok":false,"err":"COD","msg":"..."}`. Un mesaj care nu e JSON obiect primește
`{"t":"ack","id":null,"ok":false,"err":"BAD_REQUEST","msg":"JSON invalid"}`; lipsa câmpului `t` => `BAD_REQUEST`;
un `t` necunoscut => `BAD_REQUEST`.

### Transporturi
Placa acceptă simultan mai mulți clienți, pe orice transport; fiecare client are sesiunea lui (autentificare
proprie, ack-urile merg doar la el), iar `status`/`event`/`log` merg la **toți** clienții autentificați.

| transport | detalii |
|---|---|
| **WebSocket** | `ws://<ip>/ws` (AP implicit: SSID `Opritor-XXXX`, IP 192.168.4.1; mDNS `opritor.local`; opțional și în rețeaua atelierului, cfg `staSsid`/`staPass`). Un obiect JSON per cadru text (max. 2048 octeți). `status` la 10 Hz. Deconectare = închiderea socket-ului. |
| **RS485** (afișaj local, ex. Waveshare ESP32-S3-Touch-LCD-4.3) | half-duplex, UART2 al controlerului (TX GPIO 39, RX GPIO 40, DE/RE GPIO 13 folosit ca **RTS** în `UART_MODE_RS485_HALF_DUPLEX`: direcția o comandă hardware-ul UART), **115200 8N1**. Câte un obiect JSON pe linie, terminat cu `\n` (`\r\n` acceptat; liniile goale se ignoră). Linie primită > **512 octeți** sau cu octeți binari/de control => `{"t":"ack","id":null,"ok":false,"err":"BAD_REQUEST"}` și linia se aruncă. Liniile trimise de placă pot fi mai lungi (`info`, până la 2048 octeți). Un singur client pe magistrală; se autentifică cu `hello` + token ca orice client. **Placa este master**: trimite `status` la **10 Hz** (plus imediat la fiecare schimbare); afișajul transmite **cel mult o linie** și doar în fereastra de **50 ms** de după fiecare linie `status` primită (firmware-ul tolerează și linii venite în afara ferestrei, dar nu are nevoie de această regulă). **Legătură pierdută** = nicio linie validă de la afișaj timp de **> 1 s** => sesiunea se închide (trebuie `hello` din nou), jog-ul pornit de afișaj se oprește și mutarea lui în așteptare se anulează; afișajul trimite deci `{"t":"ping"}` când n-are altceva (cel puțin la 0,5 s). O comandă fără `ack` în 300 ms se retrimite doar dacă e idempotentă (`move`, `stop`, `jogStop`, `estop`, `confirm`, `ping`, `getConfig`; niciodată `jog` relativ). **Afișajul nu are rol de siguranță**: mutările cer în continuare CONFIRM conform `cfg`, iar oprirea de urgență rămâne butonul E-STOP fizic. |

Deconectarea unui client (oricare transport) oprește jog-ul continuu și anulează mișcarea în așteptare **doar dacă
acel client a comandat ultima mișcare** (`move`, `jog`, `jogStart`, `home`, `confirm` acceptate); deconectarea altui
client nu afectează mișcarea. Watchdog-ul jog continuu (500 ms) este hrănit de `ping`/`jogStart`/`jogStop` de la
oricare client autentificat — o aplicație care face jog trebuie deci să-și trimită singură keep-alive-ul.

### Conectare și autentificare (împerechere)
1. La deschiderea conexiunii (WebSocket) sau la prima linie (RS485) placa **nu trimite nimic**. Aplicația trebuie să trimită întâi
   `{"t":"hello","id":1,"app":"opritor-digital","ver":"1.0.0","token":"<parola dispozitivului>"}`.
2. **Tokenul = parola dispozitivului** = parola rețelei Wi-Fi `Opritor-XXXX`: `apPass` dacă a fost setată, altfel
   parola de pe etichetă (10 caractere, derivată din chipId cu `tools/keygen.py --ap CHIPID`).
3. Token corect => `ack ok` + `info`; clientul devine autentificat și primește de acum `status`/`event`/`log`.
   Token lipsă/greșit => `ack err AUTH` (`msg` „token lipsa” / „token invalid”), iar sesiunea devine
   neautentificată (și una autentificată anterior).
4. Până la autentificare sunt permise doar `hello` și `ping`; orice altă comandă => `ack err AUTH`.
   Un client neautentificat **nu primește niciun** `status`, `event` sau `log` (doar răspunsuri `ack`).
5. Fiecare conexiune nouă (inclusiv reconectarea și reluarea RS485 după > 1 s fără linie validă) trebuie să trimită din nou `hello`.
6. Schimbarea `apPass` schimbă imediat tokenul pentru conexiunile noi (cele deja autentificate rămân).
7. Aplicația verifică `info.proto`: dacă lipsește sau ≠ 1 afișează un avertisment de compatibilitate.

### App -> placă (`"t"` = tip)
| t | câmpuri | efect / răspuns |
|---|---|---|
| `hello` | `app`, `ver`, `token` | handshake (vezi mai sus) => `ack` + `info` |
| `ping` | | keep-alive (watchdog jog). Cu `id` => `ack`; fără `id` nu se răspunde |
| `home` | | referențiere la senzorul de 0 (vezi „Referențiere”) |
| `move` | `pos`, `speed?` | mișcare absolută; apropiere finală mereu din `approachDir` (anti-backlash). Cu `requireConfirm` => `ack ok` cu `msg:"asteapta confirmare"` și mișcarea așteaptă confirmarea |
| `confirm` | | confirmă mișcarea în așteptare (echivalent cu butonul fizic CONFIRM). Fără mișcare în așteptare => `BAD_REQUEST` |
| `jog` | `dist` (mm, ±), `speed?` | mișcare relativă; `dist` = 0 => `BAD_REQUEST`. Nu cere confirmare |
| `jogStart` | `dir` (semnul contează: >0 / <0; 0 => `BAD_REQUEST`), `speed?` | jog continuu până la limită/`jogStop`; watchdog 500 ms |
| `jogStop` | | oprește jog-ul (continuu sau relativ) cu decelerare; mereu `ack ok` |
| `stop` | | oprire cu decelerare (mișcare, jog sau referențiere) + anulează mișcarea în așteptare; mereu `ack ok` |
| `estop` | | **E-STOP software**: oprire imediată (fără rampă) și driver dezactivat => stare `estop` |
| `estopReset` | | ieșire din `estop`/`fault` (vezi „Siguranță”); în altă stare => `ack ok` fără efect |
| `setZero` | `pos` | declară poziția curentă = `pos` (calibrare față de pânză) => `ack` + `info` |
| `calibrate` | `commanded`, `measured` | corectează pașii/mm (formula mai jos) => `ack` (`msg:"stepsPerMm=…"`) + `info` |
| `getConfig` | | `ack` cu `cfg` (secretele mascate) + `info` |
| `setConfig` | `cfg` (obiect parțial) | aplică, persistă în NVS => `ack` + `info` |
| `getLog` | | `ack` + `{"t":"safetyLog","entries":["…", …]}` (jurnalul de siguranță, cele mai vechi primele) |
| `license` | `key` | activare Pro => `ack` (`msg:"Pro activat"`) + `info`; cheie invalidă => `BAD_REQUEST` |

Ordinea verificărilor (primul cod care se aplică este raportat):
- `move`: `pos` lipsă/nenumeric => `BAD_REQUEST`; `estop` => `ESTOP`; `fault` => `FAULT`; nereferențiat => `NOT_HOMED`;
  `homing` => `BUSY`; jog în curs => `BUSY`; în afara `minPos..maxPos` => `OUT_OF_RANGE`;
  mișcare în curs => `BUSY` (nu există re-țintire).
- `jog`/`jogStart`: parametru invalid => `BAD_REQUEST`; `ESTOP`/`FAULT`; `homing` => `BUSY`; mișcare/jog
  relativ în curs => `BUSY` (un `jogStart` repetat în timpul unui jog continuu este acceptat); limita hardware activă și
  sensul spre ea => `OUT_OF_RANGE`; referențiat și deja la limita software în sensul cerut => `OUT_OF_RANGE`.
- `home`: `ESTOP`/`FAULT`; mișcare/jog/referențiere în curs => `BUSY`.
- `confirm`: nimic în așteptare => `BAD_REQUEST`; apoi ca la `move`; dacă nu e `idle` => `BUSY`.
- `setZero`/`calibrate`: parametri lipsă/invalizi => `BAD_REQUEST`; `ESTOP`/`FAULT`; nereferențiat => `NOT_HOMED`;
  altă stare decât `idle` => `BUSY`; apoi verificările de domeniu.
- `setConfig`: `cfg` lipsă/nu e obiect => `BAD_REQUEST`; în `moving`/`jogging`/`homing` => `BUSY`;
  `useEncoder:true` fără Pro => `NOT_PRO`; o cheie cunoscută cu tip/valoare invalidă => `BAD_REQUEST` și nu se modifică nimic.

### Placă -> app
| t | câmpuri |
|---|---|
| `info` | `fw`, `hw`, `chipId`, `pro` (bool), `proto` (=1), `cfg` (secretele mascate) |
| `status` (10 Hz și la fiecare schimbare/comandă) | `state` (`boot`,`needsHoming`,`homing`,`idle`,`moving`,`jogging`,`estop`,`fault`), `pos` (mm, 3 zecimale), `target` (mm/null), `homed` (bool), `confirmRequired` (bool), opțional: `encPos` + `err` (doar cu `useEncoder`), `vin` (V), `temp` (°C), `msg` (doar în `fault`/`estop`: motivul) |
| `ack` | `id`, `ok`, `err?`, `msg?`, `cfg?` (doar la `getConfig`) |
| `event` | `ev`, `data` (vezi mai jos) |
| `log` | `level` (`info`,`warn`,`error`), `msg` (text pentru om, nu face parte din contract) |
| `safetyLog` | `entries` (șiruri, răspuns la `getLog`) |

`status.target`: ținta mișcării în așteptare (cu `confirmRequired:true`) sau ținta finală a mișcării/jog-ului relativ
în curs; `null` în repaus și la jog continuu.

Evenimente (`data`):
| ev | data | când |
|---|---|---|
| `arrived` | `{pos}` | la sosirea unei mișcări sau a unui jog relativ (nu la jog continuu, nu după `stop`) |
| `homed` | `{pos}` | referențiere reușită (`pos` = `homeOffset`) |
| `limit` | `{sw:"far"\|"home", pos}` | limita hardware de capăt (`far`) sau senzorul home activ unde nu trebuia (pași pierduți, `home`) => `fault`. Limitele software NU generează `limit` |
| `estop` | `{src:"hw"\|"sw"}` | intrare în E-STOP; și la apăsarea butonului hardware peste un E-STOP software deja activ |
| `stall` | `{src, pos}` | DIAG TMC2209 (StallGuard / eroare driver) => `fault` |
| `followingError` | `{err}` | abatere encoder > `maxFollowingError` => `fault` |
| `confirmPressed` | `{pending}` | butonul fizic CONFIRM apăsat (`pending` = exista mișcare în așteptare, care pornește). Comanda `confirm` NU generează eveniment |

### Config (`cfg`)
Valori implicite (hardware rev. A) și domenii; valorile în afara domeniului sunt **limitate (clamp)**, nu refuzate:

| cheie | implicit | domeniu / note |
|---|---|---|
| `stepsPerMm` | 80 | 1..2000 |
| `maxSpeed` | 250 | 1..350 mm/s |
| `accel` | 800 | 10..10000 mm/s² |
| `homingSpeed` | 40 | 1..100 mm/s și ≤ `maxSpeed` |
| `homingDir` | −1 | ±1 (semnul; 0 => `BAD_REQUEST`) |
| `homeOffset` | 130 | −1000..6000 mm: poziția feței când senzorul home comută (se ajustează cu `setZero`) |
| `minPos` / `maxPos` | 130 / 2130 | −500..5000; dacă `maxPos < minPos + 1` atunci `maxPos = minPos + 1` |
| `backlash` | 0,05 | 0..2 mm (compensare la schimbarea sensului) |
| `approachDir` | −1 | ±1: apropierea finală spre pânză (piesa împinsă nu mișcă opritorul) |
| `approachDist` | 2 | 0..20 mm: depășirea pentru apropierea finală |
| `invertDir` | false | |
| `motorCurrent` | 900 | 100..2000 mA RMS |
| `microsteps` | 16 | cea mai apropiată putere a lui 2 din 1..256 |
| `useEncoder` | false | Pro |
| `encoderMmPerCount` | 0,001953125 (AS5311) | ±(1e‑5..1); negativ = sens inversat. **AS5311 (pol 2 mm): 0,001953125**; riglă DRO 5 µm: 0,005 |
| `maxFollowingError` | 0,3 | 0,01..50 mm |
| `requireConfirm` | false | mișcarea (`move`) pornește doar după CONFIRM fizic sau `confirm` |
| `units` | "mm" | "mm" \| "in" (altceva => `BAD_REQUEST`) |
| `installSide` | "left" | v1.1: "left" \| "right" (altceva => `BAD_REQUEST`) — opritorul montat la stânga/dreapta pânzei. **Șir opac pentru placă** (memorat în NVS, folosit doar la desen/afișare în aplicație și pe afișaj): montajul stânga/dreapta **nu schimbă mișcarea**. |
| `staSsid` | "" | rețea Wi-Fi atelier (max. 32), gol = doar AP |
| `staPass` | "" | max. 63; **write-only**: citit `"********"` dacă e setat |
| `apPass` | "" | parola AP = token; gol = parola de pe etichetă; altfel minim 8 caractere (mai scurt => `BAD_REQUEST`); citit mascat |
| `tempComp` | false | compensare termică cu DS18B20 |
| `tempCal` | 20 | −20..60 °C: temperatura la calibrare |
| `stallGuard` | false | oprire la StallGuard (DIAG) |
| `stallThreshold` | 60 | 0..255 (SGTHRS) |

Reguli `setConfig`:
- Chei necunoscute sunt ignorate (compatibilitate înainte).
- Trimiterea măștii `"********"` pentru `staPass`/`apPass` lasă secretul neschimbat.
- Schimbarea `microsteps` scalează automat `stepsPerMm` cu raportul micropașilor (dacă `stepsPerMm` nu e trimis
  explicit), păstrează poziția fizică și **cere o nouă referențiere** (`homed:false`, `idle` → `needsHoming`).
  La fel și schimbarea `invertDir` sau `homingDir`.
- Placa păstrează numărătorul de pași: `pos = homeOffset + pași/stepsPerMm`. Schimbarea directă a `homeOffset`
  sau `stepsPerMm` prin `setConfig` deplasează deci cota raportată (folosiți `setZero`/`calibrate` pentru calibrare).
- O mișcare în așteptare cu ținta în afara noilor limite este anulată.

### Coduri eroare
`AUTH`, `NOT_HOMED`, `OUT_OF_RANGE`, `ESTOP`, `BUSY`, `BAD_REQUEST`, `FAULT`, `NOT_PRO`.
(`INTERLOCK` a existat în v1.0 și a fost eliminat în v1.1; clienții îl pot trata ca eroare generică.)

## Mișcare
- **Referențiere** (`home`): rapid cu `homingSpeed` în sensul `homingDir` până la senzor, oprire cu decelerare,
  retragere 3 mm, apoi lent cu 2 mm/s până la comutare; poziția devine `homeOffset`, eveniment `homed`.
  Dacă senzorul e deja activ la start, întâi se eliberează (max. 20 mm). Senzor negăsit / neeliberat / timeout 90 s
  => `fault` (`homed:false`). `stop` în timpul referențierii => `needsHoming`.
- **Anti-backlash** (`move` și `jog` referențiat): dacă ținta se atinge mergând împotriva `approachDir`, se trece
  întâi prin punctul `țintă − approachDir·approachDist` (depășire), apoi apropierea finală în sensul `approachDir`.
  Punctul de depășire este **limitat la `minPos..maxPos`** (la ținte lângă limită depășirea se scurtează sau dispare).
- `move` la cota curentă => sosire imediată (`arrived`).
- **Jog referențiat**: ținta este limitată la `minPos..maxPos`; dacă nu rezultă nicio deplasare => `OUT_OF_RANGE`.
  Viteza implicită: `maxSpeed` (jog relativ), `0,2·maxSpeed` (jog continuu).
- **Jog nereferențiat**: permis (pentru a ajunge la senzor), fără limite software, viteză max. `min(homingSpeed, 20)` mm/s.
- `speed` lipsă sau ≤ 0 => implicit; altfel limitat la `0,5..maxSpeed`.

## Calibrare
- **Montaj pe orice fierăstrău de banc** (asistentul din aplicație, pasul „Montaj”). Geometria e aceeași pe orice
  fierăstrău: **X crește mereu dinspre pânză**, senzorul HOME este la capătul dinspre pânză, limitatorul la capătul
  opus, referențierea merge mereu **spre pânză** (`homingDir = −1`) și apropierea finală tot spre pânză
  (`approachDir = −1`). Montajul la stânga sau la dreapta pânzei nu schimbă nimic din mișcare (`installSide` e doar
  pentru desen). **Singura variantă fizică** este capătul la care e motorul: întrebarea „Motorul e la capătul dinspre
  pânză sau la capătul opus?” — la capătul opus => `invertDir = true`; un jog de test confirmă că `+` îndepărtează
  opritorul de pânză (altfel se inversează `invertDir`). Șine tipice (`minPos` 130): 1 / 1,5 / 2 / 3 m =>
  `maxPos` **1130 / 1630 / 2130 / 3130**. Urmează referențierea, scara (pași/mm) și zero față de pânză cu tăietură
  de probă (`setZero`). Profilurile de fierăstrău din aplicație memorează aceste valori (plus pânza/kerf-ul și
  `installSide`) și le trimit cu `setConfig` la schimbarea profilului.
- `setZero {pos}`: `homeOffset = pos − (cota curentă − homeOffset)`, apoi cota curentă = `pos`; noul `homeOffset`
  rămâne valabil la referențierile următoare. Rezultat în afara −1000..6000 => `OUT_OF_RANGE`.
- `calibrate {commanded, measured}`: distanțele se măsoară față de referință:
  `stepsPerMm *= (commanded − homeOffset)/(measured − homeOffset)`
  (cu `homeOffset = 0` este `stepsPerMm *= commanded/measured`). Ambele cote la ≥ 10 mm de referință, altfel
  `BAD_REQUEST`; raport în afara 0,8..1,25 sau rezultat în afara 1..2000 => `OUT_OF_RANGE`.
  Numărătorul de pași rămâne același, deci cota raportată se recalculează cu noua scară.
- Compensare termică (`tempComp`): scara efectivă `stepsPerMm / (1 + 11,5·10⁻⁶·(T − tempCal))`, aplicată doar în repaus.

## Reguli de siguranță (impuse de firmware, nu de app)
1. După pornire: stare `needsHoming`; `move`, `setZero`, `calibrate` refuzate (`NOT_HOMED`) până la referențiere.
2. **E-STOP hardware** (buton/fir rupt, `ESTOP_SENSE` fail-safe) taie prin releu alimentarea motorului (VM) și ENABLE
   la driver, independent de software; firmware-ul îl citește și trece în `estop` (eveniment `estop {src:"hw"}`).
   Deoarece fără curent poziția în micropași se poate deplasa, **un E-STOP hardware pierde ÎNTOTDEAUNA referința**
   (`homed:false`), chiar și în repaus, inclusiv când butonul e apăsat peste un E-STOP software deja activ.
3. **E-STOP software** (`estop`, OTA): oprire imediată, driver dezactivat; referința se pierde doar dacă ceva era în
   mișcare (mișcare, jog, referențiere); în repaus se păstrează.
4. `estopReset`: refuzat cu `ESTOP` cât timp butonul hardware e apăsat, cu `FAULT` cât timp DIAG e activ; altfel
   revine în `idle` (referențiat) sau `needsHoming`. E-STOP-ul rămâne zăvorât până la reset explicit.
5. `fault` (limită hardware, DIAG, abatere encoder, pași pierduți, subtensiune < 18 V, referențiere eșuată): oprire
   imediată; referința se pierde dacă defectul apare în mișcare, în repaus se păstrează. Motivul în `status.msg`.
6. Limite software `minPos..maxPos`; limita hardware la capătul opus → `fault` + `limit {sw:"far"}`.
7. Watchdog jog continuu: fără `ping`/`jogStart`/`jogStop` 500 ms => oprire cu decelerare.
   Pierderea conexiunii clientului care a pornit jog-ul => oprire (vezi „Transporturi”).
8. Cu encoder: abatere > `maxFollowingError` => `fault`; la sosire max. 2 corecții în buclă închisă.
9. După reconectare sau repornire nu se reia NICIO mișcare automat; deconectarea clientului care a cerut-o anulează
   mișcarea în așteptare.
10. Opritorul **nu** comandă și **nu** monitorizează fierăstrăul (fără interlock): operatorul pornește pânza manual
    doar cu opritorul oprit; E-STOP-ul fizic rămâne la îndemână (CONFIRM fizic opțional, `requireConfirm`).
11. Jurnal de siguranță persistent (E-STOP, defecte, limite, resetări, configurări, OTA, motivul repornirilor):
    `getLog`.

## Actualizare OTA
`http://<ip>/update` (pagină de încărcare) sau `POST /update?type=fw|fs&token=<parola dispozitivului>`
(alternativ antetul `X-OTA-Token`), multipart, câmp `update` (`firmware.bin` sau `littlefs.bin`).
Tokenul este același ca la `hello`. Refuzat (403) cât timp opritorul se mișcă; pe durata scrierii motorul este
oprit prin E-STOP software; după succes placa repornește (=> `needsHoming`).

## Diverse
- Aplicația servită de placă rulează pe `http://` (fără HTTPS): service worker-ul și instalarea „offline” nu sunt
  disponibile acolo; aplicația funcționează normal, fără butonul de instalare.
- `status.vin` (V) și `status.temp` (°C) sunt opționale (dacă hardware-ul le are).
