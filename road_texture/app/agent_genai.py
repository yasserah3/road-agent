"""Agent media phase 3: pictures (and video frames) from AI models the user sets up.

Nothing is sent anywhere until a provider is chosen in the AI settings window (the Agent's “set up AI”).

Providers
- ``a1111``   Automatic1111 / Forge on this PC or the network: ``/sdapi/v1/txt2img``, ``/sdapi/v1/img2img``,
              ControlNet (depth) through ``alwayson_scripts`` when a ControlNet model is named.
- ``comfyui`` ComfyUI: a simple checkpoint graph is built for pictures (txt2img / img2img), or the user's own
              workflow (API format JSON) with placeholders ``{{prompt}}``, ``{{negative}}``, ``{{seed}}``,
              ``{{width}}``, ``{{height}}``, ``{{steps}}``, ``{{cfg}}``, ``{{strength}}``, ``{{frames}}``, ``{{fps}}``,
              ``{{image}}`` (an uploaded picture's name); a video workflow is used the same way. The outputs
              (images, gifs, videos) are read from ``/history`` and ``/view``.
- ``openai``  OpenAI images (``/v1/images/generations``, ``/v1/images/edits``) with the user's own key.
- ``stability`` Stability AI (``/v2beta/stable-image/generate/{core|sd3|ultra}``, ``/control/structure`` for
              a guide picture) with the user's own key.

Settings: ``<workspace>/agent/genai/settings.json``; keys: ``<workspace>/agent/genai/keys.json`` (never sent
back to the page: the page only learns whether a key is saved; each key is sent only to its own service).
``RTA_OPENAI_API`` / ``RTA_STABILITY_API`` point the online services elsewhere (tests).

Routes (POST ones only from the program's own page on this computer):
GET  /api/agent/genai/settings
POST /api/agent/genai/settings  {provider, urls, models, options, workflows, keys: {name: "…" | null}}
POST /api/agent/genai/test      {provider?}
POST /api/agent/genai/generate  {provider?, mode: txt2img|img2img, prompt, negative, width, height, seed, steps,
                                 cfg, strength, image (data URL), guide (data URL, depth), guide_strength, count}
                                 → {images: [data URLs], seed, provider, model, ms}
POST /api/agent/genai/video     {prompt, negative, width, height, seed, frames, fps, image?} → {videos | images}
"""
from __future__ import annotations

import base64
import binascii
import json
import os
import random
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
import uuid
from pathlib import Path

from fastapi import HTTPException, Request

PROVIDERS = ("none", "a1111", "comfyui", "openai", "stability", "custom")
KEY_NAMES = ("openai", "stability", "custom")
DEFAULTS = {
    "provider": "none",
    "urls": {"a1111": "http://127.0.0.1:7860", "comfyui": "http://127.0.0.1:8188", "custom": ""},
    "models": {"openai": "gpt-image-1", "stability": "core", "custom": "", "comfyui_checkpoint": "", "a1111_controlnet": "", "a1111_checkpoint": ""},
    "options": {"steps": 28, "cfg": 6.5, "sampler": "DPM++ 2M", "scheduler": "karras", "strength": 0.45, "guide_strength": 0.7, "timeout": 300},
    "workflows": {"comfyui_image": "", "comfyui_video": ""},
}
MAX_PICTURE = 32 * 1024 * 1024
LOCK = threading.Lock()


def openai_base() -> str:
    return (os.environ.get("RTA_OPENAI_API") or "https://api.openai.com").rstrip("/")


def stability_base() -> str:
    return (os.environ.get("RTA_STABILITY_API") or "https://api.stability.ai").rstrip("/")


