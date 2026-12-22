"""schlib — mini-bibliotecă pentru desenarea schemelor electrice în SVG (fără dependențe).

Convenții:
  * grilă 10 px; toate piesele cu 2 terminale au pinii la ±30 px de centru;
  * rot = 0 (orizontal, pin1 stânga), 90 (vertical, pin1 sus), 180, 270 (vertical, pin1 jos);
  * la diode pin1 = anod, pin2 = catod; la condensatoare polarizate pin1 = '+'.
"""
import math
from xml.sax.saxutils import escape

FONT = "DejaVu Sans, Liberation Sans, Arial, sans-serif"
INK = "#1a1a1a"
WIRE = "#14365c"
PWR = "#b3261e"
SIG = "#0b5394"
BLOCK = "#5f6b7a"
FILL = "#fdfaf2"


def _rot(px, py, ang):
    a = math.radians(ang)
    return (px * math.cos(a) - py * math.sin(a), px * math.sin(a) + py * math.cos(a))


class Sheet:
    def __init__(self, w=1600, h=1130):
        self.w, self.h = w, h
        self.out = []
        self.dots = []

    # ---------- primitive ----------
    def raw(self, s):
        self.out.append(s)

    def line(self, x1, y1, x2, y2, col=INK, w=1.6, dash=None):
        d = f' stroke-dasharray="{dash}"' if dash else ""
        self.raw(f'<line x1="{x1:.1f}" y1="{y1:.1f}" x2="{x2:.1f}" y2="{y2:.1f}" stroke="{col}" stroke-width="{w}"{d} stroke-linecap="round"/>')

    def text(self, x, y, s, size=11, anchor="start", col=INK, weight="normal", style="normal", rot=0):
        tr = f' transform="rotate({rot} {x} {y})"' if rot else ""
        self.raw(f'<text x="{x:.1f}" y="{y:.1f}" font-family="{FONT}" font-size="{size}" text-anchor="{anchor}" '
                 f'fill="{col}" font-weight="{weight}" font-style="{style}"{tr}>{escape(str(s))}</text>')

    def rect(self, x, y, w, h, col=INK, fill="none", sw=1.6, rx=0, dash=None):
        d = f' stroke-dasharray="{dash}"' if dash else ""
        self.raw(f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="{rx}" stroke="{col}" fill="{fill}" stroke-width="{sw}"{d}/>')

    def wire(self, *pts, col=WIRE):
        p = " ".join(f"{x:.1f},{y:.1f}" for x, y in pts)
        self.raw(f'<polyline points="{p}" fill="none" stroke="{col}" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round"/>')

    def dot(self, x, y):
        self.dots.append((x, y))

    def group(self, x, y, ang, body):
        self.raw(f'<g transform="translate({x} {y}) rotate({ang})" stroke="{INK}" stroke-width="1.6" fill="none" stroke-linecap="round" stroke-linejoin="round">{body}</g>')

    # ---------- etichete ref/valoare ----------
    def _labels(self, x, y, ang, ref, val, extra=None, side=None):
        vert = ang % 180 == 90
        if side == "n":
            return
        if vert:
            if side == "l":
                self.text(x - 17, y - 2, ref, 11, "end", weight="bold")
                self.text(x - 17, y + 11, val, 10, "end")
                if extra: self.text(x - 17, y + 23, extra, 9, "end", col=BLOCK)
            else:
                self.text(x + 17, y - 2, ref, 11, weight="bold")
                self.text(x + 17, y + 11, val, 10)
                if extra: self.text(x + 17, y + 23, extra, 9, col=BLOCK)
        else:
            self.text(x, y - 15, ref, 11, "middle", weight="bold")
            self.text(x, y + 24, val, 10, "middle")
            if extra: self.text(x, y + 35, extra, 9, "middle", col=BLOCK)

    def _pins(self, x, y, ang, L=30):
        a = _rot(-L, 0, ang)
        b = _rot(L, 0, ang)
        return (x + a[0], y + a[1]), (x + b[0], y + b[1])

    # ---------- piese cu 2 terminale ----------
    def two(self, kind, x, y, ang=0, ref="", val="", extra=None, side=None, L=30):
        b = {
            "R": '<line x1="-30" y1="0" x2="-15" y2="0"/><line x1="15" y1="0" x2="30" y2="0"/><rect x="-15" y="-6" width="30" height="12" fill="#fff"/>',
            "C": '<line x1="-30" y1="0" x2="-4" y2="0"/><line x1="4" y1="0" x2="30" y2="0"/><line x1="-4" y1="-12" x2="-4" y2="12" stroke-width="2.4"/><line x1="4" y1="-12" x2="4" y2="12" stroke-width="2.4"/>',
            "CP": '<line x1="-30" y1="0" x2="-4" y2="0"/><line x1="5" y1="0" x2="30" y2="0"/><line x1="-4" y1="-12" x2="-4" y2="12" stroke-width="2.4"/><path d="M 9 -12 Q 3 0 9 12" stroke-width="2.4"/><line x1="-16" y1="-11" x2="-10" y2="-11" stroke-width="1.2"/><line x1="-13" y1="-14" x2="-13" y2="-8" stroke-width="1.2"/>',
            "D": '<line x1="-30" y1="0" x2="-9" y2="0"/><line x1="9" y1="0" x2="30" y2="0"/><path d="M -9 -9 L 9 0 L -9 9 Z" fill="#fff"/><line x1="9" y1="-9" x2="9" y2="9" stroke-width="2"/>',
            "Z": '<line x1="-30" y1="0" x2="-9" y2="0"/><line x1="9" y1="0" x2="30" y2="0"/><path d="M -9 -9 L 9 0 L -9 9 Z" fill="#fff"/><path d="M 5 -11 L 9 -9 L 9 9 L 13 11" stroke-width="2"/>',
            "TVS": '<line x1="-30" y1="0" x2="-9" y2="0"/><line x1="9" y1="0" x2="30" y2="0"/><path d="M -9 -9 L 9 0 L -9 9 Z" fill="#fff"/><path d="M 5 -11 L 9 -9 L 9 9 L 13 11" stroke-width="2"/><path d="M 5 -11 L 13 11" stroke-width="0" />',
            "SCH": '<line x1="-30" y1="0" x2="-9" y2="0"/><line x1="9" y1="0" x2="30" y2="0"/><path d="M -9 -9 L 9 0 L -9 9 Z" fill="#fff"/><path d="M 5 -6 L 5 -9 L 9 -9 L 9 9 L 13 9 L 13 6" stroke-width="2"/>',
            "LED": '<line x1="-30" y1="0" x2="-9" y2="0"/><line x1="9" y1="0" x2="30" y2="0"/><path d="M -9 -9 L 9 0 L -9 9 Z" fill="#fff"/><line x1="9" y1="-9" x2="9" y2="9" stroke-width="2"/>'
                   '<path d="M -2 -12 L 6 -22 M 6 -22 L 1 -20 M 6 -22 L 5 -17" stroke-width="1.2"/><path d="M 5 -10 L 13 -20 M 13 -20 L 8 -18 M 13 -20 L 12 -15" stroke-width="1.2"/>',
            "F": '<line x1="-30" y1="0" x2="-15" y2="0"/><line x1="15" y1="0" x2="30" y2="0"/><rect x="-15" y="-6" width="30" height="12" fill="#fff"/><line x1="-15" y1="0" x2="15" y2="0" stroke-width="1.2"/>',
            "PTC": '<line x1="-30" y1="0" x2="-15" y2="0"/><line x1="15" y1="0" x2="30" y2="0"/><rect x="-15" y="-6" width="30" height="12" fill="#fff"/><path d="M -18 10 L -12 10 L 14 -10" stroke-width="1.2"/>',
            "L": '<line x1="-30" y1="0" x2="-20" y2="0"/><line x1="20" y1="0" x2="30" y2="0"/><path d="M -20 0 a 5 5 0 0 1 10 0 a 5 5 0 0 1 10 0 a 5 5 0 0 1 10 0 a 5 5 0 0 1 10 0"/>',
            "NO": '<line x1="-30" y1="0" x2="-14" y2="0"/><line x1="14" y1="0" x2="30" y2="0"/><circle cx="-14" cy="0" r="2" fill="#1a1a1a"/><circle cx="14" cy="0" r="2" fill="#1a1a1a"/><line x1="-14" y1="0" x2="13" y2="-11"/>',
            "NC": '<line x1="-30" y1="0" x2="-14" y2="0"/><line x1="14" y1="0" x2="30" y2="0"/><circle cx="-14" cy="0" r="2" fill="#1a1a1a"/><circle cx="14" cy="0" r="2" fill="#1a1a1a"/><line x1="-14" y1="0" x2="16" y2="5"/><line x1="14" y1="0" x2="14" y2="7"/>',
            "BTN": '<line x1="-30" y1="0" x2="-14" y2="0"/><line x1="14" y1="0" x2="30" y2="0"/><circle cx="-14" cy="0" r="2" fill="#1a1a1a"/><circle cx="14" cy="0" r="2" fill="#1a1a1a"/><line x1="-16" y1="-8" x2="16" y2="-8"/><line x1="0" y1="-8" x2="0" y2="-18"/><line x1="-6" y1="-18" x2="6" y2="-18"/>',
            "COIL": '<line x1="-30" y1="0" x2="-12" y2="0"/><line x1="12" y1="0" x2="30" y2="0"/><rect x="-12" y="-13" width="24" height="26" fill="#fff"/><line x1="-12" y1="13" x2="12" y2="-13" stroke-width="1.2"/>',
            "BUZ": '<line x1="-30" y1="0" x2="-10" y2="0"/><line x1="10" y1="0" x2="30" y2="0"/><path d="M -10 -14 L -10 14 L 10 14 L 10 -14 Z" fill="#fff"/><path d="M -10 -14 L -18 -22 L 18 -22 L 10 -14" fill="#fff"/><text x="0" y="5" font-size="10" text-anchor="middle" stroke="none" fill="#1a1a1a" font-family="DejaVu Sans">+</text>',
            "ESTOP": '<line x1="-30" y1="0" x2="-14" y2="0"/><line x1="14" y1="0" x2="30" y2="0"/><circle cx="-14" cy="0" r="2" fill="#1a1a1a"/><circle cx="14" cy="0" r="2" fill="#1a1a1a"/><line x1="-14" y1="4" x2="14" y2="4"/><line x1="0" y1="4" x2="0" y2="-16" stroke-dasharray="3 2"/><path d="M -12 -16 Q 0 -30 12 -16 Z" fill="#c62828" stroke="#7f0000"/>',
        }[kind]
        if L != 30:
            b = b.replace('"-30"', f'"-{L}"').replace('x2="30"', f'x2="{L}"')
        self.group(x, y, ang, b)
        self._labels(x, y, ang, ref, val, extra, side)
        return self._pins(x, y, ang, L)

    # ---------- simboluri de alimentare ----------
    def gnd(self, x, y):
        self.raw(f'<g stroke="{INK}" stroke-width="1.6"><line x1="{x}" y1="{y}" x2="{x}" y2="{y+8}"/>'
                 f'<line x1="{x-10}" y1="{y+8}" x2="{x+10}" y2="{y+8}"/><line x1="{x-6}" y1="{y+12}" x2="{x+6}" y2="{y+12}"/>'
                 f'<line x1="{x-2}" y1="{y+16}" x2="{x+2}" y2="{y+16}"/></g>')

    def pwr(self, x, y, name, up=True):
        if up:
            self.raw(f'<g stroke="{PWR}" stroke-width="1.6" fill="none"><line x1="{x}" y1="{y}" x2="{x}" y2="{y-10}"/>'
                     f'<line x1="{x-8}" y1="{y-10}" x2="{x+8}" y2="{y-10}" stroke-width="2.4"/></g>')
            self.text(x, y - 15, name, 10, "middle", col=PWR, weight="bold")
        else:
            self.raw(f'<g stroke="{PWR}" stroke-width="1.6"><line x1="{x}" y1="{y}" x2="{x}" y2="{y+10}"/>'
                     f'<line x1="{x-8}" y1="{y+10}" x2="{x+8}" y2="{y+10}" stroke-width="2.4"/></g>')
            self.text(x, y + 24, name, 10, "middle", col=PWR, weight="bold")

    def label(self, x, y, name, side="r", col=SIG, glob=True):
        """Etichetă de rețea (flag) care începe la (x,y) și se extinde spre 'r' sau 'l'."""
        w = 7.2 * len(name) + 16
        h = 16
        if side == "r":
            pts = [(x, y), (x + 8, y - h / 2), (x + w, y - h / 2), (x + w, y + h / 2), (x + 8, y + h / 2)]
            tx = x + 10
            anc = "start"
        else:
            pts = [(x, y), (x - 8, y - h / 2), (x - w, y - h / 2), (x - w, y + h / 2), (x - 8, y + h / 2)]
            tx = x - 10
            anc = "end"
        p = " ".join(f"{a:.1f},{b:.1f}" for a, b in pts)
        self.raw(f'<polygon points="{p}" fill="#eef4fb" stroke="{col}" stroke-width="1.2"/>')
        self.text(tx, y + 4, name, 10.5, anc, col=col, weight="bold")

    # ---------- piese multi-pin ----------
    def mosfet(self, x, y, ang=0, ch="N", ref="", val="", side="r"):
        """Local: D=(0,-30) S=(0,30) G=(-30,0). Întoarce dict cu pinii rotiți."""
        arrow = ('<path d="M -6 0 L 0 -3.5 L 0 3.5 Z" fill="#1a1a1a"/>' if ch == "N"
                 else '<path d="M 0 0 L -6 -3.5 L -6 3.5 Z" fill="#1a1a1a"/>')
        # dioda body: N: catod la D (sus); P: catod la S (jos)
        dio = ('<path d="M 10 8 L 16 -2 L 4 -2 Z" fill="#fff"/><line x1="4" y1="-3" x2="16" y2="-3"/>' if ch == "N"
               else '<path d="M 10 -8 L 16 2 L 4 2 Z" fill="#fff"/><line x1="4" y1="3" x2="16" y2="3"/>')
        b = ('<line x1="-30" y1="0" x2="-14" y2="0"/><line x1="-14" y1="-12" x2="-14" y2="12"/>'
             '<line x1="-8" y1="-16" x2="-8" y2="-8" stroke-width="2.2"/><line x1="-8" y1="-4" x2="-8" y2="4" stroke-width="2.2"/><line x1="-8" y1="8" x2="-8" y2="16" stroke-width="2.2"/>'
             '<polyline points="-8,-12 0,-12 0,-30"/><polyline points="-8,12 0,12 0,30"/><polyline points="-8,0 0,0 0,12"/>'
             + arrow +
             '<polyline points="0,-20 10,-20 10,20 0,20" stroke-width="1.2"/>' + dio)
        self.group(x, y, ang, b)
        pins = {}
        for n, (px, py) in {"D": (0, -30), "S": (0, 30), "G": (-30, 0)}.items():
            rx, ry = _rot(px, py, ang)
            pins[n] = (x + rx, y + ry)
        if side == "n":
            pass
        elif side == "r":
            self.text(x + 22, y - 2, ref, 11, weight="bold")
            self.text(x + 22, y + 11, val, 10)
        else:
            self.text(x - 22, y - 2, ref, 11, "end", weight="bold")
            self.text(x - 22, y + 11, val, 10, "end")
        return pins

    def opto(self, x, y, ref="U?", val="PC817"):
        """Optocuplor 80x80, colț stânga-sus (x,y). Pini: A, K stânga; C, E dreapta."""
        self.rect(x, y, 80, 80, fill="#fff", rx=3)
        g = (f'<g stroke="{INK}" stroke-width="1.4" fill="none">'
             f'<polyline points="{x},{y+20} {x+22},{y+20} {x+22},{y+31}"/><polyline points="{x},{y+60} {x+22},{y+60} {x+22},{y+49}"/>'
             f'<path d="M {x+14} {y+31} L {x+30} {y+31} L {x+22} {y+49} Z" fill="#fff"/><line x1="{x+14}" y1="{y+49}" x2="{x+30}" y2="{y+49}" stroke-width="2"/>'
             f'<path d="M {x+33} {y+36} L {x+42} {y+36} M {x+39} {y+33} L {x+42} {y+36} L {x+39} {y+39}" stroke-width="1.1"/>'
             f'<path d="M {x+33} {y+44} L {x+42} {y+44} M {x+39} {y+41} L {x+42} {y+44} L {x+39} {y+47}" stroke-width="1.1"/>'
             f'<line x1="{x+48}" y1="{y+28}" x2="{x+48}" y2="{y+52}" stroke-width="2.2"/>'
             f'<polyline points="{x+48},{y+34} {x+62},{y+24} {x+62},{y+20} {x+80},{y+20}"/>'
             f'<polyline points="{x+48},{y+46} {x+62},{y+56} {x+62},{y+60} {x+80},{y+60}"/>'
             f'<path d="M {x+62} {y+56} L {x+55} {y+55} L {x+59} {y+50} Z" fill="#1a1a1a"/></g>')
        self.raw(g)
        self.text(x + 40, y - 6, ref, 11, "middle", weight="bold")
        self.text(x + 40, y + 94, val, 10, "middle")
        for n, (px, py) in {"1": (x + 4, y + 16), "2": (x + 4, y + 72), "4": (x + 70, y + 16), "3": (x + 70, y + 72)}.items():
            self.text(px, py, n, 8, "middle", col=BLOCK)
        return {"A": (x, y + 20), "K": (x, y + 60), "C": (x + 80, y + 20), "E": (x + 80, y + 60)}

    def ic(self, x, y, w, h, ref, val, pins, sub=None, fill=FILL, inner=False):
        """pins: listă (side, offset, nr, nume) side in l/r/t/b. Pinii ies 20 px în afară. Întoarce dict nume->(x,y)."""
        self.rect(x, y, w, h, fill=fill, sw=1.8, rx=2)
        if inner:
            self.text(x + w / 2, y + h / 2 - 13, ref, 12, "middle", weight="bold")
            self.text(x + w / 2, y + h / 2 + 2, val, 10.5, "middle", weight="bold", col="#14365c")
            if sub:
                for k, line in enumerate(sub.split("|")):
                    self.text(x + w / 2, y + h / 2 + 16 + 12 * k, line, 8.5, "middle", col=BLOCK)
        else:
            self.text(x + w / 2, y - 8, ref, 12, "middle", weight="bold")
            self.text(x + w / 2, y + h + 16, val, 10.5, "middle")
            if sub:
                self.text(x + w / 2, y + h + 29, sub, 9, "middle", col=BLOCK)
        res = {}
        for side, off, nr, name in pins:
            if side == "l":
                px, py, ex, ey = x, y + off, x - 20, y + off
                self.text(x + 5, py + 3.5, name, 9.5)
                if nr != name.strip(): self.text(x - 3, py - 3, nr, 8, "end", col=BLOCK)
            elif side == "r":
                px, py, ex, ey = x + w, y + off, x + w + 20, y + off
                self.text(x + w - 5, py + 3.5, name, 9.5, "end")
                if nr != name.strip(): self.text(x + w + 3, py - 3, nr, 8, col=BLOCK)
            elif side == "t":
                px, py, ex, ey = x + off, y, x + off, y - 20
                self.text(px, y + 13, name, 9.5, "middle")
                if nr != name.strip(): self.text(px + 3, y - 3, nr, 8, col=BLOCK)
            else:
                px, py, ex, ey = x + off, y + h, x + off, y + h + 20
                self.text(px, y + h - 5, name, 9.5, "middle")
                if nr != name.strip(): self.text(px + 3, y + h + 12, nr, 8, col=BLOCK)
            self.line(px, py, ex, ey, w=1.6)
            res[name] = (ex, ey)
        return res

    def conn(self, x, y, ref, val, pins, side="r", pitch=20, w=56, title=None):
        """Conector: pins = [(nr, nume)]. side = latura pe care ies pinii. Întoarce dict nr->(x,y)."""
        h = pitch * len(pins) + 10
        self.rect(x, y, w, h, fill="#f1f1f1", sw=1.6, rx=2)
        self.text(x + w / 2, y - 8, ref, 12, "middle", weight="bold")
        self.text(x + w / 2, y + h + 15, val, 9.5, "middle")
        if title:
            self.text(x + w / 2, y + h + 27, title, 9, "middle", col=BLOCK)
        res = {}
        for i, (nr, name) in enumerate(pins):
            py = y + 15 + i * pitch
            if side == "r":
                self.raw(f'<circle cx="{x+w-8}" cy="{py}" r="3" fill="#fff" stroke="{INK}" stroke-width="1.2"/>')
                self.line(x + w - 5, py, x + w + 20, py)
                self.text(x + 5, py + 3.5, f"{nr} {name}", 9)
                res[nr] = (x + w + 20, py)
            else:
                self.raw(f'<circle cx="{x+8}" cy="{py}" r="3" fill="#fff" stroke="{INK}" stroke-width="1.2"/>')
                self.line(x + 5, py, x - 20, py)
                self.text(x + w - 5, py + 3.5, f"{name} {nr}", 9, "end")
                res[nr] = (x - 20, py)
        return res

    def block(self, x, y, w, h, title, tag=None):
        self.rect(x, y, w, h, col=BLOCK, sw=1.1, rx=8, dash="7 4", fill="none")
        tw = 7.6 * len(title) + 20
        self.rect(x + 14, y - 10, tw, 20, col=BLOCK, sw=1.1, rx=4, fill="#fff")
        self.text(x + 24, y + 4, title, 11, col="#2d3a4a", weight="bold")
        if tag:
            self.text(x + w - 10, y + h - 8, tag, 9, "end", col=BLOCK, style="italic")

    def note(self, x, y, lines, size=10, col="#333", lh=14, bold_first=False):
        for i, s in enumerate(lines):
            self.text(x, y + i * lh, s, size, col=col, weight="bold" if (bold_first and i == 0) else "normal")

    # ---------- cadru, zone, cartuș ----------
    def frame(self, title, sheet, nsheets, rev="A", date="", fname="", sub="Placă control OD-CTRL", gen="tools/gen_schematic.py"):
        W, H = self.w, self.h
        m = 20
        self.rect(m, m, W - 2 * m, H - 2 * m, sw=2.2)
        self.rect(m + 14, m + 14, W - 2 * m - 28, H - 2 * m - 28, sw=1.0)
        cols, rows = 8, 6
        cw = (W - 2 * m - 28) / cols
        rh = (H - 2 * m - 28) / rows
        for i in range(cols + 1):
            xx = m + 14 + i * cw
            self.line(xx, m, xx, m + 14, w=1)
            self.line(xx, H - m - 14, xx, H - m, w=1)
        for i in range(cols):
            xx = m + 14 + (i + 0.5) * cw
            self.text(xx, m + 11, str(i + 1), 10, "middle", col=BLOCK)
            self.text(xx, H - m - 3, str(i + 1), 10, "middle", col=BLOCK)
        for j in range(rows + 1):
            yy = m + 14 + j * rh
            self.line(m, yy, m + 14, yy, w=1)
            self.line(W - m - 14, yy, W - m, yy, w=1)
        for j in range(rows):
            yy = m + 14 + (j + 0.5) * rh + 4
            ch = "ABCDEF"[j]
            self.text(m + 7, yy, ch, 10, "middle", col=BLOCK)
            self.text(W - m - 7, yy, ch, 10, "middle", col=BLOCK)
        # cartuș
        tw, th = 420, 120
        tx, ty = W - m - 14 - tw, H - m - 14 - th
        self.rect(tx, ty, tw, th, sw=1.8, fill="#fff")
        self.line(tx, ty + 34, tx + tw, ty + 34, w=1)
        self.line(tx, ty + 70, tx + tw, ty + 70, w=1)
        self.line(tx, ty + 95, tx + tw, ty + 95, w=1)
        for xx in (tx + 105, tx + 210, tx + 315):
            self.line(xx, ty + 70, xx, ty + 95, w=1)
        self.text(tx + 10, ty + 23, "OPRITOR DIGITAL", 17, weight="bold", col="#14365c")
        self.text(tx + tw - 10, ty + 23, sub, 11, "end", col=BLOCK)
        self.text(tx + 10, ty + 57, title, 13, weight="bold")
        heads = [("Foaia", f"{sheet} / {nsheets}"), ("Revizia", rev), ("Data", date), ("Format", "A3")]
        for i, (k, v) in enumerate(heads):
            self.text(tx + 6 + i * 105, ty + 80, k, 8, col=BLOCK)
            self.text(tx + 60 + i * 105, ty + 92, v, 11, "middle", weight="bold")
        self.text(tx + 6, ty + 111, f"Fișier: {fname}", 9, col=BLOCK)
        self.text(tx + tw - 6, ty + 111, f"generat de {gen}", 9, "end", col=BLOCK)
        return (tx, ty, tw, th)

    def svg(self):
        dots = "".join(f'<circle cx="{x:.1f}" cy="{y:.1f}" r="3.2" fill="{WIRE}"/>' for x, y in self.dots)
        return (f'<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="{self.w}" height="{self.h}" '
                f'viewBox="0 0 {self.w} {self.h}"><rect width="100%" height="100%" fill="#ffffff"/>'
                + "".join(self.out) + dots + "</svg>\n")
