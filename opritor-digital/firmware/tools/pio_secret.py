# PlatformIO pre-script: injecteaza secretul de licentiere din variabila de mediu
# OPRITOR_VENDOR_SECRET (build de productie). Fara variabila -> secret de dezvoltare.
Import("env")  # noqa: F821
import os

secret = os.environ.get("OPRITOR_VENDOR_SECRET", "")
if secret:
    env.Append(CPPDEFINES=[("OPRITOR_VENDOR_SECRET", env.StringifyMacro(secret))])  # noqa: F821
    print("[opritor] secret de licentiere: din mediu (productie)")
else:
    print("[opritor] ATENTIE: secret de licentiere de DEZVOLTARE (setati OPRITOR_VENDOR_SECRET)")
