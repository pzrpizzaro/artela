#!/usr/bin/env python3
"""Desen de ansamblu mecanic (vedere de sus, vedere frontală, secțiune A-A, detalii capete) -> hardware/mecanica.svg/.pdf/.png"""
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
HW = os.path.dirname(HERE)
sys.path.insert(0, HERE)
from schlib import Sheet, BLOCK, INK  # noqa: E402

S = 0.6          # px/mm pentru vederile generale
X0 = 150         # px la care se află planul pânzei (X = 0)
DIM = "#0b5394"
ALU = "#d9dee5"
STEEL = "#aab3bd"
WOOD = "#f1e3c6"
RED = "#b3261e"


def px(x):
    return X0 + x * S


def arrow(s, x, y, dirx, diry, col=DIM):
    import math
    a = math.atan2(diry, dirx)
    L, W = 9, 3.2
    p1 = (x - L * math.cos(a) + W * math.sin(a), y - L * math.sin(a) - W * math.cos(a))
    p2 = (x - L * math.cos(a) - W * math.sin(a), y - L * math.sin(a) + W * math.cos(a))
    s.raw(f'<path d="M {x:.1f} {y:.1f} L {p1[0]:.1f} {p1[1]:.1f} L {p2[0]:.1f} {p2[1]:.1f} Z" fill="{col}"/>')


def hdim(s, xa, xb, y, text, ext_from=None, col=DIM, size=10):
    """Cotă orizontală între xa și xb (px) la înălțimea y. ext_from: y de unde pornesc liniile ajutătoare."""
    if ext_from is not None:
        s.line(xa, ext_from, xa, y + (5 if y > ext_from else -5), col=col, w=0.7)
        s.line(xb, ext_from, xb, y + (5 if y > ext_from else -5), col=col, w=0.7)
    s.line(xa, y, xb, y, col=col, w=0.9)
    arrow(s, xa, y, -1, 0, col)
    arrow(s, xb, y, 1, 0, col)
    s.text((xa + xb) / 2, y - 4, text, size, "middle", col=col, weight="bold")


def vdim(s, x, ya, yb, text, ext_from=None, col=DIM, size=9.5, side="r"):
    if ext_from is not None:
        s.line(ext_from, ya, x + 5, ya, col=col, w=0.7)
        s.line(ext_from, yb, x + 5, yb, col=col, w=0.7)
    s.line(x, ya, x, yb, col=col, w=0.9)
    arrow(s, x, ya, 0, -1, col)
    arrow(s, x, yb, 0, 1, col)
    if side == "r":
        s.text(x + 5, (ya + yb) / 2 + 3, text, size, col=col, weight="bold")
    else:
        s.text(x - 5, (ya + yb) / 2 + 3, text, size, "end", col=col, weight="bold")


def callout(s, x, y, tx, ty, num, text=None):
    s.line(x, y, tx, ty, col="#444", w=0.8)
    s.raw(f'<circle cx="{x}" cy="{y}" r="2.2" fill="#444"/>')
    s.raw(f'<circle cx="{tx}" cy="{ty}" r="9" fill="#fff" stroke="#14365c" stroke-width="1.3"/>')
    s.text(tx, ty + 3.8, str(num), 10, "middle", col="#14365c", weight="bold")
    if text:
        s.text(tx + 13, ty + 4, text, 9.5)


def poly(s, pts, fill="none", col=INK, w=1.4, dash=None):
    d = f' stroke-dasharray="{dash}"' if dash else ""
    p = " ".join(f"{a:.1f},{b:.1f}" for a, b in pts)
    s.raw(f'<polygon points="{p}" fill="{fill}" stroke="{col}" stroke-width="{w}"{d}/>')


