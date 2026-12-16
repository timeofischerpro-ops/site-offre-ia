"""Duel de deux icônes retenues, chacune en version actuelle (a) et renforcée pour le petit format (b).

    python3 make_6_vs_8.py <dossier_site_avec_fonts/> <dossier_sortie>
Planche : grande icône + tailles réelles + aperçu sur un écran d'accueil.
"""
import os, sys
sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "..", "scripts"))
from outline import Face

SITE, OUT = sys.argv[1], sys.argv[2]
os.makedirs(OUT, exist_ok=True)
FD7 = Face(f"{SITE}/fonts/funnel-display.woff2", {"wght": 700})
HA = Face(f"{SITE}/fonts/caveat-600.woff2")
NIGHT, DEEP, GREEN, EMERALD, WHITE = "#070b16", "#111c38", "#0a7d57", "#10b981", "#ffffff"
BG = '<linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#111c38"/><stop offset="1" stop-color="#070b16"/></linearGradient>'


def svg(body):
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024" width="1024" height="1024" role="img" aria-label="fischer automate">'
            f'<defs>{BG}</defs><rect width="1024" height="1024" fill="url(#bg)"/>{body}</svg>')


def circle(cx, cy, r, fill):
    return f'<circle cx="{cx:.1f}" cy="{cy:.1f}" r="{r:.1f}" fill="{fill}"/>'


def nodes(sc, sw, rn):
    """Le « f » en nœuds. sc = échelle, sw = épaisseur du trait (unités d'origine), rn = rayon des nœuds."""
    ex0, ex1 = 16 - rn, 96 + rn
    ey0, ey1 = 24 - rn, 130 + rn * 1.08
    x0 = 512 - (ex0 + ex1) / 2 * sc
    y0 = 512 - (ey0 + ey1) / 2 * sc
    P = lambda px, py: (x0 + px * sc, y0 + py * sc)
    a, h1, h2, b, l, r_ = P(46, 130), P(46, 56), P(46, 24), P(96, 24), P(16, 80), P(84, 80)
    s = (f'<g fill="none" stroke="{WHITE}" stroke-width="{sw*sc:.1f}" stroke-linecap="round" stroke-linejoin="round">'
         f'<path d="M{a[0]:.1f} {a[1]:.1f} V{h1[1]:.1f} Q{h2[0]:.1f} {h2[1]:.1f} {b[0]:.1f} {b[1]:.1f}"/>'
         f'<path d="M{l[0]:.1f} {l[1]:.1f} H{r_[0]:.1f}"/></g>')
    for q in (b, l, r_):
        s += circle(q[0], q[1], rn * sc, WHITE)
    s += circle(a[0], a[1], rn * sc * 1.08, EMERALD)
    return s


def fa(f_size, a_size, overlap, thicken):
    """« f » Funnel + « a » manuscrit épaissi par un contour de la même couleur."""
    ax0, ay0, ax1, ay1 = HA.bbox("a", a_size)
    fx0, fy0, fx1, fy1 = FD7.bbox("f", f_size)
    total = (fx1 - fx0) + (ax1 - ax0) - overlap
    left = 512 - total / 2
    d1, box1, base = FD7.place("f", f_size, left, 512)
    d2, box2, _ = HA.place("a", a_size, box1[2] - overlap, 0, baseline=base)
    return (f'<path d="{d1}" fill="{WHITE}"/>'
            f'<path d="{d2}" fill="{EMERALD}" stroke="{EMERALD}" stroke-width="{thicken}" stroke-linejoin="round"/>')


ICONS = [
    ("6a-noeuds-actuel", "6 · Nœuds", "version actuelle", svg(nodes(4.3, 9, 11.5))),
    ("6b-noeuds-renforce", "6 · Nœuds", "renforcé : trait épais, symbole plus grand", svg(nodes(4.5, 12.5, 15.5))),
    ("8a-fa-actuel", "8 · fa manuscrit", "version actuelle", svg(fa(640, 640, 26, 0))),
    ("8b-fa-renforce", "8 · fa manuscrit", "renforcé : f plus grand, a plus gras", svg(fa(720, 720, 44, 22))),
]

html = ['<!doctype html><html lang="fr"><meta charset="utf-8"><style>',
        'body{margin:0;padding:30px;background:#e8ecf2;font:14px/1.4 system-ui,sans-serif;color:#0b1220}h1{margin:0 0 4px;font-size:24px}p.sub{margin:0 0 20px;color:#475569}',
        '.grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:16px}.card{background:#fff;border-radius:18px;padding:16px;display:flex;flex-direction:column;gap:10px;box-shadow:0 8px 24px -16px rgba(11,18,32,.4)}',
        '.card h2{margin:0;font-size:16px}.card p{margin:0;color:#475569;font-size:12.5px;min-height:18px}',
        '.big{width:100%;aspect-ratio:1;border-radius:22.4%;display:block;box-shadow:0 10px 24px -12px rgba(11,18,32,.55)}',
        '.sizes{display:flex;align-items:flex-end;gap:12px}.sizes img{border-radius:22.4%;display:block}',
        '.wall{border-radius:16px;padding:16px 12px;background:linear-gradient(160deg,#3b4f86,#7a5aa6 60%,#d98a8a);display:flex;gap:14px;justify-content:center}',
        '.app{display:flex;flex-direction:column;align-items:center;gap:5px;color:#fff;font-size:10.5px}.app i{display:block;width:54px;height:54px;border-radius:22.4%;background:rgba(255,255,255,.28)}.app img{width:54px;height:54px;border-radius:22.4%;display:block}',
        '</style><h1>Entre le 6 et le 8</h1><p class="sub">Chaque icône : version actuelle et version renforcée pour le petit format. Sous chacune : tailles réelles (60, 32, 24 px) puis écran d\'accueil.</p><div class="grid">']
for slug, name, why, content in ICONS:
    open(f"{OUT}/icone-{slug}.svg", "w", encoding="utf-8").write(content)
    html.append(f'<div class="card"><h2>{name}</h2><p>{why}</p><img class="big" src="icone-{slug}.svg" alt="">'
                f'<div class="sizes"><img src="icone-{slug}.svg" width="60" height="60" alt=""><img src="icone-{slug}.svg" width="32" height="32" alt=""><img src="icone-{slug}.svg" width="24" height="24" alt=""></div>'
                f'<div class="wall"><div class="app"><i></i>Agenda</div><div class="app"><img src="icone-{slug}.svg" alt="">automate</div><div class="app"><i></i>Notes</div></div></div>')
html.append('</div></html>')
open(f"{OUT}/planche-6-vs-8.html", "w", encoding="utf-8").write("\n".join(html))
print("ok")
