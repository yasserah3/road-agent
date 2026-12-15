"""
The Agent's learning from the training dataset (phase 2): what one set of files teaches, and what all of
them teach together.

Nothing here is a neural network. Every number is worked out directly from the files, so the same set
always gives the same result. The image methods are the three the Generate tab uses (app/analysis.py):
neighbour pixels (tone, local contrast, grain size and direction), far pixel pairs (repetition) and random
rectangles (a patch library).

A set is a folder of files: a prompt (00_Prompt.txt, "Key: value" lines) and channels NN_<Channel>.png,
each with a .txt that describes it. What the channels are tells the set's kind:

  material      BaseColor, Normal (DirectX: G is -Y), Roughness, Height, AO, Specular, Emission, Metallic
  architecture  Beauty, Albedo, Normal (camera space), Depth (near = white), AO (white = open), Lighting
  light         the same view under several lights (morning, noon, golden hour, night ...)
  model         an object sheet and a clay / wireframe sheet, six views each
  images        anything else: every picture is measured the same way

analyse_set() returns one set's result; aggregate() joins every set's result into what the agent knows:
per domain and category the typical values of each measure, the words (and two-word phrases) of every
text, and for each word how the sets that use it differ from the sets that do not ("golden hour" →
warmer, lower sun; "glossy" → lower roughness), as an effect size (Cohen's d).
"""

from __future__ import annotations

import math
import re
import time
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage as ndi

from app import analysis as AN

LEARN_VERSION = 2
IMG_EXT = {".png", ".jpg", ".jpeg", ".webp", ".bmp", ".tif", ".tiff"}
TXT_EXT = {".txt", ".md"}
SET_NAME = re.compile(r"^(?P<slug>.+?)[_ -]+day[_ -]?(?P<day>\d{1,4})[_ -]+set[_ -]?(?P<set>\d{1,4})$", re.I)
CHANNEL_FILE = re.compile(r"^(?P<num>\d{1,3})[_ -]+(?P<name>.+)$")
MAX_SIDE = 512                      # pictures are measured at most this big (enough for every measure)

# the six views of a 3D model sheet, in pixels of a 1600 x 1200 sheet (other sizes are scaled)
SHEET_SIZE = (1600, 1200)
SHEET_PANELS = {
    "front": (28, 100, 528, 578), "back": (550, 100, 1050, 578), "three_quarter": (1072, 100, 1572, 578),
    "left": (28, 634, 528, 1112), "right": (550, 634, 1050, 1112), "top": (1072, 634, 1572, 1112),
}

STOP = set("""px a an the and or nor of to in on at by for with from into onto over under as is are was were be been being
it its this that these those there here than then so such very more most less least each every all any some no not only
also just same other another per via their our your his her them they we you he she which who whom what when where while
both either neither can could should would may might must will shall do does did has have had having into upon about
off out up down etc""".split())


# ==================================================================== small helpers
def _r(v, n=4):
    try:
        f = float(v)
    except (TypeError, ValueError):
        return None
    return None if not math.isfinite(f) else round(f, n)


def srgb_to_lin(x):
    return np.where(x <= 0.04045, x / 12.92, ((x + 0.055) / 1.055) ** 2.4)


def lin_to_srgb(x):
    x = np.clip(x, 0, 1)
    return np.where(x <= 0.0031308, x * 12.92, 1.055 * np.power(x, 1 / 2.4) - 0.055)


def hex_of(rgb01):
    r, g, b = (int(round(float(c) * 255)) for c in np.clip(rgb01, 0, 1))
    return f"#{r:02x}{g:02x}{b:02x}"


def cct_of(lin_rgb):
    """Correlated colour temperature (kelvin) of a linear sRGB colour, by McCamy's formula; None if too dark
    or not a white-ish light."""
    r, g, b = (float(c) for c in lin_rgb)
    X = 0.4124 * r + 0.3576 * g + 0.1805 * b
    Y = 0.2126 * r + 0.7152 * g + 0.0722 * b
    Z = 0.0193 * r + 0.1192 * g + 0.9505 * b
    s = X + Y + Z
    if s < 1e-4:
        return None
    x, y = X / s, Y / s
    if abs(0.1858 - y) < 1e-6:
        return None
    n = (x - 0.3320) / (0.1858 - y)
    k = 449 * n ** 3 + 3525 * n ** 2 + 6823.3 * n + 5520.33
    if not 1000 <= k <= 25000:
        return None
    # a colour far from the white-light line (purple, green, strong blue) has no colour temperature
    px, py = _planck_xy(k)
    if ((x - px) ** 2 + (y - py) ** 2) ** 0.5 > 0.05:
        return None
    return int(k)


