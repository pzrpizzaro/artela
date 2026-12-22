# Opritor Digital

Opritor pe lungime motorizat pentru fierăstrău circular staționar: cursă 2000 mm,
curea GT2 de 10 mm cu inserție din oțel, motor NEMA 17, driver TMC2209, placă ESP32-S3, 24 V.
Introduci cotele pe telefon sau pe tabletă, iar opritorul se poziționează singur.

## Ce conține

| Folder | Ce găsești |
|---|---|
| [`hardware/`](hardware/) | schema electrică (`schema.pdf`), harta pinilor, lista de componente cu prețuri, calcule, desen mecanic, ghid de cablare, conformitate CE |
| [`firmware/`](firmware/) | programul plăcii ESP32-S3 (PlatformIO). Vezi [`firmware/README.md`](firmware/README.md) pentru compilare, încărcare, calibrare și licențe |
| [`app/`](app/) | aplicația (PWA) pentru telefon, tabletă sau ecran tactil. Rulează de pe placă, sau separat, în mod Demo |
| [`PROTOCOL.md`](PROTOCOL.md) | contractul de comunicare aplicație ↔ placă (WebSocket JSON, v1) |

## Pornire rapidă

**Aplicația în mod Demo (fără hardware):**
```
cd app
npm install
npm run dev
```
Deschide linkul afișat, apoi mergi la Dispozitiv → Mod demo.

**Placa:**
1. Construiește electronica după `hardware/CABLARE.md`.
2. Încarcă programul: `cd firmware && pio run -t upload && pio run -t uploadfs`.
3. Conectează telefonul la rețeaua Wi-Fi `Opritor-XXXX`. Parola e pe etichetă și se afișează pe portul serial la pornire.
4. Deschide `http://192.168.4.1`, apoi fă referențierea și calibrarea (`firmware/README.md`).

## Teste

Rulează-le în această ordine:

1. Testele firmware-ului, pe calculator:
   ```
   make -C firmware/test_native
   ```
2. Testele aplicației, inclusiv conformitatea cu firmware-ul:
   ```
   cd app && npx tsc --noEmit && npx vitest run
   ```
3. Testele end-to-end:
   ```
   npx playwright test --trace off
   ```

## Siguranță

- Aceasta este o mașină care lucrează lângă o pânză de fierăstrău în mișcare. Citește `hardware/CONFORMITATE.md` și secțiunea de siguranță din `firmware/README.md` înainte de utilizare sau de vânzare.
- E-STOP-ul fizic taie alimentarea motorului din hardware.
- Mișcarea pornește doar după confirmare.
- După un E-STOP fizic sau după o repornire, este obligatorie referențierea din nou.
