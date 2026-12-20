"""Agent model source: where a 3D model made from a sentence comes from.

Sources (chosen with the button next to the Agent's message box)
- ``agent``  the program's own model builder (app/model_agent): recipes -> Sculta -> UVs -> the program's textures.
             Free, offline, no key, a fixed list of objects.
- ``api3d``  a 3D AI model with the user's own key: Meshy, Tripo or Rodin (Hyper3D), or a custom address that speaks
             one of those protocols. Text -> 3D and picture -> 3D.
- ``image``  an image model (the AI picture settings: Automatic1111 / ComfyUI / OpenAI / Stability / a custom
             OpenAI-compatible address). The picture is made first; when a 3D model is also set up the picture is turned into 3D.

Settings: ``<workspace>/agent/model3d/settings.json``; keys: ``keys.json`` (never sent back to the page: the page only
learns whether a key is saved; each key is sent only to its own service).
``RTA_MESHY_API`` / ``RTA_TRIPO_API`` / ``RTA_RODIN_API`` point the services elsewhere (tests).

Routes (POST ones only from the program's own page on this computer):
GET  /api/agent/model3d/settings
POST /api/agent/model3d/settings  {source, provider, models, custom: {protocol, url}, options, keys: {name: "…" | null}}
POST /api/agent/model3d/test      {provider?}
GET  /api/agent/model3d/tools     Sculta / Node / canvas status and what the Install button is doing
POST /api/agent/model3d/install   start the npm install of the tools of the built-in builder (in the background)
POST /api/agent/model3d/placement {scene, footprint}            -> {x}  (next free spot along x in the scene)
POST /api/agent/model3d/jobs      {text, source?, image?}        -> {id}
GET  /api/agent/model3d/jobs/{id}                                 -> {state, message, progress, result?}
GET  /api/agent/model3d/file/{id}/{model.glb|picture.png}
"""
from __future__ import annotations

import base64
import json
import os
import re
import threading
import time
import urllib.parse
import uuid
import zipfile
from pathlib import Path

from fastapi import HTTPException, Request
from fastapi.responses import FileResponse

from app import agent_genai as G
from app.model_agent import build as MB, recipes as MR, runtime as MRT

SOURCES = ("agent", "api3d", "image")
PROVIDERS = ("none", "meshy", "tripo", "rodin", "custom")
KEY_NAMES = ("meshy", "tripo", "rodin", "custom")
PROTOCOLS = ("meshy", "tripo", "rodin")
IMAGE_NAMES = {"openai": "OpenAI", "stability": "Stability AI", "custom": "Custom image endpoint", "a1111": "Automatic1111 / Forge", "comfyui": "ComfyUI"}
NAMES = {"meshy": "Meshy", "tripo": "Tripo", "rodin": "Rodin (Hyper3D)", "custom": "Custom 3D endpoint"}
# the models offered in the window (every field also takes a typed name)
MODELS = {
    "meshy": [["latest", "Meshy latest (7.5)"], ["meshy-7.5", "Meshy 7.5"], ["meshy-7.1", "Meshy 7.1"], ["meshy-6-lite", "Meshy 6 Lite (faster, 2K texture)"],
              ["meshy-t2.5", "Smart topology (clean low-poly, for games)"]],
    "tripo": [["", "Your account's default (the latest)"], ["v3.1", "v3.1"], ["v3.0", "v3.0"], ["v2.5", "v2.5"]],
    "rodin": [["Gen-2.5-Medium", "Gen-2.5 Medium"], ["Gen-2.5-High", "Gen-2.5 High"], ["Gen-2", "Gen-2"]],
}
DEFAULTS = {
    "source": "agent",
    "provider": "none",
    "models": {"meshy": "latest", "tripo": "", "rodin": "Gen-2.5-Medium", "custom": ""},
    "custom": {"protocol": "meshy", "url": ""},
    "options": {"timeout": 900, "polycount": 0},
}
MAX_GLB = 256 * 1024 * 1024
LOCK = threading.Lock()
JOBS: dict[str, dict] = {}
INSTALL = {"state": "idle", "text": "", "started": 0.0, "finished": 0.0}      # the Install Sculta button (one at a time)