# ------------------------------------------------------------------ settings
class Store:
    def __init__(self, work: Path):
        self.dir = Path(work) / "agent" / "genai"

    def _read(self, name: str) -> dict:
        try:
            d = json.loads((self.dir / name).read_text("utf-8"))
            return d if isinstance(d, dict) else {}
        except (OSError, ValueError):
            return {}

    def _write(self, name: str, data: dict):
        self.dir.mkdir(parents=True, exist_ok=True)
        tmp = self.dir / (name + ".part")
        tmp.write_text(json.dumps(data, indent=1), "utf-8")
        if name == "keys.json":
            try:
                os.chmod(tmp, 0o600)
            except OSError:
                pass
        os.replace(tmp, self.dir / name)

    def settings(self) -> dict:
        s = self._read("settings.json")
        out = {}
        for k, v in DEFAULTS.items():
            out[k] = {**v, **(s.get(k) or {})} if isinstance(v, dict) else s.get(k, v)
        if out["provider"] not in PROVIDERS:
            out["provider"] = "none"
        return out

    def keys(self) -> dict:
        return {k: v for k, v in self._read("keys.json").items() if k in KEY_NAMES and isinstance(v, str) and v}

    def public(self) -> dict:
        s = self.settings()
        keys = self.keys()
        s["keys_set"] = {k: k in keys for k in KEY_NAMES}
        s["ready"] = ready(s, keys)
        return s

    def save(self, body: dict) -> dict:
        s = self.settings()
        if "provider" in body:
            if body["provider"] not in PROVIDERS:
                raise ValueError("Unknown AI provider.")
            s["provider"] = body["provider"]
        for group in ("urls", "models", "workflows"):
            for k, v in (body.get(group) or {}).items():
                if k in DEFAULTS[group] and isinstance(v, str):
                    v = v.strip()
                    if group == "urls" and v:
                        p = urllib.parse.urlparse(v)
                        if p.scheme not in ("http", "https") or not p.netloc:
                            raise ValueError(f"The address for {k} must start with http:// or https://.")
                        v = v.rstrip("/")
                    if group == "workflows" and v:
                        try:
                            if not isinstance(json.loads(v), dict):
                                raise ValueError
                        except ValueError:
                            raise ValueError("A ComfyUI workflow must be the API-format JSON (Save (API) in ComfyUI).")
                    s[group][k] = v[:400000]
        for k, v in (body.get("options") or {}).items():
            if k in DEFAULTS["options"]:
                if isinstance(DEFAULTS["options"][k], str):
                    s["options"][k] = str(v)[:60]
                else:
                    try:
                        s["options"][k] = float(v)
                    except (TypeError, ValueError):
                        pass
        self._write("settings.json", s)
        if isinstance(body.get("keys"), dict):
            keys = self.keys()
            for k, v in body["keys"].items():
                if k not in KEY_NAMES:
                    continue
                if v is None:
                    keys.pop(k, None)
                elif isinstance(v, str) and v.strip():
                    keys[k] = v.strip()[:400]
            self._write("keys.json", keys)
        return self.public()


def ready(s: dict, keys: dict) -> bool:
    p = s.get("provider")
    if p in ("a1111", "comfyui"):
        return bool(s["urls"].get(p))
    if p == "custom":
        return "custom" in keys and bool(s["urls"].get("custom"))
    if p in KEY_NAMES:
        return p in keys
    return False


# ------------------------------------------------------------------ HTTP helpers (stdlib only)
def _http(method: str, url: str, *, data: bytes | None = None, headers: dict | None = None, timeout: float = 60):
    req = urllib.request.Request(url, data=data, method=method, headers=headers or {})
    try:
        with _opener(url).open(req, timeout=timeout) as r:
            return r.status, r.headers.get("Content-Type", ""), r.read()
    except urllib.error.HTTPError as e:
        body = e.read()[:4000]
        raise ProviderError(_said(e.code, body))
    except urllib.error.URLError as e:
        raise ProviderError(f"Could not reach {urllib.parse.urlparse(url).netloc}: {getattr(e, 'reason', e)}.")
    except TimeoutError:
        raise ProviderError(f"{urllib.parse.urlparse(url).netloc} did not answer in time.")


_DIRECT = urllib.request.build_opener(urllib.request.ProxyHandler({}))
_PROXIED = urllib.request.build_opener()


