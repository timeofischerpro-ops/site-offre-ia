"""Exemple : 10 prototypes d'ICÔNE D'APPLICATION pour « fischer. automate ».

    python3 make_icones.py <dossier_site_avec_fonts/> <dossier_sortie>

Règles d'une icône d'appli : carré plein cadre 1024×1024 (iOS/Android appliquent eux-mêmes l'arrondi),
un seul symbole, pas de texte, symbole dans la zone centrale (~66 %), lisible à 24 px.
Produit icone-NN-nom.svg + planche-icones.html (aperçu arrondi + tailles réelles).
"""
import math, os, sys
sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "..", "scripts"))
from outline import Face

SITE, OUT = sys.argv[1], sys.argv[2]
os.makedirs(OUT, exist_ok=True)
FD7 = Face(f"{SITE}/fonts/funnel-display.woff2", {"wght": 700})
HA = Face(f"{SITE}/fonts/caveat-600.woff2")

NIGHT, DEEP = "#070b16", "#111c38"
GREEN, EMERALD, MINT = "#0a7d57", "#10b981", "#34d6a3"
WHITE, PAPER = "#ffffff", "#f6f8fb"


def svg(bg, body, defs=""):
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024" width="1024" height="1024" role="img" aria-label="fischer automate">'
            f'<defs>{defs}{bg[0]}</defs><rect width="1024" height="1024" fill="{bg[1]}"/>{body}</svg>')


def grad(id_, c1, c2, x2="1", y2="1"):
    return (f'<linearGradient id="{id_}" x1="0" y1="0" x2="{x2}" y2="{y2}"><stop offset="0" stop-color="{c1}"/><stop offset="1" stop-color="{c2}"/></linearGradient>', f"url(#{id_})")


BG_NIGHT = grad("bg", DEEP, NIGHT)
BG_GREEN = grad("bg", MINT, GREEN)
BG_PAPER = grad("bg", WHITE, "#e6ebf2")
BG_EMER = grad("bg", EMERALD, "#066a49")


def stroke(d, color, w, extra=""):
    return f'<path d="{d}" fill="none" stroke="{color}" stroke-width="{w}" stroke-linecap="round" stroke-linejoin="round" {extra}/>'


def circle(cx, cy, r, fill="none", st=None, sw=0, op=1):
    s = f' stroke="{st}" stroke-width="{sw}"' if st else ""
    return f'<circle cx="{cx:.1f}" cy="{cy:.1f}" r="{r:.1f}" fill="{fill}"{s} opacity="{op}"/>'


def f_and_dot(size, dot_r, gap, color_f=WHITE, color_dot=EMERALD, cx=512, cy=512):
    """« f » + point rond posé sur la ligne de base, groupe centré en (cx, cy)."""
    x0, y0, x1, y1 = FD7.bbox("f", size)
    total = (x1 - x0) + gap + 2 * dot_r
    left = cx - total / 2
    d, box, base = FD7.place("f", size, left, cy)
    dx = box[2] + gap + dot_r
    return f'<path d="{d}" fill="{color_f}"/>' + circle(dx, base - dot_r, dot_r, color_dot), (box, base)


# 1. f + point : la marque, sans fioriture
def i1():
    body, _ = f_and_dot(760, 52, 40)
    return svg(BG_NIGHT, body)


# 2. Boucle : f dans un cycle fléché
def i2():
    body, (box, base) = f_and_dot(560, 40, 30)
    c, R = 512, 318
    A0, A1 = math.radians(30), math.radians(310)
    q0 = (c + R * math.cos(A0), c + R * math.sin(A0)); q1 = (c + R * math.cos(A1), c + R * math.sin(A1))
    body += stroke(f"M{q0[0]:.1f} {q0[1]:.1f} A{R} {R} 0 1 1 {q1[0]:.1f} {q1[1]:.1f}", EMERALD, 38)
    tang = A1 + math.pi / 2
    L = 92
    a = (q1[0] - L * math.cos(tang - math.radians(35)), q1[1] - L * math.sin(tang - math.radians(35)))
    b = (q1[0] - L * math.cos(tang + math.radians(35)), q1[1] - L * math.sin(tang + math.radians(35)))
    body += stroke(f"M{a[0]:.1f} {a[1]:.1f} L{q1[0]:.1f} {q1[1]:.1f} L{b[0]:.1f} {b[1]:.1f}", EMERALD, 38)
    return svg(BG_NIGHT, body)


