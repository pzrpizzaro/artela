#!/usr/bin/env python3
"""Generează hardware/BOM.csv și hardware/BOM.md (lista de componente, cu totaluri și prețuri sugerate).

Prețuri: ESTIMĂRI orientative în lei (RON) cu TVA, decembrie 2026, cantități mici (1–10 buc.).
Varianta: A = ambele variante, D = doar kit DIY, P = doar produs asamblat, O = opțional (nu intră în total).
Lista principală (BOM.csv) este pentru șina de referință 2000 mm; variantele 1000/1500/3000 se calculează cu rows(stroke).
Firele individuale din cutie se citesc din hardware/lista-fire.csv (generat de tools/gen_cablare.py) — rulați întâi gen_cablare.py.
"""
import csv
import math
import os

HW = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

G_EL = "Electronică control"
G_SF = "Siguranță, comenzi & senzori"
G_HMI = "Display HMI"
G_MOT = "Motor & transmisie"
G_MEC = "Mecanică & montaj universal"
G_CAB = "Cabluri & conectori"
G_BOX = "Carcase & documente"
G_OPT = "Opțional"
GROUPS = [G_EL, G_SF, G_HMI, G_MOT, G_MEC, G_CAB, G_BOX]
GROUP_DESC = {
    G_EL: "ESP32-S3-DevKitC, TMC2209, sursă 24 V; kit DIY: module pe șină DIN (placă borne, PA1, buck, 4× optocuplor, 2× MOSFET, RS485, cleme); "
          "produs: placa OD-CTRL (PCB: de proiectat (KiCad) — etapa următoare)",
    G_SF: "E-STOP + releu K1, buton CONFIRM iluminat, senzor HOME M12, limitator capăt, LED-uri stare",
    G_HMI: "Waveshare ESP32-S3-Touch-LCD-4.3 (4,3\" 800×480 tactil), carcasă, braț articulat, alimentare 5 V",
    G_MOT: "NEMA 17 0,59 Nm, curea GT2 10 mm oțel, fulie + rolă 20T, plăci capăt, cleme curea",
    G_MEC: "profil V-slot 2060, sanie cu 4 roți V, flip-stop reversibil, capac praf, kit montaj universal (bride, picioare, tălpi, grindă)",
    G_CAB: "cablu motor ecranat + GX16, cablu senzori/pupitru, cablu HMI ecranat, fire interne, papuci, marcaje fire",
    G_BOX: "cutie electronică (DIY: IP65 cu placă de montaj, produs: IP54), cutie pupitru, consumabile, etichete, manual tipărit",
}

STROKES = (1000, 1500, 2000, 3000)
REF_STROKE = 2000


def geom(stroke):
    prof = stroke + 200                       # mm profil total
    segs = 1 if stroke <= 2000 else 2         # 3000 = 2 × 1600 îmbinat
    belt = (2 * (prof + 36) + math.pi * 12.73 - 60 + 80) / 1000
    belt_buy = math.ceil(belt)
    legs = math.ceil(prof / 1200)             # picioare reglabile (pe lângă bridele de la fierăstrău)
    return prof, segs, belt, belt_buy, legs


def wire_rows(fname="lista-fire.csv", var="P"):
    """Fire individuale (doar Tip = fir), grupate pe secțiune; se cumpără câte 0,5 m din fiecare culoare.
    P: lista-fire.csv (placa OD-CTRL, gen_cablare.py); D: lista-fire-module.csv (kit din module, gen_cablare_module.py)."""
    path = os.path.join(HW, fname)
    if not os.path.exists(path):
        return []
    tot = {}
    for r in csv.DictReader(open(path, encoding="utf-8")):
        if r.get("Tip", "") != "fir":
            continue
        col = "negru" if r["Culoare"] == "tresă" else r["Culoare"]
        tot.setdefault(r["Sectiune_mm2"], {}).setdefault(col, []).append(r["Fir"])
    price = {"0.25": 1.0, "0.34": 1.2, "0.5": 1.5, "0.75": 2.0}
    rows = []
    for sec in sorted(tot, key=float):
        cols = tot[sec]
        desc = ", ".join(f"{c} ({' '.join(ids)})" for c, ids in sorted(cols.items()))
        rows.append((var, G_CAB, "—", f"Fir liţat {sec.replace('.', ',')} mm², 0,5 m din fiecare culoare: {desc}",
                     f"{sec.replace('.', ',')} mm²", "—", "H05V-K / LiY", "Dedeman / Conexelectronic / TME", 0.5 * len(cols), price.get(sec, 1.5)))
    return rows


