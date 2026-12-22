#!/usr/bin/env python3
"""Schema de CABLARE fizică (fir cu fir) pentru Opritor Digital + imaginile pas cu pas + lista de fire.

Ieșiri:
  hardware/cablare-complet.svg / .png / .pdf   — toate firele, fiecare desenat separat, cu ID (W01…), culoare, secțiune
  hardware/pasi/pas-NN.svg / .png              — același desen, gri, doar firele pasului NN colorate
  hardware/lista-fire.csv                      — lista completă a firelor (folosită și de gen_bom.py)
Rulați: python3 hardware/tools/gen_cablare.py   (apoi python3 hardware/tools/gen_bom.py)
Pinii conectorilor plăcii corespund schemei (tools/gen_schematic.py) și PINOUT.md.
"""
import csv
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
HW = os.path.dirname(HERE)
sys.path.insert(0, HERE)
from schlib import Sheet, BLOCK, INK  # noqa: E402

W_, H_ = 2000, 1400
RED = "#c62828"
GREY = "#c9c9c9"
GREYT = "#a8a8a8"

COL = {  # culoare fir -> (hex, contur pentru culori deschise)
    "roșu": ("#d32f2f", None), "negru": ("#212121", None), "maro": ("#795548", None), "albastru": ("#1565c0", None),
    "verde-galben": ("#2e7d32", "#f9d71c"), "verde": ("#2e7d32", None), "galben": ("#f2b600", "#6d5500"),
    "alb": ("#ffffff", "#555555"), "gri": ("#9e9e9e", None), "tresă": ("#8d6e63", None), "roz": ("#ec407a", None),
}
AWG = {"0.75": "AWG 18", "0.5": "AWG 20", "0.34": "AWG 22", "0.25": "AWG 24", "0.14": "AWG 26", "—": "—"}

# ---------------------------------------------------------------------------------------------
# Fire: id, pas, circuit, (de la comp, pin), (la comp, pin), culoare, secțiune, lungime m, tip, term A, term B, traseu, notă
# tip: fir = fir individual (intră în BOM) | cablu = miez din cablu multifilar | senzor = cablul propriu al piesei |
#      pigtail = cablul USB-C | fir-opt = doar varianta B de alimentare
# ---------------------------------------------------------------------------------------------
WIRES = [
    ("W01", 1, "230 V faza", ("Modul IEC C14", "L"), ("Sursa LRS-75-24", "L"), "maro", "0.75", 0.15, "fir-opt", "ferulă 0,75", "ferulă 0,75",
     [(590, 125), (480, 125)], "doar varianta B, electrician"),
    ("W02", 1, "230 V nul", ("Modul IEC C14", "N"), ("Sursa LRS-75-24", "N"), "albastru", "0.75", 0.15, "fir-opt", "ferulă 0,75", "ferulă 0,75",
     [(590, 145), (480, 145)], "doar varianta B, electrician"),
    ("W03", 1, "împământare", ("Modul IEC C14", "PE"), ("Sursa LRS-75-24", "PE (FG)"), "verde-galben", "0.75", 0.15, "fir-opt", "ferulă 0,75", "ferulă 0,75",
     [(590, 165), (480, 165)], "doar varianta B, electrician"),
    ("W04", 1, "+24 V", ("Sursa LRS-75-24", "+V"), ("Mufă DC tată 5,5/2,5", "centru (+)"), "roșu", "0.75", 1.5, "fir-opt", "ferulă 0,75", "lipit",
     [(480, 245), (740, 245), (740, 318)], "la varianta A acest cablu vine montat pe sursă"),
    ("W05", 1, "0 V", ("Sursa LRS-75-24", "−V"), ("Mufă DC tată 5,5/2,5", "manta (−)"), "negru", "0.75", 1.5, "fir-opt", "ferulă 0,75", "lipit",
     [(480, 205), (756, 205), (756, 318)], "la varianta A acest cablu vine montat pe sursă"),
    ("W06", 2, "+24 V intrare", ("Mufă panou J1b", "+ (pin central)"), ("Placa J1", "1 +24V"), "roșu", "0.75", 0.15, "fir", "papuc lipit", "ferulă 0,75",
     [(740, 372), (740, 450)], ""),
    ("W07", 2, "0 V intrare", ("Mufă panou J1b", "− (manta)"), ("Placa J1", "2 0V"), "negru", "0.75", 0.15, "fir", "papuc lipit", "ferulă 0,75",
     [(756, 372), (756, 450)], ""),
    ("W08", 3, "lanț E-STOP", ("Placa J4", "1 ES+"), ("E-STOP S1", "11 (NC)"), "alb", "0.25", 2.0, "cablu", "ferulă 0,25", "ferulă 0,25",
     [(760, 1100), (760, 1240)], "cablu pupitru 6×0,25, miez alb"),
    ("W09", 3, "lanț E-STOP", ("Placa J4", "2 ES−"), ("E-STOP S1", "12 (NC)"), "maro", "0.25", 2.0, "cablu", "ferulă 0,25", "ferulă 0,25",
     [(776, 1100), (776, 1240)], "cablu pupitru 6×0,25, miez maro"),
    ("W10", 7, "motor A+", ("Placa J2", "1 A1"), ("Mufă panou GX16-4", "1"), "negru", "0.34", 0.15, "fir", "pin XH crimpat", "lipit în GX16",
     [(1320, 530), (1488, 530)], ""),
    ("W11", 7, "motor A−", ("Placa J2", "2 A2"), ("Mufă panou GX16-4", "2"), "verde", "0.34", 0.15, "fir", "pin XH crimpat", "lipit în GX16",
     [(1320, 544), (1488, 544)], ""),
    ("W12", 7, "motor B+", ("Placa J2", "3 B1"), ("Mufă panou GX16-4", "3"), "roșu", "0.34", 0.15, "fir", "pin XH crimpat", "lipit în GX16",
     [(1320, 558), (1488, 558)], ""),
    ("W13", 7, "motor B−", ("Placa J2", "4 B2"), ("Mufă panou GX16-4", "4"), "albastru", "0.34", 0.15, "fir", "pin XH crimpat", "lipit în GX16",
     [(1320, 572), (1488, 572)], ""),
    ("W14", 7, "motor A+", ("Mufă cablu GX16-4", "1"), ("Fir motor", "negru (A+)"), "alb", "0.34", 2.0, "cablu", "lipit în GX16", "lipit + termo",
     [(1512, 530), (1630, 530)], "cablu LiYCY 4×0,34, miez alb"),
    ("W15", 7, "motor A−", ("Mufă cablu GX16-4", "2"), ("Fir motor", "verde (A−)"), "maro", "0.34", 2.0, "cablu", "lipit în GX16", "lipit + termo",
     [(1512, 544), (1630, 544)], "miez maro"),
    ("W16", 7, "motor B+", ("Mufă cablu GX16-4", "3"), ("Fir motor", "roșu (B+)"), "verde", "0.34", 2.0, "cablu", "lipit în GX16", "lipit + termo",
     [(1512, 558), (1630, 558)], "miez verde"),
    ("W17", 7, "motor B−", ("Mufă cablu GX16-4", "4"), ("Fir motor", "albastru (B−)"), "galben", "0.34", 2.0, "cablu", "lipit în GX16", "lipit + termo",
     [(1512, 572), (1630, 572)], "miez galben"),
    ("W18", 7, "ecran motor", ("Mufă panou GX16-4", "papuc ecran"), ("Placa", "GND (papuc M3 lângă J2)"), "tresă", "0.25", 0.15, "fir", "papuc M3", "papuc M3",
     [(1488, 594), (1320, 594)], "ecranul doar la placă; la motor se taie și se izolează"),
    ("W19", 8, "HOME +24 V", ("Placa J5", "1 +24V"), ("Senzor HOME M12", "maro (BN)"), "maro", "0.25", 1.0, "senzor", "pin XH crimpat", "cablul senzorului",
     [(1320, 630), (1620, 630)], "cablul propriu al senzorului (scurtat)"),
    ("W20", 8, "HOME semnal", ("Placa J5", "2 OUT"), ("Senzor HOME M12", "negru (BK)"), "negru", "0.25", 1.0, "senzor", "pin XH crimpat", "cablul senzorului",
     [(1320, 644), (1620, 644)], ""),
    ("W21", 8, "HOME 0 V", ("Placa J5", "3 0V"), ("Senzor HOME M12", "albastru (BU)"), "albastru", "0.25", 1.0, "senzor", "pin XH crimpat", "cablul senzorului",
     [(1320, 658), (1620, 658)], ""),
    ("W22", 9, "LIMITĂ COM", ("Placa J6", "1 +24V"), ("Limitator B2", "COM"), "maro", "0.25", 2.7, "cablu", "pin XH crimpat", "papuc fast-on 2,8 / lipit",
     [(1320, 700), (1640, 700)], "cablu 3×0,25; lungime = profil + 0,5 m"),
    ("W23", 9, "LIMITĂ NC", ("Placa J6", "2 SW_RET"), ("Limitator B2", "NC"), "alb", "0.25", 2.7, "cablu", "pin XH crimpat", "papuc fast-on 2,8 / lipit",
     [(1320, 714), (1640, 714)], "pe NC, NU pe NO! Al 3-lea miez (verde) rămâne izolat"),
    ("W24", 10, "CONFIRM +24 V", ("Placa J7", "1 +24V"), ("Buton CONFIRM S2", "13 (NO)"), "verde", "0.25", 2.0, "cablu", "pin XH crimpat", "ferulă 0,25",
     [(860, 1100), (860, 1240)], "cablu pupitru, miez verde"),
    ("W25", 10, "CONFIRM semnal", ("Placa J7", "2 BTN"), ("Buton CONFIRM S2", "14 (NO)"), "galben", "0.25", 2.0, "cablu", "pin XH crimpat", "ferulă 0,25",
     [(876, 1100), (876, 1240)], "miez galben"),
    ("W26", 10, "LED buton −", ("Placa J7", "3 LED−"), ("Buton CONFIRM S2", "X2 (−)"), "gri", "0.25", 2.0, "cablu", "pin XH crimpat", "ferulă 0,25",
     [(892, 1100), (892, 1240)], "miez gri; miezul roz rămâne rezervă"),
    ("W27", 10, "punte LED +", ("Buton CONFIRM S2", "13"), ("Buton CONFIRM S2", "X1 (+)"), "roșu", "0.25", 0.06, "fir", "ferulă dublă", "ferulă 0,25",
     [(860, 1240), (860, 1268), (844, 1268), (844, 1240)], "punte în spatele butonului"),
    ("W28", 11, "+5 V display", ("Placa J13", "1 +5V"), ("Îmbinare S+ (pigtail roșu)", "—"), "verde", "0.5", 3.0, "cablu", "ferulă 0,5", "lipit + termo",
     [(1020, 1100), (1020, 1234), (1110, 1234), (1110, 1276)], "cablu HMI 2×2×0,5, perechea 2, miez verde"),
    ("W29", 11, "GND display", ("Placa J13", "2 GND"), ("Îmbinare S− (pigtail negru)", "—"), "galben", "0.5", 3.0, "cablu", "ferulă 0,5", "lipit + termo",
     [(1036, 1100), (1036, 1220), (1126, 1220), (1126, 1262)], "perechea 2, miez galben"),
    ("W30", 11, "ecran RS485", ("Placa J13", "3 SH"), ("Cablu HMI", "tresa (ecran)"), "tresă", "0.25", 0.1, "cablu", "ferulă 0,25", "tresă răsucită",
     [(1052, 1100), (1052, 1172)], "ecranul DOAR la controler; la display se taie"),
    ("W31", 11, "RS485 A", ("Placa J13", "4 A"), ("Display HMI", "RS485 A"), "alb", "0.5", 3.0, "cablu", "ferulă 0,5", "ferulă 0,5",
     [(1068, 1100), (1068, 1206), (1200, 1206), (1200, 1240)], "perechea 1, miez alb (torsadat cu B)"),
    ("W32", 11, "RS485 B", ("Placa J13", "5 B"), ("Display HMI", "RS485 B"), "maro", "0.5", 3.0, "cablu", "ferulă 0,5", "ferulă 0,5",
     [(1084, 1100), (1084, 1192), (1216, 1192), (1216, 1240)], "perechea 1, miez maro"),
    ("W33", 11, "+5 V display", ("Îmbinare S+", "—"), ("Display HMI", "USB-C VBUS"), "roșu", "0.5", 0.2, "pigtail", "lipit + termo", "mufă USB-C",
     [(1110, 1276), (1110, 1304), (1150, 1304)], "pigtail USB-C (de verificat pe placa reală, DISPLAY.md §4)"),
    ("W34", 11, "GND display", ("Îmbinare S−", "—"), ("Display HMI", "USB-C GND"), "negru", "0.5", 0.2, "pigtail", "lipit + termo", "mufă USB-C",
     [(1126, 1262), (1126, 1294), (1150, 1294)], "pigtail USB-C"),
    ("W35", 12, "LED +5 V", ("Placa J10", "1 +5V"), ("Bandă WS2812B", "5V"), "roșu", "0.25", 0.15, "fir", "pin XH crimpat", "lipit",
     [(1320, 470), (1420, 470)], "săgeata benzii dinspre placă"),
    ("W36", 12, "LED date", ("Placa J10", "2 DIN"), ("Bandă WS2812B", "DIN"), "galben", "0.25", 0.15, "fir", "pin XH crimpat", "lipit", [(1320, 484), (1420, 484)], ""),
    ("W37", 12, "LED 0 V", ("Placa J10", "3 0V"), ("Bandă WS2812B", "GND"), "negru", "0.25", 0.15, "fir", "pin XH crimpat", "lipit", [(1320, 498), (1420, 498)], ""),
    ("W38", 13, "encoder +5 V", ("Placa J9", "1 +5V"), ("Cap encoder", "+5V"), "roșu", "0.14", 1.5, "senzor", "pin XH crimpat", "cablul encoderului",
     [(1320, 790), (1620, 790)], "OPȚIONAL; culorile diferă după producător — verificați fișa"),
    ("W39", 13, "encoder 0 V", ("Placa J9", "2 0V"), ("Cap encoder", "0V"), "negru", "0.14", 1.5, "senzor", "pin XH crimpat", "cablul encoderului", [(1320, 804), (1620, 804)], "opțional"),
    ("W40", 13, "encoder A", ("Placa J9", "3 A"), ("Cap encoder", "A"), "verde", "0.14", 1.5, "senzor", "pin XH crimpat", "cablul encoderului", [(1320, 818), (1620, 818)], "opțional"),
    ("W41", 13, "encoder B", ("Placa J9", "4 B"), ("Cap encoder", "B"), "alb", "0.14", 1.5, "senzor", "pin XH crimpat", "cablul encoderului", [(1320, 832), (1620, 832)], "opțional"),
    ("W42", 13, "encoder Z", ("Placa J9", "5 Z"), ("Cap encoder", "Z"), "galben", "0.14", 1.5, "senzor", "pin XH crimpat", "cablul encoderului", [(1320, 846), (1620, 846)], "opțional"),
    ("W43", 13, "encoder ecran", ("Placa J9", "6 SH"), ("Cap encoder", "ecran"), "tresă", "0.14", 1.5, "senzor", "pin XH crimpat", "—", [(1320, 860), (1500, 860)], "opțional; ecranul doar la placă"),
    ("W44", 13, "DS18B20 +3V3", ("Placa J11", "1 +3V3"), ("Sondă DS18B20", "VDD"), "roșu", "0.14", 0.5, "senzor", "pin XH crimpat", "cablul sondei", [(1320, 920), (1620, 920)], "opțional"),
    ("W45", 13, "DS18B20 date", ("Placa J11", "2 DQ"), ("Sondă DS18B20", "DQ"), "galben", "0.14", 0.5, "senzor", "pin XH crimpat", "cablul sondei", [(1320, 934), (1620, 934)], "opțional"),
    ("W46", 13, "DS18B20 0 V", ("Placa J11", "3 0V"), ("Sondă DS18B20", "GND"), "negru", "0.14", 0.5, "senzor", "pin XH crimpat", "cablul sondei", [(1320, 948), (1620, 948)], "opțional"),
]

