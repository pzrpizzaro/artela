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

- **Șina**: profil V-slot **2060 × 2200 mm** (variante 1200/1700/3200, §3.7), pe grinda suport proprie (montaj A, circular de masă) sau pe masa de
  evacuare în spatele gardului (montaj B, desenul de mai sus). Gardul și șina sunt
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
operatorului (E-STOP, CONFIRM) sunt scurte. Distanța **A** (pânză–începutul profilului, 80–400 mm) se alege astfel încât sania transversală / masa glisantă / capul
fierăstrăului să nu atingă motorul sau cutia. Montajul pe stânga sau pe dreapta și motorul la capătul opus: §3.4.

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

## 3. Montaj universal — orice circular stationar de banc

Desene: [`mecanica.pdf`](mecanica.pdf) **foaia 2** (`mecanica-2.png`): A1/A2 montaj dreapta/stânga, B bridă, C picior, D flip-stop, E toleranțe.

**Principiu**: opritorul este un **accesoriu independent**. Nu se leagă electric de fierăstrău, nu pornește/oprește și nu detectează pânza —
fierăstrăul îl porniți și opriți dumneavoastră, din comenzile lui. Mecanic, nu se găurește și nu se modifică fierăstrăul: șina stă pe
suportul ei propriu (grindă + picioare reglabile) și se prinde de marginea mesei/aripii cu bride cu menghină. Apărătoarea pânzei, cuțitul
divizor și împingătorul rămân montate și funcționale.

### 3.1 Cele două moduri de lucru

| Mod | Pentru | Unde stă șina | Cum se folosește |
|---|---|---|---|
| **A — opritor pe partea de alimentare** (foaia 2, A1/A2) | **circular de masă** (de șantier pe stand, de banc, „cabinet”, hibrid, cu masă glisantă / format) | în fața mesei (partea operatorului), perpendicular pe pânză, la nivelul mesei, spre stânga sau spre dreapta | piesa se așază pe ghidajul transversal (miter gauge), sanie transversală sau masa glisantă; capătul ei atinge paleta; operatorul împinge piesa spre pânză — piesa **iese din contactul cu paleta după ≤ 40 mm, înainte să ajungă la dinți** (≥ 50 mm distanță) ⇒ bucata nu e niciodată prinsă între pânză și opritor |
| **B — opritor pe masa de evacuare cu gard propriu** (foaia 1) | circular cu braț pendular/radial, circular combinat (masă + pendular), stație de debitare | pe masa de evacuare, în spatele gardului, coplanar cu masa | piesa stă pe loc lipită de gard și de paletă; pânza vine spre piesă |

**Interzis**: opritorul pe partea de **evacuare** a unui circular de masă împreună cu ghidajul paralel (rip fence) — bucata tăiată rămâne prinsă
între pânză și opritor și poate fi aruncată (recul). Pentru tăieri longitudinale opritorul se rabatează (flip-stop SUS) și nu se folosește.

### 3.2 Compatibilitate

| Tip de fierăstrău | Înălțime masă tipică | Mod | Prindere recomandată | Note |
|---|---|---|---|---|
| Circular de șantier pe stand (Bosch GTS, DeWalt DWE7491, Makita MLT100, Metabo TS 254…) | 800–900 mm | A | 1–2 bride MU1 pe buza mesei (tablă/aluminiu turnat 10–30 mm) + picioare MU3 | standul nu se încarcă: șina are picioarele ei; reglați tălpile după ce standul e la nivel |
| Circular de banc mic pe masă de lucru | 900–1000 mm (bancul + mașina) | A | bride MU1 + picioare MU3 la înălțimea maximă (1000 mm) | dacă bancul e mai înalt: țeavă interioară mai lungă (opțiune) sau masă suport proprie |
| Circular „cabinet” / hibrid (SawStop, Felder K-serie, Scheppach HS-serie, Holzmann TS…) | 850–900 mm | A | bride pe aripa de fontă / ghidajul frontal (sau 2× M8 prin găurile existente) + picioare | aripile din fontă 35–60 mm intră în menghina de 10–60 mm |
| Circular cu masă glisantă / format (Felder, Hammer, Robland, Holzmann FKS…) | 850–950 mm | A (pe partea mesei glisante sau opusă) | picioare MU3 independente + o bridă pe extensia fixă | șina nu se prinde de masa glisantă; piesa se mișcă împreună cu masa și iese din contactul cu paleta |
| Circular combinat masă + pendular / radial / pendular pe stație | 750–950 mm | B | pe masa de evacuare (foaia 1) sau pe picioare MU3 cu masă MU5 | |
| Montaj pe **stânga** sau pe **dreapta** pânzei | — | A sau B | aceeași șină rotită 180° (§3.4) | |

