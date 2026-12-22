"""Rule-based (no LLM) text -> ModelSpec -> Sculta-Pipe script, with the textures each part gets.

parse(text) reads a sentence (object, sizes, counts, colours, finishes, detail); each recipe turns
the spec into a script and the texture rules say which of the program's own textures
(ui/agent/paint/pattern.js) each part wears.
"""
import math
import re

# ---------------------------------------------------------------- parsing
# Specific multi-word furniture first so shorter generic nouns never hijack them
NOUNS = {
    "sectional_sofa": ["sectional sofa", "sectional", "l-shaped sofa", "l shaped sofa", "corner sofa", "l-shape sofa", "chaise sofa"],
    "daybed": ["daybed", "day bed", "chaise lounge", "chaise longue", "lounger"],
    "sofa": ["sofa", "couch", "settee", "loveseat", "love seat"],
    "office_chair": ["office chair", "desk chair", "gaming chair", "swivel chair", "task chair", "ergonomic chair", "computer chair"],
    "rocking_chair": ["rocking chair", "rocker"],
    "armchair": ["armchair", "arm chair", "lounge chair", "club chair", "accent chair", "recliner", "wing chair", "easy chair"],
    "chair": ["chair", "dining chair", "side chair", "kitchen chair", "folding chair", "patio chair"],
    "bar_stool": ["bar stool", "barstool", "counter stool", "high stool"],
    "shoe_rack": ["shoe rack", "shoe bench", "shoe cabinet", "shoe organizer", "shoe organiser"],
    "coat_rack": ["coat rack", "coat stand", "coat tree", "hall tree", "hat stand"],
    "stool": ["stool", "footstool", "ottoman", "pouf", "pouffe", "step stool"],
    "bench": ["bench", "park bench", "entry bench", "garden bench", "dining bench", "window bench"],
    "floor_lamp": ["floor lamp", "standing lamp", "standard lamp", "arc lamp"],
    "table_lamp": ["table lamp", "desk lamp", "bedside lamp", "night lamp", "reading lamp"],
    "pendant_lamp": ["pendant lamp", "pendant light", "hanging lamp", "chandelier", "ceiling lamp", "ceiling light", "pendant"],
    "nesting_tables": ["nesting table", "nesting coffee table", "nesting tables"],
    "coffee_table": ["coffee table", "low table", "center table", "centre table"],
    "nightstand": ["nightstand", "bedside table", "bedside cabinet", "end table", "side table"],
    "round_table": ["round table", "round dining table", "bistro table", "pedestal table", "cafe table", "café table"],
    "console_table": ["console table", "hallway table", "sofa table", "entryway table", "entry table", "foyer table"],
    "sink": ["bathroom sink", "vanity sink", "washbasin", "wash basin", "sink", "basin"],
    "vanity": ["vanity", "dressing table", "makeup table", "makeup desk"],
    "kitchen_island": ["kitchen island", "breakfast bar", "kitchen counter", "kitchen bar", "bar counter"],
    "desk": ["desk", "writing desk", "office desk", "work desk", "study desk", "computer desk", "standing desk"],
    "dining_table": ["dining table", "kitchen table", "conference table", "meeting table", "work table", "picnic table", "table"],
    "bunk_bed": ["bunk bed", "double decker bed", "loft bed"],
    "canopy_bed": ["canopy bed", "four poster bed", "four-poster bed"],
    "bed": ["bed", "double bed", "queen bed", "king bed", "single bed", "twin bed", "platform bed"],
    "tv_stand": ["tv stand", "tv unit", "tv cabinet", "media console", "entertainment center", "entertainment centre", "entertainment unit", "media unit"],
    "display_cabinet": ["display cabinet", "glass cabinet", "curio cabinet", "vitrine", "china cabinet", "showcase"],
    "wardrobe": ["wardrobe", "armoire", "closet", "cupboard", "locker"],
    "dresser": ["dresser", "chest of drawers", "drawer unit", "tallboy", "bureau", "commode"],
    "cabinet": ["cabinet", "sideboard", "credenza", "buffet", "storage cabinet", "kitchen cabinet", "file cabinet", "filing cabinet"],
    "floating_shelf": ["floating shelf", "floating shelves", "wall shelf", "wall shelves"],
    "bookshelf": ["bookshelf", "bookcase", "shelf", "shelves", "shelving", "etagere", "rack"],
    "mirror": ["full length mirror", "floor mirror", "wall mirror", "standing mirror", "mirror"],
    "planter": ["potted plant", "indoor plant", "plant pot", "flower pot", "planter", "vase"],
    "rug": ["area rug", "carpet", "rug", "runner rug", "mat"],
    "bathtub": ["bathtub", "bath tub", "freestanding tub", "soaking tub", "bath"],
    "villa": ["villa", "house", "home", "residence"],
}

RECIPE_NAMES = {
    "sectional_sofa": "sectional sofa",
    "daybed": "daybed",
    "sofa": "sofa",
    "office_chair": "office chair",
    "rocking_chair": "rocking chair",
    "armchair": "armchair",
    "chair": "chair",
    "bar_stool": "bar stool",
    "shoe_rack": "shoe rack",
    "coat_rack": "coat rack",
    "stool": "stool",
    "bench": "bench",
    "floor_lamp": "floor lamp",
    "table_lamp": "table lamp",
    "pendant_lamp": "pendant lamp",
    "nesting_tables": "nesting coffee tables",
    "coffee_table": "coffee table",
    "nightstand": "nightstand",
    "round_table": "round table",
    "console_table": "console table",
    "sink": "vanity sink",
    "vanity": "vanity desk",
    "kitchen_island": "kitchen island",
    "desk": "desk",
    "dining_table": "dining table",
    "bunk_bed": "bunk bed",
    "canopy_bed": "canopy bed",
    "bed": "bed",
    "tv_stand": "TV stand",
    "display_cabinet": "display cabinet",
    "wardrobe": "wardrobe",
    "dresser": "dresser",
    "cabinet": "cabinet",
    "floating_shelf": "floating shelf",
    "bookshelf": "bookshelf",
    "mirror": "mirror",
    "planter": "planter",
    "rug": "area rug",
    "bathtub": "bathtub",
    "villa": "modern villa",
}

COLORS = {
    "white": (0.92, 0.92, 0.9),
    "ivory": (0.94, 0.91, 0.84),
    "cream": (0.92, 0.88, 0.78),
    "black": (0.07, 0.07, 0.08),
    "grey": (0.45, 0.46, 0.48),
    "gray": (0.45, 0.46, 0.48),
    "charcoal": (0.17, 0.18, 0.2),
    "blue": (0.15, 0.3, 0.55),
    "navy": (0.08, 0.14, 0.3),
    "teal": (0.1, 0.42, 0.45),
    "green": (0.2, 0.42, 0.3),
    "beige": (0.8, 0.72, 0.58),
    "tan": (0.72, 0.58, 0.42),
    "brown": (0.36, 0.22, 0.12),
    "red": (0.65, 0.15, 0.12),
    "orange": (0.8, 0.38, 0.12),
    "yellow": (0.88, 0.74, 0.18),
    "pink": (0.82, 0.5, 0.58),
    "purple": (0.36, 0.2, 0.48),
    "walnut": (0.32, 0.2, 0.12),
    "espresso": (0.18, 0.11, 0.07),
    "mahogany": (0.34, 0.12, 0.09),
    "oak": (0.7, 0.55, 0.36),
    "brass": (0.85, 0.65, 0.25),
    "gold": (0.88, 0.7, 0.24),
    "silver": (0.78, 0.8, 0.82),
    "chrome": (0.85, 0.87, 0.9),
    "steel": (0.56, 0.59, 0.62),
    "iron": (0.18, 0.19, 0.21),
    "marble": (0.9, 0.9, 0.88),
    "concrete": (0.6, 0.6, 0.58),
}

METALLIC = {
    "brass": 1.0,
    "gold": 1.0,
    "silver": 1.0,
    "chrome": 1.0,
    "steel": 0.9,
    "iron": 0.85,
}

FINISHES = {
    "silk": {"rough": 0.24, "metal": 0.12},
    "satin": {"rough": 0.28, "metal": 0.08},
    "velvet": {"rough": 0.95, "metal": 0.0},
    "leather": {"rough": 0.38, "metal": 0.04},
    "linen": {"rough": 0.9, "metal": 0.0},
    "cotton": {"rough": 0.92, "metal": 0.0},
    "fabric": {"rough": 0.88, "metal": 0.0},
    "glossy": {"rough": 0.15},
    "shiny": {"rough": 0.15},
    "polished": {"rough": 0.18},
    "matte": {"rough": 0.92},
    "wooden": {"rough": 0.5},
    "wood": {"rough": 0.5},
    "metal": {"rough": 0.28, "metal": 0.9},
    "metallic": {"rough": 0.25, "metal": 0.92},
}

UNITS = {
    "m": 1.0,
    "meter": 1.0,
    "meters": 1.0,
    "metre": 1.0,
    "metres": 1.0,
    "cm": 0.01,
    "mm": 0.001,
}