STEPS = [
    (1, "Alimentare 230 V → sursa 24 V", {"mains", "psu", "dcplug"}),
    (2, "Intrarea 24 V în cutie și siguranța F1", {"j1b", "J1", "F1"}),
    (3, "Lanțul E-STOP și releul K1", {"S1", "J4", "K1", "G3"}),
    (4, "Convertorul 5 V — verificare și reglaj", {"U1"}),
    (5, "Placa ESP32-S3 DevKitC pe soclu", {"devkit"}),
    (6, "Driverul TMC2209 + Vref", {"tmc"}),
    (7, "Motorul NEMA 17", {"J2", "gx16", "motor"}),
    (8, "Senzorul HOME", {"J5", "G1", "home"}),
    (9, "Limitatorul de capăt", {"J6", "G2", "limit"}),
    (10, "Butonul CONFIRM", {"J7", "S2", "G3"}),
    (11, "RS485 + display HMI", {"J13", "U13", "G4", "hmi"}),
    (12, "LED-uri de stare + buzzer", {"J10", "led", "BZ1"}),
    (13, "Encoder și sondă DS18B20 (opționale)", {"J9", "J11", "G5", "G6", "enc", "ds"}),
    (14, "Verificări finale", None),
]


class D:
    """Desenator cu evidențiere: componentele/firele din 'hl' colorate, restul gri."""

    def __init__(self, s, hl_comps, hl_wires, full):
        self.s, self.hc, self.hw, self.full = s, hl_comps, hl_wires, full

    def on(self, name):
        return self.full or (self.hc is not None and name in self.hc)

    def ink(self, name):
        return INK if self.on(name) else GREYT

    def fill(self, name, f):
        return f if self.on(name) else "#f4f4f4"

    def box(self, name, x, y, w, h, f="#fff", rx=4, dash=None, sw=1.5):
        self.s.rect(x, y, w, h, col=self.ink(name), fill=self.fill(name, f), sw=sw, rx=rx, dash=dash)

    def t(self, name, x, y, txt, size=9, anchor="start", weight="normal", col=None, style="normal", rot=0):
        c = (col or INK) if self.on(name) else GREYT
        self.s.text(x, y, txt, size, anchor, col=c, weight=weight, style=style, rot=rot)

    def term(self, name, x, y, r=3.2):
        self.s.raw(f'<circle cx="{x}" cy="{y}" r="{r}" fill="#fff" stroke="{self.ink(name)}" stroke-width="1.3"/>')


def draw_wire(s, w, mode):
    """mode: 'on' (colorat + etichetă), 'off' (gri)."""
    wid, _, _, _, _, col, sec, *_rest = w
    pts = w[11]
    d = "M " + " L ".join(f"{x} {y}" for x, y in pts)
    if mode == "off":
        s.raw(f'<path d="{d}" fill="none" stroke="{GREY}" stroke-width="2"/>')
        return
    c, outline = COL[col]
    if col == "verde-galben":
        s.raw(f'<path d="{d}" fill="none" stroke="{c}" stroke-width="4.2"/>')
        s.raw(f'<path d="{d}" fill="none" stroke="{outline}" stroke-width="4.2" stroke-dasharray="7 7"/>')
    elif col == "tresă":
        s.raw(f'<path d="{d}" fill="none" stroke="{c}" stroke-width="3.6" stroke-dasharray="2 2"/>')
    else:
        if outline:
            s.raw(f'<path d="{d}" fill="none" stroke="{outline}" stroke-width="5"/>')
        s.raw(f'<path d="{d}" fill="none" stroke="{c}" stroke-width="{3.2 if outline else 3.6}"/>')
    for (x, y) in (pts[0], pts[-1]):
        s.raw(f'<circle cx="{x}" cy="{y}" r="3.4" fill="{c if col not in ("alb",) else "#fff"}" stroke="#222" stroke-width="1"/>')


LABEL_XY = {"W27": (812, 1284)}


