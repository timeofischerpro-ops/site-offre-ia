"""Exemple complet : 6 prototypes de logo pour « fischer. automate » (automatisation IA).

    python3 make_prototypes.py <dossier_site_avec_fonts/> <dossier_sortie>

Produit, pour chaque prototype, un SVG clair et un SVG sombre (fond transparent, texte vectorisé),
puis planche.html (planche de comparaison). Les polices viennent du site : Funnel Display (wordmark)
et Caveat (« automate », écriture manuscrite).
"""
import math, os, sys
sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "..", "scripts"))
from outline import Face

SITE, OUT = sys.argv[1], sys.argv[2]
os.makedirs(OUT, exist_ok=True)
FD = Face(f"{SITE}/fonts/funnel-display.woff2", {"wght": 600})
FD7 = Face(f"{SITE}/fonts/funnel-display.woff2", {"wght": 700})
HA = Face(f"{SITE}/fonts/caveat-600.woff2")

LIGHT = dict(name="clair", bg="#f6f8fb", ink="#0b1220", accent="#0a7d57", knob="#ffffff", badge="#0b1220", badge_line="none", badge_ink="#ffffff", badge_accent="#10b981")
DARK = dict(name="sombre", bg="#070b16", ink="#ffffff", accent="#10b981", knob="#070b16", badge="#0f1830", badge_line="#25324f", badge_ink="#ffffff", badge_accent="#10b981")


def doc(w, h, body):
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w:.0f} {h:.0f}" width="{w:.0f}" height="{h:.0f}" '
            f'role="img" aria-label="fischer automate">{body}</svg>')


def word(t, x, base, size, dot=True, fill=None, gap=0.035):
    """« fischer » + point rond posé sur la ligne de base. Retourne (svg, x_fin, cx_point, cy_point, r)."""
    d, w = FD.path("fischer", size, x, base, -0.055)
    r = size * 0.078
    cx = x + w + size * gap + r
    cy = base - r
    s = f'<path d="{d}" fill="{fill or t["ink"]}"/>'
    if dot:
        s += f'<circle cx="{cx:.1f}" cy="{cy:.1f}" r="{r:.1f}" fill="{t["accent"]}"/>'
    return s, cx + r, cx, cy, r


def hand(text, x, base, size, fill, rot=0.0, tracking=0.01):
    d, w = HA.path(text, size, 0, 0, tracking)
    return f'<g transform="translate({x:.1f} {base:.1f}) rotate({rot})"><path d="{d}" fill="{fill}"/></g>', w


# 1. Point vivant : le point du nom « respire » (automatisation en marche)
def p1(t):
    size, x, base = 104, 24, 118
    s, xe, cx, cy, r = word(t, x, base, size, gap=0.11)
    s += (f'<circle cx="{cx:.1f}" cy="{cy:.1f}" r="{r*2.4:.1f}" fill="none" stroke="{t["accent"]}" stroke-width="2.6" opacity=".5"/>'
          f'<circle cx="{cx:.1f}" cy="{cy:.1f}" r="{r*3.9:.1f}" fill="none" stroke="{t["accent"]}" stroke-width="2.2" opacity=".22"/>')
    g, w = hand("automate", cx + r * 3.9 + 16, base - 4, 64, t["ink"], -4)
    return doc(cx + r * 3.9 + 16 + w + 24, 170, s + g)


# 2. Interrupteur : le point devient un interrupteur « activé »
def p2(t):
    size, x, base = 104, 24, 118
    d, w = FD.path("fischer", size, x, base, -0.055)
    h = size * 0.34; pw = h * 1.9; px = x + w + size * 0.05; py = base - h
    s = (f'<path d="{d}" fill="{t["ink"]}"/>'
         f'<rect x="{px:.1f}" y="{py:.1f}" width="{pw:.1f}" height="{h:.1f}" rx="{h/2:.1f}" fill="{t["accent"]}"/>'
         f'<circle cx="{px+pw-h/2:.1f}" cy="{py+h/2:.1f}" r="{h/2-4.5:.1f}" fill="{t["knob"]}"/>')
    g, gw = hand("automate", x + 8, base + 62, 62, t["accent"], -2.5)
    return doc(px + pw + 26, 200, s + g)