def tools_info() -> dict:
    """Sculta / Node / canvas status plus what the Install button is doing."""
    return {**MRT.status(), "install": {k: INSTALL[k] for k in ("state", "text", "started", "finished")}, "folder": str(MRT.tools_dir())}


def start_install() -> dict:
    """npm install of the tools in the background (a second press while one runs does nothing)."""
    with LOCK:
        if INSTALL["state"] == "running":
            return tools_info()
        INSTALL.update(state="running", text="Installing the Sculta engine and the texture canvas…", started=time.time(), finished=0.0)

    def run():
        try:
            r = MRT.install()
            ok = bool(r.get("ok")) and MRT.status()["ready"]
            INSTALL.update(state="done" if ok else "error", text="Installed." if ok else (r.get("text") or "The install did not finish.")[-500:], finished=time.time())
        except Exception as e:      # noqa: BLE001 - the page needs a message
            INSTALL.update(state="error", text=f"{type(e).__name__}: {e}", finished=time.time())
    threading.Thread(target=run, daemon=True).start()
    return tools_info()


def base_of(name: str) -> str:
    env = {"meshy": "RTA_MESHY_API", "tripo": "RTA_TRIPO_API", "rodin": "RTA_RODIN_API"}[name]
    default = {"meshy": "https://api.meshy.ai", "tripo": "https://api.tripo3d.ai", "rodin": "https://api.hyper3d.com"}[name]
    return (os.environ.get(env) or default).rstrip("/")


class Store:
    def __init__(self, work: Path):
        self.work = Path(work)
        self.dir = self.work / "agent" / "model3d"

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
        if out["source"] not in SOURCES:
            out["source"] = "agent"
        if out["provider"] not in PROVIDERS:
            out["provider"] = "none"
        if out["custom"].get("protocol") not in PROTOCOLS:
            out["custom"]["protocol"] = "meshy"
        return out

    def keys(self) -> dict:
        return {k: v for k, v in self._read("keys.json").items() if k in KEY_NAMES and isinstance(v, str) and v}

    def save(self, body: dict) -> dict:
        s = self.settings()
        if "source" in body:
            if body["source"] not in SOURCES:
                raise ValueError("Unknown model source.")
            s["source"] = body["source"]
        if "provider" in body:
            if body["provider"] not in PROVIDERS:
                raise ValueError("Unknown 3D provider.")
            s["provider"] = body["provider"]
        for k, v in (body.get("models") or {}).items():
            if k in DEFAULTS["models"] and isinstance(v, str):
                s["models"][k] = v.strip()[:120]
        c = body.get("custom") or {}
        if isinstance(c.get("protocol"), str):
            if c["protocol"] not in PROTOCOLS:
                raise ValueError("A custom 3D endpoint must speak the Meshy, Tripo or Rodin protocol.")
            s["custom"]["protocol"] = c["protocol"]
        if isinstance(c.get("url"), str):
            u = c["url"].strip()
            if u:
                p = urllib.parse.urlparse(u)
                if p.scheme not in ("http", "https") or not p.netloc:
                    raise ValueError("The address must start with http:// or https://.")
                u = u.rstrip("/")
            s["custom"]["url"] = u
        for k, v in (body.get("options") or {}).items():
            if k in DEFAULTS["options"]:
                try:
                    s["options"][k] = max(0, min(3600 if k == "timeout" else 300000, int(float(v))))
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

    def api3d_ready(self, s=None, keys=None) -> bool:
        s, keys = s or self.settings(), keys if keys is not None else self.keys()
        p = s["provider"]
        if p == "custom":
            return "custom" in keys and bool(s["custom"]["url"])
        return p in KEY_NAMES and p in keys

    def _waiting_3d(self, s: dict, keys: dict) -> str | None:
        """What the 3D API is waiting for (None = ready)."""
        p = s["provider"]
        if p == "none":
            return "Choose a 3D service"
        if p == "custom" and not s["custom"]["url"]:
            return "Waiting for the address"
        if p not in keys:
            return f"Waiting for your {NAMES[p]} key"
        return None

    @staticmethod
    def _waiting_image(gen: dict) -> str | None:
        p = gen["provider"]
        if p == "none":
            return "Choose an image service"
        if gen.get("ready"):
            return None
        if p == "custom" and not (gen["urls"] or {}).get("custom"):
            return "Waiting for the address"
        name = IMAGE_NAMES.get(p, p)
        return f"Waiting for your {name} key" if p in G.KEY_NAMES else f"Waiting for {name} to be reachable"

    def place(self, scene: str, footprint: float, gap: float = 0.8) -> float:
        """Where along x the next model goes in a scene: models stand side by side, centred on their own origin."""
        placed = self._read("placed.json")
        edge = placed.get(scene)
        fp = max(0.1, min(200.0, float(footprint or 1)))
        centre = 0.0 if edge is None else float(edge) + gap + fp / 2
        placed[scene] = round(centre + fp / 2, 3)
        self._write("placed.json", placed)
        return round(centre, 3)

    def public(self) -> dict:
        s, keys = self.settings(), self.keys()
        gen = G.Store(self.work).public()
        s["keys_set"] = {k: k in keys for k in KEY_NAMES}
        s["ready"] = {"agent": MRT.status()["ready"], "api3d": self.api3d_ready(s, keys), "image": bool(gen.get("ready"))}
        s["tools"] = tools_info()
        s["objects"] = MR.known_objects()
        s["waiting"] = {"api3d": self._waiting_3d(s, keys), "image": self._waiting_image(gen)}
        s["model_lists"] = MODELS
        s["names"] = NAMES
        s["image"] = {"provider": gen["provider"], "provider_name": gen["provider"], "model": (gen["models"] or {}).get(gen["provider"], ""),
                      "keys_set": gen["keys_set"], "urls": gen["urls"], "models": gen["models"], "ready": gen["ready"]}
        return s