def rows(stroke=REF_STROKE):
    prof, segs, belt, belt_buy, legs = geom(stroke)
    pm = prof / 1000
    pmt = f"{pm:.1f}".replace(".", ",")
    seg_txt = f"{prof} mm" if segs == 1 else f"2 × {prof // 2} mm (îmbinat)"
    R = [
        # ---------------- placa OD-CTRL ----------------
        ("A", G_EL, "U4", "Placă dezvoltare ESP32-S3", "DevKitC-1 N8R8", "modul", "ESP32-S3-DevKitC-1-N8R8", "Optimus Digital / TME / AliExpress", 1, 75),
        ("A", G_EL, "U3", "Driver motor pas cu pas, UART", "TMC2209 v1.3, R_sense 0,11 Ω", "StepStick", "BTT TMC2209 V1.3", "AliExpress / Bitmi", 1, 35),
        ("A", G_EL, "U1", "Regulator buck 5 V 3 A", "LM2596S-5.0", "TO-263-5", "LM2596S-5.0/NOPB", "TME", 1, 9),
        ("A", G_EL, "L1", "Inductor de putere", "33 µH, 3 A", "SMD 12×12", "Bourns SRR1260-330M", "TME", 1, 6),
        ("A", G_EL, "D2", "Diodă Schottky", "40 V 3 A", "SMA", "SS34", "TME", 1, 0.6),
        ("A", G_EL, "Q1", "P-MOSFET protecție polaritate", "-40 V, -50 A", "TO-252", "AOD4185", "TME", 1, 3),
        ("A", G_EL, "DZ1", "Diodă Zener", "12 V", "SOD-123", "BZT52C12", "TME", 1, 0.3),
        ("A", G_EL, "D1", "TVS unidirecțional", "28 V, 600 W", "SMB", "SMBJ28A", "TME", 1, 1.5),
        ("A", G_EL, "F1", "Siguranță lentă + suport PCB", "T 3,15 A 250 V", "5×20", "Littelfuse 0215003.15 + suport", "TME / Conexelectronic", 1, 6),
        ("A", G_EL, "F2", "Siguranță resetabilă PTC", "0,3 A hold", "1812", "MF-MSMF030-2", "TME", 1, 1.2),
        ("A", G_EL, "F3", "Siguranță resetabilă PTC", "0,1 A hold", "1812", "MF-MSMF010-2", "TME", 1, 1.2),
        ("A", G_EL, "F4", "Siguranță resetabilă PTC", "0,2 A hold", "1812", "MF-MSMF020-2", "TME", 1, 1.2),
        ("A", G_EL, "F5", "Siguranță resetabilă PTC (ieșire +5V spre display)", "1,1 A hold / 2,2 A trip", "1812", "Littelfuse 1812L110/16DR", "TME", 1, 2),
        ("A", G_EL, "C1,C12", "Condensator electrolitic low-ESR", "470 µF 35 V", "Ø10 mm", "Panasonic EEU-FR1V471", "TME", 2, 2.5),
        ("A", G_EL, "C13", "Condensator electrolitic low-ESR", "100 µF 35 V", "Ø6,3 mm", "Panasonic EEU-FR1V101", "TME", 1, 1.2),
        ("A", G_EL, "C3", "Condensator electrolitic", "100 µF 50 V", "Ø8 mm", "EEU-FR1H101", "TME", 1, 1.5),
        ("A", G_EL, "C4", "Condensator electrolitic low-ESR", "220 µF 10 V", "Ø6,3 mm", "EEU-FR1A221", "TME", 1, 1.0),
        ("A", G_EL, "C2,C8,C14,C60,+decuplare", "Condensator ceramic X7R", "100 nF 50 V", "0805", "CL21B104KBCNNNC", "TME", 11, 0.15),
        ("A", G_EL, "C11,C20,C23,C26", "Condensator ceramic X7R", "10 nF 50 V", "0805", "CL21B103KBANNNC", "TME", 4, 0.15),
        ("A", G_EL, "C40–C42", "Condensator ceramic C0G", "100 pF 50 V", "0805", "CL21C101JBANNNC", "TME", 3, 0.15),
        ("A", G_EL, "R5,R6,R20,R23,R26", "Rezistor 0,25 W", "4,7 kΩ 1 %", "1206", "RC1206FR-074K7L", "TME", 5, 0.1),
        ("A", G_EL, "R4,R7,R13,R21,R24,R27,R60", "Rezistor", "10 kΩ 1 %", "0805", "RC0805FR-0710KL", "TME", 7, 0.08),
        ("A", G_EL, "R3,R9,R15,R30,R49", "Rezistor", "100 kΩ 1 %", "0805", "RC0805FR-07100KL", "TME", 5, 0.08),
        ("A", G_EL, "R12,R22,R25,R28,R40–R42", "Rezistor", "1 kΩ 1 %", "0805", "RC0805FR-071KL", "TME", 7, 0.08),
        ("A", G_EL, "R43,R44,R46–R48,R51", "Rezistor pull-up", "4,7 kΩ 1 %", "0805", "RC0805FR-074K7L", "TME", 6, 0.08),
        ("A", G_EL, "R14,R29,R50", "Rezistor gate", "100 Ω", "0805", "RC0805FR-07100RL", "TME", 3, 0.08),
        ("A", G_EL, "R45", "Rezistor serie date LED", "330 Ω", "0805", "RC0805FR-07330RL", "TME", 1, 0.08),
        ("A", G_EL, "R2", "Rezistor gate Q1", "47 kΩ", "0805", "RC0805FR-0747KL", "TME", 1, 0.08),
        ("A", G_EL, "R61,R62", "Rezistor polarizare RS485", "680 Ω 1 %", "0805", "RC0805FR-07680RL", "TME", 2, 0.08),
        ("A", G_EL, "R63", "Rezistor terminare RS485", "120 Ω 1 %", "0805", "RC0805FR-07120RL", "TME", 1, 0.08),
        ("A", G_EL, "JP1", "Jumper terminare 120 Ω (baretă 2p 2,54 + jumper)", "—", "THT", "generic", "Optimus Digital", 1, 1),
        ("A", G_EL, "U13", "Transceiver RS485 half-duplex 3,3 V", "SP3485 / MAX3485", "SOIC-8", "SP3485EN-L/TR", "TME", 1, 6),
        ("A", G_EL, "D60", "Protecție TVS linii RS485", "SM712 (−7/+12 V)", "SOT-23", "SM712-02HTG", "TME", 1, 2),
        ("A", G_EL, "U5–U8", "Optocuplor", "PC817C (CTR 200–400 %)", "DIP-4 / SMD-4", "Sharp PC817X3NSZ9F", "TME / Conexelectronic", 4, 0.8),
        ("A", G_EL, "D6,D20,D23,D26", "Diodă semnal", "1N4148W", "SOD-123", "1N4148W", "TME", 4, 0.15),
        ("A", G_EL, "D4", "Diodă redresoare (flyback releu)", "1N4007", "DO-41 / SMA", "1N4007 / M7", "TME", 1, 0.2),
        ("A", G_EL, "D5", "Diodă Schottky alimentare devkit", "40 V 1 A", "SMA", "SS14", "TME", 1, 0.4),
        ("A", G_EL, "D40–D42", "Protecție ESD linii encoder", "5 V", "SOD-323", "PESD5V0S1BL", "TME", 3, 0.6),
        ("A", G_EL, "Q3,Q4", "N-MOSFET logic-level", "30 V 5,8 A", "SOT-23", "AO3400A", "TME", 2, 0.5),
        ("A", G_EL, "Q5", "N-MOSFET semnal", "60 V 0,3 A", "SOT-23", "2N7002", "TME", 1, 0.3),
        ("A", G_EL, "U10", "Buffer triplu Schmitt, intrări 5 V tolerante", "74LVC3G17", "VSSOP-8", "SN74LVC3G17DCUR", "TME", 1, 2.5),
        ("A", G_EL, "U12", "Buffer translatare 3,3→5 V", "74AHCT1G125", "SOT-23-5", "SN74AHCT1G125DBVR", "TME", 1, 1.5),
        ("A", G_EL, "BZ1", "Buzzer pasiv magnetic (pe placă)", "5 V, 2,7 kHz, Ø12 mm", "THT", "CUI CEM-1203(42)", "TME / Optimus Digital", 1, 3),
        ("A", G_EL, "LED1", "LED verde POWER", "verde", "0805", "LTST-C171GKT", "TME", 1, 0.3),
        ("A", G_EL, "J1,J4", "Bornă PCB cu șurub 2 poli", "5,08 mm", "THT", "Phoenix MKDS 1,5/2-5,08 (sau echiv.)", "TME / Conexelectronic", 2, 2.5),
        ("A", G_EL, "J13", "Bornă PCB 5 poli cu mufă detașabilă (HMI: +5V, GND, SH, A, B)", "3,5 mm", "THT", "Phoenix MC 1,5/5-G-3,5 + MC 1,5/5-ST-3,5", "TME", 1, 8),
        ("A", G_EL, "J2,J7,J12", "Conector JST XH 4 poli (soclu + mufă + pini)", "2,5 mm", "THT", "B4B-XH-A + XHP-4", "TME / Optimus Digital", 3, 1.2),
        ("A", G_EL, "J5,J6,J10,J11", "Conector JST XH 3 poli (soclu + mufă + pini)", "2,5 mm", "THT", "B3B-XH-A + XHP-3", "TME / Optimus Digital", 4, 1.0),
        ("A", G_EL, "J9", "Conector JST XH 6 poli", "2,5 mm", "THT", "B6B-XH-A + XHP-6", "TME", 1, 1.5),
        ("A", G_EL, "—", "Barete mamă pentru devkit și driver", "2×22 + 2×8 (+1×2 DIAG)", "2,54 mm", "generic", "Optimus Digital", 1, 6),
        ("A", G_EL, "PCB", "Placă PCB OD-CTRL 2 straturi, 1,6 mm, 1 oz — PCB: de proiectat (KiCad) — etapa următoare", "≈ 120×100 mm", "—", "JLCPCB / PCBWay (lot 5–10 buc.)", "online", 1, 20),
        ("A", G_EL, "PCBA", "Asamblare SMD la fabricant + test (cost / placă la 50 buc.)", "—", "—", "JLCPCB PCBA", "online", 1, 48),
        ("A", G_EL, "PS1", "Sursă externă 24 V 2,5 A, SELV, CE, cablu IEC (se conectează doar în priză)", "60 W", "desktop", "Mean Well GST60A24-P1J", "TME", 1, 125),
    ]
    # componentele plăcii OD-CTRL intră doar în produsul asamblat; devkit-ul, driverul și sursa sunt comune
    R = [(("P",) + r[1:]) if (r[0] == "A" and r[2] not in ("U4", "U3", "PS1")) else r for r in R]
    R += [
        # ---------------- kit DIY: module pe placă de montaj (CABLARE-MODULE.md) ----------------
        ("D", G_EL, "BK1", "Placă de borne cu șurub pentru ESP32-S3-DevKitC-1 (44 pini, cu găuri de fixare)", "2,54 / 3,5 mm", "modul", "ESP32-S3 DevKitC terminal adapter", "AliExpress / Optimus Digital", 1, 25),
        ("D", G_EL, "PA1", "Placă-adaptor driver (construită de client): cablaj de test 5×7 cm, 2 barete mamă 1×8, 5 borne KF301-3P + 3 KF301-2P 5 mm, 4 borne 3,5 mm", "—", "THT", "perfboard 5×7 + KF301", "Optimus Digital", 1, 18),
        ("D", G_EL, "PA1-C", "Electrolitic VM pe PA1", "100 µF 50 V", "Ø8 mm", "EEU-FR1H101", "TME / Optimus Digital", 1, 1.5),
        ("D", G_EL, "PA1-R", "Rezistoare PA1: 10 kΩ (EN pull-up, divizor), 1 kΩ (UART), 100 kΩ (DIAG, divizor) + 100 nF", "THT 0,25 W", "THT", "kit rezistoare", "Optimus Digital", 1, 3),
        ("D", G_EL, "U1", "Modul buck LM2596 reglabil, reglat la 5,10 V", "3 A", "modul", "LM2596 DC-DC module", "Optimus Digital / Bitmi", 1, 12),
        ("D", G_EL, "OPT1", "Modul optocuplor 4 canale PC817, intrare 24 V (3,6–30 V), ieșire 3,3 V", "4 canale", "modul", "PC817 4-ch optocoupler isolation board", "AliExpress / Bitmi", 1, 15),
        ("D", G_EL, "Q1,Q2", "Modul MOSFET D4184 (AOD4184A), comandă 3,3 V (LED CONFIRM, buzzer)", "15 A", "modul", "D4184 MOSFET trigger module", "Optimus Digital / AliExpress", 2, 6),
        ("D", G_EL, "RS1", "Modul TTL ↔ RS485 3,3 V cu direcție automată (VCC, TXD, RXD, GND / A+, B−)", "3,3 V", "modul", "XY-017 / „auto direction” RS485", "AliExpress / Optimus Digital", 1, 12),
        ("D", G_EL, "BZ1", "Buzzer ACTIV 5 V (sună la tensiune continuă)", "5 V", "Ø12 mm", "buzzer activ 5 V", "Optimus Digital", 1, 3),
        ("D", G_EL, "D1", "Diodă Schottky în firul +5 V al LED-urilor WS2812 (nivel logic 3,3 V)", "1N5819", "DO-41", "1N5819", "Optimus Digital", 1, 0.5),
        ("D", G_EL, "X1", "Cleme DIN 2,5 mm² (21 buc.) + 2 capete + 4 punți pieptene + etichete grupe", "2,5 mm²", "DIN", "Phoenix UT 2,5 / Wago 2002 sau generic", "TME / Dedeman", 1, 65),
        ("D", G_EL, "X3", "Conector WAGO 221-413 (distribuție 3,3 V)", "3 poli", "—", "WAGO 221-413", "Dedeman", 1, 3),
        ("D", G_EL, "F1,F2", "Portsiguranță DIN 5×20 + siguranțe T 3,15 A (F1) și F 1 A (F2), câte 2 buc.", "5×20", "DIN", "generic DIN 5×20", "TME / Conexelectronic", 2, 14),
        ("D", G_EL, "—", "Șină DIN 35 mm 30 cm + placă de montaj (Al 2 mm / FR4 / placaj 6 mm) 260×200 mm, distanțiere M3×10 (20 buc.)", "—", "—", "—", "Dedeman / TME", 1, 35),
        ("D", G_CAB, "—", "Mufe Dupont mamă + carcase 1 pin (set 40 buc.) + clește sertizare (sau lipire directă)", "2,54 mm", "—", "Dupont kit", "Optimus Digital", 1, 25),
        # ---------------- siguranță, comenzi, senzori ----------------
        ("D", G_SF, "K1", "Releu 24 V DC, 2 contacte comutatoare, montat pe soclu DIN", "5 A", "plug-in", "Omron MY2N-D2 DC24 + soclu PYF08A-E", "TME / Conexelectronic", 1, 45),
        ("P", G_SF, "K1", "Releu de siguranță cu contacte ghidate forțat", "24 V DC, 2NO+2NC", "PCB", "Omron G7SA-2A2B DC24", "TME", 1, 140),
        ("D", G_SF, "S1", "Buton E-STOP ciupercă 40 mm, cu reținere, 1NC", "22 mm", "panou", "LAY37-11ZS / XB2-ES542", "AliExpress / Conexelectronic", 1, 30),
        ("P", G_SF, "S1", "Buton E-STOP (EN ISO 13850), 2NC", "22 mm", "panou", "Eaton M22-PVT + M22-K02 + M22-I1-Y", "TME", 1, 160),
        ("D", G_SF, "S2", "Buton CONFIRM iluminat NO, LED 24 V verde", "22 mm", "panou", "LA38-11D / XB2-EW3361", "AliExpress / Conexelectronic", 1, 18),
        ("P", G_SF, "S2", "Buton CONFIRM iluminat NO, LED 24 V verde", "22 mm", "panou", "Schneider XB5AW33B5", "TME", 1, 95),
        ("A", G_SF, "LED-uri", "Bandă/placă WS2812B, 3 LED (în capacul cutiei)", "5 V", "—", "WS2812B 3 px", "Optimus Digital", 1, 6),
        ("D", G_SF, "B1", "Senzor inductiv M12 PNP NO, 4 mm, 10–30 V (HOME) — PNP obligatoriu pe kitul din module", "Sn 4 mm", "M12", "LJ12A3-4-Z/BY", "AliExpress / Optimus Digital", 1, 18),
        ("P", G_SF, "B1", "Senzor inductiv M12 NPN NO, conector M12 (HOME)", "Sn 4 mm, repetabilitate ≤ 0,01 mm", "M12", "Omron E2B-M12KS04-M1-C1 + cablu M12", "TME", 1, 160),
        ("A", G_SF, "B2", "Microîntrerupător cu rolă (LIMITĂ capăt), folosit pe NC", "5 A", "—", "Omron V-156-1C25", "TME", 1, 12),
        # ---------------- display HMI ----------------
        ("A", G_HMI, "HMI1", "Placă display Waveshare ESP32-S3-Touch-LCD-4.3 (4,3\" 800×480 IPS, touch capacitiv GT911, RS485 + CAN pe placă, ESP32-S3 N16R8)", "5 V, ≈ 0,5 A", "106×67,8 mm", "Waveshare ESP32-S3-Touch-LCD-4.3 (SKU 25948)", "eMAG.ro / Waveshare / TME", 1, 245),
        ("A", G_HMI, "—", "Carcasă display 4,3\" (print 3D PETG/ASA sau cutie ABS cu decupaj 96×56), garnitură, presetupă M12, șuruburi M2,5", "IP40 față", "—", "execuție proprie / Kradex", "atelier local / TME", 1, 45),
        ("A", G_HMI, "—", "Braț articulat cu clemă de masă (0–60 mm) și prindere VESA 75 / M6, lungime 300–400 mm", "—", "—", "suport tabletă / monitor mic", "eMAG / AliExpress / Dedeman", 1, 65),
        ("A", G_HMI, "—", "Cablu USB-C tată cu capete libere (pigtail) pentru intrarea 5 V a display-ului — vezi DISPLAY.md §4 (de verificat pe placa reală)", "2 × 0,5 mm²", "—", "USB-C pigtail 5 V", "Optimus Digital / AliExpress", 1, 12),
        # ---------------- motor și transmisie ----------------
        ("A", G_MOT, "M1", "Motor NEMA 17, 0,59 Nm, 2,0 A, ax 5 mm", "48 mm", "NEMA 17", "17HS19-2004S1", "StepperOnline / Bitmi", 1, 65),
        ("A", G_MOT, "—", f"Curea GT2 10 mm cu inserție OȚEL, {belt_buy} m (necesar ≈ {str(round(belt, 2)).replace('.', ',')} m)", "pas 2 mm", "—", "GT2-10 steel core", "AliExpress / Bitmi", belt_buy, 9),
        ("A", G_MOT, "—", "Fulie GT2 20T, lățime curea 10 mm, alezaj 5 mm, 2 șuruburi", "Ø primitiv 12,73", "—", "GT2-20T-10-5", "AliExpress / Bitmi", 1, 15),
        ("A", G_MOT, "—", "Rolă de întoarcere GT2 20T CU DINȚI, 10 mm, alezaj 5 mm, rulmenți", "—", "—", "GT2-20T idler 10 mm", "AliExpress / Bitmi", 1, 15),
        ("A", G_MOT, "—", "Placă motor NEMA 17 pentru 2060 + placă capăt rolă cu tensionare (Al 5 mm), găuri simetrice (montaj stânga/dreapta)", "—", "—", "debitare laser / CNC", "atelier local", 1, 70),
        ("A", G_MOT, "—", "Cleme curea pe sanie (2 buc.)", "10 mm", "—", "belt clamp GT2-10", "AliExpress / print 3D", 1, 10),
        # ---------------- mecanică și montaj universal ----------------
        ("A", G_MEC, "—", f"Profil aluminiu V-slot 2060, {seg_txt}", "6063-T5", "—", "V-slot 20×60", "Bitmi / AliExpress / ITEM local", 1, round(140 * prof / 2200)),
        ("A", G_MEC, "—", "Placă sanie (gantry plate 20-80) + 4 roți V POM cu 625ZZ + distanțiere (2 excentrice)", "—", "—", "V-slot gantry kit", "Bitmi / AliExpress", 1, 75),
        ("A", G_MEC, "—", "Flip-stop reversibil (st./dr.): cornier Al 40×40×4, ax Ø6 inox, bilă cu arc (2 poziții), paletă culisantă 0–150 mm, pastilă reglaj M6×0,75", "—", "—", "execuție proprie", "atelier local", 1, 55),
        ("A", G_MEC, "—", "Țintă oțel pentru senzorul HOME + suport senzor M12 cu fantă", "—", "—", "—", "atelier local", 1, 10),
        ("A", G_MEC, "—", f"Capac anti-praf curea: profil U PVC/Al {pmt} m + perie etanșare 2×{pmt} m", "—", "—", "—", "Dedeman / AliExpress", 1, round(70 * prof / 2200)),
        ("A", G_MEC, "—", "Fixare profil 2060 pe grinda suport: piulițe T M5, șuruburi M5×12, șaibe de calare 0,1/0,2/0,5 mm", "—", "—", "—", "Bitmi / AliExpress", 1, round(30 + 10 * pm)),
        ("A", G_MEC, "—", "Tampoane de capăt cauciuc (2), riglă autoadezivă (vizual)", "—", "—", "—", "Dedeman / AliExpress", 1, round(15 + 5 * pm)),
        ("A", G_MEC, "MU1", "Bridă universală de prindere pe masa/aripa fierăstrăului: cornier oțel 5 mm cu fante (±30 mm orizontal, ±20 mm vertical) + menghină M10 cu talpă rotativă (deschidere 10–60 mm)", "zincat", "—", "execuție proprie (debitare laser)", "atelier local / Dedeman (menghine)", 2, 60),
        ("A", G_MEC, "MU2", f"Grindă suport: țeavă rectangulară oțel 80×40×2 zincată, {pmt} m, cu găuri pentru piulițele T", "S235", "—", "țeavă 80×40×2", "Dedeman / depozit metalurgic", 1, round(25 * pm)),
        ("A", G_MEC, "MU3", "Picior telescopic reglabil 750–1000 mm: țeavă 40×40×2 în 50×50×2, bolț Ø8 (găuri la 25 mm), placă cap cu fante ±20 mm, talpă T 500 mm", "oțel vopsit", "—", "execuție proprie", "atelier local", legs, 95),
        ("A", G_MEC, "MU4", "Talpă de nivelare articulată M10×60, Ø50, anti-alunecare", "±20 mm reglaj fin", "—", "talpă nivelare M10", "Dedeman / Bitmi", 2 * legs, 12),
        ("A", G_MEC, "MU5", f"Masă de sprijin a piesei (prelungire): bandă PAL melaminat / MDF 18 mm × 200 mm × {pmt} m + cant", "—", "—", "debitare la magazin", "Dedeman / Hornbach", 1, round(20 * pm)),
    ]
    if segs > 1:
        R += [
            ("A", G_MEC, "MU6", "Kit îmbinare profil 2060 (3000 mm): 2 plăci laterale oțel 6×60×200 + placă inferioară 6×55×200, 4 știfturi Ø5, 12 șuruburi M5 + piulițe T", "—", "—", "execuție proprie", "atelier local", 1, 75),
            ("A", G_MEC, "MU7", "Bandă de alunecare PTFE autoadezivă 15 mm × 3,2 m (sprijin ramură retur curea)", "—", "—", "PTFE tape 0,25 mm", "AliExpress / TME", 1, 15),
        ]
    R += [
        # ---------------- cabluri și conectori ----------------
        ("A", G_CAB, "J1b", "Mufă panou DC 5,5/2,5 (intrare 24 V în cutie)", "5 A", "panou", "Lumberg 1613 14", "TME", 1, 8),
        ("A", G_CAB, "—", "Cablu motor ecranat 4×0,34 mm² (2 m) + mufă panou GX16-4 (tată + mamă)", "—", "—", "LiYCY 4×0,34 + GX16-4", "TME / Conexelectronic", 1, 30),
        ("A", G_CAB, "—", f"Cablu senzori 3×0,25 mm² ({3 if stroke <= 2000 else 4} m HOME + {str(round(pm + 0.5, 1)).replace('.', ',')} m LIMITĂ), cablu pupitru 6×0,25 (2 m)", "—", "—", "LiYY", "TME", 1, round(20 + 4 * (pm + 0.5))),
        ("A", G_CAB, "—", "Cablu HMI ecranat 2×2×0,5 mm², perechi torsadate (A/B + 5V/GND), 3 m (max. 5 m)", "LiYCY-TP", "—", "LAPP UNITRONIC LiYCY (TP) 2×2×0,5", "TME / Conexelectronic", 3, 9),
        ("A", G_CAB, "—", "Papuci (ferule) izolați 0,25 / 0,5 / 0,75 mm², set 100 buc. + clește", "—", "—", "set ferule", "Dedeman / TME", 1, 25),
        ("A", G_CAB, "—", "Marcaje fire (inele numerotate W01…W60) + tub termocontractabil 3/6 mm", "—", "—", "—", "AliExpress / TME", 1, 20),
        ("A", G_CAB, "—", "Presetupe M16 (×6) și M12 (×2) cu contrapiuliță", "IP68", "—", "LAPP SKINTOP", "TME", 1, 30),
    ] + wire_rows("lista-fire.csv", "P") + wire_rows("lista-fire-module.csv", "D") + [
        # ---------------- carcase ----------------
        ("P", G_BOX, "—", "Cutie electronică ABS IP54 ≈ 160×110×70 (cu găuri pentru GX16, DC, presetupe)", "IP54", "—", "Gainta G2108 / Kradex Z74", "TME", 1, 45),
        ("D", G_BOX, "—", "Cutie electronică ABS IP65 ≈ 280×220×130 cu placă de montaj (module + șină DIN)", "IP65", "—", "Gainta G2118 / generic IP65 + placă", "TME / Dedeman", 1, 85),
        ("A", G_BOX, "—", "Cutie pupitru (E-STOP + CONFIRM), 2 găuri 22 mm, cu clemă", "IP65", "—", "Gainta / generic 2 posturi", "TME / Conexelectronic", 1, 30),
        ("A", G_BOX, "—", "Consumabile: coliere, distanțiere M3, șuruburi", "—", "—", "—", "—", 1, 15),
        ("A", G_BOX, "—", "Etichete avertizare (prindere mâini), plăcuță marcaj, manual tipărit", "—", "—", "—", "tipografie", 1, 15),
        # ---------------- opționale ----------------
        ("O", G_OPT, "ENC", f"Riglă magnetică DRO 5 µm, cap citire TTL A/B 5 V + bandă {pmt} m (recomandat la 3000 mm)", "5 µm/impuls x4", "—", "Ditron / Sino magnetic scale TTL", "AliExpress", 1, round(300 + 55 * pm)),
        ("O", G_OPT, "ENC-alt", f"Alternativă: senzor AS5311 (placă adaptor) + bandă magnetică 2 mm/pereche poli {pmt} m", "1,953 µm/numărare", "—", "ams AS5311-TS_EK_AB + MS10-20", "TME / Mouser", 1, round(390 + 60 * pm)),
        ("O", G_OPT, "—", "Lanț portcablu 10×15 mm, jumătate din cursă (doar cu encoder)", "—", "—", "—", "AliExpress", 1, round(15 + 6 * pm)),
        ("O", G_OPT, "B3", "Sondă temperatură DS18B20 (compensare termică) + adaptor cu borne și 4,7 kΩ (la kitul din module)", "—", "—", "DS18B20 capsulat + adaptor", "Optimus Digital", 1, 14),
        ("O", G_OPT, "—", "Prelungitor cablu motor 3 m (montaj cu motorul la capătul îndepărtat de pânză)", "4×0,34 ecranat", "—", "LiYCY + GX16-4", "TME", 1, 30),
        ("O", G_OPT, "PS1-B", "Alimentare varianta B: sursă LRS-75-24 cu borne + modul IEC C14 cu siguranță și întrerupător + cutie — DOAR ELECTRICIAN AUTORIZAT", "75 W", "—", "Mean Well LRS-75-24 + Schurter KD", "TME", 1, 140),
    ]
    return R


