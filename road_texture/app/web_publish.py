"""
Publishing an exported mobile page into a network folder, with a link to it.

The 3D tab's Mobile version section saves "<project name>.html" into the folder set here (a
mapped drive such as S:\\network\\file or a UNC path such as \\\\server\\share\\file) and
answers with:
  * path: where it was saved, as the folder was given (S:\\network\\file\\building.html);
  * url:  the link to paste in a browser. With a URL base set (a web server that publishes the
          folder), base + file name. Otherwise a file:// link to the file on the network: a
          mapped drive is turned into its \\\\server\\share form first, so the link works on every
          computer on the network, whatever drive letters it uses.

Settings live in the workspace (web_publish.json). Saving and publishing are offered only to a
browser on the computer running Road Agent: they write into a folder on the network.
"""
import json
import os
import re
from pathlib import Path, PurePosixPath, PureWindowsPath
from urllib.parse import quote

SETTINGS = "web_publish.json"
RESERVED = {"con", "prn", "aux", "nul", *(f"com{i}" for i in range(1, 10)), *(f"lpt{i}" for i in range(1, 10))}
MAX_BYTES = 4 * 1024 ** 3                       # a scene file larger than this is not a mobile page


def safe_name(name):
    """A project name usable as a file name everywhere (Windows included), or ValueError."""
    name = re.sub(r"\s+", " ", str(name or "")).strip().rstrip(".")
    if name.lower().endswith(".html"):
        name = name[:-5].rstrip(" .")
    if not name:
        raise ValueError("Enter a project name: it names the HTML file.")
    if len(name) > 80:
        raise ValueError("The project name is too long (80 characters at most).")
    if not re.fullmatch(r"[\w][\w .()+-]*", name, re.UNICODE):
        raise ValueError("Use letters, digits, spaces and - _ . ( ) + in the project name.")
    if name.split(".")[0].strip().lower() in RESERVED:
        raise ValueError(f"'{name}' cannot be used as a file name on Windows.")
    return name


def load_settings(work):
    try:
        data = json.loads((Path(work) / SETTINGS).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        data = {}
    return {"folder": str(data.get("folder") or ""), "url_base": str(data.get("url_base") or "")}


def save_settings(work, folder, url_base=""):
    folder = str(folder or "").strip().strip('"')
    url_base = str(url_base or "").strip()
    if url_base and not re.match(r"^(https?|file)://", url_base, re.I):
        raise ValueError("The URL base must start with http://, https:// or file://")
    data = {"folder": folder, "url_base": url_base}
    p = Path(work) / SETTINGS
    tmp = p.with_suffix(".tmp")
    tmp.write_text(json.dumps(data, indent=2), encoding="utf-8")
    os.replace(tmp, p)
    return data


def unc_of(path, resolver=None):
    """S:\\a\\b -> \\\\server\\share\\a\\b when S: is a mapped network drive (Windows); else as given."""
    p = PureWindowsPath(path)
    if not re.fullmatch(r"[A-Za-z]:", p.drive or ""):
        return str(p)
    remote = (resolver or _mapped_drive)(p.drive)
    if not remote:
        return str(p)
    return str(PureWindowsPath(remote.rstrip("\\/"), *p.parts[1:]))


def _mapped_drive(drive):
    """The \\\\server\\share a drive letter is mapped to, or None (not Windows, or a local drive)."""
    if os.name != "nt":
        return None
    try:
        import ctypes
        from ctypes import wintypes
        size = wintypes.DWORD(1024)
        buf = ctypes.create_unicode_buffer(size.value)
        if ctypes.windll.mpr.WNetGetConnectionW(drive, buf, ctypes.byref(size)) == 0:
            return buf.value or None
    except Exception:
        pass
    return None


def file_url(path, windows=None, resolver=None):
    """A file:// link to path: file://server/share/... for a network path, file:///C:/... for a drive."""
    windows = (os.name == "nt") if windows is None else windows
    if not windows and not re.match(r"^([A-Za-z]:|\\\\)", str(path)):
        return "file://" + quote(str(PurePosixPath(path)))
    full = unc_of(path, resolver)
    p = PureWindowsPath(full)
    if p.drive.startswith("\\\\"):                          # \\server\share\rest
        server, share = p.drive.strip("\\").split("\\", 1)
        rest = "/".join(quote(part) for part in p.parts[1:])
        return f"file://{quote(server)}/{quote(share)}/{rest}"
    return "file:///" + p.drive + "/" + "/".join(quote(part) for part in p.parts[1:])


def link_for(path, file_name, url_base="", windows=None, resolver=None):
    if url_base:
        return url_base.rstrip("/") + "/" + quote(file_name)
    return file_url(path, windows, resolver)


def target_path(folder, file_name, windows=None):
    """Where the file goes, written the way the folder was given (Windows separators for a Windows path)."""
    windows = (os.name == "nt") if windows is None else windows
    if windows or re.match(r"^([A-Za-z]:|\\\\)", str(folder)):
        return str(PureWindowsPath(folder) / file_name)
    return str(PurePosixPath(folder) / file_name)


def register(app, work):
    from fastapi import HTTPException, Request

    def local_only(request):
        if (request.client.host if request.client else "") not in ("127.0.0.1", "::1", "localhost"):
            raise HTTPException(403, "Publishing to the network folder works from the browser on the computer running Road Agent.")

    @app.get("/api/web-publish/settings")
    def get_settings():
        s = load_settings(work)
        folder = s["folder"]
        return {**s, "exists": bool(folder) and Path(folder).is_dir(), "network": bool(folder) and unc_of(folder).startswith("\\\\")}

    @app.put("/api/web-publish/settings")
    async def put_settings(request: Request):
        local_only(request)
        body = await request.json()
        try:
            s = save_settings(work, body.get("folder"), body.get("url_base"))
        except ValueError as e:
            raise HTTPException(400, str(e))
        return {**s, "exists": bool(s["folder"]) and Path(s["folder"]).is_dir()}

    @app.post("/api/web-publish")
    async def publish(request: Request, name: str):
        local_only(request)
        try:
            name = safe_name(name)
        except ValueError as e:
            raise HTTPException(400, str(e))
        s = load_settings(work)
        folder = s["folder"]
        if not folder:
            raise HTTPException(400, "Set the network folder first (Mobile version → Network folder).")
        if not Path(folder).is_dir():
            raise HTTPException(400, f"The network folder {folder} cannot be reached from this computer. Check that the drive is connected.")
        file_name = name + ".html"
        out = Path(folder) / file_name
        tmp = Path(folder) / (file_name + ".part")
        size = 0
        try:
            with open(tmp, "wb") as f:
                async for chunk in request.stream():
                    size += len(chunk)
                    if size > MAX_BYTES:
                        raise HTTPException(413, "The file is too large to publish.")
                    f.write(chunk)
            if size == 0:
                raise HTTPException(400, "Nothing was sent to publish.")
            os.replace(tmp, out)                       # a page already there with this name is replaced
        except OSError as e:
            raise HTTPException(500, f"Could not write to the network folder: {e}")
        finally:
            if tmp.exists():
                try:
                    tmp.unlink()
                except OSError:
                    pass
        path = target_path(folder, file_name)
        return {"path": path, "url": link_for(path, file_name, s["url_base"]), "bytes": size, "name": file_name}
