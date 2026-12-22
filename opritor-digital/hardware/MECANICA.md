# MECANICA — Opritor Digital, rev. A

Desen de ansamblu: [`mecanica.svg`](mecanica.svg) (și `mecanica.pdf` A3). Generat de `tools/gen_mecanica.py`.
Calculele de rigiditate și precizie: [`CALCULE.md`](CALCULE.md). Piese: [`BOM.md`](BOM.md).

## 1. Concept

```
 operator ▼                                                    (vedere de sus, simplificat)
 ┌──────┐  ┌─M─┐[H]════════════ profil V-slot 2060 – 2200 mm ═══════════════[L]─(R)
 │ SAW  │  │   │ ═══ curea GT2 10 mm oțel (2 ramuri) ════[SANIE]═════════════════
 │  ║   │  └───┘                                          │flip-stop
 │  ║   │ ───────────────── gard (fence) ─────────────────┼────────────────────
 │  ║   │ ▓▓▓▓▓▓▓▓▓▓▓ piesă ▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓│
 └──────┘   X = 0 la pânză ───────────────────────────────► X (cota programată)
 M = motor + cutie OD-CTRL, H = senzor HOME, L = limitator capăt, R = rolă + tensionare
```

- **Șina**: profil V-slot **2060 × 2200 mm** așezat culcat pe masa de evacuare, în spatele gardului (fence). Gardul și șina sunt
  piese separate: piesa se sprijină pe gard, nu pe șină ⇒ profilul nu primește forțe laterale.
- **Sania**: placă gantry 20-80 cu **4 roți V din POM** pe canalele laterale ale profilului (2 cu distanțier excentric pentru eliminarea jocului).
- **Flip-stop**: braț articulat pe un ax Ø6 inox paralel cu X; paleta coboară peste gard până la 2 mm deasupra mesei. Rabatat în sus permite
  trecerea pieselor mai lungi decât cota. Fața paletei are o **pastilă reglabilă** (șurub M6×0,75 + contrapiuliță) pentru reglaj fin perpendicularitate.
- **Transmisie**: curea GT2 **10 mm cu inserție de oțel**, deschisă, prinsă cu ambele capete de sanie (ca la axa X a imprimantelor Prusa).
  Ramura „prinsă” și ramura de retur trec una lângă alta, la 12,7 mm, în spațiul de 14 mm dintre fața superioară a profilului și placa saniei.
- **Motorul NEMA 17 vertical** (ax în jos) stă pe placa de capăt **dinspre pânză**, cu cutia electronicii deasupra; rola cu dinți 20T și
  tensionarea sunt la capătul îndepărtat.

**De ce motorul la capătul dinspre pânză?** Rigiditatea curelei este maximă lângă motor (ramura scurtă). Majoritatea pieselor debitate sunt
scurte și medii (200–1200 mm) ⇒ acolo precizia sub sarcină e cea mai bună (k > 75 N/mm, vezi CALCULE §3.2). În plus cablurile spre pupitrul
operatorului (E-STOP, CONFIRM) sunt scurte. Distanța **A** (pânză–începutul profilului, ex. 100–200 mm) se alege astfel încât capul
fierăstrăului (inclusiv la tăieri înclinate/mitre) să nu atingă motorul sau cutia.

## 2. Cote principale (A = 100 mm)

| Element | Cotă X (mm, față de pânză) |
|---|---|
| Început profil / placa motor | 100 |
| Ax fulie motor | ≈ 82 (în consolă pe placa motor) |
| Senzor HOME (inductiv M12, ținta = tablă oțel pe sanie) | declanșează la fața opritorului ≈ 128 |
| Fața opritorului – capăt stânga cursă (`minPos`) | ≈ 130 |
| Fața opritorului – capăt dreapta cursă (`maxPos`) | ≈ 2130 |
| Limitator capăt (NC), loveşte sania | ≈ 2275 |
| Sfârșit profil / placa rolei | 2300 |
| Ax rolă (± 10 mm tensionare) | ≈ 2318 |

Pentru firmware/app: **cotele absolute depind de montaj**. `minPos`/`maxPos` NU sunt 0/2000 ci, de exemplu, 130/2130; `homeOffset` se
stabilește la calibrare (§6). Cursa utilă rămâne 2000 mm.