def _opener(url: str):
    """A model on this PC or the home network is reached directly, not through a proxy set for the internet."""
    import ipaddress
    host = (urllib.parse.urlparse(url).hostname or "").lower()
    if host in ("localhost",) or host.endswith(".local"):
        return _DIRECT
    try:
        ip = ipaddress.ip_address(host)
        return _DIRECT if ip.is_loopback or ip.is_private or ip.is_link_local else _PROXIED
    except ValueError:
        return _PROXIED


class ProviderError(Exception):
    pass


def _said(code: int, body: bytes) -> str:
    msg = ""
    try:
        d = json.loads(body)
        e = d.get("error") if isinstance(d, dict) else None
        msg = (e.get("message") if isinstance(e, dict) else e) or d.get("message") or d.get("detail") or (d.get("errors") or [""])[0]
        if isinstance(msg, (dict, list)):
            msg = json.dumps(msg)[:300]
    except (ValueError, AttributeError, TypeError):
        msg = body.decode("utf-8", "replace")[:300]
    if code in (401, 403):
        return f"The service refused the key ({code}): {msg or 'check the key in the AI settings'}."
    return f"The service answered {code}: {msg or 'no reason given'}."


def _json(method: str, url: str, body=None, headers=None, timeout=60):
    h = {"Accept": "application/json", **(headers or {})}
    data = None
    if body is not None:
        data = json.dumps(body).encode()
        h["Content-Type"] = "application/json"
    _, _, raw = _http(method, url, data=data, headers=h, timeout=timeout)
    try:
        return json.loads(raw or b"{}")
    except ValueError:
        raise ProviderError("The service answered with something that is not JSON.")


def _multipart(fields: dict, files: dict) -> tuple[bytes, str]:
    b = "----rta" + uuid.uuid4().hex
    out = []
    for k, v in fields.items():
        if v is None:
            continue
        out += [f"--{b}\r\n".encode(), f'Content-Disposition: form-data; name="{k}"\r\n\r\n'.encode(), str(v).encode(), b"\r\n"]
    for k, (name, data, mime) in files.items():
        out += [f"--{b}\r\n".encode(), f'Content-Disposition: form-data; name="{k}"; filename="{name}"\r\n'.encode(),
                f"Content-Type: {mime}\r\n\r\n".encode(), data, b"\r\n"]
    out.append(f"--{b}--\r\n".encode())
    return b"".join(out), f"multipart/form-data; boundary={b}"


def picture(data) -> bytes | None:
    """A PNG / JPEG / WebP from a data URL or base64 text."""
    if not data:
        return None
    if not isinstance(data, str):
        raise ValueError("A picture must be a data URL.")
    if data.startswith("data:"):
        head, _, data = data.partition(",")
        if ";base64" not in head:
            raise ValueError("Pictures must be base64.")
    try:
        raw = base64.b64decode(data, validate=True)
    except (binascii.Error, ValueError) as e:
        raise ValueError("A picture could not be read.") from e
    if len(raw) > MAX_PICTURE:
        raise ValueError("A picture is larger than 32 MB.")
    if not (raw.startswith(b"\x89PNG") or raw.startswith(b"\xff\xd8") or raw[8:12] == b"WEBP"):
        raise ValueError("Pictures must be PNG, JPEG or WebP.")
    return raw


def _mime(raw: bytes) -> str:
    return "image/png" if raw.startswith(b"\x89PNG") else "image/jpeg" if raw.startswith(b"\xff\xd8") else "image/webp" if raw[8:12] == b"WEBP" else \
        "image/gif" if raw.startswith(b"GIF8") else "video/webm" if raw.startswith(b"\x1a\x45\xdf\xa3") else "video/mp4" if raw[4:8] == b"ftyp" else "application/octet-stream"


def data_url(raw: bytes) -> str:
    return f"data:{_mime(raw)};base64," + base64.b64encode(raw).decode()


def _r8(v, lo=256, hi=2048) -> int:
    return int(max(lo, min(hi, round(float(v or 1024) / 8) * 8)))