def parse(text):
    t = text.lower()
    spec = {
        "text": text,
        "kind": None,
        "detail": 1,
        "colors": [],
        "dims": {},
        "count": None,
        "extras": [],
        "finish": None,
    }
    for kind, names in NOUNS.items():
        if any(re.search(r"\b" + re.escape(n) + r"s?\b", t) for n in names):
            spec["kind"] = kind
            break
    for m in re.finditer(r"(\d+(?:\.\d+)?)\s*(m|meters?|metres?|cm|mm)\b\s*(wide|long|tall|high|deep|drop|width|length|height)?", t):
        v = float(m.group(1)) * UNITS[m.group(2)]
        role = {
            "wide": "w", "width": "w", "long": "w", "length": "w",
            "tall": "h", "high": "h", "height": "h", "deep": "d", "drop": "h",
        }.get(m.group(3) or "", "w")
        spec["dims"][role] = v
    m = re.search(r"(\d+|two|three|four|five|six)[- ]?(seater|seats?|storeys?|stories|floors?|drawers?|doors?|shel(?:f|ves)|tiers?|levels?)", t)
    if m:
        w = {"two": 2, "three": 3, "four": 4, "five": 5, "six": 6}
        spec["count"] = w.get(m.group(1)) or int(m.group(1))
    found = []
    for word in COLORS:
        fm = re.search(r"\b" + re.escape(word) + r"\b", t)
        if fm:
            found.append((fm.start(), word))
    spec["colors"] = [w for _, w in sorted(found)]
    for fw, fopt in FINISHES.items():
        if re.search(r"\b" + re.escape(fw) + r"\b", t):
            spec["finish"] = fopt
            break
    if re.search(r"high detail|detailed|very detailed|stylish|modern|luxury|designer|sleek", t):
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
TEX_PHRASES = {
    "fabric": "grey fabric",
    "wood": "walnut wood",
    "metal": "brushed metal",
    "concrete": "concrete",
    "tiles": "ceramic tiles",
    "planks": "oak planks",
}
# part-name pattern -> (texture key, metres per texture repeat, tint with the part colour?)
TEX_RULES = [
    (r"^(frame|seat_\d|back_\d|chaise_seat|chaise_back|seat_cushion|back_cushion|mattress(_\d)?|pillow_\d|bolster_\w+|backrest|rug)$", "fabric", 0.2, True),
    (r"^(leg_|spoke_\d|hub|gas_lift|spine|arm_post_\d|handle_\d|knob_\d|pull_\d|faucet|spout|stem|hook_\d|col_\d|shade|canopy)", "metal", 0.25, True),
    (r"^(top_|tabletop|lower_shelf|shelf_\d|tier_\d|body|door_\w+|drawer_\d|console|mid_shelf|apron|headboard|cabinet_base|vanity_cab|front_door|side_\w+|back_panel|post_\d|plinth|rocker_\d)", "wood", 0.4, True),
    (r"^(ground_walls|upper_cladding|roof_\w+|planter_\d|pot)$", "concrete", 1.2, True),
    (r"^(terrace|countertop|basin_top)$", "tiles", 1.2, False),
    (r"^slat_screen$", "planks", 0.6, False),
]


class S:
    def __init__(self, textured=True):
        self.lines = []
        self.names = set()
        self.tex = {}
        self.textured = textured

    def part(self, name, expr, color, rough=0.5, metal=0.0, alpha=1.0, emissive=None, trans=0.0):
        if name in self.names:
            return
        self.names.add(name)
        extra = ""
        if alpha < 1:
            extra += f", alpha={alpha}"
        if trans:
            extra += f", transmission={trans}"
        if emissive:
            extra += f", emissive=({emissive[0]},{emissive[1]},{emissive[2]})"
        unwrapped = False
        for rx, key, tile, tint in TEX_RULES:
            if self.textured and re.match(rx, name):
                expr += " | unwrap()"
                unwrapped = True
                self.tex[name] = {
                    "key": key,
                    "tile_m": tile,
                    "tint": tint,
                    "color": list(color),
                    "metallic": metal,
                }
                break
        if not unwrapped:
            expr += " | unwrap()"
        self.lines.append(
            f'{name} = {expr} | mat("{name}_m", color=({color[0]:.3f},{color[1]:.3f},{color[2]:.3f}), '
            f"metallic={metal}, roughness={rough}{extra})"
        )

    def text(self):
        return "\n".join(self.lines) + "\n"


def _f4(n):
    return f"{n:.4f}"


def B(x0, x1, y0, y1, z0, z1):
    return f"box({x1-x0:.4f},{y1-y0:.4f},{z1-z0:.4f}) | move({(x0+x1)/2:.4f},{(y0+y1)/2:.4f},{(z0+z1)/2:.4f})"


def CY(cx, cy, z0, z1, r, segs=32):
    return f"cyl({r:.4f},{z1-z0:.4f},segs={segs}) | move({cx:.4f},{cy:.4f},{(z0+z1)/2:.4f})"


def TAPER(cx, cy, z0, z1, r0, r1, segs=24):
    return f"revolve([(0,{z0:.4f}),({r0:.4f},{z0:.4f}),({r1:.4f},{z1:.4f}),(0,{z1:.4f})],{segs}) | move({cx:.4f},{cy:.4f},0)"


def col(spec, idx, default):
    cs = spec["colors"]
    name = cs[idx] if idx < len(cs) and cs[idx] in COLORS else default
    return name, COLORS[name]


def surface_opts(spec, cname, base_rough, base_metal=0.0):
    finish = spec.get("finish") or {}
    met = max(base_metal, METALLIC.get(cname, 0.0), finish.get("metal", 0.0))
    rough = finish.get("rough", 0.25 if cname in METALLIC else base_rough)
    return {"rough": rough, "metal": met}


def cut_box(target, x0, x1, y0, y1, z0, z1):
    return (
        f"{target} | cut(box({x1-x0:.4f},{y1-y0:.4f},{z1-z0:.4f}), "
        f"at=({(x0+x1)/2:.4f},{(y0+y1)/2:.4f},{(z0+z1)/2:.4f}))"
    )


# ---------------------------------------------------------------- recipes (40)
def sofa(spec):
    s = S()
    seats = max(1, min(8, spec["count"] or 3))
    W = spec["dims"].get("w", 0.7 * seats + 0.4)
    D = spec["dims"].get("d", 0.95)
    arm = 0.16
    fab_name, fab = col(spec, 0, "grey")
    fab_mat = surface_opts(spec, fab_name, 0.88, 0.0)
    leg_h, base_t = 0.16, 0.22
    z_base0, z_base1 = leg_h, leg_h + base_t
    seat_t, arm_top = 0.18, z_base1 + 0.22
    back_t = 0.12
    x0, x1, y0, y1 = -W / 2, W / 2, -D / 2, D / 2
    bev = " | bevel(all,0.02,2)" if spec["detail"] else ""
    frame = f"union([{B(x0,x1,y0,y1,z_base0,z_base1)}, {B(x0,x0+arm,y0,y1,z_base1-0.001,arm_top)}, {B(x1-arm,x1,y0,y1,z_base1-0.001,arm_top)}, {B(x0+arm,x1-arm,y1-back_t,y1,z_base1-0.001,z_base1+0.5)}])"
    s.part("frame", frame + bev, tuple(c * 0.85 for c in fab), **fab_mat)
    inner0, inner1 = x0 + arm, x1 - arm
    cw = (inner1 - inner0) / seats
    back_c = 0.2
    cb = f" | bevel(all,{0.045 if spec['detail'] else 0.02},3)"
    for i in range(seats):
        a, b = inner0 + i * cw + 0.004, inner0 + (i + 1) * cw - 0.004
        s.part(f"seat_{i+1}", B(a, b, y0, y1 - back_t - back_c, z_base1, z_base1 + seat_t) + cb, fab, **fab_mat)
        s.part(f"back_{i+1}", B(a, b, y1 - back_t - back_c, y1 - back_t, z_base1 + seat_t, z_base1 + 0.52) + cb, fab, **fab_mat)
    lx, ly = W / 2 - 0.12, D / 2 - 0.12
    bname, bcol = col(spec, 1, "black")
    for n, (x, y) in enumerate([(-lx, -ly), (-lx, ly), (lx, -ly), (lx, ly)], 1):
        s.part(f"leg_{n}", TAPER(x, y, 0, leg_h, 0.018, 0.03), bcol, rough=0.35, metal=METALLIC.get(bname, 0.9))
    return s


def loveseat_or_sofa(spec):
    if not spec["count"] and re.search(r"\blove ?seat\b", spec["text"], re.I):
        spec = {**spec, "count": 2}
    return sofa(spec)