def main():
    s = Sheet()
    s.frame("Ansamblu șină 2200 mm (montaj B), sanie, flip-stop", 1, 2, "A", "2026-12-22", "mecanica.svg", sub="Mecanică", gen="tools/gen_mecanica.py")

    # cote de montaj (mm, față de planul pânzei)
    PROF0, PROF1 = 100, 2300           # profil 2200 mm
    PUL, IDL = 82, 2318                 # axe fulie / rolă
    CAR_L = 120                         # lungime sanie
    XMIN = 130                          # fața opritorului la capătul stâng al cursei
    XMAX = XMIN + 2000

    # =============== VEDERE DE SUS ===============
    s.block(50, 60, 1500, 300, "VEDERE DE SUS (scara 1:~6,5 pe desen A3)", "Y = adâncime, X = lungime")
    yb = 110          # spatele mesei
    # masă suport (evacuare) + fierăstrău
    s.rect(px(-140), yb, px(2330) - px(-140), 200, col="#8a7350", fill=WOOD, sw=1)
    s.text(px(1400), yb + 190, "masă de evacuare / suport piese (lemn, nivel cu masa fierăstrăului)", 9.5, "middle", col="#6b5532", style="italic")
    # fierăstrău (pendular) - pânza
    s.rect(px(-140), yb + 10, 80, 180, col="#555", fill="#e6e6e6", sw=1.2, rx=4)
    s.raw(f'<rect x="{px(-3)}" y="{yb+60}" width="{6*S+2}" height="120" fill="{RED}" opacity="0.85"/>')
    s.text(px(-75), yb + 30, "FIERĂSTRĂU", 9, "middle", weight="bold")
    s.text(px(-75), yb + 42, "(montaj B)", 8.5, "middle", col=BLOCK)
    s.text(px(0) + 6, yb + 75, "pânza", 9, col=RED, weight="bold")
    s.text(px(0) + 6, yb + 87, "X = 0", 9, col=RED, weight="bold")
    # gard (fence)
    yf = yb + 60
    s.rect(px(-140), yf - 8, px(2330) - px(-140), 8, col=INK, fill="#c8ccd2", sw=1)
    s.text(px(1900), yf - 12, "gard (fence) – fața de sprijin a piesei", 9, "middle", col=BLOCK)
    # profil V-slot 2060 (în spatele gardului)
    yp0 = yb + 8
    s.rect(px(PROF0), yp0, 2200 * S, 60 * S * 0.75, col=INK, fill=ALU, sw=1.2)
    # curea (ramuri)
    yc1 = yp0 + 10
    yc2 = yp0 + 23
    s.line(px(PUL), yc1, px(IDL), yc1, col="#333", w=1.6)
    s.line(px(PUL), yc2, px(IDL), yc2, col="#333", w=1.6, dash="6 3")
    # fulie și rolă
    for xx, lab in ((PUL, "fulie 20T"), (IDL, "rolă 20T")):
        s.raw(f'<circle cx="{px(xx)}" cy="{(yc1+yc2)/2}" r="7" fill="#fff" stroke="{INK}" stroke-width="1.3"/>')
    # motor (vedere de sus: pătrat 42)
    s.rect(px(PUL) - 13, (yc1 + yc2) / 2 - 13, 26, 26, col=INK, fill="#3c4650", sw=1)
    s.text(px(PUL), (yc1 + yc2) / 2 + 3.5, "M", 9, "middle", col="#fff", weight="bold")
    # rolă: tensionare
    s.rect(px(IDL) - 14, yc1 - 10, 30, yc2 - yc1 + 20, col=INK, fill="none", sw=1, dash="3 2")
    # sanie
    xc = 900
    s.rect(px(xc), yp0 - 4, CAR_L * S, 60 * S * 0.75 + 8, col=INK, fill="#9fb4c9", sw=1.4, rx=2)
    # braț flip-stop peste gard
    s.rect(px(xc) - 2, yp0 + 25, 14, (yf + 40) - (yp0 + 25), col=INK, fill="#e08a1e", sw=1.2)
    s.rect(px(xc) - 2, yf + 2, 14, 38, col=INK, fill="#f3b34c", sw=1.2)
    # piesa
    s.rect(px(0) + 4, yf + 2, px(xc) - 2 - px(0) - 4, 30, col="#7a5a2a", fill="#e7c98f", sw=1)
    s.text((px(0) + px(xc)) / 2, yf + 21, "piesă (se debitează la cota X)", 9.5, "middle", col="#5a3e15", weight="bold")
    # senzori, limită
    s.rect(px(140) - 6, yp0 - 12, 12, 10, col=INK, fill="#ffd54f", sw=1)
    s.rect(px(2275) - 6, yp0 - 12, 12, 10, col=INK, fill="#ef9a9a", sw=1)
    # pupitru
    s.rect(px(60) - 2, yf + 100, 46, 28, col=INK, fill="#fff3c4", sw=1.2, rx=3)
    s.raw(f'<circle cx="{px(60)+10}" cy="{yf+114}" r="7" fill="{RED}"/>')
    s.raw(f'<circle cx="{px(60)+31}" cy="{yf+114}" r="6" fill="#43a047"/>')
    # callouts sus
    callout(s, px(PUL), (yc1 + yc2) / 2, 250, 84, 1, "motor NEMA 17 vertical + fulie; deasupra: cutia OD-CTRL (2)")
    callout(s, px(140), yp0 - 8, 640, 84, 3, "senzor HOME M12")
    callout(s, px(xc) + 40, yp0 + 8, 820, 84, 4, "sanie (gantry 20-80, 4 roți V)")
    callout(s, px(xc) + 5, yf + 20, px(xc) + 120, yf + 55, 5, "flip-stop rabatabil")
    callout(s, px(2275), yp0 - 8, 1300, 84, 6, "limitator capăt (NC)")
    callout(s, px(IDL), yc2 + 8, 1420, yf + 55, 7, "rolă + tensionare")
    callout(s, px(60) + 20, yf + 128, px(200), yf + 155, 8, "pupitru E-STOP + CONFIRM (la operator)")
    callout(s, px(1500), yc1, px(1500), yf + 55, 9, "curea GT2 10 mm oțel")
    # cote vedere sus
    hdim(s, px(0), px(xc), yf + 95, "X = cota programată (fața opritorului ↔ pânză)", ext_from=yf + 40)
    hdim(s, px(PROF0), px(PROF1), 344, "profil V-slot 2060 – 2200 mm", ext_from=yp0 + 45)
    hdim(s, px(0), px(PROF0), 344, "A=100", ext_from=yp0 + 45, size=8.5)

    # =============== VEDERE FRONTALĂ ===============
    s.block(50, 390, 1500, 230, "VEDERE FRONTALĂ (dinspre operator)", "")
    yt = 560   # nivel masă
    bcy = yt - (127 - 15) * S
    s.raw(f'<circle cx="{px(0)}" cy="{bcy}" r="{254/2*S}" fill="#fff" stroke="{RED}" stroke-width="2"/>')
    s.rect(px(-140), yt, px(2330) - px(-140), 22, col="#8a7350", fill=WOOD, sw=1)
    s.line(px(0), bcy - 254 / 2 * S, px(0), yt, col=RED, w=1, dash="5 3")
    s.text(68, 604, "pânză Ø254–305 (X = 0)", 8.5, col=RED, weight="bold")
    # profil (20 înălțime) pe masă
    yp = yt - 20 * S * 1.5
    s.rect(px(PROF0), yp, 2200 * S, 20 * S * 1.5, col=INK, fill=ALU, sw=1.2)
    # plăci capăt
    s.rect(px(PROF0) - 8, yp - 26, 8, 26 + 20 * S * 1.5, col=INK, fill=STEEL, sw=1)
    s.rect(px(PROF1), yp - 26, 8, 26 + 20 * S * 1.5, col=INK, fill=STEEL, sw=1)
    # motor vertical (corp deasupra)
    s.rect(px(PUL) - 13, yp - 26 - 48 * S * 1.2, 26, 48 * S * 1.2, col=INK, fill="#3c4650", sw=1)
    s.rect(px(PROF0) - 10, yp - 26 - 48 * S * 1.2 - 38, 110, 36, col=INK, fill="#2f3a46", sw=1, rx=3)
    s.text(px(PROF0) + 45, yp - 26 - 48 * S * 1.2 - 16, "OD-CTRL", 9, "middle", col="#fff", weight="bold")
    # capac curea
    s.rect(px(PROF0), yp - 12, 2200 * S, 12, col="#666", fill="#eceff1", sw=0.8, dash="4 2")
    # sanie + flip stop
    s.rect(px(xc), yp - 18, CAR_L * S, 10, col=INK, fill="#9fb4c9", sw=1.3)
    s.rect(px(xc) - 2, yp - 8, 14, yt - (yp - 8) - 1, col=INK, fill="#e08a1e", sw=1.2)
    # braț rabatat (punctat)
    s.raw(f'<path d="M {px(xc)+5} {yp-12} L {px(xc)-40} {yp-55}" stroke="#e08a1e" stroke-width="10" opacity="0.35"/>')
    s.text(px(xc) - 95, yp - 58, "poziție rabatată", 8.5, col="#b26a00", style="italic")
    s.rect(px(0) + 4, yt - 30, px(xc) - 2 - px(0) - 4, 30, col="#7a5a2a", fill="#e7c98f", sw=1)
    # senzori
    s.rect(px(140) - 5, yp - 34, 10, 16, col=INK, fill="#ffd54f", sw=1)
    s.rect(px(2275) - 6, yp - 30, 12, 12, col=INK, fill="#ef9a9a", sw=1)
    # cote
    hdim(s, px(XMIN), px(XMAX), 420 + 18, f"cursă utilă 2000 mm  (X = {XMIN} … {XMAX} la A = 100 mm)", ext_from=yp - 20)
    callout(s, px(1200), yp - 6, px(1250), 470, 10, "capac anti-praf + perii pe sanie")
    callout(s, px(xc) + 5, yt - 15, px(xc) + 140, 505, 11, "fața opritorului (pastilă reglabilă)")

    # =============== SECȚIUNEA A-A ===============
    s.block(50, 650, 520, 380, "SECȚIUNEA A-A prin sanie (scara 2:1 față de 1:1 mm)", "")
    k = 2.2
    ox, oy = 322, 950   # Y = 0 (fața profilului dinspre operator), Z = 0 (masa)
    def P(yy, zz):
        return ox + yy * k, oy - zz * k
    def box(y0, z0, y1, z1, **kw):
        a, b = P(y0, z1)
        s.rect(a, b, (y1 - y0) * k, (z1 - z0) * k, **kw)
    s.rect(60, oy, 500, 14, col="#8a7350", fill=WOOD, sw=1)
    s.text(470, oy + 11, "masă suport", 8.5, col="#6b5532")
    # piesa (în spatele paletei, ascunsă)
    box(-95, 0, -30, 25, col="#7a5a2a", fill="#e7c98f", sw=1, dash="4 2")
    # gard
    box(-30, 0, -22, 36, col=INK, fill="#c8ccd2", sw=1.2)
    # profil 2060
    box(0, 0, 60, 20, col=INK, fill=ALU, sw=1.4)
    for i in range(3):
        cy = 10 + 20 * i
        poly(s, [P(cy - 3.1, 20), P(cy - 5.5, 17.5), P(cy + 5.5, 17.5), P(cy + 3.1, 20)], fill="#fff", w=1)
    for yy, sg in ((0, 1), (60, -1)):
        poly(s, [P(yy, 13), P(yy + sg * 2.5, 11.5), P(yy + sg * 2.5, 8.5), P(yy, 7)], fill="#fff", w=1)
    # roți V + axe
    for yc in (-6, 66):
        box(yc - 6, 4.5, yc + 6, 15.5, col=INK, fill="#e0e0e0", sw=1.1, rx=4)
        a, b = P(yc, 15.5)
        c, d = P(yc, 34)
        s.line(a, b, c, d, col=INK, w=1.8)
    # placa sanie
    box(-20, 34, 80, 40, col=INK, fill="#9fb4c9", sw=1.4)
    # curea: ramura prinsă (Y=24) și retur (Y=36,7)
    box(23.3, 22, 24.7, 32, col="#222", fill="#333", sw=1)
    box(36, 22, 37.4, 32, col="#222", fill="#333", sw=1)
    box(16, 21, 22.6, 34, col=INK, fill="#c5cae9", sw=1)
    # flip-stop: articulație la Y=-20, Z=43; braț orizontal până la Y=-100; paletă Y -100..-34, Z 2..46
    box(-100, 40, -14, 46, col=INK, fill="#e08a1e", sw=1.2)
    box(-100, 2, -34, 40, col=INK, fill="#f3b34c", sw=1.2)
    a, b = P(-17, 43)
    s.raw(f'<circle cx="{a}" cy="{b}" r="6" fill="#fff" stroke="{INK}" stroke-width="1.3"/>')
    hx, hy = P(-67, 20)
    s.text(hx, hy, "paleta opritorului", 8.5, "middle", col="#6b4300", weight="bold")
    s.text(hx, hy + 11, "(fața spre pânză)", 8, "middle", col="#6b4300")
    callout(s, a, b, 300, 700, 12, "articulație Ø6, ax paralel cu X")
    callout(s, *P(45, 5), 420, 752, 13, "V-slot 2060")
    callout(s, *P(66, 10), 470, 790, 14, "roți V POM, ax prin placă")
    callout(s, *P(36.7, 30), 470, 828, 15, "ramuri curea (12,7 mm)")
    callout(s, *P(19, 28), 120, 712, 16, "clemă curea")
    callout(s, *P(-26, 30), 120, 748, 17, "gard")
    callout(s, *P(-80, 12), 120, 784, 18, "piesă (în spate)")
    vdim(s, P(80, 0)[0] + 18, P(0, 40)[1], P(0, 0)[1], "40", side="r", size=8.5)
    hdim(s, P(0, 0)[0], P(60, 0)[0], oy + 30, "60", ext_from=oy, size=8.5)
    # =============== DETALII CAPETE ===============
    s.block(590, 650, 545, 380, "DETALII: capăt motor (stânga) / capăt rolă (dreapta)", "")
    # capăt motor (vedere sus mărită)
    k2 = 1.6
    mx, my = 720, 820
    s.rect(mx - 21 * k2, my - 21 * k2, 42 * k2, 42 * k2, col=INK, fill="#3c4650", sw=1.2)
    s.raw(f'<circle cx="{mx}" cy="{my}" r="{6.37*k2}" fill="#fff" stroke="{INK}" stroke-width="1.4"/>')
    s.line(mx, my - 6.37 * k2, mx + 150, my - 6.37 * k2, col="#222", w=2)
    s.line(mx, my + 6.37 * k2, mx + 150, my + 6.37 * k2, col="#222", w=2)
    s.rect(mx + 30 * k2, my - 32 * k2, 6, 64 * k2, col=INK, fill=STEEL, sw=1)
    s.text(mx, my - 40 * k2, "placă motor Al 5 mm", 9, "middle")
    s.raw(f'<path d="M {mx-12*k2} {my-12*k2} a {17*k2} {17*k2} 0 1 0 1 0" fill="none" stroke="{RED}" stroke-width="1.2" stroke-dasharray="4 2"/>')
    s.text(mx, my + 40 * k2, "apărătoare fulie (gol ≤ 4 mm)", 9, "middle", col=RED)
    s.text(mx + 75, my - 18, "Ø12,73 primitiv", 8.5, col=DIM)
    # rolă / tensionare
    ix, iy = 1010, 820
    s.rect(ix - 20 * k2, iy - 24 * k2, 52 * k2, 48 * k2, col=INK, fill="none", sw=1.2, dash="4 2")
    s.raw(f'<circle cx="{ix}" cy="{iy}" r="{6.37*k2}" fill="#fff" stroke="{INK}" stroke-width="1.4"/>')
    s.line(ix, iy - 6.37 * k2, ix - 150, iy - 6.37 * k2, col="#222", w=2)
    s.line(ix, iy + 6.37 * k2, ix - 150, iy + 6.37 * k2, col="#222", w=2)
    s.rect(ix + 4 * k2, iy - 4 * k2, 30 * k2, 8 * k2, col=INK, fill=STEEL, sw=1)
    s.text(ix + 22 * k2, iy + 15 * k2, "șurub M5 tensionare", 8.5, "middle")
    s.line(ix - 12, iy + 34 * k2, ix + 22, iy + 34 * k2, col=DIM, w=1)
    arrow(s, ix - 12, iy + 34 * k2, -1, 0)
    arrow(s, ix + 22, iy + 34 * k2, 1, 0)
    s.text(ix + 5, iy + 34 * k2 + 14, "cursă tensionare ±10 mm", 8.5, "middle", col=DIM)
    s.text(ix, iy - 40 * k2, "suport rolă culisant", 9, "middle")
    s.note(605, 945, ["Pretensionare 25–30 N/ramură (f ≈ 10–11 Hz pe ramura liberă).",
                      "Fulia la ≤ 8 mm de flanșa motorului; șurub pe teșitura axului + Loctite 243.",
                      "Ambele capete: apărători închise, deschideri ≤ 4 mm (EN ISO 13857).",
                      "Tampoane cauciuc la capete; sania nu poate atinge fulia/rola."], 9, "#333", 14)

    # =============== NOTE ===============
    s.block(1150, 650, 400, 300, "NOTE", "")
    s.note(1165, 680, ["1. Cote în mm. X se măsoară de la planul pânzei",
                       "   (dinte, partea dinspre opritor) la fața opritorului.",
                       "2. A (distanța pânză–profil) depinde de montaj; cu",
                       f"   A = 100: minPos ≈ {XMIN}, maxPos ≈ {XMAX} (se setează",
                       "   în cfg după calibrare; homeOffset ≈ minPos − 2).",
                       "3. Profilul se fixează pe masă la max. 500 mm",
                       "   (5 colțare), paralel cu gardul ±0,2 mm/2 m.",
                       "4. Gardul e separat de șină: împingerea piesei",
                       "   nu încarcă profilul transversal.",
                       "5. Flip-stop rabatat: piesele lungi trec pe sub braț;",
                       "   senzor opțional de poziție braț (expandor I²C, rev. B).",
                       "6. Foaia 1 = montaj B (masă de evacuare + gard propriu).",
                       "   Circular de masă (montaj A, pe alimentare), stânga/",
                       "   dreapta, bride, picioare, flip-stop: foaia 2, MECANICA §3.",
                       "7. Masa sanie ≈ 1,5 kg; forța max. la blocare ≈ 42 N."], 9.2, "#222", 15.5)
    return s


