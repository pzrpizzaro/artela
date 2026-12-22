#!/usr/bin/env python3
"""Cablare varianta KIT DIY din MODULE (fără PCB): interiorul cutiei, modul cu modul, fir cu fir.

Ieșiri:
  hardware/cablare-module.svg / .png / .pdf      — toate firele (W08…W34 = miezurile cablurilor exterioare, W47… = fire noi)
  hardware/pasi-module/pas-NN.svg / .png         — pașii, doar firele pasului colorate
  hardware/lista-fire-module.csv                 — lista firelor variantei cu module (citită de gen_bom.py)
  hardware/CABLARE-MODULE.md                     — ghidul pas cu pas (generat)
Rulați: python3 hardware/tools/gen_cablare_module.py
Încrucișările de fire sunt desenate cu „punte” (semicerc) — firele NU sunt legate acolo.
"""
import csv
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
HW = os.path.dirname(HERE)
sys.path.insert(0, HERE)
from schlib import Sheet, BLOCK, INK  # noqa: E402
from gen_cablare import COL, AWG, GREY, GREYT, RED, D  # noqa: E402

W_, H_ = 2100, 1500
BOX = (420, 110, 1520, 1250)          # cutia: x0, y0, x1, y1
P = {}                                 # (comp, pin) -> (x, y)

# ------------------------------------------------------------------ geometrie pini
DK_L = ["3V3", "3V3 ", "RST", "4", "5", "6", "7", "15", "16", "17", "18", "8", "3", "46", "9", "10", "11", "12", "13", "14", "5V", "GND"]
DK_LN = ["", "", "", "STEP", "DIR", "EN", "DIAG", "ENC_B", "ENC_Z", "TMC_TX", "TMC_RX", "HOME", "", "", "LIMIT", "ESTOP", "CONF_B",
         "CONF_L", "(DE)", "ENC_A", "", ""]
DK_R = ["GND", "43", "44", "1", "2", "42", "41", "40", "39", "38", "37", "36", "35", "0", "45", "48", "47", "21", "20", "19", "GND ", "GND  "]
DK_RN = ["", "", "", "VIN_S", "TEMP", "", "", "RS_RX", "RS_TX", "", "", "", "", "", "", "", "LED", "BUZ", "", "", "", ""]
for i, n in enumerate(DK_L):
    P[("DK", n)] = (920, 400 + 26 * i)
for i, n in enumerate(DK_R):
    P[("DK", n)] = (1100, 400 + 26 * i)

X1 = {}
for i, x in enumerate([456, 482, 508, 534, 560, 586]):             # +24 V
    X1[i + 1] = (x, "+24")
for i, x in enumerate([640, 666, 692, 718, 744]):                  # 0 V stânga
    X1[i + 7] = (x, "0V")
for i, x in enumerate([842, 868, 894, 920]):                       # +5 V
    X1[i + 12] = (x, "+5V")
for i, x in enumerate([1140, 1166, 1192, 1218, 1244, 1270]):       # 0 V dreapta
    X1[i + 16] = (x, "0V")
XT, XB = 1050, 1090
for n, (x, _) in X1.items():
    P[("X1", f"{n}s")] = (x, XT)      # clema de sus
    P[("X1", f"{n}j")] = (x, XB)      # clema de jos

pins = {
    "PA1": dict(R={"3V3": 400, "STEP": 478, "DIR": 504, "EN": 530, "DIAG": 556, "ENC_B": 582, "ENC_Z": 608, "TX": 634, "RX": 660, "ENC_A": 680},
                L={"A1": 420, "A2": 440, "B1": 460, "B2": 480, "SH": 500, "E+": 540, "E−": 556, "EA": 572, "EB": 588, "EZ": 604, "ESH": 620},
                T={"VS": 780}, B={"3V3o": 670, "GNDo": 700, "VM+": 740, "GND": 780}, box=(640, 360, 810, 700)),
    "OPT": dict(T={"VCC": 670, "GND": 700}, L={"IN1": 736, "IN2": 756, "IN3": 776, "IN4": 796, "G": 816},
                R={"OUT1": 740, "OUT2": 764, "OUT3": 790, "OUT4": 816}, box=(640, 720, 810, 834)),
    "Q1": dict(R={"PWM": 842}, L={"VIN+": 850, "VIN−": 866, "OUT+": 880, "OUT−": 894}, box=(640, 838, 810, 902)),
    "K1": dict(L={"14": 950}, R={"5": 950}, B={"9": 650, "13": 718}, box=(640, 925, 800, 1000)),
    "U1": dict(T={"IN+": 494, "IN−": 514}, R={"OUT+": 1150}, B={}, box=(484, 1125, 610, 1175)),
    "F1": dict(T={"2": 456}, B={"1": 456}, box=(441, 1112, 471, 1160)),
    "F2": dict(T={"1": 894}, B={"2": 894}, box=(879, 1120, 909, 1168)),
    "X3": dict(R={"in": 424, "o1": 440, "o2": 456}, box=(1140, 414, 1160, 466)),
    "DS": dict(L={"GND": 400, "VCC": 440, "DAT": 504}, R={"t+": 420, "tD": 440, "t−": 460}, box=(1180, 385, 1290, 520)),
    "RS1": dict(L={"VCC": 566, "RXD": 582, "TXD": 608, "GND": 630}, R={"A+": 590, "B−": 610}, box=(1180, 556, 1300, 646)),
    "LED": dict(L={"DIN": 770}, R={"5V": 750, "GND": 786}, box=(1180, 740, 1300, 796)),
    "Q2": dict(L={"PWM": 842}, R={"VIN+": 840, "VIN−": 854, "OUT+": 868, "OUT−": 880}, box=(1180, 830, 1300, 888)),
    "BZ1": dict(L={"+": 848, "−": 872}, box=(1430, 836, 1490, 884)),
}
for c, d in pins.items():
    x0, y0, x1, y1 = d["box"]
    for k, v in d.get("L", {}).items():
        P[(c, k)] = (x0, v)
    for k, v in d.get("R", {}).items():
        P[(c, k)] = (x1, v)
    for k, v in d.get("T", {}).items():
        P[(c, k)] = (v, y0)
    for k, v in d.get("B", {}).items():
        P[(c, k)] = (v, y1)
# treceri prin perete și exterior
GX = {1: 420, 2: 440, 3: 460, 4: 480}
for n, y in GX.items():
    P[("GXi", str(n))] = (432, y)
    P[("GXo", str(n))] = (408, y)
P[("GXi", "SH")] = (432, 500)
P[("J1b", "+")] = (456, 1250)
P[("J1b", "−")] = (476, 1250)


def p(c, n):
    return P[(c, n)]


def hv(a, b, x):                       # a → (x, a.y) → (x, b.y) → b
    return [a, (x, a[1]), (x, b[1]), b]


def vh(a, b, y):                       # a → (a.x, y) → (b.x, y) → b
    return [a, (a[0], y), (b[0], y), b]


def clean(pts):
    out = []
    for q in pts:
        if not out or out[-1] != q:
            out.append(q)
    return out


# ------------------------------------------------------------------ fire
# (id, pas, circuit, (comp, pin), (comp, pin), culoare, secțiune, lungime, tip, term A, term B, traseu, notă)
WALL = 420
WM = []


def w(wid, pas, circ, a, b, col, sec, L, tip, ta, tb, pts, nota=""):
    WM.append((wid, pas, circ, a, b, col, sec, L, tip, ta, tb, clean(pts), nota))


# --- pas 2: alimentare 24 V
w("W47", 2, "+24 V intrare", ("Mufă panou J1b", "+ (centru)"), ("Portsiguranță F1", "1 (jos)"), "roșu", "0.75", 0.15, "fir", "lipit + termo", "ferulă 0,75",
  [p("J1b", "+"), p("F1", "1")])
w("W48", 2, "+24 V după F1", ("Portsiguranță F1", "2 (sus)"), ("Șir cleme X1", "1 (+24 V, jos)"), "roșu", "0.75", 0.1, "fir", "ferulă 0,75", "ferulă 0,75",
  [p("F1", "2"), p("X1", "1j")])
w("W49", 2, "0 V intrare", ("Mufă panou J1b", "− (manta)"), ("Șir cleme X1", "8 (0 V, jos)"), "negru", "0.75", 0.3, "fir", "lipit + termo", "ferulă 0,75",
  [p("J1b", "−"), (476, 1215), (666, 1215), p("X1", "8j")])
w("W50", 2, "punte 0 V stânga → dreapta", ("Șir cleme X1", "11 (0 V, jos)"), ("Șir cleme X1", "16 (0 V, jos)"), "negru", "0.75", 0.5, "fir", "ferulă 0,75", "ferulă 0,75",
  vh(p("X1", "11j"), p("X1", "16j"), 1230), "leagă cele două grupe de 0 V")
# --- pas 3: convertor 5 V
w("W51", 3, "+24 V → buck", ("Șir cleme X1", "3 (+24 V, jos)"), ("Modul LM2596 U1", "IN+"), "roșu", "0.75", 0.15, "fir", "ferulă 0,75", "lipit în pad",
  vh(p("X1", "3j"), p("U1", "IN+"), 1108))
w("W52", 3, "0 V → buck", ("Șir cleme X1", "7 (0 V, jos)"), ("Modul LM2596 U1", "IN−"), "negru", "0.75", 0.15, "fir", "ferulă 0,75", "lipit în pad",
  [p("X1", "7j"), (640, 1100), (514, 1100), p("U1", "IN−")])
w("W53", 3, "+5 V din buck", ("Modul LM2596 U1", "OUT+"), ("Șir cleme X1", "12 (+5 V, jos)"), "roșu", "0.75", 0.3, "fir", "lipit în pad", "ferulă 0,75",
  [p("U1", "OUT+"), (842, 1150), p("X1", "12j")], "OUT− nu se leagă (comun intern cu IN−)")