def _planck_xy(T):
    """The point of the Planckian locus (light of a glowing body) at T kelvin (Kim et al. 2002)."""
    T = min(25000.0, max(1667.0, float(T)))
    if T <= 4000:
        x = -0.2661239e9 / T ** 3 - 0.2343589e6 / T ** 2 + 0.8776956e3 / T + 0.179910
    else:
        x = -3.0258469e9 / T ** 3 + 2.1070379e6 / T ** 2 + 0.2226347e3 / T + 0.240390
    if T <= 2222:
        y = -1.1063814 * x ** 3 - 1.34811020 * x ** 2 + 2.18555832 * x - 0.20219683
    elif T <= 4000:
        y = -0.9549476 * x ** 3 - 1.37418593 * x ** 2 + 2.09137015 * x - 0.16748867
    else:
        y = 3.0817580 * x ** 3 - 5.87338670 * x ** 2 + 3.75112997 * x - 0.37001483
    return x, y


def load_picture(path: Path, max_side=MAX_SIDE):
    """A picture as display values 0..1, H x W x 3 (grey maps repeated), at most max_side; and its own size."""
    with Image.open(path) as im:
        size = im.size
        if im.mode in ("I;16", "I;16B", "I;16L", "I"):
            a = np.asarray(im).astype(np.float32)
            a /= 65535.0 if a.max() > 255 else 255.0
            g = Image.fromarray(a, "F")
            if max(size) > max_side:
                g = g.resize(_fit(size, max_side), Image.BILINEAR)
            a = np.clip(np.asarray(g, np.float32), 0, 1)
            return np.dstack([a, a, a]), size
        if im.mode == "F":
            a = np.asarray(im).astype(np.float32)
            hi = float(a.max()) or 1.0
            a = np.clip(a / hi, 0, 1)
            return np.dstack([a, a, a]), size
        im.draft("RGB", _fit(size, max_side))
        rgb = im.convert("RGB")
        if max(rgb.size) > max_side:
            rgb = rgb.resize(_fit(rgb.size, max_side), Image.BILINEAR)
        return np.asarray(rgb, np.float32) / 255.0, size


def _fit(size, side):
    w, h = size
    k = side / max(w, h) if max(w, h) > side else 1.0
    return max(1, int(round(w * k))), max(1, int(round(h * k)))


def _grey(rgb):
    return rgb @ np.array([0.2126, 0.7152, 0.0722], np.float32)


def _square256(grey):
    """The middle square of a grey picture at 256 px, 0..255 (the scale app/analysis.py works in)."""
    h, w = grey.shape
    s = min(h, w)
    y, x = (h - s) // 2, (w - s) // 2
    im = Image.fromarray((np.clip(grey[y:y + s, x:x + s], 0, 1) * 255).astype(np.uint8), "L")
    if s != 256:
        im = im.resize((256, 256), Image.BILINEAR)
    return np.asarray(im, np.float32)


# ==================================================================== text
WORD = re.compile(r"[a-z][a-z0-9']*|\d{3,5}k(?![a-z0-9])")    # 2700k: a colour temperature is a word too


ID_WORD = re.compile(r"^(day|set|v|ver|version|file|img|image)\d+$")
KEY_LINE = re.compile(r"^([A-Za-z][A-Za-z0-9 /&()_-]{0,60}?)\s*[:=]\s*(.+)$")
# lines whose value is a name or a number, not words about the picture
SKIP_KEYS = {"set", "set_name", "name", "id", "file", "files", "day", "date", "version", "resolution", "size"}
BREAK = re.compile(r"[,.;:!?()\[\]{}\"\n|/]+")


def _key(text):
    return re.sub(r"[^a-z0-9]+", "_", str(text).lower()).strip("_")[:60]


def words_of(text):
    """The words of a text (lower case, hyphenated words split) with the stop words, numbers, names such as
    day01 and the breaks between parts (commas, full stops, lines) marked as None."""
    out = []
    for part in BREAK.split(str(text or "").lower().replace("-", " ").replace("_", " ")):
        for m in WORD.finditer(part):
            w = m.group(0).strip("'")
            if len(w) < 2 or w.isdigit() or w in STOP or ID_WORD.match(w):
                out.append(None)
                continue
            out.append(w)
        out.append(None)
    return out


