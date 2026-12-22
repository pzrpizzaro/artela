#!/usr/bin/env python3
"""Generează schema electrică a plăcii OD-CTRL (Opritor Digital) ca SVG (+PDF/PNG dacă există cairosvg).

Utilizare:  python3 hardware/tools/gen_schematic.py
Ieșiri:     hardware/schema-1.svg, schema-2.svg, schema.svg (ambele foi), schema.pdf, schema-1.png, schema-2.png
Pinii ESP32 vin din hardware/pinout.json (sursa unică de adevăr).
"""
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
HW = os.path.dirname(HERE)
sys.path.insert(0, HERE)
from schlib import Sheet, BLOCK, PWR  # noqa: E402

PIN = json.load(open(os.path.join(HW, "pinout.json")))
REV = "A"
DATE = "2026-12-22"


# =====================================================================================
# FOAIA 1 — alimentare, E-STOP, driver motor
# =====================================================================================
def sheet1():
    s = Sheet()
    s.frame("Alimentare 24 V, E-STOP hardware, driver motor", 1, 2, REV, DATE, "schema-1.svg")

    # ---------------- Bloc 1: intrare 24 V ----------------
    s.block(50, 60, 640, 400, "1. INTRARE 24 V DC ȘI PROTECȚII", "zona A1–A3")
    j1 = s.conn(70, 115, "J1", "Bornă 5,08", [("1", "+24V"), ("2", "0V")], title="/ mufă DC 5,5")
    s.wire(j1["2"], (160, 150), (160, 170))
    s.gnd(160, 170)
    f1a, f1b = s.two("F", 210, 130, 0, "F1", "T 3,15 A", "siguranță 5×20 lentă")
    s.wire(j1["1"], f1a)
    q1 = s.mosfet(300, 130, -90, "P", side="n")
    s.text(300, 104, "Q1  AOD4185", 11, "middle", weight="bold")
    s.text(300, 92, "P-MOSFET -40 V, protecție polaritate", 9, "middle", col=BLOCK)
    s.wire(f1b, q1["D"])
    s.wire(q1["G"], (300, 190))
    r2a, r2b = s.two("R", 300, 220, 90, "R2", "47k", side="l")
    s.gnd(*r2b)
    dz = s.two("Z", 360, 160, 270, "DZ1", "12 V", "BZT52C12")
    s.wire((300, 190), dz[0])
    s.dot(300, 190)
    s.wire(q1["S"], (640, 130))
    for xx in (360, 430, 500, 570):
        s.dot(xx, 130)
    d1 = s.two("TVS", 430, 160, 270, "D1", "SMBJ28A", "600 W")
    s.gnd(*d1[0])
    c1 = s.two("CP", 500, 160, 90, "C1", "470µ/35V", "low-ESR")
    s.gnd(*c1[1])
    c2 = s.two("C", 570, 160, 90, "C2", "100n/50V")
    s.gnd(*c2[1])
    s.pwr(640, 130, "+24V_P")

    # rândul 2 din bloc: PTC senzori, LED POWER, divizor VIN
    s.pwr(90, 300, "+24V_P")
    f2 = s.two("PTC", 150, 300, 0, "F2", "PTC 0,3 A", "MF-MSMF030")
    s.wire((90, 300), f2[0])
    s.wire(f2[1], (230, 300))
    s.pwr(230, 300, "+24V_IO")
    s.note(70, 360, ["+24V_IO alimentează senzorii,", "butoanele și lămpile 24 V", "(limitat la 300 mA, revenire", "automată)."], 9, BLOCK, 12)

    s.pwr(320, 300, "+24V_P")
    r5 = s.two("R", 320, 330, 90, "R5", "4k7")
    led = s.two("LED", 320, 390, 90, "LED1", "verde", "POWER", side="l")
    s.gnd(*led[1])

    s.pwr(440, 290, "+24V_P")
    r3 = s.two("R", 440, 320, 90, "R3", "100k", "1 %", side="l")
    r4 = s.two("R", 440, 380, 90, "R4", "10k", "1 %", side="l")
    s.gnd(*r4[1])
    c8 = s.two("C", 500, 380, 90, "C8", "100n")
    s.gnd(*c8[1])
    s.wire(r3[1], (500, 350), (560, 350))
    s.dot(440, 350)
    s.dot(500, 350)
    s.label(560, 350, "VIN_SENSE", "r")
    s.text(560, 380, f"→ GPIO{PIN['VIN_SENSE']} (ADC)", 9, col=BLOCK)
    s.text(560, 393, "Vadc = Vin / 11", 9, col=BLOCK)

    # ---------------- Bloc 2: buck 5 V ----------------
    s.block(710, 60, 450, 400, "2. CONVERTOR 24 V → 5 V / 3 A", "zona A4–A5")
    u1 = s.ic(800, 110, 130, 110, "U1", "LM2596S-5.0", [("l", 20, "1", "VIN"), ("l", 80, "5", "ON/OFF"),
                                                        ("r", 20, "2", "OUT"), ("t", 100, "4", "FB"), ("b", 65, "3", "GND")],
              sub="TO-263-5", inner=True)
    s.pwr(730, 130, "+24V_P")
    s.wire((730, 130), u1["VIN"])
    s.dot(750, 130)
    c3 = s.two("CP", 750, 160, 90, "", "", side="n")
    s.text(750, 224, "C3", 10, "middle", weight="bold")
    s.text(750, 236, "100µ/50V", 9, "middle")
    s.gnd(*c3[1])
    s.wire(u1["ON/OFF"], (780, 205))
    s.gnd(780, 205)
    s.gnd(*u1["GND"])
    s.wire(u1["OUT"], (1000, 130))
    s.dot(970, 130)
    d2 = s.two("SCH", 970, 160, 270, "D2", "SS34")
    s.gnd(*d2[0])
    l1 = s.two("L", 1030, 130, 0, "L1  33 µH / 3 A", "")
    s.wire(l1[1], (1120, 130))
    s.wire(u1["FB"], (900, 80), (1075, 80), (1075, 130))
    s.dot(1075, 130)
    s.dot(1100, 130)
    c4 = s.two("CP", 1100, 160, 90, "C4", "220µ/10V", "+100 nF", side="l")
    s.gnd(*c4[1])
    s.pwr(1120, 130, "+5V")
    s.note(730, 300, ["Variantă KIT DIY: modul LM2596 gata făcut,",
                      "reglat la 5,10 V ÎNAINTE de conectarea plăcii.",
                      "NU folosiți MP1584 (Vin max 28 V – prea aproape",
                      "de 24 V + vârfuri).",
                      "Variantă PRODUS: același circuit pe PCB",
                      "(sau TPS54360 / LMR51430 pentru eficiență).",
                      "Ieșire max 3 A; consum ≈ 0,75 A tipic, 1,9 A vârf",
                      "cu display-ul HMI pe J13 (vezi CALCULE §7)."], 9.5, "#333", 14)

    # ---------------- Bloc 3: tabel șine ----------------
    s.block(1180, 60, 380, 400, "3. ȘINE DE ALIMENTARE", "zona A6–A8")
    rows = [("Șină", "Sursă", "Consum tipic / max"),
            ("+24V_P", "J1 → F1 → Q1", "0,5 A / 2,0 A"),
            ("+24V_MOT", "+24V_P → K1-A (E-STOP)", "0,4 A / 1,5 A"),
            ("+24V_IO", "+24V_P → F2 PTC", "40 mA / 300 mA"),
            ("+5V", "U1 LM2596 (3 A)", "0,75 A / 1,9 A"),
            ("+5V_HMI", "+5V → F5 → J13", "0,5 A / 0,9 A"),
            ("+5V_DK", "+5V → D5 (foaia 2)", "200 mA / 500 mA"),
            ("+3V3", "LDO devkit (din +5V_DK)", "150 mA / 500 mA*"),
            ("GND", "comun (o singură stea", "lângă C1)")]
    y = 95
    for i, (a, b, c) in enumerate(rows):
        w = "bold" if i == 0 else "normal"
        col = "#14365c" if i == 0 else ("#b3261e" if a.startswith("+") else "#222")
        s.text(1195, y, a, 10, col=col, weight="bold")
        s.text(1275, y, b, 9.5, weight=w)
        s.text(1440, y, c, 9.5, weight=w)
        if i == 0:
            s.line(1192, y + 5, 1548, y + 5, col=BLOCK, w=0.8)
        y += 20
    s.note(1195, y + 12, ["* inclusiv vârfurile Wi-Fi ale ESP32-S3 (≈ 350 mA).",
                          "Sursă recomandată: 24 V / 2,5–3,2 A, SELV, cu",
                          "marcaj CE (ex. Mean Well GST60A24 / LRS-75-24).",
                          "Reglați sursa la 24,0 V (nu mai mult):",
                          "TMC2209 are VM max absolut 29 V.",
                          "",
                          "Planul de masă: GND putere (motor, buck) și",
                          "GND logic se unesc într-un singur punct,",
                          "lângă C1. Traseele motorului ≥ 1 mm lățime."], 9.5, "#333", 14)

    # ---------------- Bloc 4: E-STOP ----------------
    s.block(50, 490, 720, 470, "4. LANȚ E-STOP HARDWARE (oprire categoria 0)", "zona C1–E3")
    s.rect(60, 525, 125, 140, col=BLOCK, sw=1, rx=4, dash="4 3")
    s.text(66, 643, "EXTERN – panou:", 8.5, col=BLOCK, style="italic")
    s.text(66, 655, "ciupercă cu reținere", 8.5, col=BLOCK, style="italic")
    es = s.two("ESTOP", 110, 585, 270, side="n")
    s.text(120, 575, "S1", 11, weight="bold")
    s.text(120, 589, "E-STOP", 9)
    s.text(120, 601, "NC", 9)
    j4 = s.conn(200, 560, "J4", "Bornă 2p / GX16-2", [("1", "ES+"), ("2", "ES−")])
    s.line(es[1][0], es[1][1], 170, 555, col=BLOCK, w=1.4, dash="5 3")
    s.line(110, 555, 170, 555, col=BLOCK, w=1.4, dash="5 3")
    s.line(170, 555, 170, 575, col=BLOCK, w=1.4, dash="5 3")
    s.line(170, 575, 200, 575, col=BLOCK, w=1.4, dash="5 3")
    s.line(110, 615, 175, 615, col=BLOCK, w=1.4, dash="5 3")
    s.line(175, 615, 175, 595, col=BLOCK, w=1.4, dash="5 3")
    s.line(175, 595, 200, 595, col=BLOCK, w=1.4, dash="5 3")
    f3 = s.two("PTC", 336, 575, 0, "F3", "PTC 0,1 A")
    s.wire(j4["1"], f3[0])
    s.wire(f3[1], (400, 575))
    s.pwr(400, 575, "+24V_P")
    s.wire(j4["2"], (290, 595), (290, 660), (520, 660))
    s.dot(330, 660)
    s.dot(380, 660)
    s.text(300, 652, "ES_LOOP", 9, col=BLOCK, style="italic")
    k1 = s.two("COIL", 330, 690, 90, "K1", "24 V DC, 2×NO", "G7SA-2A2B / 40.52", side="l")
    d4 = s.two("D", 380, 690, 270, "D4", "1N4007")
    s.wire(k1[1], d4[0])
    s.gnd(*k1[1])
    s.dot(330, 720)
    r6 = s.two("R", 470, 660, 0, "R6", "4k7", "0,25 W")
    u7 = s.opto(520, 640, "U7", "PC817")
    s.wire(r6[1], u7["A"])
    s.wire(u7["K"], (505, 700))
    s.gnd(505, 700)
    s.wire(u7["E"], (615, 700))
    s.gnd(615, 700)
    s.wire(u7["C"], (680, 660))
    s.dot(640, 660)
    r7 = s.two("R", 640, 630, 90, "R7", "10k")
    s.pwr(640, 600, "+3V3")
    c11 = s.two("C", 640, 690, 90, "C11", "10n")
    s.gnd(*c11[1])
    s.label(680, 660, "ESTOP_SENSE", "r")
    s.text(682, 686, f"GPIO{PIN['ESTOP_SENSE']}", 9, col=BLOCK)
    s.text(682, 698, "HIGH = E-STOP", 9, col=BLOCK)
    s.note(66, 790, ["Funcționare:",
                     "• S1 (NC) alimentează bobina K1. Apăsat / fir rupt ⇒ K1 cade:",
                     "   K1-A deschide +24V_MOT (motorul rămâne fără putere),",
                     "   K1-B deschide calea EN a driverului (dezactivare instantanee, < 1 ms).",
                     "• U7 raportează starea lanțului firmware-ului (ESTOP_SENSE = HIGH).",
                     "• Eliberarea S1 NU repornește mișcarea: firmware-ul rămâne în „estop”",
                     "   cu EN = LOW până la comanda estopReset (repornire intenționată).",
                     "• Produs comercial: K1 = releu de siguranță cu contacte ghidate forțat",
                     "   (Omron G7SA / Finder 50.12); al doilea buton E-STOP se leagă în serie."],
           9.5, "#333", 15, bold_first=True)

    # ---------------- Bloc 5: driver ----------------
    s.block(790, 490, 770, 470, "5. DRIVER TMC2209 ȘI ALIMENTARE MOTOR", "zona C4–E8")
    s.pwr(815, 560, "+24V_P")
    k1a = s.two("NO", 865, 560, 0, "K1-A", "", side="n")
    s.text(865, 545, "K1-A", 11, "middle", weight="bold")
    s.text(865, 586, "(bobina: bloc 4)", 8.5, "middle", col=BLOCK)
    s.wire((815, 560), k1a[0])
    s.wire(k1a[1], (1070, 560))
    s.pwr(1070, 560, "+24V_MOT")
    for xx in (930, 1000):
        s.dot(xx, 560)
    c12 = s.two("CP", 930, 590, 90, "C12", "470µ", "35 V")
    s.gnd(*c12[1])
    c13 = s.two("CP", 1000, 590, 90, "C13", "100µ", "35 V")
    s.gnd(*c13[1])
    s.dot(1050, 560)
    c14 = s.two("C", 1050, 590, 90, "C14", "100n")
    s.gnd(*c14[1])

    u3 = s.ic(1180, 640, 180, 200, "U3", "TMC2209",
              [("l", 20, "EN", "EN"), ("l", 45, "STEP", "STEP"), ("l", 70, "DIR", "DIR"),
               ("l", 95, "CLK", "CLK"), ("l", 120, "MS1", "MS1"), ("l", 145, "MS2", "MS2"),
               ("l", 180, "PDN", "PDN_UART"),
               ("r", 20, "VM", "VM"), ("r", 45, "GND", "GND"),
               ("r", 80, "OA1", "OA1"), ("r", 100, "OA2", "OA2"), ("r", 120, "OB1", "OB1"), ("r", 140, "OB2", "OB2"),
               ("t", 30, "VIO", "VIO"), ("t", 75, "DIAG", "DIAG"), ("b", 75, "GND", "GND ")],
              sub="modul StepStick|R_sense 0,11 Ω|adresă UART 0", inner=True)
    s.wire(u3["VM"], (1400, 660))
    s.pwr(1400, 660, "+24V_MOT")
    s.wire(u3["GND"], (1395, 685))
    s.gnd(1395, 685)
    s.gnd(*u3["GND "])
    s.pwr(*u3["VIO"], "+3V3")
    # DIAG
    s.wire(u3["DIAG"], (1255, 580), (1490, 580))
    s.dot(1460, 580)
    r9 = s.two("R", 1460, 610, 90, "R9", "100k")
    s.gnd(*r9[1])
    s.label(1490, 580, "DIAG", "r")
    # motor
    j2 = s.conn(1440, 705, "J2", "XH-4 / GX16-4", [("1", "A1"), ("2", "A2"), ("3", "B1"), ("4", "B2")], side="l", w=50)
    for a, b in (("OA1", "1"), ("OA2", "2"), ("OB1", "3"), ("OB2", "4")):
        s.wire(u3[a], j2[b])
    s.raw('<circle cx="1530" cy="750" r="17" fill="#fff" stroke="#5f6b7a" stroke-width="1.4" stroke-dasharray="4 2"/>')
    s.text(1530, 755, "M", 14, "middle", weight="bold", col=BLOCK)
    s.line(1490, 750, 1513, 750, col=BLOCK, w=1.2, dash="4 2")
    s.text(1530, 785, "M1", 10, "middle", weight="bold")
    s.text(1530, 798, "NEMA 17", 9, "middle", col=BLOCK)
    s.text(1530, 810, "0,45 Nm", 9, "middle", col=BLOCK)
    # MS1/MS2/CLK la GND
    s.wire(u3["CLK"], (1145, 735), (1145, 785))
    s.wire(u3["MS1"], (1145, 760))
    s.wire(u3["MS2"], (1145, 785))
    s.dot(1145, 760)
    s.gnd(1145, 785)
    # STEP / DIR
    s.label(u3["STEP"][0], u3["STEP"][1], "STEP", "l")
    s.label(u3["DIR"][0], u3["DIR"][1], "DIR", "l")
    # UART single-wire
    r12 = s.two("R", 1050, 820, 0, "R12", "1k")
    s.wire(r12[1], u3["PDN_UART"])
    s.dot(1100, 820)
    s.label(r12[0][0], 820, "TMC_UART_TX", "l")
    s.wire((1100, 820), (1100, 855), (1080, 855))
    s.label(1080, 855, "TMC_UART_RX", "l")
    # EN: pull-up + Q5 + K1-B
    s.wire(u3["EN"], (960, 660))
    s.dot(1120, 660)
    r13 = s.two("R", 1120, 630, 90, "R13", "10k")
    s.pwr(1120, 600, "+3V3")
    q5 = s.mosfet(960, 690, 0, "N", "Q5", "2N7002")
    r14 = s.two("R", 890, 690, 0, "R14 100Ω", "", side="n")
    s.text(890, 675, "R14 100Ω", 10, "middle", weight="bold")
    s.wire(r14[1], q5["G"])
    s.dot(925, 690)
    r15 = s.two("R", 925, 720, 90, "R15", "100k", side="l")
    s.gnd(*r15[1])
    s.label(r14[0][0], 690, "EN", "l")
    k1b = s.two("NO", 960, 750, 90, "K1-B", "")
    s.gnd(*k1b[1])
    s.text(1010, 654, "EN_N", 9, col=BLOCK, style="italic")
    s.note(800, 895, ["EN = HIGH (GPIO6) ⇒ Q5 conduce ⇒ EN_N = LOW ⇒ driver activ — doar dacă K1-B e închis.",
                      "Curent motor: prin UART (I_scale_analog = 0), 900 mA RMS. Fără UART: Vref = 1,27 V.",
                      "Nu deconectați motorul cu driverul alimentat! C12 lângă K1, C13+C14 la pinii VM ai modulului."],
           9.5, "#333", 15)
    return s