def wire_label(s, w, off=0.5):
    wid, col, sec = w[0], w[5], w[6]
    if wid in LABEL_XY:
        x, y = LABEL_XY[wid]
        txt = f"{wid} {col} {sec.replace('.', ',')}"
        lw = 4.3 * len(txt) + 6
        s.raw(f'<rect x="{x - lw / 2:.1f}" y="{y - 6}" width="{lw:.1f}" height="12" rx="3" fill="#fff" stroke="#333" stroke-width="0.7"/>')
        s.text(x, y + 3.3, txt, 7.5, "middle", col="#111", weight="bold")
        s.line(x + lw / 2 - 4, y - 6, 850, 1268, col="#333", w=0.7)
        return
    pts = w[11]
    # cel mai lung segment
    best, bl = 0, -1
    for i in range(len(pts) - 1):
        L = abs(pts[i + 1][0] - pts[i][0]) + abs(pts[i + 1][1] - pts[i][1])
        if L > bl:
            best, bl = i, L
    (x1, y1), (x2, y2) = pts[best], pts[best + 1]
    secs = sec.replace(".", ",")
    txt = f"{wid} {col} {secs}"
    lw = 4.3 * len(txt) + 6
    if bl < lw + 14:
        txt = wid
        lw = 4.6 * len(txt) + 6
    if y1 == y2:
        cx = x1 + (x2 - x1) * off
        s.raw(f'<rect x="{cx - lw / 2:.1f}" y="{y1 - 6:.1f}" width="{lw:.1f}" height="12" rx="3" fill="#fff" stroke="#333" stroke-width="0.7"/>')
        s.text(cx, y1 + 3.3, txt, 7.5, "middle", col="#111", weight="bold")
    else:
        cy = y1 + (y2 - y1) * off
        s.raw(f'<g transform="translate({x1} {cy:.1f}) rotate(-90)"><rect x="{-lw / 2:.1f}" y="-6" width="{lw:.1f}" height="12" rx="3" fill="#fff" stroke="#333" stroke-width="0.7"/>'
              f'<text x="0" y="3.3" font-size="7.5" text-anchor="middle" font-family="DejaVu Sans, Arial" font-weight="bold" fill="#111">{txt}</text></g>')


# poziția etichetei pe segmentul cel mai lung (0…1) — eșalonată în mănunchiuri
LABEL_POS = {"W01": 0.5, "W02": 0.5, "W03": 0.5, "W04": 0.55, "W05": 0.45, "W06": 0.5, "W07": 0.5,
             "W08": 0.27, "W09": 0.27, "W10": 0.2, "W11": 0.45, "W12": 0.7, "W13": 0.2, "W14": 0.5, "W15": 0.5, "W16": 0.5, "W17": 0.5,
             "W18": 0.5, "W19": 0.3, "W20": 0.3, "W21": 0.3, "W22": 0.3, "W23": 0.3, "W24": 0.27, "W25": 0.27, "W26": 0.27, "W27": 0.5,
             "W28": 0.27, "W29": 0.3, "W30": 0.45, "W31": 0.6, "W32": 0.35, "W33": 0.5, "W34": 0.5, "W35": 0.5, "W36": 0.5, "W37": 0.5,
             "W38": 0.3, "W39": 0.3, "W40": 0.3, "W41": 0.3, "W42": 0.3, "W43": 0.5, "W44": 0.3, "W45": 0.3, "W46": 0.3}