def chair(spec, with_arms=False):
    s = S()
    W = max(0.38, min(4.0, spec["dims"].get("w", 0.78 if with_arms else 0.5)))
    D = max(0.38, min(2.0, spec["dims"].get("d", 0.76 if with_arms else 0.5)))
    H = max(0.68, min(2.2, spec["dims"].get("h", 0.84 if with_arms else 0.88)))
    seat_h = min(0.46, H * (0.5 if with_arms else 0.52))
    seat_t = 0.12 if with_arms else 0.06
    back_t = 0.12 if with_arms else 0.055
    up_name, up_col = col(spec, 0, "grey" if with_arms else "oak")
    leg_name, leg_col = col(spec, 1, "black")
    up_mat = surface_opts(spec, up_name, 0.85 if with_arms else 0.55, 0.0)
    leg_mat = {
        "rough": 0.25 if leg_name in METALLIC else 0.36,
        "metal": METALLIC.get(leg_name, 0.88 if spec["detail"] >= 2 else 0.2),
    }
    leg_r0 = max(0.014, min(0.032, W * 0.03))
    leg_r1 = leg_r0 * 1.45
    bevel_seat = (
        f" | bevel(all,{0.035 if with_arms else 0.016},3)"
        if spec["detail"] >= 2
        else (" | bevel(all,0.012,2)" if spec["detail"] == 1 else "")
    )
    seat_z0 = seat_h - seat_t
    x0, x1, y0, y1 = -W / 2, W / 2, -D / 2, D / 2

    if with_arms:
        arm = max(0.08, min(0.18, W * 0.14))
        arm_top = seat_h + 0.2
        base_frame = f"union([{B(x0,x1,y0,y1,seat_z0,seat_h-0.02)}, {B(x0,x0+arm,y0,y1,seat_h-0.025,arm_top)}, {B(x1-arm,x1,y0,y1,seat_h-0.025,arm_top)}, {B(x0+arm,x1-arm,y1-back_t,y1,seat_h-0.025,H)}])"
        s.part("frame", base_frame + bevel_seat, tuple(c * 0.86 for c in up_col), **up_mat)
        s.part("seat_cushion", B(x0 + arm + 0.004, x1 - arm - 0.004, y0 + 0.01, y1 - back_t - 0.01, seat_h - 0.02, seat_h + seat_t * 0.75) + bevel_seat, up_col, **up_mat)
        s.part("back_cushion", B(x0 + arm + 0.008, x1 - arm - 0.008, y1 - back_t - 0.12, y1 - back_t, seat_h + seat_t * 0.7, H - 0.02) + bevel_seat, up_col, **up_mat)
    else:
        rail_h = 0.03
        s.part("seat", B(x0, x1, y0, y1, seat_z0, seat_h) + bevel_seat, up_col, **up_mat)
        s.part("backrest", B(x0 + 0.01, x1 - 0.01, y1 - back_t, y1, seat_h + 0.1, H) + bevel_seat, up_col, **up_mat)
        posts = 3 if W > 1.2 else 2
        for i in range(posts):
            px = x0 + 0.06 + (i * (W - 0.12)) / max(1, posts - 1)
            s.part(f"back_post_{i+1}", CY(px, y1 - back_t / 2, seat_z0, seat_h + 0.16, min(0.022, leg_r1 * 0.8), 20), leg_col, **leg_mat)
        s.part("seat_rail", B(x0 + 0.06, x1 - 0.06, y0 + 0.06, y1 - 0.06, seat_z0 - rail_h, seat_z0 + 0.002), leg_col, **leg_mat)

    leg_cols = 3 if W > 1.8 else 2
    inset_x = max(0.05, min(0.14, W * 0.1))
    inset_y = max(0.05, min(0.12, D * 0.12))
    leg_idx = 0
    for ix in range(leg_cols):
        lx = x0 + inset_x + (ix * (W - 2 * inset_x)) / max(1, leg_cols - 1)
        for ly in (y0 + inset_y, y1 - inset_y):
            leg_idx += 1
            s.part(f"leg_{leg_idx}", TAPER(lx, ly, 0, seat_z0 + 0.004, leg_r0, leg_r1, 24), leg_col, **leg_mat)
    return s


def armchair(spec):
    return chair(spec, with_arms=True)


def stool(spec):
    s = S()
    W = max(0.3, min(1.2, spec["dims"].get("w", 0.38)))
    H = max(0.35, min(0.95, spec["dims"].get("h", 0.65)))
    r = W / 2
    top_t = 0.06
    c_name, c_col = col(spec, 0, "walnut")
    l_name, l_col = col(spec, 1, "black")
    bev = " | bevel(top_rim,0.012,2)" if spec["detail"] else ""
    s.part("seat", CY(0, 0, H - top_t, H, r, 48) + bev, c_col, **surface_opts(spec, c_name, 0.5, 0.0))
    l_mat = {"rough": 0.32, "metal": METALLIC.get(l_name, 0.9)}
    for i in range(4):
        a = math.radians(45 + i * 90)
        lx = (r - 0.05) * math.cos(a)
        ly = (r - 0.05) * math.sin(a)
        s.part(f"leg_{i+1}", TAPER(lx, ly, 0, H - top_t + 0.004, 0.013, 0.022, 20), l_col, **l_mat)
    if H >= 0.55:
        ring_z = H * 0.32
        rr = r - 0.05
        s.part("footrest", f"union([{B(-rr, rr, -0.012, 0.012, ring_z, ring_z + 0.022)}, {B(-0.012, 0.012, -rr, rr, ring_z, ring_z + 0.022)}])", l_col, **l_mat)
    return s


def bar_stool(spec):
    if "h" not in spec["dims"]:
        spec = {**spec, "dims": {**spec["dims"], "h": 0.76}}
    return stool(spec)


def bench(spec):
    s = S()
    W = max(0.8, min(4.0, spec["dims"].get("w", 1.5)))
    D = max(0.32, min(0.9, spec["dims"].get("d", 0.44)))
    H = max(0.38, min(0.65, spec["dims"].get("h", 0.46)))
    top_t = 0.055
    c_name, c_col = col(spec, 0, "oak")
    l_name, l_col = col(spec, 1, "black")
    bev = " | bevel(all,0.01,2)" if spec["detail"] else ""
    s.part("seat", B(-W / 2, W / 2, -D / 2, D / 2, H - top_t, H) + bev, c_col, **surface_opts(spec, c_name, 0.55, 0.0))
    leg_w = 0.05
    l_mat = {"rough": 0.35, "metal": METALLIC.get(l_name, 0.9)}
    for i, lx in enumerate((-W / 2 + 0.14, W / 2 - 0.14), 1):
        s.part(f"leg_{i}", B(lx - leg_w / 2, lx + leg_w / 2, -D / 2 + 0.04, D / 2 - 0.04, 0, H - top_t + 0.002), l_col, **l_mat)
    return s


def table(spec, is_desk=False):
    s = S()
    W = max(0.7, min(4.2, spec["dims"].get("w", 1.4 if is_desk else 1.8)))
    D = max(0.45, min(1.6, spec["dims"].get("d", 0.7 if is_desk else 0.95)))
    H = max(0.68, min(1.0, spec["dims"].get("h", 0.75)))
    top_t = 0.036 if is_desk else 0.045
    c_name, c_col = col(spec, 0, "walnut" if is_desk else "oak")
    l_name, l_col = col(spec, 1, "black")
    bev = " | bevel(all,0.008,2)" if spec["detail"] else ""
    s.part("tabletop", B(-W / 2, W / 2, -D / 2, D / 2, H - top_t, H) + bev, c_col, **surface_opts(spec, c_name, 0.45, 0.0))
    l_mat = {"rough": 0.35, "metal": METALLIC.get(l_name, 0.85)}
    ix = min(0.14, W * 0.1)
    iy = min(0.12, D * 0.14)
    for i, (x, y) in enumerate([(-W / 2 + ix, -D / 2 + iy), (-W / 2 + ix, D / 2 - iy), (W / 2 - ix, -D / 2 + iy), (W / 2 - ix, D / 2 - iy)], 1):
        s.part(f"leg_{i}", TAPER(x, y, 0, H - top_t + 0.003, 0.02, 0.034, 24), l_col, **l_mat)
    if is_desk:
        s.part("apron", B(-W / 2 + ix + 0.02, W / 2 - ix - 0.02, -D / 2 + 0.06, D / 2 - 0.06, H - top_t - 0.09, H - top_t + 0.002), c_col, **surface_opts(spec, c_name, 0.55, 0.0))
    return s


def desk(spec):
    return table(spec, is_desk=True)


def bed(spec):
    s = S()
    W = max(0.9, min(2.6, spec["dims"].get("w", 1.65)))
    D = max(1.8, min(2.4, spec["dims"].get("d", 2.1)))
    head_h = max(0.85, min(1.6, spec["dims"].get("h", 1.15)))
    f_name, f_col = col(spec, 0, "walnut")
    m_name, m_col = col(spec, 1, "white")
    p_name, p_col = col(spec, 2, "grey")
    bev = " | bevel(all,0.025,2)" if spec["detail"] else ""
    leg_h, frame_h, mat_h = 0.14, 0.22, 0.24
    z_base = leg_h
    z_frame = z_base + frame_h
    s.part("frame", B(-W / 2, W / 2, -D / 2, D / 2, z_base, z_frame) + bev, f_col, **surface_opts(spec, f_name, 0.65, 0.0))
    s.part("headboard", B(-W / 2, W / 2, D / 2 - 0.09, D / 2, z_base, head_h) + bev, f_col, **surface_opts(spec, f_name, 0.72, 0.0))
    s.part("mattress", B(-W / 2 + 0.04, W / 2 - 0.04, -D / 2 + 0.04, D / 2 - 0.11, z_frame - 0.02, z_frame + mat_h) + " | bevel(all,0.04,3)", m_col, **surface_opts(spec, m_name, 0.88, 0.0))
    pw = min(0.65, (W - 0.24) / 2)
    count = 2 if W >= 1.3 else 1
    for i in range(count):
        cx = 0.0 if count == 1 else (-W / 4 if i == 0 else W / 4)
        s.part(f"pillow_{i+1}", B(cx - pw / 2, cx + pw / 2, D / 2 - 0.56, D / 2 - 0.16, z_frame + mat_h - 0.01, z_frame + mat_h + 0.12) + " | bevel(all,0.04,3)", p_col, **surface_opts(spec, p_name, 0.9, 0.0))
    lx, ly = W / 2 - 0.1, D / 2 - 0.1
    for i, (x, y) in enumerate([(-lx, -ly), (-lx, ly), (lx, -ly), (lx, ly)], 1):
        s.part(f"leg_{i}", TAPER(x, y, 0, leg_h + 0.004, 0.022, 0.032, 20), COLORS["charcoal"], rough=0.4, metal=0.6)
    return s