Domeniu de reglaj: înălțime **750–1000 mm** (picior telescopic, găuri la 25 mm) + **±20 mm fin** (tălpi M10) + **±20 mm** (fante verticale în bridă și în placa
de cap a piciorului); distanța pânză–începutul șinei **A = 80–400 mm** (fante ±30 mm în bridă + poziția șinei pe grindă).

### 3.3 Kitul de montaj universal (BOM: MU1…MU7)

- **MU1 Bridă universală** (×2): cornier oțel 5 mm, falcă superioară de 3 mm (stă doar pe ultimii 25 mm ai mesei, în afara traseului piesei),
  menghină M10 cu talpă rotativă (buză 10–60 mm), fante orizontale ±30 mm (reglaj A) și verticale ±20 mm (înălțime). Alternativă: 2× M8 prin găurile existente.
- **MU2 Grindă suport**: țeavă 80×40×2 zincată, lungimea profilului; profilul 2060 se prinde pe ea cu piulițe T la ≤ 300 mm, cu șaibe de calare
  pentru rectilinitate. Grinda face șina rigidă între reazeme (săgeată < 0,1 mm la 1,2 m).
- **MU3 Picior telescopic** (1 / 2 / 2 / 3 buc. pentru 1000 / 1500 / 2000 / 3000 mm): 40×40 în 50×50, bolț Ø8, bază T 500 mm, placă de cap cu fante ±20.
- **MU4 Tălpi de nivelare** M10, articulate, ±20 mm.
- **MU5 Masa de sprijin** (prelungire): PAL/MDF 18 mm × 200 mm pe grindă, la nivelul mesei — susține capătul pieselor lungi.
- **MU6 Kit îmbinare** (doar 3000 mm) și **MU7 bandă PTFE** pentru ramura de retur a curelei (§3.7).
- **Flip-stop reversibil**: stâlpul se montează pe oricare latură a saniei (găuri simetrice).

### 3.4 Stânga sau dreapta; motorul la un capăt sau la celălalt

- **Montaj pe stânga** = aceeași șină **rotită 180°** în plan orizontal. Motorul și senzorul HOME rămân la capătul dinspre pânză; se mută doar
  stâlpul flip-stop-ului pe cealaltă latură a saniei (să privească spre masă). **Sensul motorului nu se schimbă** (rotația păstrează chiralitatea):
  `invertDir = false`, homing tot spre pânză. X se măsoară mereu de la pânză și crește departe de ea. Aplicația doar oglindește desenul (`installSide`).
- **Motor la capătul îndepărtat** (când lângă pânză nu e loc pentru cutie — ex. masă glisantă): placa motor și placa rolei se schimbă între ele;
  **`invertDir = true`**; senzorul HOME **rămâne la capătul dinspre pânză** (mutat pe placa rolei), limitatorul la capătul îndepărtat; cablul motor +3 m
  (BOM opțional). Rigiditatea la cotele mici scade ușor (ramura lungă e acum spre pânză) — vezi CALCULE §3.

### 3.5 Siguranța montajului A (circular de masă)
1. Paleta se coboară la 2 mm deasupra mesei și se culisează pe braț (0–150 mm) astfel încât să atingă **numai primii ≤ 40 mm** ai capătului piesei, dinspre operator.
2. Între piesă și dinții pânzei rămân **≥ 50 mm** în poziția de start ⇒ piesa părăsește paleta înainte de tăiere.
3. Brațul are două poziții cu bilă cu arc: JOS (lucru) și SUS (rabatat, pentru tăieri longitudinale sau piese lungi).
4. Pupitrul (E-STOP + CONFIRM) se prinde lângă operator, pe partea opusă pânzei, la îndemână.

### 3.6 Instalare și aliniere — pas cu pas
Unelte: riglă de oțel 1 m, set de lere (0,05–1 mm), comparator cu cadran pe suport magnetic, echer 300 mm, fir de nylon sau riglă de 2 m, cheie 13/17, nivelă.