def text_for_words(body):
    """The words worth learning in a text file: the values of its "Key: value" lines (not the keys, and not
    names such as the set's own) and its other lines."""
    out = []
    for line in str(body or "").splitlines():
        line = line.strip().lstrip("-*• ").strip()
        m = KEY_LINE.match(line)
        if m:
            if _key(m.group(1)) in SKIP_KEYS:
                continue
            out.append(m.group(2))
        else:
            out.append(line)
    return "\n".join(out)


def count_text(text, words, phrases):
    seq = words_of(text)
    for i, w in enumerate(seq):
        if w is None:
            continue
        words[w] = words.get(w, 0) + 1
        if i + 1 < len(seq) and seq[i + 1] is not None:
            p = w + " " + seq[i + 1]
            phrases[p] = phrases.get(p, 0) + 1


def parse_prompt(text):
    """00_Prompt.txt: "Key: value" lines (keys lower case with underscores); other lines kept as notes."""
    out, notes = {}, []
    for line in str(text or "").splitlines():
        line = line.strip().lstrip("-*• ").strip()
        if not line:
            continue
        m = KEY_LINE.match(line)
        if m:
            key = _key(m.group(1))
            if key and key not in out:
                out[key] = m.group(2).strip()[:1000]
                continue
        notes.append(line[:400])
    if notes:
        out["notes"] = " ".join(notes)[:2000]
    return out


def read_text(path: Path, limit=20000):
    try:
        return path.read_text(encoding="utf-8", errors="replace")[:limit]
    except OSError:
        return ""


# ==================================================================== what a set is
def set_name_parts(name):
    m = SET_NAME.match(name.strip())
    if not m:
        return {"slug": name, "day": None, "set": None}
    return {"slug": m.group("slug"), "day": int(m.group("day")), "set": int(m.group("set"))}


def channel_of(filename):
    stem = Path(filename).stem
    m = CHANNEL_FILE.match(stem)
    name = m.group("name") if m else stem
    return {"num": int(m.group("num")) if m else None, "name": name,
            "key": re.sub(r"[^a-z0-9]+", "_", name.lower()).strip("_")}


def set_kind(domain, category, channel_keys):
    keys = " ".join(channel_keys)
    where = (domain + " " + category).lower()
    if "sheet" in keys:
        return "model"
    if ("basecolor" in keys or "base_color" in keys) or ("roughness" in keys and "metal" in keys):
        return "material"
    if "beauty" in keys and ("albedo" in keys or "depth" in keys):
        return "architecture"
    if "light" in where or any(t in keys for t in ("morning", "noon", "golden", "night", "dusk", "dawn")):
        return "light"
    return "images"


def channel_kind(key, kind):
    if kind == "light":
        return "light_state"
    if "sheet" in key:
        return "clay_sheet" if ("clay" in key or "wire" in key) else "object_sheet"
    if "preview" in key:
        return "preview"
    if "normal" in key:
        return "normal"
    if "depth" in key:
        return "depth"
    if "ambient" in key or "occlusion" in key or key in ("ao",):
        return "ao"
    if "rough" in key:
        return "roughness"
    if "metal" in key:
        return "metallic"
    if "height" in key or "displac" in key or "bump" in key:
        return "height"
    if "specular" in key or key == "spec":
        return "specular"
    if "emiss" in key or "emit" in key:
        return "emission"
    if "beauty" in key or "final" in key or "render" in key:
        return "beauty"
    if "light" in key or "reflection" in key:
        return "lighting"
    if "albedo" in key or "basecolor" in key or "base_color" in key or "diffuse" in key or "color" in key or "colour" in key:
        return "color"
    return "image"