def cabinet(spec):
    s = S()
    W = max(0.5, min(3.0, spec["dims"].get("w", 1.2)))
    D = max(0.32, min(0.8, spec["dims"].get("d", 0.48)))
    H = max(0.6, min(2.4, spec["dims"].get("h", 0.9)))
    leg_h = 0.14
    c_name, c_col = col(spec, 0, "walnut")
    h_name, h_col = col(spec, 1, "brass")
    doors = max(1, min(6, spec["count"] or (3 if W >= 1.5 else 2)))
    bev = " | bevel(all,0.008,2)" if spec["detail"] else ""
    s.part("body", B(-W / 2, W / 2, -D / 2, D / 2, leg_h, H) + bev, c_col, **surface_opts(spec, c_name, 0.52, 0.0))
    dw = (W - 0.04) / doors
    for i in range(doors):
        a = -W / 2 + 0.02 + i * dw + 0.005
        b = -W / 2 + 0.02 + (i + 1) * dw - 0.005
        s.part(f"door_{i+1}", B(a, b, -D / 2 - 0.022, -D / 2 + 0.002, leg_h + 0.025, H - 0.025) + " | bevel(all,0.004,1)", tuple(c * 0.95 for c in c_col), **surface_opts(spec, c_name, 0.48, 0.0))
        hx = b - 0.045 if i % 2 == 0 else a + 0.045
        s.part(f"handle_{i+1}", CY(hx, -D / 2 - 0.036, (leg_h + H) / 2 - 0.05, (leg_h + H) / 2 + 0.05, 0.008, 16), h_col, rough=0.25, metal=METALLIC.get(h_name, 0.9))
    lx, ly = W / 2 - 0.08, D / 2 - 0.08
    for i, (x, y) in enumerate([(-lx, -ly), (-lx, ly), (lx, -ly), (lx, ly)], 1):
        s.part(f"leg_{i}", TAPER(x, y, 0, leg_h + 0.004, 0.016, 0.026, 20), COLORS["black"], rough=0.35, metal=0.85)
    return s


def bookshelf(spec):
    s = S()
    W = max(0.45, min(3.0, spec["dims"].get("w", 0.9)))
    D = max(0.24, min(0.6, spec["dims"].get("d", 0.34)))
    H = max(0.8, min(2.6, spec["dims"].get("h", 1.9)))
    levels = max(2, min(8, spec["count"] or 5))
    t = 0.028
    c_name, c_col = col(spec, 0, "oak")
    mat = surface_opts(spec, c_name, 0.55, 0.0)
    s.part("side_left", B(-W / 2, -W / 2 + t, -D / 2, D / 2, 0, H), c_col, **mat)
    s.part("side_right", B(W / 2 - t, W / 2, -D / 2, D / 2, 0, H), c_col, **mat)
    s.part("back_panel", B(-W / 2 + t, W / 2 - t, D / 2 - 0.016, D / 2, 0, H), tuple(c * 0.85 for c in c_col), **mat)
    for i in range(levels):
        z = 0.06 + (i * (H - 0.06 - t)) / max(1, levels - 1)
        s.part(f"shelf_{i+1}", B(-W / 2 + t - 0.002, W / 2 - t + 0.002, -D / 2, D / 2 - 0.014, z, z + t), c_col, **mat)
    return s


def sectional_sofa(spec):
    s = S()
    W = max(1.8, min(4.8, spec["dims"].get("w", 2.8)))
    D = max(0.85, min(1.4, spec["dims"].get("d", 0.96)))
    chaise_len = max(1.4, min(2.6, D + 0.85))
    arm, leg_h, base_t, seat_t, back_t = 0.16, 0.14, 0.22, 0.18, 0.14
    z_b0, z_b1 = leg_h, leg_h + base_t
    arm_top = z_b1 + 0.22
    fab_name, fab = col(spec, 0, "grey")
    fab_mat = surface_opts(spec, fab_name, 0.88, 0.0)
    leg_name, leg_col = col(spec, 1, "black")
    l_mat = {"rough": 0.35, "metal": METALLIC.get(leg_name, 0.9)}
    bev = " | bevel(all,0.02,2)" if spec["detail"] else ""
    cb = f" | bevel(all,{0.04 if spec['detail'] else 0.02},3)"
    cw = max(0.75, min(1.05, W * 0.34))
    x0, x1, y0, y1 = -W / 2, W / 2, -D / 2, D / 2
    cy0 = y1 - chaise_len
    main_frame = f"union([{B(x0,x1,y0,y1,z_b0,z_b1)}, {B(x0,x0+arm,y0,y1,z_b1-0.002,arm_top)}, {B(x0+arm,x1,y1-back_t,y1,z_b1-0.002,z_b1+0.5)}, {B(x1-cw,x1,cy0,y0+0.002,z_b0,z_b1)}])"
    s.part("frame", main_frame + bev, tuple(c * 0.85 for c in fab), **fab_mat)
    run_w = x1 - cw - (x0 + arm)
    n_seat = max(1, min(4, spec["count"] - 1 if spec["count"] else 2))
    sw = run_w / n_seat
    for i in range(n_seat):
        a = x0 + arm + i * sw + 0.004
        b = x0 + arm + (i + 1) * sw - 0.004
        s.part(f"seat_{i+1}", B(a, b, y0, y1 - back_t - 0.18, z_b1, z_b1 + seat_t) + cb, fab, **fab_mat)
        s.part(f"back_{i+1}", B(a, b, y1 - back_t - 0.18, y1 - back_t, z_b1 + seat_t, z_b1 + 0.5) + cb, fab, **fab_mat)
    s.part("chaise_seat", B(x1 - cw + 0.004, x1 - 0.004, cy0, y1 - back_t - 0.18, z_b1, z_b1 + seat_t) + cb, fab, **fab_mat)
    s.part("chaise_back", B(x1 - cw + 0.004, x1 - 0.004, y1 - back_t - 0.18, y1 - back_t, z_b1 + seat_t, z_b1 + 0.5) + cb, fab, **fab_mat)
    leg_pts = [(x0 + 0.12, y0 + 0.12), (x0 + 0.12, y1 - 0.12), (x1 - 0.12, y1 - 0.12), (x1 - 0.12, cy0 + 0.12), (x1 - cw + 0.12, cy0 + 0.12), (0, y0 + 0.12)]
    for i, (x, y) in enumerate(leg_pts, 1):
        s.part(f"leg_{i}", TAPER(x, y, 0, leg_h + 0.004, 0.018, 0.028, 20), leg_col, **l_mat)
    return s


def daybed(spec):
    s = S()
    W = max(1.4, min(2.6, spec["dims"].get("w", 1.95)))
    D = max(0.7, min(1.2, spec["dims"].get("d", 0.88)))
    H, leg_h = 0.44, 0.18
    fab_name, fab = col(spec, 0, "beige")
    fab_mat = surface_opts(spec, fab_name, 0.88, 0.0)
    l_name, l_col = col(spec, 1, "walnut")
    bev = " | bevel(all,0.03,3)" if spec["detail"] else " | bevel(all,0.015,2)"
    s.part("frame", B(-W / 2, W / 2, -D / 2, D / 2, leg_h, leg_h + 0.08), l_col, rough=0.5)
    s.part("mattress", B(-W / 2 + 0.02, W / 2 - 0.02, -D / 2 + 0.02, D / 2 - 0.02, leg_h + 0.075, H) + bev, fab, **fab_mat)
    s.part("bolster_left", CY(-W / 2 + 0.14, 0, H, H + 0.18, 0.09, 24), fab, **fab_mat)
    s.part("bolster_right", CY(W / 2 - 0.14, 0, H, H + 0.18, 0.09, 24), fab, **fab_mat)
    s.part("backrest", B(-W / 2 + 0.04, W / 2 - 0.04, D / 2 - 0.13, D / 2, H - 0.02, H + 0.34) + bev, fab, **fab_mat)
    for i, (x, y) in enumerate([(-W / 2 + 0.12, -D / 2 + 0.12), (-W / 2 + 0.12, D / 2 - 0.12), (W / 2 - 0.12, -D / 2 + 0.12), (W / 2 - 0.12, D / 2 - 0.12)], 1):
        s.part(f"leg_{i}", TAPER(x, y, 0, leg_h + 0.004, 0.018, 0.03, 20), l_col, rough=0.4, metal=METALLIC.get(l_name, 0.2))
    return s


def office_chair(spec):
    s = S()
    W = max(0.48, min(0.85, spec["dims"].get("w", 0.62)))
    D = max(0.46, min(0.75, spec["dims"].get("d", 0.56)))
    H = max(0.95, min(1.45, spec["dims"].get("h", 1.18)))
    up_name, up_col = col(spec, 0, "charcoal")
    m_name, m_col = col(spec, 1, "black")
    up_mat = surface_opts(spec, up_name, 0.65, 0.0)
    m_mat = {"rough": 0.28, "metal": METALLIC.get(m_name, 0.9)}
    bev = " | bevel(all,0.025,2)"
    for i in range(5):
        a = math.radians(i * 72)
        tx, ty = 0.29 * math.cos(a), 0.29 * math.sin(a)
        s.part(f"spoke_{i+1}", B(min(0, tx) - 0.022, max(0, tx) + 0.022, min(0, ty) - 0.022, max(0, ty) + 0.022, 0.055, 0.085), m_col, **m_mat)
        s.part(f"wheel_{i+1}", CY(tx, ty, 0, 0.056, 0.028, 16), COLORS["black"], rough=0.6)
    s.part("hub", CY(0, 0, 0.05, 0.14, 0.048, 24), m_col, **m_mat)
    s.part("gas_lift", CY(0, 0, 0.13, 0.44, 0.026, 24), m_col, **m_mat)
    s.part("seat", B(-W / 2, W / 2, -D / 2, D / 2, 0.44, 0.52) + bev, up_col, **up_mat)
    s.part("spine", B(-0.045, 0.045, D / 2 - 0.05, D / 2 + 0.03, 0.46, 0.78), m_col, **m_mat)
    s.part("backrest", B(-W / 2 + 0.04, W / 2 - 0.04, D / 2 - 0.08, D / 2, 0.56, H) + bev, up_col, **up_mat)
    for i, side in enumerate((-1, 1), 1):
        ax = side * (W / 2 + 0.015)
        s.part(f"arm_post_{i}", B(ax - 0.018, ax + 0.018, -0.04, 0.04, 0.47, 0.68), m_col, **m_mat)
        s.part(f"arm_pad_{i}", B(ax - 0.035, ax + 0.035, -0.15, 0.14, 0.675, 0.705) + " | bevel(all,0.008,1)", COLORS["black"], rough=0.5)
    return s


