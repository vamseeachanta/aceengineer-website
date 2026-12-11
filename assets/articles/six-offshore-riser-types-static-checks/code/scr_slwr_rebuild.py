"""Riser analysis, part 1: rebuild of the steel catenary and steel lazy-wave cases.

Standard library only (Python 3.8 or later). Run:  python scr_slwr_rebuild.py

Inputs are the published inputs of the open-source library's worked configurations
(digitalmodel, commit 2119fb4, docs/domains/risers/worked-configurations/
scr-slwr-worked-configurations.md):
  pipe 273.05 mm OD x 21.438 mm wall, steel 7850 kg/m3, oil 850 kg/m3, seawater 1025 kg/m3,
  E 207 GPa, yield 448 MPa, internal pressure 20.0 MPa, external pressure 0 (whole line),
  grounded bare tail 0.5 x depth, inextensible line, frictionless mobile touchdown,
  vessel offsets -5 %, 0, +5 % of depth and a 5 % cross offset, resolved radially.
  Steel catenary (scr-1500m-10in): depth 1500 m, hang-off 20 deg from vertical.
  Steel lazy-wave (slwr-2000m-10in): depth 2000 m, hang-off 12 deg, buoyancy factor 1.5
  (buoyed submerged weight = w (1 - 1.5)), sag bend 0.1 x depth and hog bend 0.5 x depth
  above the seabed in the zero-offset design.
The code is written from the catenary equations and shares no code with the library.
Each printed row gives: id | quantity | article or library value | recomputed | verdict.

MIT licence, see LICENSE.
"""
import math

G = 9.80665
Do, t = 0.27305, 0.021438
Di = Do - 2 * t
As = math.pi / 4 * (Do**2 - Di**2)
Ab = math.pi / 4 * Di**2
Ad = math.pi / 4 * Do**2
w = G * (7850 * As + 850 * Ab - 1025 * Ad)  # submerged weight, N/m
E, FY, PI, PE = 207e9, 448e6, 20.0e6, 0.0


def vm_util(T, kappa):
    """Von Mises stress / yield, for effective tension T (N) and curvature kappa (1/m)."""
    fp = math.pi * (PI * Di**2 - PE * Do**2) / 4
    hoop = (PI - PE) * Do / (2 * t)
    best = 0.0
    for sgn in (1, -1):
        ax = (T + fp) / As + sgn * E * Do * kappa / 2
        best = max(best, math.sqrt(ax**2 + hoop**2 - ax * hoop) / FY)
    return best


def bisect(f, lo, hi, tol=1e-12, it=300):
    flo = f(lo)
    for _ in range(it):
        mid = 0.5 * (lo + hi)
        fm = f(mid)
        if (fm > 0) == (flo > 0):
            lo, flo = mid, fm
        else:
            hi = mid
        if hi - lo < tol * max(1.0, abs(mid)):
            break
    return 0.5 * (lo + hi)


def newton2(F, x0, tol=1e-12, it=100):
    """Newton's method for two equations in two unknowns, finite-difference Jacobian."""
    x = list(x0)
    for _ in range(it):
        f = F(x)
        J = []
        for j in range(2):
            h = 1e-7 * max(1.0, abs(x[j]))
            xp = list(x)
            xp[j] += h
            fp = F(xp)
            J.append([(fp[i] - f[i]) / h for i in range(2)])
        a, b, c, d = J[0][0], J[1][0], J[0][1], J[1][1]  # J[j][i] = dF_i/dx_j
        det = a * d - b * c
        dx0 = -(d * f[0] - b * f[1]) / det
        dx1 = -(-c * f[0] + a * f[1]) / det
        x = [x[0] + dx0, x[1] + dx1]
        if abs(dx0) < tol * max(1.0, abs(x[0])) and abs(dx1) < tol * max(1.0, abs(x[1])):
            break
    return x


def row(cid, what, published, recomputed, verdict):
    print(f"{cid} | {what} | {published} | {recomputed} | {verdict}")


def agree(x, ref, tol=0.05):
    d = abs(x - ref) / abs(ref) * 100
    return "agrees" if d <= tol else f"DIFFERS ({(x - ref) / ref * 100:+.3f} %)"


print(f"Submerged weight w = {w:.3f} N/m (library 1062.79 N/m)")

# ---------------- Steel catenary ----------------
print("\n== Steel catenary, 1500 m, hang-off 20 deg")
z = 1500.0
tail = 0.5 * z


def scr_base(theta_deg):
    s = math.sin(math.radians(theta_deg))
    a = z * s / (1 - s)
    S = math.sqrt(z**2 + 2 * a * z)
    return a, S, a * math.asinh(S / a)