# ------------------------------------------------------------------ providers
def a1111(s: dict, job: dict) -> dict:
    base, o = s["urls"]["a1111"], s["options"]
    body = {"prompt": job["prompt"], "negative_prompt": job["negative"], "width": job["width"], "height": job["height"],
            "steps": int(job["steps"]), "cfg_scale": float(job["cfg"]), "seed": job["seed"], "sampler_name": o.get("sampler") or "DPM++ 2M",
            "batch_size": job["count"], "send_images": True, "save_images": False}
    if o.get("scheduler"):
        body["scheduler"] = o["scheduler"]
    if s["models"].get("a1111_checkpoint"):
        body["override_settings"] = {"sd_model_checkpoint": s["models"]["a1111_checkpoint"]}
    path = "/sdapi/v1/txt2img"
    if job["image"]:
        path = "/sdapi/v1/img2img"
        body.update(init_images=[base64.b64encode(job["image"]).decode()], denoising_strength=float(job["strength"]))
    if job["guide"] and s["models"].get("a1111_controlnet"):
        body["alwayson_scripts"] = {"controlnet": {"args": [{"enabled": True, "image": base64.b64encode(job["guide"]).decode(), "module": "none",
                                                              "model": s["models"]["a1111_controlnet"], "weight": float(job["guide_strength"]),
                                                              "control_mode": "Balanced", "resize_mode": "Crop and Resize"}]}}
    d = _json("POST", base + path, body, timeout=job["timeout"])
    imgs = [base64.b64decode(x.split(",", 1)[-1]) for x in d.get("images") or []]
    if job["guide"] and s["models"].get("a1111_controlnet") and len(imgs) > job["count"]:
        imgs = imgs[: job["count"]]    # ControlNet adds its guide picture at the end
    seed = job["seed"]
    try:
        seed = json.loads(d.get("info") or "{}").get("seed", seed)
    except (ValueError, AttributeError):
        pass
    return {"images": imgs, "seed": seed, "model": s["models"].get("a1111_checkpoint") or "current model",
            "guided": bool(job["guide"] and s["models"].get("a1111_controlnet"))}


def _comfy_upload(base: str, raw: bytes, timeout) -> str:
    data, ctype = _multipart({"overwrite": "true", "type": "input"}, {"image": (f"rta_{uuid.uuid4().hex[:10]}.png", raw, _mime(raw))})
    _, _, out = _http("POST", base + "/upload/image", data=data, headers={"Content-Type": ctype}, timeout=timeout)
    try:
        d = json.loads(out)
        return (d.get("subfolder") + "/" if d.get("subfolder") else "") + d["name"]
    except (ValueError, KeyError):
        raise ProviderError("ComfyUI did not take the picture.")


def _comfy_checkpoint(base: str, s: dict, timeout) -> str:
    if s["models"].get("comfyui_checkpoint"):
        return s["models"]["comfyui_checkpoint"]
    d = _json("GET", base + "/object_info/CheckpointLoaderSimple", timeout=timeout)
    try:
        names = d["CheckpointLoaderSimple"]["input"]["required"]["ckpt_name"][0]
    except (KeyError, IndexError, TypeError):
        names = []
    if not names:
        raise ProviderError("ComfyUI has no checkpoint (model) to use: put one in its models/checkpoints folder.")
    return names[0]