def rocking_chair(spec):
    s = chair(spec, with_arms=True)
    W = max(0.56, min(1.1, spec["dims"].get("w", 0.72)))
    D = max(0.66, min(1.05, spec["dims"].get("d", 0.82)))
    l_name, l_col = col(spec, 1, "walnut")
    l_mat = {"rough": 0.45, "metal": METALLIC.get(l_name, 0.05)}
    for i, lx in enumerate((-W / 2 + 0.08, W / 2 - 0.08), 1):
        s.part(f"rocker_{i}", B(lx - 0.025, lx + 0.025, -D / 2 - 0.16, D / 2 + 0.16, 0, 0.045) + " | bevel(all,0.012,2)", l_col, **l_mat)
    return s


def coffee_table(spec):
    s = S()
    W = max(0.7, min(2.2, spec["dims"].get("w", 1.2)))
    D = max(0.42, min(1.2, spec["dims"].get("d", 0.65)))
    H = max(0.32, min(0.6, spec["dims"].get("h", 0.42)))
    top_t = 0.035
    c_name, c_col = col(spec, 0, "walnut")
    l_name, l_col = col(spec, 1, "black")
    bev = " | bevel(all,0.008,2)" if spec["detail"] else ""
    s.part("tabletop", B(-W / 2, W / 2, -D / 2, D / 2, H - top_t, H) + bev, c_col, **surface_opts(spec, c_name, 0.44, 0.0))
    s.part("lower_shelf", B(-W / 2 + 0.08, W / 2 - 0.08, -D / 2 + 0.06, D / 2 - 0.06, 0.14, 0.165), c_col, **surface_opts(spec, c_name, 0.5, 0.0))
    l_mat = {"rough": 0.32, "metal": METALLIC.get(l_name, 0.9)}
    ix, iy = 0.1, 0.09
    for i, (x, y) in enumerate([(-W / 2 + ix, -D / 2 + iy), (-W / 2 + ix, D / 2 - iy), (W / 2 - ix, -D / 2 + iy), (W / 2 - ix, D / 2 - iy)], 1):
        s.part(f"leg_{i}", TAPER(x, y, 0, H - top_t + 0.004, 0.016, 0.026, 20), l_col, **l_mat)
    return s


def round_table(spec):
    s = S()
    R = max(0.32, min(1.5, spec["dims"].get("w", 1.1) / 2))
    H = max(0.45, min(1.05, spec["dims"].get("h", 0.75)))
    top_t = 0.036
    c_name, c_col = col(spec, 0, "marble")
    b_name, b_col = col(spec, 1, "brass")
    bev = " | bevel(top_rim,0.01,2)" if spec["detail"] else ""
    s.part("tabletop", CY(0, 0, H - top_t, H, R, 64) + bev, c_col, **surface_opts(spec, c_name, 0.3, 0.0))
    b_mat = {"rough": 0.28, "metal": METALLIC.get(b_name, 0.9)}
    s.part("pedestal", TAPER(0, 0, 0.04, H - top_t + 0.002, min(0.16, R * 0.28), min(0.1, R * 0.18), 32), b_col, **b_mat)
    s.part("base_plate", CY(0, 0, 0, 0.042, min(0.36, R * 0.62), 48), b_col, **b_mat)
    return s


def console_table(spec):
    s = S()
    W = max(0.8, min(2.6, spec["dims"].get("w", 1.35)))
    D = max(0.24, min(0.5, spec["dims"].get("d", 0.34)))
    H = max(0.7, min(0.95, spec["dims"].get("h", 0.8)))
    top_t = 0.032
    c_name, c_col = col(spec, 0, "oak")
    l_name, l_col = col(spec, 1, "black")
    s.part("tabletop", B(-W / 2, W / 2, -D / 2, D / 2, H - top_t, H) + " | bevel(all,0.008,2)", c_col, **surface_opts(spec, c_name, 0.45, 0.0))
    s.part("apron", B(-W / 2 + 0.06, W / 2 - 0.06, -D / 2 + 0.04, D / 2 - 0.04, H - top_t - 0.08, H - top_t + 0.002), c_col, **surface_opts(spec, c_name, 0.52, 0.0))
    l_mat = {"rough": 0.32, "metal": METALLIC.get(l_name, 0.9)}
    ix, iy = 0.07, 0.05
    for i, (x, y) in enumerate([(-W / 2 + ix, -D / 2 + iy), (-W / 2 + ix, D / 2 - iy), (W / 2 - ix, -D / 2 + iy), (W / 2 - ix, D / 2 - iy)], 1):
        s.part(f"leg_{i}", TAPER(x, y, 0, H - top_t + 0.002, 0.014, 0.022, 20), l_col, **l_mat)
    return s


def nightstand(spec):
    s = S()
    W = max(0.36, min(0.85, spec["dims"].get("w", 0.5)))
    D = max(0.32, min(0.65, spec["dims"].get("d", 0.42)))
    H = max(0.45, min(0.75, spec["dims"].get("h", 0.56)))
    leg_h = 0.16
    drawers = max(1, min(3, spec["count"] or 2))
    c_name, c_col = col(spec, 0, "oak")
    h_name, h_col = col(spec, 1, "brass")
    s.part("body", B(-W / 2, W / 2, -D / 2, D / 2, leg_h, H) + " | bevel(all,0.008,2)", c_col, **surface_opts(spec, c_name, 0.5, 0.0))
    dh = (H - leg_h - 0.04) / drawers
    for i in range(drawers):
        z0 = leg_h + 0.02 + i * dh + 0.006
        z1 = leg_h + 0.02 + (i + 1) * dh - 0.006
        s.part(f"drawer_{i+1}", B(-W / 2 + 0.025, W / 2 - 0.025, -D / 2 - 0.018, -D / 2 + 0.002, z0, z1), tuple(c * 0.94 for c in c_col), **surface_opts(spec, c_name, 0.48, 0.0))
        s.part(f"knob_{i+1}", f"sphere(0.012, segs=16, rings=8) | move(0,{_f4(-D/2-0.026)},{_f4((z0+z1)/2)})", h_col, rough=0.25, metal=METALLIC.get(h_name, 0.9))
    for i, (x, y) in enumerate([(-W / 2 + 0.06, -D / 2 + 0.06), (-W / 2 + 0.06, D / 2 - 0.06), (W / 2 - 0.06, -D / 2 + 0.06), (W / 2 - 0.06, D / 2 - 0.06)], 1):
        s.part(f"leg_{i}", TAPER(x, y, 0, leg_h + 0.004, 0.014, 0.022, 20), COLORS["black"], rough=0.35, metal=0.85)
    return s


def vanity(spec):
    s = table(spec, is_desk=True)
    W = max(0.75, min(1.8, spec["dims"].get("w", 1.1)))
    D = max(0.4, min(0.7, spec["dims"].get("d", 0.5)))
    H = max(0.7, min(0.85, spec["dims"].get("h", 0.75)))
    f_name, f_col = col(spec, 1, "brass")
    m_w = min(0.72, W * 0.65)
    m_h = 0.62
    f_mat = {"rough": 0.28, "metal": METALLIC.get(f_name, 0.9)}
    s.part("mirror_frame", B(-m_w / 2, m_w / 2, D / 2 - 0.07, D / 2 - 0.03, H, H + m_h) + " | bevel(all,0.008,2)", f_col, **f_mat)
    s.part("mirror_glass", B(-m_w / 2 + 0.03, m_w / 2 - 0.03, D / 2 - 0.076, D / 2 - 0.066, H + 0.03, H + m_h - 0.03), (0.85, 0.88, 0.92), rough=0.04, metal=0.95)
    return s


def bunk_bed(spec):
    s = S()
    W = max(0.9, min(1.5, spec["dims"].get("w", 1.05)))
    D = max(1.85, min(2.2, spec["dims"].get("d", 2.0)))
    H = max(1.6, min(2.1, spec["dims"].get("h", 1.78)))
    f_name, f_col = col(spec, 0, "oak")
    m_name, m_col = col(spec, 1, "white")
    f_mat = surface_opts(spec, f_name, 0.55, 0.0)
    m_mat = surface_opts(spec, m_name, 0.88, 0.0)
    pr = 0.038
    for i, (x, y) in enumerate([(-W / 2 + pr, -D / 2 + pr), (-W / 2 + pr, D / 2 - pr), (W / 2 - pr, -D / 2 + pr), (W / 2 - pr, D / 2 - pr)], 1):
        s.part(f"post_{i}", B(x - pr, x + pr, y - pr, y + pr, 0, H), f_col, **f_mat)
    for n, z in enumerate((0.32, 1.24), 1):
        s.part(f"frame_{n}", B(-W / 2, W / 2, -D / 2, D / 2, z, z + 0.14), f_col, **f_mat)
        s.part(f"mattress_{n}", B(-W / 2 + 0.05, W / 2 - 0.05, -D / 2 + 0.05, D / 2 - 0.05, z + 0.12, z + 0.3) + " | bevel(all,0.03,2)", m_col, **m_mat)
        s.part(f"pillow_{n}", B(-W / 2 + 0.16, W / 2 - 0.16, D / 2 - 0.52, D / 2 - 0.14, z + 0.29, z + 0.39) + " | bevel(all,0.03,2)", COLORS["grey"], rough=0.9)
    s.part("guard_rail", B(-W / 2, -W / 2 + 0.04, -D / 2 + 0.45, D / 2, 1.56, 1.66), f_col, **f_mat)
    s.part("ladder_l", B(-W / 2 - 0.05, -W / 2 - 0.01, -D / 2 + 0.12, -D / 2 + 0.16, 0, 1.48), f_col, **f_mat)
    s.part("ladder_r", B(-W / 2 - 0.05, -W / 2 - 0.01, -D / 2 + 0.42, -D / 2 + 0.46, 0, 1.48), f_col, **f_mat)
    for i in range(4):
        rz = 0.28 + i * 0.32
        s.part(f"rung_{i+1}", B(-W / 2 - 0.045, -W / 2 - 0.015, -D / 2 + 0.14, -D / 2 + 0.44, rz, rz + 0.032), f_col, **f_mat)
    return s