# ------------------------------------------------------------------ 3D services
class Cancelled(Exception):
    pass


def _wait(fetch, interval: float, timeout: float, progress, label: str):
    """Poll ``fetch()`` -> (state, fraction, payload) until state is done / failed."""
    interval = float(os.environ.get("RTA_MODEL3D_POLL") or interval)      # (tests poll fast)
    t0 = time.time()
    while True:
        state, frac, payload = fetch()
        progress(f"{label}… {int(time.time() - t0)} s", 0.2 + 0.7 * max(0.0, min(1.0, frac or 0)))
        if state == "done":
            return payload
        if state == "failed":
            raise G.ProviderError(payload or "The 3D service could not make the model.")
        if time.time() - t0 > timeout:
            raise G.ProviderError(f"The 3D service did not finish in {int(timeout)} s (the task keeps running there).")
        time.sleep(interval)


def _glb(url: str, headers: dict | None = None, timeout: float = 180) -> bytes:
    _, _, raw = G._http("GET", url, headers=headers or {}, timeout=timeout)
    if raw[:4] != b"glTF":
        raise G.ProviderError("The 3D service gave a file that is not a GLB model.")
    if len(raw) > MAX_GLB:
        raise G.ProviderError("The model file is too large.")
    return raw


def meshy(base: str, key: str, model: str, prompt: str, image: bytes | None, opts: dict, progress, interval: float = 4) -> bytes:
    h = {"Authorization": "Bearer " + key}
    model = (model or "latest").strip()
    if model == "meshy-7":          # Meshy 7 is a texture model; as the mesh model it is called meshy-7.1
        model = "meshy-7.1"
    body = {"ai_model": model, "should_texture": True, "texture_model": "meshy-7", "enable_pbr": True, "target_formats": ["glb"]}
    if model.startswith("meshy-t") and opts.get("polycount"):
        body["target_polycount"] = int(opts["polycount"])
    if image:
        body["image_url"] = G.data_url(image)
        path = "/openapi/v2/image-to-3d"
    else:
        body["prompt"] = prompt[:800]
        path = "/openapi/v2/text-to-3d"
    progress("Sending the request to Meshy", 0.1)
    d = G._json("POST", base + path, body, headers=h, timeout=60)
    tid = d.get("id") or d.get("result")
    if not tid:
        raise G.ProviderError("Meshy gave no task id.")

    def fetch():
        t = G._json("GET", f"{base}/openapi/v2/tasks/{tid}", headers=h, timeout=60)
        st = str(t.get("status") or "").upper()
        if st == "SUCCEEDED":
            url = ((t.get("output") or {}).get("model_urls") or t.get("model_urls") or {}).get("glb")
            return ("done", 1, url) if url else ("failed", 1, "Meshy finished but gave no GLB file.")
        if st in ("FAILED", "CANCELED", "CANCELLED"):
            e = t.get("task_error") or {}
            return "failed", 1, (e.get("message") if isinstance(e, dict) else str(e)) or f"Meshy task {st.lower()}."
        return "wait", (t.get("progress") or 0) / 100, None

    return _glb(_wait(fetch, interval, opts["timeout"], progress, "Meshy is working"))


