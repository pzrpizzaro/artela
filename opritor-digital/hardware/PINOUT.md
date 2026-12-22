# PINOUT — Opritor Digital, rev. hardware A

Placă de bază: **ESP32-S3-DevKitC-1-N8R8** (modul ESP32-S3-WROOM-1-N8R8: 8 MB flash Quad, 8 MB PSRAM Octal, VDD_SPI 3,3 V).
Fișier pentru firmware: [`pinout.json`](pinout.json) (`{semnal: gpio}`) + [`pinout_meta.json`](pinout_meta.json) (direcție, nivel activ, note).

> Acest fișier este **sursa unică de adevăr** pentru alocarea pinilor. Orice schimbare se face aici, în `pinout.json` și în `tools/gen_schematic.py` simultan.

## Pini evitați (și de ce)

| GPIO | Motiv |
|---|---|
| 0, 3, 45, 46 | pini de strapping (mod boot, JTAG, VDD_SPI) |
| 19, 20 | USB D-/D+ (USB-Serial-JTAG nativ, folosit pentru programare/log) |
| 26–32 | flash SPI în modul |
| 33–37 | PSRAM Octal (varianta R8) |
| 43, 44 | UART0 TX/RX – consola (bridge USB-UART CP2102N de pe devkit) |
| 38, 48 | LED RGB de pe devkit (GPIO38 la DevKitC-1 v1.1, GPIO48 la v1.0) – lăsați liber, firmware poate folosi LED-ul onboard ca indicator secundar |

## Tabel definitiv

| Semnal | GPIO | Dir. | Nivel activ | Circuit pe placă | Conector |
|---|---|---|---|---|---|
| `STEP` | **4** | OUT | ↑ front | direct la TMC2209 STEP (VIO 3,3 V), traseu scurt | intern (soclu U3) |
| `DIR` | **5** | OUT | HIGH = +X (departe de pânză), cu `invertDir = false` și motorul la capătul dinspre pânză | direct, traseu scurt | intern |
| `EN` | **6** | OUT | **HIGH = driver ACTIVAT** | GPIO → R14 100 Ω → Q5 (2N7002) → EN_N (pull-up R13 10 kΩ la 3V3) (TMC2209, activ LOW); sursa Q5 trece prin contactul K1-B al releului E-STOP. Pull-down R15 100 kΩ pe gate ⇒ la boot driverul e dezactivat | intern |
| `DIAG` | **7** | IN | HIGH = stall/eroare | TMC2209 DIAG, 100 kΩ pull-down, 1 nF | intern |
| `HOME` | **8** | IN | **LOW = la home** | PC817 (U5), 24 V, 4,7 kΩ, 10 kΩ pull-up 3V3, RC 1 kΩ/100 nF | J5 (M12 A-cod 3p / XH-3) |
| `LIMIT_FAR` | **9** | IN | **HIGH = limită atinsă sau fir rupt** | PC817 (U6), microswitch **NC** la 24 V | J6 (XH-3) |
| `ESTOP_SENSE` | **10** | IN | **HIGH = E-STOP apăsat** | PC817 (U7) pe lanțul E-STOP după butonul NC (schema foaia 1, bloc 4) | J4 (borne 4p) |
| `CONFIRM_BTN` | **11** | IN | **LOW = apăsat** | PC817 (U8), buton NO 24 V | J7 (XH-4) |
| `CONFIRM_LED` | **12** | OUT | HIGH = LED aprins | Q3 AO3400 low-side, LED 24 V din buton (PWM permis) | J7 |
| `ENC_A` | **14** | IN | cuadratură | 74LVC3G17 (U10, Schmitt, intrări tolerante 5 V), 4,7 kΩ pull-up la 5 V, 1 kΩ serie + 100 pF | J9 (XH-6 / M12 8p) |
| `ENC_B` | **15** | IN | cuadratură | idem (U10, canal 2) | J9 |
| `ENC_Z` | **16** | IN | HIGH = index | U10 canal 3 – opțional | J9 |
| `TMC_UART_TX` | **17** | OUT | UART1 TX | **1 kΩ** serie → PDN_UART | intern |
| `TMC_UART_RX` | **18** | IN | UART1 RX | direct la PDN_UART | intern |
| `BUZZER` | **21** | OUT | HIGH | Q4 AO3400 (R49 100 kΩ pull-down) → buzzer pasiv 5 V (LEDC 2,7 kHz), diodă D6 1N4148 | intern |
| `STATUS_LED` | **47** | OUT | date WS2812 | 74AHCT1G125 (U12, 5 V) → 330 Ω → 3× WS2812B | J10 (XH-3) |
| `VIN_SENSE` | **1** | ADC1_CH0 | — | divizor 100 kΩ / 10 kΩ + 100 nF ⇒ V = Vin/11 | — |
| `TEMP_1WIRE` | **2** | I/O | — | opțional DS18B20, 4,7 kΩ pull-up 3V3 | J11 (XH-3) |
| `I2C_SDA` | **41** | I/O | — | rezervat display/expandor, 4,7 kΩ | J12 (XH-4) |
| `I2C_SCL` | **42** | I/O | — | rezervat, 4,7 kΩ | J12 |
| `RS485_TX` | **39** | OUT | UART2 TX | → U13 SP3485 DI (3,3 V) | J13 (bornă 5p: 1 +5V, 2 GND, 3 SH, 4 A, 5 B) |
| `RS485_RX` | **40** | IN | UART2 RX | ← U13 RO | J13 |
| `RS485_DE` | **13** | OUT | **HIGH = transmite** | → U13 DE + RE̅ legate; R60 10 kΩ pull-down ⇒ la boot: recepție | J13 |

