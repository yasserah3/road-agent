"""Rule-based (no LLM) text -> ModelSpec -> Sculta-Pipe script, with the textures each part gets.

parse(text) reads a sentence (object, sizes, counts, colours, detail); each recipe turns the spec into a script
and the texture rules say which of the program's own textures (ui/agent/paint/pattern.js) each part wears.
"""
import math
import re

# ---------------------------------------------------------------- parsing
NOUNS = {
    "sofa": ["sofa", "couch", "settee"],
    "nesting_tables": ["nesting table", "nesting coffee table", "coffee tables", "coffee table", "side table"],
    "pendant_lamp": ["pendant lamp", "pendant light", "hanging lamp", "pendant"],
    "villa": ["villa", "house", "home", "residence"],
}
COLORS = {
    "white": (0.92, 0.92, 0.9), "black": (0.07, 0.07, 0.08), "grey": (0.45, 0.46, 0.48),
    "gray": (0.45, 0.46, 0.48), "blue": (0.15, 0.3, 0.55), "green": (0.2, 0.42, 0.3),
    "beige": (0.8, 0.72, 0.58), "red": (0.65, 0.15, 0.12), "walnut": (0.32, 0.2, 0.12),
    "oak": (0.7, 0.55, 0.36), "brass": (0.85, 0.65, 0.25), "marble": (0.9, 0.9, 0.88),
    "concrete": (0.6, 0.6, 0.58), "charcoal": (0.17, 0.18, 0.2),
}
METALLIC = {"brass": 1.0}
UNITS = {"m": 1.0, "meter": 1.0, "meters": 1.0, "metre": 1.0, "cm": 0.01, "mm": 0.001}


def parse(text):
    t = text.lower()
    spec = {"text": text, "detail": 1, "colors": [], "dims": {}, "count": None, "extras": []}
    for kind, names in NOUNS.items():
        if any(n in t for n in names):
            spec["kind"] = kind
            break
    else:
        spec["kind"] = None
    for m in re.finditer(r"(\d+(?:\.\d+)?)\s*(m|meters?|metres?|cm|mm)\b\s*(wide|long|tall|high|deep|drop|width|length|height)?", t):
        v = float(m.group(1)) * UNITS[m.group(2)]
        role = {"wide": "w", "width": "w", "long": "w", "length": "w", "tall": "h", "high": "h",
                "height": "h", "deep": "d", "drop": "h"}.get(m.group(3) or "", "w")
        spec["dims"][role] = v
    m = re.search(r"(\d+|two|three|four|five)[- ]?(seater|seats?|storeys?|stories|floors?)", t)
    if m:
        w = {"two": 2, "three": 3, "four": 4, "five": 5}
        spec["count"] = w.get(m.group(1)) or int(m.group(1))
    found = []
    for word in COLORS:
        m = re.search(r"\b" + word + r"\b", t)
        if m:
            found.append((m.start(), word))
    spec["colors"] = [w for _, w in sorted(found)]
    if re.search(r"high detail|detailed|very detailed", t):
        spec["detail"] = 2
    if "low poly" in t or "simple" in t:
        spec["detail"] = 0
    if "pool" in t:
        spec["extras"].append("pool")
    m = re.search(r"under\s*(\d+)\s*k\s*(tris|triangles)", t)
    if m:
        spec["tri_budget"] = int(m.group(1)) * 1000
    return spec


# ---------------------------------------------------------------- script builder
TEX_PHRASES = {"fabric": "grey fabric", "wood": "walnut wood", "metal": "brushed metal",
               "concrete": "concrete", "tiles": "ceramic tiles", "planks": "oak planks"}
# part-name pattern -> (texture key, metres per texture repeat, tint with the part colour?)
TEX_RULES = [
    (r"^(frame|seat_\d|back_\d)$", "fabric", 0.2, True),
    (r"^leg_", "metal", 0.25, True),
    (r"^top_", "wood", 0.4, True),
    (r"^(shade|canopy)$", "metal", 0.2, True),
    (r"^col_\d$", "metal", 0.3, True),
    (r"^(ground_walls|upper_cladding|roof_\w+|planter_\d)$", "concrete", 1.2, True),
    (r"^terrace$", "tiles", 1.2, False),
    (r"^slat_screen$", "planks", 0.6, False),
    (r"^front_door$", "wood", 0.4, False),
]


