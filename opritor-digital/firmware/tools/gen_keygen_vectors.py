#!/usr/bin/env python3
"""Genereaza un header C++ cu chei produse de keygen.py, verificate apoi de
License.cpp in testele native (test_license.cpp)."""
import sys
sys.dont_write_bytecode = True
import importlib.util
import os

here = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location("keygen", os.path.join(here, "keygen.py"))
kg = importlib.util.module_from_spec(spec)
spec.loader.exec_module(kg)

chips = ["A1B2C3D4E5F6", "000000000000", "FFFFFFFFFFFF", "24DCC3A1B200", "7C9EBD45F01A"]
secrets = [kg.DEV_SECRET, "secret-productie-test-123", "x" * 100]
print("// GENERAT AUTOMAT de tools/gen_keygen_vectors.py - nu editati")
print("#pragma once")
print("struct KeygenVector { const char* secret; const char* chip; const char* key; const char* ap; };")
print("static const KeygenVector kKeygenVectors[] = {")
for s in secrets:
    for c in chips:
        print(f'  {{"{s}", "{c}", "{kg.license_key(s, c)}", "{kg.ap_password(s, c)}"}},')
print("};")
