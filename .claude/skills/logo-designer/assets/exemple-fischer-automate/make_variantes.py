"""Exemple : 10 variations d'icône qui mélangent « f en nœuds » et « f + a manuscrit ».

    python3 make_variantes.py <dossier_site_avec_fonts/> <dossier_sortie>

Méthode « itérer sur les préférées » : on garde les deux ADN retenus (schéma de flux, écriture
manuscrite) et on les croise, plus quelques pistes voisines. Même format que make_icones.py.
"""
import math, os, sys
sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "..", "scripts"))
from outline import Face

SITE, OUT = sys.argv[1], sys.argv[2]
os.makedirs(OUT, exist_ok=True)
FD7 = Face(f"{SITE}/fonts/funnel-display.woff2", {"wght": 700})
HA = Face(f"{SITE}/fonts/caveat-600.woff2")

NIGHT, DEEP, GREEN, EMERALD, MINT, WHITE, INK = "#070b16", "#111c38", "#0a7d57", "#10b981", "#34d6a3", "#ffffff", "#0b1220"


def grad(c1, c2):
    return f'<linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="{c1}"/><stop offset="1" stop-color="{c2}"/></linearGradient>'


BG = {"night": grad(DEEP, NIGHT), "green": grad(MINT, GREEN), "paper": grad(WHITE, "#e6ebf2")}


def svg(bg, body):
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024" width="1024" height="1024" role="img" aria-label="fischer automate">'
            f'<defs>{BG[bg]}</defs><rect width="1024" height="1024" fill="url(#bg)"/>{body}</svg>')


def circle(cx, cy, r, fill, op=1):
    return f'<circle cx="{cx:.1f}" cy="{cy:.1f}" r="{r:.1f}" fill="{fill}" opacity="{op}"/>'


def line(d, color, w, op=1):
    return f'<path d="{d}" fill="none" stroke="{color}" stroke-width="{w}" stroke-linecap="round" stroke-linejoin="round" opacity="{op}"/>'


def ctext(face, text, size, cx, cy, fill, thick=0):
    """Texte vectorisé centré sur (cx, cy) ; `thick` épaissit les lettres (contour de même couleur)."""
    x0, y0, x1, y1 = face.bbox(text, size)
    d, box, base = face.place(text, size, cx - (x1 - x0) / 2, cy)
    st = f' stroke="{fill}" stroke-width="{thick}" stroke-linejoin="round"' if thick else ""
    return f'<path d="{d}" fill="{fill}"{st}/>', box, base


def nodes_f(cx, cy, sc, sw, rn, color=WHITE, dot=EMERALD):
    """« f » en nœuds, centré sur (cx, cy). Retourne (svg, points clés, boîte)."""
    ex0, ex1, ey0, ey1 = 16 - rn, 96 + rn, 24 - rn, 130 + rn * 1.08
    x0 = cx - (ex0 + ex1) / 2 * sc
    y0 = cy - (ey0 + ey1) / 2 * sc
    P = lambda px, py: (x0 + px * sc, y0 + py * sc)
    bot, h1, h2, hook, l, r_ = P(46, 130), P(46, 56), P(46, 24), P(96, 24), P(16, 80), P(84, 80)
    s = (f'<g fill="none" stroke="{color}" stroke-width="{sw*sc:.1f}" stroke-linecap="round" stroke-linejoin="round">'
         f'<path d="M{bot[0]:.1f} {bot[1]:.1f} V{h1[1]:.1f} Q{h2[0]:.1f} {h2[1]:.1f} {hook[0]:.1f} {hook[1]:.1f}"/>'
         f'<path d="M{l[0]:.1f} {l[1]:.1f} H{r_[0]:.1f}"/></g>')
    for q in (hook, l, r_):
        s += circle(q[0], q[1], rn * sc, color)
    s += circle(bot[0], bot[1], rn * sc * 1.08, dot)
    box = (x0 + ex0 * sc, y0 + ey0 * sc, x0 + ex1 * sc, y0 + ey1 * sc)
    return s, dict(bot=bot, right=r_, left=l, hook=hook, r=rn * sc), box