# --- pas 4: ESP32
w("W54", 4, "+5 V ESP32", ("Șir cleme X1", "15 (+5 V, sus)"), ("Placă borne ESP32", "5V"), "roșu", "0.5", 0.15, "fir", "ferulă 0,5", "ferulă 0,5",
  [p("X1", "15s"), p("DK", "5V")])
w("W55", 4, "GND ESP32", ("Placă borne ESP32", "GND (dreapta jos)"), ("Șir cleme X1", "16 (0 V, sus)"), "negru", "0.5", 0.2, "fir", "ferulă 0,5", "ferulă 0,5",
  [p("DK", "GND  "), (1140, 946), p("X1", "16s")])
# --- pas 5: placa-adaptor driver PA1 (logica)
w("W56", 5, "3,3 V driver", ("Placă borne ESP32", "3V3"), ("Placă-adaptor PA1", "3V3"), "roșu", "0.25", 0.12, "fir", "ferulă 0,25", "ferulă 0,25",
  [p("DK", "3V3"), p("PA1", "3V3")])
for wid, pin, dk, col in (("W57", "STEP", "4", "galben"), ("W58", "DIR", "5", "verde"), ("W59", "EN", "6", "albastru"),
                          ("W60", "DIAG", "7", "gri"), ("W61", "TX", "17", "alb"), ("W62", "RX", "18", "maro")):
    w(wid, 5, pin, ("Placă borne ESP32", f"{dk}"), ("Placă-adaptor PA1", pin), col, "0.25", 0.12, "fir", "ferulă 0,25", "ferulă 0,25",
      [p("DK", dk), p("PA1", pin)], "EN: activ LOW la GPIO6 în varianta DIY" if pin == "EN" else "")
w("W63", 5, "măsurare VM", ("Placă-adaptor PA1", "VS"), ("Placă borne ESP32", "1"), "roz", "0.25", 0.3, "fir", "ferulă 0,25", "ferulă 0,25",
  [p("PA1", "VS"), (780, 345), (1130, 345), (1130, 478), p("DK", "1")], "divizor 100k/10k pe PA1, din VM (după K1)")
# --- pas 6: E-STOP + K1 + VM
w("W64", 6, "+24 V la contactul K1", ("Șir cleme X1", "6 (+24 V, sus)"), ("Releu K1 (soclu PYF08A)", "9 (COM)"), "roșu", "0.75", 0.2, "fir", "ferulă 0,75", "ferulă 0,75",
  [p("X1", "6s"), (586, 1012), (650, 1012), p("K1", "9")])
w("W65", 6, "VM motor (după K1)", ("Releu K1 (soclu PYF08A)", "5 (NO)"), ("Placă-adaptor PA1", "VM+"), "roșu", "0.75", 0.4, "fir", "ferulă 0,75", "ferulă 0,75",
  [p("K1", "5"), (870, 950), (870, 712), (740, 712), p("PA1", "VM+")])
w("W66", 6, "0 V driver", ("Placă-adaptor PA1", "GND"), ("Șir cleme X1", "11 (0 V, sus)"), "negru", "0.75", 0.5, "fir", "ferulă 0,75", "ferulă 0,75",
  [p("PA1", "GND"), (780, 706), (890, 706), (890, 1020), (744, 1020), p("X1", "11s")])
w("W67", 6, "bobină K1 −", ("Releu K1 (soclu PYF08A)", "13 (−)"), ("Șir cleme X1", "10 (0 V, sus)"), "negru", "0.25", 0.1, "fir", "ferulă 0,25", "ferulă 0,25",
  [p("K1", "13"), p("X1", "10s")])
w("W08", 6, "lanț E-STOP", ("Șir cleme X1", "1 (+24 V, sus)"), ("E-STOP S1", "11 (NC)"), "alb", "0.25", 2.0, "cablu", "ferulă 0,25", "ferulă 0,25",
  [p("X1", "1s"), (456, 926), (300, 926)], "cablu pupitru 6×0,25, miez alb")
w("W09", 6, "lanț E-STOP → bobină K1", ("E-STOP S1", "12 (NC)"), ("Releu K1 (soclu PYF08A)", "14 (+)"), "maro", "0.25", 2.0, "cablu", "ferulă 0,25", "ferulă 0,25",
  [(300, 950), p("K1", "14")], "miez maro")
w("W68", 6, "E-STOP sens", ("E-STOP S1", "12 (NC)"), ("Modul optocuplor OPT1", "IN3"), "roz", "0.25", 2.0, "cablu", "ferulă dublă (cu W09)", "ferulă 0,25",
  [(300, 776), p("OPT", "IN3")], "miezul roz (fostă rezervă), tot din borna 12 a lui S1")
# --- pas 7: motor
for (wid, n, col, pin) in (("W69", 1, "negru", "A1"), ("W70", 2, "verde", "A2"), ("W71", 3, "roșu", "B1"), ("W72", 4, "albastru", "B2")):
    w(wid, 7, f"motor {pin}", ("Mufă panou GX16-4", str(n)), ("Placă-adaptor PA1", pin), col, "0.34", 0.2, "fir", "lipit în GX16", "ferulă 0,34",
      [p("GXi", str(n)), p("PA1", pin)])
w("W73", 7, "ecran motor", ("Mufă panou GX16-4", "papuc ecran"), ("Placă-adaptor PA1", "SH (GND)"), "tresă", "0.25", 0.2, "fir", "papuc M3", "ferulă 0,25",
  [p("GXi", "SH"), p("PA1", "SH")])
for (wid, n, col, mc) in (("W14", 1, "alb", "negru (A+)"), ("W15", 2, "maro", "verde (A−)"), ("W16", 3, "verde", "roșu (B+)"), ("W17", 4, "galben", "albastru (B−)")):
    y = GX[n]
    w(wid, 7, f"motor {n}", ("Mufă cablu GX16-4", str(n)), ("Fir motor", mc), col, "0.34", 2.0, "cablu", "lipit în GX16", "lipit + termo",
      [p("GXo", str(n)), (300, y)], "cablu LiYCY 4×0,34")
# --- pas 8: optocuplor + HOME + LIMIT
w("W74", 8, "3,3 V optocuplor", ("Placă-adaptor PA1", "3V3 (jos)"), ("Modul optocuplor OPT1", "VCC"), "roșu", "0.25", 0.05, "fir", "ferulă 0,25", "pin Dupont / ferulă",
  [p("PA1", "3V3o"), p("OPT", "VCC")])
w("W75", 8, "GND optocuplor", ("Placă-adaptor PA1", "GND (jos)"), ("Modul optocuplor OPT1", "GND"), "negru", "0.25", 0.05, "fir", "ferulă 0,25", "pin Dupont / ferulă",
  [p("PA1", "GNDo"), p("OPT", "GND")])
w("W76", 8, "HOME → GPIO8", ("Modul optocuplor OPT1", "OUT1"), ("Placă borne ESP32", "8"), "gri", "0.25", 0.12, "fir", "pin Dupont / ferulă", "ferulă 0,25",
  [p("OPT", "OUT1"), (850, 740), (850, 686), p("DK", "8")])
for wid, o, dk, col in (("W77", "OUT2", "9", "alb"), ("W78", "OUT3", "10", "roz"), ("W79", "OUT4", "11", "galben")):
    w(wid, 8 if o != "OUT4" else 10, {"OUT2": "LIMIT → GPIO9", "OUT3": "ESTOP → GPIO10", "OUT4": "CONFIRM → GPIO11"}[o],
      ("Modul optocuplor OPT1", o), ("Placă borne ESP32", dk), col, "0.25", 0.12, "fir", "pin Dupont / ferulă", "ferulă 0,25",
      [p("OPT", o), p("DK", dk)])
w("W80", 8, "0 V intrări opto", ("Modul optocuplor OPT1", "G (intrare)"), ("Șir cleme X1", "9 (0 V, sus)"), "negru", "0.25", 0.3, "fir", "ferulă 0,25", "ferulă 0,25",
  [p("OPT", "G"), (616, 816), (616, 1024), (692, 1024), p("X1", "9s")])
w("W19", 8, "HOME +24 V", ("Senzor HOME", "maro (BN)"), ("Șir cleme X1", "5 (+24 V, sus)"), "maro", "0.25", 1.0, "senzor", "cablul senzorului", "ferulă 0,25",
  [(300, 720), (WALL, 720), (560, 720), p("X1", "5s")])
w("W20", 8, "HOME semnal", ("Senzor HOME", "negru (BK)"), ("Modul optocuplor OPT1", "IN1"), "negru", "0.25", 1.0, "senzor", "cablul senzorului", "ferulă 0,25",
  [(300, 736), p("OPT", "IN1")])
w("W21", 8, "HOME 0 V", ("Senzor HOME", "albastru (BU)"), ("Șir cleme X1", "7 (0 V, sus)"), "albastru", "0.25", 1.0, "senzor", "cablul senzorului", "ferulă 0,25",
  [(300, 746), (626, 746), (626, 1036), (640, 1036), p("X1", "7s")])
w("W23", 9, "LIMITĂ NC", ("Limitator B2", "NC"), ("Modul optocuplor OPT1", "IN2"), "alb", "0.25", 2.7, "cablu", "fast-on 2,8", "ferulă 0,25",
  [(300, 756), p("OPT", "IN2")], "pe NC!")
w("W22", 9, "LIMITĂ COM", ("Limitator B2", "COM"), ("Șir cleme X1", "4 (+24 V, sus)"), "maro", "0.25", 2.7, "cablu", "fast-on 2,8", "ferulă 0,25",
  [(300, 766), (534, 766), p("X1", "4s")])
# --- pas 10: CONFIRM
w("W25", 10, "CONFIRM semnal", ("Buton CONFIRM S2", "14 (NO)"), ("Modul optocuplor OPT1", "IN4"), "galben", "0.25", 2.0, "cablu", "ferulă 0,25", "ferulă 0,25",
  [(300, 796), p("OPT", "IN4")], "cablu pupitru, miez galben")