Lungime curea: 2 × (2318 − 82) + π × 12,73 − 60 (zona clemelor) + 2 × 40 (capete în cleme) ≈ **4,55 m** ⇒ se cumpără 5 m.

## 3. Montajul șinei

1. Masa de evacuare trebuie să fie **coplanară cu masa fierăstrăului** (±0,3 mm) și rigidă (PAL melaminat 25 mm pe cadru, sau blat).
2. Gardul (profil aluminiu 40×40 sau MDF lăcuit) se aliniază cu gardul fierăstrăului: riglă lungă/fir întins, abatere ≤ 0,2 mm pe 2 m.
3. Profilul 2060 se prinde cu **5 colțare** (la max. 500 mm) și piulițe T M5, paralel cu gardul (±0,2 mm pe 2 m — se verifică cu
   un comparator pe sanie, plimbând sania de la un capăt la altul: variația distanței paletă–gard ≤ 0,2 mm).
4. Roțile: strângeți distanțierele excentrice până când sania nu are joc, dar o roată se mai poate roti cu degetele cu frecare ușoară.
   Prea strâns ⇒ frecare mare (F_s ↑), uzură POM; prea lejer ⇒ paleta „joacă”.
5. Perpendicularitatea paletei față de gard: echer de precizie 300 mm; reglaj din pastila M6 și din șuruburile de prindere ale brațului.

## 4. Capete, curea, tensionare

- **Fulia** 20T alezaj **5 mm** (ax NEMA 17), cât mai aproape de flanșă (≤ 8 mm), un șurub pe teșitura „D”, al doilea la 90°, Loctite 243.
  Varianta produs: lagăr exterior (rulment 625 în placa de capăt) — sarcina radială 2 × 30 N nu mai solicită rulmenții motorului.
- **Rola de întoarcere** 20T cu dinți (cureaua o înfășoară 180° pe partea dințată), montată pe un suport culisant cu șurub M5 de tensionare.
- **Cleme** pe sanie: dinte-în-dinte, lungime ≥ 25 mm per capăt; ramura de retur trebuie să treacă liber pe lângă clemă (≥ 2 mm joc).
- **Pretensionare** 25–30 N pe ramură ⇒ frecvența ramurii libere ≈ 10–11 Hz (vezi CALCULE §3.3). Re-verificare după 20 h de funcționare
  (curelele noi se „așază”).

## 5. Senzori

- **HOME**: senzor inductiv M12 NPN NO (Sn 4 mm) montat fix, la capătul dinspre pânză, cu suport reglabil (fantă) — distanța față de ținta
  de oțel de pe sanie 1,5–2 mm. Homing: rapid 40 mm/s spre −X până la declanșare, retragere 3 mm, apoi lent 2 mm/s ⇒ repetabilitate ±0,01–0,04 mm.
  Alternativă: microîntrerupător cu pârghie scurtă (pe J5 pinii 2–3).
- **Limitator capăt**: microîntrerupător cu rolă, legat pe **NC** (fir rupt ⇒ fault). Montat astfel încât declanșează cu ≥ 10 mm înainte ca
  sania să atingă tamponul de cauciuc. Este o limită de siguranță, nu de poziționare.
- **Encoder opțional**: banda magnetică se lipește pe fața laterală a profilului (sau în canalul superior), capul de citire pe sanie cu
  distanța recomandată de producător (AS5311: 0,3 mm ± 0,1); cablu prin lanț portcablu 10×15 de 1,2 m (cablul face doar jumătate din cursă).

## 6. Calibrarea „fața opritorului ↔ pânză” (zero) și a scalei

Cota X este lungimea piesei debitate = distanța dintre fața paletei și **flancul dinților pânzei dinspre opritor** (nu axul pânzei, nu
mijlocul tăieturii). De aceea calibrarea se face **prin tăiere și măsurarea piesei**, nu prin măsurarea mașinii:

