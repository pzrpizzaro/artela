#!/usr/bin/env python3
"""Calcule de dimensionare pentru Opritor Digital (reproductibile). Rulați: python3 hardware/tools/calcule.py
Rezultatele sunt copiate în hardware/CALCULE.md. Toate valorile marcate 'estimare' trebuie verificate pe prototip."""
import math

# ---------------- date de intrare ----------------
PITCH = 2.0            # mm, GT2
TEETH = 20
CIRC = PITCH * TEETH   # 40 mm / rotație
R = CIRC / (2 * math.pi) / 1000  # m, raza primitivă
STEPS = 200
MICRO = 16

# motor de referință: 17HS19-2004S1 (0,59 Nm @ 2,0 A, 1,4 ohm, 3,0 mH, 82 g·cm²)
TH_RATED, I_RATED, R_PH, L_PH, J_ROT = 0.59, 2.0, 1.4, 3.0e-3, 82e-7
I_RUN = 0.9            # A RMS (cfg.motorCurrent = 900)
VM = 24.0
V_DRV = VM - 0.6       # cădere în punțile driverului (estimare)

M_CAR = 1.5            # kg, sanie + flip-stop + roți (estimare)
BELT_KG_M = 0.013      # kg/m, GT2 10 mm (estimare)
BELT_LEN = 4.5         # m
F_FRIC = 5.0           # N, frecare roți V + rezistență curea (estimare conservativă)
ACC = 0.8              # m/s² (800 mm/s²)

L_RAIL = 2200          # mm profil
X_PULLEY_M = -40       # mm, poziția fuliei motor (în afara profilului)
X_IDLER = L_RAIL + 40  # mm
CLAMP_OFF = 60         # mm de la fața opritorului la clema curelei (estimare)


def steps_per_mm(micro=MICRO):
    return STEPS * micro / CIRC


def torque_at(i_rms):
    return TH_RATED * i_rms / I_RATED  # liniar (fără saturație)


def speed_table():
    ke = TH_RATED / (math.sqrt(2) * I_RATED)  # V·s/rad (≈ Kt), estimare
    ipk = I_RUN * math.sqrt(2)
    rows = []
    for v in (25, 50, 100, 150, 200, 250, 300, 350, 400, 450, 500):
        w = v / 1000 / R                 # rad/s mecanic
        we = 50 * w                       # 50 perechi de poli
        z = math.hypot(R_PH, we * L_PH)
        # curentul de vârf maxim pe care îl poate impune tensiunea disponibilă
        i_max = max(0.0, (V_DRV - ke * w) / z)
        i = min(ipk, i_max)
        t = torque_at(i / math.sqrt(2)) * 0.85  # 0,85: pierderi de cuplu dinamic (rezonanțe, microstep)
        rows.append((v, v / CIRC * 60, i / math.sqrt(2), t))
    return rows


def load_torque():
    m_eq = M_CAR + J_ROT / R ** 2 + BELT_KG_M * BELT_LEN + 2 * 2e-7 / R ** 2
    f = F_FRIC + m_eq * ACC
    return m_eq, f, f * R


def belt_k(EA, x):
    """Rigiditate sanie [N/mm] la poziția x (mm, fața opritorului) cu curea deschisă prinsă de sanie."""
    xc = x + CLAMP_OFF
    d1 = xc - X_PULLEY_M
    loop = 2 * (X_IDLER - X_PULLEY_M) + math.pi * CIRC / math.pi  # ~ lungimea buclei
    d2 = loop - d1 - 80  # 80 mm: zona de prindere pe sanie
    return EA * (1 / d1 + 1 / d2), d1, d2


def motor_k(i_rms):
    th = torque_at(i_rms)
    k_theta = th * (math.pi / 2) / math.radians(1.8)  # Nm/rad (panta la echilibru)
    return k_theta / R ** 2 / 1000  # N/mm


def main():
    print(f"Pas/rot: {CIRC} mm; rază primitivă {R*1000:.3f} mm")
    for m in (8, 16, 32):
        print(f"  1/{m}: {steps_per_mm(m):.1f} pași/mm, rezoluție {1/steps_per_mm(m)*1000:.2f} µm")
    m_eq, f, t = load_torque()
    print(f"Masă echivalentă {m_eq:.2f} kg, forță {f:.2f} N, cuplu necesar {t*1000:.1f} mNm")
    print(f"Cuplu static la {I_RUN} A: {torque_at(I_RUN):.3f} Nm -> factor siguranță {torque_at(I_RUN)/t:.1f}")
    print("Viteză [mm/s] | rpm | I posibil [A rms] | cuplu disponibil [Nm] | SF")
    for v, rpm, i, tq in speed_table():
        print(f"  {v:4d} | {rpm:5.0f} | {i:.2f} | {tq:.3f} | {tq / t:.1f}")
    print("Frecvență STEP la 250 mm/s:", 250 * steps_per_mm(), "Hz")
    km100 = motor_k(I_RUN)
    km50 = motor_k(I_RUN * 0.5)
    print(f"Rigiditate motor: {km100:.0f} N/mm (IHOLD 100%), {km50:.0f} N/mm (IHOLD 50%)")
    belts = [("GT2 6 mm fibră sticlă", 25e3), ("GT2 10 mm fibră sticlă", 42e3), ("GT2 10 mm inserție oțel", 80e3)]
    for name, EA in belts:
        for x in (500, 1000, 2000):
            kb, d1, d2 = belt_k(EA, x)
            ktot = 1 / (1 / kb + 1 / km100)
            ktot50 = 1 / (1 / kb + 1 / km50)
            print(f"  {name:26s} x={x:4d}: d1={d1:.0f} d2={d2:.0f} k_curea={kb:6.1f} k_total={ktot:6.1f} (IHOLD50 {ktot50:5.1f}) N/mm"
                  f" | 5N:{5/ktot:.3f} 10N:{10/ktot:.3f} 20N:{20/ktot:.3f} mm")
    # termic
    for dT in (1, 5, 10, 15):
        print(f"  dilatare curea oțel la 2000 mm, dT={dT} K: {2000*11.5e-6*dT:.3f} mm; fibră sticlă (≈ 9e-6): {2000*9e-6*dT:.3f} mm")
    # buget
    comp = {"microstep/unghi pas": 0.015, "excentricitate fulie": 0.03, "neuniformitate pas curea (după calibrare)": 0.075,
            "termic ±5 K (fără compensare)": 0.115, "frecare variabilă ±1,5 N": 0.025, "repetabilitate home": 0.03,
            "joc flip-stop": 0.02}
    rss = math.sqrt(sum(v * v for v in comp.values()))
    rss_nt = math.sqrt(sum(v * v for k, v in comp.items() if not k.startswith("termic")) + 0.023 ** 2)
    print(f"Buget RSS {rss:.3f} mm, sumă {sum(comp.values()):.3f} mm, RSS cu compensare termică ±1 K: {rss_nt:.3f} mm")
    rep = math.sqrt(0.01 ** 2 + 0.025 ** 2 + 0.02 ** 2)
    print(f"Repetabilitate (aceeași cotă, fără re-homing): ±{rep:.3f} mm")


if __name__ == "__main__":
    main()