w("W81", 10, "CONF_L → driver LED", ("Placă borne ESP32", "12"), ("Modul MOSFET Q1 (D4184)", "PWM/TRIG"), "verde", "0.25", 0.12, "fir", "ferulă 0,25", "ferulă 0,25",
  [p("DK", "12"), p("Q1", "PWM")])
w("W82", 10, "0 V driver LED", ("Modul MOSFET Q1 (D4184)", "VIN−"), ("Șir cleme X1", "8 (0 V, sus)"), "negru", "0.25", 0.3, "fir", "ferulă 0,25", "ferulă 0,25",
  [p("Q1", "VIN−"), (606, 866), (606, 1018), (666, 1018), p("X1", "8s")])
w("W26", 10, "LED buton −", ("Buton CONFIRM S2", "X2 (−)"), ("Modul MOSFET Q1 (D4184)", "OUT−"), "gri", "0.25", 2.0, "cablu", "ferulă 0,25", "ferulă 0,25",
  [(300, 894), p("Q1", "OUT−")], "miez gri")
w("W24", 10, "CONFIRM +24 V", ("Buton CONFIRM S2", "13 (NO)"), ("Șir cleme X1", "2 (+24 V, sus)"), "verde", "0.25", 2.0, "cablu", "ferulă 0,25", "ferulă 0,25",
  [(300, 912), (482, 912), p("X1", "2s")], "miez verde")
w("W27", 10, "punte LED +", ("Buton CONFIRM S2", "13"), ("Buton CONFIRM S2", "X1 (+)"), "roșu", "0.25", 0.06, "fir", "ferulă dublă", "ferulă 0,25",
  [(300, 912), (290, 912), (290, 878), (300, 878)], "punte în spatele butonului")
# --- pas 11: RS485 + display
w("W83", 11, "3,3 V → WAGO X3", ("Placă borne ESP32", "3V3 (al 2-lea)"), ("WAGO X3", "1"), "roșu", "0.25", 0.3, "fir", "ferulă 0,25", "direct în WAGO",
  [p("DK", "3V3 "), (904, 426), (904, 330), (1172, 330), (1172, 424), p("X3", "in")])
w("W84", 11, "3,3 V RS485", ("WAGO X3", "3"), ("Modul TTL-RS485 RS1", "VCC"), "roșu", "0.25", 0.12, "fir", "direct în WAGO", "pin Dupont",
  [p("X3", "o2"), (1168, 456), (1168, 566), p("RS1", "VCC")])
w("W85", 11, "RS485 RX", ("Placă borne ESP32", "40"), ("Modul TTL-RS485 RS1", "RXD"), "verde", "0.25", 0.1, "fir", "ferulă 0,25", "pin Dupont",
  [p("DK", "40"), p("RS1", "RXD")])
w("W86", 11, "RS485 TX", ("Placă borne ESP32", "39"), ("Modul TTL-RS485 RS1", "TXD"), "galben", "0.25", 0.1, "fir", "ferulă 0,25", "pin Dupont",
  [p("DK", "39"), p("RS1", "TXD")], "dacă nu comunică: inversați TXD/RXD (nu se strică nimic)")
w("W87", 11, "GND RS485", ("Modul TTL-RS485 RS1", "GND"), ("Șir cleme X1", "17 (0 V, sus)"), "negru", "0.25", 0.5, "fir", "pin Dupont", "ferulă 0,25",
  [p("RS1", "GND"), (1156, 630), (1156, 1010), (1166, 1010), p("X1", "17s")])
w("W88", 11, "+5 V display", ("Șir cleme X1", "14 (+5 V, jos)"), ("Siguranță F2 1 A", "1"), "roșu", "0.5", 0.05, "fir", "ferulă 0,5", "ferulă 0,5",
  [p("X1", "14j"), p("F2", "1")])
w("W28", 11, "+5 V display", ("Siguranță F2 1 A", "2"), ("Îmbinare S+ (pigtail roșu)", "—"), "verde", "0.5", 3.0, "cablu", "ferulă 0,5", "lipit + termo",
  [p("F2", "2"), (894, 1330), (1046, 1330)], "cablu HMI 2×2×0,5, perechea 2, miez verde")
w("W29", 11, "GND display", ("Șir cleme X1", "20 (0 V, jos)"), ("Îmbinare S− (pigtail negru)", "—"), "galben", "0.5", 3.0, "cablu", "ferulă 0,5", "lipit + termo",
  [p("X1", "20j"), (1244, 1296), (1062, 1296), (1062, 1314)], "perechea 2, miez galben")
w("W30", 11, "ecran cablu HMI", ("Șir cleme X1", "21 (0 V, jos)"), ("Cablu HMI", "tresa"), "tresă", "0.25", 0.1, "cablu", "ferulă 0,25", "—",
  [p("X1", "21j"), (1270, 1240)], "ecranul doar la cutie; la display se taie")
w("W31", 11, "RS485 A", ("Modul TTL-RS485 RS1", "A+"), ("Display HMI", "RS485 A"), "alb", "0.5", 3.0, "cablu", "șurub modul", "ferulă 0,5",
  [p("RS1", "A+"), (1420, 590), (1420, 1330)], "perechea 1, miez alb")
w("W32", 11, "RS485 B", ("Modul TTL-RS485 RS1", "B−"), ("Display HMI", "RS485 B"), "maro", "0.5", 3.0, "cablu", "șurub modul", "ferulă 0,5",
  [p("RS1", "B−"), (1400, 610), (1400, 1330)], "perechea 1, miez maro")
w("W33", 11, "+5 V display", ("Îmbinare S+", "—"), ("Display HMI", "USB-C VBUS"), "roșu", "0.5", 0.2, "pigtail", "lipit + termo", "mufă USB-C",
  [(1046, 1330), (1046, 1380), (1110, 1380)], "pigtail USB-C (DISPLAY.md §4)")
w("W34", 11, "GND display", ("Îmbinare S−", "—"), ("Display HMI", "USB-C GND"), "negru", "0.5", 0.2, "pigtail", "lipit + termo", "mufă USB-C",
  [(1062, 1314), (1062, 1368), (1110, 1368)], "")
# --- pas 12: buzzer + LED
w("W89", 12, "BUZ → driver", ("Placă borne ESP32", "21"), ("Modul MOSFET Q2 (D4184)", "PWM/TRIG"), "galben", "0.25", 0.1, "fir", "ferulă 0,25", "ferulă 0,25",
  [p("DK", "21"), p("Q2", "PWM")])
w("W90", 12, "0 V driver buzzer", ("Modul MOSFET Q2 (D4184)", "VIN−"), ("Șir cleme X1", "18 (0 V, sus)"), "negru", "0.25", 0.3, "fir", "ferulă 0,25", "ferulă 0,25",
  [p("Q2", "VIN−"), (1316, 854), (1316, 1004), (1192, 1004), p("X1", "18s")])
w("W91", 12, "buzzer −", ("Buzzer activ 5 V BZ1", "−"), ("Modul MOSFET Q2 (D4184)", "OUT−"), "negru", "0.25", 0.1, "fir", "lipit + termo", "ferulă 0,25",
  [p("Q2", "OUT−"), (1360, 880), (1360, 872), p("BZ1", "−")])
w("W92", 12, "buzzer +5 V", ("Șir cleme X1", "13 (+5 V, sus)"), ("Buzzer activ 5 V BZ1", "+"), "roșu", "0.25", 0.5, "fir", "ferulă 0,25", "lipit + termo",
  [p("X1", "13s"), (868, 1032), (1380, 1032), (1380, 848), p("BZ1", "+")])
w("W93", 12, "LED date", ("Placă borne ESP32", "47"), ("Bandă WS2812B", "DIN"), "galben", "0.25", 0.3, "fir", "ferulă 0,25", "lipit",
  [p("DK", "47"), (1146, 816), (1146, 770), p("LED", "DIN")])
w("W94", 12, "LED +5 V (prin D1)", ("Șir cleme X1", "12 (+5 V, sus)"), ("Bandă WS2812B", "5V"), "roșu", "0.25", 0.5, "fir", "ferulă 0,25", "lipit",
  [p("X1", "12s"), (842, 1044), (1340, 1044), (1340, 750), p("LED", "5V")], "dioda D1 1N5819 lipită în fir (anod spre X1), tub termo")
w("W95", 12, "LED 0 V", ("Bandă WS2812B", "GND"), ("Șir cleme X1", "19 (0 V, sus)"), "negru", "0.25", 0.5, "fir", "lipit", "ferulă 0,25",
  [p("LED", "GND"), (1326, 786), (1326, 1016), (1218, 1016), p("X1", "19s")])
# --- pas 13: opționale
w("W96", 13, "ENC_B", ("Placă-adaptor PA1", "ENC_B"), ("Placă borne ESP32", "15"), "alb", "0.14", 0.12, "fir", "ferulă 0,25", "ferulă 0,25", [p("PA1", "ENC_B"), p("DK", "15")], "opțional")
w("W97", 13, "ENC_Z", ("Placă-adaptor PA1", "ENC_Z"), ("Placă borne ESP32", "16"), "galben", "0.14", 0.12, "fir", "ferulă 0,25", "ferulă 0,25", [p("PA1", "ENC_Z"), p("DK", "16")], "opțional")
w("W98", 13, "ENC_A", ("Placă-adaptor PA1", "ENC_A"), ("Placă borne ESP32", "14"), "verde", "0.14", 0.3, "fir", "ferulă 0,25", "ferulă 0,25",
  [p("PA1", "ENC_A"), (836, 680), (836, 894), p("DK", "14")], "opțional")
for (wid, pin, col, nm) in (("W38", "E+", "roșu", "+3V3"), ("W39", "E−", "negru", "0V"), ("W40", "EA", "verde", "A"), ("W41", "EB", "alb", "B"),
                            ("W42", "EZ", "galben", "Z"), ("W43", "ESH", "tresă", "ecran")):
    w(wid, 13, f"encoder {nm}", ("Cap encoder", nm), ("Placă-adaptor PA1", pin), col, "0.14", 1.5, "senzor", "cablul encoderului", "ferulă 0,25",
      [(300, p("PA1", pin)[1]), p("PA1", pin)], "OPȚIONAL; AS5311 alimentat la 3,3 V (fără convertor de nivel)")
