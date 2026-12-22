#!/usr/bin/env python3
"""Generează hardware/BOM.csv și hardware/BOM.md (cu totaluri) din lista de mai jos.
Prețuri: ESTIMĂRI orientative în lei (RON) cu TVA, decembrie 2026, cantități mici (1–10 buc.).
Varianta: A = ambele variante, D = doar kit DIY, P = doar produs asamblat, O = opțional (nu intră în totalul de bază)."""
import csv
import os

HW = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

# (Varianta, Categorie, Ref, Descriere, Valoare/Spec, Capsulă, Cod exemplu, Furnizor (RO), Cant, Preț unitar lei)
ROWS = [
    # ---------------- placa OD-CTRL ----------------
    ("A", "Electronică", "U4", "Placă dezvoltare ESP32-S3", "DevKitC-1 N8R8", "modul", "ESP32-S3-DevKitC-1-N8R8", "Optimus Digital / TME / AliExpress", 1, 75),
    ("A", "Electronică", "U3", "Driver motor pas cu pas, UART", "TMC2209 v1.3, R_sense 0,11 Ω", "StepStick", "BTT TMC2209 V1.3", "AliExpress / Bitmi", 1, 35),
    ("A", "Electronică", "U1", "Regulator buck 5 V 3 A", "LM2596S-5.0", "TO-263-5", "LM2596S-5.0/NOPB", "TME", 1, 9),
    ("A", "Electronică", "L1", "Inductor de putere", "33 µH, 3 A", "SMD 12×12", "Bourns SRR1260-330M", "TME", 1, 6),
    ("A", "Electronică", "D2", "Diodă Schottky", "40 V 3 A", "SMA", "SS34", "TME", 1, 0.6),
    ("O", "Opțional", "U1-mod", "Modul buck LM2596 reglabil (doar pentru PCB realizat acasă, în locul U1/L1/D2/C3/C4)", "ieșire reglată 5,10 V", "modul", "LM2596 DC-DC module", "Optimus Digital / Bitmi", 1, 12),
    ("A", "Electronică", "Q1", "P-MOSFET protecție polaritate", "-40 V, -50 A", "TO-252", "AOD4185", "TME", 1, 3),
    ("A", "Electronică", "DZ1", "Diodă Zener", "12 V", "SOD-123", "BZT52C12", "TME", 1, 0.3),
    ("A", "Electronică", "D1", "TVS unidirecțional", "28 V, 600 W", "SMB", "SMBJ28A", "TME", 1, 1.5),
    ("A", "Electronică", "F1", "Siguranță lentă + suport PCB", "T 3,15 A 250 V", "5×20", "Littelfuse 0215003.15 + suport", "TME / Conexelectronic", 1, 6),
    ("A", "Electronică", "F2", "Siguranță resetabilă PTC", "0,3 A hold", "1812", "MF-MSMF030-2", "TME", 1, 1.2),
    ("A", "Electronică", "F3", "Siguranță resetabilă PTC", "0,1 A hold", "1812", "MF-MSMF010-2", "TME", 1, 1.2),
    ("A", "Electronică", "F4", "Siguranță resetabilă PTC", "0,2 A hold", "1812", "MF-MSMF020-2", "TME", 1, 1.2),
    ("A", "Electronică", "C1,C12", "Condensator electrolitic low-ESR", "470 µF 35 V", "Ø10 mm", "Panasonic EEU-FR1V471", "TME", 2, 2.5),
    ("A", "Electronică", "C13", "Condensator electrolitic low-ESR", "100 µF 35 V", "Ø6,3 mm", "Panasonic EEU-FR1V101", "TME", 1, 1.2),
    ("A", "Electronică", "C3", "Condensator electrolitic", "100 µF 50 V", "Ø8 mm", "EEU-FR1H101", "TME", 1, 1.5),
    ("A", "Electronică", "C4", "Condensator electrolitic low-ESR", "220 µF 10 V", "Ø6,3 mm", "EEU-FR1A221", "TME", 1, 1.0),
    ("A", "Electronică", "C2,C8,C14,+decuplare", "Condensator ceramic X7R", "100 nF 50 V", "0805", "CL21B104KBCNNNC", "TME", 10, 0.15),
    ("A", "Electronică", "C11,C20,C23,C26,C31", "Condensator ceramic X7R", "10 nF 50 V", "0805", "CL21B103KBANNNC", "TME", 5, 0.15),
    ("A", "Electronică", "C40–C42", "Condensator ceramic C0G", "100 pF 50 V", "0805", "CL21C101JBANNNC", "TME", 3, 0.15),
    ("A", "Electronică", "R6,R20,R23,R26,R31,R5", "Rezistor 0,25 W", "4,7 kΩ 1 %", "1206", "RC1206FR-074K7L", "TME", 6, 0.1),
    ("A", "Electronică", "R7,R13,R21,R24,R27,R32", "Rezistor", "10 kΩ 1 %", "0805", "RC0805FR-0710KL", "TME", 6, 0.08),
    ("A", "Electronică", "R4", "Rezistor", "10 kΩ 1 %", "0805", "RC0805FR-0710KL", "TME", 1, 0.08),
    ("A", "Electronică", "R3,R9,R15,R30,R49", "Rezistor", "100 kΩ 1 %", "0805", "RC0805FR-07100KL", "TME", 5, 0.08),
    ("A", "Electronică", "R12,R22,R25,R28,R33,R40–R42", "Rezistor", "1 kΩ 1 %", "0805", "RC0805FR-071KL", "TME", 8, 0.08),
    ("A", "Electronică", "R46–R48,R43,R44,R51", "Rezistor pull-up", "4,7 kΩ 1 %", "0805", "RC0805FR-074K7L", "TME", 6, 0.08),
    ("A", "Electronică", "R14,R29,R50", "Rezistor gate", "100 Ω", "0805", "RC0805FR-07100RL", "TME", 3, 0.08),
    ("A", "Electronică", "R45", "Rezistor serie date LED", "330 Ω", "0805", "RC0805FR-07330RL", "TME", 1, 0.08),
    ("A", "Electronică", "R2", "Rezistor gate Q1", "47 kΩ", "0805", "RC0805FR-0747KL", "TME", 1, 0.08),
    ("A", "Electronică", "U5–U9", "Optocuplor", "PC817C (CTR 200–400 %)", "DIP-4 / SMD-4", "Sharp PC817X3NSZ9F", "TME / Conexelectronic", 5, 0.8),
    ("A", "Electronică", "D20,D23,D26,D31,D6", "Diodă semnal", "1N4148W", "SOD-123", "1N4148W", "TME", 5, 0.15),
    ("A", "Electronică", "D4", "Diodă redresoare (flyback releu)", "1N4007", "DO-41 / SMA", "1N4007 / M7", "TME", 1, 0.2),
    ("A", "Electronică", "D5", "Diodă Schottky alimentare devkit", "40 V 1 A", "SMA", "SS14", "TME", 1, 0.4),
    ("A", "Electronică", "D40–D42", "Protecție ESD linii encoder", "5 V", "SOD-323", "PESD5V0S1BL", "TME", 3, 0.6),
    ("A", "Electronică", "Q3,Q4", "N-MOSFET logic-level", "30 V 5,8 A", "SOT-23", "AO3400A", "TME", 2, 0.5),
    ("A", "Electronică", "Q5", "N-MOSFET semnal", "60 V 0,3 A", "SOT-23", "2N7002", "TME", 1, 0.3),
    ("A", "Electronică", "U10", "Buffer triplu Schmitt, intrări 5 V tolerante", "74LVC3G17", "VSSOP-8", "SN74LVC3G17DCUR", "TME", 1, 2.5),
    ("A", "Electronică", "U12", "Buffer translatare 3,3→5 V", "74AHCT1G125", "SOT-23-5", "SN74AHCT1G125DBVR", "TME", 1, 1.5),
    ("A", "Electronică", "BZ1", "Buzzer pasiv magnetic", "5 V, 2,7 kHz, Ø12 mm", "THT", "CUI CEM-1203(42)", "TME / Optimus Digital", 1, 3),
    ("A", "Electronică", "LED1", "LED verde POWER", "verde", "0805", "LTST-C171GKT", "TME", 1, 0.3),
    ("A", "Electronică", "J1,J4", "Bornă PCB cu șurub 2 poli", "5,08 mm", "THT", "Phoenix MKDS 1,5/2-5,08 (sau echiv.)", "TME / Conexelectronic", 2, 2.5),
    ("A", "Electronică", "J2,J7,J12", "Conector JST XH 4 poli (soclu + mufă + pini)", "2,5 mm", "THT", "B4B-XH-A + XHP-4", "TME / Optimus Digital", 3, 1.2),
    ("A", "Electronică", "J5,J6,J8,J10,J11", "Conector JST XH 3 poli (soclu + mufă + pini)", "2,5 mm", "THT", "B3B-XH-A + XHP-3", "TME / Optimus Digital", 5, 1.0),
    ("A", "Electronică", "J9", "Conector JST XH 6 poli", "2,5 mm", "THT", "B6B-XH-A + XHP-6", "TME", 1, 1.5),
    ("A", "Electronică", "—", "Barete mamă pentru devkit și driver", "2×22 + 2×8 (+1×2 DIAG)", "2,54 mm", "generic", "Optimus Digital", 1, 6),
    ("A", "Electronică", "PCB", "Placă PCB 2 straturi, 1,6 mm, 1 oz", "≈ 120×90 mm", "—", "JLCPCB / PCBWay (lot 5–10 buc.)", "online", 1, 18),
    ("A", "Electronică", "PCBA", "Asamblare SMD la fabricant + test (cost / placă la 50 buc.)", "—", "—", "JLCPCB PCBA", "online", 1, 45),
    # ---------------- siguranță & comenzi ----------------
    ("D", "Siguranță", "K1", "Releu 24 V DC, 2 contacte (NO) + soclu", "8 A", "plug-in", "Finder 40.52.9.024.0000 + 95.85.3", "TME / Conexelectronic", 1, 45),
    ("P", "Siguranță", "K1", "Releu de siguranță cu contacte ghidate forțat", "24 V DC, 2NO+2NC", "PCB", "Omron G7SA-2A2B DC24", "TME", 1, 140),
    ("D", "Siguranță", "S1", "Buton E-STOP ciupercă 40 mm, cu reținere, 1NC, în carcasă", "22 mm", "panou", "LAY37-11ZS / XB2-ES542 + cutie", "AliExpress / Conexelectronic", 1, 35),
    ("P", "Siguranță", "S1", "Buton E-STOP (EN ISO 13850), carcasă galbenă, 2NC", "22 mm", "panou", "Eaton M22-PVT + M22-K02 + M22-I1-Y", "TME", 1, 160),
    ("D", "Comenzi", "S2", "Buton CONFIRM iluminat NO, LED 24 V verde", "22 mm", "panou", "LA38-11D / XB2-EW3361", "AliExpress / Conexelectronic", 1, 18),
    ("P", "Comenzi", "S2", "Buton CONFIRM iluminat NO, LED 24 V verde", "22 mm", "panou", "Schneider XB5AW33B5", "TME", 1, 95),
    ("A", "Comenzi", "—", "Cutie pupitru (E-STOP + CONFIRM), 2 găuri 22 mm", "IP65", "—", "Gainta / generic 2 posturi", "TME / Conexelectronic", 1, 30),
    ("A", "Indicare", "LED-uri", "Bandă/placă WS2812B, 3 LED", "5 V", "—", "WS2812B 3 px", "Optimus Digital", 1, 6),
    # ---------------- senzori ----------------
    ("D", "Senzori", "B1", "Senzor inductiv M12 NPN NO, 4 mm, 10–30 V (HOME)", "Sn 4 mm", "M12", "LJ12A3-4-Z/BX", "AliExpress / Optimus Digital", 1, 18),
    ("P", "Senzori", "B1", "Senzor inductiv M12 NPN NO, conector M12 (HOME)", "Sn 4 mm, repetabilitate ≤ 0,01 mm", "M12", "Omron E2B-M12KS04-M1-C1 + cablu M12", "TME", 1, 160),
    ("A", "Senzori", "B2", "Microîntrerupător cu rolă (LIMITĂ capăt), folosit pe NC", "5 A", "—", "Omron V-156-1C25", "TME", 1, 12),
    # ---------------- alimentare & cabluri ----------------
    ("A", "Alimentare", "PS1", "Sursă externă 24 V 2,5 A, SELV, CE, cablu IEC", "60 W", "desktop", "Mean Well GST60A24-P1J", "TME", 1, 125),
    ("A", "Alimentare", "J1b", "Mufă panou DC 5,5/2,5 (pentru sursa desktop)", "5 A", "panou", "Lumberg 1613 14", "TME", 1, 8),
    ("A", "Cabluri", "—", "Cablu motor ecranat 4×0,35 mm² (2 m) + mufă GX16-4", "—", "—", "LiYCY 4×0,34 + GX16-4", "TME / Conexelectronic", 1, 30),
    ("A", "Cabluri", "—", "Cablu senzori 3×0,25 mm² (3 m), cablu pupitru 6×0,25 (2 m)", "—", "—", "LiYY", "TME", 1, 25),
    ("A", "Carcasă", "—", "Cutie electronică ABS IP54 ≈ 160×110×70 + presetupe M16 (×5)", "IP54", "—", "Gainta G2108 / Kradex Z74", "TME", 1, 55),
    ("A", "Carcasă", "—", "Consumabile: papuci, tub termo, coliere, distanțiere M3", "—", "—", "—", "—", 1, 20),
    # ---------------- mecanică ----------------
    ("A", "Motor", "M1", "Motor NEMA 17, 0,59 Nm, 2,0 A, ax 5 mm", "48 mm", "NEMA 17", "17HS19-2004S1", "StepperOnline / Bitmi", 1, 65),
    ("A", "Mecanică", "—", "Profil aluminiu V-slot 2060, debitat 2200 mm", "6063-T5", "—", "V-slot 20×60", "Bitmi / AliExpress / ITEM local", 1, 140),
    ("A", "Mecanică", "—", "Placă sanie (gantry plate 20-80) + 4 roți V POM cu 625ZZ + distanțiere (2 excentrice)", "—", "—", "V-slot gantry kit", "Bitmi / AliExpress", 1, 75),
    ("A", "Mecanică", "—", "Curea GT2 10 mm cu inserție OȚEL, 5 m (necesar ≈ 4,6 m)", "pas 2 mm", "—", "GT2-10 steel core", "AliExpress / Bitmi", 5, 9),
    ("A", "Mecanică", "—", "Fulie GT2 20T, lățime curea 10 mm, alezaj 5 mm, 2 șuruburi", "Ø primitiv 12,73", "—", "GT2-20T-10-5", "AliExpress / Bitmi", 1, 15),
    ("A", "Mecanică", "—", "Rolă de întoarcere GT2 20T CU DINȚI, 10 mm, alezaj 5 mm, rulmenți", "—", "—", "GT2-20T idler 10 mm", "AliExpress / Bitmi", 1, 15),
    ("A", "Mecanică", "—", "Placă motor NEMA 17 pentru 2060 + placă capăt rolă cu tensionare (Al 5 mm)", "—", "—", "debitare laser / CNC", "atelier local", 1, 70),
    ("A", "Mecanică", "—", "Cleme curea pe sanie (2 buc.)", "10 mm", "—", "belt clamp GT2-10", "AliExpress / print 3D", 1, 10),
    ("A", "Mecanică", "—", "Ansamblu flip-stop: cornier Al 40×40×4, ax Ø6 inox, pastilă de contact, șurub reglaj M6×0,75", "—", "—", "execuție proprie", "atelier local", 1, 45),
    ("A", "Mecanică", "—", "Țintă oțel pentru senzorul HOME + suport senzor M12", "—", "—", "—", "atelier local", 1, 10),
    ("A", "Mecanică", "—", "Capac anti-praf curea: profil U PVC/Al 2,2 m + perie etanșare 2×2,2 m", "—", "—", "—", "Dedeman / AliExpress", 1, 70),
    ("A", "Mecanică", "—", "Prindere pe masă/suport: 4 colțare 2060, piulițe T M5 ×30, șuruburi M5", "—", "—", "—", "Bitmi / AliExpress", 1, 40),
    ("A", "Mecanică", "—", "Tampoane de capăt cauciuc (2), riglă autoadezivă 2 m (vizual)", "—", "—", "—", "Dedeman / AliExpress", 1, 25),
    ("A", "Documente", "—", "Etichete avertizare (prindere mâini, tensiune), plăcuță marcaj, manual tipărit", "—", "—", "—", "tipografie", 1, 15),
    # ---------------- opționale ----------------
    ("O", "Opțional", "ENC", "Riglă magnetică DRO 5 µm, cap citire TTL A/B 5 V + bandă 2,2 m", "5 µm/impuls x4", "—", "Ditron / Sino magnetic scale TTL", "AliExpress", 1, 420),
    ("O", "Opțional", "ENC-alt", "Alternativă: senzor AS5311 (placă adaptor) + bandă magnetică 2 mm/pereche poli 2,2 m", "1,953 µm/numărare", "—", "ams AS5311-TS_EK_AB + MS10-20", "TME / Mouser", 1, 520),
    ("O", "Opțional", "—", "Lanț portcablu 10×15 mm, 1,2 m (doar cu encoder)", "—", "—", "—", "AliExpress", 1, 30),
    ("O", "Opțional", "INT-A", "Releu de curent cu miez deschis autoalimentat, ieșire contact NO + adaptor „line splitter” certificat", "1–50 A", "—", "Senva C-2320 / CR Magnetics CR9321 + splitter", "online", 1, 260),
    ("O", "Opțional", "INT-B", "Releu interfață 230 V AC pe șină DIN + cutie, montaj de electrician autorizat", "6 kV izolație", "DIN", "Finder 38.51.0.240.0060 + 93.01", "TME / Conexelectronic", 1, 85),
    ("O", "Opțional", "B3", "Sondă temperatură DS18B20 (compensare termică)", "—", "—", "DS18B20 capsulat", "Optimus Digital", 1, 10),
    ("O", "Opțional", "DISP", "Display tactil I²C/SPI (alternativă la telefon) – vezi app", "—", "—", "ex. 2,8\" / OLED 1,3\"", "Optimus Digital", 1, 60),
]