1. **Fierăstrăul la nivel** și fix (standul blocat). Pânza la 90° (verificată cu echerul). Măsurați înălțimea mesei: H.
2. **Picioarele MU3**: reglați bolțul la H − 40 mm (nivelul grinzii), apoi așezați picioarele la ≤ 1200 mm unul de altul, ultimul la ≤ 100 mm de capătul șinei.
3. **Grinda + șina** pe picioare și pe bride; strângeți ușor (să se mai poată regla). Distanța **A** (pânză ↔ începutul profilului): 100–200 mm;
   cu sanie transversală lată, mai mare (sania nu trebuie să atingă șina, cutia sau motorul în toată cursa ei).
4. **Coplanaritate ±0,5 mm**: rigla de 1 m pe masa fierăstrăului, cu capătul peste șină/masa MU5; lerele între riglă și șină la 3 puncte (lângă bridă,
   la mijloc, la capăt). Grosier: bolțul; fin: tălpile ±20 și fantele verticale ±20. Șina nu are voie să fie **mai sus** decât masa.
5. **Perpendicularitate șină ↔ pânză ≤ 0,2 mm pe toată lungimea** (echivalent: șina paralelă cu fața ghidajului transversal reglat la 90°):
   fixați ghidajul transversal la 90° față de pânză; comparatorul pe sanie palpează fața unei rigle lungi lipite de ghidaj (sau un fir întins paralel cu ea).
   Plimbați sania pe toată cursa: variația ≤ 0,2 mm. Corectați din fantele orizontale ale bridelor și pozițiile picioarelor. Strângeți, re-verificați.
6. **Rectilinitatea** șinei pe grindă (vertical și orizontal) ≤ 0,1 mm/1 m: șaibe de calare sub piulițele T acolo unde comparatorul arată abateri.
7. **Fața paletei paralelă cu pânza**: echerul de 300 mm pe ghidajul transversal, reglaj din pastila M6×0,75 și șuruburile brațului.
8. **Roțile saniei**: excentricele până dispare jocul, dar o roată se mai poate roti cu degetele cu frecare ușoară.
9. **Verificare după strângere** la 3 poziții ale saniei (început / mijloc / capăt) — pașii 4 și 5; notați valorile în fișa de instalare.
10. **Homing + calibrare prin tăiere** (§6). Montajul B (foaia 1): aceleași toleranțe, referința fiind gardul propriu (paralel cu șina ±0,2 mm).

### 3.7 Variante de lungime (șine modulare)

| Cursă utilă | Profil 2060 | Curea GT2 10 mm (necesar / cumpărat) | Picioare MU3 | Capac praf | Note |
|---:|---|---|---:|---|---|
| 1000 mm | 1200 mm | 2,53 m / 3 m | 1 | 1,2 m | cea mai rigidă (93 N/mm la capăt) |
| 1500 mm | 1700 mm | 3,53 m / 4 m | 2 | 1,7 m | |
| **2000 mm** | **2200 mm** | **4,53 m / 5 m** | **2** | **2,2 m** | **referință** |
| 3000 mm | **2 × 1600 mm** îmbinate | 6,53 m / 7 m | 3 | 3,2 m | encoder recomandat (CALCULE §8); PTFE sub ramura de retur |

Lungime curea = 2 × (profil + 36) + π × 12,73 − 60 + 80 mm. **Îmbinarea la 3000 mm** (MU6): capetele frezate plan și perpendicular, 4 știfturi Ø5 în
canalele profilului, plăci laterale 6×60×200 + placă inferioară, 12 șuruburi M5 în piulițe T; treapta la îmbinare pe fețele de rulare ale roților
**≤ 0,05 mm** (verificare cu comparatorul; șlefuire fină dacă e nevoie); îmbinarea se așază **deasupra unui picior**. Cureaua este dintr-o singură bucată.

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
- **Fără legătură cu fierăstrăul**: opritorul nu știe dacă pânza se rotește și nu o poate opri. Mișcările se fac doar cu CONFIRM, cu mâinile
  departe de traiectoria saniei; nu reglați paleta și nu scoateți resturi de lângă pânză cât timp aceasta se rotește.
- **Pericol de recul**: pe circularul de masă folosiți **doar montajul A** (opritor pe alimentare, contact ≤ 40 mm, ≥ 50 mm până la dinți, §3.5).
  Niciodată opritorul pe partea de evacuare împreună cu ghidajul paralel (bucata rămasă între pânză și opritor poate fi aruncată).
- Etichete de avertizare pe capace (pictograme ISO 7010: W024 strivire mâini, M002 citiți manualul).