# 3. Pulsation : un point qui rayonne
def i3():
    body = (circle(512, 512, 118, WHITE) + circle(512, 512, 232, st=WHITE, sw=28, op=.75) + circle(512, 512, 346, st=WHITE, sw=22, op=.38))
    return svg(BG_GREEN, body)


# 4. Interrupteur activé
def i4():
    w, h = 580, 290
    x, y = 512 - w / 2, 512 - h / 2
    body = (f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="{h/2}" fill="{EMERALD}"/>'
            + circle(x + w - h / 2, 512, h / 2 - 28, WHITE))
    return svg(BG_NIGHT, body)


# 5. Validé : pastille cochée sur fond clair
def i5():
    body = circle(512, 512, 285, GREEN) + stroke("M372 520 L482 632 L672 396", WHITE, 74)
    return svg(BG_PAPER, body)


# 6. Nœuds : f en schéma de flux
def i6():
    sc = 4.3
    x0 = 512 - ((4.5 + 107.5) / 2) * sc
    y0 = 512 - ((12.5 + 142) / 2) * sc
    P = lambda px, py: (x0 + px * sc, y0 + py * sc)
    sw, rn = 9 * sc, 11.5 * sc
    s = f'<g fill="none" stroke="{WHITE}" stroke-width="{sw:.1f}" stroke-linecap="round" stroke-linejoin="round">'
    a, h1, h2, b = P(46, 130), P(46, 56), P(46, 24), P(96, 24)
    s += f'<path d="M{a[0]:.1f} {a[1]:.1f} V{h1[1]:.1f} Q{h2[0]:.1f} {h2[1]:.1f} {b[0]:.1f} {b[1]:.1f}"/>'
    l, r_ = P(16, 80), P(84, 80)
    s += f'<path d="M{l[0]:.1f} {l[1]:.1f} H{r_[0]:.1f}"/></g>'
    for (px, py) in [(96, 24), (16, 80), (84, 80)]:
        q = P(px, py); s += circle(q[0], q[1], rn, WHITE)
    s += circle(a[0], a[1], rn * 1.08, EMERALD)
    return svg(BG_NIGHT, s)


# 7. Flèche : le crochet du f devient une flèche (« ça avance tout seul »)
def i7():
    body = (stroke("M420 790 V400 Q420 270 550 270 H650", WHITE, 86)
            + stroke("M575 190 L660 270 L575 350", WHITE, 86)
            + stroke("M300 520 H570", WHITE, 86))
    return svg(BG_GREEN, body)


# 8. « fa » : f en Funnel + a manuscrit (les deux polices de la marque)
def i8():
    d1, box1, base = FD7.place("f", 640, 0, 512)
    x0, y0, x1, y1 = HA.bbox("a", 640)
    wa = x1 - x0
    total = (box1[2] - box1[0]) + wa - 26
    left = 512 - total / 2
    d1, box1, base = FD7.place("f", 640, left, 512)
    d2, box2, _ = HA.place("a", 640, box1[2] - 26, 0, baseline=base)
    return svg(BG_NIGHT, f'<path d="{d1}" fill="{WHITE}"/><path d="{d2}" fill="{EMERALD}"/>')


# 9. Infini : boucle sans fin, un point qui circule
def i9():
    d = ("M512 512 C612 372 812 372 812 512 C812 652 612 652 512 512 "
         "C412 372 212 372 212 512 C212 652 412 652 512 512 Z")
    return svg(BG_NIGHT, stroke(d, EMERALD, 74) + circle(742, 424, 46, WHITE))