w("W99", 13, "3,3 V sondă", ("WAGO X3", "2"), ("Adaptor DS18B20", "VCC"), "roșu", "0.25", 0.05, "fir", "direct în WAGO", "pin Dupont", [p("X3", "o1"), p("DS", "VCC")], "opțional")
w("W100", 13, "TEMP", ("Placă borne ESP32", "2"), ("Adaptor DS18B20", "DAT"), "galben", "0.25", 0.1, "fir", "ferulă 0,25", "pin Dupont", [p("DK", "2"), p("DS", "DAT")], "opțional")
w("W101", 13, "GND sondă", ("Placă borne ESP32", "GND (dreapta sus)"), ("Adaptor DS18B20", "GND"), "negru", "0.25", 0.1, "fir", "ferulă 0,25", "pin Dupont", [p("DK", "GND"), p("DS", "GND")], "opțional")
for (wid, pin, col, nm, x) in (("W44", "t+", "roșu", "VDD", 1360), ("W45", "tD", "galben", "DQ", 1340), ("W46", "t−", "negru", "GND", 1320)):
    y = p("DS", pin)[1]
    w(wid, 13, f"DS18B20 {nm}", ("Sondă DS18B20", nm), ("Adaptor DS18B20", pin), col, "0.14", 0.5, "senzor", "cablul sondei", "șurub adaptor",
      [(x, 96), (x, y), p("DS", pin)], "opțional")

STEPS = [
    (1, "Placa de montaj: modulele, șina DIN, șirul de cleme", {"DK", "PA1", "OPT", "Q1", "K1", "U1", "F1", "F2", "X1", "X3", "RS1", "Q2", "LED", "BZ1", "DS"}),
    (2, "Alimentare 24 V: J1b → F1 → șirul de cleme X1", {"J1b", "F1", "X1"}),
    (3, "Convertorul 5 V (LM2596) — reglat la 5,10 V", {"U1", "X1"}),
    (4, "ESP32-S3 pe placa de borne: 5 V și GND", {"DK", "X1"}),
    (5, "Placa-adaptor driver PA1 (TMC2209) — semnale", {"PA1", "DK"}),
    (6, "Lanțul E-STOP, releul K1 și alimentarea motorului", {"K1", "PA1", "X1", "pup", "OPT"}),
    (7, "Motorul NEMA 17 prin GX16", {"gx16", "motor", "PA1"}),
    (8, "Modulul optocuplor + senzorul HOME", {"OPT", "home", "DK", "PA1", "X1"}),
    (9, "Limitatorul de capăt", {"OPT", "limit", "X1"}),
    (10, "Butonul CONFIRM + driverul LED Q1", {"OPT", "Q1", "pup", "DK", "X1"}),
    (11, "RS485 + display HMI", {"RS1", "X3", "F2", "hmi", "DK", "X1"}),
    (12, "Buzzer + LED-uri de stare", {"Q2", "BZ1", "LED", "DK", "X1"}),
    (13, "Encoder și DS18B20 (opționale)", {"enc", "ds", "DS", "PA1", "DK", "X3"}),
    (14, "Verificări finale", None),
]


# ------------------------------------------------------------------ desen
def segs(pts):
    return [(pts[i], pts[i + 1]) for i in range(len(pts) - 1)]


def hop_path(pts, others):
    """Traseu SVG cu punți (semicerc r=5) acolo unde un segment orizontal traversează un segment vertical al altui fir."""
    d = f"M {pts[0][0]} {pts[0][1]}"
    for (a, b) in segs(pts):
        if a[1] == b[1] and a[0] != b[0]:
            y = a[1]
            lo, hi = sorted((a[0], b[0]))
            xs = sorted({x for (vx, y1, y2) in others if lo + 7 < vx < hi - 7 and min(y1, y2) + 3 < y < max(y1, y2) - 3 for x in [vx]},
                        reverse=a[0] > b[0])
            sgn = 1 if b[0] > a[0] else -1
            for x in xs:
                d += f" L {x - 5 * sgn} {y} A 5 5 0 0 {1 if sgn > 0 else 0} {x + 5 * sgn} {y}"
        d += f" L {b[0]} {b[1]}"
    return d


def verticals(exclude):
    out = []
    for wr in WM:
        if wr[0] == exclude:
            continue
        for (a, b) in segs(wr[11]):
            if a[0] == b[0] and a[1] != b[1]:
                out.append((a[0], a[1], b[1]))
    return out


def draw_w(s, wr, on):
    pts = wr[11]
    d = hop_path(pts, verticals(wr[0]))
    col = wr[5]
    if not on:
        s.raw(f'<path d="{d}" fill="none" stroke="{GREY}" stroke-width="2"/>')
        return
    c, outl = COL[col]
    if col == "tresă":
        s.raw(f'<path d="{d}" fill="none" stroke="{c}" stroke-width="3.6" stroke-dasharray="2 2"/>')
    else:
        if outl:
            s.raw(f'<path d="{d}" fill="none" stroke="{outl}" stroke-width="5"/>')
        s.raw(f'<path d="{d}" fill="none" stroke="{c}" stroke-width="{3.2 if outl else 3.6}"/>')
    for (x, y) in (pts[0], pts[-1]):
        s.raw(f'<circle cx="{x}" cy="{y}" r="3.2" fill="{c if col != "alb" else "#fff"}" stroke="#222" stroke-width="1"/>')


LABEL_AT = {"W92": (2, 0.6), "W94": (2, 0.25)}    # id -> (index segment, poziție 0..1)


def label(s, wr):
    wid, col, sec, pts = wr[0], wr[5], wr[6], wr[11]
    ss = segs(pts)
    if wid in LABEL_AT:
        i, off = LABEL_AT[wid]
    else:
        i = max(range(len(ss)), key=lambda k: abs(ss[k][1][0] - ss[k][0][0]) + abs(ss[k][1][1] - ss[k][0][1]))
        off = 0.5
    (x1, y1), (x2, y2) = ss[i]
    L = abs(x2 - x1) + abs(y2 - y1)
    txt = f"{wid} {col} {sec.replace('.', ',')}"
    lw = 4.3 * len(txt) + 6
    if L < lw + 10:
        txt = wid
        lw = 4.6 * len(txt) + 6
    if y1 == y2:
        cx = x1 + (x2 - x1) * off
        s.raw(f'<rect x="{cx - lw / 2:.1f}" y="{y1 - 6}" width="{lw:.1f}" height="12" rx="3" fill="#fff" stroke="#333" stroke-width="0.7"/>')
        s.text(cx, y1 + 3.3, txt, 7.5, "middle", col="#111", weight="bold")
    else:
        cy = y1 + (y2 - y1) * off
        s.raw(f'<g transform="translate({x1} {cy:.1f}) rotate(-90)"><rect x="{-lw / 2:.1f}" y="-6" width="{lw:.1f}" height="12" rx="3" fill="#fff" stroke="#333" stroke-width="0.7"/>'
              f'<text x="0" y="3.3" font-size="7.5" text-anchor="middle" font-family="DejaVu Sans, Arial" font-weight="bold" fill="#111">{txt}</text></g>')


def module(d, name, ref, sub, fill, pinlabels=True, dash=None):
    spec = pins[name]
    x0, y0, x1, y1 = spec["box"]
    d.box(name, x0, y0, x1 - x0, y1 - y0, f=fill, rx=4, dash=dash)
    for side in ("L", "R", "T", "B"):
        for k, v in spec.get(side, {}).items():
            x, y = P[(name, k)]
            d.term(name, x, y, 2.6)
            if not pinlabels:
                continue
            lab = k.strip()
            if side == "L":
                d.t(name, x + 5, y + 3, lab, 7)
            elif side == "R":
                d.t(name, x - 5, y + 3, lab, 7, "end")
            elif side == "T":
                d.t(name, x, y + 11, lab, 7, "middle")
            else:
                d.t(name, x, y - 5, lab, 7, "middle")
    return x0, y0, x1, y1