1. **Homing** (`home`).
2. **Zero**: comandați X = 300 mm. Tăiați o piesă de lemn stabil (MDF 18 mm sau aluminiu), lipită de gard și de paletă (împingere ușoară, ~5 N).
   Măsurați piesa cu șublerul (300 mm, ±0,02) ⇒ `setZero` cu valoarea **măsurată** (aplicația trimite `{"t":"setZero","pos":<măsurat>}`
   în timp ce opritorul stă la cota comandată).
3. **Scală**: comandați X = 1800 mm (sau cât permite instrumentul de măsură). Tăiați și măsurați ⇒ `calibrate` cu `commanded` și `measured`.
   Instrument: riglă de oțel clasa I de 2 m (toleranță ±0,3 mm la 2 m — limitează precizia calibrării!) sau, recomandat,
   **bară etalon** (ex. platbandă de oțel 1500 mm măsurată o dată la un laborator metrologic / cu șubler lung) — vezi nota.
4. Repetați pasul 2 (după schimbarea scalei, zero-ul se re-verifică), apoi verificați la 3 cote (300 / 1000 / 1800). Abaterile se notează în fișa de test.
5. **Sezonier**: dacă temperatura atelierului diferă cu > 5 K de cea de la calibrare, re-verificați o cotă lungă (sau folosiți sonda DS18B20).

Notă: tăiați **mereu** din aceeași direcție de apropiere (firmware-ul face asta automat — `approachDir`) și cu aceeași forță de împingere.
Pânza trebuie să fie ascuțită și fără bătaie; jocul pânzei/capului fierăstrăului intră direct în precizia piesei.

## 7. Protecția la praf

- Cureaua și fețele de rulare sunt sub sanie, într-un spațiu de 14 mm. Deasupra profilului se montează un **capac în U** (PVC/aluminiu) cu
  două **perii de etanșare** pe toată lungimea; brațul saniei iese printre perii.
- Pe sanie: **șervete din pâslă** în fața roților (curăță canalele V la fiecare trecere).
- Fulia și rola sunt închise în carcase cu orificiu de evacuare în jos (praful cade, nu se adună).
- Cutia electronică IP54, presetupe pe toate cablurile, ventilație doar prin filtru (sau deloc — disipația este < 3 W).
- Recomandat: aspirație la fierăstrău funcțională; o dată pe săptămână suflare cu aer comprimat (cu motorul oprit).

## 8. Siguranță mecanică

- **Puncte de prindere/înfășurare**: intrarea curelei pe fulie și pe rolă — apărători fixe, deschideri ≤ 4 mm (EN ISO 13857, degete),
  demontabile doar cu unealtă. Între sanie și plăcile de capăt: tampoane de cauciuc + limitator ⇒ nu există spațiu < 25 mm în care sania să ajungă cu viteză.
- **Forța saniei** este limitată de motor la ≈ 42 N (cuplu la 0,9 A / rază fulie); StallGuard detectează blocarea (`stall` ⇒ oprire).
  Firmware: viteză redusă (ex. 50 mm/s) în ultimii 100 mm spre capătul dinspre pânză, unde stau mâinile operatorului.
- **Mișcare doar cu confirmare** (`requireConfirm`): operatorul apasă CONFIRM pe pupitru, cu mâinile departe de traiectorie.
- **E-STOP** pe pupitru, la îndemână în poziția de lucru (§ `CABLARE.md`), taie alimentarea motorului în hardware.
- **Interlock pânză** (opțional): cât timp motorul fierăstrăului e pornit, opritorul nu se mișcă (`interlockEnabled`).
- **Pericol de recul**: pe un **circular de masă** cu ghidaj paralel, NU folosiți opritorul pe aceeași parte cu piesa liberă (bucata
  rămasă între pânză și opritor poate fi aruncată). Utilizare recomandată: **fierăstrău pendular / radial / stație de debitare** cu masă
  de evacuare (configurația desenată) sau **sanie transversală / masă glisantă**, unde piesa debitată nu e prinsă între opritor și pânză.
  Pe circular de masă cu sanie, poziția opritorului se alege astfel încât piesa să fie liberă în momentul tăierii.
- Etichete de avertizare pe capace (pictograme ISO 7010: W024 strivire mâini, M002 citiți manualul).