# 3. Validé : le point devient une pastille « validé » (vous gardez la main)
def p3(t):
    size, x, base = 104, 24, 118
    s, xe, cx, cy, r = word(t, x, base, size, dot=False)
    R = size * 0.175
    cx = xe + size * 0.045 + R * 0 + R - 0  # après le « r »
    cx = x + (xe - x) + R + 4; cy = base - R
    k = R
    s += (f'<circle cx="{cx:.1f}" cy="{cy:.1f}" r="{R:.1f}" fill="{t["accent"]}"/>'
          f'<path d="M{cx-.46*k:.1f} {cy+.02*k:.1f} L{cx-.1*k:.1f} {cy+.4*k:.1f} L{cx+.52*k:.1f} {cy-.36*k:.1f}" fill="none" stroke="{t["knob"]}" stroke-width="{k*.26:.1f}" stroke-linecap="round" stroke-linejoin="round"/>')
    g, w = hand("automate", cx + R + 14, base - 30, 64, t["accent"], -7)
    return doc(cx + R + 14 + w + 26, 170, s + g)


# 4. Nœuds : un « f » dessiné comme un schéma de flux (nœuds reliés)
def mono_nodes(t, x0, y0, sc=1.0):
    def P(px, py): return f"{x0+px*sc:.1f} {y0+py*sc:.1f}"
    sw = 9 * sc; rn = 11.5 * sc
    s = (f'<g fill="none" stroke="{t["ink"]}" stroke-width="{sw:.1f}" stroke-linecap="round" stroke-linejoin="round">'
         f'<path d="M{P(46,130)} V{y0+56*sc:.1f} Q{P(46,24).split()[0]} {P(46,24).split()[1]} {P(96,24)}"/>'
         f'<path d="M{P(16,80)} H{x0+84*sc:.1f}"/></g>')
    for (a, b) in [(96, 24), (16, 80), (84, 80)]:
        s += f'<circle cx="{x0+a*sc:.1f}" cy="{y0+b*sc:.1f}" r="{rn:.1f}" fill="{t["ink"]}"/>'
    s += f'<circle cx="{x0+46*sc:.1f}" cy="{y0+130*sc:.1f}" r="{rn*1.05:.1f}" fill="{t["accent"]}"/>'
    return s


def p4(t):
    mono = mono_nodes(t, 26, 12, 1.0)
    s, xe, cx, cy, r = word(t, 176, 112, 92)
    g, w = hand("automate", 184, 170, 56, t["accent"], -2)
    return doc(xe + 28 if xe > 176 + w else 176 + w + 28, 196, mono + s + g)


# 5. Boucle : pastille « f » entourée d'un cycle (tâches qui se répètent toutes seules)
def p5(t):
    S = 150
    s = f'<rect x="1" y="1" width="{S-2}" height="{S-2}" rx="38" fill="{t["badge"]}" stroke="{t["badge_line"]}" stroke-width="2"/>'
    d, w = FD7.path("f", 112, 0, 0, 0)
    fx = (S - w) / 2 - 8
    s += f'<path d="{d}" transform="translate({fx:.1f} 108)" fill="{t["badge_ink"]}"/>'
    s += f'<circle cx="{fx+w+9:.1f}" cy="{102:.1f}" r="8.5" fill="{t["badge_accent"]}"/>'
    # anneau-flèche : 280° dans le sens horaire, de 30° (bas droite) à 310° (haut droite)
    c, R = S / 2, 62
    A0, A1 = math.radians(30), math.radians(310)
    q0 = (c + R * math.cos(A0), c + R * math.sin(A0)); q1 = (c + R * math.cos(A1), c + R * math.sin(A1))
    s += f'<path d="M{q0[0]:.1f} {q0[1]:.1f} A{R} {R} 0 1 1 {q1[0]:.1f} {q1[1]:.1f}" fill="none" stroke="{t["badge_accent"]}" stroke-width="5" stroke-linecap="round"/>'
    tang = A1 + math.pi / 2          # direction de déplacement (horaire)
    L = 15
    left = (q1[0] - L * math.cos(tang - math.radians(35)), q1[1] - L * math.sin(tang - math.radians(35)))
    right = (q1[0] - L * math.cos(tang + math.radians(35)), q1[1] - L * math.sin(tang + math.radians(35)))
    s += f'<path d="M{left[0]:.1f} {left[1]:.1f} L{q1[0]:.1f} {q1[1]:.1f} L{right[0]:.1f} {right[1]:.1f}" fill="none" stroke="{t["badge_accent"]}" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>'
    ws, xe, cx, cy, r = word(t, S + 28, 98, 88)
    g, gw = hand("automate", S + 34, 152, 54, t["accent"], -2)
    return doc(max(xe, S + 34 + gw) + 28, S + 4, s + ws + g)