def components(d):
    s = d.s
    bx0, by0, bx1, by1 = BOX
    s.rect(bx0, by0, bx1 - bx0, by1 - by0, col="#455a64", sw=2.2, rx=10, fill="#fcfcfd")
    s.text(bx0 + 12, by0 + 20, "CUTIA OD-CTRL — varianta KIT DIY cu MODULE (placă de montaj + șină DIN)", 10.5, "start", col="#455a64", weight="bold")
    # devkit pe placa de borne
    d.box("DK", 905, 382, 210, 584, f="#dfe9f3", rx=5)
    d.box("DK", 945, 392, 130, 564, f="#e3f2fd", rx=3)
    d.t("DK", 1010, 650, "U4 ESP32-S3", 9, "middle", weight="bold")
    d.t("DK", 1010, 663, "DevKitC-1", 8.5, "middle")
    d.t("DK", 1010, 678, "pe placa de borne", 7.5, "middle", col=BLOCK)
    d.t("DK", 1010, 690, "BK1 (44 pini)", 7.5, "middle", col=BLOCK)
    d.t("DK", 1010, 960, "USB spre jos", 7, "middle", col=BLOCK)
    for i, n in enumerate(DK_L):
        x, y = P[("DK", n)]
        d.term("DK", x, y, 2.6)
        d.t("DK", x + 6, y + 3, n.strip(), 7, weight="bold")
        if DK_LN[i]:
            d.t("DK", x + 22, y + 3, DK_LN[i], 6.5, col=BLOCK)
    for i, n in enumerate(DK_R):
        x, y = P[("DK", n)]
        d.term("DK", x, y, 2.6)
        d.t("DK", x - 6, y + 3, n.strip(), 7, "end", weight="bold")
        if DK_RN[i]:
            d.t("DK", x - 24, y + 3, DK_RN[i], 6.5, "end", col=BLOCK)
    # PA1
    module(d, "PA1", "PA1", "", "#ede7f6")
    d.t("PA1", 725, 384, "PA1 placă-adaptor driver", 8.5, "middle", weight="bold")
    d.t("PA1", 725, 396, "(cablaj de test 5×7 cm)", 7, "middle", col=BLOCK)
    s.rect(690, 420, 70, 110, col=d.ink("PA1"), fill=d.fill("PA1", "#d1c4e9"), sw=1, rx=2)
    d.t("PA1", 725, 470, "TMC2209", 8, "middle", weight="bold")
    d.t("PA1", 725, 482, "pe barete", 7, "middle")
    d.t("PA1", 725, 548, "100 µF/50 V pe VM", 6.5, "middle", col=BLOCK)
    d.t("PA1", 725, 558, "EN 10k→3V3, UART 1k", 6.5, "middle", col=BLOCK)
    d.t("PA1", 725, 568, "DIAG 100k→GND", 6.5, "middle", col=BLOCK)
    d.t("PA1", 725, 578, "VS = VM/11", 6.5, "middle", col=BLOCK)
    d.t("PA1", 725, 640, "trecere encoder", 6.5, "middle", col=BLOCK)
    module(d, "OPT", "OPT1", "", "#fff3e0")
    d.t("OPT", 725, 770, "OPT1 4× PC817", 8, "middle", weight="bold")
    d.t("OPT", 725, 782, "24 V → 3,3 V", 7, "middle")
    module(d, "Q1", "Q1", "", "#e8f5e9")
    d.t("Q1", 725, 872, "Q1 D4184", 8, "middle", weight="bold")
    d.t("Q1", 725, 884, "LED buton", 7, "middle")
    module(d, "K1", "K1", "", "#fff8e1")
    d.t("K1", 720, 958, "K1 releu 24 V", 8, "middle", weight="bold")
    d.t("K1", 720, 970, "MY2N + PYF08A", 7, "middle")
    d.t("K1", 720, 982, "(pe șina DIN)", 7, "middle", col=BLOCK)
    module(d, "U1", "U1", "", "#fff8e1")
    d.t("U1", 547, 1150, "U1 LM2596", 8, "middle", weight="bold")
    d.t("U1", 547, 1162, "reglat 5,10 V", 7, "middle")
    module(d, "F1", "F1", "", "#fff", pinlabels=False)
    d.t("F1", 436, 1140, "F1 T3,15A", 7.5, "end", weight="bold")
    d.t("F1", 436, 1150, "portsig. DIN", 7, "end")
    module(d, "F2", "F2", "", "#fff", pinlabels=False)
    d.t("F2", 914, 1146, "F2 F1A (display)", 7.5, weight="bold")
    module(d, "X3", "X3", "", "#ffe0b2", pinlabels=False)
    d.t("X3", 1150, 478, "X3", 7.5, "middle", weight="bold")
    d.t("X3", 1150, 488, "WAGO 3V3", 6.5, "middle")
    module(d, "DS", "DS", "", "#e0f2f1", dash="5 3")
    d.t("DS", 1235, 485, "adaptor DS18B20", 7.5, "middle", weight="bold")
    d.t("DS", 1235, 496, "(opțional)", 7, "middle", col=BLOCK)
    module(d, "RS1", "RS1", "", "#e3f2fd")
    d.t("RS1", 1240, 640, "RS1 TTL↔RS485", 7.5, "middle", weight="bold")
    module(d, "LED", "LED", "", "#cfd8dc")
    d.t("LED", 1240, 768, "3× WS2812B", 7.5, "middle", weight="bold")
    d.t("LED", 1240, 780, "(în capac)", 7, "middle")
    module(d, "Q2", "Q2", "", "#e8f5e9")
    d.t("Q2", 1240, 882, "Q2 D4184 buzzer", 7, "middle", weight="bold")
    module(d, "BZ1", "BZ1", "", "#333", pinlabels=False)
    d.t("BZ1", 1460, 900, "BZ1 buzzer", 7.5, "middle", weight="bold")
    d.t("BZ1", 1460, 910, "activ 5 V", 7, "middle")
    d.t("BZ1", 1436, 851, "+", 8, weight="bold", col="#fff" if d.on("BZ1") else GREYT)
    d.t("BZ1", 1436, 875, "−", 8, weight="bold", col="#fff" if d.on("BZ1") else GREYT)
    # D1 pe firul W94
    s.raw(f'<rect x="1333" y="900" width="14" height="22" fill="{d.fill("LED", "#555")}" stroke="{d.ink("LED")}" stroke-width="1"/>')
    d.t("LED", 1350, 915, "D1", 7, weight="bold")
    # șirul de cleme X1
    d.t("X1", 1290, 1070, "X1 = șir de cleme DIN 2,5 mm²", 7.5, weight="bold")
    d.t("X1", 1290, 1081, "cu punți (pieptene):", 7.5)
    d.t("X1", 1290, 1092, "1–6 +24 V · 7–11 0 V", 7.5)
    d.t("X1", 1290, 1103, "12–15 +5 V · 16–21 0 V", 7.5)
    grp_col = {"+24": "#ffcdd2", "0V": "#bbdefb", "+5V": "#ffe0b2"}
    for n, (x, g) in X1.items():
        d.box("X1", x - 11, XT - 6, 22, XB - XT + 12, f=grp_col[g], rx=2, sw=1)
        d.term("X1", x, XT, 2.4)
        d.term("X1", x, XB, 2.4)
        d.t("X1", x, XT + 23, str(n), 7.5, "middle", weight="bold")
    for g, (a, b) in (("+24 V", (1, 6)), ("0 V", (7, 11)), ("+5 V", (12, 15)), ("0 V", (16, 21))):
        xa, xb = X1[a][0], X1[b][0]
        s.line(xa, XT + 30, xb, XT + 30, col=d.ink("X1"), w=2.2)
    # treceri perete
    d.box("j1b", 446, 1244, 40, 14, f="#bdbdbd", rx=3)
    d.t("j1b", 492, 1268, "J1b mufă DC (sursa 24 V, pasul 1 din CABLARE.md)", 7.5)
    d.box("gx16", 420, 408, 12, 104, f="#b0bec5", rx=3)
    d.t("gx16", 426, 404, "GX16-4", 7.5, "middle", weight="bold")
    for nm, y0, h, txt in (("G5", 530, 98, "G5"), ("G1", 712, 40, "G1"), ("G2", 750, 22, "G2"), ("G3", 772, 186, "G3")):
        d.box(nm, 414, y0, 12, h, f="#90a4ae", rx=3)
        d.t(nm, 410, y0 + 10, txt, 7.5, "end", weight="bold")
    d.box("G4", 880, 1244, 560, 12, f="#90a4ae", rx=3)
    d.t("G4", 1446, 1268, "G4 cablu HMI", 7.5, weight="bold")
    d.box("G6", 1310, 104, 60, 12, f="#90a4ae", rx=3)
    d.t("G6", 1376, 113, "G6", 7.5, weight="bold")

    # ---------------- exterior stânga
    d.box("motor", 170, 400, 100, 100, f="#455a64", rx=6)
    d.t("motor", 220, 445, "M1 NEMA 17", 8.5, "middle", weight="bold", col="#fff")
    for i, (c, nm) in enumerate((("negru", "A+"), ("verde", "A−"), ("roșu", "B+"), ("albastru", "B−"))):
        y = 420 + 20 * i
        hexc = COL[c][0] if d.on("motor") else GREY
        s.raw(f'<path d="M 270 {y} L 300 {y}" stroke="{hexc}" stroke-width="3"/>')
        s.raw(f'<rect x="296" y="{y - 4}" width="8" height="8" fill="#fff" stroke="{d.ink("motor")}" stroke-width="1"/>')
    d.t("motor", 60, 420, "Bobina A: negru–verde ≈ 1,4 Ω", 7.5)
    d.t("motor", 60, 432, "Bobina B: roșu–albastru ≈ 1,4 Ω", 7.5)
    d.box("enc", 170, 530, 130, 100, f="#e0f2f1", rx=4, dash="5 3")
    d.t("enc", 235, 575, "Cap encoder", 8.5, "middle", weight="bold")
    d.t("enc", 235, 588, "AS5311 la 3,3 V", 7.5, "middle")
    d.t("enc", 235, 600, "(OPȚIONAL)", 7.5, "middle", col=BLOCK)
    d.box("home", 170, 712, 130, 40, f="#ffd54f", rx=10)
    d.t("home", 235, 728, "B1 HOME M12", 8.5, "middle", weight="bold")
    d.t("home", 235, 742, "PNP NO (…/BY)", 7.5, "middle")
    d.box("limit", 170, 750, 130, 20, f="#ef9a9a", rx=3)
    d.t("limit", 235, 764, "B2 LIMITĂ (NC/COM)", 7.5, "middle", weight="bold")
    # pupitru
    d.box("pup", 60, 772, 240, 210, f="#fffde7", rx=8)
    d.t("pup", 70, 790, "PUPITRU (cutie 2 posturi,", 8, weight="bold")
    d.t("pup", 70, 801, "vedere din spate)", 8, weight="bold")
    s.raw(f'<circle cx="115" cy="880" r="34" fill="{d.fill("pup", "#d32f2f")}" stroke="{d.ink("pup")}" stroke-width="1.4"/>')
    d.t("pup", 115, 884, "S1 E-STOP", 7.5, "middle", col="#fff" if d.on("pup") else GREYT, weight="bold")
    s.raw(f'<circle cx="190" cy="940" r="28" fill="{d.fill("pup", "#66bb6a")}" stroke="{d.ink("pup")}" stroke-width="1.4"/>')
    d.t("pup", 190, 944, "S2 CONFIRM", 6.5, "middle", weight="bold")
    d.box("pup", 238, 768, 62, 196, f="#fff", rx=2, sw=1)
    for y, nm in ((776, "S1 12"), (796, "S2 14"), (878, "S2 X1"), (894, "S2 X2"), (912, "S2 13"), (926, "S1 11"), (950, "S1 12")):
        d.term("pup", 300, y, 2.6)
        d.t("pup", 282, y + 3, nm, 7, "end", weight="bold")
    d.t("pup", 70, 970, "S1.12: două fire (W09 + W68),", 7, col=BLOCK)
    d.t("pup", 70, 979, "ferulă dublă", 7, col=BLOCK)
    # display
    d.box("hmi", 1110, 1310, 350, 150, f="#263238", rx=8)
    s.raw(f'<rect x="1200" y="1350" width="200" height="90" rx="3" fill="{"#4fc3f7" if d.on("hmi") else "#e6e6e6"}"/>')
    d.t("hmi", 1300, 1392, "HMI1 Waveshare 4,3\"", 9, "middle", weight="bold", col="#0d2b3e")
    d.box("hmi", 1390, 1316, 40, 14, f="#2e7d32", rx=2)
    d.t("hmi", 1410, 1342, "B   A", 7, "middle", col="#fff" if d.on("hmi") else GREYT, weight="bold")
    d.box("hmi", 1110, 1360, 10, 26, f="#9e9e9e", rx=2)
    d.t("hmi", 1124, 1452, "USB-C (5 V)", 7, col="#fff" if d.on("hmi") else GREYT)
    for (x, y, nm) in ((1046, 1330, "S+"), (1062, 1314, "S−")):
        s.raw(f'<rect x="{x - 5}" y="{y - 5}" width="10" height="10" fill="#fff" stroke="{d.ink("hmi")}" stroke-width="1.1"/>')
        d.t("hmi", x - 8, y + 3, nm, 7, "end", weight="bold")
    # sonda DS18B20 deasupra cutiei
    d.box("ds", 1296, 78, 88, 18, f="#e0f2f1", rx=4, dash="5 3")
    d.t("ds", 1290, 91, "sonda B3 DS18B20 (opț.)", 7, "end", weight="bold")