def tripo(base: str, key: str, model: str, prompt: str, image: bytes | None, opts: dict, progress, interval: float = 4) -> bytes:
    h = {"Authorization": "Bearer " + key}
    progress("Sending the request to Tripo", 0.1)
    if image:
        data, ctype = G._multipart({}, {"file": ("picture.png", image, G._mime(image))})
        _, _, raw = G._http("POST", base + "/v2/openapi/upload", data=data, headers={**h, "Content-Type": ctype}, timeout=120)
        up = json.loads(raw or b"{}")
        token = (up.get("data") or {}).get("image_token") or (up.get("data") or {}).get("file_token")
        if not token:
            raise G.ProviderError("Tripo took the picture but gave no file token.")
        body = {"type": "image_to_model", "file": {"type": "png" if G._mime(image).endswith("png") else "jpg", "file_token": token}}
    else:
        body = {"type": "text_to_model", "prompt": prompt[:1024]}
    if model:
        body["model_version"] = model
    d = G._json("POST", base + "/v2/openapi/task", body, headers=h, timeout=60)
    if d.get("code") not in (0, None):
        raise G.ProviderError(f"Tripo refused the task: {d.get('message') or d.get('suggestion') or d.get('code')}.")
    tid = (d.get("data") or {}).get("task_id")
    if not tid:
        raise G.ProviderError("Tripo gave no task id.")

    def fetch():
        t = (G._json("GET", f"{base}/v2/openapi/task/{tid}", headers=h, timeout=60).get("data") or {})
        st = str(t.get("status") or "").lower()
        if st == "success":
            out, res = t.get("output") or {}, t.get("result") or {}
            pick = lambda x: x.get("url") if isinstance(x, dict) else x
            url = pick(out.get("pbr_model")) or pick(out.get("model")) or pick(res.get("pbr_model")) or pick(res.get("model")) or pick(res.get("glb_model"))
            return ("done", 1, url) if url else ("failed", 1, "Tripo finished but gave no model file.")
        if st in ("failed", "cancelled", "canceled", "banned", "expired", "unknown"):
            return "failed", 1, f"Tripo task {st}."
        return "wait", (t.get("progress") or 0) / 100, None

    return _glb(_wait(fetch, interval, opts["timeout"], progress, "Tripo is working"), headers=h)