class S:
    def __init__(self, textured=True):
        self.lines = []
        self.names = set()
        self.tex = {}
        self.textured = textured

    def part(self, name, expr, color, rough=0.5, metal=0.0, alpha=1.0, emissive=None, trans=0.0):
        assert name not in self.names, name
        self.names.add(name)
        extra = ""
        if alpha < 1: extra += f", alpha={alpha}"
        if trans: extra += f", transmission={trans}"
        if emissive: extra += f", emissive=({emissive[0]},{emissive[1]},{emissive[2]})"
        for rx, key, tile, tint in TEX_RULES:
            if self.textured and re.match(rx, name):
                expr += " | unwrap()"
                self.tex[name] = {"key": key, "tile_m": tile, "tint": tint, "color": list(color), "metallic": metal}
                break
        self.lines.append(
            f"{name} = {expr} | mat(\"{name}_m\", color=({color[0]:.3f},{color[1]:.3f},{color[2]:.3f}), "
            f"metallic={metal}, roughness={rough}{extra})")

    def text(self):
        return "\n".join(self.lines) + "\n"


def B(x0, x1, y0, y1, z0, z1):
    return f"box({x1-x0:.4f},{y1-y0:.4f},{z1-z0:.4f}) | move({(x0+x1)/2:.4f},{(y0+y1)/2:.4f},{(z0+z1)/2:.4f})"


def CY(cx, cy, z0, z1, r, segs=32):
    return f"cyl({r:.4f},{z1-z0:.4f},segs={segs}) | move({cx:.4f},{cy:.4f},{(z0+z1)/2:.4f})"


def TAPER(cx, cy, z0, z1, r0, r1, segs=24):
    return f"revolve([(0,{z0:.4f}),({r0:.4f},{z0:.4f}),({r1:.4f},{z1:.4f}),(0,{z1:.4f})],{segs}) | move({cx:.4f},{cy:.4f},0)"


def col(spec, idx, default):
    cs = spec["colors"]
    name = cs[idx] if idx < len(cs) else default
    return name, COLORS[name]


# ---------------------------------------------------------------- recipes
def sofa(spec):
    s = S()
    seats = spec["count"] or 3
    W = spec["dims"].get("w", 0.7 * seats + 0.4)
    D = spec["dims"].get("d", 0.95)
    arm = 0.16
    fab_name, fab = col(spec, 0, "grey")
    leg_h, base_t = 0.16, 0.22
    z_base0, z_base1 = leg_h, leg_h + base_t
    seat_t, arm_top = 0.18, z_base1 + 0.22
    back_t = 0.12
    x0, x1, y0, y1 = -W / 2, W / 2, -D / 2, D / 2
    r = 0.025 if spec["detail"] else 0.0
    bev = " | bevel(all,0.02,2)" if spec["detail"] else ""
    frame = f"union([{B(x0,x1,y0,y1,z_base0,z_base1)}, {B(x0,x0+arm,y0,y1,z_base1-0.001,arm_top)}, {B(x1-arm,x1,y0,y1,z_base1-0.001,arm_top)}, {B(x0+arm,x1-arm,y1-back_t,y1,z_base1-0.001,z_base1+0.5)}])"
    s.part("frame", frame + bev, tuple(c * 0.85 for c in fab), rough=0.85)
    inner0, inner1 = x0 + arm, x1 - arm
    cw = (inner1 - inner0) / seats
    back_c = 0.2
    for i in range(seats):
        a, b = inner0 + i * cw + 0.004, inner0 + (i + 1) * cw - 0.004
        cb = f" | bevel(all,{0.045 if spec['detail'] else 0.02},3)"
        s.part(f"seat_{i+1}", B(a, b, y0, y1 - back_t - back_c, z_base1, z_base1 + seat_t) + cb, fab, rough=0.9)
        s.part(f"back_{i+1}", B(a, b, y1 - back_t - back_c, y1 - back_t, z_base1 + seat_t, z_base1 + 0.52) + cb, fab, rough=0.9)
    # tapered metal legs (each its own part)
    lx, ly = W / 2 - 0.12, D / 2 - 0.12
    bname, bcol = col(spec, 1, "black")
    for n, (x, y) in enumerate([(-lx, -ly), (-lx, ly), (lx, -ly), (lx, ly)], 1):
        s.part(f"leg_{n}", TAPER(x, y, 0, leg_h, 0.018, 0.03), bcol, rough=0.35, metal=0.9)
    return s