def canopy_bed(spec):
    s = bed(spec)
    W = max(0.9, min(2.6, spec["dims"].get("w", 1.65)))
    D = max(1.8, min(2.4, spec["dims"].get("d", 2.1)))
    top_h = max(1.9, min(2.5, spec["dims"].get("h", 2.15)))
    f_name, f_col = col(spec, 0, "walnut")
    f_mat = surface_opts(spec, f_name, 0.52, 0.0)
    pr = 0.04
    for i, (x, y) in enumerate([(-W / 2 + pr, -D / 2 + pr), (-W / 2 + pr, D / 2 - pr), (W / 2 - pr, -D / 2 + pr), (W / 2 - pr, D / 2 - pr)], 1):
        s.part(f"canopy_post_{i}", B(x - pr, x + pr, y - pr, y + pr, 0, top_h), f_col, **f_mat)
    s.part("canopy_front", B(-W / 2, W / 2, -D / 2, -D / 2 + 0.07, top_h - 0.07, top_h), f_col, **f_mat)
    s.part("canopy_back", B(-W / 2, W / 2, D / 2 - 0.07, D / 2, top_h - 0.07, top_h), f_col, **f_mat)
    s.part("canopy_left", B(-W / 2, -W / 2 + 0.07, -D / 2, D / 2, top_h - 0.07, top_h), f_col, **f_mat)
    s.part("canopy_right", B(W / 2 - 0.07, W / 2, -D / 2, D / 2, top_h - 0.07, top_h), f_col, **f_mat)
    return s


def wardrobe(spec):
    s = S()
    W = max(0.75, min(3.2, spec["dims"].get("w", 1.4)))
    D = max(0.45, min(0.75, spec["dims"].get("d", 0.6)))
    H = max(1.7, min(2.5, spec["dims"].get("h", 2.1)))
    plinth = 0.1
    doors = max(2, min(4, spec["count"] or (3 if W >= 1.8 else 2)))
    c_name, c_col = col(spec, 0, "white")
    h_name, h_col = col(spec, 1, "brass")
    s.part("plinth", B(-W / 2 + 0.03, W / 2 - 0.03, -D / 2 + 0.05, D / 2, 0, plinth), tuple(c * 0.85 for c in c_col), **surface_opts(spec, c_name, 0.55, 0.0))
    s.part("body", B(-W / 2, W / 2, -D / 2, D / 2, plinth, H) + " | bevel(all,0.008,2)", c_col, **surface_opts(spec, c_name, 0.5, 0.0))
    dw = (W - 0.04) / doors
    for i in range(doors):
        a = -W / 2 + 0.02 + i * dw + 0.005
        b = -W / 2 + 0.02 + (i + 1) * dw - 0.005
        s.part(f"door_{i+1}", B(a, b, -D / 2 - 0.022, -D / 2 + 0.002, plinth + 0.02, H - 0.02), tuple(c * 0.96 for c in c_col), **surface_opts(spec, c_name, 0.45, 0.0))
        hx = b - 0.05 if i % 2 == 0 else a + 0.05
        s.part(f"handle_{i+1}", CY(hx, -D / 2 - 0.038, 0.92, 1.24, 0.009, 16), h_col, rough=0.22, metal=METALLIC.get(h_name, 0.9))
    return s


def dresser(spec):
    s = S()
    W = max(0.6, min(2.0, spec["dims"].get("w", 1.1)))
    D = max(0.38, min(0.65, spec["dims"].get("d", 0.48)))
    drawers = max(2, min(6, spec["count"] or 4))
    H = max(0.65, min(1.6, spec["dims"].get("h", 0.96)))
    leg_h = 0.14
    c_name, c_col = col(spec, 0, "oak")
    h_name, h_col = col(spec, 1, "brass")
    s.part("body", B(-W / 2, W / 2, -D / 2, D / 2, leg_h, H) + " | bevel(all,0.008,2)", c_col, **surface_opts(spec, c_name, 0.5, 0.0))
    dh = (H - leg_h - 0.04) / drawers
    for i in range(drawers):
        z0 = leg_h + 0.02 + i * dh + 0.006
        z1 = leg_h + 0.02 + (i + 1) * dh - 0.006
        s.part(f"drawer_{i+1}", B(-W / 2 + 0.025, W / 2 - 0.025, -D / 2 - 0.02, -D / 2 + 0.002, z0, z1), tuple(c * 0.95 for c in c_col), **surface_opts(spec, c_name, 0.46, 0.0))
        for j, hx in enumerate((-W * 0.22, W * 0.22), 1):
            s.part(f"pull_{i+1}_{j}", B(hx - 0.05, hx + 0.05, -D / 2 - 0.036, -D / 2 - 0.018, (z0 + z1) / 2 - 0.008, (z0 + z1) / 2 + 0.008), h_col, rough=0.24, metal=METALLIC.get(h_name, 0.9))
    for i, (x, y) in enumerate([(-W / 2 + 0.08, -D / 2 + 0.08), (-W / 2 + 0.08, D / 2 - 0.08), (W / 2 - 0.08, -D / 2 + 0.08), (W / 2 - 0.08, D / 2 - 0.08)], 1):
        s.part(f"leg_{i}", TAPER(x, y, 0, leg_h + 0.004, 0.016, 0.026, 20), COLORS["black"], rough=0.35, metal=0.85)
    return s


def tv_stand(spec):
    s = S()
    W = max(1.0, min(3.0, spec["dims"].get("w", 1.8)))
    D = max(0.34, min(0.6, spec["dims"].get("d", 0.42)))
    H = max(0.38, min(0.75, spec["dims"].get("h", 0.52)))
    leg_h = 0.14
    c_name, c_col = col(spec, 0, "walnut")
    l_name, l_col = col(spec, 1, "black")
    cw = W * 0.32
    body = cut_box(B(-W / 2, W / 2, -D / 2, D / 2, leg_h, H), -cw / 2, cw / 2, -D / 2 - 0.01, D / 2 - 0.04, leg_h + 0.03, H - 0.035)
    s.part("console", body, c_col, **surface_opts(spec, c_name, 0.48, 0.0))
    s.part("mid_shelf", B(-cw / 2, cw / 2, -D / 2 + 0.02, D / 2 - 0.04, (leg_h + H) / 2 - 0.012, (leg_h + H) / 2 + 0.012), c_col, **surface_opts(spec, c_name, 0.5, 0.0))
    s.part("door_left", B(-W / 2 + 0.02, -cw / 2 - 0.01, -D / 2 - 0.018, -D / 2 + 0.002, leg_h + 0.02, H - 0.02), tuple(c * 0.92 for c in c_col), **surface_opts(spec, c_name, 0.45, 0.0))
    s.part("door_right", B(cw / 2 + 0.01, W / 2 - 0.02, -D / 2 - 0.018, -D / 2 + 0.002, leg_h + 0.02, H - 0.02), tuple(c * 0.92 for c in c_col), **surface_opts(spec, c_name, 0.45, 0.0))
    l_mat = {"rough": 0.32, "metal": METALLIC.get(l_name, 0.9)}
    for i, (x, y) in enumerate([(-W / 2 + 0.1, -D / 2 + 0.08), (-W / 2 + 0.1, D / 2 - 0.08), (W / 2 - 0.1, -D / 2 + 0.08), (W / 2 - 0.1, D / 2 - 0.08)], 1):
        s.part(f"leg_{i}", TAPER(x, y, 0, leg_h + 0.004, 0.015, 0.025, 20), l_col, **l_mat)
    return s


def display_cabinet(spec):
    s = S()
    W = max(0.6, min(2.0, spec["dims"].get("w", 1.0)))
    D = max(0.3, min(0.55, spec["dims"].get("d", 0.4)))
    H = max(1.2, min(2.3, spec["dims"].get("h", 1.85)))
    t = 0.035
    levels = max(2, min(6, spec["count"] or 4))
    c_name, c_col = col(spec, 0, "charcoal")
    mat = surface_opts(spec, c_name, 0.42, 0.3)
    s.part("left", B(-W / 2, -W / 2 + t, -D / 2, D / 2, 0, H), c_col, **mat)
    s.part("right", B(W / 2 - t, W / 2, -D / 2, D / 2, 0, H), c_col, **mat)
    s.part("top", B(-W / 2, W / 2, -D / 2, D / 2, H - t, H), c_col, **mat)
    s.part("bottom", B(-W / 2, W / 2, -D / 2, D / 2, 0, 0.14), c_col, **mat)
    s.part("back", B(-W / 2 + t, W / 2 - t, D / 2 - 0.02, D / 2, 0.14, H - t), c_col, **mat)
    for i in range(levels):
        z = 0.42 + (i * (H - 0.6)) / max(1, levels)
        s.part(f"glass_shelf_{i+1}", B(-W / 2 + t, W / 2 - t, -D / 2 + 0.02, D / 2 - 0.02, z, z + 0.012), (0.75, 0.85, 0.9), rough=0.06, alpha=0.45, trans=0.6)
    s.part("glass_door", B(-W / 2 + t, W / 2 - t, -D / 2, -D / 2 + 0.012, 0.14, H - t), (0.75, 0.85, 0.9), rough=0.05, alpha=0.28, trans=0.7)
    return s