# =====================================================================================
# FOAIA 2 — ESP32-S3, intrări optocuplate, encoder, indicatoare
# =====================================================================================
J1_HDR = ["3V3", "3V3", "RST", "4", "5", "6", "7", "15", "16", "17", "18", "8", "3", "46", "9", "10", "11", "12", "13", "14", "5V", "GND"]
J3_HDR = ["GND", "43", "44", "1", "2", "42", "41", "40", "39", "38", "37", "36", "35", "0", "45", "48", "47", "21", "20", "19", "GND", "GND"]


def opto_channel(s, x0, y0, ref_j, jval, jpins, sig_pin, refs, label, npn=False, note=None, note_y=None):
    """Canal intrare 24 V optocuplat. refs = (R serie, D antiparalel, U opto, R pull-up, C filtru, R serie ieșire)."""
    ref_r, ref_d, ref_u, ref_rp, ref_c, ref_rs = refs
    j = s.conn(x0, y0, ref_j, jval, jpins, w=78)
    sy = j[sig_pin][1]
    ox, oy = x0 + 240, sy - 20
    u = s.opto(ox, oy, ref_u, "PC817")
    na, nk = (ox - 25, sy), (ox - 25, sy + 40)
    s.wire(u["A"], na)
    s.wire(u["K"], nk)
    # dioda anti-paralel (protecție la polaritate inversă / tensiune inversă pe LED)
    d = s.two("D", ox - 50, sy + 20, 270, "", "", side="n", L=20)
    s.wire(d[1], na)
    s.wire(d[0], nk)
    s.dot(*na)
    s.dot(*nk)
    s.text(ox - 58, sy + 18, ref_d, 9, "end", weight="bold")
    s.text(ox - 58, sy + 30, "1N4148", 8.5, "end", col=BLOCK)
    if npn:
        r = s.two("R", x0 + 165, sy - 20, 0, ref_r, "4k7")
        s.wire(j["1"], r[0])
        s.wire(r[1], (na[0], sy - 20), na)
        s.wire(j[sig_pin], (x0 + 120, sy), (x0 + 120, sy + 62), (nk[0], sy + 62), nk)
    else:
        r = s.two("R", x0 + 140, sy, 0, ref_r, "4k7")
        s.wire(j[sig_pin], r[0])
        s.wire(r[1], na)
        s.gnd(*nk)
    # ieșire
    s.wire(u["E"], (ox + 95, u["E"][1]))
    s.gnd(ox + 95, u["E"][1])
    cx = ox + 125
    s.wire(u["C"], (cx, sy))
    s.two("R", cx, sy - 30, 90, ref_rp, "10k", side="l")
    s.pwr(cx, sy - 60, "+3V3")
    c = s.two("C", cx + 30, sy + 30, 90, ref_c, "10n")
    s.gnd(*c[1])
    rs = s.two("R", cx + 85, sy, 0, ref_rs, "1k")
    s.wire((cx, sy), rs[0])
    s.dot(cx, sy)
    s.dot(cx + 30, sy)
    s.label(rs[1][0], sy, label, "r")
    s.text(rs[1][0] + 4, sy + 24, f"GPIO{PIN[label]}", 9, col=BLOCK)
    if note:
        s.text(x0, note_y or (y0 + 20 * len(jpins) + 68), note, 9, col=BLOCK, style="italic")
    return j