def legend(s):
    x0, y0 = 1545, 60
    s.rect(x0, y0, 520, 1270, col="#90a4ae", sw=1, rx=6, fill="#fff")
    y = y0 + 22
    s.text(x0 + 12, y, "VARIANTA KIT DIY — DIN MODULE (fără PCB)", 11, col="#14365c", weight="bold")
    s.note(x0 + 12, y + 20, [
        "Pentru primul exemplar construit acasă. Varianta „produs asamblat”",
        "folosește placa OD-CTRL (PCB: de proiectat în KiCad — etapa următoare).",
        "Exteriorul (sursă, motor, senzori, pupitru, display) e identic:",
        "vezi cablare-complet.pdf și CABLARE.md pașii 1, 7–11.",
        "Firele W08…W46 = aceleași miezuri de cablu ca în CABLARE.md;",
        "W47…W101 = firele noi din cutie, între module.",
        "Încrucișare cu „punte” (semicerc) = firele NU se ating.",
        "○ = bornă / pin; contur punctat = opțional."], 8.5, "#222", 13)
    y += 140
    s.text(x0 + 12, y, "MODULE", 11, col="#14365c", weight="bold")
    s.note(x0 + 12, y + 18, [
        "U4  ESP32-S3-DevKitC-1 N8R8 pe placă de borne 44 pini (BK1)",
        "PA1 placă-adaptor driver (cablaj de test 5×7, construită de dvs.):",
        "    soclu TMC2209, 100 µF/50 V pe VM, 10 kΩ EN→3V3,",
        "    1 kΩ TX→PDN_UART, 100 kΩ DIAG→GND, divizor VM 100k/10k",
        "OPT1 modul 4 canale PC817 (intrare 24 V, ieșire 3,3 V)",
        "Q1, Q2 module MOSFET D4184 (intrare 3,3 V, neizolate)",
        "K1  releu MY2N 24 V c.c. (2 contacte) + soclu PYF08A pe DIN",
        "U1  modul LM2596 reglabil (reglat 5,10 V înainte de montaj)",
        "RS1 modul TTL↔RS485 3,3 V cu direcție automată",
        "X1  cleme DIN 2,5 mm² + punți; X3 WAGO 221-413",
        "F1  portsiguranță DIN 5×20 T3,15 A; F2 port. 5×20 F1 A",
        "BZ1 buzzer activ 5 V; D1 1N5819 (LED-urile la ~4,7 V)"], 8.5, "#222", 13)
    y += 200
    s.text(x0 + 12, y, "DIFERENȚE FAȚĂ DE PCB (firmware!)", 11, col=RED, weight="bold")
    s.note(x0 + 12, y + 18, [
        "1. EN (GPIO6) ACTIV LOW: LOW = driver pornit.",
        "   10 kΩ pe PA1 ține driverul oprit la pornire.",
        "2. VIN_SENSE (GPIO1) măsoară VM, după K1:",
        "   cu E-STOP apăsat citește 0 V (normal).",
        "3. Buzzer ACTIV: HIGH = sună (fără tonuri LEDC).",
        "4. RS485 cu direcție automată: GPIO13 (DE) nelegat.",
        "5. Senzor HOME PNP (LJ12A3-4-Z/BY): nivelurile la",
        "   GPIO rămân ca la PCB (LOW = la home).",
        "Restul pinilor și polarităților: identice (PINOUT.md)."], 8.5, "#222", 13)
    y += 150
    s.text(x0 + 12, y, "CULORI", 11, col="#14365c", weight="bold")
    items = [("roșu", "+24 V / +5 V / +3,3 V"), ("negru", "0 V / GND"), ("galben", "STEP, date"), ("verde", "DIR, CONF_L"),
             ("albastru", "EN"), ("alb", "TX, LIMIT"), ("maro", "RX"), ("gri", "DIAG, HOME"), ("roz", "VS, ESTOP"), ("tresă", "ecran")]
    for i, (c, txt) in enumerate(items):
        yy = y + 18 + i * 17
        hexc, outl = COL[c]
        if c == "tresă":
            s.raw(f'<path d="M {x0 + 14} {yy} L {x0 + 60} {yy}" stroke="{hexc}" stroke-width="4" stroke-dasharray="2 2"/>')
        else:
            if outl:
                s.raw(f'<path d="M {x0 + 14} {yy} L {x0 + 60} {yy}" stroke="{outl}" stroke-width="6"/>')
            s.raw(f'<path d="M {x0 + 14} {yy} L {x0 + 60} {yy}" stroke="{hexc}" stroke-width="{4 if outl else 5}"/>')
        s.text(x0 + 70, yy + 3.5, f"{c} — {txt}", 8.5)
    y += 200
    s.text(x0 + 12, y, "REGULI", 11, col=RED, weight="bold")
    s.note(x0 + 12, y + 18, [
        "• Totul se cablează cu sursa scoasă din priză.",
        "• Ferule pe orice fir liţat în borne cu șurub.",
        "• Pe pinii modulelor (barete): mufe Dupont mamă",
        "  sertizate + tub termo, sau lipit direct — nu răsucit.",
        "• Un fir pe clemă (excepție: ferulă dublă unde scrie).",
        "• Nu se leagă nimic de fierăstrău.",
        "• Ecranele (tresă) doar la capătul din cutie."], 8.5, "#222", 13)


def build(hl_comps=None, hl_wires=None, full=False, title="", step=None):
    s = Sheet(W_, H_)
    s.frame(title, step or 1, 14 if step else 1, "A", "2026-12-22", "cablare-module.svg" if not step else f"pasi-module/pas-{step:02d}.svg",
            sub="Cablare kit DIY (module)", gen="tools/gen_cablare_module.py")
    d = D(s, hl_comps, hl_wires, full)
    legend(s)
    for wr in WM:
        if not (full or wr[0] in hl_wires):
            draw_w(s, wr, False)
    components(d)
    for wr in WM:
        if full or wr[0] in hl_wires:
            draw_w(s, wr, True)
    for wr in WM:
        if full or wr[0] in hl_wires:
            label(s, wr)
    if step:
        s.rect(440, 40, 1080, 34, col="#14365c", fill="#14365c", rx=6)
        s.text(452, 63, f"KIT DIY — PASUL {step} / 14 — {title}", 15, col="#fff", weight="bold")
    return s


def write(s, base):
    pth = os.path.join(HW, base + ".svg")
    os.makedirs(os.path.dirname(pth), exist_ok=True)
    open(pth, "w", encoding="utf-8").write(s.svg())
    import cairosvg
    cairosvg.svg2png(url=pth, write_to=os.path.join(HW, base + ".png"), output_width=2730 if "module" in base and "pasi" not in base else 2100)
    if "pasi" not in base:
        cairosvg.svg2pdf(url=pth, write_to=os.path.join(HW, base + ".pdf"), output_width=1683.8, output_height=1202.7)


def check():
    """Semnalează suprapuneri coliniare între fire diferite (erori de traseu)."""
    probs = []
    S = [(wr[0], a, b) for wr in WM for (a, b) in segs(wr[11])]
    for i in range(len(S)):
        for j in range(i + 1, len(S)):
            ia, a1, a2 = S[i]
            ib, b1, b2 = S[j]
            if ia == ib:
                continue
            if a1[0] == a2[0] == b1[0] == b2[0]:
                lo = max(min(a1[1], a2[1]), min(b1[1], b2[1]))
                hi = min(max(a1[1], a2[1]), max(b1[1], b2[1]))
                if hi - lo > 1:
                    probs.append((ia, ib, "vertical", a1[0], lo, hi))
            if a1[1] == a2[1] == b1[1] == b2[1]:
                lo = max(min(a1[0], a2[0]), min(b1[0], b2[0]))
                hi = min(max(a1[0], a2[0]), max(b1[0], b2[0]))
                if hi - lo > 1:
                    probs.append((ia, ib, "orizontal", a1[1], lo, hi))
    for pr in probs:
        print("SUPRAPUNERE", pr)
    return probs


