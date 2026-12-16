"""Texte -> tracés SVG (outlines), pour des logos qui ne dépendent d'aucune police installée.

Usage :
    from outline import Face
    f = Face("fonts/funnel-display.woff2", axes={"wght": 600})   # police variable : on fige l'axe
    d, largeur = f.path("fischer", size=100, x=20, y=118, tracking=-0.055)
    # d = attribut `d` d'un <path>, largeur = avance totale en px (pour placer l'élément suivant)

Limites : pas de crénage (GPOS) ni de ligatures. Compenser avec `tracking` (en em)
et corriger à l'œil les paires gênantes avec `kern={"ri": -0.02}` (en em).
"""
from fontTools.ttLib import TTFont
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.pens.boundsPen import BoundsPen


class Face:
    def __init__(self, path, axes=None):
        font = TTFont(path)
        if axes and "fvar" in font:
            from fontTools.varLib import instancer
            font = instancer.instantiateVariableFont(font, axes, inplace=False)
        self.font = font
        self.upem = font["head"].unitsPerEm
        self.cmap = font.getBestCmap()
        self.gs = font.getGlyphSet()
        self.hmtx = font["hmtx"]

    def path(self, text, size, x=0.0, y=0.0, tracking=0.0, kern=None):
        """Retourne (d, largeur). (x, y) = début de la ligne de base."""
        k = size / self.upem
        cx = x
        parts = []
        kern = kern or {}
        for i, ch in enumerate(text):
            name = self.cmap.get(ord(ch))
            if name is None:
                raise ValueError(f"Glyphe absent : {ch!r}")
            pen = SVGPathPen(self.gs)
            self.gs[name].draw(TransformPen(pen, (k, 0, 0, -k, cx, y)))
            parts.append(pen.getCommands())
            adv = self.hmtx[name][0] * k + tracking * size
            if i + 1 < len(text):
                adv += kern.get(ch + text[i + 1], 0.0) * size
            cx += adv
        return " ".join(p for p in parts if p), cx - x

    def metrics(self, size):
        """(hauteur d'x, hauteur de capitale) en px, pour aligner les éléments graphiques."""
        os2 = self.font["OS/2"]
        k = size / self.upem
        return getattr(os2, "sxHeight", 0) * k, getattr(os2, "sCapHeight", 0) * k

    def bbox(self, text, size, tracking=0.0):
        """Boîte englobante réelle de l'encre (x0, y0, x1, y1), origine = début de la ligne de base,
        y négatif au-dessus de la ligne de base (repère SVG)."""
        k = size / self.upem
        cx, xs, ys = 0.0, [], []
        for ch in text:
            name = self.cmap[ord(ch)]
            bp = BoundsPen(self.gs)
            self.gs[name].draw(bp)
            if bp.bounds:
                x0, y0, x1, y1 = bp.bounds
                xs += [cx + x0 * k, cx + x1 * k]
                ys += [-y1 * k, -y0 * k]
            cx += self.hmtx[name][0] * k + tracking * size
        return min(xs), min(ys), max(xs), max(ys)

    def place(self, text, size, left, cy, tracking=0.0, baseline=None):
        """Place le texte pour que son encre commence à `left` et soit centrée verticalement sur `cy`
        (ou sur une ligne de base imposée). Retourne (d, (gauche, haut, droite, bas), ligne_de_base)."""
        x0, y0, x1, y1 = self.bbox(text, size, tracking)
        base = baseline if baseline is not None else cy - (y0 + y1) / 2
        d, _ = self.path(text, size, left - x0, base, tracking)
        return d, (left, base + y0, left + (x1 - x0), base + y1), base