# =====================================================================================
# FOAIA 2 — montaj universal pe circular de masă: stânga/dreapta, bride, picioare, flip-stop
# =====================================================================================
ORANGE = "#e08a1e"
ORANGE2 = "#f3b34c"
PIECE = "#e7c98f"


def rect2(s, xa, ya, xb, yb, **kw):
    s.rect(min(xa, xb), min(ya, yb), abs(xb - xa), abs(yb - ya), **kw)


def top_view(s, ox, oy, mirror):
    """Vedere de sus, circular de masă, montaj A (opritor pe partea de alimentare). ox = x px al pânzei."""
    k = 0.2
    sg = -1 if mirror else 1

    def fx(xmm):
        return ox + sg * xmm * k
    A = 150
    ty0, ty1 = oy, oy + 130            # masa fierăstrăului (650 mm adâncime), față = ty1
    # masa fierăstrăului (−450 … +350 mm față de pânză, în sensul X)
    rect2(s, fx(-450), ty0, fx(350), ty1, col="#555", fill="#e6e6e6", sw=1.3)
    # masa de sprijin (prelungire) – MU5
    rect2(s, fx(350), ty0 + 20, fx(A + 2200 + 20), ty1, col="#8a7350", fill=WOOD, sw=1)
    # canale ghidaj transversal
    for xm in (-250, 200):
        s.line(fx(xm), ty0, fx(xm), ty1, col="#999", w=1, dash="4 3")
    # pânza (fanta) — dinții intră în piesă la y ≈ ty0+100
    rect2(s, ox - 2, ty0 + 20, ox + 2, ty0 + 100, col=RED, fill=RED, sw=1)
    # șina 2060 în fața mesei (pe bride + grindă), la nivelul mesei
    yr0, yr1 = ty1 + 6, ty1 + 18
    rect2(s, fx(A), yr0, fx(A + 2200), yr1, col=INK, fill=ALU, sw=1.2)
    # bride pe marginea mesei (2) + picioare
    for xm in (A + 40, 300):
        rect2(s, fx(xm) - 5, ty1 - 6, fx(xm) + 5, yr1 + 6, col=INK, fill=STEEL, sw=1)
    for xm in (A + 1300, A + 2150):
        s.raw(f'<rect x="{fx(xm) - 7:.1f}" y="{yr1 + 4}" width="14" height="14" fill="none" stroke="{INK}" stroke-dasharray="3 2"/>')
    # motor + cutie la capătul dinspre pânză
    rect2(s, fx(A) - sg * 2, yr0 - 4, fx(A) - sg * 22, yr1 + 4, col=INK, fill="#3c4650", sw=1)
    s.text((fx(A) - sg * 12), yr1 - 2, "M", 8, "middle", col="#fff", weight="bold")
    # sania la X = 1000
    X = 1000
    rect2(s, fx(X) - sg * 2, yr0 - 3, fx(X) + sg * 22, yr1 + 3, col=INK, fill="#9fb4c9", sw=1.2)
    # braț + paletă (reach înapoi peste masă, până la capătul piesei)
    rect2(s, fx(X) - sg * 1, ty1 - 34, fx(X) + sg * 4, yr0, col=INK, fill=ORANGE, sw=1)
    # piesa: în fața pânzei, lățime 100 mm
    yp0, yp1 = ty1 - 30, ty1 - 10
    rect2(s, fx(-300), yp0, fx(X) - sg * 1, yp1, col="#7a5a2a", fill=PIECE, sw=1)
    # ghidaj transversal (miter gauge) care împinge piesa
    rect2(s, fx(-330), yp1, fx(-80), yp1 + 5, col=INK, fill="#c8ccd2", sw=1)
    rect2(s, fx(-260), yp1 + 5, fx(-240), yp1 + 30, col=INK, fill="#c8ccd2", sw=1)
    # săgeată avans
    s.line(fx(-160), yp1 + 48, fx(-160), yp1 + 12, col="#2e7d32", w=2)
    arrow(s, fx(-160), yp1 + 10, 0, -1, "#2e7d32")
    s.text(fx(-160) + sg * 6, yp1 + 44, "avans", 8.5, "start" if sg > 0 else "end", col="#2e7d32", weight="bold")
    # +X
    s.line(fx(A + 2200) - sg * 60, yr1 + 32, fx(A + 2200), yr1 + 32, col=DIM, w=1.6)
    arrow(s, fx(A + 2200), yr1 + 32, sg, 0)
    s.text(fx(A + 2200) - sg * 66, yr1 + 36, "+X", 10, "end" if sg > 0 else "start", col=DIM, weight="bold")
    # cote
    hdim(s, min(ox, fx(X)), max(ox, fx(X)), ty0 - 14, "X = cota (pânză → fața paletei)", ext_from=yp0, size=9)
    hdim(s, min(ox, fx(A)), max(ox, fx(A)), yr1 + 56, "A", ext_from=yr1, size=9)
    hdim(s, min(fx(A), fx(A + 2200)), max(fx(A), fx(A + 2200)), yr1 + 56, "profil 1200 / 1700 / 2200 / 3200", ext_from=yr1, size=9)
    # operator
    s.text(fx(-160), yr1 + 90, "OPERATOR", 9, "middle", col=BLOCK, weight="bold")
    # repere
    cx = lambda xm: fx(xm)
    callout(s, cx(-80), ty0 + 40, cx(-80) - sg * 0, ty0 - 2, 1) if False else None
    nums = [(fx(-450) + sg * 30, ty0 + 30, 1), (ox, ty0 + 60, 2), (fx(A + 1600), ty0 + 70, 3), (fx(A + 1800), yr1 - 6, 4),
            (fx(A) - sg * 12, yr0 - 4, 5), (fx(X) + sg * 10, yr0 + 6, 6), (fx(X) + sg * 1, ty1 - 30, 7), (fx(500), yp0 + 10, 8),
            (fx(300), ty1, 9), (fx(A + 1300), yr1 + 11, 10)]
    for x, y, n in nums:
        s.raw(f'<circle cx="{x:.1f}" cy="{y:.1f}" r="8" fill="#fff" stroke="#14365c" stroke-width="1.2"/>')
        s.text(x, y + 3.5, str(n), 9, "middle", col="#14365c", weight="bold")