def rodin(base: str, key: str, model: str, prompt: str, image: bytes | None, opts: dict, progress, interval: float = 5) -> bytes:
    h = {"Authorization": "Bearer " + key}
    fields = {"tier": model or "Gen-2.5-Medium", "geometry_file_format": "glb", "material": "PBR"}
    files = {}
    if image:
        files["images"] = ("picture.png", image, G._mime(image))
    else:
        fields["prompt"] = prompt[:1000]
    progress("Sending the request to Rodin", 0.1)
    data, ctype = G._multipart(fields, files)
    _, _, raw = G._http("POST", base + "/api/v2/rodin", data=data, headers={**h, "Content-Type": ctype}, timeout=120)
    d = json.loads(raw or b"{}")
    uid, sub = d.get("uuid"), (d.get("jobs") or {}).get("subscription_key")
    if d.get("error") or not uid or not sub:
        raise G.ProviderError(f"Rodin refused the task: {d.get('error') or d.get('message') or 'no task id'}.")

    def fetch():
        s = G._json("POST", base + "/api/v2/status", {"subscription_key": sub}, headers=h, timeout=60)
        jobs = s.get("jobs") or []
        sts = [str(j.get("status") or "").lower() for j in jobs]
        if sts and all(x == "done" for x in sts):
            return "done", 1, True
        if any(x == "failed" for x in sts):
            return "failed", 1, "Rodin could not make the model."
        return "wait", sum(x == "done" for x in sts) / max(1, len(sts)), None

    _wait(fetch, interval, opts["timeout"], progress, "Rodin is working")
    dl = G._json("POST", base + "/api/v2/download", {"task_uuid": uid}, headers=h, timeout=60)
    items = dl.get("list") or dl.get("items") or []
    url = next((i.get("url") for i in items if str(i.get("name") or i.get("url") or "").lower().split("?")[0].endswith(".glb")), None)
    if not url:
        raise G.ProviderError("Rodin finished but gave no GLB file.")
    return _glb(url)


RUNNERS = {"meshy": meshy, "tripo": tripo, "rodin": rodin}


def run_api3d(store: Store, prompt: str, image: bytes | None, progress) -> tuple[bytes, dict]:
    s, keys = store.settings(), store.keys()
    p = s["provider"]
    if p == "none":
        raise ValueError("No 3D model is set up: press the model button next to the message box and choose “3D API”.")
    if not store.api3d_ready(s, keys):
        raise ValueError(f"{NAMES[p]} is chosen but its key is missing: open the model window and enter it.")
    proto = s["custom"]["protocol"] if p == "custom" else p
    base = s["custom"]["url"] if p == "custom" else base_of(p)
    model = s["models"].get(p, "")
    opts = {**s["options"], "timeout": max(30, s["options"]["timeout"])}
    glb = RUNNERS[proto](base, keys[p], model, prompt, image, opts, progress)
    return glb, {"provider": p, "provider_name": NAMES[p], "model": model or "default"}


def check3d(store: Store, provider: str) -> dict:
    s, keys = store.settings(), store.keys()
    if provider not in KEY_NAMES:
        return {"ok": False, "text": "No 3D model is chosen yet."}
    if provider not in keys:
        return {"ok": False, "text": f"No {NAMES[provider]} key is saved yet."}
    if provider == "custom":
        if not s["custom"]["url"]:
            return {"ok": False, "text": "The custom endpoint has no address yet."}
        return {"ok": True, "text": "Address and key are saved. The first model will show whether the endpoint accepts them."}
    h = {"Authorization": "Bearer " + keys[provider]}
    try:
        if provider == "meshy":
            d = G._json("GET", base_of("meshy") + "/openapi/v1/balance", headers=h, timeout=20)
            b = d.get("balance")
            return {"ok": True, "text": "Meshy took the key" + (f" ({b} credits left)." if b is not None else ".")}
        if provider == "tripo":
            d = G._json("GET", base_of("tripo") + "/v2/openapi/user/balance", headers=h, timeout=20)
            b = (d.get("data") or {}).get("balance")
            return {"ok": True, "text": "Tripo took the key" + (f" ({b} credits left)." if b is not None else ".")}
    except G.ProviderError as e:
        msg = str(e)
        return {"ok": False, "text": msg}
    return {"ok": True, "text": "Rodin has no free test call: the key is saved and the first model will show whether it works."}