def comfy_graph(job: dict, ckpt: str, image_name: str | None) -> dict:
    g = {
        "1": {"class_type": "CheckpointLoaderSimple", "inputs": {"ckpt_name": ckpt}},
        "2": {"class_type": "CLIPTextEncode", "inputs": {"text": job["prompt"], "clip": ["1", 1]}},
        "3": {"class_type": "CLIPTextEncode", "inputs": {"text": job["negative"], "clip": ["1", 1]}},
        "5": {"class_type": "KSampler", "inputs": {"seed": job["seed"], "steps": int(job["steps"]), "cfg": float(job["cfg"]), "sampler_name": "dpmpp_2m",
                                                    "scheduler": "karras", "denoise": 1.0, "model": ["1", 0], "positive": ["2", 0], "negative": ["3", 0], "latent_image": ["4", 0]}},
        "6": {"class_type": "VAEDecode", "inputs": {"samples": ["5", 0], "vae": ["1", 2]}},
        "7": {"class_type": "SaveImage", "inputs": {"filename_prefix": "rta_agent", "images": ["6", 0]}},
    }
    if image_name:
        g["8"] = {"class_type": "LoadImage", "inputs": {"image": image_name}}
        g["9"] = {"class_type": "ImageScale", "inputs": {"image": ["8", 0], "upscale_method": "lanczos", "width": job["width"], "height": job["height"], "crop": "center"}}
        g["4"] = {"class_type": "VAEEncode", "inputs": {"pixels": ["9", 0], "vae": ["1", 2]}}
        g["5"]["inputs"]["denoise"] = float(job["strength"])
    else:
        g["4"] = {"class_type": "EmptyLatentImage", "inputs": {"width": job["width"], "height": job["height"], "batch_size": job["count"]}}
    return g


def fill_workflow(text: str, values: dict) -> dict:
    """The user's workflow with {{name}} placeholders filled: a placeholder that is the whole string becomes the
    value itself (a number stays a number); inside other text it is put in as text."""
    try:
        wf = json.loads(text)
    except ValueError:
        raise ProviderError("The saved ComfyUI workflow is not JSON.")

    def walk(v):
        if isinstance(v, dict):
            return {k: walk(x) for k, x in v.items()}
        if isinstance(v, list):
            return [walk(x) for x in v]
        if isinstance(v, str) and "{{" in v:
            for k, val in values.items():
                if v == "{{" + k + "}}":
                    return val
            for k, val in values.items():
                v = v.replace("{{" + k + "}}", str(val))
        return v
    return walk(wf)


def comfyui(s: dict, job: dict, workflow: str = "") -> dict:
    base, timeout = s["urls"]["comfyui"], job["timeout"]
    image_name = _comfy_upload(base, job["image"], timeout) if job["image"] else None
    if workflow:
        graph = fill_workflow(workflow, {"prompt": job["prompt"], "negative": job["negative"], "seed": job["seed"], "width": job["width"],
                                         "height": job["height"], "steps": int(job["steps"]), "cfg": float(job["cfg"]), "strength": float(job["strength"]),
                                         "frames": int(job.get("frames") or 16), "fps": float(job.get("fps") or 8), "image": image_name or ""})
    else:
        graph = comfy_graph(job, _comfy_checkpoint(base, s, timeout), image_name)
    client = "rta-" + uuid.uuid4().hex[:8]
    d = _json("POST", base + "/prompt", {"prompt": graph, "client_id": client}, timeout=timeout)
    pid = d.get("prompt_id")
    if not pid:
        raise ProviderError("ComfyUI did not take the workflow: " + json.dumps(d.get("node_errors") or d.get("error") or d)[:300])
    t0 = time.time()
    while True:
        h = _json("GET", base + "/history/" + urllib.parse.quote(pid), timeout=30)
        item = h.get(pid)
        if item:
            st = item.get("status") or {}
            if st.get("status_str") == "error":
                msgs = [m[1].get("exception_message") for m in st.get("messages") or [] if isinstance(m, list) and len(m) > 1 and isinstance(m[1], dict) and m[1].get("exception_message")]
                raise ProviderError("ComfyUI stopped with an error: " + (msgs[0] if msgs else "see its console") + ".")
            if st.get("completed", True) and item.get("outputs"):
                break
        if time.time() - t0 > timeout:
            raise ProviderError(f"ComfyUI did not finish in {int(timeout)} s.")
        time.sleep(0.6)
    files = []
    for out in item["outputs"].values():
        for kind in ("images", "gifs", "videos", "animated"):
            for f in out.get(kind) or []:
                # (preview pictures of a workflow are "temp": only saved pictures, and every gif / video, are taken)
                if isinstance(f, dict) and f.get("filename") and (kind != "images" or f.get("type", "output") == "output"):
                    q = urllib.parse.urlencode({"filename": f["filename"], "subfolder": f.get("subfolder", ""), "type": f.get("type", "output")})
                    _, _, raw = _http("GET", base + "/view?" + q, timeout=timeout)
                    files.append(raw)
    if not files:
        raise ProviderError("ComfyUI finished but gave no picture (does the workflow end in a Save node?).")
    return {"images": files, "seed": job["seed"], "model": "workflow" if workflow else graph["1"]["inputs"]["ckpt_name"], "guided": False}