def sheet2():
    s = Sheet()
    s.frame("Montaj universal pe circular de masă", 2, 2, "A", "2026-12-22", "mecanica-2.svg", sub="Mecanică", gen="tools/gen_mecanica.py")

    # ---------- A: montaj pe dreapta ----------
    s.block(50, 60, 740, 405, "A1. MONTAJ PE DREAPTA PÂNZEI (vedere de sus)", "")
    top_view(s, 200, 120, False)
    # ---------- B: montaj pe stânga ----------
    s.block(810, 60, 740, 405, "A2. MONTAJ PE STÂNGA PÂNZEI (oglindit)", "")
    top_view(s, 1400, 120, True)
    leg = ["1 masa fierăstrăului   2 pânza (X = 0)   3 masa de sprijin MU5   4 șina 2060 pe grinda MU2   5 motor + cutie OD-CTRL",
           "6 sania   7 braț + paletă flip-stop   8 piesa   9 bridă MU1 pe marginea mesei   10 picior reglabil MU3 + tălpi MU4"]
    s.note(70, 400, leg, 9, "#222", 14)
    s.note(830, 400, ["Stânga = aceeași șină ROTITĂ 180°: motorul rămâne lângă pânză, DIR/HOME neschimbate (invertDir = false).",
                      "Brațul flip-stop se mută pe cealaltă latură a saniei (găuri simetrice). X crește mereu departe de pânză.",
                      "Motor la capătul îndepărtat (spațiu îngust lângă pânză): invertDir = true, cablu motor +3 m."], 9, "#222", 14)

    # ---------- C: bridă pe masa fierăstrăului ----------
    s.block(50, 485, 500, 470, "B. BRIDĂ UNIVERSALĂ MU1 (secțiune transversală)", "")
    k = 1.5
    ex, ey = 250, 640                     # colțul față-sus al mesei
    # masa / aripa
    rect2(s, 70, ey, ex, ey + 40 * k, col="#555", fill="#d5d5d5", sw=1.3)
    s.text(75, ey + 78, "masa / aripa fierăstrăului", 9, col="#333", weight="bold")
    s.text(75, ey + 90, "(grosime buză 10–60 mm)", 8.5, col="#333")
    # menghina (C)
    rect2(s, ex - 40, ey - 5, ex + 18, ey, col=INK, fill=STEEL, sw=1)              # falca superioară 3 mm
    rect2(s, ex + 18, ey - 5, ex + 28, ey + 110, col=INK, fill=STEEL, sw=1)         # spatele C
    rect2(s, ex - 40, ey + 102, ex + 28, ey + 110, col=INK, fill=STEEL, sw=1)       # falca inferioară
    s.line(ex - 20, ey + 102, ex - 20, ey + 40 * k + 4, col=INK, w=3)               # șurub M10
    rect2(s, ex - 28, ey + 40 * k, ex - 12, ey + 40 * k + 5, col=INK, fill="#999", sw=1)
    rect2(s, ex - 26, ey + 110, ex - 14, ey + 128, col=INK, fill="#666", sw=1)      # mâner
    # placa verticală a bridei cu fante ±20
    rect2(s, ex + 28, ey - 5, ex + 36, ey + 150, col=INK, fill="#c3cad3", sw=1.2)
    s.raw(f'<rect x="{ex + 29}" y="{ey + 40}" width="6" height="60" rx="3" fill="#fff" stroke="{INK}"/>')
    # grindă 80×40 (culcată) + șina 2060 deasupra, fața de sus = nivelul mesei
    rect2(s, ex + 36, ey + 20 * k, ex + 36 + 80 * k, ey + 20 * k + 40 * k, col=INK, fill="#b0b8c0", sw=1.3)
    s.raw(f'<rect x="{ex + 40}" y="{ey + 20 * k + 4}" width="{80 * k - 8}" height="{40 * k - 8}" fill="none" stroke="#777" stroke-width="0.8"/>')
    rect2(s, ex + 50, ey, ex + 50 + 60 * k, ey + 20 * k, col=INK, fill=ALU, sw=1.3)
    for i in range(3):
        cxp = ex + 50 + (10 + 20 * i) * k
        s.raw(f'<rect x="{cxp - 4}" y="{ey}" width="8" height="7" fill="#fff" stroke="{INK}" stroke-width="0.8"/>')
    s.line(60, ey, 540, ey, col=DIM, w=0.8, dash="6 3")
    s.text(415, ey - 6, "nivel masă = fața șinei (±0,5 mm)", 8.5, col=DIM, weight="bold")
    # șuruburi prin fante
    for yy in (ey + 55, ey + 85):
        s.line(ex + 26, yy, ex + 60, yy, col=INK, w=2.2)
    # cote
    vdim(s, 100, ey, ey + 40 * k, "10–60", side="r", size=8.5)
    vdim(s, ex + 36 + 80 * k + 12, ey + 20 * k, ey + 60 * k, "80×40", side="r", size=8.5)
    callout(s, ex - 20, ey + 120, 120, 810, 1, "menghină M10, talpă rotativă")
    callout(s, ex - 10, ey - 3, 300, 560, 2, "falcă sus 3 mm (doar la margine)")
    callout(s, ex + 32, ey + 70, 330, 900, 3, "fantă verticală ±20 (înălțime), placă 5 mm")
    callout(s, ex + 120, ey + 60, 330, 870, 4, "grindă MU2 80×40×2")
    callout(s, ex + 100, ey + 10, 330, 840, 5, "șină 2060 (piulițe T + calare)")
    s.note(65, 828, ["Fante orizontale ±30 mm în falca",
                     "superioară ⇒ reglajul distanței A.",
                     "Alternativă: 2× M8 prin găurile",
                     "existente ale aripii / ghidajului",
                     "frontal — fără găurirea mașinii."], 8.5, "#333", 12)

    # ---------- D: picior reglabil ----------
    s.block(565, 485, 330, 470, "C. PICIOR REGLABIL MU3 + TĂLPI MU4", "")
    kk = 0.36
    cxl, g = 690, 930                      # axa piciorului, podea
    H = 900
    top = g - H * kk
    # tălpi + bază T
    for dx in (-80, 80):
        rect2(s, cxl + dx - 8, g - 4, cxl + dx + 8, g, col=INK, fill="#444", sw=1)
        s.line(cxl + dx, g - 4, cxl + dx, g - 16, col=INK, w=2.5)
    rect2(s, cxl - 90, g - 24, cxl + 90, g - 16, col=INK, fill="#c3cad3", sw=1.2)
    # țeava exterioară 50×50 (450 mm) și interioară 40×40
    rect2(s, cxl - 9, g - 24 - 450 * kk, cxl + 9, g - 24, col=INK, fill="#c3cad3", sw=1.2)
    rect2(s, cxl - 7, top + 10, cxl + 7, g - 24 - 450 * kk + 2, col=INK, fill="#e3e7ec", sw=1.2)
    for i in range(9):
        yy = g - 24 - 450 * kk - 10 - i * 25 * kk
        s.raw(f'<circle cx="{cxl}" cy="{yy:.1f}" r="2" fill="#fff" stroke="{INK}" stroke-width="0.8"/>')
    s.line(cxl - 16, g - 24 - 450 * kk - 12, cxl + 16, g - 24 - 450 * kk - 12, col=RED, w=2)   # bolț
    # placa de cap cu fante ±20 + grinda
    rect2(s, cxl - 30, top, cxl + 30, top + 10, col=INK, fill="#c3cad3", sw=1.2)
    rect2(s, cxl - 15, top - 30, cxl + 15, top, col=INK, fill="#b0b8c0", sw=1.2)
    s.text(cxl, top - 12, "MU2", 8, "middle", col="#333")
    rect2(s, cxl - 11, top - 38, cxl + 11, top - 30, col=INK, fill=ALU, sw=1)
    # cote
    vdim(s, 610, top - 30, g, "", side="l")
    s.text(605, (top + g) / 2 - 6, "750–", 9, "end", col=DIM, weight="bold")
    s.text(605, (top + g) / 2 + 6, "1000", 9, "end", col=DIM, weight="bold")
    s.note(735, top + 6, ["placă cap cu", "fante ±20 mm"], 8.5, DIM, 11)
    s.note(735, g - 24 - 450 * kk - 30, ["40×40 în 50×50", "găuri Ø8 la 25", "+ bolț Ø8"], 8.5, "#333", 11)
    s.note(735, g - 70, ["talpă M10", "±20 mm (fin)"], 8.5, DIM, 11)
    hdim(s, cxl - 80, cxl + 80, g + 14, "bază T 500", size=8.5)

    # ---------- E: flip-stop ----------
    s.block(910, 485, 640, 470, "D. FLIP-STOP REVERSIBIL (secțiune transversală)", "")
    k3 = 1.4
    tyy = 880                              # nivelul mesei
    rx0 = 1400                             # marginea șinei dinspre masă
    # masa + șina (fața la nivelul mesei)
    s.line(930, tyy, rx0 - 4, tyy, col="#555", w=2)
    rect2(s, 930, tyy, rx0 - 10, tyy + 14, col="#555", fill="#e6e6e6", sw=1)
    rect2(s, rx0, tyy, rx0 + 60 * k3, tyy + 20 * k3, col=INK, fill=ALU, sw=1.2)
    s.text(rx0 + 42, tyy + 18, "2060", 8, "middle", col="#333")
    # sanie + stâlp
    rect2(s, rx0 - 6, tyy - 10, rx0 + 60 * k3 + 6, tyy, col=INK, fill="#9fb4c9", sw=1.2)
    post_x = rx0 + 10
    arm_y = tyy - 130 * k3
    rect2(s, post_x, arm_y + 6, post_x + 14, tyy - 10, col=INK, fill="#c3cad3", sw=1.2)
    hx, hy = post_x + 7, arm_y + 8
    # braț jos (lucru)
    rect2(s, 1090, arm_y, hx, arm_y + 12, col=INK, fill=ORANGE, sw=1.2)
    s.raw(f'<circle cx="{hx}" cy="{hy}" r="6" fill="#fff" stroke="{INK}" stroke-width="1.3"/>')
    # braț sus (rabatat) – punctat
    s.raw(f'<path d="M {hx} {hy} L {hx - 40} {hy - 150}" stroke="{ORANGE}" stroke-width="12" opacity="0.3"/>')
    s.text(hx - 46, hy - 120, "rabatat (SUS)", 8.5, "end", col="#b26a00", style="italic")
    # cărucior culisant + paletă (40 mm lățime pe direcția avansului)
    pw = 40 * k3
    px0 = 1180
    rect2(s, px0 - 6, arm_y - 6, px0 + pw + 6, arm_y + 18, col=INK, fill="#d0d6dd", sw=1.2)
    rect2(s, px0, arm_y + 18, px0 + pw, tyy - 2 * k3, col=INK, fill=ORANGE2, sw=1.2)
    s.raw(f'<circle cx="{px0 + pw / 2}" cy="{tyy - 100}" r="7" fill="#fff" stroke="{INK}" stroke-width="1.2"/>')
    # piesa (în spatele paletei), lățime 120 mm, groasă 30
    rect2(s, px0 + pw - 120 * k3, tyy - 30 * k3, px0 + pw, tyy, col="#7a5a2a", fill=PIECE, sw=1, dash="4 2")
    # dinții pânzei (silueta, mai în spate)
    tooth_x = px0 + pw - 120 * k3 - 55 * k3
    s.raw(f'<path d="M {tooth_x} {tyy} A 90 90 0 0 0 {tooth_x - 90} {tyy - 90}" fill="none" stroke="{RED}" stroke-width="2" stroke-dasharray="6 3"/>')
    s.text(tooth_x - 4, tyy - 60, "pânza", 8.5, "end", col=RED, weight="bold")
    # cote
    hdim(s, px0, px0 + pw, arm_y - 22, "≤ 40", size=8.5)
    hdim(s, 1090, px0, arm_y - 22, "culisare 0–150", size=8.5)
    hdim(s, tooth_x, px0 + pw - 120 * k3, tyy + 34, "≥ 50", ext_from=tyy, size=8.5)
    vdim(s, px0 + pw + 18, arm_y + 12, tyy, "până la 120", side="r", size=8.5)
    # avans
    s.line(px0 + 20, tyy + 60, px0 - 60, tyy + 60, col="#2e7d32", w=2)
    arrow(s, px0 - 62, tyy + 60, -1, 0, "#2e7d32")
    s.text(px0 + 26, tyy + 64, "avans piesă (spre pânză)", 8.5, col="#2e7d32", weight="bold")
    s.text(rx0 + 60, tyy + 64, "OPERATOR →", 8.5, col=BLOCK, weight="bold")
    # legenda numerotată (fără linii lungi) + baloane lângă piese, cu linii scurte care nu se încrucișează
    for n, txt in ((1, "articulație Ø6 + bilă cu arc: poziții JOS / SUS"), (2, "cărucior culisant pe braț, fixare M6"),
                   (3, "stâlp pe sanie (se mută st./dr.)"), (4, "pastilă reglaj M6×0,75 (fața spre pânză)")):
        by = 562 + 24 * (n - 1)
        s.raw(f'<circle cx="1232" cy="{by}" r="9" fill="#fff" stroke="#14365c" stroke-width="1.3"/>')
        s.text(1232, by + 3.8, str(n), 10, "middle", col="#14365c", weight="bold")
        s.text(1219, by + 4, txt, 9.5, "end")
    for (tx_, ty_, n, bx, by) in ((hx + 6, hy - 4, 1, 1456, 684), (px0 - 4, arm_y + 6, 2, 1150, 740),
                                  (post_x + 14, tyy - 60, 3, 1456, 806), (px0 + pw / 2 - 7, tyy - 100, 4, 1150, 790)):
        s.line(tx_, ty_, bx + (9 if bx < tx_ else -9), by, col="#444", w=0.8)
        s.raw(f'<circle cx="{tx_}" cy="{ty_}" r="2.2" fill="#444"/>')
        s.raw(f'<circle cx="{bx}" cy="{by}" r="9" fill="#fff" stroke="#14365c" stroke-width="1.3"/>')
        s.text(bx, by + 3.8, str(n), 10, "middle", col="#14365c", weight="bold")
    s.note(925, 522, ["Paleta atinge DOAR primii ≤ 40 mm ai capătului piesei, dinspre operator;",
                      "piesa iese din contact înainte să ajungă la dinți (≥ 50 mm) ⇒ nu e prinsă între pânză și opritor."], 8.5, RED, 12)

    # ---------- note aliniere ----------
    s.block(50, 975, 1080, 118, "E. ALINIERE — TOLERANȚE (procedura completă: MECANICA.md §3.6)", "")
    s.note(65, 1004, ["• Șina perpendiculară pe planul pânzei (paralelă cu ghidajul transversal la 90°): abatere ≤ 0,2 mm pe toată lungimea (comparator pe sanie, fir întins sau riglă).",
                      "• Fața șinei / masa de sprijin coplanare cu masa fierăstrăului: ±0,5 mm (riglă de 1 m + lere); reglaj grosier din bolțul piciorului, fin din tălpi ±20 și fantele bridei ±20.",
                      "• Fața paletei ∥ cu pânza: echer 300 mm, reglaj din pastila M6. Distanța A: 80–400 mm (fante ±30 + poziția șinei pe grindă).",
                      "• După strângere: re-verificați la 3 poziții ale saniei (început / mijloc / capăt); apoi calibrare prin tăiere (MECANICA §6)."], 9, "#222", 16)
    return s


def render(sheets):
    outs = []
    for name, sh in sheets:
        out = os.path.join(HW, name + ".svg")
        open(out, "w", encoding="utf-8").write(sh.svg())
        outs.append(out)
    try:
        import cairosvg
    except ImportError:
        print("cairosvg lipsește")
        return
    pdfs = []
    for out in outs:
        cairosvg.svg2png(url=out, write_to=out[:-4] + ".png", output_width=3200)
        pp = out[:-4] + ".tmp.pdf"
        cairosvg.svg2pdf(url=out, write_to=pp, output_width=1587.4, output_height=1122.5)
        pdfs.append(pp)
    try:
        from pypdf import PdfWriter
        w = PdfWriter()
        for pp in pdfs:
            w.append(pp)
        w.write(os.path.join(HW, "mecanica.pdf"))
    finally:
        for pp in pdfs:
            if os.path.exists(pp):
                os.remove(pp)
    print("OK", ", ".join(os.path.basename(o) for o in outs), "mecanica.pdf")


if __name__ == "__main__":
    render([("mecanica", main()), ("mecanica-2", sheet2())])