def glb_size(raw: bytes) -> list[float] | None:
    """[width, height, depth] in metres of a GLB (from the position accessors' min / max), or None."""
    try:
        n = int.from_bytes(raw[12:16], "little")
        j = json.loads(raw[20:20 + n])
        lo, hi = [1e30] * 3, [-1e30] * 3
        for m in j.get("meshes", []):
            for p in m.get("primitives", []):
                a = j["accessors"][p["attributes"]["POSITION"]]
                for i in range(3):
                    lo[i], hi[i] = min(lo[i], a["min"][i]), max(hi[i], a["max"][i])
        return [round(hi[i] - lo[i], 3) for i in range(3)] if hi[0] > -1e29 else None
    except (KeyError, ValueError, IndexError, TypeError):
        return None


# ------------------------------------------------------------------ jobs
PREFIX = re.compile(r"^\W*(?:please\s+|can you\s+|could you\s+)?(?:make|build|create|generate|model|design|produce|give me|add)\s+(?:me\s+)?(?:a\s+|an\s+|the\s+|some\s+)?(?:(?:new|nice|high[- ]quality|detailed)\s+)?(?:3\s?d\s+)?(?:model|mesh|asset|object)?\s*(?:of\s+|for\s+)?(?:an?\s+|the\s+)?", re.I)


def prompt_of(text: str) -> str:
    t = PREFIX.sub("", str(text or "").strip(), count=1).strip(" .!?")
    return (t or str(text or "").strip())[:800]


def _new_dir(work: Path) -> tuple[str, Path]:
    mid = uuid.uuid4().hex[:12]
    d = MB.out_dir(work) / mid
    d.mkdir(parents=True)
    return mid, d


def _picture_bytes(data_url: str) -> bytes:
    return base64.b64decode(data_url.split(",", 1)[1])


def make(store: Store, gen: G.Store, work: Path, body: dict, progress) -> dict:
    s = store.settings()
    source = body.get("source") if body.get("source") in SOURCES else s["source"]
    text = str(body.get("text") or "").strip()
    if not text:
        raise ValueError("Say what to make.")
    image = G.picture(body.get("image"))
    if source == "agent":
        r = MB.build_model(text, work, progress)
        size = glb_size(Path(r["glb"]).read_bytes())
        return {"size": size, "id": r["id"], "name": r["name"], "source": "agent", "provider_name": "Built-in agent (Sculta)", "model": "recipes",
                "glb_url": f"/api/agent/model3d/file/{r['id']}/model.glb", "watertight": r["watertight"], "lint": r["lint"],
                "parts": r["parts"], "textured_parts": r["textured_parts"], "ms": r["ms"], "spec": r["spec"]}
    t0 = time.time()
    if source == "api3d":
        glb, who = run_api3d(store, prompt_of(text), image, progress)
        mid, d = _new_dir(work)
        (d / "model.glb").write_bytes(glb)
        return {"size": glb_size(glb), "id": mid, "name": prompt_of(text)[:60] or "3D model", "source": "api3d", **who, "glb_url": f"/api/agent/model3d/file/{mid}/model.glb",
                "bytes": len(glb), "ms": int((time.time() - t0) * 1000)}
    # image model: a picture first, then (when a 3D model is set up) the picture turned into 3D
    gs = gen.settings()
    if not G.ready(gs, gen.keys()):
        raise ValueError("No image model is set up: press the model button and choose “Image API”.")
    progress("Asking the image model", 0.1)
    pic = G.generate(gen, {"prompt": prompt_of(text) + ", product render of a single object on a plain light background, three-quarter view, even studio light",
                           "negative": "people, text, watermark, cropped, multiple objects", "width": 1024, "height": 1024})
    raw = _picture_bytes(pic["images"][0])
    mid, d = _new_dir(work)
    (d / "picture.png").write_bytes(raw)
    out = {"id": mid, "name": prompt_of(text)[:60] or "Picture", "source": "image", "provider_name": IMAGE_NAMES.get(pic["provider"], pic["provider"]), "model": pic.get("model", ""),
           "picture_url": f"/api/agent/model3d/file/{mid}/picture.png", "ms": int((time.time() - t0) * 1000)}
    if store.api3d_ready(s):
        glb, who = run_api3d(store, prompt_of(text), raw, progress)
        (d / "model.glb").write_bytes(glb)
        out.update(size=glb_size(glb), glb_url=f"/api/agent/model3d/file/{mid}/model.glb", provider_name=f"{out['provider_name']} (picture) + {who['provider_name']} (3D)", model=who["model"], bytes=len(glb), ms=int((time.time() - t0) * 1000))
    return out