OPENAI_SIZES = ((1024, 1024), (1536, 1024), (1024, 1536))


def openai(s: dict, job: dict, key: str, base: str | None = None, model_key: str = "openai") -> dict:
    base = (base or openai_base()).rstrip("/")
    w, h = min(OPENAI_SIZES, key=lambda wh: abs(wh[0] / wh[1] - job["width"] / job["height"]))
    model = s["models"].get(model_key) or "gpt-image-1"
    prompt = job["prompt"] + (f"\nAvoid: {job['negative']}" if job["negative"] else "")
    auth = {"Authorization": "Bearer " + key}
    if job["image"]:
        data, ctype = _multipart({"model": model, "prompt": prompt, "size": f"{w}x{h}", "n": job["count"]}, {"image": ("view.png", job["image"], _mime(job["image"]))})
        _, _, raw = _http("POST", base + "/v1/images/edits", data=data, headers={**auth, "Content-Type": ctype}, timeout=job["timeout"])
        d = json.loads(raw)
    else:
        body = {"model": model, "prompt": prompt, "size": f"{w}x{h}", "n": job["count"]}
        if model.startswith("dall-e"):
            body["response_format"] = "b64_json"
        d = _json("POST", base + "/v1/images/generations", body, headers=auth, timeout=job["timeout"])
    imgs = []
    for item in d.get("data") or []:
        if item.get("b64_json"):
            imgs.append(base64.b64decode(item["b64_json"]))
        elif item.get("url"):
            imgs.append(_http("GET", item["url"], timeout=job["timeout"])[2])
    return {"images": imgs, "seed": None, "model": model, "guided": False}   # an edit follows the picture, not the depth


STABILITY_RATIOS = {"16:9": 16 / 9, "1:1": 1, "21:9": 21 / 9, "2:3": 2 / 3, "3:2": 3 / 2, "4:5": 4 / 5, "5:4": 5 / 4, "9:16": 9 / 16, "9:21": 9 / 21}


def stability(s: dict, job: dict, key: str) -> dict:
    model = s["models"].get("stability") or "core"
    ratio = min(STABILITY_RATIOS, key=lambda r: abs(STABILITY_RATIOS[r] - job["width"] / job["height"]))
    fields = {"prompt": job["prompt"], "negative_prompt": job["negative"] or None, "output_format": "png", "seed": job["seed"] % 4294967295}
    files = {}
    if job["guide"] or (job["image"] and model == "core"):
        # keeps the shapes of the guide (the view's own picture or depth) and paints over them
        path = "/v2beta/stable-image/control/structure"
        files["image"] = ("guide.png", job["guide"] or job["image"], _mime(job["guide"] or job["image"]))
        fields["control_strength"] = float(job["guide_strength"])
    elif job["image"]:
        path = "/v2beta/stable-image/generate/sd3"
        files["image"] = ("view.png", job["image"], _mime(job["image"]))
        fields.update(mode="image-to-image", strength=float(job["strength"]), model=model if model.startswith("sd3") else "sd3.5-large")
    else:
        path = "/v2beta/stable-image/generate/" + ("sd3" if model.startswith("sd3") else model)
        fields["aspect_ratio"] = ratio
        if model.startswith("sd3"):
            fields["model"] = model
    data, ctype = _multipart(fields, files)
    _, ct, raw = _http("POST", stability_base() + path, data=data, headers={"Authorization": "Bearer " + key, "Accept": "image/*", "Content-Type": ctype}, timeout=job["timeout"])
    if "json" in ct:
        d = json.loads(raw)
        raw = base64.b64decode(d.get("image") or "")
    return {"images": [raw] if raw else [], "seed": job["seed"], "model": model, "guided": bool(files)}