COLS = ["Varianta", "Categorie", "Ref", "Descriere", "Valoare", "Capsula", "Cod_exemplu", "Furnizor_RO", "Cant", "Pret_unitar_lei", "Total_lei"]

VAT = 1.21          # TVA standard România din 01.08.2025
VOL = 0.80          # reducere estimată la achiziție în lot de 50 buc.
FEE = 0.08          # comisioane plată / marketplace
TARGET = {"D": 0.38, "P": 0.45}   # marjă brută țintă după comisioane


def totals(R):
    tot = {"A": 0, "D": 0, "P": 0, "O": 0}
    for r in R:
        tot[r[0]] += r[8] * r[9]
    return tot["A"] + tot["D"], tot["A"] + tot["P"], tot["O"]


def cost_model(mat, kind, stroke):
    m = mat / VAT * VOL
    long_ = stroke > 2000
    if kind == "D":
        lab, pack, cert, ship, war = 1.5 * 70, 55 + (25 if long_ else 0), 60, 0, 0.03
    else:
        lab, pack, cert, ship, war = 5.0 * 70, 85 + (35 if long_ else 0), 125, 70 + (60 if long_ else 0), 0.05
    base = m + lab + pack + cert + ship
    return m, lab, pack, cert, ship, base * (1 + war)