def components(d):
    s = d.s
    # ================= ZONA 230 V =================
    on = d.on("mains")
    s.rect(52, 62, 572, 270, col=RED if on else GREYT, sw=2, rx=6, dash="9 5", fill="#fff7f7" if on else "#fafafa")
    d.t("mains", 64, 84, "ZONA 230 V AC — DOAR ELECTRICIAN AUTORIZAT", 12, weight="bold", col=RED)
    d.t("mains", 64, 100, "Varianta B (sursă cu borne). Pericol de electrocutare: lucrați numai cu ștecherul scos.", 8.5, col=RED)
    # Varianta A — explicație
    d.box("mains", 64, 112, 212, 150, f="#ffffff", rx=5)
    d.t("mains", 72, 130, "Varianta A (KIT — recomandată):", 9, weight="bold", col="#1b5e20")
    for i, ln in enumerate(["sursa desktop Mean Well GST60A24 are cablul",
                            "IEC și mufa DC montate din fabrică:",
                            "1) cablul IEC în priză (230 V, 50 Hz);",
                            "2) mufa DC 5,5/2,5 în J1b (cutia OD-CTRL).",
                            "Nu se lucrează la 230 V. W01–W05 NU există",
                            "— treceți direct la pasul 2.",
                            "Varianta B: sursă LRS-75-24 + modul IEC",
                            "(dreapta) — o montează un electrician."]):
        d.t("mains", 72, 148 + i * 14, ln, 7.8)
    # sursa LRS-75-24 (bornele pe dreapta, în ordinea fizică)
    d.box("psu", 290, 105, 190, 190, f="#e9edf2")
    d.t("psu", 385, 128, "PS1 (var. B)", 10, "middle", weight="bold")
    d.t("psu", 385, 143, "Mean Well LRS-75-24", 8.5, "middle")
    d.t("psu", 385, 157, "24 V / 3,2 A, SELV", 8.5, "middle")
    d.t("psu", 385, 280, "potențiometru V.ADJ: 24,0 V", 8, "middle", col=BLOCK)
    d.box("psu", 460, 112, 20, 166, f="#d8d0b0", rx=2)
    for nm, y in (("L", 125), ("N", 145), ("PE", 165), ("−V", 205), ("−V", 225), ("+V", 245), ("+V", 265)):
        d.term("psu", 480, y)
        d.t("psu", 456, y + 3.5, nm, 8.5, "end", weight="bold")
    d.t("psu", 400, 188, "borne ↓ în ordinea", 7.5, "middle", col=BLOCK)
    d.t("psu", 400, 198, "de pe sursă", 7.5, "middle", col=BLOCK)
    # modul IEC C14 cu siguranță și întrerupător
    d.box("mains", 590, 110, 26, 80, f="#d7dbe0", rx=3)
    for nm, y in (("L", 125), ("N", 145), ("PE", 165)):
        d.term("mains", 590, y)
        d.t("mains", 604, y + 3, nm, 7.5, "middle", weight="bold")
    d.t("mains", 616, 276, "modul IEC C14 + sig. T 1 A", 7.5, "end")
    d.t("mains", 616, 287, "+ întrerupător (cablu IEC", 7.5, "end")
    d.t("mains", 616, 298, "cu ștecher Schuko → priză)", 7.5, "end", col=RED)
    # mufa DC tată (cablul sursei) deasupra lui J1b
    d.box("dcplug", 726, 300, 44, 20, f="#333", rx=3)
    d.t("dcplug", 780, 312, "mufă DC tată 5,5/2,5 (centru = +)", 8.5)
    d.t("dcplug", 780, 324, "(la var. A vine pe cablul sursei)", 8, col=BLOCK)

    # ================= CUTIA OD-CTRL =================
    s.rect(640, 360, 860, 820, col="#455a64", sw=2.2, rx=10, fill="#fcfcfd")
    s.text(1490, 1172, "CUTIA OD-CTRL (ABS IP54)", 11, "end", col="#455a64", weight="bold")
    # J1b pe peretele de sus
    d.box("j1b", 728, 350, 40, 22, f="#bdbdbd", rx=3)
    d.t("j1b", 780, 365, "J1b mufă panou DC (+ centru, − manta)", 8.5, weight="bold")
    d.term("j1b", 740, 372)
    d.term("j1b", 756, 372)
    # placa
    s.rect(700, 450, 620, 650, col="#2e7d32" if d.full else "#9ccc9c", sw=2, rx=6, fill="#eef7ee" if d.full else "#f6faf6")
    s.text(712, 545, "PLACA OD-CTRL (PCB asamblat) — vedere de sus", 10, "start", col="#2e7d32" if d.full else GREYT, weight="bold")
    # J1 (bornă 2p) pe marginea de sus
    d.box("J1", 730, 450, 36, 18, f="#1e88e5", rx=2)
    for x, nm in ((740, "1"), (756, "2")):
        d.term("J1", x, 450)
    d.t("J1", 724, 466, "J1", 9, "end", weight="bold")
    d.t("J1", 772, 466, "1 +24V · 2 0V", 7.5)
    # F1 + LED1
    d.box("F1", 790, 480, 70, 16, f="#fff", rx=2)
    d.t("F1", 825, 492, "F1 T3,15 A", 8, "middle", weight="bold")
    d.t("F1", 868, 492, "(suport 5×20)", 7.5)
    # U1 buck
    d.box("U1", 960, 478, 90, 40, f="#fff8e1", rx=3)
    d.t("U1", 1005, 494, "U1 buck 5 V/3 A", 8, "middle", weight="bold")
    d.t("U1", 1005, 508, "TP +5V: 5,0–5,2 V", 7.5, "middle")
    # K1
    d.box("K1", 1080, 470, 80, 62, f="#fff3e0", rx=3)
    d.t("K1", 1120, 486, "K1 releu", 8.5, "middle", weight="bold")
    d.t("K1", 1120, 499, "E-STOP", 8, "middle")
    d.t("K1", 1120, 512, "pe soclu", 8, "middle")
    d.t("K1", 1120, 525, "A1 A2 11 14 21 24", 6.5, "middle", col=BLOCK)
    # devkit — pini în ordinea fizică
    d.box("devkit", 740, 560, 150, 470, f="#e3f2fd", rx=4)
    d.t("devkit", 815, 576, "U4 ESP32-S3-DevKitC-1", 8.5, "middle", weight="bold")
    d.t("devkit", 815, 1022, "USB-uri spre marginea de jos", 7.5, "middle", col=BLOCK)
    j1 = ["3V3", "3V3", "RST", "4 STEP", "5 DIR", "6 EN", "7 DIAG", "15 ENC_B", "16 ENC_Z", "17 TMC_TX", "18 TMC_RX", "8 HOME", "3 —", "46 —",
          "9 LIMIT", "10 ESTOP", "11 CONF_B", "12 CONF_L", "13 RS485_DE", "14 ENC_A", "5V", "GND"]
    j3 = ["GND", "43 —", "44 —", "1 VIN_S", "2 TEMP", "42 SCL", "41 SDA", "40 RS_RX", "39 RS_TX", "38 —", "37 —", "36 —", "35 —", "0 —",
          "45 —", "48 —", "47 LED", "21 BUZ", "20 USB", "19 USB", "GND", "GND"]
    for i in range(22):
        y = 592 + i * 19.5
        d.s.raw(f'<rect x="{743}" y="{y - 3.5}" width="7" height="7" fill="#fff" stroke="{d.ink("devkit")}" stroke-width="0.8"/>')
        d.s.raw(f'<rect x="{880}" y="{y - 3.5}" width="7" height="7" fill="#fff" stroke="{d.ink("devkit")}" stroke-width="0.8"/>')
        d.t("devkit", 753, y + 2.5, j1[i], 6.5)
        d.t("devkit", 877, y + 2.5, j3[i], 6.5, "end")
    # TMC2209
    d.box("tmc", 960, 600, 110, 180, f="#ede7f6", rx=4)
    d.t("tmc", 1015, 616, "U3 TMC2209", 8.5, "middle", weight="bold")
    d.t("tmc", 1015, 628, "(StepStick, pe soclu)", 7, "middle", col=BLOCK)
    for i, (a, b) in enumerate(zip(["EN", "MS1", "MS2", "PDN", "NC", "CLK", "STEP", "DIR"], ["VM", "GND", "2B", "2A", "1A", "1B", "VDD", "GND"])):
        y = 645 + i * 16
        d.term("tmc", 966, y, 2.4)
        d.term("tmc", 1064, y, 2.4)
        d.t("tmc", 972, y + 3, a, 7)
        d.t("tmc", 1058, y + 3, b, 7, "end")
    d.t("tmc", 1015, 795, "potențiometru Vref ↑", 7.5, "middle", col=BLOCK)
    # U13, BZ1, LED1
    d.box("U13", 1110, 1035, 70, 26, f="#fff", rx=2)
    d.t("U13", 1145, 1052, "U13 SP3485", 7.5, "middle", weight="bold")
    d.s.raw(f'<circle cx="1180" cy="900" r="16" fill="{d.fill("BZ1", "#333")}" stroke="{d.ink("BZ1")}" stroke-width="1.4"/>')
    d.t("BZ1", 1180, 930, "BZ1 buzzer (pe placă)", 7.5, "middle", weight="bold")
    # conectori pe marginea dreaptă (pinii ies spre dreapta) — ordinea fizică
    def conn_r(name, ref, y0, labels, note=""):
        n = len(labels)
        d.box(name, 1296, y0 - 8, 24, 14 * (n - 1) + 16, f="#fafafa", rx=2)
        for i, lb in enumerate(labels):
            y = y0 + 14 * i
            d.term(name, 1320, y, 2.6)
            d.t(name, 1292, y + 3, f"{i + 1} {lb}", 7.5, "end")
        d.t(name, 1292, y0 - 12, ref + (" " + note if note else ""), 8.5, "end", weight="bold")
    conn_r("J10", "J10 LED", 470, ["+5V", "DIN", "0V"])
    conn_r("J2", "J2 MOTOR (XH-4)", 530, ["A1", "A2", "B1", "B2"])
    d.t("J2", 1292, 597, "GND (M3)", 7.5, "end", weight="bold")
    d.term("J2", 1320, 594, 2.6)
    conn_r("J5", "J5 HOME", 630, ["+24V", "OUT", "0V"])
    conn_r("J6", "J6 LIMITĂ", 700, ["+24V", "SW_RET", "0V (liber)"])
    conn_r("J9", "J9 ENCODER (opț.)", 790, ["+5V", "0V", "A", "B", "Z", "SH"])
    conn_r("J11", "J11 TEMP (opț.)", 920, ["+3V3", "DQ", "0V"])
    conn_r("J12", "J12 I²C — neconectat", 1000, ["+3V3", "SDA", "SCL", "0V"])

    # conectori pe marginea de jos (pinii ies în jos)
    def conn_b(name, ref, x0, labels, yl=1072):
        n = len(labels)
        d.box(name, x0 - 8, 1076, 16 * (n - 1) + 16, 24, f="#fafafa", rx=2)
        for i, lb in enumerate(labels):
            x = x0 + 16 * i
            d.term(name, x, 1100, 2.6)
            d.t(name, x + 3, 1072, f"{i + 1} {lb}", 7, rot=-90)
        d.t(name, x0 - 12, 1094, ref, 8.5, "end", weight="bold")
    conn_b("J4", "J4", 760, ["ES+", "ES−"])
    conn_b("J7", "J7", 860, ["+24V", "BTN", "LED−", "0V"])
    conn_b("J13", "J13", 1020, ["+5V", "GND", "SH", "A", "B"])
    d.t("J4", 748, 1084, "E-STOP", 7.5, "end", weight="bold")
    d.t("J7", 848, 1084, "CONFIRM", 7.5, "end", weight="bold")
    d.t("J13", 1008, 1084, "HMI RS485", 7.5, "end", weight="bold")

    # ---------- treceri prin perete ----------
    # GX16-4 pe peretele drept
    d.box("gx16", 1488, 518, 24, 84, f="#b0bec5", rx=4)
    for i in range(4):
        y = 530 + 14 * i
        d.term("gx16", 1488, y, 2.6)
        d.term("gx16", 1512, y, 2.6)
        d.t("gx16", 1500, y + 3, str(i + 1), 7, "middle", weight="bold")
    d.term("gx16", 1488, 594, 2.6)
    d.t("gx16", 1500, 514, "GX16-4", 8, "middle", weight="bold")

    def gland(name, ref, x, y, w, h, txt):
        d.box(name, x, y, w, h, f="#90a4ae", rx=3)
        if h > w:
            d.t(name, x + w + 4, y - 4, f"{ref} {txt}", 7.5, weight="bold")
        else:
            d.t(name, x - 4, y + 9, f"{ref} {txt}", 7.5, "end", weight="bold")
    gland("G1", "G1", 1494, 622, 12, 44, "M16")
    gland("G2", "G2", 1494, 692, 12, 30, "M16")
    gland("G5", "G5", 1494, 782, 12, 86, "M16")
    gland("G6", "G6", 1494, 912, 12, 44, "M12")
    gland("G3", "G3", 750, 1174, 160, 12, "M16 pupitru")
    gland("G4", "G4", 1010, 1174, 90, 12, "M16 HMI")
    # bandă LED în capac
    d.box("led", 1420, 462, 70, 44, f="#263238", rx=3)
    for i, nm in enumerate(["5V", "DIN", "GND"]):
        d.term("led", 1420, 470 + 14 * i, 2.6)
        d.t("led", 1426, 473 + 14 * i, nm, 7, col="#fff" if d.on("led") else GREYT)
    for i in range(3):
        d.s.raw(f'<rect x="{1455 + i * 10}" y="476" width="8" height="8" fill="{"#fff59d" if d.on("led") else "#ddd"}"/>')
    d.t("led", 1455, 456, "3× WS2812B (capac)", 7.5, "middle", weight="bold")

    # ================= EXTERIOR DREAPTA =================
    # motor
    d.box("motor", 1700, 505, 90, 90, f="#455a64", rx=6)
    d.t("motor", 1745, 545, "M1 NEMA 17", 9, "middle", weight="bold", col="#fff")
    d.t("motor", 1745, 559, "17HS19-2004S1", 7.5, "middle", col="#fff")
    for i, (c, nm) in enumerate((("negru", "A+"), ("verde", "A−"), ("roșu", "B+"), ("albastru", "B−"))):
        y = 530 + 14 * i
        hexc = COL[c][0] if d.on("motor") else GREY
        d.s.raw(f'<path d="M 1630 {y} L 1700 {y}" stroke="{hexc}" stroke-width="3"/>')
        d.s.raw(f'<rect x="1626" y="{y - 4}" width="8" height="8" fill="#fff" stroke="{d.ink("motor")}" stroke-width="1"/>')
        d.t("motor", 1666, y - 3, f"{c} {nm}", 6.5, "middle")
    d.t("motor", 1626, 612, "▫ = îmbinare lipită + tub termo", 7.5, col=BLOCK)
    d.t("motor", 1800, 530, "Bobina A: negru–verde ≈ 1,4 Ω", 8)
    d.t("motor", 1800, 544, "Bobina B: roșu–albastru ≈ 1,4 Ω", 8)
    d.t("motor", 1800, 558, "negru–roșu: ÎNTRERUPT", 8)
    d.t("motor", 1800, 572, "(culori tipice — verificați", 7.5, col=BLOCK)
    d.t("motor", 1800, 582, " cu ohmmetrul!)", 7.5, col=BLOCK)
    # senzor HOME
    d.box("home", 1620, 624, 130, 40, f="#ffd54f", rx=10)
    d.t("home", 1690, 641, "B1 senzor HOME M12", 8.5, "middle", weight="bold")
    d.t("home", 1690, 655, "NPN NO 10–30 V", 7.5, "middle")
    d.t("home", 1760, 648, "BN maro +24 V · BK negru OUT · BU albastru 0 V", 7.5)
    # limitator
    d.box("limit", 1640, 690, 100, 46, f="#ef9a9a", rx=4)
    for i, nm in enumerate(["COM", "NC", "NO"]):
        d.term("limit", 1640, 700 + 14 * i, 2.6)
        d.t("limit", 1646, 703 + 14 * i, nm, 7.5, weight="bold")
    d.t("limit", 1700, 716, "B2 LIMITĂ", 8, "middle", weight="bold")
    d.t("limit", 1750, 704, "microîntrerupător cu rolă", 7.5)
    d.t("limit", 1750, 716, "pe NC (fir rupt = oprire)", 7.5)
    d.t("limit", 1750, 728, "NO rămâne liber", 7.5)
    # encoder
    d.box("enc", 1620, 780, 120, 90, f="#e0f2f1", rx=4, dash="5 3")
    d.t("enc", 1680, 808, "ENC cap citire", 8.5, "middle", weight="bold")
    d.t("enc", 1680, 822, "TTL A/B/Z 5 V", 7.5, "middle")
    d.t("enc", 1680, 836, "(OPȚIONAL)", 7.5, "middle", col=BLOCK)
    # DS18B20
    d.box("ds", 1620, 910, 100, 46, f="#e0f2f1", rx=4, dash="5 3")
    d.t("ds", 1670, 930, "B3 DS18B20", 8.5, "middle", weight="bold")
    d.t("ds", 1670, 944, "(OPȚIONAL)", 7.5, "middle", col=BLOCK)

    # ================= EXTERIOR JOS =================
    # pupitru
    d.box("S1", 700, 1225, 300, 135, f="#fffde7", rx=8)
    d.t("S1", 850, 1352, "PUPITRU OPERATOR (cutie 2 posturi, vedere din spate)", 8.5, "middle", weight="bold")
    d.s.raw(f'<circle cx="768" cy="1295" r="34" fill="{d.fill("S1", "#d32f2f")}" stroke="{d.ink("S1")}" stroke-width="1.5"/>')
    d.box("S1", 748, 1240, 40, 22, f="#fff", rx=2)
    d.term("S1", 760, 1240, 2.6)
    d.term("S1", 776, 1240, 2.6)
    d.t("S1", 760, 1256, "11", 7, "middle", weight="bold")
    d.t("S1", 776, 1256, "12", 7, "middle", weight="bold")
    d.t("S1", 768, 1300, "S1", 9, "middle", weight="bold", col="#fff" if d.on("S1") else GREYT)
    d.t("S1", 768, 1312, "E-STOP NC", 7, "middle", col="#fff" if d.on("S1") else GREYT)
    d.s.raw(f'<circle cx="880" cy="1300" r="26" fill="{d.fill("S2", "#66bb6a")}" stroke="{d.ink("S2")}" stroke-width="1.5"/>')
    d.box("S2", 834, 1240, 68, 22, f="#fff", rx=2)
    for x, nm in ((844, "X1"), (860, "13"), (876, "14"), (892, "X2")):
        d.term("S2", x, 1240, 2.6)
        d.t("S2", x + 3 if nm != "X1" else x, 1257 if nm != "X1" else 1236, nm, 6.5, "start" if nm != "X1" else "middle", weight="bold")
    d.t("S2", 880, 1304, "S2 CONFIRM", 7.5, "middle", weight="bold")
    d.t("S2", 940, 1250, "13-14 = NO", 7, col=BLOCK)
    d.t("S2", 940, 1260, "X1+/X2− = LED", 7, col=BLOCK)
    # display
    d.box("hmi", 1150, 1240, 310, 120, f="#263238", rx=8)
    d.s.raw(f'<rect x="1235" y="1262" width="200" height="80" rx="3" fill="{"#4fc3f7" if d.on("hmi") else "#e6e6e6"}"/>')
    d.t("hmi", 1335, 1300, "HMI1 Waveshare", 9, "middle", weight="bold", col="#0d2b3e")
    d.t("hmi", 1335, 1314, "ESP32-S3-Touch-LCD-4.3", 8, "middle", col="#0d2b3e")
    d.box("hmi", 1190, 1240, 36, 14, f="#2e7d32", rx=2)
    d.term("hmi", 1200, 1240, 2.6)
    d.term("hmi", 1216, 1240, 2.6)
    d.t("hmi", 1208, 1251, "A  B", 7, "middle", col="#fff" if d.on("hmi") else GREYT, weight="bold")
    d.t("hmi", 1232, 1236, "bornă RS485", 7.5)
    d.box("hmi", 1150, 1288, 12, 22, f="#9e9e9e", rx=2)
    d.t("hmi", 1166, 1352, "USB-C (5 V)", 7, col="#fff" if d.on("hmi") else GREYT)
    for (x, y, nm, dx, anc) in ((1110, 1276, "S+", -8, "end"), (1126, 1262, "S−", 8, "start")):
        d.s.raw(f'<rect x="{x - 5}" y="{y - 5}" width="10" height="10" fill="#fff" stroke="{d.ink("hmi")}" stroke-width="1.1"/>')
        d.t("hmi", x + dx, y + 3, nm, 7, anc, weight="bold")