# 01 · f en nœuds + a manuscrit côte à côte
def v1():
    sc, gap, asz = 3.6, 26, 540
    ax0, ay0, ax1, ay1 = HA.bbox("a", asz)
    fw = (96 + 15.5 - (16 - 15.5)) * sc
    left = 512 - (fw + gap + (ax1 - ax0)) / 2
    s, pts, box = nodes_f(left + fw / 2, 512, sc, 12, 15.5)
    d, abox, base = HA.place("a", asz, box[2] + gap, 0, baseline=box[3] - 10)
    return svg("night", s + f'<path d="{d}" fill="{EMERALD}" stroke="{EMERALD}" stroke-width="20" stroke-linejoin="round"/>')


# 02 · le nœud du bas file vers le a : « fischer → automate »
def v2():
    sc, gap, asz = 3.4, 70, 520
    ax0, ay0, ax1, ay1 = HA.bbox("a", asz)
    fw = (96 + 15.5 - 0.5) * sc
    left = 512 - (fw + gap + (ax1 - ax0)) / 2
    s, pts, box = nodes_f(left + fw / 2, 512, sc, 12, 15.5)
    bx, by = pts["bot"]
    d, abox, base = HA.place("a", asz, box[2] + gap, by, 0)
    s += line(f"M{bx + pts['r']*1.08:.1f} {by:.1f} H{box[2]+gap-14:.1f}", EMERALD, 30)
    return svg("night", s + f'<path d="{d}" fill="{EMERALD}" stroke="{EMERALD}" stroke-width="20" stroke-linejoin="round"/>')


# 03 · deux nœuds reliés : f → a
def v3():
    s = line("M420 512 H604", EMERALD, 46)
    s += circle(316, 512, 190, WHITE) + circle(708, 512, 190, EMERALD)
    f, _, _ = ctext(FD7, "f", 380, 308, 512, INK)
    a, _, _ = ctext(HA, "a", 500, 708, 520, WHITE, 18)
    return svg("night", s + f + a)


# 04 · f construit au trait (2 nœuds) + a manuscrit
def v4():
    s = line("M360 800 V430 Q360 296 496 296 H548", WHITE, 80)
    s += line("M250 520 H500", WHITE, 80)
    s += circle(548, 296, 52, WHITE) + circle(250, 520, 52, WHITE) + circle(360, 800, 56, EMERALD)
    d, box, base = HA.place("a", 560, 640, 0, baseline=808)
    return svg("night", s + f'<path d="{d}" fill="{EMERALD}" stroke="{EMERALD}" stroke-width="22" stroke-linejoin="round"/>')


# 05 · nœuds « griffonnés » au crayon, sur fond papier
def v5():
    s = line("M452 800 C446 700 458 590 450 470 C444 360 490 296 626 280", INK, 74)
    s += line("M300 514 C390 504 500 524 604 510", INK, 74)
    s += circle(626, 280, 56, INK) + circle(300, 514, 56, INK) + circle(604, 510, 56, INK) + circle(452, 800, 62, GREEN)
    return svg("paper", s)


# 06 · hub : le a au centre d'un petit réseau
def v6():
    R, pts = 296, []
    for k in range(6):
        ang = math.radians(-90 + 60 * k)
        pts.append((512 + R * math.cos(ang), 512 + R * math.sin(ang)))
    s = line("M" + " L".join(f"{x:.1f} {y:.1f}" for x, y in pts) + " Z", EMERALD, 16, .55)
    for x, y in pts:
        s += circle(x, y, 46, EMERALD)
    a, _, _ = ctext(HA, "a", 640, 512, 520, WHITE, 22)
    return svg("night", s + a)


# 07 · f entièrement manuscrit + le point de la marque
def v7():
    size, r, gap = 780, 56, 26
    x0, y0, x1, y1 = HA.bbox("f", size)
    left = 512 - ((x1 - x0) + gap + 2 * r) / 2
    d, box, base = HA.place("f", size, left, 500)
    s = f'<path d="{d}" fill="{WHITE}" stroke="{WHITE}" stroke-width="26" stroke-linejoin="round"/>'
    s += circle(box[2] + gap + r + 10, box[3] - r - 6, r, EMERALD)
    return svg("night", s)


# 08 · fa sur fond vert : f blanc, a nuit
def v8():
    size_f, size_a, ov = 700, 700, 40
    fx0, fy0, fx1, fy1 = FD7.bbox("f", size_f)
    ax0, ay0, ax1, ay1 = HA.bbox("a", size_a)
    left = 512 - ((fx1 - fx0) + (ax1 - ax0) - ov) / 2
    d1, box, base = FD7.place("f", size_f, left, 512)
    d2, abox, _ = HA.place("a", size_a, box[2] - ov, 0, baseline=base)
    return svg("green", f'<path d="{d1}" fill="{WHITE}"/><path d="{d2}" fill="{NIGHT}" stroke="{NIGHT}" stroke-width="20" stroke-linejoin="round"/>')