def main():
    check()
    write(build(full=True, title="Cablare kit DIY — module, fir cu fir"), "cablare-module")
    for n, title, comps in STEPS:
        ws = {wr[0] for wr in WM if wr[1] == n}
        if comps is None:
            write(build(full=True, title=title, step=n), f"pasi-module/pas-{n:02d}")
        else:
            write(build(hl_comps=comps, hl_wires=ws, title=title, step=n), f"pasi-module/pas-{n:02d}")
    with open(os.path.join(HW, "lista-fire-module.csv"), "w", newline="", encoding="utf-8") as f:
        cw = csv.writer(f)
        cw.writerow(["Fir", "Pas", "Circuit", "De_la_componenta", "De_la_pin", "La_componenta", "La_pin", "Culoare", "Sectiune_mm2", "AWG",
                     "Lungime_m", "Tip", "Terminatie_de_la", "Terminatie_la", "Nota"])
        for r in sorted(WM, key=lambda r: (r[1], int(r[0][1:]))):
            cw.writerow([r[0], r[1], r[2], r[3][0], r[3][1], r[4][0], r[4][1], r[5], r[6], AWG.get(r[6], ""), r[7], r[8], r[9], r[10], r[12]])
    print(f"OK cablare-module + {len(STEPS)} pași, {len(WM)} fire")




# =============================================================================================
# CABLARE-MODULE.md
# =============================================================================================
DOC = {
    1: dict(unelte="placă de montaj (aluminiu 2 mm / PCB FR4 / placaj 6 mm) 260×200 mm, 15 cm șină DIN 35 mm, distanțiere M3×10, șuruburi M3, burghiu 3,2 mm",
            fa=["Așezați modulele pe placa de montaj exact ca în desen (stânga: PA1, OPT1, Q1, K1; centru: ESP32 pe placa de borne; dreapta: RS1, Q2, adaptor DS18B20; "
                "jos: șina DIN cu F1, F2, K1 și șirul de cleme X1). Marcați găurile, găuriți, montați modulele pe distanțiere M3 (nimic metalic sub module!).",
                "**Construiți placa-adaptor PA1** (cablaj de test 5×7 cm, lipire ~40 puncte): două barete mamă 1×8 (soclul TMC2209, cu orientarea EN/VM marcată), "
                "electrolitic 100 µF/50 V între VM și GND chiar lângă soclu (minus la GND!), 10 kΩ între EN și 3V3, 1 kΩ între borna TX și pinul PDN_UART, "
                "fir direct între borna RX și PDN_UART, 100 kΩ între DIAG și GND, MS1 și MS2 la GND (adresa UART 0), divizor VS: 100 kΩ din VM, 10 kΩ la GND, 100 nF pe VS; "
                "trecerea encoderului: E+→3V3, E−→GND, EA/EB/EZ direct la bornele ENC_A/ENC_B/ENC_Z, ESH→GND. Borne cu șurub 3,5 mm pe margini, ca în desen; "
                "scrieți cu marker numele fiecărei borne.",
                "Montați pe șina DIN: portsiguranțele F1 (T 3,15 A) și F2 (F 1 A), soclul PYF08A al lui K1, apoi clemele X1.1…X1.21 cu capetele de capăt; "
                "puneți punțile (pieptenii) pe 1–6, 7–11, 12–15, 16–21. Lipiți etichetele de pe desen pe fiecare grup (+24 V / 0 V / +5 V / 0 V)."],
            verifica=["Ohmmetru, nimic alimentat: între oricare două grupe de cleme X1 (+24, 0 V, +5 V) — întrerupt; în interiorul unui grup ≈ 0 Ω.",
                      "PA1: VM–GND > 10 kΩ (crește — se încarcă condensatorul); EN–3V3 ≈ 10 kΩ; TX–RX ≈ 1 kΩ; VS–GND ≈ 9 kΩ."],
            greseli=["Electrolitul montat invers (explodează la 24 V).", "Modul cu pini lipiți direct pe placa de montaj metalică — scurtcircuit; folosiți distanțiere.",
                     "Punte (pieptene) pusă peste două grupe diferite."]),
    2: dict(unelte="ciocan de lipit, tub termo, clește ferule 0,75, multimetru",
            fa=["Mufa J1b în peretele de jos al cutiei. W47: centrul (+) → F1 jos. W48: F1 sus → X1.1 (jos). W49: mantaua (−) → X1.8 (jos).",
                "W50: puntea dintre grupele de 0 V: X1.11 (jos) → X1.16 (jos)."],
            verifica=["Fără siguranță în F1, sursa conectată: X1.1–X1.8 = 0 V; între intrarea F1 (jos) și X1.8 = 24 V.",
                      "Cu siguranța pusă: X1.1…X1.6 față de X1.7…X1.11 și X1.16…X1.21 = 23,5–24,5 V."],
            greseli=["Plus și minus inversate la J1b (varianta DIY nu are protecție la polaritate inversă!) — verificați cu multimetrul ÎNAINTE de a monta modulele."]),
    3: dict(unelte="șurubelniță mică pentru potențiometrul modulului, multimetru",
            fa=["**Reglați modulul LM2596 ÎNAINTE de a-l lega de X1**: alimentați-l separat de la 24 V și rotiți potențiometrul până la **5,10 V** pe OUT+/OUT− (fără sarcină). "
                "Din fabrică poate scoate 12–20 V!",
                "W51: X1.3 (jos) → IN+. W52: X1.7 (jos) → IN−. W53: OUT+ → X1.12 (jos). OUT− nu se leagă (e comun cu IN− pe modul)."],
            verifica=["Alimentat: X1.12…X1.15 față de 0 V = 5,05–5,15 V."],
            greseli=["Modul nereglat: distruge ESP32, display-ul și LED-urile.", "IN și OUT inversate pe modul."]),
    4: dict(unelte="clește ferule 0,5",
            fa=["Introduceți devkit-ul în placa de borne (USB spre marginea de jos, ca în desen).", "W54: X1.15 (sus) → borna 5V. W55: borna GND (dreapta, jos) → X1.16 (sus)."],
            verifica=["Alimentat: LED-ul roșu al devkit-ului aprins; 3V3–GND pe placa de borne = 3,25–3,35 V.",
                      "Încărcați firmware-ul (sursa 24 V oprită în timpul programării prin USB) cu opțiunea de hardware **DIY**."],
            greseli=["Devkit introdus decalat cu un pin în placa de borne."]),
    5: dict(unelte="clește ferule 0,25, clește Dupont (opțional)",
            fa=["TMC2209 pe soclul PA1, cu pinul EN în colțul marcat EN. (Modul: BTT TMC2209 v1.3, puntea PDN_UART închisă.)",
                "W56 3V3 → PA1 3V3; W57 GPIO4 → STEP; W58 GPIO5 → DIR; W59 GPIO6 → EN; W60 GPIO7 → DIAG; W61 GPIO17 → TX; W62 GPIO18 → RX; W63 PA1 VS → GPIO1."],
            verifica=["Fără VM (K1 neconectat încă): EN față de GND = 3,3 V (driver oprit — rezistența de 10 kΩ).",
                      "Firmware DIY: la comanda „motor activ” EN coboară sub 0,2 V; la oprire revine la 3,3 V."],
            greseli=["Firmware compilat pentru PCB (EN activ HIGH) pe un kit DIY: driverul ar fi pornit când ar trebui oprit — verificați EN ca mai sus înainte de pasul 7.",
                     "Modul TMC2209 rotit 180°."]),
    6: dict(unelte="clește ferule 0,25 / 0,75, ferulă dublă 2×0,25",
            fa=["Releul K1 (MY2N 24 V c.c.) pe soclul PYF08A. W64: X1.6 (sus) → K1.9 (COM 1). W65: K1.5 (NO 1) → PA1 VM+. W66: PA1 GND → X1.11 (sus). W67: K1.13 (−) → X1.10 (sus).",
                "Cablul pupitrului (6×0,25) prin presetupa G3. W08 (alb): X1.1 (sus) → S1.11. W09 (maro): S1.12 → K1.14 (+). "
                "W68 (roz, fosta rezervă): S1.12 → OPT1 IN3 — la borna 12 a lui S1 cele două miezuri intră într-o ferulă dublă.",
                "Pe releele cu LED/diodă, polaritatea bobinei e tipărită pe carcasă: + la 14, − la 13 (verificați!)."],
            verifica=["E-STOP eliberat: K1 face „clic”, VM+ pe PA1 = 24 V; apăsat: K1 cade, VM+ = 0 V.",
                      "OPT1 IN3 față de 0 V: 24 V cu E-STOP eliberat, 0 V apăsat."],
            greseli=["Bobina K1 alimentată direct de la +24 V (ocolind S1): E-STOP-ul nu mai oprește motorul.", "VM luat de pe NC (1) în loc de NO (5)."]),
    7: dict(unelte="ciocan de lipit, tub termo 3 mm, ferule 0,34 (sau 0,25 dublat), multimetru",
            fa=["W69…W72: GX16 pinii 1–4 → PA1 A1, A2, B1, B2 (negru, verde, roșu, albastru). W73: papucul ecranului GX16 → PA1 SH.",
                "Cablul motorului (W14…W17) — exact ca la pasul 7 din CABLARE.md."],
            verifica=["Fără alimentare, cu mufa GX16 cuplată: PA1 A1–A2 ≈ 1,4 Ω, B1–B2 ≈ 1,4 Ω, A1–B1 întrerupt.",
                      "Alimentat, curent 300 mA: `jog +10` ⇒ sania se îndepărtează de pânză (altfel `invertDir`)."],
            greseli=["(De)conectarea motorului cu VM prezent — distruge driverul."]),
    8: dict(unelte="clește ferule 0,25, mufe Dupont mamă",
            fa=["W74: PA1 3V3 (jos) → OPT1 VCC; W75: PA1 GND (jos) → OPT1 GND. W76: OUT1 → GPIO8; W77: OUT2 → GPIO9; W78: OUT3 → GPIO10. W80: OPT1 G (intrare) → X1.9 (sus).",
                "Senzorul HOME (în varianta DIY: **PNP NO**, LJ12A3-4-Z/BY) prin G1: W19 maro → X1.5 (sus), W20 negru → OPT1 IN1, W21 albastru → X1.7 (sus)."],
            verifica=["Metal în fața senzorului: LED-ul canalului 1 de pe OPT1 se aprinde, OUT1 < 0,4 V; fără metal: 3,3 V.",
                      "Aplicația → Diagnoză: HOME comută; E-STOP apăsat ⇒ ESTOP „activ”."],
            greseli=["Senzor NPN (…/BX) pe varianta DIY: nu aprinde optocuplorul (ieșirea NPN trage spre 0 V) — folosiți PNP (…/BY).",
                     "Modul optocuplor cu serigrafie diferită: intrările sunt pe partea cu bornele mari (24 V), ieșirile pe baretă (3,3 V)."]),
    9: dict(unelte="clește fast-on 2,8, ferule 0,25",
            fa=["Cablul limitatorului prin G2: W22 maro: COM → X1.4 (sus); W23 alb: NC → OPT1 IN2."],
            verifica=["Limitator liber: canalul 2 aprins, GPIO9 < 0,4 V; apăsat sau fir scos: 3,3 V (fail-safe, ca la PCB)."],
            greseli=["Fir pe NO în loc de NC."]),
    10: dict(unelte="clește ferule 0,25",
             fa=["W79: OPT1 OUT4 → GPIO11. W81: GPIO12 → Q1 PWM/TRIG. W82: Q1 VIN− → X1.8 (sus). VIN+ și OUT+ ale lui Q1 rămân libere.",
                 "Pupitru: W24 verde: X1.2 (sus) → S2.13; W25 galben: S2.14 → OPT1 IN4; W26 gri: S2.X2 → Q1 OUT−; W27: punte S2.13 → S2.X1."],
             verifica=["Buton apăsat: canalul 4 aprins, GPIO11 < 0,4 V. Comanda de test LED: butonul se aprinde."],
             greseli=["Punte W27 uitată: LED-ul nu se aprinde."]),
    11: dict(unelte="ciocan de lipit, tub termo, ferule 0,5, multimetru",
             fa=["W83: 3V3 (al doilea pin) → WAGO X3; W84: X3 → RS1 VCC. W85: GPIO40 → RS1 RXD; W86: GPIO39 → RS1 TXD; W87: RS1 GND → X1.17 (sus). GPIO13 (DE) rămâne liber (modul cu direcție automată).",
                 "W88: X1.14 (jos) → F2. Cablul HMI prin G4: W28 verde F2 → pigtail roșu (W33), W29 galben X1.20 (jos) → pigtail negru (W34), W30 tresa → X1.21 (jos), "
                 "W31 alb RS1 A+ → display A, W32 maro RS1 B− → display B."],
             verifica=["Display alimentat 4,75–5,2 V; afișează starea controlerului; cablul scos ⇒ „Legătură pierdută” în ≤ 1 s.",
                       "Fără comunicație: inversați W85/W86 la RS1 (unele module marchează TXD/RXD invers), apoi A/B la display."],
             greseli=["RS1 alimentat la 5 V: ieșirea RXD ar da 5 V în GPIO40 (nu e tolerant 5 V) — numai 3,3 V."]),
    12: dict(unelte="ciocan de lipit, tub termo",
             fa=["W89: GPIO21 → Q2 PWM; W90: Q2 VIN− → X1.18 (sus); W92: X1.13 (sus) → BZ1 +; W91: BZ1 − → Q2 OUT−.",
                 "W93: GPIO47 → DIN bandă LED; W94: X1.12 (sus) → **dioda D1 (1N5819, inelul spre bandă)** → 5V bandă; W95: GND bandă → X1.19 (sus)."],
             verifica=["La pornire buzzerul face un bip; LED-urile arată starea (galben = homing necesar).", "5V pe bandă ≈ 4,7 V (după D1)."],
             greseli=["D1 montată invers: LED-urile nu se aprind.", "Fir pe DOUT în loc de DIN."]),
    13: dict(unelte="clește ferule 0,25; fișa tehnică a encoderului",
             fa=["Encoder (opțional) prin G5 pe PA1: W38 +3V3 → E+, W39 0V → E−, W40 A → EA, W41 B → EB, W42 Z → EZ, W43 ecran → ESH. "
                 "Pe placa de montaj: W96 PA1 ENC_B → GPIO15, W97 ENC_Z → GPIO16, W98 ENC_A → GPIO14. În varianta DIY encoderul (AS5311) se alimentează la **3,3 V**; "
                 "o riglă DRO de 5 V cere un convertor de nivel 4 canale (BSS138) între PA1 și ESP32.",
                 "DS18B20 (opțional) prin G6: sonda pe adaptor (W44…W46); W99 X3 → VCC, W100 GPIO2 → DAT, W101 GND (dreapta sus) → GND."],
             verifica=["`encPos` crește la deplasare spre +X; temperatura afișată plauzibilă."],
             greseli=["Encoder de 5 V legat direct la ESP32 — distruge intrările."]),
    14: dict(unelte="multimetru",
             fa=["Prindeți firele cu coliere pe placa de montaj, fără să treacă peste radiatorul driverului sau peste LM2596.",
                 "Puneți etichetele cu ID-ul pe fiecare fir (ambele capete). Verificați că niciun fir nu merge spre fierăstrău.",
                 "Faceți verificările finale din CABLARE.md pasul 14 (E-STOP în mișcare, homing, limită, stall, calibrare)."],
             verifica=["Curent total din sursă în repaus, motor ținut, display aprins: 0,3–0,5 A.", "Radiatorul TMC2209 după 10 curse complete: < 70 °C (altfel ventilator 40 mm 24 V pe X1)."],
             greseli=["Fire Dupont nesertizate / răsucite pe pini — contacte intermitente la vibrații."]),
}