# 10. Matrice : f en points, le dernier est allumé en vert
def i10():
    pitch, r = 150, 56
    lit = {(1, 0), (2, 0), (1, 1), (0, 2), (1, 2), (2, 2), (1, 3), (1, 4)}
    gx = 512 - pitch; gy = 512 - 2 * pitch
    s = ""
    for row in range(5):
        for col in range(3):
            cx, cy = gx + col * pitch, gy + row * pitch
            if (col, row) == (1, 4):
                s += circle(cx, cy, r, EMERALD)
            elif (col, row) in lit:
                s += circle(cx, cy, r, WHITE)
            else:
                s += circle(cx, cy, 14, WHITE, op=.22)
    return svg(BG_NIGHT, s)


ICONS = [
    ("01-f-point", "f et point", "La marque, sans fioriture. Reconnaissable partout.", i1),
    ("02-boucle", "Boucle", "Le f dans un cycle : les tâches tournent sans toi.", i2),
    ("03-pulsation", "Pulsation", "Un point qui rayonne : l'automatisation est en marche.", i3),
    ("04-interrupteur", "Interrupteur", "Un interrupteur activé. Lisible même minuscule.", i4),
    ("05-valide", "Validé", "Une coche : tu gardes la main. Fond clair.", i5),
    ("06-noeuds", "Nœuds", "Le f en schéma de flux. Côté technique.", i6),
    ("07-fleche", "Flèche", "Le crochet du f devient une flèche : ça avance.", i7),
    ("08-fa-manuscrit", "fa manuscrit", "f en Funnel + a manuscrit : les deux polices de la marque.", i8),
    ("09-infini", "Infini", "Une boucle sans fin avec un point qui circule.", i9),
    ("10-matrice", "Matrice", "Le f en points, le dernier allumé en vert.", i10),
]

html = ['<!doctype html><html lang="fr"><meta charset="utf-8"><title>Icônes d\'application : fischer. automate</title><style>',
        'body{margin:0;padding:34px;background:#e8ecf2;font:14px/1.4 system-ui,sans-serif;color:#0b1220}h1{font-size:25px;margin:0 0 4px}p.sub{margin:0 0 24px;color:#475569}',
        '.grid{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:16px}',
        '.card{background:#fff;border-radius:18px;padding:16px;box-shadow:0 8px 24px -16px rgba(11,18,32,.4);display:flex;flex-direction:column;gap:10px}',
        '.card h2{margin:0;font-size:16px}.card h2 b{margin-right:6px;color:#0a7d57}.card p{margin:0;color:#475569;font-size:12.5px;min-height:36px}',
        '.big{width:100%;aspect-ratio:1;border-radius:22.4%;display:block;box-shadow:0 10px 24px -12px rgba(11,18,32,.55)}',
        '.sizes{display:flex;align-items:flex-end;gap:12px}.sizes img{border-radius:22.4%;display:block}',
        '</style><h1>Icône d\'application « fischer. automate » : 10 prototypes</h1>',
        '<p class="sub">Chaque icône avec l\'arrondi d\'un téléphone, puis aux tailles réelles : écran d\'accueil (60 px), onglet (32 px), favicon (24 px).</p><div class="grid">']
for i, (slug, name, why, fn) in enumerate(ICONS, 1):
    open(f"{OUT}/icone-{slug}.svg", "w", encoding="utf-8").write(fn())
    html.append(f'<div class="card"><h2><b>{i}</b>{name}</h2><p>{why}</p><img class="big" src="icone-{slug}.svg" alt="">'
                f'<div class="sizes"><img src="icone-{slug}.svg" width="60" height="60" alt=""><img src="icone-{slug}.svg" width="32" height="32" alt=""><img src="icone-{slug}.svg" width="24" height="24" alt=""></div></div>')
html.append('</div></html>')
open(f"{OUT}/planche-icones.html", "w", encoding="utf-8").write("\n".join(html))
print("ok ->", OUT)
