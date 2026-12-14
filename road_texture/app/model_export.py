"""
Export the 3D tab's scene (or the selected objects) as a model file into a folder on this computer.

The page builds the model from what the 3D view holds (ui/model-export.js) and sends it here:
a GLB for GLB, FBX and OBJ (FBX and OBJ are written from it by app/formats.py, their pictures
in "<name>_textures" next to the file), or the STL itself. Only the program's own page on this
computer may write files (the Origin must be this server, the browser this computer).
"""
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import uuid
import zipfile
from pathlib import Path

SETTINGS = "model_export.json"
FORMATS = {"glb": (".glb", "GLB model"), "fbx": (".fbx", "FBX model"), "obj": (".obj", "OBJ model"),
           "stl": (".stl", "STL model")}
RESERVED = {"con", "prn", "aux", "nul", *(f"com{i}" for i in range(1, 10)), *(f"lpt{i}" for i in range(1, 10))}
MAX_BYTES = 8 * 1024 ** 3


def clean_name(name, fmt):
    """A file name (without its extension) usable everywhere, Windows included, or ValueError."""
    name = re.sub(r"\s+", " ", str(name or "")).strip()
    ext = FORMATS[fmt][0]
    if name.lower().endswith(ext):
        name = name[:-len(ext)]
    name = name.strip().rstrip(".")
    if not name:
        raise ValueError("Enter a name for the file.")
    if len(name) > 120:
        raise ValueError("The name is too long (120 characters at most).")
    if not re.fullmatch(r"[\w][\w .()+,'&-]*", name, re.UNICODE):
        raise ValueError("Use letters, digits, spaces and - _ . ( ) + , ' & in the name.")
    if name.split(".")[0].strip().lower() in RESERVED:
        raise ValueError(f"'{name}' cannot be used as a file name on Windows.")
    return name


def clean_folder(folder):
    """The folder as a full path, or ValueError."""
    text = str(folder or "").strip().strip('"').strip()
    if not text:
        raise ValueError("Enter the folder to save in.")
    path = Path(os.path.expandvars(os.path.expanduser(text)))
    if not path.is_absolute():
        raise ValueError("Enter the full folder path (for example C:\\Users\\you\\Documents).")
    return path


def _windows_documents():
    """The Documents folder Windows shows (moved into OneDrive on many computers), or None."""
    if os.name != "nt":
        return None
    try:
        import ctypes
        from ctypes import wintypes

        class GUID(ctypes.Structure):
            _fields_ = [("Data1", wintypes.DWORD), ("Data2", wintypes.WORD), ("Data3", wintypes.WORD),
                        ("Data4", ctypes.c_ubyte * 8)]
        documents = GUID(0xFDD39AD0, 0x238F, 0x46AF, (ctypes.c_ubyte * 8)(0xAD, 0xB4, 0x6C, 0x85, 0x48, 0x03, 0x69, 0xC7))
        get = ctypes.windll.shell32.SHGetKnownFolderPath
        get.argtypes = [ctypes.POINTER(GUID), wintypes.DWORD, wintypes.HANDLE, ctypes.POINTER(ctypes.c_wchar_p)]
        get.restype = ctypes.c_long
        path = ctypes.c_wchar_p()
        if get(ctypes.byref(documents), 0, None, ctypes.byref(path)) != 0:
            return None
        try:
            return path.value
        finally:
            ctypes.windll.ole32.CoTaskMemFree(ctypes.cast(path, ctypes.c_void_p))
    except Exception:
        return None


def default_folder():
    home = Path.home()
    shown = _windows_documents()
    for p in ((Path(shown),) if shown else ()) + (home / "Documents", home / "Downloads", home):
        if p.is_dir():
            return str(p)
    return str(home)