def write_md():
    out = ["# CABLARE — KIT DIY din MODULE (pas cu pas)", "",
           "> Fișier generat de `tools/gen_cablare_module.py`. Nu editați manual.", "",
           "Varianta pentru **primul exemplar construit acasă**, fără placa PCB OD-CTRL (PCB: de proiectat în KiCad — etapa următoare; "
           "până atunci „produsul asamblat” se face tot din module). Exteriorul cutiei (sursa 24 V, motorul, senzorii, pupitrul, display-ul) este identic cu "
           "[`CABLARE.md`](CABLARE.md); aici se cablează **interiorul cutiei, modul cu modul**.", "",
           "Desen complet: [`cablare-module.pdf`](cablare-module.pdf) / [`cablare-module.png`](cablare-module.png). Lista firelor: "
           "[`lista-fire-module.csv`](lista-fire-module.csv). Piese: [`BOM.md`](BOM.md) (secțiunea „Kit DIY din module”).", "",
           "> ⚠ **Diferențe față de placa PCB — firmware-ul trebuie compilat/configurat pentru varianta DIY** (`hwVariant = DIY`):",
           "> 1. **EN (GPIO6) activ LOW**: LOW = driver pornit, HIGH = oprit (pe PCB e invers, prin tranzistor). Rezistența de 10 kΩ de pe PA1 ține driverul oprit la pornire.",
           "> 2. **VIN_SENSE (GPIO1) măsoară VM, după contactul K1**: cu E-STOP apăsat citește 0 V — normal; tensiune prezentă cu E-STOP apăsat = contact K1 lipit ⇒ `fault`.",
           "> 3. **Buzzer activ** (sună la HIGH, fără tonuri). 4. **RS485 cu direcție automată**: GPIO13 nefolosit. 5. **Senzor HOME PNP** (nivelurile la GPIO rămân ca la PCB).",
           "> Toți ceilalți pini și polarități sunt identici cu [`PINOUT.md`](PINOUT.md).", "",
           "> ⚠ Varianta DIY **nu are** protecție la polaritate inversă și TVS pe 24 V: verificați polaritatea mufei J1b cu multimetrul înainte de prima alimentare.", ""]
    for n, title, _ in STEPS:
        doc = DOC[n]
        out += [f"## Pasul {n} — {title}", "", f"![Pasul {n}](pasi-module/pas-{n:02d}.png)", "", f"**Unelte:** {doc['unelte']}.", ""]
        out += [f"{i}. {t}" for i, t in enumerate(doc["fa"], 1)]
        ws = sorted([r for r in WM if r[1] == n], key=lambda r: int(r[0][1:]))
        if ws:
            out += ["", "| Fir | De la (componentă, pin) | La (componentă, pin) | Culoare | Secțiune | Lungime aprox. | Terminații |", "|---|---|---|---|---|---:|---|"]
            for r in ws:
                out.append(f"| **{r[0]}** | {r[3][0]}, **{r[3][1]}** | {r[4][0]}, **{r[4][1]}** | {r[5]} | {r[6].replace('.', ',')} mm² ({AWG.get(r[6], '')}) | "
                           f"{str(r[7]).replace('.', ',')} m | {r[9]} / {r[10]} |")
            notes = [f"{r[0]}: {r[12]}" for r in ws if r[12]]
            if notes:
                out += ["", "Note: " + "; ".join(notes) + "."]
        out += ["", "> **Verifică** (înainte de pasul următor):"] + [f"> - {t}" for t in doc["verifica"]]
        out += ["", "**Greșeli frecvente:** " + " ".join(f"({i}) {t}" for i, t in enumerate(doc["greseli"], 1)), ""]
    out += ["## Lista completă a firelor (varianta cu module)", "", "| Fir | Pas | Circuit | De la | La | Culoare | mm² | Lungime |", "|---|---:|---|---|---|---|---:|---:|"]
    for r in sorted(WM, key=lambda r: (r[1], int(r[0][1:]))):
        out.append(f"| {r[0]} | {r[1]} | {r[2]} | {r[3][0]} {r[3][1]} | {r[4][0]} {r[4][1]} | {r[5]} | {r[6].replace('.', ',')} | {str(r[7]).replace('.', ',')} m |")
    out.append("")
    open(os.path.join(HW, "CABLARE-MODULE.md"), "w", encoding="utf-8").write("\n".join(out))


if __name__ == "__main__":
    main()
    write_md()
