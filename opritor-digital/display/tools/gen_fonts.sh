#!/usr/bin/env bash
# Opritor Digital HMI - generates the LVGL fonts in lib/ui/src/fonts/ (already committed;
# run again only when the character set changes).
#
# Requires: node/npx (lv_font_conv 1.5.3 from npm), python3 + fonttools.
# Inputs (see LICENSES.md): Montserrat SemiBold/Bold (SIL OFL 1.1, github.com/JulietaUla/Montserrat)
# and FontAwesome5-Solid+Brands+Regular.woff (bundled with LVGL, SIL OFL 1.1 / CC BY 4.0).
#   FONT_DIR=/path/with/ttf ./tools/gen_fonts.sh
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
OUT="$(cd "$HERE/../lib/ui/src/fonts" && pwd)"
FONT_DIR="${FONT_DIR:?set FONT_DIR to a folder with Montserrat-SemiBold.ttf, Montserrat-Bold.ttf, FontAwesome5-Solid+Brands+Regular.woff}"
CONV="${LV_FONT_CONV:-npx --yes lv_font_conv@1.5.3}"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

python3 -I "$HERE/make_tnum.py" "$FONT_DIR/Montserrat-SemiBold.ttf" "$TMP/semibold.ttf"
python3 -I "$HERE/make_tnum.py" "$FONT_DIR/Montserrat-Bold.ttf" "$TMP/bold.ttf"
FA="$FONT_DIR/FontAwesome5-Solid+Brands+Regular.woff"

# Text: ASCII, degree, plus-minus, middle dot, multiply, divide, Romanian diacritics (comma
# below AND legacy cedilla forms), en dash, em dash, quotes, bullet, ellipsis, arrows, minus.
TEXT="0x20-0x7E,0xB0,0xB1,0xB7,0xD7,0xF7,0xC2,0xE2,0xCE,0xEE,0x102,0x103,0x15E,0x15F,0x162,0x163,0x218-0x21B,0x2013,0x2014,0x201C-0x201E,0x2022,0x2026,0x2190-0x2193,0x2212"
# LVGL built-in symbols (LV_SYMBOL_*) + extra Font Awesome 5 icons used by the HMI (ui_sym.h)
SYMS="61441,61448,61451,61452,61453,61457,61459,61461,61465,61468,61473,61478,61479,61480,61502,61507,61512,61515,61516,61517,61521,61522,61523,61524,61543,61544,61550,61552,61553,61556,61559,61560,61561,61563,61587,61589,61636,61637,61639,61641,61664,61671,61674,61683,61724,61732,61787,61931,62016,62017,62018,62019,62020,62087,62099,62212,62189,62810,63426,63650"
EXTRA="0xF05A,0xF05B,0xF084,0xF0C1,0xF127,0xF1AB,0xF185,0xF1DA,0xF256,0xF2C9,0xF2DB,0xF545,0xF0CB,0xF1DE,0xF2F1,0xF00C,0xF00D,0xF04D,0xF337"

gen() { # name size ttf
  $CONV --no-compress --no-prefilter --bpp 4 --size "$2" --format lvgl --lv-include lvgl.h \
    --font "$3" -r "$TEXT" --font "$FA" -r "$SYMS,$EXTRA" -o "$OUT/$1.c"
}
gen ui_font_16 16 "$TMP/semibold.ttf"
gen ui_font_20 20 "$TMP/semibold.ttf"
gen ui_font_24 24 "$TMP/bold.ttf"
gen ui_font_30 30 "$TMP/bold.ttf"
# medium numbers (counters, live position): text set, no icons
$CONV --no-compress --no-prefilter --bpp 4 --size 48 --format lvgl --lv-include lvgl.h \
  --font "$TMP/bold.ttf" -r "$TEXT" -o "$OUT/ui_font_48.c"
# huge digits (target / position, 108 px >= 96 px): digits, comma, point, minus, dash, space
$CONV --no-compress --no-prefilter --bpp 4 --size 108 --format lvgl --lv-include lvgl.h \
  --font "$TMP/bold.ttf" -r "0x20,0x2C-0x39,0x2014,0x2212" -o "$OUT/ui_font_108.c"
# fara cai absolute in comentariile generate
for f in "$OUT"/ui_font_*.c; do sed -i -e "s#$TMP/##g" -e "s#$FONT_DIR/##g" -e "s#$OUT/##g" "$f"; done
echo "fonts generated in $OUT"