# ==================================================================== picture measures
def colour_measures(rgb):
    """What any picture shows: brightness, contrast, colour, temperature, shadows and highlights."""
    lin = srgb_to_lin(rgb)
    grey_lin = _grey(lin)
    grey = _grey(rgb)
    mean_lin = lin.reshape(-1, 3).mean(0)
    p5, p50, p95 = (float(v) for v in np.percentile(grey, [5, 50, 95]))
    mx, mn = rgb.max(2), rgb.min(2)
    sat = np.where(mx > 1e-4, (mx - mn) / np.maximum(mx, 1e-4), 0)
    rg = rgb[..., 0] - rgb[..., 1]
    yb = 0.5 * (rgb[..., 0] + rgb[..., 1]) - rgb[..., 2]
    colourful = math.hypot(float(rg.std()), float(yb.std())) + 0.3 * math.hypot(float(rg.mean()), float(yb.mean()))
    return {
        "brightness": _r(grey_lin.mean()), "luma": _r(grey.mean()), "p5": _r(p5), "p50": _r(p50), "p95": _r(p95),
        "contrast": _r(p95 - p5), "saturation": _r(sat.mean()), "colourfulness": _r(colourful),
        "warmth": _r((mean_lin[0] - mean_lin[2]) / (float(mean_lin.sum()) + 1e-6)), "cct": cct_of(mean_lin),
        "shadow_share": _r((grey < 0.08).mean()), "highlight_share": _r((grey > 0.92).mean()),
        "mean_colour": hex_of(lin_to_srgb(mean_lin)),
    }


def palette_of(rgb, n=5):
    """The picture's main colours, with their share (median cut on a small copy)."""
    small = Image.fromarray((np.clip(rgb, 0, 1) * 255).astype(np.uint8)).resize((64, 64), Image.BILINEAR)
    q = small.quantize(n, method=Image.Quantize.MEDIANCUT)
    pal = q.getpalette()[: n * 3]
    counts = sorted(q.getcolors() or [], reverse=True)
    out = []
    for c, i in counts[:n]:
        r, g, b = pal[i * 3: i * 3 + 3]
        out.append({"colour": f"#{r:02x}{g:02x}{b:02x}", "share": _r(c / 4096, 3)})
    return out


def texture_measures(rgb):
    """Method 1 and 2 of app/analysis.py on the middle square: grain, local contrast, direction, repetition."""
    g = _square256(_grey(rgb))
    nb = AN.neighbour_stats(g)
    per = AN.periodicity(g)
    period = per.get("period_px")
    return {
        "local_contrast": _r(nb["local_contrast"], 3), "grain": _r(nb["grain"], 3), "grain_size": nb["grain_size_px"],
        "anisotropy": _r(nb["anisotropy"], 3), "direction_deg": nb["direction_deg"],
        "repeat": 1 if per.get("repeats") else 0, "repeat_frac": _r(period / 256, 3) if period else None,
        "repeat_strength": _r(max((v.get("strength", 0) for v in per.values() if isinstance(v, dict)), default=0), 3),
    }


def value_measures(rgb):
    """A grey map (roughness, metallic, height, AO, specular, depth): its values 0..1."""
    g = _grey(rgb)
    p5, p50, p95 = (float(v) for v in np.percentile(g, [5, 50, 95]))
    return {"mean": _r(g.mean()), "std": _r(g.std()), "p5": _r(p5), "p50": _r(p50), "p95": _r(p95)}


def normal_measures(rgb, directx):
    """A normal map: how bumpy it is (the mean tilt away from flat) and which way it leans."""
    n = rgb * 2.0 - 1.0
    if directx:
        n[..., 1] = -n[..., 1]
    tilt = np.sqrt(n[..., 0] ** 2 + n[..., 1] ** 2)
    return {"bumpiness": _r(tilt.mean()), "flat_share": _r((tilt < 0.05).mean()), "z": _r(n[..., 2].mean()),
            "lean_x": _r(n[..., 0].mean()), "lean_y": _r(n[..., 1].mean()), "convention": "directx" if directx else "opengl"}


def emission_measures(rgb):
    g = _grey(rgb)
    on = g > 0.1
    share = float(on.mean())
    out = {"share": _r(share), "brightness": _r(g.mean())}
    if share > 0:
        out["colour"] = hex_of(rgb[on].mean(0))
    return out