## Reguli pentru firmware (rezumat)

1. **`EN` este activ HIGH** la nivel GPIO (inversat față de pinul EN_N al TMC2209, prin Q5). Setați `EN = LOW` cât mai devreme în `setup()`. Pull-down-ul hardware garantează driverul oprit în timpul boot-ului.
2. **E-STOP hardware**: lanțul NC alimentează bobina releului K1. K1-A întrerupe **VM** (24 V motor), K1-B întrerupe calea EN_N → driverul se dezactivează instantaneu indiferent de GPIO. `ESTOP_SENSE = HIGH` → firmware trece în `estop`, pune `EN = LOW` și cere `estopReset` după eliberarea butonului. La eliberarea butonului K1 revine, dar motorul rămâne dezactivat până la `estopReset` (EN=LOW din soft).
3. După revenirea VM (K1 reînchis), **reinițializați registrele TMC2209 prin UART** (driverul a fost nealimentat pe VM → registrele revin la implicit; UART funcționează doar cu VM prezent). Verificați `IFCNT`/`GSTAT.uv_cp`.
4. TMC2209: adresa UART **0** (MS1=MS2=GND), 115200 baud, single-wire: RX vede propriul ecou TX — citiți și aruncați octeții trimiși. `GCONF: pdn_disable=1, mstep_reg_select=1, I_scale_analog=0` (referință internă, curentul doar din UART), `CHOPCONF.mres` pentru 1/16 (sau 1/8–1/32, fără să schimbați `stepsPerMm` manual: 5 pași/mm per microstep × 16 = 80). R_sense modul = **0,11 Ω**.
5. `LIMIT_FAR` și `ESTOP_SENSE` sunt **fail-safe (HIGH = defect)**; tratați un fir rupt ca eveniment de siguranță.
6. Toate intrările optocuplate au filtru RC ~0,1 ms; aplicați în plus debounce software 5 ms (limite) / 20–30 ms (CONFIRM). `HOME` trebuie citit cu latență mică în homing (întrerupere pe front + confirmare).
7. Encoder: folosiți **PCNT** (unitatea 0, ambele canale, mod x4) cu filtru glitch ~1 µs. AS5311 + bandă 2 mm/pereche de poli: **1024 numărări/2 mm ⇒ `encoderMmPerCount = 0.001953125`** (implicitul din PROTOCOL, 0,005, corespunde altor benzi — documentați în UI). La 250 mm/s ⇒ 128 k numărări/s (sub limita PCNT).
8. `VIN_SENSE`: `Vin = Vadc × 11` (atenuare 11 dB, calibrare eFuse). Sub ~20 V ⇒ `log` warning; sub 18 V ⇒ `fault` (TMC2209 UVLO ~ 5,5 V, dar cuplul scade).
9. `STATUS_LED` (3× WS2812B, GRB): verde = idle/homed, albastru pulsat = mișcare, galben = needsHoming, roșu = estop/fault, alb clipit = așteaptă CONFIRM.
10. **Fără legătură cu fierăstrăul**: nu există intrare „pânză pornită” și nicio ieșire spre fierăstrău. Opritorul este un accesoriu independent;
    operatorul pornește și oprește pânza manual. Firmware/aplicația nu trebuie să aștepte, să afișeze sau să blocheze ceva după starea pânzei.
11. **Montaj stânga / dreapta** (vezi `MECANICA.md` §3): X crește mereu **departe de pânză**. Montajul pe partea cealaltă a pânzei = șina rotită 180°
    ⇒ **DIR, HOME și semnul cotelor nu se schimbă**; aplicația doar oglindește desenul (parametru de afișare `installSide`). Dacă motorul se montează
    la capătul **îndepărtat** de pânză ⇒ `invertDir = true`; HOME rămâne la capătul dinspre pânză, homing tot spre −X.
12. **RS485 spre display-ul HMI** (Waveshare ESP32-S3-Touch-LCD-4.3, vezi `DISPLAY.md`): UART2, 115200 8N1, half-duplex, JSON pe linii
    (același PROTOCOL ca prin WebSocket). Folosiți `uart_set_mode(UART_NUM_2, UART_MODE_RS485_HALF_DUPLEX)` cu RTS = GPIO13 (DE/RE̅):
    driverul ESP-IDF ridică DE pe durata transmisiei. Controlerul este **master**: display-ul trimite doar comenzi/cereri, controlerul răspunde
    și trimite `status`; pauză ≥ 1 ms după fiecare linie înainte ca celălalt capăt să transmită. Pierderea legăturii (fără mesaj > 1 s) ⇒
    aceleași reguli ca la pierderea WebSocket-ului (stop jog, fără reluare automată).