def _pw(s, p, name="+24V_IO"):
    s.pwr(p[0], p[1], name)


def _gn(s, p):
    s.gnd(p[0], p[1])


def sheet2():
    s = Sheet()
    s.frame("Microcontroler ESP32-S3, intrări, encoder, indicatoare", 2, 2, REV, DATE, "schema-2.svg")

    # ---------------- Bloc 6: intrări 24 V ----------------
    s.block(50, 60, 620, 730, "6. INTRĂRI 24 V IZOLATE GALVANIC (PC817)", "zona A1–D3")

    # HOME — senzor inductiv NPN NO
    j5 = opto_channel(s, 70, 120, "J5", "M12 A 3p / XH-3", [("1", "+24V BN"), ("2", "OUT BK"), ("3", "0V BU")], "2",
                      ("R20", "D20", "U5", "R21", "C20", "R22"), "HOME", npn=True,
                      note="Senzor inductiv M12 NPN NO 10–30 V (ex. LJ12A3-4-Z/BX) sau microswitch NO între pinii 2 și 3.")
    _pw(s, j5["1"])
    _gn(s, j5["3"])

    # LIMIT_FAR — microswitch NC
    y = 340
    j6 = opto_channel(s, 70, y, "J6", "XH-3", [("1", "+24V"), ("2", "SW_RET"), ("3", "0V")], "2",
                      ("R23", "D23", "U6", "R24", "C23", "R25"), "LIMIT_FAR",
                      note="Microswitch NC între pinii 1 și 2 (fail-safe: fir rupt = limită activă).")
    _pw(s, j6["1"])
    _gn(s, j6["3"])

    # CONFIRM — buton iluminat
    y = 530
    j7 = opto_channel(s, 70, y, "J7", "XH-4", [("1", "+24V"), ("2", "BTN"), ("3", "LED−"), ("4", "0V")], "2",
                      ("R26", "D26", "U8", "R27", "C26", "R28"), "CONFIRM_BTN",
                      note="Buton NO iluminat 22 mm, LED 24 V; LED+ comun cu pinul 1.", note_y=y + 140)
    _pw(s, j7["1"])
    _gn(s, j7["4"])
    q3 = s.mosfet(560, y + 170, 0, "N", "Q3", "AO3400")
    s.wire(j7["3"], (190, y + 55), (190, y + 120), (560, y + 120), q3["D"])
    s.gnd(*q3["S"])
    rq = s.two("R", 480, y + 170, 0, "", "", side="n", L=25)
    s.text(480, y + 158, "R29 100Ω", 9, "middle", weight="bold")
    s.wire(rq[1], q3["G"])
    s.label(rq[0][0], y + 170, "CONFIRM_LED", "l")
    rpd = s.two("R", 515, y + 200, 90, "R30", "100k", side="l")
    s.dot(515, y + 170)
    s.gnd(*rpd[1])
    s.text(582, y + 225, f"GPIO{PIN['CONFIRM_LED']}, PWM", 9, col=BLOCK)

    # ---------------- Bloc 6b: RS485 spre display HMI ----------------
    s.block(50, 805, 620, 250, "6b. RS485 → HMI")
    s.text(468, 1030, "→ display HMI Waveshare 4,3\"", 8, col=BLOCK, style="italic")
    s.text(468, 1042, "half-duplex 115200, JSON/linie", 8, col=BLOCK, style="italic")
    u13 = s.ic(200, 850, 120, 150, "U13", "SP3485", [("l", 30, "1", "RO"), ("l", 60, "4", "DI"), ("l", 95, "2", "RE̅"),
                                                     ("l", 120, "3", "DE"), ("r", 30, "6", "A"), ("r", 120, "7", "B"),
                                                     ("t", 90, "8", "VCC"), ("b", 60, "5", "GND")], sub="3,3 V|SOIC-8", inner=True)
    s.pwr(*u13["VCC"], "+3V3")
    s.gnd(*u13["GND"])
    s.label(u13["RO"][0], u13["RO"][1], "RS485_RX", "l")
    s.label(u13["DI"][0], u13["DI"][1], "RS485_TX", "l")
    s.wire(u13["RE̅"], (165, 945), (165, 970), u13["DE"])
    s.dot(165, 970)
    s.wire((165, 957), (150, 957))
    s.dot(165, 957)
    s.label(150, 957, "RS485_DE", "l")
    r60 = s.two("R", 165, 1000, 90, "R60", "10k", side="l")
    s.gnd(*r60[1])
    yA, yB = u13["A"][1], u13["B"][1]
    # bias + terminare + TVS
    r61 = s.two("R", 380, 850, 90, "R61", "680", side="l")
    s.pwr(380, 820, "+3V3")
    r62 = s.two("R", 380, 1000, 90, "R62", "680", side="l")
    s.gnd(*r62[1])
    r63 = s.two("R", 420, 910, 90, "", "", side="n")
    s.text(411, 906, "R63", 9, "end", weight="bold")
    s.text(411, 918, "120 Ω", 8.5, "end")
    jp = s.two("NO", 420, 955, 90, "", "", side="n", L=15)
    s.text(411, 959, "JP1", 9, "end", weight="bold")
    d60a = s.two("TVS", 450, 910, 90, "", "", side="n")
    s.gnd(450, 940)
    d60b = s.two("TVS", 450, 1000, 90, "", "", side="n")
    s.gnd(450, 1030)
    s.text(462, 1004, "D60 SM712", 9, weight="bold")
    j13 = s.conn(600, 835, "J13", "bornă 5p 3,5", [("1", "+5V"), ("2", "GND"), ("3", "SH"), ("4", "A"), ("5", "B")], side="l", pitch=30, w=58)
    s.wire(u13["A"], (500, yA), (500, j13["4"][1]), j13["4"])
    s.wire(u13["B"], j13["5"])
    for xx in (380, 420, 450):
        s.dot(xx, yA)
        s.dot(xx, yB)
    f5 = s.two("PTC", 532, 850, 0, "", "", side="n")
    s.text(532, 838, "F5 1,1 A", 8.5, "middle", weight="bold")
    s.wire(f5[1], j13["1"])
    s.wire(f5[0], (478, 850))
    s.pwr(478, 850, "+5V")
    s.wire(j13["2"], (560, 880))
    s.gnd(560, 880)
    s.wire(j13["3"], (545, 910))
    s.gnd(545, 910)

    # ---------------- Bloc 7: ESP32-S3 DevKit ----------------
    s.block(678, 60, 410, 980, "7. ESP32-S3-DevKitC-1-N8R8", "zona A4–F5")
    pitch = 36
    top = 150
    h = pitch * 21 + 40
    s.rect(815, top - 30, 150, h, fill="#f4f7fb", sw=2, rx=6)
    s.text(890, top - 40, "U4", 12, "middle", weight="bold")
    s.text(890, top + h - 10, "ESP32-S3-WROOM-1", 9.5, "middle", col=BLOCK)
    s.raw(f'<rect x="860" y="{top + h - 60}" width="60" height="26" rx="3" fill="#ddd" stroke="#5f6b7a"/>')
    s.text(890, top + h - 43, "USB-C ×2", 9, "middle", col=BLOCK)
    inv = {v: k for k, v in PIN.items()}
    for i, (a, b) in enumerate(zip(J1_HDR, J3_HDR)):
        yy = top + i * pitch
        for side, pinname in (("l", a), ("r", b)):
            x_body = 815 if side == "l" else 965
            x_end = 795 if side == "l" else 985
            s.line(x_body, yy, x_end, yy)
            nm = f"GPIO{pinname}" if pinname.isdigit() else pinname
            if side == "l":
                s.text(820, yy + 3.5, nm, 9)
                s.text(811, yy - 3, f"J1.{i+1}", 7.5, "end", col=BLOCK)
            else:
                s.text(960, yy + 3.5, nm, 9, "end")
                s.text(969, yy - 3, f"J3.{i+1}", 7.5, col=BLOCK)
            sig = inv.get(int(pinname)) if pinname.isdigit() else None
            if sig and not sig.startswith("SPARE"):
                if side == "l":
                    s.label(x_end, yy, sig, "l")
                else:
                    s.label(x_end, yy, sig, "r")
            elif pinname == "GND":
                if side == "l":
                    s.wire((x_end, yy), (775, yy), (775, yy + 4))
                    s.gnd(775, yy + 4)
                else:
                    s.wire((x_end, yy), (1005, yy))
                    s.gnd(1005, yy)
            elif pinname == "3V3":
                if i == 0:
                    s.wire((x_end, yy), (775, yy), (775, yy + pitch), (x_end, yy + pitch))
                    s.dot(775, yy)
                    s.pwr(775, yy, "+3V3")
            elif pinname == "5V":
                s.label(x_end, yy, "+5V_DK", "l", col=PWR)
            elif pinname.isdigit():
                # nefolosit: marcaj X
                xm = x_end
                s.line(xm - 4, yy - 4, xm + 4, yy + 4, col="#999", w=1.2)
                s.line(xm - 4, yy + 4, xm + 4, yy - 4, col="#999", w=1.2)
    s.note(765, top + h + 0, ["Pinii marcați × (strapping, USB, PSRAM,",
                              "consolă, LED onboard) NU se folosesc;",
                              "Fără legătură cu fierăstrăul (accesoriu",
                              "independent; pânza o comandă operatorul).",
                              "Devkit montat pe socluri 2×22 (2,54 mm)."], 9, BLOCK, 13)

    # ---------------- Bloc 8: alimentare devkit + encoder + indicatoare ----------------
    s.block(1100, 60, 460, 300, "8. ENCODER LINIAR (opțional)", "zona A6–B8")
    j9 = s.conn(1115, 105, "J9", "XH-6 / M12 8p", [("1", "+5V"), ("2", "0V"), ("3", "A"), ("4", "B"), ("5", "Z"), ("6", "SH")], w=58)
    f4 = s.two("PTC", 1255, 90, 0, "", "", side="n")
    s.text(1255, 78, "F4 PTC 0,2 A", 9, "middle", weight="bold")
    s.wire(j9["1"], (1210, 120), (1210, 90), f4[0])
    s.wire(f4[1], (1340, 90))
    s.pwr(1340, 90, "+5V")
    s.wire(j9["2"], (1205, 140))
    s.gnd(1205, 140)
    s.wire(j9["6"], (1205, 220))
    s.gnd(1205, 220)
    u10 = s.ic(1350, 140, 110, 80, "U10", "74LVC3G17", [("l", 20, "1", "1A"), ("l", 40, "3", "2A"), ("l", 60, "6", "3A"),
                                                      ("r", 20, "7", "1Y"), ("r", 40, "5", "2Y"), ("r", 60, "2", "3Y"),
                                                      ("t", 40, "8", "VCC"), ("b", 40, "4", "GND")], sub="Schmitt", inner=True)
    s.pwr(*u10["VCC"], "+3V3")
    s.gnd(*u10["GND"])
    for pinj, nin, nout, sig in (("3", "1A", "1Y", "ENC_A"), ("4", "2A", "2Y", "ENC_B"), ("5", "3A", "3Y", "ENC_Z")):
        yi = u10[nin][1]
        r = s.two("R", 1290, yi, 0, "", "", side="n", L=25)
        s.wire(j9[pinj], r[0])
        s.wire(r[1], u10[nin])
        s.label(u10[nout][0], yi, sig, "r")
    s.text(1290, 150, "R40–R42 1k", 9, "middle", weight="bold")
    s.note(1115, 290, ["Pe fiecare linie A/B/Z: pull-up 4k7 la +5V (ieșiri open-collector),",
                       "100 pF la GND după rezistența serie, ESD PESD5V0S1BL.",
                       "AS5311 + bandă MS10-20 (2 mm/pereche poli): 1024 imp./2 mm (x4).",
                       "Cablu ecranat torsadat ≤ 3 m; ecranul doar la J9.6."], 9, "#333", 13)

    s.block(1100, 380, 460, 560, "9. ALIMENTARE DEVKIT, LED-URI, BUZZER, EXTENSII", "zona C6–E8")
    # D5 +5V -> +5V_DK
    s.pwr(1130, 440, "+5V")
    d5 = s.two("SCH", 1190, 440, 0, "D5", "SS14")
    s.wire((1130, 440), d5[0])
    s.wire(d5[1], (1250, 440))
    s.label(1250, 440, "+5V_DK", "r", col=PWR)
    s.text(1340, 444, "blochează retur din USB", 9, col=BLOCK)
    # WS2812
    u12 = s.ic(1220, 505, 110, 80, "U12", "74AHCT1G125", [("l", 25, "2", "A"), ("l", 55, "1", "OE"),
                                                         ("r", 25, "4", "Y"), ("t", 55, "5", "VCC"), ("b", 55, "3", "GND")], inner=True)
    s.pwr(*u12["VCC"], "+5V")
    s.gnd(*u12["GND"])
    s.label(u12["A"][0], u12["A"][1], "STATUS_LED", "l")
    s.gnd(*u12["OE"])
    r45 = s.two("R", 1380, 530, 0, "R45", "330Ω")
    s.wire(u12["Y"], r45[0])
    j10 = s.conn(1460, 495, "J10", "XH-3", [("1", "+5V"), ("2", "DIN"), ("3", "0V")], side="l", w=62)
    s.wire(r45[1], j10["2"])
    s.pwr(*j10["1"], "+5V")
    s.wire(j10["3"], (1430, 550))
    s.gnd(1430, 550)
    s.text(1491, 595, "→ 3× WS2812B", 9, "middle", col=BLOCK)
    # Buzzer
    s.pwr(1180, 635, "+5V")
    bz = s.two("BUZ", 1180, 665, 90, "BZ1", "5 V pasiv", side="l")
    dbz = s.two("D", 1230, 665, 270, "D6", "1N4148")
    s.wire((1180, 635), (1230, 635))
    s.dot(1180, 635)
    s.wire(bz[1], (1230, 695))
    q4 = s.mosfet(1180, 725, 0, "N", "Q4", "AO3400")
    s.dot(1180, 695)
    s.gnd(*q4["S"])
    s.wire(q4["G"], (1135, 725), (1135, 795))
    s.label(1135, 795, "BUZZER", "r")
    s.text(1135, 818, "R49 100k pull-down pe gate", 8.5, col=BLOCK)
    # TEMP
    j11 = s.conn(1490, 640, "J11", "XH-3 DS18B20", [("1", "+3V3"), ("2", "DQ"), ("3", "0V")], side="l", w=62)
    s.label(j11["2"][0], j11["2"][1], "TEMP_1WIRE", "l")
    s.wire(j11["1"], (1440, 655), (1440, 630))
    s.pwr(1440, 630, "+3V3")
    s.wire(j11["3"], (1455, 695), (1455, 700))
    s.gnd(1455, 700)
    s.text(1340, 730, "R46 4k7 pull-up DQ → 3V3", 8.5, col=BLOCK)
    # I2C
    j12 = s.conn(1490, 770, "J12", "XH-4 I²C", [("1", "+3V3"), ("2", "SDA"), ("3", "SCL"), ("4", "0V")], side="l", w=62)
    s.label(j12["2"][0], j12["2"][1], "I2C_SDA", "l")
    s.label(j12["3"][0], j12["3"][1], "I2C_SCL", "l")
    s.wire(j12["1"], (1440, 785), (1440, 760))
    s.pwr(1440, 760, "+3V3")
    s.wire(j12["4"], (1455, 845), (1455, 850))
    s.gnd(1455, 850)
    s.text(1250, 875, "R47/R48 4k7 pull-up SDA/SCL → 3V3", 8.5, col=BLOCK)
    s.note(1115, 895, ["Fiecare IC: 100 nF între VCC și GND, la pin.",
                       "Test-pointuri: +24V_P, +24V_MOT, +5V, +3V3, GND, STEP, DIR, EN_N."], 9, "#333", 13)
    return s