def check(s: dict, keys: dict, provider: str) -> dict:
    t = 15
    if provider == "a1111":
        d = _json("GET", s["urls"]["a1111"] + "/sdapi/v1/sd-models", timeout=t)
        names = [m.get("model_name") or m.get("title") for m in d] if isinstance(d, list) else []
        cn = []
        try:
            cn = _json("GET", s["urls"]["a1111"] + "/controlnet/model_list", timeout=t).get("model_list") or []
        except ProviderError:
            pass
        return {"ok": True, "text": f"Automatic1111 / Forge answered: {len(names)} model(s)" + (f", {len(cn)} ControlNet model(s)" if cn else "") + ".", "models": names[:50], "controlnet": cn[:50]}
    if provider == "comfyui":
        d = _json("GET", s["urls"]["comfyui"] + "/system_stats", timeout=t)
        dev = ((d.get("devices") or [{}])[0] or {}).get("name", "")
        ck = []
        try:
            ck = _json("GET", s["urls"]["comfyui"] + "/object_info/CheckpointLoaderSimple", timeout=t)["CheckpointLoaderSimple"]["input"]["required"]["ckpt_name"][0]
        except (ProviderError, KeyError, IndexError, TypeError):
            pass
        return {"ok": True, "text": f"ComfyUI answered{(' on ' + dev) if dev else ''}: {len(ck)} checkpoint(s).", "models": ck[:50]}
    if provider == "openai":
        if "openai" not in keys:
            return {"ok": False, "text": "No OpenAI key is saved yet."}
        _json("GET", openai_base() + "/v1/models", headers={"Authorization": "Bearer " + keys["openai"]}, timeout=t)
        return {"ok": True, "text": "OpenAI took the key."}
    if provider == "custom":
        if "custom" not in keys or not s["urls"].get("custom"):
            return {"ok": False, "text": "The custom endpoint needs an address and a key."}
        _json("GET", s["urls"]["custom"].rstrip("/") + "/v1/models", headers={"Authorization": "Bearer " + keys["custom"]}, timeout=t)
        return {"ok": True, "text": "The custom endpoint took the key."}
    if provider == "stability":
        if "stability" not in keys:
            return {"ok": False, "text": "No Stability AI key is saved yet."}
        d = _json("GET", stability_base() + "/v1/user/balance", headers={"Authorization": "Bearer " + keys["stability"]}, timeout=t)
        return {"ok": True, "text": "Stability AI took the key" + (f" ({d['credits']:.1f} credits left)." if isinstance(d.get("credits"), (int, float)) else ".")}
    return {"ok": False, "text": "No AI provider is chosen yet."}


def job_of(s: dict, body: dict) -> dict:
    o = s["options"]
    seed = body.get("seed")
    try:
        seed = int(seed) if seed is not None and seed != "" else random.randint(1, 2**31 - 2)
    except (TypeError, ValueError):
        seed = random.randint(1, 2**31 - 2)
    num = lambda k, d, lo, hi: max(lo, min(hi, float(body.get(k) if body.get(k) is not None else d)))
    return {"prompt": str(body.get("prompt") or "").strip()[:4000], "negative": str(body.get("negative") or "").strip()[:2000],
            "width": _r8(body.get("width") or 1024), "height": _r8(body.get("height") or 1024), "seed": abs(seed),
            "steps": num("steps", o["steps"], 1, 150), "cfg": num("cfg", o["cfg"], 0, 30), "strength": num("strength", o["strength"], 0.01, 1),
            "guide_strength": num("guide_strength", o["guide_strength"], 0, 2), "count": int(num("count", 1, 1, 4)),
            "image": picture(body.get("image")), "guide": picture(body.get("guide")),
            "frames": int(num("frames", 16, 1, 240)), "fps": num("fps", 8, 1, 60), "timeout": num("timeout", o["timeout"], 10, 1800)}


