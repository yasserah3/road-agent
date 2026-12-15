"""
The Agent's daily training (phase 2): it fetches the new sets of the training dataset, learns from them
(app/agent_learn.py) and keeps a log of each day.

Where the sets come from (settings "source"):

  drive    the "Texture Agent" folder in Google Drive, read with the user's own Google sign-in
           (OAuth 2.0 for desktop apps: the user's own OAuth client, a loopback redirect to a one-off
           listener on 127.0.0.1 with PKCE, scope drive.readonly: the agent can never change the Drive).
  folder   a folder on this computer with the same layout (for example the folder Google Drive for
           desktop keeps in sync).

The layout is read, not assumed: Domain / Category / <Slug>_Day<DD>_Set<NN>/ files. Any folder that holds
pictures or texts is a set; its first folder is its domain and the folder above it its category.

Everything lives in the workspace:

  agent/training/settings.json   source, Drive folder, local folder, schedule {on, time, days}, domains, keep
  agent/training/drive/client.json   the user's OAuth client (id and secret)
  agent/training/drive/token.json    the sign-in (refresh token, access token, name and address)
  agent/training/state.json      last run, the day the schedule last ran, the domains seen
  agent/training/sets/<id>.json  what one set taught (agent_learn.analyse_set)
  agent/training/sets_index.json one line per set (for lists and the agent's answers)
  agent/training/knowledge.json  everything learned (agent_learn.aggregate), history/<date>.json per day
  agent/training/days/<date>.json + .md   each day's log: what was found, fetched, learned and gained
  agent/training/patches/        the patch libraries of the material colour maps
  agent/training/thumbs/         small copies of pictures for the Training view
  agent/dataset/index.json       the files fetched (with their Drive version, so only changes are fetched)
  agent/dataset/<domain>/<category>/<set>/...   the sets themselves

The schedule runs while the server runs: at the chosen time on the chosen days, once a day. A day that
was missed (the program was closed at that time) runs at the next start. Changing the schedule never
starts a run at once: it counts from the next chosen time.

For tests, the Google addresses can be pointed elsewhere with RTA_GOOGLE_AUTH_URL, RTA_GOOGLE_TOKEN_URL,
RTA_GOOGLE_REVOKE_URL and RTA_GOOGLE_DRIVE_API.
"""

from __future__ import annotations

import base64
import datetime as dt
import hashlib
import json
import os
import re
import secrets
import shutil
import threading
import time
import traceback
import urllib.error
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path

# at module level: with postponed annotations FastAPI resolves `req: Request` from these globals
from fastapi import HTTPException, Request
from fastapi.responses import FileResponse, JSONResponse, PlainTextResponse

from app import agent_learn as AL

AUTH_URL = os.environ.get("RTA_GOOGLE_AUTH_URL", "https://accounts.google.com/o/oauth2/v2/auth")
TOKEN_URL = os.environ.get("RTA_GOOGLE_TOKEN_URL", "https://oauth2.googleapis.com/token")
REVOKE_URL = os.environ.get("RTA_GOOGLE_REVOKE_URL", "https://oauth2.googleapis.com/revoke")
DRIVE_API = os.environ.get("RTA_GOOGLE_DRIVE_API", "https://www.googleapis.com/drive/v3").rstrip("/")
SCOPE = "https://www.googleapis.com/auth/drive.readonly"
FOLDER_MIME = "application/vnd.google-apps.folder"
SHORTCUT_MIME = "application/vnd.google-apps.shortcut"

DEFAULT_ROOT = "1O2wMCoBZMem536B2MWBq3AsGnRZ_x1nH"      # the "Texture Agent" folder
FETCH_EXT = AL.IMG_EXT | AL.TXT_EXT | {".json"}
MAX_FILE = 300 * 1024 * 1024
MIN_FREE = 1536 * 1024 * 1024        # stop fetching below 1.5 GB free
MAX_DEPTH = 5
SMALL_SIDE = 512

_LOCK = threading.RLock()


# ==================================================================== small helpers
def _write_json(path: Path, data, pretty=False) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(path.suffix + ".tmp")
    tmp.write_text(json.dumps(data, ensure_ascii=False, indent=1 if pretty else None,
                              separators=None if pretty else (",", ":")), encoding="utf-8")
    os.replace(tmp, path)


def _read_json(path: Path, default):
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return default


def _safe(name: str, limit=120) -> str:
    """A file or folder name that is safe on every system (the Drive name kept readable)."""
    s = re.sub(r'[<>:"/\\|?*\x00-\x1f]+', "_", str(name or "")).strip().strip(".")
    return (s or "_")[:limit]


def _set_id(key: str) -> str:
    return re.sub(r"[^A-Za-z0-9_-]+", "_", key)[-150:] + "_" + hashlib.sha1(key.encode("utf-8")).hexdigest()[:8]


def _today() -> str:
    return dt.date.today().isoformat()


def folder_id_of(text: str) -> str:
    """A Drive folder id from an id or any Drive link to it."""
    t = str(text or "").strip()
    m = re.search(r"/folders/([A-Za-z0-9_-]{10,})", t) or re.search(r"[?&]id=([A-Za-z0-9_-]{10,})", t)
    if m:
        return m.group(1)
    if re.fullmatch(r"[A-Za-z0-9_-]{10,120}", t):
        return t
    raise ValueError("That is not a Google Drive folder link or id.")


class Stopped(Exception):
    pass


class DriveError(Exception):
    def __init__(self, message, status=0):
        super().__init__(message)
        self.status = status