def legend(s):
    x0, y0 = 52, 352
    s.rect(x0, y0, 572, 878, col="#90a4ae", sw=1, rx=6, fill="#fff")
    s.text(x0 + 12, y0 + 22, "CUM SE CITEȘTE", 11, col="#14365c", weight="bold")
    lines = ["Fiecare fir este desenat separat, de la bornă la bornă.",
             "Eticheta „W12 roșu 0,34” = ID fir · culoare · secțiune mm².",
             "Același ID e scris pe inelul de marcaj al firului (ambele capete)",
             "și în lista-fire.csv / CABLARE.md (De la → La, lungime).",
             "Numerele pinilor sunt cele de pe piesa reală (serigrafie).",
             "○ = bornă / pin   ▫ = îmbinare lipită + tub termo.",
             "Contur punctat = componentă opțională.",
             "Ordinea de lucru: pașii 1–14 din CABLARE.md (pasi/pas-NN.png)."]
    s.note(x0 + 12, y0 + 42, lines, 9, "#222", 14)
    s.text(x0 + 12, y0 + 170, "CULORI FOLOSITE", 11, col="#14365c", weight="bold")
    items = [("roșu", "+24 V / +5 V / +3,3 V"), ("negru", "0 V / GND"), ("maro", "faza L (230 V) / miez cablu"),
             ("albastru", "nul N (230 V) / miez cablu"), ("verde-galben", "PE — împământare"), ("verde", "miez cablu / semnal"),
             ("galben", "miez cablu / date"), ("alb", "miez cablu / RS485 A"), ("gri", "miez cablu"), ("tresă", "ecran (tresă) — doar la placă")]
    for i, (c, txt) in enumerate(items):
        y = y0 + 190 + i * 20
        hexc, outl = COL[c]
        if c == "verde-galben":
            s.raw(f'<path d="M {x0 + 14} {y} L {x0 + 64} {y}" stroke="{hexc}" stroke-width="5"/><path d="M {x0 + 14} {y} L {x0 + 64} {y}" stroke="{outl}" stroke-width="5" stroke-dasharray="7 7"/>')
        elif c == "tresă":
            s.raw(f'<path d="M {x0 + 14} {y} L {x0 + 64} {y}" stroke="{hexc}" stroke-width="4" stroke-dasharray="2 2"/>')
        else:
            if outl:
                s.raw(f'<path d="M {x0 + 14} {y} L {x0 + 64} {y}" stroke="{outl}" stroke-width="6"/>')
            s.raw(f'<path d="M {x0 + 14} {y} L {x0 + 64} {y}" stroke="{hexc}" stroke-width="{4 if outl else 5}"/>')
        s.text(x0 + 74, y + 3.5, f"{c} — {txt}", 9)
    y = y0 + 400
    s.text(x0 + 12, y, "SECȚIUNI ȘI TERMINAȚII", 11, col="#14365c", weight="bold")
    s.note(x0 + 12, y + 20, ["0,75 mm² (AWG 18): 24 V intrare — ferule 0,75 în borne cu șurub.",
                             "0,5 mm² (AWG 20): cablu HMI — ferule 0,5.",
                             "0,34 mm² (AWG 22): motor — pini JST-XH crimpați + lipit în GX16.",
                             "0,25 mm² (AWG 24): senzori, butoane, LED — pini JST-XH sau ferule.",
                             "0,14 mm²: cablurile encoderului / sondei (cum vin de la producător).",
                             "Niciun fir liţat nu intră într-o bornă cu șurub fără ferulă."], 9, "#222", 14)
    y = y0 + 520
    s.text(x0 + 12, y, "REGULI DE SIGURANȚĂ", 11, col=RED, weight="bold")
    s.note(x0 + 12, y + 20, ["1. Cablați numai cu sursa scoasă din priză.",
                             "2. Nu (de)conectați motorul cu driverul alimentat.",
                             "3. Zona 230 V (sus) — doar electrician autorizat.",
                             "4. Opritorul NU se leagă de fierăstrău: niciun fir spre",
                             "   motorul pânzei; pânza o porniți/opriți dumneavoastră.",
                             "5. Ecranele (tresă) se leagă DOAR la capătul plăcii.",
                             "6. LIMITA pe NC, E-STOP pe NC (fir rupt = oprire)."], 9, "#222", 14)
    y = y0 + 650
    s.text(x0 + 12, y, "CABLURI MULTIFILARE", 11, col="#14365c", weight="bold")
    s.note(x0 + 12, y + 20, ["Pupitru: LiYY 6×0,25, 2 m — alb W08, maro W09, verde W24,",
                             "   galben W25, gri W26, roz = rezervă (izolat).",
                             "Motor: LiYCY 4×0,34 ecranat, 2 m — alb W14, maro W15,",
                             "   verde W16, galben W17, tresa W18 (la placă).",
                             "HMI: LiYCY-TP 2×2×0,5, 3 m (max 5 m) — perechea 1: alb A",
                             "   W31 / maro B W32; perechea 2: verde +5V W28 / galben",
                             "   GND W29; tresa W30 la J13.3.",
                             "Limitator: LiYY 3×0,25 — maro W22, alb W23, verde liber."], 9, "#222", 14)


def build(hl_comps=None, hl_wires=None, full=False, title="", step=None):
    s = Sheet(W_, H_)
    s.frame(title, step or 1, 14 if step else 1, "A", "2026-12-22", "cablare-complet.svg" if not step else f"pasi/pas-{step:02d}.svg",
            sub="Schema de cablare", gen="tools/gen_cablare.py")
    d = D(s, hl_comps, hl_wires, full)
    legend(s)
    # firele gri întâi, apoi cele colorate peste
    for w in WIRES:
        if not (full or w[0] in hl_wires):
            draw_wire(s, w, "off")
    components(d)
    for w in WIRES:
        if full or w[0] in hl_wires:
            draw_wire(s, w, "on")
    for w in WIRES:
        if full or w[0] in hl_wires:
            wire_label(s, w, LABEL_POS.get(w[0], 0.5))
    if step:
        s.rect(640, 40, 860, 34, col="#14365c", fill="#14365c", rx=6)
        s.text(652, 63, f"PASUL {step} / 14 — {title}", 15, col="#fff", weight="bold")
    return s