def floating_shelf(spec):
    s = S()
    W = max(0.4, min(2.8, spec["dims"].get("w", 1.0)))
    D = max(0.14, min(0.4, spec["dims"].get("d", 0.24)))
    t = 0.036
    levels = max(1, min(4, spec["count"] or 1))
    c_name, c_col = col(spec, 0, "oak")
    for i in range(levels):
        z = 1.0 + i * 0.34
        s.part(f"shelf_{i+1}", B(-W / 2, W / 2, -D / 2, D / 2, z, z + t) + " | bevel(all,0.005,1)", c_col, **surface_opts(spec, c_name, 0.5, 0.0))
    return s


def shoe_rack(spec):
    s = S()
    W = max(0.5, min(1.6, spec["dims"].get("w", 0.85)))
    D = max(0.24, min(0.45, spec["dims"].get("d", 0.32)))
    tiers = max(2, min(6, spec["count"] or 4))
    H = max(0.4, min(1.4, spec["dims"].get("h", 0.22 * tiers + 0.1)))
    c_name, c_col = col(spec, 0, "walnut")
    l_name, l_col = col(spec, 1, "black")
    l_mat = {"rough": 0.35, "metal": METALLIC.get(l_name, 0.9)}
    pr = 0.015
    for i, (x, y) in enumerate([(-W / 2 + pr, -D / 2 + pr), (-W / 2 + pr, D / 2 - pr), (W / 2 - pr, -D / 2 + pr), (W / 2 - pr, D / 2 - pr)], 1):
        s.part(f"post_{i}", B(x - pr, x + pr, y - pr, y + pr, 0, H), l_col, **l_mat)
    for i in range(tiers):
        z = 0.1 + (i * (H - 0.14)) / max(1, tiers - 1)
        s.part(f"tier_{i+1}", B(-W / 2 + 0.015, W / 2 - 0.015, -D / 2 + 0.015, D / 2 - 0.015, z, z + 0.024), c_col, **surface_opts(spec, c_name, 0.55, 0.0))
    return s


def coat_rack(spec):
    s = S()
    H = max(1.4, min(2.1, spec["dims"].get("h", 1.78)))
    c_name, c_col = col(spec, 0, "black")
    p_name, p_col = col(spec, 1, "brass")
    mat = {"rough": 0.32, "metal": METALLIC.get(c_name, 0.85)}
    s.part("base", CY(0, 0, 0, 0.036, 0.22, 36), c_col, **mat)
    s.part("pole", CY(0, 0, 0.03, H, 0.02, 24), c_col, **mat)
    for i in range(6):
        a = math.radians(i * 60)
        z = H - 0.18 - (i % 2) * 0.14
        px, py = 0.14 * math.cos(a), 0.14 * math.sin(a)
        s.part(f"hook_{i+1}", B(min(0, px) - 0.01, max(0, px) + 0.01, min(0, py) - 0.01, max(0, py) + 0.01, z, z + 0.02), p_col, rough=0.25, metal=METALLIC.get(p_name, 0.9))
    return s


def floor_lamp(spec):
    s = S()
    H = max(1.2, min(2.1, spec["dims"].get("h", 1.65)))
    c_name, c_col = col(spec, 0, "brass")
    sh_name, sh_col = col(spec, 1, "cream")
    m_mat = {"rough": 0.28, "metal": METALLIC.get(c_name, 0.88)}
    s.part("base", CY(0, 0, 0, 0.032, 0.18, 36), c_col, **m_mat)
    s.part("stem", CY(0, 0, 0.03, H - 0.16, 0.014, 20), c_col, **m_mat)
    s.part("shade", TAPER(0, 0, H - 0.34, H, 0.2, 0.15, 36), sh_col, **surface_opts(spec, sh_name, 0.85, 0.0))
    s.part("bulb", f"sphere(0.045, segs=20, rings=10) | move(0,0,{_f4(H-0.2)})", (1.0, 0.9, 0.72), rough=0.2, emissive=(1.0, 0.82, 0.48))
    return s


def table_lamp(spec):
    s = S()
    H = max(0.28, min(0.75, spec["dims"].get("h", 0.48)))
    b_name, b_col = col(spec, 0, "brass")
    sh_name, sh_col = col(spec, 1, "white")
    s.part("base", TAPER(0, 0, 0, H * 0.56, 0.1, 0.055, 32), b_col, **surface_opts(spec, b_name, 0.32, METALLIC.get(b_name, 0.3)))
    s.part("stem", CY(0, 0, H * 0.54, H * 0.72, 0.012, 16), COLORS["brass"], rough=0.25, metal=0.9)
    s.part("shade", TAPER(0, 0, H * 0.58, H, 0.16, 0.11, 32), sh_col, **surface_opts(spec, sh_name, 0.86, 0.0))
    s.part("bulb", f"sphere(0.032, segs=16, rings=8) | move(0,0,{_f4(H*0.76)})", (1.0, 0.9, 0.72), rough=0.2, emissive=(1.0, 0.82, 0.48))
    return s


def kitchen_island(spec):
    s = S()
    W = max(1.2, min(3.6, spec["dims"].get("w", 2.1)))
    D = max(0.75, min(1.4, spec["dims"].get("d", 1.0)))
    H = max(0.84, min(1.05, spec["dims"].get("h", 0.92)))
    b_name, b_col = col(spec, 0, "charcoal")
    t_name, t_col = col(spec, 1, "marble")
    s.part("toe_kick", B(-W / 2 + 0.04, W / 2 - 0.04, -D / 2 + 0.12, D / 2 - 0.24, 0, 0.1), COLORS["black"], rough=0.6)
    s.part("cabinet_base", B(-W / 2 + 0.02, W / 2 - 0.02, -D / 2 + 0.05, D / 2 - 0.24, 0.1, H - 0.045), b_col, **surface_opts(spec, b_name, 0.52, 0.0))
    s.part("countertop", B(-W / 2, W / 2, -D / 2, D / 2, H - 0.045, H) + " | bevel(all,0.008,2)", t_col, **surface_opts(spec, t_name, 0.22, 0.0))
    doors = max(2, min(5, spec["count"] or 3))
    dw = (W - 0.08) / doors
    for i in range(doors):
        a = -W / 2 + 0.04 + i * dw + 0.006
        b = -W / 2 + 0.04 + (i + 1) * dw - 0.006
        s.part(f"door_{i+1}", B(a, b, -D / 2 + 0.028, -D / 2 + 0.052, 0.12, H - 0.07), tuple(c * 0.94 for c in b_col), **surface_opts(spec, b_name, 0.48, 0.0))
    return s


def mirror(spec):
    s = S()
    W = max(0.35, min(1.6, spec["dims"].get("w", 0.65)))
    H = max(0.5, min(2.2, spec["dims"].get("h", 1.7)))
    f_name, f_col = col(spec, 0, "brass")
    f_mat = {"rough": 0.28, "metal": METALLIC.get(f_name, 0.9)}
    s.part("frame", B(-W / 2, W / 2, -0.025, 0.025, 0, H) + " | bevel(all,0.01,2)", f_col, **f_mat)
    s.part("glass", B(-W / 2 + 0.032, W / 2 - 0.032, -0.03, -0.018, 0.032, H - 0.032), (0.85, 0.89, 0.93), rough=0.04, metal=0.96)
    return s


def planter(spec):
    s = S()
    H = max(0.28, min(1.6, spec["dims"].get("h", 0.46)))
    R = max(0.14, min(0.5, spec["dims"].get("w", 0.38) / 2))
    c_name, c_col = col(spec, 0, "concrete")
    s.part("pot", TAPER(0, 0, 0, H, R * 0.72, R, 32), c_col, **surface_opts(spec, c_name, 0.78, 0.0))
    s.part("soil", CY(0, 0, H - 0.04, H + 0.004, R * 0.92, 24), COLORS["espresso"], rough=0.95)
    if not re.search(r"\bvase\b", spec["text"], re.I):
        s.part("stem", CY(0, 0, H, H + R * 1.1, 0.018, 12), COLORS["brown"], rough=0.85)
        s.part("foliage_main", f"sphere({_f4(R*0.95)}, segs=20, rings=12) | move(0,0,{_f4(H+R*1.45)})", (0.16, 0.4, 0.2), rough=0.8)
        s.part("foliage_side", f"sphere({_f4(R*0.65)}, segs=18, rings=10) | move({_f4(R*0.4)},{_f4(R*0.2)},{_f4(H+R*1.15)})", (0.22, 0.48, 0.24), rough=0.8)
    return s


def rug(spec):
    s = S()
    W = max(0.8, min(6.0, spec["dims"].get("w", 2.4)))
    D = max(0.6, min(4.5, spec["dims"].get("d", 1.7)))
    c_name, c_col = col(spec, 0, "beige")
    s.part("rug", B(-W / 2, W / 2, -D / 2, D / 2, 0, 0.018) + " | bevel(all,0.006,1)", c_col, **surface_opts(spec, c_name, 0.96, 0.0))
    return s