# ==================================================================== HTTP (no extra packages)
def _http(method, url, data=None, headers=None, timeout=60, stream_to: Path | None = None, stop=None):
    body = None
    hdrs = dict(headers or {})
    if isinstance(data, dict):
        body = urllib.parse.urlencode(data).encode()
        hdrs.setdefault("Content-Type", "application/x-www-form-urlencoded")
    elif isinstance(data, (bytes, bytearray)):
        body = bytes(data)
    req = urllib.request.Request(url, data=body, headers=hdrs, method=method)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            if stream_to is None:
                return r.status, r.read()
            tmp = stream_to.with_name(stream_to.name + ".part")
            tmp.parent.mkdir(parents=True, exist_ok=True)
            n = 0
            with open(tmp, "wb") as f:
                while True:
                    if stop and stop():
                        raise Stopped()
                    chunk = r.read(1 << 20)
                    if not chunk:
                        break
                    f.write(chunk)
                    n += len(chunk)
                    if n > MAX_FILE:
                        raise DriveError("A file is bigger than 300 MB; it was left out.")
            os.replace(tmp, stream_to)
            return r.status, n
    except urllib.error.HTTPError as e:
        raw = e.read()[:4000]
        msg = ""
        try:
            j = json.loads(raw.decode("utf-8", "replace"))
            err = j.get("error")
            msg = (err.get("message") if isinstance(err, dict) else (j.get("error_description") or err)) or ""
        except ValueError:
            msg = raw.decode("utf-8", "replace")[:300]
        raise DriveError(_explain(e.code, str(msg)), e.code) from None
    except urllib.error.URLError as e:
        raise DriveError(f"Could not reach Google ({e.reason}). Check the internet connection.") from None
    finally:
        if stream_to is not None:
            part = stream_to.with_name(stream_to.name + ".part")
            if part.exists() and not stream_to.exists():
                try:
                    part.unlink()
                except OSError:
                    pass


def _explain(code, msg):
    low = msg.lower()
    if code == 401 or "invalid_grant" in low:
        return "Google refused the sign-in (it may have been withdrawn or expired). Sign in again."
    if code == 403 and ("not been used" in low or "disabled" in low or "accessnotconfigured" in low):
        return "The Google Drive API is not turned on for your OAuth client's Google Cloud project. Turn it on, then try again."
    if code == 403:
        return f"Google Drive refused: {msg or 'no access to this folder'}."
    if code == 404:
        return "Google Drive did not find that folder. Check the folder link, and that your Google account can open it."
    if code == 429 or "rate" in low:
        return "Google Drive asked to slow down. The next run goes on where this one stopped."
    return f"Google answered {code}: {msg or 'an error'}"


# ==================================================================== Google sign-in
class DriveAuth:
    def __init__(self, folder: Path):
        self.dir = folder
        self.pending = None
        self.last_error = ""

    # ---- the user's OAuth client
    def client(self):
        c = _read_json(self.dir / "client.json", None)
        return c if isinstance(c, dict) and c.get("client_id") else None

    def set_client(self, data: dict):
        if isinstance(data.get("json"), str) and data["json"].strip():
            try:
                j = json.loads(data["json"])
            except ValueError:
                raise ValueError("That file is not the JSON file Google gives for an OAuth client.") from None
            inner = j.get("installed") or j.get("web") or j
            data = {"client_id": inner.get("client_id"), "client_secret": inner.get("client_secret")}
            if j.get("web"):
                raise ValueError("That is a Web application client. Make one of type Desktop app.")
        cid = str(data.get("client_id") or "").strip()
        sec = str(data.get("client_secret") or "").strip()
        if not re.fullmatch(r"[0-9A-Za-z._-]{10,200}\.apps\.googleusercontent\.com", cid):
            raise ValueError("The client ID ends in .apps.googleusercontent.com — copy it from Google Cloud Console.")
        if sec and not re.fullmatch(r"[0-9A-Za-z_-]{6,200}", sec):
            raise ValueError("That client secret does not look right.")
        old = self.client() or {}
        if old.get("client_id") != cid:
            self.sign_out(revoke=False)
        _write_json(self.dir / "client.json", {"client_id": cid, "client_secret": sec or old.get("client_secret", "")})
        return self.status()

    def forget_client(self):
        self.sign_out()
        try:
            (self.dir / "client.json").unlink()
        except OSError:
            pass
        return self.status()

    # ---- the sign-in itself
    def token(self):
        t = _read_json(self.dir / "token.json", None)
        return t if isinstance(t, dict) and t.get("refresh_token") else None

    def status(self):
        c, t = self.client(), self.token()
        p = self.pending
        return {
            "client": bool(c), "client_hint": (c["client_id"][:14] + "…") if c else "",
            "signed_in": bool(t), "name": (t or {}).get("name", ""), "email": (t or {}).get("email", ""),
            "login_pending": bool(p and not p.get("done")), "login_error": self.last_error,
        }

    def start_login(self):
        c = self.client()
        if not c:
            raise ValueError("Add your Google OAuth client first (its client ID and secret).")
        self._close_pending()
        verifier = secrets.token_urlsafe(64)[:96]
        challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).decode().rstrip("=")
        state = secrets.token_urlsafe(24)
        auth = self
        pending = {"state": state, "verifier": verifier, "done": False, "started": time.time()}

        class Handler(BaseHTTPRequestHandler):
            def log_message(self, *a):
                pass

            def do_GET(self):
                u = urllib.parse.urlparse(self.path)
                if u.path not in ("/", ""):
                    self.send_response(404)
                    self.end_headers()
                    return
                q = urllib.parse.parse_qs(u.query)
                ok, text = auth._finish(pending, q)
                page = ("<!doctype html><meta charset=utf-8><title>Road Texture Agent</title>"
                        "<body style='font:16px system-ui;background:#0f172a;color:#e2e8f0;display:grid;place-items:center;height:90vh'>"
                        f"<div style='max-width:520px;text-align:center'><h2>{'Signed in' if ok else 'Not signed in'}</h2>"
                        f"<p>{text}</p><p style='color:#94a3b8'>You can close this window and go back to Road Texture Agent.</p></div>")
                data = page.encode("utf-8")
                self.send_response(200)
                self.send_header("Content-Type", "text/html; charset=utf-8")
                self.send_header("Content-Length", str(len(data)))
                self.end_headers()
                self.wfile.write(data)

        srv = HTTPServer(("127.0.0.1", 0), Handler)
        srv.timeout = 1.0
        redirect = f"http://127.0.0.1:{srv.server_port}/"
        pending.update(server=srv, redirect=redirect)
        self.pending = pending
        self.last_error = ""

        def serve():
            try:
                while not pending["done"] and time.time() - pending["started"] < 600:
                    srv.handle_request()
            finally:
                if not pending["done"]:
                    pending["done"] = True
                    if not auth.last_error:
                        auth.last_error = "The sign-in window was not finished within 10 minutes."
                try:
                    srv.server_close()
                except OSError:
                    pass

        threading.Thread(target=serve, daemon=True, name="rta-drive-login").start()
        url = AUTH_URL + "?" + urllib.parse.urlencode({
            "client_id": c["client_id"], "redirect_uri": redirect, "response_type": "code", "scope": SCOPE,
            "code_challenge": challenge, "code_challenge_method": "S256", "access_type": "offline",
            "prompt": "consent", "state": state,
        })
        return {"url": url}

    def _finish(self, pending, q):
        try:
            if (q.get("state") or [""])[0] != pending["state"]:
                raise DriveError("The answer did not belong to this sign-in. Try again.")
            if q.get("error"):
                raise DriveError("Google did not sign in: " + q["error"][0].replace("_", " ") + ".")
            code = (q.get("code") or [""])[0]
            if not code:
                raise DriveError("Google sent no code back. Try again.")
            c = self.client() or {}
            _, raw = _http("POST", TOKEN_URL, {
                "code": code, "client_id": c.get("client_id", ""), "client_secret": c.get("client_secret", ""),
                "redirect_uri": pending["redirect"], "grant_type": "authorization_code", "code_verifier": pending["verifier"],
            })
            tok = json.loads(raw)
            if not tok.get("refresh_token"):
                raise DriveError("Google gave no lasting sign-in (refresh token). Remove the app's access in your Google account and sign in again.")
            data = {"refresh_token": tok["refresh_token"], "access_token": tok.get("access_token", ""),
                    "expires_at": time.time() + float(tok.get("expires_in") or 3000), "scope": tok.get("scope", SCOPE)}
            _write_json(self.dir / "token.json", data)
            try:
                _, raw = _http("GET", DRIVE_API + "/about?fields=user(displayName,emailAddress)",
                               headers={"Authorization": "Bearer " + data["access_token"]})
                user = json.loads(raw).get("user") or {}
                data.update(name=user.get("displayName", ""), email=user.get("emailAddress", ""))
                _write_json(self.dir / "token.json", data)
            except (DriveError, ValueError):
                pass
            self.last_error = ""
            who = data.get("email") or data.get("name") or "your Google account"
            return True, f"Road Texture Agent can now read your Google Drive as {who} (read only)."
        except (DriveError, ValueError) as e:
            self.last_error = str(e)
            return False, str(e)
        finally:
            pending["done"] = True

    def _close_pending(self):
        p = self.pending
        if p and not p.get("done"):
            p["done"] = True
        self.pending = None

    def access_token(self, force=False):
        t = self.token()
        if not t:
            raise DriveError("Not signed in to Google Drive. Sign in from the Agent's Training view.", 401)
        if not force and t.get("access_token") and time.time() < float(t.get("expires_at") or 0) - 90:
            return t["access_token"]
        c = self.client() or {}
        try:
            _, raw = _http("POST", TOKEN_URL, {"refresh_token": t["refresh_token"], "client_id": c.get("client_id", ""),
                                               "client_secret": c.get("client_secret", ""), "grant_type": "refresh_token"})
        except DriveError as e:
            if e.status in (400, 401):
                self.sign_out(revoke=False)
            raise
        tok = json.loads(raw)
        t.update(access_token=tok.get("access_token", ""), expires_at=time.time() + float(tok.get("expires_in") or 3000))
        _write_json(self.dir / "token.json", t)
        return t["access_token"]

    def sign_out(self, revoke=True):
        t = self.token()
        if t and revoke:
            try:
                _http("POST", REVOKE_URL, {"token": t["refresh_token"]}, timeout=15)
            except DriveError:
                pass
        try:
            (self.dir / "token.json").unlink()
        except OSError:
            pass
        return self.status()


