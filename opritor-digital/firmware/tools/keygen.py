#!/usr/bin/env python3
"""Generator de chei de licenta Pro si parole AP pentru Opritor Digital.

Algoritm identic cu firmware/lib/core/src/License.cpp:
  cheie = base32(HMAC-SHA256(secret, "OPRITOR-PRO:" + chipId)[:10])  -> XXXX-XXXX-XXXX-XXXX
  parola AP = base32(HMAC-SHA256(secret, "OPRITOR-AP:" + chipId)[:10])[:10].lower()

Secretul: --secret sau variabila de mediu OPRITOR_VENDOR_SECRET (implicit: secretul de dezvoltare).
chipId = 12 caractere hex MAJUSCULE (afisat in aplicatie la Setari > Dispozitiv si pe portul serial).

Exemple:
  python3 tools/keygen.py A1B2C3D4E5F6
  python3 tools/keygen.py --ap A1B2C3D4E5F6
  python3 tools/keygen.py --csv chipuri.txt > chei.csv
  python3 tools/keygen.py --verify A1B2C3D4E5F6 ABCD-EFGH-IJKL-MNOP
"""
import argparse
import base64
import hashlib
import hmac
import os
import sys

DEV_SECRET = "opritor-dev-secret-NU-PENTRU-PRODUCTIE"


def _raw(secret: str, prefix: str, chip_id: str, chars: int) -> str:
    mac = hmac.new(secret.encode(), (prefix + chip_id).encode(), hashlib.sha256).digest()
    return base64.b32encode(mac[:10]).decode().rstrip("=")[:chars]


def license_key(secret: str, chip_id: str) -> str:
    k = _raw(secret, "OPRITOR-PRO:", chip_id, 16)
    return "-".join(k[i:i + 4] for i in range(0, 16, 4))


def ap_password(secret: str, chip_id: str) -> str:
    return _raw(secret, "OPRITOR-AP:", chip_id, 10).lower()


def normalize(key: str) -> str:
    out = []
    for c in key:
        if c in "- \t":
            continue
        c = c.upper()
        c = {"0": "O", "1": "I", "8": "B"}.get(c, c)
        if not ("A" <= c <= "Z" or "2" <= c <= "7"):
            return ""
        out.append(c)
    s = "".join(out)
    return s if len(s) == 16 else ""


def normalize_chip(chip: str) -> str:
    chip = chip.strip().upper().replace(":", "")
    if len(chip) != 12 or any(c not in "0123456789ABCDEF" for c in chip):
        raise ValueError(f"chipId invalid: {chip!r} (asteptat 12 caractere hex)")
    return chip


def main() -> int:
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("chip", nargs="?", help="chipId (12 hex)")
    p.add_argument("key", nargs="?", help="cheie de verificat (cu --verify)")
    p.add_argument("--secret", default=os.environ.get("OPRITOR_VENDOR_SECRET", DEV_SECRET))
    p.add_argument("--ap", action="store_true", help="afiseaza si parola AP (eticheta)")
    p.add_argument("--verify", action="store_true", help="verifica o cheie")
    p.add_argument("--csv", metavar="FISIER", help="fisier cu cate un chipId pe linie -> CSV")
    a = p.parse_args()

    if a.secret == DEV_SECRET:
        print("ATENTIE: se foloseste secretul de DEZVOLTARE", file=sys.stderr)

    if a.csv:
        print("chipId,ssid,apPassword,licenseKey")
        with open(a.csv, encoding="utf-8") as f:
            for line in f:
                if not line.strip() or line.startswith("#"):
                    continue
                c = normalize_chip(line)
                print(f"{c},Opritor-{c[-4:]},{ap_password(a.secret, c)},{license_key(a.secret, c)}")
        return 0

    if not a.chip:
        p.error("lipseste chipId")
    chip = normalize_chip(a.chip)
    if a.verify:
        ok = normalize(a.key or "") == license_key(a.secret, chip).replace("-", "")
        print("VALIDA" if ok else "INVALIDA")
        return 0 if ok else 1
    print(license_key(a.secret, chip))
    if a.ap:
        print(f"SSID: Opritor-{chip[-4:]}  parola AP: {ap_password(a.secret, chip)}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