def bathtub(spec):
    s = S()
    W = max(1.3, min(2.2, spec["dims"].get("w", 1.7)))
    D = max(0.68, min(1.1, spec["dims"].get("d", 0.82)))
    H = max(0.5, min(0.75, spec["dims"].get("h", 0.6)))
    c_name, c_col = col(spec, 0, "white")
    f_name, f_col = col(spec, 1, "brass")
    shell = cut_box(B(-W / 2, W / 2, -D / 2, D / 2, 0, H), -W / 2 + 0.08, W / 2 - 0.08, -D / 2 + 0.08, D / 2 - 0.08, 0.1, H + 0.02)
    s.part("tub", shell, c_col, **surface_opts(spec, c_name, 0.16, 0.0))
    s.part("faucet_col", CY(W / 2 + 0.08, 0, 0, H + 0.28, 0.024, 20), f_col, rough=0.22, metal=METALLIC.get(f_name, 0.95))
    s.part("spout", B(W / 2 - 0.12, W / 2 + 0.09, -0.016, 0.016, H + 0.25, H + 0.28), f_col, rough=0.22, metal=METALLIC.get(f_name, 0.95))
    return s


def sink(spec):
    s = S()
    W = max(0.5, min(1.6, spec["dims"].get("w", 0.8)))
    D = max(0.4, min(0.65, spec["dims"].get("d", 0.5)))
    H = max(0.78, min(0.95, spec["dims"].get("h", 0.85)))
    c_name, c_col = col(spec, 0, "oak")
    t_name, t_col = col(spec, 1, "white")
    s.part("vanity_cab", B(-W / 2, W / 2, -D / 2, D / 2, 0.12, H - 0.04), c_col, **surface_opts(spec, c_name, 0.5, 0.0))
    top = cut_box(B(-W / 2 - 0.01, W / 2 + 0.01, -D / 2 - 0.01, D / 2 + 0.01, H - 0.04, H + 0.04), -W * 0.28, W * 0.28, -D * 0.26, D * 0.22, H - 0.03, H + 0.06)
    s.part("basin_top", top, t_col, **surface_opts(spec, t_name, 0.15, 0.0))
    s.part("faucet", CY(0, D / 2 - 0.08, H + 0.04, H + 0.22, 0.016, 16), COLORS["chrome"], rough=0.15, metal=1.0)
    s.part("spout", B(-0.012, 0.012, D / 2 - 0.2, D / 2 - 0.08, H + 0.19, H + 0.215), COLORS["chrome"], rough=0.15, metal=1.0)
    return s


def nesting_tables(spec):
    s = S()
    _, c1 = col(spec, 0, "walnut")
    _, c2 = col(spec, 1, "black")
    sizes = [(0.46, 0.46, c1), (0.34, 0.34, c2)]
    top_t = 0.03
    for i, (r, h, colr) in enumerate(sizes, 1):
        oy = 0.0 if i == 1 else -0.34
        bev = " | bevel(top_rim,0.008,2)" if spec["detail"] else ""
        s.part(f"top_{i}", CY(0, oy, h - top_t, h, r, 64) + bev, colr, rough=0.45)
        for k in range(3):
            a = math.radians(90 + k * 120)
            lx, ly = (r - 0.07) * math.cos(a), oy + (r - 0.07) * math.sin(a)
            s.part(f"leg_{i}_{k+1}", TAPER(lx, ly, 0, h - top_t, 0.012, 0.02), (0.1, 0.1, 0.11), rough=0.3, metal=0.9)
    return s


def pendant_lamp(spec):
    s = S()
    R = spec["dims"].get("w", 0.6) / 2
    drop = spec["dims"].get("h", 1.2)
    cname, ccol = col(spec, 0, "brass")
    met = METALLIC.get(cname, 0.0)
    steps = 14 if spec["detail"] else 8
    th = 0.012
    pts_o, pts_i = [], []
    for k in range(steps + 1):
        a = (math.pi / 2) * k / steps
        pts_o.append((R * math.sin(a), R * 0.9 * math.cos(a) + drop))
        pts_i.append(((R - th) * math.sin(a), (R - th) * 0.9 * math.cos(a) + drop))
    prof = ",".join(f"({r:.4f},{z:.4f})" for r, z in (pts_o + list(reversed(pts_i))))
    z_crown = drop + R * 0.9
    ceil = z_crown + 0.55
    s.part("shade", f"revolve([{prof}], 48)", ccol, rough=0.25, metal=max(met, 0.8))
    s.part("bulb", f"sphere(0.055, segs=24, rings=12) | move(0,0,{drop + 0.02:.4f})", (1.0, 0.9, 0.7), rough=0.2, emissive=(1.0, 0.8, 0.45))
    s.part("cord", CY(0, 0, z_crown, ceil, 0.007, 12), (0.05, 0.05, 0.05), rough=0.6)
    s.part("canopy", CY(0, 0, ceil, ceil + 0.03, 0.05, 32), ccol, rough=0.3, metal=max(met, 0.6))
    return s


def villa(spec):
    s = S()
    n_floor = spec["count"] or 2
    _, cl = col(spec, 0, "white")
    _, dk = col(spec, 1, "charcoal")
    if "concrete" in spec["colors"]:
        cl = COLORS["concrete"]
    gl = (0.45, 0.62, 0.72)
    X0, X1, Y0, Y1, H = -5.0, 5.0, -3.5, 3.5, 3.0
    det = spec["detail"]
    rec = 0.25
    ground = B(X0, X1, Y0, Y1, 0, H)
    ground = cut_box(ground, -4.2, 1.2, Y0 - 0.01, Y0 + rec, 0.35, 2.7)
    ground = cut_box(ground, 2.0, 3.2, Y0 - 0.01, Y0 + rec, 0.0, 2.4)
    s.part("ground_walls", ground, cl, rough=0.8)
    s.part("glazing_ground", B(-4.2, 1.2, Y0, Y0 + rec, 0.35, 2.7), gl, rough=0.05, alpha=0.35, trans=0.6)
    s.part("front_door", B(2.0, 3.2, Y0, Y0 + rec, 0.0, 2.4), COLORS["walnut"], rough=0.5)
    ux0, ux1, uy0, uy1 = -2.0, 7.0, -3.0, 3.0
    uz0 = H
    uz1 = H + 3.0 * (1 if n_floor >= 2 else 0.0001)
    if n_floor >= 2:
        up = cut_box(B(ux0, ux1, uy0, uy1, uz0, uz1), -0.5, 4.5, uy0 - 0.01, uy0 + 0.2, uz0 + 0.5, uz1 - 0.5)
        s.part("upper_cladding", up, dk, rough=0.6)
        s.part("glazing_upper", B(-0.5, 4.5, uy0 - 0.01, uy0 + 0.2, uz0 + 0.5, uz1 - 0.5), gl, rough=0.05, alpha=0.35, trans=0.6)
        for j, y in enumerate((-2.6, 2.6), 1):
            s.part(f"col_{j}", CY(6.7, y, 0, H, 0.09, 24), (0.1, 0.1, 0.11), rough=0.35, metal=0.9)
        s.part("roof_upper", B(ux0 - 0.4, ux1 + 0.4, uy0 - 0.4, uy1 + 0.4, uz1, uz1 + 0.25), (0.78, 0.78, 0.76), rough=0.7)
        if det:
            slats = [B(ux1, ux1 + 0.06, -2.9 + 0.2 * i, -2.9 + 0.2 * i + 0.1, uz0 + 0.2, uz1 - 0.2) for i in range(29)]
            rails = [B(ux1, ux1 + 0.06, -2.9, 2.9, uz0 + 0.2, uz0 + 0.3), B(ux1, ux1 + 0.06, -2.9, 2.9, uz1 - 0.3, uz1 - 0.2)]
            s.part("slat_screen", "union([" + ", ".join(slats + rails) + "])", COLORS["oak"], rough=0.55)
    s.part("roof_ground", B(X0 - 0.3, ux0, Y0 - 0.3, Y1 + 0.3, H, H + 0.25), (0.78, 0.78, 0.76), rough=0.7)
    tz0, tz1 = -0.4, 0.0
    terr = B(-8.0, 8.0, -10.0, Y0, tz0, tz1)
    if "pool" in spec["extras"]:
        terr = cut_box(terr, -4.0, 3.5, -8.5, -5.0, tz1 - 0.3, tz1 + 0.01)
        s.part("water", B(-4.0, 3.5, -8.5, -5.0, tz1 - 0.3, tz1 - 0.05), (0.2, 0.55, 0.7), rough=0.05, alpha=0.6, trans=0.4)
    s.part("terrace", terr, (0.7, 0.68, 0.64), rough=0.9)
    if det:
        for i, x in enumerate((-6.5, 6.5), 1):
            s.part(f"planter_{i}", B(x - 0.6, x + 0.6, -4.5, -3.5, 0.0, 0.6), (0.22, 0.22, 0.22), rough=0.7)
    return s


RECIPES = {
    "sectional_sofa": sectional_sofa,
    "daybed": daybed,
    "sofa": loveseat_or_sofa,
    "office_chair": office_chair,
    "rocking_chair": rocking_chair,
    "armchair": armchair,
    "chair": chair,
    "bar_stool": bar_stool,
    "stool": stool,
    "bench": bench,
    "shoe_rack": shoe_rack,
    "coat_rack": coat_rack,
    "floor_lamp": floor_lamp,
    "table_lamp": table_lamp,
    "pendant_lamp": pendant_lamp,
    "nesting_tables": nesting_tables,
    "coffee_table": coffee_table,
    "nightstand": nightstand,
    "round_table": round_table,
    "console_table": console_table,
    "vanity": vanity,
    "kitchen_island": kitchen_island,
    "desk": desk,
    "dining_table": table,
    "bunk_bed": bunk_bed,
    "canopy_bed": canopy_bed,
    "bed": bed,
    "tv_stand": tv_stand,
    "display_cabinet": display_cabinet,
    "wardrobe": wardrobe,
    "dresser": dresser,
    "cabinet": cabinet,
    "floating_shelf": floating_shelf,
    "bookshelf": bookshelf,
    "mirror": mirror,
    "planter": planter,
    "rug": rug,
    "bathtub": bathtub,
    "sink": sink,
    "villa": villa,
}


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