def load_settings(work):
    try:
        data = json.loads((Path(work) / SETTINGS).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        data = {}
    folder = str(data.get("folder") or "")
    return {"folder": folder if folder and Path(folder).is_dir() else default_folder()}


def save_settings(work, folder):
    p = Path(work) / SETTINGS
    tmp = p.with_suffix(".tmp")
    tmp.write_text(json.dumps({"folder": str(folder)}, indent=2), encoding="utf-8")
    os.replace(tmp, p)


def outputs(folder, name, fmt):
    """The file and the pictures' folder an export of this name writes (FBX and OBJ: also the .mtl)."""
    main = folder / (name + FORMATS[fmt][0])
    extra = []
    if fmt in ("fbx", "obj"):
        extra.append(folder / (name + "_textures"))
    if fmt == "obj":
        extra.append(folder / (name + ".mtl"))
    return main, extra


def reveal(path):
    """The file shown in the computer's file window (Explorer with it selected, Finder, or its folder)."""
    if os.name == "nt":
        subprocess.Popen(["explorer", "/select,", str(path)])
    elif sys.platform == "darwin":
        subprocess.Popen(["open", "-R", str(path)])
    else:
        subprocess.Popen(["xdg-open", str(path.parent)], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)


def _write(path, data):
    tmp = path.with_name(path.name + f".{uuid.uuid4().hex[:8]}.part")
    try:
        with open(tmp, "wb") as f:
            f.write(data)
        os.replace(tmp, path)
    finally:
        if tmp.exists():
            tmp.unlink()


def unpack(zip_path, folder, name, textures):
    """The converter's zip into the folder: name.fbx (or .obj + .mtl) and its pictures in the folder textures."""
    written = []
    with zipfile.ZipFile(zip_path) as z:
        for member in z.namelist():
            if member.endswith("/"):
                continue
            parts = Path(member).parts
            # only what the converter writes: the model (name.*) and its pictures (textures/*)
            if not ((len(parts) == 1 and parts[0].startswith(name + ".")) or (len(parts) == 2 and parts[0] == textures)):
                continue
            if any(p in ("", ".", "..") for p in parts):
                continue
            target = folder.joinpath(*parts)
            target.parent.mkdir(parents=True, exist_ok=True)
            _write(target, z.read(member))
            written.append(target)
    return written


def register(app, work):
    from fastapi import HTTPException, Request
    from starlette.concurrency import run_in_threadpool
    from app import formats as FMT

    def own_page_only(request):
        """Writing files is for the program's own page on this computer (a page of another site sends its own Origin)."""
        host = (request.headers.get("host") or "").lower()
        origin = (request.headers.get("origin") or "").lower()
        if origin and origin.split("://", 1)[-1] != host:
            raise HTTPException(403, "Only the program's own page can export files.")
        client = request.client.host if request.client else ""
        if host.rsplit(":", 1)[0] not in ("127.0.0.1", "localhost", "[::1]") or client not in ("127.0.0.1", "::1", "localhost"):
            raise HTTPException(403, "Exporting to a folder works from the browser on the computer running Road Agent.")

    exported = set()          # the files this run wrote: only these can be shown in the file window

    def fmt_of(value):
        fmt = str(value or "").lower()
        if fmt not in FORMATS:
            raise HTTPException(400, "The format must be GLB, FBX, OBJ or STL.")
        return fmt

    @app.get("/api/model-export/settings")
    def model_export_settings():
        from app.native_dialogs import available
        try:
            browse = available()
        except Exception:
            browse = False
        return {**load_settings(work), "browse": browse, "formats": list(FORMATS)}

    @app.post("/api/model-export/check")
    def model_export_check(payload: dict, request: Request):
        """Whether the name and folder can be used, and what an export would replace there."""
        own_page_only(request)
        fmt = fmt_of(payload.get("format"))
        try:
            name = clean_name(payload.get("name"), fmt)
            folder = clean_folder(payload.get("folder"))
        except ValueError as e:
            return {"ok": False, "error": str(e)}
        main, extra = outputs(folder, name, fmt)
        return {"ok": True, "name": name, "folder": str(folder), "path": str(main), "folder_exists": folder.is_dir(),
                "replaces": [str(p) for p in [main, *extra] if p.exists()]}

    @app.post("/api/model-export/browse")
    def model_export_browse(payload: dict, request: Request):
        """The desktop Save As window: the folder and name chosen there."""
        own_page_only(request)
        fmt = fmt_of(payload.get("format"))
        from app.native_dialogs import available, choose_save_file
        if not available():
            raise HTTPException(409, "This computer cannot show the Save As window here: type the folder path instead.")
        ext, label = FORMATS[fmt]
        folder = str(payload.get("folder") or "")
        if not Path(folder).is_dir():
            folder = load_settings(work)["folder"]
        name = re.sub(r'[\\/:*?"<>|]+', " ", str(payload.get("name") or "")).strip() or "model"
        try:
            path = choose_save_file("Export " + label, folder, name, ext, label)
        except OSError as e:
            raise HTTPException(500, str(e))
        if not path:
            return {"cancelled": True}
        p = Path(path)
        stem = p.name[:-len(ext)] if p.name.lower().endswith(ext) else p.name
        return {"folder": str(p.parent), "name": stem}

    @app.post("/api/model-export/reveal")
    def model_export_reveal(payload: dict, request: Request):
        """An exported file shown in the computer's file window."""
        own_page_only(request)
        path = str(payload.get("path") or "")
        if path not in exported or not Path(path).exists():
            raise HTTPException(404, "That file is no longer there.")
        try:
            reveal(Path(path))
        except OSError as e:
            raise HTTPException(500, f"The folder could not be opened: {e}")
        return {"ok": True}

    @app.post("/api/model-export")
    async def model_export(request: Request, format: str, name: str, folder: str):
        """The model sent (GLB, or the STL) written into the folder as the format asked."""
        own_page_only(request)
        fmt = fmt_of(format)
        try:
            name = clean_name(name, fmt)
            folder = clean_folder(folder)
        except ValueError as e:
            raise HTTPException(400, str(e))
        try:
            folder.mkdir(parents=True, exist_ok=True)
        except OSError as e:
            raise HTTPException(400, f"The folder {folder} cannot be made: {e}")
        main, _ = outputs(folder, name, fmt)
        scratch = Path(work) / "model-export-tmp"
        scratch.mkdir(parents=True, exist_ok=True)
        job = Path(tempfile.mkdtemp(prefix="export-", dir=scratch))
        received = job / ("model.stl" if fmt == "stl" else "model.glb")
        size = 0
        try:
            with open(received, "wb") as f:
                async for chunk in request.stream():
                    size += len(chunk)
                    if size > MAX_BYTES:
                        raise HTTPException(413, "The model is too large to export.")
                    f.write(chunk)
            if size == 0:
                raise HTTPException(400, "Nothing was sent to export.")
            written = []
            try:
                if fmt in ("glb", "stl"):
                    await run_in_threadpool(lambda: _write(main, received.read_bytes()))
                    written = [main]
                else:
                    textures = name + "_textures"
                    packed = job / "model.zip"
                    await run_in_threadpool(FMT.convert, str(received), packed, fmt, name, False, False, "+y", textures)
                    written = await run_in_threadpool(unpack, packed, folder, name, textures)
                    if main not in written:
                        raise HTTPException(500, f"The {fmt.upper()} file was not made.")
            except OSError as e:
                raise HTTPException(500, f"Could not write to {folder}: {e}")
            except (KeyError, ValueError, IndexError) as e:
                raise HTTPException(400, f"The model could not be written as {fmt.upper()}: {e}")
            exported.add(str(main))
            try:
                save_settings(work, folder)
            except OSError:
                pass
            pictures = sum(1 for p in written if p != main and p.suffix.lower() in (".png", ".jpg", ".jpeg"))
            return {"path": str(main), "folder": str(folder), "name": main.name, "bytes": main.stat().st_size,
                    "files": len(written), "pictures": pictures}
        finally:
            shutil.rmtree(job, ignore_errors=True)