# ==================================================================== where the sets come from
class DriveSource:
    kind = "drive"

    def __init__(self, auth: DriveAuth, root_id: str):
        self.auth, self.root_id = auth, root_id

    def _get(self, path, params=None, stream_to=None, stop=None):
        url = DRIVE_API + path + ("?" + urllib.parse.urlencode(params) if params else "")
        for attempt in range(4):
            try:
                hdr = {"Authorization": "Bearer " + self.auth.access_token(force=attempt == 1)}
                return _http("GET", url, headers=hdr, stream_to=stream_to, stop=stop, timeout=120)
            except DriveError as e:
                if e.status == 401 and attempt == 0:
                    continue
                if e.status in (429, 500, 502, 503, 504) and attempt < 3:
                    time.sleep(2 ** attempt * 2)
                    continue
                raise
        raise DriveError("Google Drive did not answer.")

    def root(self):
        _, raw = self._get(f"/files/{self.root_id}", {"fields": "id,name,mimeType", "supportsAllDrives": "true"})
        j = json.loads(raw)
        if j.get("mimeType") != FOLDER_MIME:
            raise DriveError("That Drive link is a file, not a folder.")
        return {"id": j["id"], "name": j.get("name", "")}

    def children(self, fid):
        out, token = [], None
        q = f"'{fid}' in parents and trashed = false"
        while True:
            params = {"q": q, "pageSize": 1000, "orderBy": "name", "supportsAllDrives": "true", "includeItemsFromAllDrives": "true",
                      "fields": "nextPageToken,files(id,name,mimeType,size,md5Checksum,modifiedTime,shortcutDetails(targetId,targetMimeType))"}
            if token:
                params["pageToken"] = token
            _, raw = self._get("/files", params)
            j = json.loads(raw)
            for f in j.get("files") or []:
                mime = f.get("mimeType", "")
                fid2 = f["id"]
                if mime == SHORTCUT_MIME:
                    sd = f.get("shortcutDetails") or {}
                    fid2, mime = sd.get("targetId") or fid2, sd.get("targetMimeType") or mime
                folder = mime == FOLDER_MIME
                gdoc = mime.startswith("application/vnd.google-apps.") and not folder
                out.append({"id": fid2, "name": f.get("name", ""), "folder": folder, "gdoc": gdoc, "mime": mime,
                            "size": int(f.get("size") or 0), "version": f.get("md5Checksum") or f.get("modifiedTime") or ""})
            token = j.get("nextPageToken")
            if not token:
                return out

    def fetch(self, item, dest: Path, stop=None):
        if item.get("gdoc"):
            if item.get("mime") != "application/vnd.google-apps.document":
                return 0
            return self._get(f"/files/{item['id']}/export", {"mimeType": "text/plain"}, stream_to=dest, stop=stop)[1]
        return self._get(f"/files/{item['id']}", {"alt": "media", "supportsAllDrives": "true"}, stream_to=dest, stop=stop)[1]