COLS = ["Varianta", "Categorie", "Ref", "Descriere", "Valoare", "Capsula", "Cod_exemplu", "Furnizor_RO", "Cant", "Pret_unitar_lei", "Total_lei"]


def main():
    with open(os.path.join(HW, "BOM.csv"), "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(COLS)
        for r in ROWS:
            w.writerow(list(r) + [round(r[8] * r[9], 2)])
    tot = {"A": 0, "D": 0, "P": 0, "O": 0}
    cat = {}
    for r in ROWS:
        t = r[8] * r[9]
        tot[r[0]] += t
        key = (r[0], r[1])
        cat[key] = cat.get(key, 0) + t
    diy = tot["A"] + tot["D"]
    prod = tot["A"] + tot["P"]
    print(f"Comun {tot['A']:.0f}  DIY {diy:.0f}  Produs (materiale) {prod:.0f}  Opționale {tot['O']:.0f}")
    by_cat = {}
    for (v, c), t in cat.items():
        by_cat.setdefault(c, {"A": 0, "D": 0, "P": 0, "O": 0})[v] += t
    lines = ["| Categorie | Kit DIY (lei) | Produs asamblat – materiale (lei) |", "|---|---:|---:|"]
    for c, d in by_cat.items():
        if c == "Opțional":
            continue
        lines.append(f"| {c} | {d['A'] + d['D']:.0f} | {d['A'] + d['P']:.0f} |")
    lines.append(f"| **TOTAL materiale** | **{diy:.0f}** | **{prod:.0f}** |")
    opt_total = tot["O"]
    tl = ["| V | Ref | Descriere | Valoare | Cod exemplu | Furnizor | Cant | Preț | Total |", "|---|---|---|---|---|---|---:|---:|---:|"]
    for r in ROWS:
        tl.append(f"| {r[0]} | {r[2]} | {r[3]} | {r[4]} | {r[6]} | {r[7]} | {r[8]} | {r[9]:g} | {r[8]*r[9]:.2f} |")

    # ---------------- model de cost ----------------
    VAT = 1.21          # TVA standard România din 01.08.2025
    VOL = 0.80          # reducere estimată la achiziție în lot de 50 buc.
    def cost(mat, labour_h, pack, cert, ship, warranty_pct):
        m = mat / VAT * VOL
        lab = labour_h * 70
        base = m + lab + pack + cert + ship
        return m, lab, base * (1 + warranty_pct)
    m_d, l_d, c_d = cost(diy, 1.0, 45, 60, 0, 0.03)
    m_p, l_p, c_p = cost(prod, 4.0, 70, 125, 60, 0.05)
    pr_d = 2290
    pr_p = 4490
    net_d = pr_d / VAT
    net_p = pr_p / VAT
    fee = 0.08  # comisioane plată / marketplace
    marg_d = (net_d * (1 - fee) - c_d) / net_d * 100
    marg_p = (net_p * (1 - fee) - c_p) / net_p * 100

    md = f"""# BOM — Opritor Digital, rev. hardware A

> Fișier generat de `tools/gen_bom.py` (sursa: lista `ROWS`). Nu editați manual tabelele — modificați scriptul și rulați `python3 hardware/tools/gen_bom.py`.
> Varianta CSV pentru import în foi de calcul: [`BOM.csv`](BOM.csv).

**Prețurile sunt ESTIMĂRI orientative** (lei, cu TVA, decembrie 2026, cantități de 1–10 buc.). Verificați la furnizori înainte de comandă.
Coloana **V**: `A` = în ambele variante, `D` = doar kit DIY, `P` = doar produs asamblat, `O` = opțional (nu intră în total).

Furnizori sugerați (România): **TME** (tme.eu/ro – componente de marcă, livrare 1–2 zile), **Optimus Digital** (module, ESP32, conectori),
**Conexelectronic** (București – componente, butoane, relee), **Bitmi** (V-slot, curele, fulii), **AliExpress** (profile, roți, curele – 2–4 săpt.),
**Dedeman** (perie, profile PVC), atelier local de debitare laser/CNC (plăci aluminiu 5 mm).

## 1. Totaluri pe categorii

| Categorie | Kit DIY (lei) | Produs asamblat – materiale (lei) |
|---|---:|---:|
""" + "\n".join(lines[2:]) + f"""

Opționale (fiecare se adaugă separat): encoder magnetic 420–520 lei, interlock pânză 85–260 lei, DS18B20 10 lei, display 60 lei.

### Ce diferă între variante
| Element | Kit DIY | Produs asamblat |
|---|---|---|
| Releu E-STOP K1 | Finder 40.52 (releu industrial) | **Omron G7SA** – contacte ghidate forțat (EN 61810-3), necesar pentru evaluarea funcției de siguranță |
| Buton E-STOP | generic 22 mm, 1NC | Eaton M22 conform EN ISO 13850, 2NC, carcasă galbenă |
| Senzor HOME | LJ12A3-4-Z/BX (repetabilitate ≈ 0,04 mm) | Omron E2B (repetabilitate ≤ 0,01 mm), conector M12 |
| Buton CONFIRM | generic LA38 | Schneider XB5 |
| Placa OD-CTRL | asamblată SMD (PCBA) și testată, livrată în kit | idem, montată în cutie, cablată, calibrată |

## 2. Model de cost și preț de vânzare sugerat (lot 50 buc.)

| Element | Kit DIY | Produs asamblat |
|---|---:|---:|
| Materiale la preț de listă (cu TVA) | {diy:.0f} | {prod:.0f} |
| Materiale în lot, fără TVA (−20 % volum) | {m_d:.0f} | {m_p:.0f} |
| Manoperă (70 lei/h: kitting 1 h / montaj+calibrare+test 4 h) | {l_d:.0f} | {l_p:.0f} |
| Ambalaj | 45 | 70 |
| Amortizare certificare / încercări EMC / documentație | 60 | 125 |
| Transport inclus | 0 | 60 |
| Rezervă garanție (3 % / 5 %) | inclusă | inclusă |
| **Cost de producție estimat (fără TVA)** | **{c_d:.0f}** | **{c_p:.0f}** |
| **Preț de vânzare sugerat (cu TVA 21 %)** | **{pr_d} lei** | **{pr_p} lei** |
| Preț fără TVA | {net_d:.0f} | {net_p:.0f} |
| Marjă brută după comisioane 8 % | {marg_d:.0f} % | {marg_p:.0f} % |

Poziționare: opritoarele automate industriale (TigerStop, Razorgage etc.) costă de 5–15 ori mai mult; opritoarele manuale cu riglă
digitală costă 800–2.000 lei dar nu poziționează singure. Prețul recomandat lasă loc pentru reduceri de lansare (−10 %) și reselleri (−20 %).
Funcțiile „Pro” (licență în firmware: liste de debitare nelimitate, optimizare, export) pot fi vândute separat (ex. 199–299 lei).

## 3. Listă completă

""" + "\n".join(tl) + """

## 4. Note de achiziție

1. **Fulia motor: alezaj 5 mm** (axul NEMA 17 are Ø5 mm cu teșitură „D”); o fulie cu alezaj 8 mm NU se potrivește. Strângeți un șurub pe teșitură, celălalt la 90°, cu Loctite 243.
2. **Rola de întoarcere**: curea înfășurată 180° cu dinții spre rolă ⇒ folosiți rolă **cu dinți** 20T (aceeași rază primitivă ca fulia ⇒ curele paralele cu profilul). O rolă fără dinți se folosește doar pe spatele curelei.
3. **Curea**: verificați să fie cu inserție de OȚEL (nu fibră de sticlă) și lățime 10 mm; necesar ≈ 4,6 m pentru profil 2200 mm (se cumpără 5 m).
4. Profilul V-slot 2060: cereți debitare la 2200 ± 0,5 mm cu capete perpendiculare (plăcile de capăt se prind frontal).
5. Driverul TMC2209: alegeți module cu pinul **PDN_UART** accesibil (BTT v1.3, FYSETC v3.1). La unele module EN are pull-down intern (driver mereu activ) — verificați cu ohmmetrul (vezi `CABLARE.md` §4).
6. Sursa de alimentare trebuie să fie **SELV, cu marcaj CE**, iar pe varianta DIY nu se cablează niciodată 230 V pe placa OD-CTRL.
"""
    open(os.path.join(HW, "BOM.md"), "w", encoding="utf-8").write(md)


if __name__ == "__main__":
    main()