def write(s, base):
    p = os.path.join(HW, base + ".svg")
    os.makedirs(os.path.dirname(p), exist_ok=True)
    open(p, "w", encoding="utf-8").write(s.svg())
    try:
        import cairosvg
        cairosvg.svg2png(url=p, write_to=os.path.join(HW, base + ".png"), output_width=2600 if "complet" in base else 2000)
        if "complet" in base:
            cairosvg.svg2pdf(url=p, write_to=os.path.join(HW, base + ".pdf"), output_width=1683.8, output_height=1190.6)  # A2
    except ImportError:
        pass


def main():
    write(build(full=True, title="Cablare completă — fir cu fir"), "cablare-complet")
    for n, title, comps in STEPS:
        wires = {w[0] for w in WIRES if w[1] == n}
        if comps is None:
            write(build(full=True, title=title, step=n), f"pasi/pas-{n:02d}")
        else:
            write(build(hl_comps=comps, hl_wires=wires, title=title, step=n), f"pasi/pas-{n:02d}")
    with open(os.path.join(HW, "lista-fire.csv"), "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(["Fir", "Pas", "Circuit", "De_la_componenta", "De_la_pin", "La_componenta", "La_pin", "Culoare", "Sectiune_mm2", "AWG",
                    "Lungime_m", "Tip", "Terminatie_de_la", "Terminatie_la", "Nota"])
        for r in WIRES:
            w.writerow([r[0], r[1], r[2], r[3][0], r[3][1], r[4][0], r[4][1], r[5], r[6], AWG.get(r[6], ""), r[7], r[8], r[9], r[10], r[12]])
    print(f"OK cablare-complet + {len(STEPS)} pași, {len(WIRES)} fire")