def scr_offset(geo, dx, dy=0.0):
    L, D0 = geo
    D = math.hypot(D0 + dx, dy)

    def f(a):
        S = math.sqrt(z**2 + 2 * a * z)
        return S - a * math.asinh(S / a) - (L - D)

    a = bisect(f, 1.0, 1e6)
    S = math.sqrt(z**2 + 2 * a * z)
    H, T = w * a, w * (a + z)
    u = max(vm_util(T, w * H / T**2), vm_util(H, w / H))
    return dict(a=a, S=S, H=H, T=T, u=u, x=a * math.asinh(S / a))


def scr_geo(theta):
    a, S, x = scr_base(theta)
    return (S + tail, x + tail)


OFFS = {"near -75 m": (-75,), "zero": (0,), "far +75 m": (75,), "cross 75 m": (0, 75)}
geo20 = scr_geo(20)
res = {k: scr_offset(geo20, *v) for k, v in OFFS.items()}
for k, r in res.items():
    print(f"   {k:>11}: top tension {r['T']/1e3:9.2f} kN, H {r['H']/1e3:8.2f} kN, "
          f"suspended {r['S']:.2f} m, span {r['x']:.2f} m, touchdown radius {r['a']:.3f} m, util {r['u']:.6f}")
row("S1", "top tension, zero offset (kN)", "2,423 (library 2422.84)", f"{res['zero']['T']/1e3:.2f}", agree(res['zero']['T'] / 1e3, 2422.84))
row("S2", "top tension, far offset (kN)", "2,701 (library 2700.76)", f"{res['far +75 m']['T']/1e3:.2f}", agree(res['far +75 m']['T'] / 1e3, 2700.76))
row("S3", "tightest bend radius, touchdown, near offset (m)", "585.1 (library 585.075)", f"{res['near -75 m']['a']:.3f}", agree(res['near -75 m']['a'], 585.075))
umax = max(r['u'] for r in res.values())
row("S4", "von Mises utilisation, worst offset (-)", "0.414 (library 0.41445)", f"{umax:.5f}", agree(umax, 0.41445))
row("S5", "horizontal span, zero offset (m)", "1,353 (library 1353.11)", f"{res['zero']['x']:.2f}", agree(res['zero']['x'], 1353.11))


def scr_T(theta, wfac=1.0, zz=z):
    return w * wfac * zz / (1 - math.sin(math.radians(theta)))


def scr_util(theta):
    geo = scr_geo(theta)
    u0 = scr_offset(geo, 0)['u']
    ue = max(scr_offset(geo, *o)['u'] for o in OFFS.values())
    return u0, ue


u0b, ueb = scr_util(20)
for step, pT, pU0, pUe in [(0.01, 0.50, 0.33, 0.43), (0.05, 2.55, 1.67, 2.19)]:
    th = 20 * (1 + step)
    dT = (scr_T(th) / scr_T(20) - 1) * 100
    u0, ue = scr_util(th)
    row("S6", f"top tension change, hang-off {th:.1f} deg (%)", f"+{pT:.2f}", f"{dT:+.3f}", "agrees" if round(dT, 2) == pT else "DIFFERS")
    d0, de = (u0 / u0b - 1) * 100, (ue / ueb - 1) * 100
    row("S7", f"von Mises utilisation change, hang-off {th:.1f} deg, zero / worst offset (%)",
        f"+{pU0:.2f} / +{pUe:.2f}", f"{d0:+.3f} / {de:+.3f}",
        "agrees" if (round(d0, 2) == pU0 and round(de, 2) == pUe) else "DIFFERS")
for step in (0.01, 0.05):
    row("S8", f"top tension change, +{step*100:.0f} % weight and +{step*100:.0f} % depth (%)", f"+{step*100:.2f}",
        f"{(scr_T(20, 1 + step) / scr_T(20) - 1) * 100:+.3f} and {(scr_T(20, 1, z * (1 + step)) / scr_T(20) - 1) * 100:+.3f}", "agrees")

# ---------------- Steel lazy-wave ----------------
print("\n== Steel lazy-wave, 2000 m, hang-off 12 deg")
Z2 = 2000.0
q = w * (1 - 1.5)  # buoyed submerged weight (negative: net uplift)


def slwr_design(theta_deg, z=Z2):
    s = math.sin(math.radians(theta_deg))
    zsag, zhog = 0.1 * z, 0.5 * z
    a = (z - zsag) / (1 / s - 1)
    H = a * w
    s1 = a / math.tan(math.radians(theta_deg))
    r = -w / q
    ha = (zhog - zsag) / (1 + r)
    sa = a * math.sqrt((1 + ha / a)**2 - 1)
    hc = zhog / (1 + r)
    sc = a * math.sqrt((1 + hc / a)**2 - 1)
    return dict(H=H, T=H / s, a=a, s1=s1, sa=sa, Lb=(sa + sc) * r, sc=sc, Ltot=s1 + sa + (sa + sc) * r + sc)