def silhouette(panel):
    """The object in one view of a sheet: pixels that differ from the panel's background (its border)."""
    h, w = panel.shape[:2]
    b = max(2, min(h, w) // 60)
    border = np.concatenate([panel[:b].reshape(-1, 3), panel[-b:].reshape(-1, 3), panel[:, :b].reshape(-1, 3), panel[:, -b:].reshape(-1, 3)])
    bg = np.median(border, 0)
    diff = np.abs(panel - bg).max(2)
    mask = ndi.binary_opening(diff > 0.07, iterations=2)
    lab, n = ndi.label(mask)
    if n:
        sizes = ndi.sum(mask, lab, range(1, n + 1))
        keep = [i + 1 for i, s in enumerate(sizes) if s >= 0.002 * mask.size]
        mask = np.isin(lab, keep)
    return mask, bg


def sheet_measures(path: Path):
    """The six views of a model sheet: each view's outline box, fill and share; the object's proportions."""
    with Image.open(path) as im:
        full = np.asarray(im.convert("RGB"), np.float32) / 255.0
    H, W = full.shape[:2]
    sx, sy = W / SHEET_SIZE[0], H / SHEET_SIZE[1]
    views = {}
    for name, (x1, y1, x2, y2) in SHEET_PANELS.items():
        a, b, c, d = int(x1 * sx), int(y1 * sy), int(x2 * sx), int(y2 * sy)
        panel = full[b:d, a:c]
        if panel.size == 0:
            continue
        step = max(1, int(max(panel.shape[:2]) / 256))
        panel = panel[::step, ::step]
        mask, bg = silhouette(panel)
        ph, pw = mask.shape
        if not mask.any():
            views[name] = {"found": False}
            continue
        ys, xs = np.nonzero(mask)
        bw, bh = (xs.max() - xs.min() + 1), (ys.max() - ys.min() + 1)
        views[name] = {"found": True, "w": _r(bw / pw, 3), "h": _r(bh / ph, 3), "fill": _r(mask.sum() / (bw * bh), 3),
                       "share": _r(mask.mean(), 3), "background": hex_of(bg),
                       "colour": hex_of(panel[mask].mean(0))}
    out = {"views": views}
    fr = views.get("front") or {}
    side = next((views[k] for k in ("left", "right") if (views.get(k) or {}).get("found")), None)
    top = views.get("top") or {}
    if fr.get("found") and fr["h"]:
        out["w_h"] = _r(fr["w"] / fr["h"], 3)
        if side:
            out["d_h"] = _r(side["w"] / fr["h"], 3)
        elif top.get("found") and fr["w"]:
            out["d_h"] = _r(top["h"] / fr["h"], 3)
        out["fill"] = fr["fill"]
    return out


# ==================================================================== one set
def analyse_set(folder: Path, info: dict, patches_dir: Path | None = None) -> dict:
    """What one set teaches. info: {key, domain, category, name}. Returns a dict that is saved as JSON."""
    t0 = time.time()
    folder = Path(folder)
    files = sorted(p for p in folder.iterdir() if p.is_file())
    pics = [p for p in files if p.suffix.lower() in IMG_EXT]
    texts = [p for p in files if p.suffix.lower() in TXT_EXT]
    chans = {p: channel_of(p.name) for p in pics}
    kind = set_kind(info.get("domain", ""), info.get("category", ""), [c["key"] for c in chans.values()])
    words, phrases = {}, {}
    prompt = {}
    channel_text = {}
    for t in texts:
        body = read_text(t)
        count_text(text_for_words(body), words, phrases)
        if t.stem.lower().lstrip("0_- ").startswith("prompt") or t.stem.startswith("00"):
            prompt = parse_prompt(body)
        else:
            channel_text[channel_of(t.name)["key"]] = body.strip()[:600]
    # the folder's own name and its category are words of the set too
    count_text(info.get("category", "").replace("_", " "), words, phrases)

    channels, by_kind, errors = [], {}, []
    for p in pics:
        ch = chans[p]
        ck = channel_kind(ch["key"], kind)
        entry = {"file": p.name, "channel": ch["name"], "key": ch["key"], "kind": ck}
        try:
            if ck in ("object_sheet", "clay_sheet"):
                with Image.open(p) as im:
                    entry["size"] = list(im.size)
                entry["m"] = sheet_measures(p)
            else:
                rgb, size = load_picture(p)
                entry["size"] = list(size)
                m = colour_measures(rgb)
                if ck in ("color", "beauty", "albedo", "preview", "image", "light_state", "lighting"):
                    m["palette"] = palette_of(rgb)
                if ck in ("color", "height", "image"):
                    m.update(texture_measures(rgb))
                if ck in ("roughness", "metallic", "height", "ao", "specular", "depth"):
                    m["values"] = value_measures(rgb)
                if ck == "normal":
                    m["normal"] = normal_measures(rgb, "directx" in ch["key"] or "dx" == ch["key"][-2:])
                if ck == "emission":
                    m["emission"] = emission_measures(rgb)
                entry["m"] = m
                entry["_rgb"] = rgb
                if ck == "color" and patches_dir is not None and min(rgb.shape[:2]) >= 96:
                    lib = AN.patch_library((rgb * 255).astype(np.uint8), count=16, size=64, seed=7)
                    if lib.get("count"):
                        patches_dir.mkdir(parents=True, exist_ok=True)
                        sheet = patches_dir / (re.sub(r"[^A-Za-z0-9_-]+", "_", info.get("key", folder.name))[-120:] + ".png")
                        AN.contact_sheet(lib["_patches"], sheet, cols=8)
                        m["patches"] = {"count": lib["count"], "size": lib["size_px"], "sheet": sheet.name}
        except Exception as e:      # one broken picture must not stop the set
            errors.append(f"{p.name}: {e}")
            entry["error"] = str(e)[:200]
        if ch["key"] in channel_text:
            entry["text"] = channel_text[ch["key"]]
        channels.append(entry)
        by_kind.setdefault(ck, entry)

    summary = {}
    # architecture: the light a picture gets, from beauty over albedo
    if "beauty" in by_kind and ("color" in by_kind or "albedo" in by_kind):
        b, a = by_kind["beauty"].get("_rgb"), (by_kind.get("albedo") or by_kind.get("color")).get("_rgb")
        if b is not None and a is not None:
            hh, ww = min(b.shape[0], a.shape[0]), min(b.shape[1], a.shape[1])
            bl = _grey(srgb_to_lin(_resize(b, ww, hh)))
            al = _grey(srgb_to_lin(_resize(a, ww, hh)))
            summary["lighting.ratio"] = _r(bl.mean() / max(al.mean(), 1e-4))
            summary["lighting.shadow_share"] = _r((bl / np.maximum(al, 0.02) < 0.25).mean())
    for c in channels:
        c.pop("_rgb", None)
    for ck, c in by_kind.items():
        m = c.get("m") or {}
        if ck in ("object_sheet", "clay_sheet"):
            if ck == "object_sheet" or "model.w_h" not in summary:
                for k in ("w_h", "d_h", "fill"):
                    if m.get(k) is not None:
                        summary["model." + k] = m[k]
            continue
        if ck == "light_state":
            continue
        for k in ("brightness", "contrast", "saturation", "warmth", "cct", "shadow_share", "colourfulness",
                  "grain", "local_contrast", "anisotropy", "repeat_strength", "repeat_frac"):
            if m.get(k) is not None and ck in ("color", "beauty", "image", "preview", "lighting"):
                summary[f"{ck}.{k}"] = m[k]
        for k in ("mean", "std"):
            if (m.get("values") or {}).get(k) is not None:
                summary[f"{ck}.{k}"] = m["values"][k]
        if m.get("normal"):
            summary["normal.bumpiness"] = m["normal"]["bumpiness"]
        if m.get("emission"):
            summary["emission.share"] = m["emission"]["share"]
    if kind == "light":
        states = [c for c in channels if c["kind"] == "light_state" and c.get("m")]
        for c in states:
            for k in ("brightness", "contrast", "warmth", "cct", "shadow_share", "highlight_share", "saturation"):
                if c["m"].get(k) is not None:
                    summary[f"{c['key']}.{k}"] = c["m"][k]
        for k in ("brightness", "contrast", "warmth", "cct", "shadow_share"):
            vals = [c["m"][k] for c in states if c["m"].get(k) is not None]
            if vals:
                summary[f"light.{k}"] = _r(float(np.mean(vals)))
    summary = {k: v for k, v in summary.items() if isinstance(v, (int, float)) and math.isfinite(v)}

    thumb = next((c["file"] for kk in ("preview", "beauty", "color", "object_sheet", "light_state", "image")
                  for c in channels if c["kind"] == kk and not c.get("error")), None)
    return {
        "v": LEARN_VERSION, "key": info.get("key"), "domain": info.get("domain"), "category": info.get("category"),
        "name": info.get("name") or folder.name, **set_name_parts(info.get("name") or folder.name),
        "kind": kind, "prompt": prompt, "words": words, "phrases": dict(sorted(phrases.items(), key=lambda x: -x[1])[:80]),
        "channels": channels, "summary": summary, "thumb": thumb, "files": len(files), "errors": errors,
        "seconds": _r(time.time() - t0, 2), "learned": time.time(),
    }


def _resize(rgb, w, h):
    if rgb.shape[1] == w and rgb.shape[0] == h:
        return rgb
    im = Image.fromarray((np.clip(rgb, 0, 1) * 255).astype(np.uint8)).resize((w, h), Image.BILINEAR)
    return np.asarray(im, np.float32) / 255.0


# ==================================================================== everything together
def _stats(vals):
    a = np.asarray(vals, np.float64)
    return {"mean": _r(a.mean()), "std": _r(a.std()), "min": _r(a.min()), "max": _r(a.max()), "n": int(a.size)}


def aggregate(results: list) -> dict:
    """Every set's result joined: categories with their typical values, the words, phrases and word effects."""
    domains, vocab, phrases = {}, {}, {}
    files = 0
    light_presets = {}
    for r in results:
        files += int(r.get("files") or 0)
        d = domains.setdefault(r.get("domain") or "Other", {"sets": 0, "categories": {}})
        d["sets"] += 1
        c = d["categories"].setdefault(r.get("category") or "Other", {"sets": 0, "kind": r.get("kind"), "days": set(), "_m": {}, "_words": {}, "_pal": {}})
        c["sets"] += 1
        if r.get("day") is not None:
            c["days"].add(r["day"])
        for k, v in (r.get("summary") or {}).items():
            c["_m"].setdefault(k, []).append(v)
        for w, n in (r.get("words") or {}).items():
            e = vocab.setdefault(w, [0, 0])
            e[0] += n
            e[1] += 1
            c["_words"][w] = c["_words"].get(w, 0) + 1
        for p, n in (r.get("phrases") or {}).items():
            phrases[p] = phrases.get(p, 0) + n
        main = next((ch for kk in ("color", "beauty", "preview", "object_sheet", "image") for ch in r.get("channels") or [] if ch.get("kind") == kk), None)
        for p in ((main or {}).get("m") or {}).get("palette") or []:
            c["_pal"][p["colour"]] = c["_pal"].get(p["colour"], 0) + (p.get("share") or 0)
        if r.get("kind") == "light":
            for ch in r.get("channels") or []:
                m = ch.get("m") or {}
                if ch.get("kind") != "light_state" or not m:
                    continue
                lp = light_presets.setdefault(ch["key"], {"name": ch["channel"], "_m": {}})
                for k in ("brightness", "contrast", "warmth", "cct", "shadow_share", "highlight_share", "saturation"):
                    if m.get(k) is not None:
                        lp["_m"].setdefault(k, []).append(m[k])
                if m.get("mean_colour"):
                    lp.setdefault("_colours", []).append(m["mean_colour"])
    for d in domains.values():
        for c in d["categories"].values():
            c["days"] = sorted(c["days"])
            c["measures"] = {k: _stats(v) for k, v in sorted(c.pop("_m").items())}
            c["words"] = [w for w, _ in sorted(c.pop("_words").items(), key=lambda x: -x[1])[:24]]
            c["palette"] = [col for col, _ in sorted(c.pop("_pal").items(), key=lambda x: -x[1])[:8]]
    presets = {}
    for key, lp in light_presets.items():
        presets[key] = {"name": lp["name"], **{k: _stats(v)["mean"] for k, v in lp["_m"].items()},
                        "n": max((len(v) for v in lp["_m"].values()), default=0),
                        "colour": (lp.get("_colours") or [None])[0]}
    return {
        "v": LEARN_VERSION, "updated": time.time(), "sets": len(results), "files": files,
        "domains": domains, "vocabulary": vocab,
        "phrases": dict(sorted(phrases.items(), key=lambda x: -x[1])[:3000]),
        "effects": word_effects(results), "light_presets": presets,
    }


def word_effects(results: list, min_sets=3, min_d=0.8, max_words=1500, per_word=6, limit=600):
    """For each word, how the sets of a domain that use it differ from those that do not (Cohen's d)."""
    out = []
    by_domain = {}
    for r in results:
        by_domain.setdefault(r.get("domain") or "Other", []).append(r)
    for domain, rs in by_domain.items():
        n = len(rs)
        if n < 2 * min_sets:
            continue
        keys = sorted({k for r in rs for k in (r.get("summary") or {})})
        df = {}
        for r in rs:
            for w in (r.get("words") or {}):
                df[w] = df.get(w, 0) + 1
        cand = [w for w, c in df.items() if min_sets <= c <= n - min_sets]
        cand = sorted(cand, key=lambda w: -df[w])[:max_words]
        if not cand or not keys:
            continue
        widx = {w: i for i, w in enumerate(cand)}
        W = np.zeros((n, len(cand)), np.float64)
        M = np.full((n, len(keys)), np.nan)
        for i, r in enumerate(rs):
            for w in (r.get("words") or {}):
                j = widx.get(w)
                if j is not None:
                    W[i, j] = 1.0
            s = r.get("summary") or {}
            for j, k in enumerate(keys):
                if k in s:
                    M[i, j] = s[k]
        best = {}
        for j, k in enumerate(keys):
            col = M[:, j]
            ok = ~np.isnan(col)
            if ok.sum() < 2 * min_sets:
                continue
            x = np.where(ok, col, 0.0)
            V = W * ok[:, None]                       # sets that have both the word and this measure
            nw = V.sum(0)
            no = ok.sum() - nw
            sw = V.T @ x
            sw2 = V.T @ (x * x)
            st, st2 = x[ok].sum(), (x[ok] ** 2).sum()
            so, so2 = st - sw, st2 - sw2
            good = (nw >= min_sets) & (no >= min_sets)
            with np.errstate(invalid="ignore", divide="ignore"):
                mw, mo = sw / nw, so / no
                vw = np.maximum(sw2 / nw - mw * mw, 0)
                vo = np.maximum(so2 / no - mo * mo, 0)
                pooled = np.sqrt(((nw - 1) * vw + (no - 1) * vo) / np.maximum(nw + no - 2, 1))
                dval = (mw - mo) / pooled
            spread = float(np.nanstd(x[ok])) or 1.0
            for wi in np.nonzero(good & np.isfinite(dval) & (np.abs(dval) >= min_d) & (pooled > 1e-3 * spread))[0]:
                w = cand[wi]
                e = {"word": w, "domain": domain, "measure": k, "d": _r(max(-50.0, min(50.0, float(dval[wi]))), 2), "with": _r(mw[wi]), "without": _r(mo[wi]),
                     "n_with": int(nw[wi]), "n_without": int(no[wi])}
                best.setdefault(w, []).append(e)
        for w, es in best.items():
            out.extend(sorted(es, key=lambda e: -abs(e["d"]))[:per_word])
    return sorted(out, key=lambda e: -abs(e["d"]))[:limit]


def gained(old: dict | None, new: dict) -> dict:
    """What a run added: new words, domains and categories, values that moved, new word effects."""
    old = old or {}
    ov = old.get("vocabulary") or {}
    new_words = sorted((w for w in (new.get("vocabulary") or {}) if w not in ov), key=lambda w: -new["vocabulary"][w][1])
    cats_old = {(d, c) for d, dd in (old.get("domains") or {}).items() for c in dd.get("categories", {})}
    cats_new = [(d, c) for d, dd in (new.get("domains") or {}).items() for c in dd.get("categories", {})]
    moved = []
    for d, dd in (new.get("domains") or {}).items():
        for c, cc in dd.get("categories", {}).items():
            oc = ((old.get("domains") or {}).get(d) or {}).get("categories", {}).get(c)
            if not oc:
                continue
            for k, s in cc.get("measures", {}).items():
                o = (oc.get("measures") or {}).get(k)
                if not o or (o.get("n") or 0) < 3 or o.get("mean") is None or s.get("mean") is None:
                    continue
                scale = max(abs(o["mean"]), o.get("std") or 0, 1e-3)
                rel = (s["mean"] - o["mean"]) / scale
                if abs(rel) >= 0.1:
                    moved.append({"domain": d, "category": c, "measure": k, "from": o["mean"], "to": s["mean"], "change": _r(rel, 3)})
    oe = {(e["word"], e["domain"], e["measure"]) for e in old.get("effects") or []}
    new_effects = [e for e in new.get("effects") or [] if (e["word"], e["domain"], e["measure"]) not in oe]
    return {
        "new_words": new_words[:60], "new_word_count": len(new_words),
        "new_categories": [f"{d} › {c}" for d, c in cats_new if (d, c) not in cats_old],
        "sets_before": old.get("sets") or 0, "sets_after": new.get("sets") or 0,
        "moved": sorted(moved, key=lambda m: -abs(m["change"]))[:30],
        "new_effects": new_effects[:30], "new_effect_count": len(new_effects),
    }