def nesting_tables(spec):
    s = S()
    n1, c1 = col(spec, 0, "walnut")
    n2, c2 = col(spec, 1, "black")
    sizes = [(0.46, 0.46), (0.34, 0.34)]
    top_t = 0.03
    for i, ((r, h), colr, nm) in enumerate(zip(sizes, [c1, c2], [n1, n2]), 1):
        ox, oy = (0.0, 0.0) if i == 1 else (0.0, -0.34)
        bev = " | bevel(top_rim,0.008,2)" if spec["detail"] else ""
        s.part(f"top_{i}", CY(ox, oy, h - top_t, h, r, 64) + bev, colr, rough=0.45)
        # three splayed-look tapered legs under the top, flush at underside
        for k in range(3):
            a = math.radians(90 + k * 120)
            lx, ly = ox + (r - 0.07) * math.cos(a), oy + (r - 0.07) * math.sin(a)
            s.part(f"leg_{i}_{k+1}", TAPER(lx, ly, 0, h - top_t, 0.012, 0.02), (0.1, 0.1, 0.11), rough=0.3, metal=0.9)
    return s


def pendant_lamp(spec):
    s = S()
    R = spec["dims"].get("w", 0.6) / 2
    drop = spec["dims"].get("h", 1.2)
    cname, ccol = col(spec, 0, "brass")
    met = METALLIC.get(cname, 0.0)
    pts_o, pts_i = [], []
    steps = 14 if spec["detail"] else 8
    th = 0.012
    # dome: outer quarter-sphere-ish profile from the crown down to the rim
    for k in range(steps + 1):
        a = (math.pi / 2) * k / steps          # 0 = crown, pi/2 = rim
        pts_o.append((R * math.sin(a), R * 0.9 * math.cos(a)))
        pts_i.append(((R - th) * math.sin(a), (R - th) * 0.9 * math.cos(a)))
    prof = pts_o + list(reversed(pts_i))
    z_rim = drop
    z_crown = z_rim + R * 0.9
    prof = [(round(r, 4), round(z + z_rim - 0.0, 4)) for r, z in [(r, z - 0) for r, z in prof]]
    prof = [(r, z) for r, z in prof]
    s.part("shade", f"revolve({prof}, 48)".replace("'", ""), ccol, rough=0.25, metal=max(met, 0.8))
    s.part("bulb", f"sphere(0.055, segs=24, rings=12) | move(0,0,{z_rim + 0.02})", (1.0, 0.9, 0.7), rough=0.2, emissive=(1.0, 0.8, 0.45))
    ceil = drop + R * 0.9 + 0.55
    s.part("cord", CY(0, 0, z_crown, ceil, 0.007, 12), (0.05, 0.05, 0.05), rough=0.6)
    s.part("canopy", CY(0, 0, ceil, ceil + 0.03, 0.05, 32), ccol, rough=0.3, metal=max(met, 0.6))
    s.lines.append("")
    return s