class FolderSource:
    kind = "folder"

    def __init__(self, path: str):
        self.base = Path(path).expanduser()

    def root(self):
        if not self.base.is_dir():
            raise DriveError(f"The folder {self.base} is not there.")
        return {"id": str(self.base), "name": self.base.name}

    def children(self, fid):
        p = Path(fid)
        out = []
        try:
            entries = sorted(p.iterdir(), key=lambda x: x.name.lower())
        except OSError as e:
            raise DriveError(f"Could not read {p}: {e}") from None
        for c in entries:
            if c.name.startswith(".") or c.is_symlink():
                continue
            try:
                st = c.stat()
            except OSError:
                continue
            folder = c.is_dir()
            out.append({"id": str(c), "name": c.name, "folder": folder, "gdoc": False, "mime": "",
                        "size": 0 if folder else st.st_size, "version": "" if folder else f"{st.st_size}:{int(st.st_mtime)}"})
        return out

    def fetch(self, item, dest: Path, stop=None):
        dest.parent.mkdir(parents=True, exist_ok=True)
        tmp = dest.with_name(dest.name + ".part")
        shutil.copyfile(item["id"], tmp)
        os.replace(tmp, dest)
        return item.get("size") or dest.stat().st_size


# ==================================================================== the trainer
def clean_settings(data: dict, old: dict) -> dict:
    s = json.loads(json.dumps(old))
    if "source" in data:
        if data["source"] not in ("drive", "folder"):
            raise ValueError("The source is Google Drive or a folder.")
        s["source"] = data["source"]
    if "drive_root" in data:
        s["drive_root"] = folder_id_of(data["drive_root"]) if str(data["drive_root"] or "").strip() else DEFAULT_ROOT
    if "folder" in data:
        f = str(data["folder"] or "").strip()
        if len(f) > 1000:
            raise ValueError("That folder path is too long.")
        s["folder"] = f
    if "schedule" in data and isinstance(data["schedule"], dict):
        sch = dict(s["schedule"])
        d = data["schedule"]
        if "on" in d:
            sch["on"] = bool(d["on"])
        if "time" in d:
            if not re.fullmatch(r"([01]\d|2[0-3]):[0-5]\d", str(d["time"])):
                raise ValueError("The time is HH:MM (24 hours), for example 03:00.")
            sch["time"] = str(d["time"])
        if "days" in d:
            days = sorted({int(x) for x in d["days"] if str(x).isdigit() and 0 <= int(x) <= 6})
            if not days:
                raise ValueError("Choose at least one day.")
            sch["days"] = days
        s["schedule"] = sch
    if "domains" in data:
        s["domains"] = [str(x)[:120] for x in (data["domains"] or [])][:60]
    if "keep" in data:
        if data["keep"] not in ("full", "small"):
            raise ValueError("Keep the pictures full size or small.")
        s["keep"] = data["keep"]
    return s


DEFAULT_SETTINGS = {"source": "drive", "drive_root": DEFAULT_ROOT, "folder": "", "keep": "full", "domains": [],
                    "schedule": {"on": False, "time": "03:00", "days": [0, 1, 2, 3, 4, 5, 6]}}