# 6. Signature : trait de crayon qui file du nom vers « automate »
def p6(t):
    size, x, base = 120, 26, 124
    s, xe, cx, cy, r = word(t, x, base, size)
    sw = 5.5
    s += (f'<path d="M{x+6} {base+30} C{x+110} {base+50}, {x+250} {base+46}, {cx-2:.1f} {base+16}" fill="none" '
          f'stroke="{t["accent"]}" stroke-width="{sw}" stroke-linecap="round"/>')
    s += (f'<path d="M{cx-17:.1f} {base+12:.1f} L{cx+1:.1f} {base+17:.1f} L{cx-10:.1f} {base+32:.1f}" fill="none" '
          f'stroke="{t["accent"]}" stroke-width="{sw}" stroke-linecap="round" stroke-linejoin="round"/>')
    g, w = hand("automate", xe + 22, base + 38, 74, t["ink"], -5)
    return doc(xe + 22 + w + 26, 200, s + g)


PROTOS = [
    ("01-point-vivant", "Point vivant", "Le point du nom pulse : l'automatisation tourne en continu. Sobre, proche de ton logo actuel.", p1),
    ("02-interrupteur", "Interrupteur", "Le point devient un interrupteur activé : « j'allume l'automatisation ». Simple à retenir.", p2),
    ("03-valide", "Validé", "Le point devient une pastille validée : l'IA travaille, toi tu valides. Rassurant pour des artisans.", p3),
    ("04-noeuds", "Nœuds", "Un « f » dessiné comme un schéma de flux. Marque plus technique, bon icône de profil.", p4),
    ("05-boucle", "Boucle", "Pastille « f » + flèche circulaire : les tâches se répètent sans toi. Marche en favicon.", p5),
    ("06-signature", "Signature", "Trait de crayon du nom vers « automate ». Plus humain, plus artisanal.", p6),
]

cards = []
for slug, name, why, fn in PROTOS:
    for t in (LIGHT, DARK):
        open(f"{OUT}/{slug}-{t['name']}.svg", "w", encoding="utf-8").write(fn(t))
    cards.append((slug, name, why))

html = ['<!doctype html><html lang="fr"><meta charset="utf-8"><title>Prototypes de logo : fischer. automate</title><style>',
        'body{margin:0;padding:36px;background:#e8ecf2;font:15px/1.45 system-ui,sans-serif;color:#0b1220}',
        'h1{font-size:26px;margin:0 0 6px}p.sub{margin:0 0 28px;color:#475569}',
        '.grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:22px}',
        '.card{background:#fff;border-radius:18px;padding:18px;box-shadow:0 8px 24px -16px rgba(11,18,32,.4)}',
        '.card h2{margin:0;font-size:18px}.card h2 b{display:inline-block;margin-right:8px;color:#0a7d57}.card p{margin:4px 0 12px;color:#475569}',
        '.pair{display:grid;grid-template-columns:1fr 1fr;gap:10px}.pan{min-height:200px;border-radius:12px;padding:20px 14px;display:flex;flex-direction:column;align-items:center;gap:14px;justify-content:center}',
        '.pan.l{background:#f6f8fb;border:1px solid #dbe1e8}.pan.d{background:#070b16}.pan img.big{width:100%;max-width:330px;height:auto}.pan img.sm{height:30px;width:auto}',
        '</style><h1>Logo « fischer. automate » : 6 prototypes</h1><p class="sub">Chaque prototype en fond clair et sombre, avec sa taille réelle d\'en-tête (30 px) dessous.</p><div class="grid">']
for i, (slug, name, why) in enumerate(cards, 1):
    html.append(f'<div class="card"><h2><b>{i}</b>{name}</h2><p>{why}</p><div class="pair">'
                f'<div class="pan l"><img class="big" src="{slug}-clair.svg" alt=""><img class="sm" src="{slug}-clair.svg" alt=""></div>'
                f'<div class="pan d"><img class="big" src="{slug}-sombre.svg" alt=""><img class="sm" src="{slug}-sombre.svg" alt=""></div></div></div>')
html.append('</div></html>')
open(f"{OUT}/planche.html", "w", encoding="utf-8").write("\n".join(html))
print("ok ->", OUT)
