#!/usr/bin/env python3
"""Opritor Digital HMI - derive a Montserrat variant with tabular digits as default.

lv_font_conv does not apply OpenType features, so the 'tnum' glyphs (zero.tf ... nine.tf)
are mapped directly onto U+0030..U+0039 in the cmap. Every digit then has the same advance
width and live values (position, counters) do not "jump" while they change.

Usage: python3 -I make_tnum.py Montserrat-Bold.ttf MontserratTnum-Bold.ttf
Requires: fontTools (pip install fonttools). Montserrat: SIL Open Font License 1.1.
"""
import sys
from fontTools.ttLib import TTFont

NAMES = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine"]


def main(src: str, dst: str) -> None:
    f = TTFont(src)
    glyphs = set(f.getGlyphOrder())
    for table in f["cmap"].tables:
        if not table.isUnicode():
            continue
        for i, n in enumerate(NAMES):
            tf = n + ".tf"
            if tf in glyphs:
                table.cmap[0x30 + i] = tf
    f.save(dst)


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