class Trainer:
    def __init__(self, work: Path):
        self.root = Path(work) / "agent" / "training"
        self.data = Path(work) / "agent" / "dataset"
        self.auth = DriveAuth(self.root / "drive")
        self.job = None
        self.thread = None
        self.stop_flag = threading.Event()
        self._knowledge_cache = None

    # ---- settings and state
    def settings(self):
        s = _read_json(self.root / "settings.json", None)
        base = json.loads(json.dumps(DEFAULT_SETTINGS))
        if isinstance(s, dict):
            base.update({k: v for k, v in s.items() if k in base})
            base["schedule"] = {**DEFAULT_SETTINGS["schedule"], **(s.get("schedule") or {})}
        return base

    def save_settings(self, data):
        with _LOCK:
            old = self.settings()
            new = clean_settings(data, old)
            # a schedule change counts from the next chosen time: never a run at once
            sch = new["schedule"]
            if sch["on"] and (sch != old["schedule"] or not old["schedule"]["on"]):
                now = dt.datetime.now()
                hh, mm = (int(x) for x in sch["time"].split(":"))
                if now >= now.replace(hour=hh, minute=mm, second=0, microsecond=0):
                    st = self.state()
                    st["schedule_ran"] = _today()
                    self.save_state(st)
            _write_json(self.root / "settings.json", new, pretty=True)
            return new

    def state(self):
        st = _read_json(self.root / "state.json", {})
        return st if isinstance(st, dict) else {}

    def save_state(self, st):
        _write_json(self.root / "state.json", st, pretty=True)

    def index(self):
        ix = _read_json(self.data / "index.json", {})
        if not isinstance(ix, dict):
            ix = {}
        ix.setdefault("sets", {})
        return ix

    def source(self):
        s = self.settings()
        if s["source"] == "folder":
            if not s["folder"]:
                raise DriveError("Choose the dataset folder on this computer first.")
            return FolderSource(s["folder"])
        if not self.auth.client():
            raise DriveError("Add your Google OAuth client and sign in first (Training › Google Drive).")
        if not self.auth.token():
            raise DriveError("Sign in to Google Drive first (Training › Google Drive).")
        return DriveSource(self.auth, s["drive_root"])

    def ready(self):
        s = self.settings()
        if s["source"] == "folder":
            return bool(s["folder"]) and Path(s["folder"]).expanduser().is_dir()
        return bool(self.auth.client() and self.auth.token())

    # ---- status
    def next_run(self):
        s = self.settings()["schedule"]
        if not s["on"]:
            return None
        now = dt.datetime.now()
        hh, mm = (int(x) for x in s["time"].split(":"))
        ran = self.state().get("schedule_ran")
        for i in range(8):
            day = (now + dt.timedelta(days=i)).date()
            if day.weekday() not in s["days"]:
                continue
            at = dt.datetime.combine(day, dt.time(hh, mm))
            if i == 0 and ran == day.isoformat():
                continue
            return max(at, now).isoformat(timespec="minutes")
        return None

    def status(self):
        ix = self.index()
        k = self.knowledge_light()
        st = self.state()
        sets = ix["sets"]
        size = sum(f.get("size") or 0 for e in sets.values() for f in (e.get("files") or {}).values())
        days = []
        for p in sorted((self.root / "days").glob("*.json"), reverse=True)[:21]:
            d = _read_json(p, {})
            runs = d.get("runs") or []
            days.append({"date": d.get("date") or p.stem, "runs": len(runs),
                         "new_sets": sum(r.get("new_sets", 0) for r in runs), "updated_sets": sum(r.get("updated_sets", 0) for r in runs),
                         "files": sum(r.get("files", 0) for r in runs), "bytes": sum(r.get("bytes", 0) for r in runs),
                         "learned": sum(r.get("learned", 0) for r in runs), "errors": sum(len(r.get("errors") or []) for r in runs),
                         "new_words": sum((r.get("gained") or {}).get("new_word_count", 0) for r in runs),
                         "state": runs[-1].get("state") if runs else ""})
        return {
            "settings": self.settings(), "drive": self.auth.status(), "ready": self.ready(),
            "job": dict(self.job) if self.job else None, "last": st.get("last"), "next_run": self.next_run(),
            "domains_seen": st.get("domains_seen") or [], "root_name": st.get("root_name", ""),
            "totals": {"sets": len(sets), "files": sum(len(e.get("files") or {}) for e in sets.values()), "bytes": size,
                       "learned": k.get("sets", 0), "words": k.get("words", 0), "categories": k.get("categories", 0),
                       "domains": k.get("domains", 0), "effects": k.get("effects", 0)},
            "days": days,
        }

    # ---- knowledge
    def knowledge(self):
        if self._knowledge_cache is None:
            self._knowledge_cache = _read_json(self.root / "knowledge.json", None) or {}
        return self._knowledge_cache

    def knowledge_light(self):
        k = self.knowledge()
        doms = k.get("domains") or {}
        return {"sets": k.get("sets", 0), "words": len(k.get("vocabulary") or {}), "domains": len(doms),
                "categories": sum(len(d.get("categories") or {}) for d in doms.values()), "effects": len(k.get("effects") or [])}

    def knowledge_for_agent(self):
        """What the agent loads at start: everything but the long word counts (the words most used first)."""
        k = self.knowledge()
        if not k:
            return {"sets": 0}
        vocab = k.get("vocabulary") or {}
        words = sorted(vocab.items(), key=lambda x: (-x[1][1], -x[1][0]))[:25000]
        out = {kk: v for kk, v in k.items() if kk not in ("vocabulary", "phrases")}
        out["vocabulary"] = {w: v for w, v in words}
        out["phrases"] = dict(list((k.get("phrases") or {}).items())[:1500])
        return out

    # ---- running
    def running(self):
        return bool(self.thread and self.thread.is_alive())

    def start(self, what="all", reason="manual"):
        if what not in ("all", "fetch", "learn"):
            raise ValueError("Run all, fetch or learn.")
        with _LOCK:
            if self.running():
                raise ValueError("The training is already running.")
            if what != "learn" and not self.ready():
                self.source()      # says what is missing
            self.stop_flag.clear()
            self.job = {"state": "running", "what": what, "reason": reason, "started": time.time(), "step": "Starting",
                        "done": 0, "total": 0, "current": "", "files": 0, "bytes": 0, "found_sets": 0, "new_sets": 0,
                        "updated_sets": 0, "learned": 0, "errors": []}
            self.thread = threading.Thread(target=self._run, args=(what, reason), daemon=True, name="rta-agent-training")
            self.thread.start()
            return dict(self.job)

    def stop(self):
        self.stop_flag.set()
        return {"stopping": self.running()}

    def _check(self):
        if self.stop_flag.is_set():
            raise Stopped()

    def _err(self, text):
        j = self.job
        if j is not None and len(j["errors"]) < 60:
            j["errors"].append(str(text)[:400])

    def _run(self, what, reason):
        j = self.job
        old_k = None
        report = ""
        try:
            old_k = _read_json(self.root / "knowledge.json", None)
            if what in ("all", "fetch"):
                report = self._fetch(j)
            if what in ("all", "learn"):
                self._learn(j)
            j["state"] = "done"
            j["step"] = "Done"
        except Stopped:
            j["state"] = "stopped"
            j["step"] = "Stopped"
        except DriveError as e:
            j["state"] = "error"
            j["step"] = str(e)
            self._err(str(e))
        except Exception as e:       # never let the thread die silently
            j["state"] = "error"
            j["step"] = f"Something went wrong: {e}"
            self._err(f"{e}\n{traceback.format_exc(limit=4)}")
        finally:
            j["finished"] = time.time()
            try:
                self._log_day(j, old_k, report)
            except Exception as e:
                self._err(f"Could not write the day's log: {e}")
            st = self.state()
            st["last"] = {k: j.get(k) for k in ("state", "what", "reason", "started", "finished", "new_sets", "updated_sets",
                                                    "files", "bytes", "learned", "step")} | {"errors": len(j["errors"])}
            self.save_state(st)

    # ---- fetching
    def _fetch(self, j):
        src = self.source()
        s = self.settings()
        j["step"] = "Connecting"
        root = src.root()
        st = self.state()
        st["root_name"] = root.get("name", "")
        self.save_state(st)
        j["step"] = "Looking for sets"
        found, root_files, domains = [], [], []

        def walk(fid, parts, depth):
            self._check()
            kids = src.children(fid)
            files = [k for k in kids if not k["folder"] and Path(k["name"]).suffix.lower() in FETCH_EXT | ({".md"} if depth == 0 else set())
                     or (k.get("gdoc") and depth == 0)]
            if depth == 0:
                root_files.extend(files)
            elif any(Path(f["name"]).suffix.lower() in AL.IMG_EXT | AL.TXT_EXT for f in files):
                found.append({"parts": parts, "files": files})
            if depth >= MAX_DEPTH:
                return
            for k in kids:
                if not k["folder"] or k["name"].startswith((".", "_")):
                    continue
                if depth == 0:
                    domains.append(k["name"])
                    if s["domains"] and k["name"] not in s["domains"]:
                        continue
                j["current"] = "/".join(parts + [k["name"]])
                walk(k["id"], parts + [k["name"]], depth + 1)

        walk(root["id"], [], 0)
        st = self.state()
        st["domains_seen"] = domains
        self.save_state(st)
        j["found_sets"] = len(found)

        # the day's report at the top of the dataset
        report = ""
        for f in root_files:
            if "report" in f["name"].lower() or f["name"].lower().endswith(".md"):
                dest = self.data / "_report" / _safe(f["name"] if not f.get("gdoc") else f["name"] + ".txt")
                try:
                    src.fetch(f, dest, stop=self.stop_flag.is_set)
                    text = dest.read_text(encoding="utf-8", errors="replace")[:6000]
                    # the day's log quotes the report only when it changed
                    h = hashlib.sha1(text.encode("utf-8")).hexdigest()
                    st = self.state()
                    hashes = st.get("report_hashes") or {}
                    if hashes.get(f["name"]) != h:
                        report += (("\n\n" if report else "") + text)
                        hashes[f["name"]] = h
                        st["report_hashes"] = hashes
                        self.save_state(st)
                except (DriveError, OSError) as e:
                    self._err(f"{f['name']}: {e}")

        ix = self.index()
        todo = []
        for e in found:
            key = "/".join(_safe(p) for p in e["parts"])
            have = ix["sets"].get(key) or {}
            hf = have.get("files") or {}
            need = [f for f in e["files"] if f["size"] <= MAX_FILE and not f.get("gdoc")
                    and ((hf.get(f["name"]) or {}).get("version") != f["version"]
                         or not (self.data / key / _safe(f["name"])).exists())]
            if need:
                todo.append((key, e, need, bool(have)))
        j["total"] = len(todo)
        j["done"] = 0
        j["step"] = f"Fetching {len(todo)} sets" if todo else "Nothing new to fetch"
        for key, e, need, had in todo:
            self._check()
            free = shutil.disk_usage(self.data if self.data.exists() else self.data.parent if self.data.parent.exists() else Path.cwd()).free
            if free < MIN_FREE:
                raise DriveError(f"Less than {MIN_FREE // 1024 ** 3:.1f} GB is free on the disk; the fetching stopped. Free some space (Clean up) or keep the pictures small.")
            j["current"] = key
            folder = self.data / key
            folder.mkdir(parents=True, exist_ok=True)

            def one(f):
                if self.stop_flag.is_set():
                    return f, 0, "stopped"
                try:
                    return f, src.fetch(f, folder / _safe(f["name"]), stop=self.stop_flag.is_set), None
                except Stopped:
                    return f, 0, "stopped"
                except (DriveError, OSError) as err:
                    return f, 0, str(err)

            got = []
            with ThreadPoolExecutor(max_workers=4 if src.kind == "drive" else 2) as pool:
                for f, n, err in pool.map(one, need):
                    if err == "stopped":
                        continue
                    if err:
                        self._err(f"{key}/{f['name']}: {err}")
                        continue
                    got.append((f, n))
            with _LOCK:
                ix = self.index()
                entry = ix["sets"].setdefault(key, {"parts": e["parts"], "domain": e["parts"][0], "files": {},
                                                    "category": e["parts"][-2] if len(e["parts"]) > 1 else e["parts"][0],
                                                    "name": e["parts"][-1], "first": time.time()})
                for f, n in got:
                    entry["files"][f["name"]] = {"version": f["version"], "size": n or f["size"], "id": f["id"] if src.kind == "drive" else ""}
                entry["fetched"] = time.time()
                entry["learned_version"] = None          # learn it (again)
                _write_json(self.data / "index.json", ix)
            j["files"] += len(got)
            j["bytes"] += sum(n for _, n in got)
            if got:
                j["updated_sets" if had else "new_sets"] += 1
            j["done"] += 1
            self._check()
        return report

    # ---- learning
    def _signature(self, folder: Path):
        h = hashlib.sha1()
        for p in sorted(folder.iterdir()) if folder.is_dir() else []:
            if p.is_file():
                st = p.stat()
                h.update(f"{p.name}:{st.st_size}:{int(st.st_mtime)};".encode())
        return f"{AL.LEARN_VERSION}:{h.hexdigest()[:16]}"

    def _learn(self, j):
        ix = self.index()
        keep = self.settings()["keep"]
        sets_dir = self.root / "sets"
        todo = []
        for key, e in ix["sets"].items():
            folder = self.data / key
            if not folder.is_dir():
                continue
            sig = self._signature(folder)
            res = sets_dir / (_set_id(key) + ".json")
            if e.get("learned_version") == sig and res.exists():
                continue
            todo.append((key, e, folder, sig))
        j["step"] = f"Learning from {len(todo)} sets" if todo else "Nothing new to learn"
        j["total"] = len(todo)
        j["done"] = 0
        learned = []
        try:
            self._learn_sets(j, todo, keep, sets_dir, learned)
        finally:
            self._mark_learned(learned)     # what was learned before a stop is kept
        self._check()
        j["step"] = "Putting it together"
        self.rebuild()

    def _learn_sets(self, j, todo, keep, sets_dir, learned):
        for key, e, folder, sig in todo:
            self._check()
            j["current"] = key
            try:
                r = AL.analyse_set(folder, {"key": key, "domain": e.get("domain"), "category": e.get("category"), "name": e.get("name")},
                                   patches_dir=self.root / "patches")
                for err in r.get("errors") or []:
                    self._err(f"{key}: {err}")
                _write_json(sets_dir / (_set_id(key) + ".json"), r)
                if keep == "small":
                    self._shrink(folder)
                    sig = self._signature(folder)
                learned.append((key, sig))
                j["learned"] += 1
            except Exception as err:
                self._err(f"{key}: {err}")
            j["done"] += 1
            if len(learned) >= 25:
                self._mark_learned(learned)
                learned.clear()

    def _mark_learned(self, learned):
        if not learned:
            return
        with _LOCK:
            ix = self.index()
            for key, sig in learned:
                if key in ix["sets"]:
                    ix["sets"][key]["learned_version"] = sig
            _write_json(self.data / "index.json", ix)

    def _shrink(self, folder: Path):
        from PIL import Image
        for p in folder.iterdir():
            if p.suffix.lower() not in AL.IMG_EXT:
                continue
            try:
                with Image.open(p) as im:
                    if max(im.size) <= SMALL_SIDE:
                        continue
                    im.thumbnail((SMALL_SIDE, SMALL_SIDE))
                    tmp = p.with_name(p.name + ".tmp" + p.suffix)
                    im.save(tmp)
                os.replace(tmp, p)
            except OSError as e:
                self._err(f"{p.name}: could not make it small ({e})")

    def results(self):
        out = []
        for p in sorted((self.root / "sets").glob("*.json")):
            r = _read_json(p, None)
            if isinstance(r, dict) and r.get("key"):
                out.append(r)
        return out

    def rebuild(self):
        """Join every set's result into knowledge.json and the sets index."""
        results = self.results()
        ix = self.index()
        results = [r for r in results if r["key"] in ix["sets"]]
        k = AL.aggregate(results)
        _write_json(self.root / "knowledge.json", k)
        _write_json(self.root / "history" / (_today() + ".json"), k)
        rows = []
        for r in results:
            p = r.get("prompt") or {}
            desc = next((p[x] for x in ("description", "scene", "model", "notes") if p.get(x)), "")
            rows.append({"id": _set_id(r["key"]), "key": r["key"], "domain": r.get("domain"), "category": r.get("category"),
                         "name": r.get("name"), "day": r.get("day"), "set": r.get("set"), "kind": r.get("kind"),
                         "desc": desc[:300], "thumb": r.get("thumb"), "files": r.get("files"),
                         "words": [w for w, _ in sorted((r.get("words") or {}).items(), key=lambda x: -x[1])[:10]],
                         "learned": r.get("learned")})
        rows.sort(key=lambda x: (x["domain"] or "", x["category"] or "", x["day"] or 0, x["set"] or 0, x["name"] or ""))
        _write_json(self.root / "sets_index.json", {"sets": rows})
        self._knowledge_cache = k
        return k

    def sets_list(self, domain=None, category=None, q=None, limit=200):
        rows = (_read_json(self.root / "sets_index.json", {}) or {}).get("sets") or []
        if domain:
            rows = [r for r in rows if r["domain"] == domain]
        if category:
            rows = [r for r in rows if r["category"] == category]
        if q:
            words = [w for w in AL.words_of(q) if w]
            rows = [r for r in rows if all(w in " ".join([r["name"] or "", r["desc"] or "", r["category"] or "", " ".join(r["words"])]).lower() for w in words)]
        return {"sets": rows[-limit:] if limit else rows, "total": len(rows)}

    def set_result(self, sid):
        if not re.fullmatch(r"[A-Za-z0-9_-]{1,200}", sid or ""):
            raise KeyError("No such set.")
        r = _read_json(self.root / "sets" / (sid + ".json"), None)
        if not r:
            raise KeyError("No such set.")
        return r

    def dataset_file(self, key, name, width=None):
        base = self.data.resolve()
        p = (self.data / key / name).resolve()
        if base not in p.parents or not p.is_file() or p.suffix.lower() not in FETCH_EXT:
            raise KeyError("No such file.")
        if width and p.suffix.lower() in AL.IMG_EXT:
            w = max(32, min(1024, int(width)))
            st = p.stat()
            th = self.root / "thumbs" / (hashlib.sha1(f"{p}:{st.st_size}:{st.st_mtime}:{w}".encode()).hexdigest()[:20] + ".jpg")
            if not th.exists():
                from PIL import Image
                th.parent.mkdir(parents=True, exist_ok=True)
                with Image.open(p) as im:
                    im = im.convert("RGB")
                    im.thumbnail((w, w))
                    im.save(th, quality=86)
            return th
        return p

    # ---- the day's log
    def _log_day(self, j, old_k, report):
        new_k = _read_json(self.root / "knowledge.json", None) or {}
        gained = AL.gained(old_k, new_k) if j.get("learned") else {"new_words": [], "new_word_count": 0, "new_categories": [],
                                                                    "moved": [], "new_effects": [], "new_effect_count": 0,
                                                                    "sets_before": (old_k or {}).get("sets", 0), "sets_after": new_k.get("sets", 0)}
        run = {k: j.get(k) for k in ("state", "what", "reason", "started", "finished", "found_sets", "new_sets", "updated_sets",
                                     "files", "bytes", "learned", "step")}
        run["seconds"] = round((j.get("finished") or time.time()) - j["started"], 1)
        run["errors"] = list(j["errors"])
        run["source"] = self.settings()["source"]
        run["gained"] = gained
        if report:
            run["report"] = report
        day = _today()
        path = self.root / "days" / (day + ".json")
        d = _read_json(path, {}) or {}
        d["date"] = day
        d.setdefault("runs", []).append(run)
        _write_json(path, d, pretty=True)
        (self.root / "days" / (day + ".md")).write_text(day_markdown(d), encoding="utf-8")

    def day(self, date):
        if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", date or ""):
            raise KeyError("No such day.")
        d = _read_json(self.root / "days" / (date + ".json"), None)
        if not d:
            raise KeyError("No log for that day.")
        return d

    # ---- the schedule
    def tick(self):
        s = self.settings()["schedule"]
        if not s["on"] or self.running():
            return False
        now = dt.datetime.now()
        if now.weekday() not in s["days"]:
            return False
        hh, mm = (int(x) for x in s["time"].split(":"))
        if now < now.replace(hour=hh, minute=mm, second=0, microsecond=0):
            return False
        st = self.state()
        if st.get("schedule_ran") == _today():
            return False
        if not self.ready():
            return False
        st["schedule_ran"] = _today()
        self.save_state(st)
        try:
            self.start("all", "schedule")
            return True
        except (ValueError, DriveError):
            return False

    def scheduler(self):
        while True:
            time.sleep(20)
            try:
                self.tick()
            except Exception:
                pass