# =============================================================================================
# CABLARE.md — ghid pas cu pas (generat; textele de mai jos sunt sursa)
# =============================================================================================
STEP_DOC = {
    1: dict(
        unelte="niciuna pentru varianta A; varianta B: electrician autorizat (șurubelniță izolată 1000 V, clește ferule, multimetru CAT III)",
        fa=["**Varianta A (kit, recomandată)**: sursa desktop GST60A24 are cablul IEC și cablul cu mufă DC montate din fabrică. Nu desfaceți nimic. "
            "Deocamdată NU o băgați în priză. Firele W01–W05 nu există — treceți la pasul 2.",
            "**Varianta B** (sursă LRS-75-24 în cutie separată, numai electrician autorizat): W01 faza (maro) L→L, W02 nul (albastru) N→N, "
            "W03 împământare (verde-galben) PE→PE (FG), toate cu ferule 0,75 mm²; capacul de protecție al bornelor sursei se pune la loc.",
            "Varianta B: W04 (+V, roșu) și W05 (−V, negru) 0,75 mm² de la sursă la o mufă DC tată 5,5/2,5 — **centrul = +**.",
            "Reglați tensiunea de ieșire la **24,0 V** (potențiometrul V.ADJ) — nu mai mult de 24,5 V."],
        verifica=["Varianta B, înainte de prima conectare la rețea: continuitate PE între pinul de împământare al ștecherului și borna PE (FG) a sursei: < 0,5 Ω.",
                  "Mufa DC, sursa în priză, nimic conectat: centru față de manta = **+24,0 V** (±0,3 V). Dacă citiți −24 V, mufa e inversată — refaceți."],
        greseli=["Faza și nulul inversate pe o sursă fără siguranță pe nul (varianta B) — electricianul verifică.",
                 "Mufă DC cu polaritate inversă (centru −): placa e protejată (Q1), dar nimic nu pornește.",
                 "Sursă fără marcaj CE / ne-SELV — interzis."]),
    2: dict(
        unelte="clește de dezizolat, clește ferule 0,75, ciocan de lipit, tub termo 6 mm, multimetru",
        fa=["Montați mufa panou J1b în peretele de sus al cutiei (gaură Ø8–12 conform mufei).",
            "Lipiți W06 (roșu) pe terminalul **central (+)** și W07 (negru) pe terminalul **manta (−)** al lui J1b; tub termo peste lipituri.",
            "Capetele celelalte cu ferule 0,75 în borna J1: W06 în **J1.1 (+24V)**, W07 în **J1.2 (0V)**. Strângeți și trageți ușor de fir.",
            "Verificați că siguranța F1 (T 3,15 A) e în suport."],
        verifica=["Fără alimentare: ohmmetru între J1.1 și J1.2: > 1 kΩ (crește pe măsură ce se încarcă condensatoarele).",
                  "Cu sursa conectată în J1b, **fără devkit și fără driver pe socluri**: J1.1–J1.2 = 24 V, LED1 POWER aprins, curent < 60 mA.",
                  "Test polaritate inversă (opțional, sursă de laborator): + și − inversate 2 s ⇒ curent ≈ 0, nimic nu se încălzește."],
        greseli=["W06/W07 inversate la mufă: placa nu pornește (Q1 blochează) — corectați lipiturile.",
                 "Fir liţat fără ferulă în bornă: firișoarele se rup/desfac, contact intermitent."]),
    3: dict(
        unelte="clește ferule 0,25, șurubelniță mică, multimetru",
        fa=["Cablul pupitrului (LiYY 6×0,25, 2 m) intră în cutie prin presetupa **G3** și în cutia pupitrului prin presetupa ei.",
            "**W08 (miez alb)**: J4.1 (ES+) → borna **11** a contactului NC al butonului E-STOP S1.",
            "**W09 (miez maro)**: J4.2 (ES−) → borna **12** a aceluiași contact NC.",
            "Releul K1 stă pe soclul de pe placă (orientarea dată de soclu). Miezul roz rămâne **rezervă**: tăiat scurt și izolat la ambele capete."],
        verifica=["Fără alimentare, cu E-STOP **eliberat**: ohmmetru J4.1–J4.2 ≈ 0 Ω (circuit închis); **apăsat**: întrerupt.",
                  "Cu alimentare: E-STOP eliberat ⇒ K1 face „clic”, +24V_MOT (TP) ≈ 24 V; apăsat ⇒ K1 cade, +24V_MOT = **0 V**."],
        greseli=["Firele pe contactul **NO** al butonului (dacă blocul are și NO): E-STOP-ul ar funcționa invers — măsurați cu ohmmetrul ca mai sus.",
                 "Butonul E-STOP montat departe de operator: trebuie să fie la îndemână din poziția de lucru."]),
    4: dict(
        unelte="multimetru, șurubelniță mică (doar pentru modulul LM2596 din varianta „placă făcută acasă”)",
        fa=["Pe placa asamblată (PCBA) convertorul U1 este fix (LM2596-5.0) — nu se reglează nimic, doar se verifică.",
            "Varianta cu **modul LM2596 reglabil** (placă făcută acasă): reglați modulul la **5,10 V** pe ieșire ÎNAINTE de a-l lega de placă, fără sarcină.",
            "Devkit-ul și driverul NU sunt încă montate."],
        verifica=["TP **+5V**: 4,9–5,2 V (modul reglabil: 5,05–5,15 V). TP **+24V_IO** ≈ 24 V.",
                  "Ohmmetru (fără alimentare) +5V–GND: > 300 Ω (nu scurtcircuit)."],
        greseli=["Modul MP1584 în loc de LM2596 (Vin max 28 V — prea aproape de 24 V): interzis.",
                 "Modul nereglat (ieșirea poate fi 12–20 V din fabrică!): distruge devkit-ul și display-ul."]),
    5: dict(
        unelte="niciuna (atenție la orientare)",
        fa=["**Scoateți sursa din priză.** Montați ESP32-S3-DevKitC-1 pe soclurile 2×22, cu **porturile USB spre marginea de jos** a plăcii "
            "(ca în desen); pinul J1.1 (3V3) al devkit-ului în colțul marcat pe serigrafie.",
            "Alimentați. Încărcați firmware-ul prin USB (vezi `firmware/`); în log apare pornirea și rețeaua Wi-Fi `Opritor-XXXX`."],
        verifica=["+5V_DK (pinul 5V al devkit-ului): 4,6–4,9 V; 3V3: 3,25–3,35 V.",
                  "Aplicația → Diagnoză: HOME, LIMITĂ, CONFIRM, E-STOP comută (LIMITĂ și E-STOP apar „activ” și cu firul deconectat — fail-safe).",
                  "VIN afișat în aplicație vs. multimetru la J1: diferență < 0,3 V."],
        greseli=["Devkit rotit 180°: 5 V ajunge pe GPIO — se distruge. Verificați de două ori înainte de alimentare.",
                 "Devkit decalat cu un rând de pini pe soclu."]),
    6: dict(
        unelte="multimetru, șurubelniță ceramică mică (Vref), pastă/radiator pentru driver",
        fa=["**Sursa scoasă din priză.** Verificați modulul TMC2209 nealimentat: ohmmetru între pinul **EN** și **GND** al modulului: **> 10 kΩ sau întrerupt** "
            "(module cu EN legat la GND nu sunt acceptate).",
            "Pinul **PDN_UART** al modulului trebuie legat la cip (BTT v1.3: implicit; altele: puntea „UART”). Dacă modulul are deja 1 kΩ pe UART, R12 se înlocuiește cu 0 Ω.",
            "Montați modulul pe soclu cu **pinul EN în colțul marcat EN** pe placă (VM/GND pe partea opusă). Lipiți radiatorul pe cip.",
            "Curentul motorului se setează din aplicație prin UART (`motorCurrent` = 900 mA). Rezervă fără UART: **Vref = 1,27 V** pentru 900 mA "
            "(I_RMS ≈ 0,707 × Vref, R_sense 0,11 Ω), măsurat între cursorul potențiometrului și GND, cu motorul **deconectat**."],
        verifica=["Alimentat, motor deconectat: log `TMC2209 versiune 0x21`, fără erori `uv_cp`.",
                  "EN_N (pinul EN al driverului): 3,3 V când driverul e dezactivat / < 0,2 V activ; cu E-STOP apăsat: 3,3 V orice ați comanda."],
        greseli=["Modul montat invers: modul și placă distruse instantaneu.",
                 "Driver alimentat fără motor conectat la mișcare / (de)conectarea motorului cu driverul alimentat: distruge TMC2209."]),
    7: dict(
        unelte="ciocan de lipit, tub termo 3 mm, clește JST-XH, multimetru",
        fa=["**Identificați bobinele motorului** cu ohmmetrul: perechile cu ≈ 1,4 Ω sunt bobinele (tipic negru–verde = A, roșu–albastru = B); între perechi: întrerupt.",
            "În cutie: W10…W13 (0,34 mm²) de la mufa panou **GX16-4** pinii 1–4 la **J2.1…J2.4** (A1, A2, B1, B2) — culorile interioare = culorile motorului.",
            "W18: papucul ecranului de la GX16 la punctul GND (gaura M3 de lângă J2). Ecranul se leagă **doar aici**.",
            "Cablul motorului LiYCY 4×0,34 (2 m): în mufa tată GX16, miezurile alb/maro/verde/galben pe pinii 1/2/3/4 (W14…W17); tresa răsucită și izolată la mufă (ecranul trece în W18 prin carcasa mufei).",
            "La motor: alb → negru (A+), maro → verde (A−), verde → roșu (B+), galben → albastru (B−), lipit + tub termo. Tresa se taie și se izolează."],
        verifica=["Fără alimentare, cu mufa GX16 cuplată, la J2 (mufa scoasă de pe placă): **J2.1–J2.2 ≈ 1,4 Ω**, **J2.3–J2.4 ≈ 1,4 Ω**, J2.1–J2.3 **întrerupt**.",
                  "Ecran: continuitate între tresa cablului și GND placă; NU între tresă și vreun miez.",
                  "Alimentat: mișcare de test la 300 mA, 20 mm/s, `jog +10 mm` ⇒ sania se îndepărtează de pânză. Dacă merge invers: `invertDir = true` (sau inversați A1↔A2)."],
        greseli=["O bobină împărțită între perechi (ex. negru–roșu): motorul vibrează și nu se rotește.",
                 "Conectarea/deconectarea GX16 cu placa alimentată: distruge driverul.",
                 "Ecranul legat la ambele capete: bucle de masă, perturbații."]),
    8: dict(
        unelte="clește JST-XH (sau mufe gata sertizate), cheie 17 pentru piulițele senzorului, multimetru",
        fa=["Montați senzorul M12 în suportul de la capătul dinspre pânză, la **1,5–2 mm** de ținta de oțel de pe sanie.",
            "Cablul senzorului intră prin presetupa **G1**; scurtați-l la lungimea necesară.",
            "**W19 maro (BN)** → J5.1 (+24V), **W20 negru (BK)** → J5.2 (OUT), **W21 albastru (BU)** → J5.3 (0V)."],
        verifica=["Alimentat: LED-ul senzorului se aprinde când apropiați metal; la J5.2 față de 0 V: 22–24 V fără țintă / < 2 V cu țintă.",
                  "Aplicația → Diagnoză: HOME comută. `home` ⇒ se oprește la senzor, apoi apropiere lentă; `homed: true`."],
        greseli=["Senzor PNP în loc de NPN: nu comută intrarea — folosiți NPN NO.",
                 "Distanță > 3 mm față de țintă: HOME instabil."]),
    9: dict(
        unelte="clește fast-on 2,8 sau ciocan de lipit, multimetru",
        fa=["Montați limitatorul la capătul îndepărtat, astfel încât să declanșeze cu ≥ 10 mm înainte ca sania să atingă tamponul.",
            "Cablul 3×0,25 (lungime = profil + 0,5 m) prin presetupa **G2**.",
            "**W22 maro**: J6.1 (+24V) → **COM**. **W23 alb**: J6.2 (SW_RET) → **NC**. Miezul verde rămâne liber, izolat. Borna NO a limitatorului rămâne liberă."],
        verifica=["Fără alimentare, cu mufa J6 scoasă: ohmmetru J6.1–J6.2 ≈ 0 Ω cu limitatorul liber, **întrerupt** cu limitatorul apăsat.",
                  "Alimentat: LIMITĂ „inactiv” normal, „activ” la apăsare **și** cu mufa J6 scoasă (fail-safe). Jog lent spre capăt ⇒ `fault` înainte de tampon."],
        greseli=["Fir pe NO în loc de NC: aplicația arată limita mereu activă, iar un fir rupt n-ar mai fi detectat."]),
    10: dict(
        unelte="clește ferule 0,25, clește JST-XH, multimetru",
        fa=["În cutia pupitrului, butonul CONFIRM S2 (NO + LED 24 V): **W24 (miez verde)** J7.1 (+24V) → borna **13**.",
            "**W25 (miez galben)** J7.2 (BTN) → borna **14**.",
            "**W26 (miez gri)** J7.3 (LED−) → borna **X2 (−)** a LED-ului.",
            "**W27 (punte roșie, 6 cm)**: borna **13** → borna **X1 (+)** a LED-ului (ferulă dublă la borna 13). J7.4 (0V) rămâne neconectat."],
        verifica=["Fără alimentare: ohmmetru J7.1–J7.2: întrerupt; buton apăsat ≈ 0 Ω.",
                  "Alimentat: aplicația → Diagnoză: CONFIRM comută; comanda de test a LED-ului aprinde butonul (verde)."],
        greseli=["Punte W27 uitată: LED-ul nu se aprinde niciodată.",
                 "LED-ul butonului de 230 V / 12 V în loc de 24 V: nu se aprinde sau se arde."]),
    11: dict(
        unelte="ciocan de lipit, tub termo, clește ferule 0,5, multimetru",
        fa=["Cablul HMI LiYCY-TP 2×2×0,5 (3 m, max 5 m) intră prin presetupa **G4**; perechea 1 = RS485 (alb/maro), perechea 2 = alimentare (verde/galben).",
            "La J13 (bornă detașabilă 5p): **W28 verde** → J13.1 (+5V), **W29 galben** → J13.2 (GND), **W30 tresa** (răsucită, cu tub termo) → J13.3 (SH), "
            "**W31 alb** → J13.4 (A), **W32 maro** → J13.5 (B).",
            "La display: W31 → borna RS485 **A**, W32 → borna **B**. Tresa se taie și se izolează (ecranul doar la controler).",
            "Alimentarea display-ului: W28 lipit de firul **roșu** al pigtail-ului USB-C (W33), W29 de firul **negru** (W34), tub termo pe fiecare; "
            "pigtail-ul în portul USB-C al display-ului (vezi DISPLAY.md §4 — de verificat pe placa reală).",
            "Jumperul **JP1** (terminare 120 Ω): pus dacă display-ul NU are terminare proprie (DISPLAY.md §3)."],
        verifica=["Fără alimentare: J13.1–J13.2 > 100 Ω; continuitate J13.4 → borna A a display-ului și J13.5 → B (A–B nu sunt inversate).",
                  "Alimentat: la portul display-ului 4,75–5,2 V; V(A) − V(B) în repaus ≥ 0,2 V.",
                  "Display-ul afișează starea controlerului; scoaterea cablului ⇒ „Legătură pierdută” în ≤ 1 s."],
        greseli=["A și B inversate: nu există comunicație (nu se strică nimic) — inversați W31/W32 la display.",
                 "Display alimentat simultan din J13 și din PC prin USB: VBUS-uri legate între ele — deconectați J13.1 la programare.",
                 "Cablu de 0,25 mm² pentru alimentare la 5 m: cădere prea mare, display-ul se resetează la luminozitate maximă."]),
    12: dict(
        unelte="ciocan de lipit, clește JST-XH",
        fa=["Banda cu 3 LED-uri WS2812B se lipește în capacul cutiei (sub o fereastră difuză), cu **săgeata benzii dinspre placă**.",
            "**W35 roșu** J10.1 → 5V, **W36 galben** J10.2 → DIN, **W37 negru** J10.3 → GND (lipite pe pad-urile benzii).",
            "Buzzerul BZ1 este pe placă — nu are fire."],
        verifica=["La pornire: LED-urile se aprind conform stării (galben = trebuie homing); buzzerul face un bip scurt.",
                  "Dacă LED-urile nu se aprind: verificați sensul săgeții (DIN, nu DOUT) și 5 V la pad."],
        greseli=["Fir pe DOUT în loc de DIN.", "5 V și GND inversate pe bandă: LED-urile se ard."]),
    13: dict(
        unelte="clește JST-XH, multimetru; fișa tehnică a encoderului",
        fa=["**Encoder (opțional, recomandat la 3000 mm)**: cablul capului de citire prin presetupa **G5**; W38…W43 conform fișei producătorului "
            "(+5V → J9.1, 0V → J9.2, A → J9.3, B → J9.4, Z → J9.5, ecran → J9.6). Culorile din desen sunt doar exemple — **verificați fișa**.",
            "**Sondă DS18B20 (opțional)** prin presetupa **G6**: W44 roșu → J11.1 (+3V3), W45 galben → J11.2 (DQ), W46 negru → J11.3 (0V). Sonda se lipește pe profil, la mijloc."],
        verifica=["Encoder: aplicația → Diagnoză: `encPos` crește când împingeți sania spre +X; la 100 mm de deplasare diferența față de poziția motorului < 0,2 mm (înainte de calibrare).",
                  "DS18B20: temperatura afișată plauzibilă (±1 K față de un termometru)."],
        greseli=["Encoder alimentat la 24 V: distrus — doar 5 V (J9.1).", "Encoder cu ieșiri diferențiale RS422 (A/A̅): necesită adaptor; folosiți variante TTL/open-collector."]),
    14: dict(
        unelte="multimetru, dinamometru (cântar de bagaje), șubler",
        fa=["Puneți capacul cutiei; strângeți toate presetupele; trageți ușor de fiecare cablu (nu trebuie să se miște în presetupă).",
            "Verificați că **niciun fir nu merge spre fierăstrău** — opritorul este independent.",
            "Parcurgeți tabelul de mai jos (prima punere în funcțiune), apoi calibrarea din MECANICA §6."],
        verifica=["E-STOP în timpul unui jog ⇒ oprire imediată, motorul liber, stare `estop`.",
                  "Homing, limita de capăt, stall (țineți ușor sania cu o bucată de lemn la jog lent ⇒ `stall`).",
                  "Curent nominal 900 mA, 800 mm/s², cursă completă de 10 ori: fără pași pierduți (re-homing: abatere < 0,05 mm), radiator driver < 70 °C.",
                  "Calibrare: abateri ≤ ±0,1 mm la 300 / 1000 / 1800 mm."],
        greseli=["Lipsa ferulelor, presetupe nestrânse, cabluri care ating cureaua sau sania în mișcare."]),
}