def villa(spec):
    s = S()
    n_floor = spec["count"] or 2
    cl_name, cl = col(spec, 0, "white")
    dk_name, dk = col(spec, 1, "charcoal")
    if "concrete" in spec["colors"]:
        cl = COLORS["concrete"]
    gl = (0.45, 0.62, 0.72)
    X0, X1, Y0, Y1, H = -5.0, 5.0, -3.5, 3.5, 3.0
    det = spec["detail"]
    # ground floor volume with recessed window band + door (cut), glass/door flush in recesses
    rec = 0.25
    cuts = [B(-4.2, 1.2, Y0 - 0.01, Y0 + rec, 0.35, 2.7),        # big glazing
            B(2.0, 3.2, Y0 - 0.01, Y0 + rec, 0.0, 2.4)]          # entrance
    ground = f"{B(X0,X1,Y0,Y1,0,H)}"
    for c in cuts:
        ground += f" | cut({c.split(' | ')[0]}, at=({c.split('move(')[1].rstrip(')')}))"
    s.part("ground_walls", ground, cl, rough=0.8)
    s.part("glazing_ground", B(-4.2, 1.2, Y0, Y0 + rec, 0.35, 2.7), gl, rough=0.05, alpha=0.35, trans=0.6)
    s.part("front_door", B(2.0, 3.2, Y0, Y0 + rec, 0.0, 2.4), COLORS["walnut"], rough=0.5)
    # cantilevered upper volume (flush on ground top, overhangs front-right by 2 m)
    ux0, ux1, uy0, uy1 = -2.0, 7.0, -3.0, 3.0
    uz0 = H
    uz1 = H + 3.0 * (1 if n_floor >= 2 else 0.0001)
    if n_floor >= 2:
        up = B(ux0, ux1, uy0, uy1, uz0, uz1)
        up += f" | cut({B(-0.5,4.5,uy0-0.01,uy0+0.2,uz0+0.5,uz1-0.5).split(' | ')[0]}, at=({B(-0.5,4.5,uy0-0.01,uy0+0.2,uz0+0.5,uz1-0.5).split('move(')[1].rstrip(')')}))"
        s.part("upper_cladding", up, dk, rough=0.6)
        s.part("glazing_upper", B(-0.5, 4.5, uy0, uy0 + 0.19, uz0 + 0.5, uz1 - 0.5) if False else B(-0.5, 4.5, uy0 - 0.01, uy0 + 0.2, uz0 + 0.5, uz1 - 0.5), gl, rough=0.05, alpha=0.35, trans=0.6)
        # slim steel columns holding the overhang
        for j, y in enumerate([-2.6, 2.6], 1):
            s.part(f"col_{j}", CY(6.7, y, 0, H, 0.09, 24), (0.1, 0.1, 0.11), rough=0.35, metal=0.9)
        roof_z = uz1
        s.part("roof_upper", B(ux0 - 0.4, ux1 + 0.4, uy0 - 0.4, uy1 + 0.4, roof_z, roof_z + 0.25), (0.78, 0.78, 0.76), rough=0.7)
        # vertical timber slats screening the side of the upper volume, joined by rails
        if det:
            slats = [B(ux1, ux1 + 0.06, -2.9 + 0.2 * i, -2.9 + 0.2 * i + 0.1, uz0 + 0.2, uz1 - 0.2) for i in range(29)]
            rails = [B(ux1, ux1 + 0.06, -2.9, 2.9, uz0 + 0.2, uz0 + 0.3), B(ux1, ux1 + 0.06, -2.9, 2.9, uz1 - 0.3, uz1 - 0.2)]
            s.part("slat_screen", "union([" + ", ".join(slats + rails) + "])", COLORS["oak"], rough=0.55)
    # ground roof (over the part not covered by upper volume)
    s.part("roof_ground", B(X0 - 0.3, ux0, Y0 - 0.3, Y1 + 0.3, H, H + 0.25), (0.78, 0.78, 0.76), rough=0.7)
    # terrace + pool
    tz0, tz1 = -0.4, 0.0
    terrace_x0, terrace_x1, terrace_y0, terrace_y1 = -8.0, 8.0, -10.0, Y0
    terr = B(terrace_x0, terrace_x1, terrace_y0, terrace_y1, tz0, tz1)
    if "pool" in spec["extras"]:
        px0, px1, py0, py1 = -4.0, 3.5, -8.5, -5.0
        pc = B(px0, px1, py0, py1, tz1 - 0.3, tz1 + 0.01)
        terr += f" | cut({pc.split(' | ')[0]}, at=({pc.split('move(')[1].rstrip(')')}))"
        s.part("water", B(px0, px1, py0, py1, tz1 - 0.3, tz1 - 0.05), (0.2, 0.55, 0.7), rough=0.05, alpha=0.6, trans=0.4)
    s.part("terrace", terr, (0.7, 0.68, 0.64), rough=0.9)
    # planters if detailed
    if det:
        for i, x in enumerate([-6.5, 6.5], 1):
            s.part(f"planter_{i}", B(x - 0.6, x + 0.6, -4.5, -3.5 - 0.0, 0.0, 0.6), (0.22, 0.22, 0.22), rough=0.7)
    return s


RECIPES = {"sofa": sofa, "nesting_tables": nesting_tables, "pendant_lamp": pendant_lamp, "villa": villa}




RECIPES = {"sofa": sofa, "nesting_tables": nesting_tables, "pendant_lamp": pendant_lamp, "villa": villa}
RECIPE_NAMES = {"sofa": "sofa", "nesting_tables": "nesting coffee tables", "pendant_lamp": "pendant lamp", "villa": "modern villa"}


def known_objects():
    """What the built-in agent can build: [{kind, name, words}] (for the settings window and for “what can you build?”)."""
    return [{"kind": k, "name": RECIPE_NAMES[k], "words": NOUNS[k]} for k in RECIPES]


def build_script(text):
    """sentence -> (spec, script, {part: texture}) ; spec['kind'] is None when no recipe fits."""
    spec = parse(text)
    if not spec["kind"]:
        return spec, "", {}
    s = RECIPES[spec["kind"]](spec)
    return spec, s.text(), s.tex