def price_for(cost, kind):
    gross = cost / (1 - FEE - TARGET[kind]) * VAT
    return int(math.ceil(gross / 100.0) * 100 - 10)    # ex. 2790


def margin(price, cost):
    net = price / VAT
    return (net * (1 - FEE) - cost) / net * 100


def main():
    R = rows(REF_STROKE)
    with open(os.path.join(HW, "BOM.csv"), "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(COLS)
        for r in R:
            w.writerow(list(r) + [round(r[8] * r[9], 2)])

    diy, prod, opt = totals(R)
    by_g = {g: {"D": 0, "P": 0, "n": 0} for g in GROUPS}
    for r in R:
        if r[1] == G_OPT:
            continue
        t = r[8] * r[9]
        if r[0] in ("A", "D"):
            by_g[r[1]]["D"] += t
        if r[0] in ("A", "P"):
            by_g[r[1]]["P"] += t
        by_g[r[1]]["n"] += 1
    ov = ["| # | Subsistem | Ce conține | Poziții | Kit DIY (lei) | Produs asamblat (lei) |", "|---|---|---|---:|---:|---:|"]
    for i, g in enumerate(GROUPS, 1):
        d = by_g[g]
        ov.append(f"| {i} | **{g}** | {GROUP_DESC[g]} | {d['n']} | {d['D']:.0f} | {d['P']:.0f} |")
    ov.append(f"| | **TOTAL materiale (șină 2000 mm)** | | | **{diy:.0f}** | **{prod:.0f}** |")

    # variante de lungime
    var = ["| Cursă utilă | Profil | Curea (cumpărat) | Picioare | Materiale kit DIY | Materiale produs | Δ față de 2000 (DIY/produs) | Cost producție DIY / produs (fără TVA) | **Preț sugerat kit DIY** | **Preț sugerat produs** | Marjă DIY / produs |",
           "|---:|---|---|---:|---:|---:|---|---|---:|---:|---|"]
    vres = {}
    for S in STROKES:
        RS = rows(S)
        d, p, _ = totals(RS)
        cd = cost_model(d, "D", S)[-1]
        cp = cost_model(p, "P", S)[-1]
        pd, pp = price_for(cd, "D"), price_for(cp, "P")
        vres[S] = (d, p, cd, cp, pd, pp)
    for S in STROKES:
        prof, segs, belt, belt_buy, legs = geom(S)
        d, p, cd, cp, pd, pp = vres[S]
        d0, p0 = vres[REF_STROKE][0], vres[REF_STROKE][1]
        dd = "—" if S == REF_STROKE else f"{d - d0:+.0f} / {p - p0:+.0f}"
        pr = f"{prof}" if segs == 1 else f"2×{prof // 2}"
        bold = "**" if S == REF_STROKE else ""
        var.append(f"| {bold}{S} mm{bold} | {pr} | {str(round(belt, 2)).replace(".", ",")} m ({belt_buy} m) | {legs} | {d:.0f} | {p:.0f} | {dd} | {cd:.0f} / {cp:.0f} | **{pd} lei** | **{pp} lei** | {margin(pd, cd):.0f} % / {margin(pp, cp):.0f} % |")
    print("Variante:", {S: (round(v[0]), round(v[1]), v[4], v[5]) for S, v in vres.items()})

    m_d, l_d, pk_d, ce_d, sh_d, c_d = cost_model(diy, "D", REF_STROKE)
    m_p, l_p, pk_p, ce_p, sh_p, c_p = cost_model(prod, "P", REF_STROKE)
    pr_d, pr_p = vres[REF_STROKE][4], vres[REF_STROKE][5]
    print(f"2000 mm: DIY {diy:.0f}  Produs {prod:.0f}  Opționale {opt:.0f}  preț {pr_d}/{pr_p}")

    tl = ["| V | Subsistem | Ref | Descriere | Valoare | Cod exemplu | Furnizor | Cant | Preț | Total |", "|---|---|---|---|---|---|---|---:|---:|---:|"]
    for r in R:
        tl.append(f"| {r[0]} | {r[1]} | {r[2]} | {r[3]} | {r[4]} | {r[6]} | {r[7]} | {r[8]:g} | {r[9]:g} | {r[8]*r[9]:.2f} |")
    optl = [r for r in R if r[0] == "O"]
    short = {"ENC": "encoder riglă DRO", "ENC-alt": "encoder AS5311", "B3": "sondă DS18B20", "U1-mod": "modul buck (placă făcută acasă)", "PS1-B": "alimentare varianta B (electrician)"}
    opt_txt = "; ".join(f"{short.get(r[2], r[3].split(' (')[0].split(',')[0])} ≈ {r[8]*r[9]:.0f} lei" for r in optl)

    md = f"""# Lista de componente (BOM) — Opritor Digital, rev. hardware A

> Fișier generat de `tools/gen_bom.py` (sursa: funcția `rows()`; firele interne din `lista-fire.csv`). Nu editați manual tabelele —
> modificați scriptul și rulați `python3 hardware/tools/gen_cablare.py && python3 hardware/tools/gen_cablare_module.py && python3 hardware/tools/gen_bom.py`.
> Varianta CSV pentru import în foi de calcul: [`BOM.csv`](BOM.csv) (șina de referință 2000 mm).

**Prețurile sunt ESTIMĂRI orientative** (lei, cu TVA, decembrie 2026, cantități de 1–10 buc.). Verificați la furnizori înainte de comandă.
Coloana **V**: `A` = în ambele variante, `D` = doar kit DIY, `P` = doar produs asamblat, `O` = opțional (nu intră în total).

Opritorul **nu se leagă de fierăstrău** (nicio piesă de detecție/comandă a pânzei): este un accesoriu independent, montat cu kitul universal
pe orice circular stationar de banc (vezi `MECANICA.md` §3).

## 1. Privire de ansamblu — pe subsisteme (șină 2000 mm)

{chr(10).join(ov)}

Opționale (nu intră în total): {opt_txt}.

## 2. Variante de lungime a șinei și prețuri sugerate

Diferențele provin din profil, curea, capac anti-praf, grinda suport, masa de sprijin, numărul de picioare, cabluri și (la 3000 mm) kitul de
îmbinare. Prețul sugerat se calculează din costul de producție (lot 50 buc.) pentru o marjă brută țintă după comisioane de
{TARGET['D']*100:.0f} % (kit) / {TARGET['P']*100:.0f} % (produs), rotunjit la „…90 lei”.

{chr(10).join(var)}

**La 3000 mm se recomandă encoderul liniar** (CALCULE §8) — adăugați ≈ {round(300 + 55 * 3.2)} lei (riglă DRO) la materiale.

### Ce diferă între kit DIY și produs asamblat
| Element | Kit DIY | Produs asamblat |
|---|---|---|
| Releu E-STOP K1 | Omron MY2N + soclu DIN PYF08A | **Omron G7SA** – contacte ghidate forțat (EN 61810-3) |
| Buton E-STOP | generic 22 mm, 1NC | Eaton M22 conform EN ISO 13850, 2NC |
| Electronica din cutie | **module** pe placă de montaj + șină DIN, cablate de client (`CABLARE-MODULE.md`) | placa OD-CTRL — **PCB: de proiectat (KiCad) — etapa următoare** (`CABLARE.md`) |
| Senzor HOME | LJ12A3-4-Z/**BY** — PNP (repetabilitate ≈ 0,04 mm) | Omron E2B (≤ 0,01 mm), conector M12 |
| Buton CONFIRM | generic LA38 | Schneider XB5 |
| Firmware | opțiunea hardware **DIY** (EN activ LOW, buzzer activ, RS485 cu direcție automată) | opțiunea hardware **PCB** |
| Montaj | clientul montează modulele și face cablajul (CABLARE-MODULE.md) | montat, cablat, calibrat, instalat pe fierăstrău |

## 3. Model de cost (șină 2000 mm, lot 50 buc.)

| Element | Kit DIY | Produs asamblat |
|---|---:|---:|
| Materiale la preț de listă (cu TVA) | {diy:.0f} | {prod:.0f} |
| Materiale în lot, fără TVA (−20 % volum) | {m_d:.0f} | {m_p:.0f} |
| Manoperă (70 lei/h: kitting 1,5 h / montaj + cablare + calibrare + test 5 h) | {l_d:.0f} | {l_p:.0f} |
| Ambalaj | {pk_d:.0f} | {pk_p:.0f} |
| Amortizare certificare / încercări EMC / documentație | {ce_d:.0f} | {ce_p:.0f} |
| Transport inclus | {sh_d:.0f} | {sh_p:.0f} |
| Rezervă garanție (3 % / 5 %) | inclusă | inclusă |
| **Cost de producție estimat (fără TVA)** | **{c_d:.0f}** | **{c_p:.0f}** |
| **Preț de vânzare sugerat (cu TVA 21 %)** | **{pr_d} lei** | **{pr_p} lei** |
| Preț fără TVA | {pr_d / VAT:.0f} | {pr_p / VAT:.0f} |
| Marjă brută după comisioane 8 % | {margin(pr_d, c_d):.0f} % | {margin(pr_p, c_p):.0f} % |

Poziționare: opritoarele automate industriale (TigerStop, Razorgage etc.) costă de 5–15 ori mai mult; opritoarele manuale cu riglă
digitală costă 800–2.000 lei dar nu poziționează singure și nu au ecran cu liste de debitare. Prețul lasă loc pentru reduceri de lansare (−10 %)
și reselleri (−20 %). Funcțiile „Pro” (licență: liste de debitare nelimitate, optimizare, export) se pot vinde separat (ex. 199–299 lei).

## 4. Listă completă (șină 2000 mm)

""" + "\n".join(tl) + f"""

## 5. Note de achiziție

1. **Fulia motor: alezaj 5 mm** (axul NEMA 17 are Ø5 mm cu teșitură „D”); o fulie cu alezaj 8 mm NU se potrivește. Strângeți un șurub pe teșitură, celălalt la 90°, cu Loctite 243.
2. **Rola de întoarcere**: curea înfășurată 180° cu dinții spre rolă ⇒ folosiți rolă **cu dinți** 20T. O rolă fără dinți se folosește doar pe spatele curelei.
3. **Curea**: cu inserție de OȚEL (nu fibră de sticlă), lățime 10 mm; lungimea pe variantă în tabelul §2 (2000 mm: ≈ 4,53 m ⇒ 5 m).
4. Profilul V-slot 2060: debitare la lungime ± 0,5 mm cu capete perpendiculare (plăcile de capăt se prind frontal). La 3000 mm: 2 × 1600 mm,
   capetele de îmbinare **frezate plan** (vezi MECANICA §3.7).
5. Driverul TMC2209: module cu pinul **PDN_UART** accesibil (BTT v1.3, FYSETC v3.1). Verificați EN (CABLARE.md pasul 6 / CABLARE-MODULE.md pasul 5 — la kitul din module EN e activ LOW).
6. Sursa de alimentare: **SELV, cu marcaj CE**; pe varianta recomandată nu se lucrează deloc la 230 V (sursa se bagă în priză).
7. **Display Waveshare ESP32-S3-Touch-LCD-4.3**: verificați la cumpărare că este versiunea cu RS485 pe bornă (modelul „-4.3”, nu „-4.3B”/alt
   model cu alt pinout); intrarea de 5 V și borna RS485 se verifică pe placa reală înainte de cablare (`DISPLAY.md` §4).
8. **Kit montaj universal**: bridele și picioarele se pot comanda la un atelier de debitare laser/îndoire (desenele în `mecanica.pdf`, foaia 2);
   tălpile de nivelare M10, menghinele M10 și țeava 80×40 se găsesc la Dedeman/Hornbach.
"""
    open(os.path.join(HW, "BOM.md"), "w", encoding="utf-8").write(md)


if __name__ == "__main__":
    main()