def write_md():
    out = ["# CABLARE — ghid pas cu pas (pentru începători)", "",
           "> Fișier generat de `tools/gen_cablare.py` (împreună cu desenele). Nu editați manual — modificați scriptul și rulați "
           "`python3 hardware/tools/gen_cablare.py`.", "",
           "Desenul complet, fir cu fir: [`cablare-complet.pdf`](cablare-complet.pdf) / [`cablare-complet.png`](cablare-complet.png). "
           "Lista tuturor firelor: [`lista-fire.csv`](lista-fire.csv). Schema electrică: [`schema.pdf`](schema.pdf). Pini: [`PINOUT.md`](PINOUT.md). "
           "Piese: [`BOM.md`](BOM.md). Display: [`DISPLAY.md`](DISPLAY.md). Mecanică: [`MECANICA.md`](MECANICA.md).", "",
           "> **Construiți primul exemplar acasă, fără placa PCB?** Interiorul cutiei se face din **module** (ESP32 pe placă de borne, driver pe placă-adaptor, "
           "optocuploare, releu pe șină DIN): urmați [`CABLARE-MODULE.md`](CABLARE-MODULE.md) / [`cablare-module.pdf`](cablare-module.pdf). "
           "Placa OD-CTRL desenată aici este varianta „produs asamblat” — **PCB: de proiectat (KiCad) — etapa următoare**. "
           "Exteriorul (sursă, motor, senzori, pupitru, display) este identic în ambele variante.", "",
           "> ⚠ **Reguli de bază**",
           "> 1. Lucrați **numai cu sursa scoasă din priză**. Condensatoarele de 470 µF se descarcă în câteva secunde — așteptați ca LED-ul POWER să se stingă.",
           "> 2. **Nu conectați/deconectați niciodată motorul cu driverul alimentat** — TMC2209 se distruge instantaneu.",
           "> 3. **Zona 230 V** (doar la varianta B de alimentare) — **numai electrician autorizat**. Varianta A (kit) nu cere nicio lucrare la 230 V.",
           "> 4. **Opritorul nu se leagă de fierăstrău**: nu comandă și nu detectează pânza. Fierăstrăul rămâne cablat exact ca de la producător; îl porniți și opriți dumneavoastră.",
           "> 5. Toate firele liţate din borne cu șurub se termină cu **ferule**; fiecare fir primește la ambele capete **inelul de marcaj** cu ID-ul lui (W01…W46).",
           "",
           "**Montaj stânga / dreapta, motor la oricare capăt** (MECANICA §3.4): cablarea este identică. Montajul pe stânga = aceeași șină rotită 180°; "
           "nu se schimbă niciun fir. Cu motorul la capătul îndepărtat de pânză se folosește prelungitorul de cablu motor de 3 m (BOM, opțional) și se "
           "setează `invertDir = true` în aplicație; HOME rămâne la capătul dinspre pânză, limitatorul la capătul îndepărtat. **Nu există niciun cablu spre fierăstrău.**",
           "",
           "## Cum folosiți acest ghid",
           "Faceți pașii **în ordine**. La fiecare pas: (1) priviți imaginea — doar firele pasului sunt colorate; (2) puneți firele din tabel, "
           "unul câte unul, bifându-le; (3) faceți măsurătorile din caseta **Verifică** — nu treceți mai departe până nu ies valorile corecte.",
           "",
           "| Secțiune | Tip | Terminație |", "|---|---|---|",
           "| 0,75 mm² (AWG 18) | fir liţat roșu/negru | ferulă 0,75 în borne cu șurub |",
           "| 0,5 mm² (AWG 20) | cablu HMI LiYCY-TP 2×2×0,5 | ferulă 0,5 / lipit |",
           "| 0,34 mm² (AWG 22) | motor (fire interne + cablu LiYCY 4×0,34) | pin JST-XH crimpat / lipit în GX16 |",
           "| 0,25 mm² (AWG 24) | senzori, butoane, LED | pin JST-XH crimpat / ferulă 0,25 |",
           "",
           "Unelte generale: multimetru, șurubelnițe mici, clește de dezizolat, clește de sertizat JST-XH (sau mufe gata sertizate), clește ferule 0,25–0,75, "
           "ciocan de lipit + fludor, tub termocontractabil 3/6 mm, inele de marcaj, coliere.",
           ""]
    for n, title, _ in STEPS:
        doc = STEP_DOC[n]
        out += [f"## Pasul {n} — {title}", "",
                f"![Pasul {n}](pasi/pas-{n:02d}.png)", "",
                f"**Unelte:** {doc['unelte']}.", ""]
        out += [f"{i}. {t}" for i, t in enumerate(doc["fa"], 1)]
        ws = [w for w in WIRES if w[1] == n]
        if ws:
            out += ["", "| Fir | De la (componentă, pin) | La (componentă, pin) | Culoare | Secțiune | Lungime aprox. | Terminații |",
                    "|---|---|---|---|---|---:|---|"]
            for w in ws:
                out.append(f"| **{w[0]}** | {w[3][0]}, **{w[3][1]}** | {w[4][0]}, **{w[4][1]}** | {w[5]} | {w[6].replace('.', ',')} mm² ({AWG.get(w[6], '')}) | "
                           f"{str(w[7]).replace('.', ',')} m | {w[9]} / {w[10]} |")
            notes = [f"{w[0]}: {w[12]}" for w in ws if w[12]]
            if notes:
                out += ["", "Note: " + "; ".join(notes) + "."]
        elif n != 14:
            out += ["", "_La acest pas nu se pun fire._"]
        out += ["", "> **Verifică** (înainte de pasul următor):"]
        out += [f"> - {t}" for t in doc["verifica"]]
        out += ["", "**Greșeli frecvente:** " + " ".join(f"({i}) {t}" for i, t in enumerate(doc["greseli"], 1)), ""]
        if n == 14:
            out += ["### Măsurători de referință (placă funcțională)", "",
                    "| Punct | Condiție | Valoare |", "|---|---|---|",
                    "| J1.1–J1.2 | alimentat | 23,5–24,5 V |",
                    "| TP +5V / +3V3 | alimentat | 4,9–5,2 V / 3,25–3,35 V |",
                    "| EN_N (pinul EN al driverului) | driver dezactivat / activat / E-STOP apăsat | 3,3 V / < 0,2 V / 3,3 V |",
                    "| GPIO intrare optocuplată (ex. HOME) | inactiv / activ | 3,3 V / < 0,4 V |",
                    "| J5.2 față de 0 V | fără țintă / cu țintă | 22–24 V / < 2 V |",
                    "| VIN_SENSE (GPIO1) | Vin = 24 V | 2,18 V |",
                    "| Bobina K1 | E-STOP eliberat | ≈ 23 V |",
                    "| J13.1 (+5V display) | alimentat | 5,0–5,2 V (la display ≥ 4,75 V) |",
                    "| V(A) − V(B) RS485 | repaus | ≥ 0,2 V |",
                    "| Curent total din sursă | repaus, motor ținut, display aprins | 0,3–0,45 A |", "",
                    "### Probleme frecvente", "",
                    "| Simptom | Cauză probabilă | Remediere |", "|---|---|---|",
                    "| Motorul vibrează dar nu se rotește | o bobină inversată sau întreruptă | pasul 7: perechile ≈ 1,4 Ω |",
                    "| Sens greșit | ordinea bobinelor / motor montat la capătul îndepărtat | `invertDir` în aplicație (MECANICA §3.4) |",
                    "| Driverul nu răspunde pe UART | VM lipsă (E-STOP apăsat), PDN_UART nelegat | eliberați E-STOP; pasul 6 |",
                    "| Pași pierduți la viteză mare | curent mic, frecare mare, rezonanță | 900 → 1100 mA, excentricele roților, `maxSpeed` mai mic |",
                    "| Lungimi greșite constant / proporțional | zero / scală necalibrate | `setZero` / `calibrate` (MECANICA §6) |",
                    "| Display-ul se resetează | cădere de tensiune pe cablul HMI | secțiune 0,5 mm², cablu ≤ 5 m, J13.1 ≥ 5,0 V |",
                    "| Display fără date | A/B inversate, JP1 greșit | pasul 11 |",
                    "| HOME instabil | senzor prea departe de țintă (> 3 mm) | 1,5–2 mm |", ""]
    out += ["## Lista completă a firelor", "",
            "| Fir | Pas | Circuit | De la | La | Culoare | mm² | Lungime |", "|---|---:|---|---|---|---|---:|---:|"]
    for w in WIRES:
        out.append(f"| {w[0]} | {w[1]} | {w[2]} | {w[3][0]} {w[3][1]} | {w[4][0]} {w[4][1]} | {w[5]} | {w[6].replace('.', ',')} | {str(w[7]).replace('.', ',')} m |")
    out.append("")
    open(os.path.join(HW, "CABLARE.md"), "w", encoding="utf-8").write("\n".join(out))


if __name__ == "__main__":
    main()
    write_md()
