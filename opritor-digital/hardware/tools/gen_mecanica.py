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
    s.frame("Ansamblu mecanic: șină 2200 mm, sanie, flip-stop", 1, 1, "A", "2026-12-22", "mecanica.svg")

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
    s.text(px(-75), yb + 42, "(pendular)", 8.5, "middle", col=BLOCK)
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
                       "   senzor opțional de poziție braț (spare GPIO).",
                       "6. Montaj recomandat pe fierăstrău pendular / stație",
                       "   de debitare. NU pe circular de masă ca ghidaj paralel",
                       "   la tăieri transversale (recul!) – vezi MECANICA.md §8.",
                       "7. Masa sanie ≈ 1,5 kg; forța max. la blocare ≈ 42 N."], 9.2, "#222", 15.5)
    out = os.path.join(HW, "mecanica.svg")
    open(out, "w", encoding="utf-8").write(s.svg())
    try:
        import cairosvg
        cairosvg.svg2pdf(url=out, write_to=os.path.join(HW, "mecanica.pdf"), output_width=1587.4, output_height=1122.5)
        cairosvg.svg2png(url=out, write_to=os.path.join(HW, "mecanica.png"), output_width=3200)
    except ImportError:
        pass
    print("OK mecanica.svg")


if __name__ == "__main__":
    main()