def main():
    s1, s2 = sheet1(), sheet2()
    outs = []
    for i, s in enumerate((s1, s2), 1):
        p = os.path.join(HW, f"schema-{i}.svg")
        open(p, "w", encoding="utf-8").write(s.svg())
        outs.append(p)
    # schema.svg = ambele foi una sub alta
    body1 = s1.svg().split("?>", 1)[1]
    body2 = s2.svg().split("?>", 1)[1]
    comb = (f'<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="2280" viewBox="0 0 1600 2280">'
            f'<rect width="100%" height="100%" fill="#fff"/><g>{body1}</g><g transform="translate(0 1150)">{body2}</g></svg>\n')
    open(os.path.join(HW, "schema.svg"), "w", encoding="utf-8").write(comb)
    try:
        import cairosvg
    except ImportError:
        print("cairosvg lipsește: pip install cairosvg  (sau: rsvg-convert -f pdf -o schema.pdf schema-1.svg schema-2.svg)")
        return
    pdfs = []
    for i, p in enumerate(outs, 1):
        cairosvg.svg2png(url=p, write_to=os.path.join(HW, f"schema-{i}.png"), output_width=3200)
        pp = os.path.join(HW, f".schema-{i}.pdf")
        cairosvg.svg2pdf(url=p, write_to=pp, output_width=1587.4, output_height=1122.5)  # A3 landscape (px@96dpi -> 1190x842 pt)
        pdfs.append(pp)
    try:
        from pypdf import PdfWriter
        w = PdfWriter()
        for pp in pdfs:
            w.append(pp)
        w.write(os.path.join(HW, "schema.pdf"))
        for pp in pdfs:
            os.remove(pp)
    except ImportError:
        # fallback: PDF dintr-o singură pagină înaltă
        cairosvg.svg2pdf(url=os.path.join(HW, "schema.svg"), write_to=os.path.join(HW, "schema.pdf"))
        for pp in pdfs:
            os.remove(pp)
    print("OK:", ", ".join(os.path.basename(o) for o in outs), "schema.svg schema.pdf")


if __name__ == "__main__":
    main()