def _mb(n):
    return f"{(n or 0) / 1048576:.1f} MB"


def day_markdown(d):
    lines = [f"# Training log — {d['date']}", ""]
    for i, r in enumerate(d.get("runs") or [], 1):
        when = time.strftime("%H:%M", time.localtime(r.get("started") or 0))
        g = r.get("gained") or {}
        lines += [f"## Run {i} at {when} ({r.get('reason', 'manual')}, {r.get('state')}) — {r.get('seconds')} s", "",
                  f"- Source: {r.get('source')}",
                  f"- Sets found: {r.get('found_sets') or 0}; new {r.get('new_sets') or 0}, changed {r.get('updated_sets') or 0}",
                  f"- Files fetched: {r.get('files') or 0} ({_mb(r.get('bytes'))})",
                  f"- Sets learned: {r.get('learned') or 0} (now {g.get('sets_after', 0)} in all)",
                  f"- New words: {g.get('new_word_count', 0)}" + (f" — {', '.join(g.get('new_words', [])[:30])}" if g.get("new_words") else "")]
        if g.get("new_categories"):
            lines.append(f"- New categories: {', '.join(g['new_categories'])}")
        if g.get("moved"):
            lines.append("- Values that moved:")
            for m in g["moved"][:15]:
                lines.append(f"  - {m['domain']} › {m['category']}: {m['measure']} {m['from']} → {m['to']}")
        if g.get("new_effects"):
            lines.append("- What words do (new):")
            for e in g["new_effects"][:15]:
                lines.append(f"  - “{e['word']}” in {e['domain']}: {e['measure']} {e['without']} → {e['with']} (d = {e['d']})")
        if r.get("errors"):
            lines.append(f"- Problems ({len(r['errors'])}):")
            lines += [f"  - {x.splitlines()[0]}" for x in r["errors"][:20]]
        if r.get("report"):
            lines += ["", "### The dataset's own report", "", r["report"][:3000]]
        lines.append("")
    return "\n".join(lines)