def start_job(fn) -> str:
    jid = uuid.uuid4().hex[:12]
    job = {"id": jid, "state": "running", "message": "Starting", "progress": 0.02, "t0": time.time()}
    with LOCK:
        JOBS[jid] = job
        for old in [k for k, v in JOBS.items() if time.time() - v["t0"] > 3600 and v["state"] != "running"]:
            JOBS.pop(old, None)

    def progress(msg, frac=None):
        job["message"] = msg
        if frac is not None:
            job["progress"] = max(job["progress"], min(0.98, float(frac)))

    def run():
        try:
            job["result"] = fn(progress)
            job["state"], job["message"], job["progress"] = "done", "Done", 1.0
        except (ValueError, MB.NoRecipe, MRT.ToolsMissing) as e:
            job["state"], job["message"], job["kind"] = "error", str(e), ("no_recipe" if isinstance(e, MB.NoRecipe) else "tools" if isinstance(e, MRT.ToolsMissing) else "setup")
        except G.ProviderError as e:
            job["state"], job["message"], job["kind"] = "error", str(e), "service"
        except Exception as e:      # noqa: BLE001 - the page needs a message, not a crash
            job["state"], job["message"], job["kind"] = "error", f"{type(e).__name__}: {e}", "internal"

    threading.Thread(target=run, daemon=True).start()
    return jid