# 09 · f entouré au marqueur
def v9():
    f, _, _ = ctext(FD7, "f", 620, 500, 520, WHITE)
    loop = ("M722 318 C812 400 822 640 664 786 C530 900 300 850 252 662 C204 474 304 262 500 226 "
            "C600 208 704 240 764 330")
    return svg("night", f + line(loop, EMERALD, 36))


# 10 · diagonale : f en haut à gauche, a en bas à droite
def v10():
    tri = f'<polygon points="0,0 1024,0 0,1024" fill="{DEEP}"/><polygon points="1024,1024 1024,0 0,1024" fill="{EMERALD}"/>'
    f, _, _ = ctext(FD7, "f", 470, 318, 330, WHITE)
    a, _, _ = ctext(HA, "a", 560, 712, 724, WHITE, 18)
    return svg("night", tri + f + a)


ICONS = [
    ("01-noeuds-a", "Nœuds + a", "Le f en nœuds et le a manuscrit côte à côte.", v1),
    ("02-noeuds-relie", "Nœuds → a", "Le nœud vert du bas file vers le a : du nom à l'automatisation.", v2),
    ("03-deux-noeuds", "Deux nœuds", "Un nœud « f » relié à un nœud « a ». Un mini-flux.", v3),
    ("04-f-trait-a", "f au trait + a", "f dessiné au trait avec deux nœuds, a manuscrit.", v4),
    ("05-griffonne", "Griffonné", "Les nœuds au crayon, sur fond papier. Plus artisanal.", v5),
    ("06-hub", "Hub", "Le a au centre d'un petit réseau de six points.", v6),
    ("07-f-manuscrit", "f manuscrit", "Un f entièrement à la main, avec le point vert de la marque.", v7),
    ("08-fa-vert", "fa sur vert", "Le 8 en blanc et nuit sur fond vert.", v8),
    ("09-marqueur", "Marqueur", "Le f entouré au marqueur, comme une note importante.", v9),
    ("10-diagonale", "Diagonale", "f en haut à gauche, a en bas à droite, séparés en diagonale.", v10),
]

html = ['<!doctype html><html lang="fr"><meta charset="utf-8"><style>',
        'body{margin:0;padding:34px;background:#e8ecf2;font:14px/1.4 system-ui,sans-serif;color:#0b1220}h1{font-size:25px;margin:0 0 4px}p.sub{margin:0 0 24px;color:#475569}',
        '.grid{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:16px}',
        '.card{background:#fff;border-radius:18px;padding:16px;box-shadow:0 8px 24px -16px rgba(11,18,32,.4);display:flex;flex-direction:column;gap:10px}',
        '.card h2{margin:0;font-size:16px}.card h2 b{margin-right:6px;color:#0a7d57}.card p{margin:0;color:#475569;font-size:12.5px;min-height:36px}',
        '.big{width:100%;aspect-ratio:1;border-radius:22.4%;display:block;box-shadow:0 10px 24px -12px rgba(11,18,32,.55)}',
        '.sizes{display:flex;align-items:flex-end;gap:12px}.sizes img{border-radius:22.4%;display:block}',
        '</style><h1>Variations autour du 6 et du 8 : 10 icônes</h1>',
        '<p class="sub">Mélanges du « f en nœuds » et du « f + a manuscrit », avec le rendu aux tailles réelles (60, 32, 24 px).</p><div class="grid">']
for i, (slug, name, why, fn) in enumerate(ICONS, 1):
    open(f"{OUT}/variante-{slug}.svg", "w", encoding="utf-8").write(fn())
    html.append(f'<div class="card"><h2><b>{i}</b>{name}</h2><p>{why}</p><img class="big" src="variante-{slug}.svg" alt="">'
                f'<div class="sizes"><img src="variante-{slug}.svg" width="60" height="60" alt=""><img src="variante-{slug}.svg" width="32" height="32" alt=""><img src="variante-{slug}.svg" width="24" height="24" alt=""></div></div>')
html.append('</div></html>')
open(f"{OUT}/planche-variantes.html", "w", encoding="utf-8").write("\n".join(html))
print("ok ->", OUT)