def generate(store: Store, body: dict, video: bool = False) -> dict:
    s, keys = store.settings(), store.keys()
    provider = body.get("provider") or s["provider"]
    if provider not in PROVIDERS or provider == "none":
        raise ValueError("No AI provider is set up yet: open the AI settings (say “set up AI”).")
    if provider in KEY_NAMES and provider not in keys:
        raise ValueError(f"No {dict(openai='OpenAI', stability='Stability AI', custom='custom endpoint').get(provider, provider)} key is saved: add it in the AI settings window.")
    if provider == "custom" and not s["urls"].get("custom"):
        raise ValueError("The custom endpoint has no address: add it in the AI settings window.")
    job = job_of(s, body)
    if not job["prompt"]:
        raise ValueError("The prompt is empty.")
    t0 = time.time()
    if video:
        if provider != "comfyui" or not s["workflows"].get("comfyui_video"):
            raise ValueError("A video model needs ComfyUI with a video workflow saved in the AI settings.")
        r = comfyui(s, job, s["workflows"]["comfyui_video"])
    elif provider == "a1111":
        r = a1111(s, job)
    elif provider == "comfyui":
        r = comfyui(s, job, s["workflows"].get("comfyui_image") or "")
    elif provider == "openai":
        r = openai(s, job, keys["openai"])
    elif provider == "custom":
        r = openai(s, job, keys["custom"], base=s["urls"]["custom"], model_key="custom")
    else:
        r = stability(s, job, keys["stability"])
    if not r["images"]:
        raise ProviderError("The service gave no picture back.")
    out = {"provider": provider, "model": r["model"], "seed": r["seed"], "guided": r.get("guided", False), "ms": int((time.time() - t0) * 1000),
           "width": job["width"], "height": job["height"]}
    urls = [data_url(x) for x in r["images"]]
    out["images"] = [u for u in urls if u.startswith("data:image/")]
    out["videos"] = [u for u in urls if u.startswith("data:video/")]
    return out


def register(app, work: Path):
    store = Store(work)

    def own_page_only(request):
        host = (request.headers.get("host") or "").lower()
        origin = (request.headers.get("origin") or "").lower()
        if origin and origin.split("://", 1)[-1] != host:
            raise HTTPException(403, "Only the program's own page can use the AI settings.")
        client = request.client.host if request.client else ""
        if host.rsplit(":", 1)[0] not in ("127.0.0.1", "localhost", "[::1]") or client not in ("127.0.0.1", "::1", "localhost"):
            raise HTTPException(403, "The AI settings are used from the browser on the computer running Road Texture Agent.")

    async def body_of(req):
        try:
            b = await req.json()
        except ValueError:
            b = {}
        return b if isinstance(b, dict) else {}

    @app.get("/api/agent/genai/settings")
    def agent_genai_settings():
        return store.public()

    @app.post("/api/agent/genai/settings")
    async def agent_genai_save(req: Request):
        own_page_only(req)
        body = await body_of(req)
        try:
            with LOCK:
                return store.save(body)
        except (ValueError, OSError) as e:
            raise HTTPException(400, str(e))

    def run_sync(fn):
        try:
            return fn()
        except ValueError as e:
            raise HTTPException(400, str(e))
        except ProviderError as e:
            raise HTTPException(502, str(e))

    @app.post("/api/agent/genai/test")
    async def agent_genai_test(req: Request):
        own_page_only(req)
        body = await body_of(req)
        s = store.settings()
        p = body.get("provider") or s["provider"]
        import asyncio
        try:
            return await asyncio.to_thread(check, s, store.keys(), p)
        except ProviderError as e:
            return {"ok": False, "text": str(e)}

    @app.post("/api/agent/genai/generate")
    async def agent_genai_generate(req: Request):
        own_page_only(req)
        body = await body_of(req)
        import asyncio
        return await asyncio.to_thread(run_sync, lambda: generate(store, body))

    @app.post("/api/agent/genai/video")
    async def agent_genai_video(req: Request):
        own_page_only(req)
        body = await body_of(req)
        import asyncio
        return await asyncio.to_thread(run_sync, lambda: generate(store, body, video=True))