# ------------------------------------------------------------------ routes
def register(app, work: Path):
    store, gen = Store(work), G.Store(work)

    def own_page_only(request):
        host = (request.headers.get("host") or "").lower()
        origin = (request.headers.get("origin") or "").lower()
        if origin and origin.split("://", 1)[-1] != host:
            raise HTTPException(403, "Only the program's own page can use the model settings.")
        client = request.client.host if request.client else ""
        if host.rsplit(":", 1)[0] not in ("127.0.0.1", "localhost", "[::1]") or client not in ("127.0.0.1", "::1", "localhost"):
            raise HTTPException(403, "The model settings are used from the browser on the computer running Road Texture Agent.")

    async def body_of(req):
        try:
            b = await req.json()
        except ValueError:
            b = {}
        return b if isinstance(b, dict) else {}

    @app.get("/api/agent/model3d/settings")
    def agent_model3d_settings():
        return store.public()

    @app.post("/api/agent/model3d/settings")
    async def agent_model3d_save(req: Request):
        own_page_only(req)
        body = await body_of(req)
        try:
            with LOCK:
                return store.save(body)
        except (ValueError, OSError) as e:
            raise HTTPException(400, str(e))

    @app.post("/api/agent/model3d/test")
    async def agent_model3d_test(req: Request):
        own_page_only(req)
        body = await body_of(req)
        import asyncio
        s = store.settings()
        source = body.get("source") or s["source"]
        if source == "agent":
            st = MRT.status()
            return {"ok": st["ready"], "text": "The built-in builder is ready." if st["ready"] else "Missing: " + ", ".join(st["missing"]) + ". " + st["how"]}
        if source == "image":
            try:
                return await asyncio.to_thread(G.check, gen.settings(), gen.keys(), gen.settings()["provider"])
            except G.ProviderError as e:
                return {"ok": False, "text": str(e)}
        return await asyncio.to_thread(check3d, store, body.get("provider") or s["provider"])

    @app.get("/api/agent/model3d/tools")
    def agent_model3d_tools():
        return tools_info()

    @app.post("/api/agent/model3d/install")
    async def agent_model3d_install(req: Request):
        own_page_only(req)
        return start_install()

    @app.post("/api/agent/model3d/jobs")
    async def agent_model3d_start(req: Request):
        own_page_only(req)
        body = await body_of(req)
        return {"id": start_job(lambda progress: make(store, gen, Path(work), body, progress))}

    @app.post("/api/agent/model3d/placement")
    async def agent_model3d_placement(req: Request):
        own_page_only(req)
        body = await body_of(req)
        scene = str(body.get("scene") or "")
        if not re.fullmatch(r"[\w-]{1,64}", scene):
            raise HTTPException(400, "Which scene?")
        with LOCK:
            return {"x": store.place(scene, body.get("footprint") or 1)}

    @app.get("/api/agent/model3d/jobs/{jid}")
    def agent_model3d_job(jid: str):
        job = JOBS.get(jid)
        if not job:
            raise HTTPException(404, "No such job.")
        return {k: v for k, v in job.items() if k != "t0"} | {"elapsed_s": int(time.time() - job["t0"])}

    @app.get("/api/agent/model3d/file/{mid}/{name}")
    def agent_model3d_file(mid: str, name: str):
        if not re.fullmatch(r"[0-9a-f]{12}", mid) or name not in ("model.glb", "picture.png"):
            raise HTTPException(404, "No such file.")
        path = MB.out_dir(work) / mid / name
        if not path.is_file():
            raise HTTPException(404, "No such file.")
        return FileResponse(path, media_type="model/gltf-binary" if name.endswith(".glb") else "image/png")

    @app.get("/api/agent/model3d/download/{mid}")
    def agent_model3d_download(mid: str, format: str = "glb", name: str = "3d-model"):
        """Download one generated model as a ZIP containing the chosen format and a textures folder."""
        if not re.fullmatch(r"[0-9a-f]{12}", mid):
            raise HTTPException(404, "No such model.")
        fmt = str(format or "").lower()
        if fmt not in ("fbx", "obj", "glb"):
            raise HTTPException(400, "Choose FBX, OBJ or GLB.")
        glb = MB.out_dir(work) / mid / "model.glb"
        if not glb.is_file():
            raise HTTPException(404, "The generated 3D model is no longer available.")
        stem = re.sub(r"[^\w .()+,'&-]+", "_", str(name or "3d-model"), flags=re.UNICODE).strip(" .")[:100] or "3d-model"
        out_dir = Path(work) / "agent" / "model3d" / "exports"
        out_dir.mkdir(parents=True, exist_ok=True)
        out = out_dir / (mid + "_" + fmt + ".zip")
        try:
            from app import formats as FMT
            if fmt in ("fbx", "obj"):
                FMT.convert(str(glb), str(out), fmt, stem, False, False, "+y", "textures")
            else:
                model = FMT.read_glb(str(glb))
                with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED, compresslevel=6) as archive:
                    archive.write(glb, stem + ".glb")
                    ext = {"image/png": ".png", "image/jpeg": ".jpg", "image/webp": ".webp" }
                    for index, (raw, mime) in enumerate(model.get("images", []), 1):
                        archive.writestr(f"textures/texture_{index:03d}{ext.get(mime, '.bin')}", raw)
            with zipfile.ZipFile(out, "a", zipfile.ZIP_DEFLATED) as archive:
                if not any(item.startswith("textures/") for item in archive.namelist()):
                    archive.writestr("textures/", b"")
        except Exception as exc:
            out.unlink(missing_ok=True)
            raise HTTPException(500, f"Could not package the {fmt.upper()} model: {exc}")
        return FileResponse(out, media_type="application/zip", filename=stem + ".zip")
