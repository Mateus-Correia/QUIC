"""Gera a marca Click (SVG + PNGs para o Expo) a partir de uma geometria única.

Uso:  python brand/gerar_marca.py
Requer: Pillow (pip install --user pillow)

Geometria do símbolo (caixa 100x100):
  - Arco de rota: círculo centro (50,50), raio 30, traço 14, pontas arredondadas.
    Cobre 270° (de 0° = 3h até 270° = 12h, sentido horário); o quarto superior
    direito fica aberto.
  - Ponto de encaixe: círculo raio 9 no meio da abertura (ângulo -45°, ~ (71.2, 28.8)).
"""
import math
import os

from PIL import Image, ImageDraw

AQUI = os.path.dirname(os.path.abspath(__file__))

PRIMARY = "#0B6E5E"
ACCENT = "#FFC15E"
WHITE = "#FFFFFF"
TEXT = "#1C2321"

CX, CY, R, STROKE = 50.0, 50.0, 30.0, 14.0
ARC_START, ARC_END = 0.0, 270.0  # graus, sentido horário a partir das 3h (y para baixo)
DOT_ANGLE, DOT_R = -45.0, 9.0


def pt(cx, cy, r, ang):
    a = math.radians(ang)
    return cx + r * math.cos(a), cy + r * math.sin(a)


# ---------------------------------------------------------------- SVG
def svg_symbol_elems(arc_color, dot_color, dx=0.0, dy=0.0, s=1.0):
    x1, y1 = pt(CX, CY, R, ARC_START)
    x2, y2 = pt(CX, CY, R, ARC_END)
    dxp, dyp = pt(CX, CY, R, DOT_ANGLE)
    f = lambda v: f"{v:.2f}".rstrip("0").rstrip(".")
    g_open = f'<g transform="translate({f(dx)} {f(dy)}) scale({f(s)})">' if (dx or dy or s != 1) else "<g>"
    return (
        f"{g_open}"
        f'<path d="M {f(x1)} {f(y1)} A {f(R)} {f(R)} 0 1 1 {f(x2)} {f(y2)}" fill="none" '
        f'stroke="{arc_color}" stroke-width="{f(STROKE)}" stroke-linecap="round"/>'
        f'<circle cx="{f(dxp)}" cy="{f(dyp)}" r="{f(DOT_R)}" fill="{dot_color}"/>'
        f"</g>"
    )


def svg_wordmark(x0, color, dot_color):
    """Palavra 'click' desenhada com traços geométricos (sem dependência de fonte)."""
    sw = 9.0
    base, xh, asc = 78.0, 40.0, 18.0
    top = base - xh
    elems = []

    def c_letter(cx):
        cy, r = base - xh / 2, xh / 2 - sw / 2 + 2  # raio do traço
        a1, a2 = 45.0, 315.0  # abertura à direita (±45°)
        p1 = pt(cx, cy, r, a1)
        p2 = pt(cx, cy, r, a2)
        elems.append(
            f'<path d="M {p1[0]:.2f} {p1[1]:.2f} A {r:.2f} {r:.2f} 0 1 1 {p2[0]:.2f} {p2[1]:.2f}" '
            f'fill="none" stroke="{color}" stroke-width="{sw}" stroke-linecap="round"/>'
        )
        return cx + r + sw / 2

    def line(xa, ya, xb, yb):
        elems.append(
            f'<line x1="{xa:.2f}" y1="{ya:.2f}" x2="{xb:.2f}" y2="{yb:.2f}" '
            f'stroke="{color}" stroke-width="{sw}" stroke-linecap="round"/>'
        )

    gap = 13.0
    r_c = xh / 2 - sw / 2 + 2
    x = x0
    # c
    right = c_letter(x + r_c + sw / 2)
    x = right + gap
    # l
    lx = x + sw / 2
    line(lx, asc + sw / 2, lx, base - sw / 2)
    x = lx + sw / 2 + gap
    # i (pingo no acento da marca, ecoando o ponto de encaixe)
    ix = x + sw / 2
    line(ix, top + sw / 2 + 4, ix, base - sw / 2)
    elems.append(f'<circle cx="{ix:.2f}" cy="{asc + 6:.2f}" r="6.5" fill="{dot_color}"/>')
    x = ix + sw / 2 + gap
    # c
    right = c_letter(x + r_c + sw / 2)
    x = right + gap
    # k
    kx = x + sw / 2
    line(kx, asc + sw / 2, kx, base - sw / 2)
    line(kx + 25, top + sw / 2, kx + 2, top + 24)
    line(kx + 11, top + 17, kx + 26, base - sw / 2)
    end = kx + 26 + sw / 2
    return "".join(elems), end