13. GPIO39/40 sunt și JTAG (MTCK/MTDO): nu folosiți JTAG extern (depanarea se face prin USB-Serial-JTAG nativ, pe GPIO19/20). Nu mai există
    GPIO liber pe devkit; extensii viitoare (ex. senzor „braț rabatat”, monitorizare contact K1) se fac prin expandor I²C pe J12.
14. La poziționare pentru tăiere, curentul de menținere `IHOLD` trebuie să fie ≥ 70 % din `IRUN` (rigiditatea opritorului — vezi `CALCULE.md` §3).
15. **Varianta hardware „kit DIY din module”** (fără PCB, vezi [`CABLARE-MODULE.md`](CABLARE-MODULE.md)) — aceiași pini, dar firmware-ul are nevoie
    de o opțiune de configurare/compilare (ex. `hwVariant = DIY` / `-DHW_VARIANT_DIY`):
    - **`EN` activ LOW** (GPIO6 legat direct la EN al TMC2209): LOW = driver pornit, HIGH = oprit. Rezistența de 10 kΩ spre 3V3 de pe placa-adaptor
      ține driverul oprit în boot/reset. E-STOP-ul taie doar VM (K1), nu și EN.
    - **`VIN_SENSE`** măsoară VM **după** contactul K1 (divizor 100k/10k pe placa-adaptor): cu E-STOP apăsat citește ≈ 0 V — nu ridicați fault de
      subtensiune în `estop`; VM prezent cu E-STOP apăsat = contact K1 lipit ⇒ `fault`.
    - **Buzzer activ 5 V** prin modul MOSFET: HIGH = sună (ton fix), fără LEDC/melodii.
    - **RS485 cu modul cu direcție automată**: GPIO13 (DE) nu este legat; modul `UART_MODE_RS485_HALF_DUPLEX` cu RTS = 13 poate rămâne (inofensiv).
    - Senzor HOME **PNP** (intrări optocuplor cu comun la 0 V); nivelurile la GPIO pentru HOME/LIMIT/ESTOP_SENSE/CONFIRM sunt identice cu PCB-ul.
    - `STATUS_LED` direct din GPIO47 (3,3 V) cu banda alimentată prin diodă (~4,7 V); `CONFIRM_LED` prin modul MOSFET D4184, HIGH = aprins (ca la PCB).

## Vedere fizică — headere ESP32-S3-DevKitC-1 (USB-uri în jos, componentele în sus)

| # | J1 (stânga) | Semnal | | J3 (dreapta) | Semnal |
|---|---|---|---|---|---|
| 1 | 3V3 |  | | GND | GND |
| 2 | 3V3 |  | | GPIO43 | U0TXD – consolă, liber |
| 3 | RST |  | | GPIO44 | U0RXD – consolă, liber |
| 4 | GPIO4 | STEP | | GPIO1 | VIN_SENSE |
| 5 | GPIO5 | DIR | | GPIO2 | TEMP_1WIRE |
| 6 | GPIO6 | EN | | GPIO42 | I2C_SCL |
| 7 | GPIO7 | DIAG | | GPIO41 | I2C_SDA |
| 8 | GPIO15 | ENC_B | | GPIO40 | RS485_RX |
| 9 | GPIO16 | ENC_Z | | GPIO39 | RS485_TX |
| 10 | GPIO17 | TMC_UART_TX | | GPIO38 | LED RGB onboard (v1.1) |
| 11 | GPIO18 | TMC_UART_RX | | GPIO37 | PSRAM – evitat |
| 12 | GPIO8 | HOME | | GPIO36 | PSRAM – evitat |
| 13 | GPIO3 | (strapping – liber) | | GPIO35 | PSRAM – evitat |
| 14 | GPIO46 | (strapping – liber) | | GPIO0 | BOOT – evitat |
| 15 | GPIO9 | LIMIT_FAR | | GPIO45 | strapping – evitat |
| 16 | GPIO10 | ESTOP_SENSE | | GPIO48 | LED RGB onboard (v1.0) |
| 17 | GPIO11 | CONFIRM_BTN | | GPIO47 | STATUS_LED |
| 18 | GPIO12 | CONFIRM_LED | | GPIO21 | BUZZER |
| 19 | GPIO13 | RS485_DE | | GPIO20 | USB D+ |
| 20 | GPIO14 | ENC_A | | GPIO19 | USB D- |
| 21 | 5V | alimentare din șina +5V prin D5 (SS14) | | GND | GND |
| 22 | GND | GND | | GND | GND |

Toate semnalele motorului și intrările sunt pe J1 ⇒ trasee scurte pe placa de bază. Verificați serigrafia devkit-ului înainte de lipire (Espressif a păstrat ordinea între v1.0 și v1.1, diferă doar GPIO-ul LED-ului RGB).