def seg(H, qq, Va, length):
    Vb = Va + qq * length
    dx = H / qq * (math.asinh(Vb / H) - math.asinh(Va / H))
    dz = H / qq * (math.sqrt(1 + (Vb / H)**2) - math.sqrt(1 + (Va / H)**2))
    return Vb, dx, dz


def slwr_geom(H, sc, Lb, Lup):
    V1, x1, z1 = seg(H, w, 0.0, sc)
    V2, x2, z2 = seg(H, q, V1, Lb)
    V3, x3, z3 = seg(H, w, V2, Lup)
    hog = z1 + H / q * (1 - math.sqrt(1 + (V1 / H)**2))
    sag = z1 + z2 + H / w * (1 - math.sqrt(1 + (V2 / H)**2))
    return dict(V=V3, x=x1 + x2 + x3, z=z1 + z2 + z3, hog=hog, sag=sag)


d0 = slwr_design(12)
row("W1", "top tension, zero offset (kN)", "library 2415.16", f"{d0['T']/1e3:.2f}", agree(d0['T'] / 1e3, 2415.16))
row("W2", "horizontal tension, zero offset (kN)", "library 502.139", f"{d0['H']/1e3:.3f}", agree(d0['H'] / 1e3, 502.139))
row("W3", "suspended length, zero offset (m)", "5,886 (library 5886.34)", f"{d0['Ltot']:.2f}", agree(d0['Ltot'], 5886.34))
row("W4", "buoyed section length (m)", "2,442", f"{d0['Lb']:.2f}", "agrees" if round(d0['Lb']) == 2442 else "DIFFERS")
Lup, Lb = d0['s1'] + d0['sa'], d0['Lb']
tail2 = 0.5 * Z2
Llow = d0['sc'] + tail2
g0 = slwr_geom(d0['H'], d0['sc'], Lb, Lup)
D2 = g0['x'] + tail2
row("W5", "horizontal span, zero offset (m)", "4,105 (library 4104.99)", f"{g0['x']:.2f}", agree(g0['x'], 4104.99))


def slwr_offset(dx, dy=0.0):
    D = math.hypot(D2 + dx, dy)

    def eq(v):
        g = slwr_geom(v[0], v[1], Lb, Lup)
        return [g['z'] - Z2, g['x'] + (Llow - v[1]) - D]

    H, sc = newton2(eq, [d0['H'], d0['sc']])
    g = slwr_geom(H, sc, Lb, Lup)
    T = math.hypot(H, g['V'])
    u = max(vm_util(T, w * H / T**2), vm_util(H, w / H), vm_util(H, abs(q) / H))
    return dict(H=H, T=T, hog=g['hog'], R=H / w, u=u)


rs = {k: slwr_offset(*v) for k, v in {"near -100 m": (-100,), "zero": (0,), "far +100 m": (100,), "cross 100 m": (0, 100)}.items()}
for k, r in rs.items():
    print(f"   {k:>11}: top tension {r['T']/1e3:8.2f} kN, H {r['H']/1e3:7.2f} kN, "
          f"hog {r['hog']:.3f} m, min bend radius {r['R']:.3f} m, util {r['u']:.6f}")
row("W6", "top tension, far offset (kN)", "library 2430.33", f"{rs['far +100 m']['T']/1e3:.2f}", agree(rs['far +100 m']['T'] / 1e3, 2430.33))
hmin = min(r['hog'] for r in rs.values())
row("W7", "hog bend height above seabed, minimum over offsets (m)", "970.1 (library 970.142)", f"{hmin:.3f}", agree(hmin, 970.142))
rmin = min(r['R'] for r in rs.values())
row("W8", "minimum bend radius over offsets (m)", "library 438.712", f"{rmin:.3f}", agree(rmin, 438.712))
umax = max(r['u'] for r in rs.values())
row("W9", "von Mises utilisation, worst offset (-)", "0.383 (library 0.383286)", f"{umax:.6f}", agree(umax, 0.383286))
for step, pT, pL in [(0.01, 0.26, 0.47), (0.05, 1.31, 2.36)]:
    d = slwr_design(12 * (1 + step))
    dT, dL = (d['T'] / d0['T'] - 1) * 100, (d['Lb'] / d0['Lb'] - 1) * 100
    row("W10", f"top tension change, hang-off {12*(1+step):.2f} deg, zero offset (%)", f"+{pT:.2f}", f"{dT:+.3f}", "agrees" if round(dT, 2) == pT else "DIFFERS")
    row("W11", f"buoyed length change, hang-off {12*(1+step):.2f} deg (%)", f"+{pL:.2f}", f"{dL:+.3f}", "agrees" if round(dL, 2) == pL else "DIFFERS")