def write_svgs():
    sym = (
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="100" height="100" '
        'role="img" aria-label="Click">'
        + svg_symbol_elems(PRIMARY, ACCENT)
        + "</svg>\n"
    )
    with open(os.path.join(AQUI, "symbol.svg"), "w", encoding="utf-8") as fh:
        fh.write(sym)

    word, end = svg_wordmark(118.0, TEXT, PRIMARY)
    w = math.ceil(end + 6)
    logo = (
        f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} 100" width="{w * 2}" height="200" '
        'role="img" aria-label="Click">'
        + svg_symbol_elems(PRIMARY, ACCENT)
        + word
        + "</svg>\n"
    )
    with open(os.path.join(AQUI, "logo.svg"), "w", encoding="utf-8") as fh:
        fh.write(logo)


# ---------------------------------------------------------------- PNG
SS = 4  # supersampling


def draw_symbol(img, box_px, origin, arc_color, dot_color):
    """Desenha o símbolo (caixa 100x100) escalado para box_px, com canto sup. esq. em origin."""
    d = ImageDraw.Draw(img)
    k = box_px / 100.0
    ox, oy = origin
    cx, cy, r, sw = ox + CX * k, oy + CY * k, R * k, STROKE * k
    bbox = [cx - r - sw / 2, cy - r - sw / 2, cx + r + sw / 2, cy + r + sw / 2]
    d.arc(bbox, start=ARC_START, end=ARC_END, fill=arc_color, width=round(sw))
    # pontas arredondadas
    for ang in (ARC_START, ARC_END):
        px, py = pt(cx, cy, r, ang)
        d.ellipse([px - sw / 2, py - sw / 2, px + sw / 2, py + sw / 2], fill=arc_color)
    px, py = pt(cx, cy, r, DOT_ANGLE)
    dr = DOT_R * k
    d.ellipse([px - dr, py - dr, px + dr, py + dr], fill=dot_color)


def render(size, bg, symbol_px, arc_color, dot_color, name):
    big = size * SS
    img = Image.new("RGBA", (big, big), bg)
    sp = symbol_px * SS
    off = (big - sp) / 2
    draw_symbol(img, sp, (off, off), arc_color, dot_color)
    img = img.resize((size, size), Image.LANCZOS)
    if bg[3] == 255:
        img = img.convert("RGB")
    img.save(os.path.join(AQUI, name))
    return img.size


def hex_rgba(h, a=255):
    h = h.lstrip("#")
    return (int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16), a)


def write_pngs():
    solid = hex_rgba(PRIMARY)
    clear = (0, 0, 0, 0)
    # O símbolo ocupa ~79% da sua caixa (arco 74 + folga do ponto); por isso a caixa é um pouco maior.
    out = {}
    # icon.png: fundo sólido, símbolo ~62% da arte
    out["icon.png"] = render(1024, solid, 780, WHITE, ACCENT, "icon.png")
    # adaptive-icon.png: transparente, dentro da área segura de 66% (676 px). Caixa 640 -> desenho ~500 px.
    out["adaptive-icon.png"] = render(1024, clear, 640, WHITE, ACCENT, "adaptive-icon.png")
    # splash-icon.png: transparente, símbolo ~512 px (fundo do splash = bg claro)
    out["splash-icon.png"] = render(512, clear, 640, PRIMARY, ACCENT, "splash-icon.png")
    # favicon.png: 48x48, fundo sólido
    out["favicon.png"] = render(48, solid, 54, WHITE, ACCENT, "favicon.png")
    return out


if __name__ == "__main__":
    write_svgs()
    for k, v in write_pngs().items():
        print(k, v)