# ==================================================================== routes
def register(app, work: Path):
    tr = Trainer(work)

    def own_page_only(request):
        """Settings, sign-in and runs are for the program's own page on this computer."""
        host = (request.headers.get("host") or "").lower()
        origin = (request.headers.get("origin") or "").lower()
        if origin and origin.split("://", 1)[-1] != host:
            raise HTTPException(403, "Only the program's own page can change the training.")
        client = request.client.host if request.client else ""
        if host.rsplit(":", 1)[0] not in ("127.0.0.1", "localhost", "[::1]") or client not in ("127.0.0.1", "::1", "localhost"):
            raise HTTPException(403, "The training is set up from the browser on the computer running Road Texture Agent.")

    def fail(e):
        if isinstance(e, KeyError):
            raise HTTPException(404, str(e.args[0] if e.args else "Not found."))
        raise HTTPException(400, str(e))

    @app.get("/api/agent/training/status")
    def training_status():
        return tr.status()

    @app.post("/api/agent/training/settings")
    async def training_settings(req: Request):
        own_page_only(req)
        try:
            tr.save_settings(await req.json())
            return tr.status()
        except (ValueError, TypeError) as e:
            fail(e)

    @app.post("/api/agent/training/run")
    async def training_run(req: Request):
        own_page_only(req)
        body = await req.json() if (req.headers.get("content-type") or "").startswith("application/json") else {}
        try:
            tr.start(str((body or {}).get("what") or "all"), "manual")
            return tr.status()
        except (ValueError, DriveError) as e:
            fail(ValueError(str(e)))

    @app.post("/api/agent/training/stop")
    async def training_stop(req: Request):
        own_page_only(req)
        tr.stop()
        return tr.status()

    @app.get("/api/agent/training/knowledge")
    def training_knowledge():
        return JSONResponse(tr.knowledge_for_agent())

    @app.get("/api/agent/training/days/{date}")
    def training_day(date: str):
        """A day's log as JSON, or with .md after the date as the text kept beside it."""
        try:
            if date.endswith(".md"):
                return PlainTextResponse(day_markdown(tr.day(date[:-3])))
            return tr.day(date)
        except KeyError as e:
            fail(e)

    @app.get("/api/agent/training/sets")
    def training_sets(domain: str = "", category: str = "", q: str = "", limit: int = 200):
        return tr.sets_list(domain or None, category or None, q or None, max(0, min(5000, limit)))

    @app.get("/api/agent/training/sets/{sid}")
    def training_set(sid: str):
        try:
            return tr.set_result(sid)
        except KeyError as e:
            fail(e)

    @app.get("/api/agent/training/patches/{name}")
    def training_patches(name: str):
        p = tr.root / "patches" / name
        if not re.fullmatch(r"[A-Za-z0-9_-]{1,200}\.png", name) or not p.is_file():
            raise HTTPException(404, "No such patch sheet.")
        return FileResponse(p, media_type="image/png")

    @app.get("/api/agent/dataset/file")
    def dataset_file(key: str, name: str, w: int = 0):
        try:
            p = tr.dataset_file(key, name, w or None)
        except (KeyError, ValueError, OSError) as e:
            fail(KeyError(str(e)))
        return FileResponse(p, headers={"Cache-Control": "max-age=3600"})

    @app.post("/api/agent/drive/client")
    async def drive_client(req: Request):
        own_page_only(req)
        try:
            return tr.auth.set_client(await req.json())
        except ValueError as e:
            fail(e)

    @app.delete("/api/agent/drive/client")
    async def drive_forget(req: Request):
        own_page_only(req)
        return tr.auth.forget_client()

    @app.post("/api/agent/drive/login")
    async def drive_login(req: Request):
        own_page_only(req)
        try:
            return tr.auth.start_login()
        except ValueError as e:
            fail(e)

    @app.get("/api/agent/drive/status")
    def drive_status():
        return tr.auth.status()

    @app.post("/api/agent/drive/logout")
    async def drive_logout(req: Request):
        own_page_only(req)
        return tr.auth.sign_out()

    def start_scheduler():
        threading.Thread(target=tr.scheduler, daemon=True, name="rta-agent-schedule").start()

    app.router.add_event_handler("startup", start_scheduler)
    app.state.agent_trainer = tr
    return tr
