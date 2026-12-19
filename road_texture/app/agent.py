"""
The Agent tab's server side (ui/agent/*.js is the agent itself; this file keeps what it must remember).

Everything lives under <workspace>/agent/:

  state.json            the project tabs: [{id, name, project: {id, name} | None, created}], the open tab
  chats/<id>.json       one chat: {id, tab, parent, title, created, updated, messages, template, memory}
                        A chat with a parent is a child chat: the agent reads every chat on the way up to
                        its root as context, so a child knows what was said in the chats above it; a chat
                        made at the top of a tab starts empty.
  renders/<id>/         one render the agent made: <pass>.png per pass (beauty, albedo, normal, depth, ao,
                        lighting, ids, enhanced ...) and meta.json (size, camera, what made it)

The code index (GET /api/agent/code-index) is how the agent learns the program itself: every Python and
JavaScript file of the program (git-tracked, else the program folder; vendor and minified files left out)
is read for its functions, classes, window APIs, HTTP routes and the comment written above each one, so the
brain can say where a feature lives and what the code says about it. It is rebuilt only for files whose
modification time changed.
"""

from __future__ import annotations

import json
import os
import re
import secrets
import shutil
import subprocess
import threading
import time
from pathlib import Path

# at module level: with postponed annotations FastAPI resolves `req: Request` from these globals
from fastapi import HTTPException, Request
from fastapi.responses import FileResponse, JSONResponse

_ID = re.compile(r"^[A-Za-z0-9_-]{4,64}$")
_PASS = re.compile(r"^[a-z][a-z0-9_]{0,31}$")
_LOCK = threading.RLock()
MAX_CHAT_BYTES = 24 * 1024 * 1024        # one chat file (messages + template + memory)
MAX_RENDER_BYTES = 60 * 1024 * 1024      # one render with all its passes


def _new_id(prefix: str) -> str:
    return prefix + secrets.token_hex(6)


def _write_json(path: Path, data) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(path.suffix + ".tmp")
    tmp.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    os.replace(tmp, path)


def _read_json(path: Path, default):
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return default


def _clean_text(v, limit=200, default=""):
    s = str(v if v is not None else default).replace("\r", " ").replace("\n", " ").strip()
    return s[:limit] or default


def _clean_project(p):
    if not isinstance(p, dict):
        return None
    pid = str(p.get("id") or "").strip()
    if not pid or len(pid) > 80:
        return None
    return {"id": pid, "name": _clean_text(p.get("name"), 160, pid), "kind": _clean_text(p.get("kind"), 20, "scene")}


class AgentStore:
    """The agent's files in the workspace. Every change is written whole (temp file + replace)."""

    def __init__(self, work: Path):
        self.root = Path(work) / "agent"
        self.chats_dir = self.root / "chats"
        self.renders_dir = self.root / "renders"
        self.long_memory_path = self.root / "long_memory.json"

    @staticmethod
    def _empty_long_memory():
        return {
            "version": 1,
            "system": {
                "userName": None,
                "facts": [],
                "preferences": {},
                "variables": {},
                "recentActions": [],
                "topics": [],
                "semanticMeanings": [],
            },
            "projects": {},
        }

    def get_memory(self):
        with _LOCK:
            d = _read_json(self.long_memory_path, None)
            base = self._empty_long_memory()
            if not isinstance(d, dict):
                return base
            sys_in = d.get("system") if isinstance(d.get("system"), dict) else {}
            base["system"]["userName"] = sys_in.get("userName") or None
            base["system"]["facts"] = list(sys_in.get("facts") or [])[-300:]
            base["system"]["preferences"] = dict(sys_in.get("preferences") or {})
            base["system"]["variables"] = dict(sys_in.get("variables") or {})
            base["system"]["recentActions"] = list(sys_in.get("recentActions") or [])[-120:]
            base["system"]["topics"] = list(sys_in.get("topics") or [])[-80:]
            base["system"]["semanticMeanings"] = list(sys_in.get("semanticMeanings") or [])[-160:]
            projs_in = d.get("projects") if isinstance(d.get("projects"), dict) else {}
            for pid, p in projs_in.items():
                if not isinstance(p, dict):
                    continue
                base["projects"][str(pid)] = {
                    "id": str(p.get("id") or pid),
                    "name": _clean_text(p.get("name"), 160, str(pid)),
                    "lastOpened": float(p.get("lastOpened") or 0),
                    "facts": list(p.get("facts") or [])[-200:],
                    "aliases": dict(p.get("aliases") or {}),
                    "variables": dict(p.get("variables") or {}),
                    "preferences": dict(p.get("preferences") or {}),
                    "recentActions": list(p.get("recentActions") or [])[-80:],
                    "snapshot": p.get("snapshot") if isinstance(p.get("snapshot"), dict) else None,
                }
            return base

    def save_memory(self, payload: dict):
        with _LOCK:
            cur = self.get_memory()
            if isinstance(payload.get("system"), dict):
                s = payload["system"]
                if "userName" in s:
                    cur["system"]["userName"] = _clean_text(s["userName"], 80, "") or None
                if isinstance(s.get("facts"), list):
                    cur["system"]["facts"] = s["facts"][-300:]
                if isinstance(s.get("preferences"), dict):
                    cur["system"]["preferences"].update(s["preferences"])
                if isinstance(s.get("variables"), dict):
                    cur["system"]["variables"].update(s["variables"])
                if isinstance(s.get("recentActions"), list):
                    cur["system"]["recentActions"] = s["recentActions"][-120:]
                if isinstance(s.get("topics"), list):
                    cur["system"]["topics"] = s["topics"][-80:]
                if isinstance(s.get("semanticMeanings"), list):
                    cur["system"]["semanticMeanings"] = s["semanticMeanings"][-160:]
            if isinstance(payload.get("projects"), dict):
                for pid, p in payload["projects"].items():
                    if not isinstance(p, dict):
                        continue
                    slot = cur["projects"].setdefault(str(pid), {
                        "id": str(pid), "name": _clean_text(p.get("name"), 160, str(pid)),
                        "lastOpened": time.time(), "facts": [], "aliases": {},
                        "variables": {}, "preferences": {}, "recentActions": [], "snapshot": None,
                    })
                    if p.get("name"):
                        slot["name"] = _clean_text(p["name"], 160, slot["name"])
                    if "lastOpened" in p:
                        slot["lastOpened"] = float(p.get("lastOpened") or time.time())
                    if isinstance(p.get("facts"), list):
                        slot["facts"] = p["facts"][-200:]
                    if isinstance(p.get("aliases"), dict):
                        slot["aliases"].update(p["aliases"])
                    if isinstance(p.get("variables"), dict):
                        slot["variables"].update(p["variables"])
                    if isinstance(p.get("preferences"), dict):
                        slot["preferences"].update(p["preferences"])
                    if isinstance(p.get("recentActions"), list):
                        slot["recentActions"] = p["recentActions"][-80:]
                    if isinstance(p.get("snapshot"), dict):
                        slot["snapshot"] = p["snapshot"]
            _write_json(self.long_memory_path, cur)
            return cur

    def record_memory_event(self, ev: dict):
        with _LOCK:
            cur = self.get_memory()
            now = float(ev.get("ts") or time.time())
            kind = str(ev.get("kind") or "")
            pid = str(ev.get("projectId") or "").strip() or None
            pname = _clean_text(ev.get("projectName"), 160, pid or "")

            def ensure_proj():
                if not pid:
                    return None
                slot = cur["projects"].setdefault(pid, {
                    "id": pid, "name": pname or pid, "lastOpened": now,
                    "facts": [], "aliases": {}, "variables": {}, "preferences": {},
                    "recentActions": [], "snapshot": None,
                })
                if pname:
                    slot["name"] = pname
                slot["lastOpened"] = now
                return slot

            if kind == "userName":
                cur["system"]["userName"] = _clean_text(ev.get("value"), 80, "") or None
            elif kind == "fact":
                text = _clean_text(ev.get("text"), 400, "")
                if text:
                    scope = str(ev.get("scope") or ("project" if pid else "system"))
                    cap = 200 if (scope == "project" and pid) else 300
                    target = (ensure_proj()["facts"] if (scope == "project" and pid) else cur["system"]["facts"])
                    if not any(isinstance(f, dict) and str(f.get("text", "")).lower() == text.lower() for f in target):
                        target.append({"id": _new_id("f"), "text": text, "ts": now})
                        del target[:-cap]
            elif kind == "alias":
                name = _clean_text(ev.get("name"), 100, "").lower()
                ids = ev.get("ids")
                if name and isinstance(ids, list) and pid:
                    ensure_proj()["aliases"][name] = list(ids)[:400]
            elif kind == "variable":
                name = _clean_text(ev.get("name"), 80, "").lower()
                if name:
                    scope = str(ev.get("scope") or ("project" if pid else "system"))
                    if scope == "project" and pid:
                        ensure_proj()["variables"][name] = ev.get("value")
                    else:
                        cur["system"]["variables"][name] = ev.get("value")
            elif kind == "preference":
                key = _clean_text(ev.get("key"), 80, "")
                if key:
                    scope = str(ev.get("scope") or "system")
                    if scope == "project" and pid:
                        ensure_proj()["preferences"][key] = ev.get("value")
                    else:
                        cur["system"]["preferences"][key] = ev.get("value")
            elif kind == "action":
                entry = {
                    "ts": now,
                    "skill": _clean_text(ev.get("skill"), 80, ""),
                    "summary": _clean_text(ev.get("summary"), 240, ""),
                    "projectId": pid,
                    "projectName": pname or None,
                }
                if entry["summary"]:
                    cur["system"]["recentActions"].append(entry)
                    cur["system"]["recentActions"] = cur["system"]["recentActions"][-120:]
                    if pid:
                        proj = ensure_proj()
                        proj["recentActions"].append(entry)
                        proj["recentActions"] = proj["recentActions"][-80:]
            elif kind == "topic":
                topic = {
                    "ts": now,
                    "user": _clean_text(ev.get("user"), 240, ""),
                    "reply": _clean_text(ev.get("reply"), 280, ""),
                    "projectId": pid,
                    "projectName": pname or None,
                }
                if topic["user"]:
                    cur["system"]["topics"].append(topic)
                    cur["system"]["topics"] = cur["system"]["topics"][-80:]
            elif kind == "snapshot" and pid and isinstance(ev.get("snapshot"), dict):
                proj = ensure_proj()
                proj["snapshot"] = {**ev["snapshot"], "updated": now}
            elif kind == "semanticMeaning" and isinstance(ev.get("entry"), dict):
                entry = dict(ev["entry"])
                meanings = cur["system"].setdefault("semanticMeanings", [])
                idx = next((i for i, x in enumerate(meanings) if isinstance(x, dict) and x.get("id") == entry.get("id")), None)
                if idx is not None:
                    meanings[idx] = entry
                else:
                    meanings.append(entry)
                cur["system"]["semanticMeanings"] = meanings[-160:]
            elif kind == "forgetSemanticMeaning":
                q = str(ev.get("match") or "").strip().lower()
                meanings = cur["system"].setdefault("semanticMeanings", [])
                if not q or q in ("all", "everything"):
                    cur["system"]["semanticMeanings"] = []
                else:
                    cur["system"]["semanticMeanings"] = [
                        x for x in meanings
                        if isinstance(x, dict)
                        and q not in str(x.get("utterance", "")).lower()
                        and q not in str(x.get("label", "")).lower()
                        and q not in str(x.get("skillId", "")).lower()
                    ]
            _write_json(self.long_memory_path, cur)
            return cur

    def clear_memory(self, scope="all", project_id=None, match=None):
        with _LOCK:
            cur = self.get_memory()
            m_low = str(match or "").strip().lower()
            if m_low:
                cur["system"]["facts"] = [f for f in cur["system"]["facts"] if m_low not in str(f.get("text", "")).lower()]
                cur["system"]["semanticMeanings"] = [
                    x for x in cur["system"].get("semanticMeanings", [])
                    if isinstance(x, dict)
                    and m_low not in str(x.get("utterance", "")).lower()
                    and m_low not in str(x.get("label", "")).lower()
                ]
                if project_id and project_id in cur["projects"]:
                    p = cur["projects"][project_id]
                    p["facts"] = [f for f in p["facts"] if m_low not in str(f.get("text", "")).lower()]
                else:
                    for p in cur["projects"].values():
                        p["facts"] = [f for f in p["facts"] if m_low not in str(f.get("text", "")).lower()]
            elif scope == "system":
                cur["system"] = self._empty_long_memory()["system"]
            elif scope == "project" and project_id and project_id in cur["projects"]:
                del cur["projects"][project_id]
            else:
                cur = self._empty_long_memory()
            _write_json(self.long_memory_path, cur)
            return cur

    # ---------------------------------------------------------------- tabs
    def _state(self):
        st = _read_json(self.root / "state.json", {})
        if not isinstance(st, dict):
            st = {}
        st.setdefault("tabs", [])
        st.setdefault("active", None)
        return st

    def _save_state(self, st):
        _write_json(self.root / "state.json", st)

    def _ensure_tab(self, st):
        if not st["tabs"]:
            tab = {"id": _new_id("t"), "name": "Project 1", "project": None, "created": time.time()}
            st["tabs"].append(tab)
            st["active"] = tab["id"]
            self._save_state(st)
            self._new_chat_locked(tab["id"], None, "First chat")
        return st

    def state(self):
        with _LOCK:
            st = self._ensure_tab(self._state())
            chats = []
            if self.chats_dir.exists():
                for f in self.chats_dir.glob("*.json"):
                    c = _read_json(f, None)
                    if not isinstance(c, dict) or not c.get("id"):
                        continue
                    chats.append({k: c.get(k) for k in ("id", "tab", "parent", "title", "created", "updated")}
                                 | {"count": len(c.get("messages") or []),
                                    "nodes": len(((c.get("template") or {}).get("nodes")) or [])})
            chats.sort(key=lambda c: c.get("created") or 0)
            return {"tabs": st["tabs"], "active": st["active"], "chats": chats}

    def add_tab(self, name, project=None):
        with _LOCK:
            st = self._state()
            tab = {"id": _new_id("t"), "name": _clean_text(name, 80, f"Project {len(st['tabs']) + 1}"),
                   "project": _clean_project(project), "created": time.time()}
            st["tabs"].append(tab)
            st["active"] = tab["id"]
            self._save_state(st)
            chat = self._new_chat_locked(tab["id"], None, "First chat")
            return {"tab": tab, "chat": chat}

    def patch_tab(self, tid, patch):
        with _LOCK:
            st = self._state()
            tab = next((t for t in st["tabs"] if t["id"] == tid), None)
            if not tab:
                raise KeyError("No such tab.")
            if "name" in patch:
                tab["name"] = _clean_text(patch["name"], 80, tab["name"])
            if "project" in patch:
                tab["project"] = _clean_project(patch["project"])
            if patch.get("active"):
                st["active"] = tid
            self._save_state(st)
            return tab

    def delete_tab(self, tid):
        with _LOCK:
            st = self._state()
            if not any(t["id"] == tid for t in st["tabs"]):
                raise KeyError("No such tab.")
            st["tabs"] = [t for t in st["tabs"] if t["id"] != tid]
            if st["active"] == tid:
                st["active"] = st["tabs"][-1]["id"] if st["tabs"] else None
            self._save_state(st)
            for f in list(self.chats_dir.glob("*.json")) if self.chats_dir.exists() else []:
                c = _read_json(f, None)
                if isinstance(c, dict) and c.get("tab") == tid:
                    self._drop_chat_files(c)
            return {"ok": True, "active": st["active"]}

    # ---------------------------------------------------------------- chats
    def _chat_path(self, cid):
        if not _ID.match(str(cid or "")):
            raise KeyError("No such chat.")
        return self.chats_dir / f"{cid}.json"

    def _new_chat_locked(self, tab, parent, title):
        cid = _new_id("c")
        now = time.time()
        chat = {"id": cid, "tab": tab, "parent": parent, "title": _clean_text(title, 120, "New chat"),
                "created": now, "updated": now, "messages": [], "template": {"nodes": [], "wires": [], "view": None},
                "memory": {}}
        _write_json(self._chat_path(cid), chat)
        return chat

    def new_chat(self, tab, parent=None, title=None):
        with _LOCK:
            st = self._state()
            if not any(t["id"] == tab for t in st["tabs"]):
                raise KeyError("No such tab.")
            if parent:
                pc = _read_json(self._chat_path(parent), None)
                if not isinstance(pc, dict) or pc.get("tab") != tab:
                    raise KeyError("The parent chat is not in this tab.")
            return self._new_chat_locked(tab, parent or None, title or ("Child chat" if parent else "New chat"))

    def chat(self, cid):
        with _LOCK:
            c = _read_json(self._chat_path(cid), None)
            if not isinstance(c, dict):
                raise KeyError("No such chat.")
            return c

    def lineage(self, cid):
        """The chat and every chat above it, root first (the context a child chat inherits)."""
        with _LOCK:
            out, seen, cur = [], set(), cid
            while cur and cur not in seen and len(out) < 64:
                seen.add(cur)
                c = _read_json(self._chat_path(cur), None)
                if not isinstance(c, dict):
                    break
                out.append(c)
                cur = c.get("parent")
            return list(reversed(out))

    def save_chat(self, cid, patch):
        with _LOCK:
            c = self.chat(cid)
            for key in ("messages", "template", "memory"):
                if key in patch:
                    c[key] = patch[key]
            if "title" in patch:
                c["title"] = _clean_text(patch["title"], 120, c["title"])
            if "parent" in patch:
                p = patch["parent"] or None
                if p:
                    # no loops: the new parent must not be this chat or one under it
                    chain = [x["id"] for x in self.lineage(p)]
                    if cid in chain:
                        raise ValueError("A chat cannot sit under itself.")
                c["parent"] = p
            c["updated"] = time.time()
            raw = json.dumps(c, ensure_ascii=False, separators=(",", ":"))
            if len(raw.encode("utf-8")) > MAX_CHAT_BYTES:
                raise ValueError("This chat is too large to save; start a child chat to continue.")
            _write_json(self._chat_path(cid), c)
            return {"id": cid, "updated": c["updated"]}

    def _drop_chat_files(self, c):
        try:
            self._chat_path(c["id"]).unlink()
        except (OSError, KeyError):
            pass
        for rid in _render_ids(c):
            shutil.rmtree(self.renders_dir / rid, ignore_errors=True)

    def delete_chat(self, cid):
        """The chat and every chat under it, with the renders they made."""
        with _LOCK:
            self.chat(cid)
            all_chats = [_read_json(f, None) for f in self.chats_dir.glob("*.json")]
            all_chats = [c for c in all_chats if isinstance(c, dict) and c.get("id")]
            gone, grew = {cid}, True
            while grew:
                grew = False
                for c in all_chats:
                    if c.get("parent") in gone and c["id"] not in gone:
                        gone.add(c["id"])
                        grew = True
            for c in all_chats:
                if c["id"] in gone:
                    self._drop_chat_files(c)
            return {"deleted": sorted(gone)}

    # ---------------------------------------------------------------- renders
    def save_render(self, passes: dict, meta: dict):
        total = sum(len(b) for b in passes.values())
        if not passes or total > MAX_RENDER_BYTES:
            raise ValueError("A render needs at least one picture and must be under 60 MB.")
        rid = _new_id("r")
        d = self.renders_dir / rid
        d.mkdir(parents=True, exist_ok=True)
        for name, data in passes.items():
            if not _PASS.match(name) or not data.startswith(b"\x89PNG"):
                shutil.rmtree(d, ignore_errors=True)
                raise ValueError(f"Pass {name!r} is not a PNG picture.")
            (d / f"{name}.png").write_bytes(data)
        meta = dict(meta or {})
        meta.update({"id": rid, "passes": sorted(passes), "created": time.time()})
        _write_json(d / "meta.json", meta)
        return meta

    def render_file(self, rid, name):
        if not _ID.match(rid or "") or not _PASS.match(name or ""):
            raise KeyError("No such render.")
        p = self.renders_dir / rid / f"{name}.png"
        if not p.exists():
            raise KeyError("No such render pass.")
        return p

    def render_meta(self, rid):
        if not _ID.match(rid or ""):
            raise KeyError("No such render.")
        m = _read_json(self.renders_dir / rid / "meta.json", None)
        if not isinstance(m, dict):
            raise KeyError("No such render.")
        return m


def _render_ids(chat):
    """Render ids a chat's messages and template outputs point at."""
    found = set()
    raw = json.dumps({"m": chat.get("messages"), "t": chat.get("template")})
    for m in re.finditer(r'"render(?:_id|Id)?"\s*:\s*"(r[0-9a-f]{12})"', raw):
        found.add(m.group(1))
    return found


# ==================================================================== code index (the program learns itself)
_SKIP_DIRS = {"vendor", "node_modules", ".git", "__pycache__", "dist", "build", ".venv", "venv"}
_PY_DEF = re.compile(r"^(\s*)(async\s+def|def|class)\s+([A-Za-z_][A-Za-z0-9_]*)\s*[\(:]")
_PY_ROUTE = re.compile(r"""@app\.(get|post|put|delete|patch)\(\s*["']([^"']+)["']""")
_JS_FUNC = re.compile(r"^\s*(?:export\s+)?(?:async\s+)?function\s*\*?\s*([A-Za-z_$][\w$]*)\s*\(")
_JS_CONST_FN = re.compile(r"^\s*(?:export\s+)?(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s*)?(?:\([^)]*\)|[A-Za-z_$][\w$]*)\s*=>")
_JS_CONST_FN2 = re.compile(r"^\s*(?:export\s+)?(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s+)?function\b")
_JS_CLASS = re.compile(r"^\s*(?:export\s+)?class\s+([A-Za-z_$][\w$]*)")
_JS_WINDOW = re.compile(r"window\.([A-Za-z_$][\w$]*)\s*=(?!=)")
_JS_FETCH = re.compile(r"""['"`](/api/[A-Za-z0-9_\-/{}.$]+)""")


def _program_files(root: Path):
    root = Path(root)
    files = []
    try:
        out = subprocess.run(["git", "ls-files"], cwd=str(root), capture_output=True, text=True, timeout=10)
        if out.returncode == 0 and out.stdout.strip():
            # git prints the tracked files relative to the folder it runs in
            files = [root / line for line in out.stdout.splitlines()]
            files = [p for p in files if p.exists()]
    except (OSError, subprocess.SubprocessError):
        files = []
    if not files:
        for p in root.rglob("*"):
            if p.is_file():
                files.append(p)
    keep = []
    for p in files:
        rel = p.relative_to(root)
        if any(part in _SKIP_DIRS for part in rel.parts):
            continue
        if p.suffix not in (".py", ".js", ".mjs", ".html", ".css") or ".min." in p.name:
            continue
        if rel.parts and rel.parts[0] in ("workspace", "artifacts", "uploads"):
            continue
        keep.append(p)
    return keep


def _doc_above(lines, i, lang):
    """The comment block right above line i (or a Python docstring right below a def)."""
    out = []
    j = i - 1
    mark = "#" if lang == "py" else "//"
    while j >= 0 and len(out) < 6:
        s = lines[j].strip()
        if s.startswith(mark):
            out.append(s.lstrip("#/ ").strip())
            j -= 1
            continue
        if lang != "py" and s.endswith("*/"):
            while j >= 0 and len(out) < 6:
                t = lines[j].strip().strip("/*").strip()
                if t:
                    out.append(t)
                if lines[j].strip().startswith("/*"):
                    break
                j -= 1
            break
        break
    out.reverse()
    if lang == "py" and not out and i + 1 < len(lines):
        s = lines[i + 1].strip()
        if s.startswith(('"""', "'''")):
            q = s[:3]
            body = s[3:]
            if body.endswith(q) and len(body) >= 3:
                out = [body[:-3].strip()]
            else:
                buf = [body.strip()]
                for k in range(i + 2, min(len(lines), i + 8)):
                    t = lines[k].strip()
                    if q in t:
                        buf.append(t.split(q)[0].strip())
                        break
                    buf.append(t)
                out = [b for b in buf if b]
    return " ".join(x for x in out if x)[:400]


def _index_file(path: Path, rel: str):
    try:
        text = path.read_text(encoding="utf-8", errors="replace")
    except OSError:
        return None
    lines = text.splitlines()
    lang = "py" if path.suffix == ".py" else "js" if path.suffix in (".js", ".mjs") else path.suffix[1:]
    code = 0
    in_block = False
    for ln in lines:
        s = ln.strip()
        if not s:
            continue
        if lang == "py":
            if s.startswith("#"):
                continue
        elif lang in ("js", "css"):
            if in_block:
                if "*/" in s:
                    in_block = False
                continue
            if s.startswith("//"):
                continue
            if s.startswith("/*"):
                in_block = "*/" not in s
                continue
        code += 1
    head = ""
    if lang == "py":
        m = re.match(r'\s*(?:"""|\'\'\')(.*?)(?:"""|\'\'\')', text, re.S)
        if m:
            head = " ".join(m.group(1).split())[:600]
    elif lang == "js":
        top = []
        for ln in lines[:12]:
            s = ln.strip()
            if s.startswith("//"):
                top.append(s.lstrip("/ ").strip())
            elif s:
                break
        head = " ".join(top)[:600]
    syms, routes, apis, calls = [], [], [], set()
    for i, ln in enumerate(lines):
        if lang == "py":
            m = _PY_DEF.match(ln)
            if m:
                kind = "class" if m.group(2) == "class" else "def"
                syms.append({"n": m.group(3), "l": i + 1, "k": kind, "d": _doc_above(lines, i, "py")})
            r = _PY_ROUTE.search(ln)
            if r:
                fn = ""
                for k in range(i + 1, min(len(lines), i + 6)):
                    mm = _PY_DEF.match(lines[k])
                    if mm:
                        fn = mm.group(3)
                        break
                routes.append({"m": r.group(1).upper(), "p": r.group(2), "l": i + 1, "fn": fn,
                               "d": _doc_above(lines, i, "py")})
        elif lang == "js":
            for rx, kind in ((_JS_FUNC, "function"), (_JS_CONST_FN, "function"), (_JS_CONST_FN2, "function"),
                             (_JS_CLASS, "class")):
                m = rx.match(ln)
                if m:
                    syms.append({"n": m.group(1), "l": i + 1, "k": kind, "d": _doc_above(lines, i, "js")})
                    break
            for m in _JS_WINDOW.finditer(ln):
                apis.append({"n": "window." + m.group(1), "l": i + 1, "d": _doc_above(lines, i, "js")})
            for m in _JS_FETCH.finditer(ln):
                calls.add(m.group(1).split("${")[0].rstrip("/"))
    return {"path": rel, "lang": lang, "lines": len(lines), "code": code, "head": head, "symbols": syms,
            "routes": routes, "apis": apis, "calls": sorted(calls)[:200]}


class CodeIndex:
    def __init__(self, root: Path):
        self.root = Path(root)
        self.cache = {}           # rel path -> (mtime, size, entry)
        self.lock = threading.Lock()

    def build(self):
        with self.lock:
            t0 = time.time()
            seen = set()
            out = []
            for p in _program_files(self.root):
                rel = p.relative_to(self.root).as_posix()
                seen.add(rel)
                try:
                    st = p.stat()
                except OSError:
                    continue
                hit = self.cache.get(rel)
                if hit and hit[0] == st.st_mtime and hit[1] == st.st_size:
                    out.append(hit[2])
                    continue
                e = _index_file(p, rel)
                if e:
                    self.cache[rel] = (st.st_mtime, st.st_size, e)
                    out.append(e)
            for rel in list(self.cache):
                if rel not in seen:
                    del self.cache[rel]
            out.sort(key=lambda e: e["path"])
            totals = {"files": len(out), "lines": sum(e["lines"] for e in out), "code": sum(e["code"] for e in out),
                      "symbols": sum(len(e["symbols"]) for e in out), "routes": sum(len(e["routes"]) for e in out),
                      "apis": sum(len(e["apis"]) for e in out)}
            by_lang = {}
            for e in out:
                b = by_lang.setdefault(e["lang"], {"files": 0, "code": 0})
                b["files"] += 1
                b["code"] += e["code"]
            return {"files": out, "totals": totals, "languages": by_lang, "ms": int((time.time() - t0) * 1000),
                    "built": time.time()}


# ==================================================================== routes
def register(app, root: Path, work: Path):

    store = AgentStore(work)
    code = CodeIndex(root)

    def fail(e):
        if isinstance(e, KeyError):
            raise HTTPException(404, str(e.args[0] if e.args else "Not found."))
        raise HTTPException(400, str(e))

    @app.get("/api/agent/state")
    def agent_state():
        return store.state()

    @app.post("/api/agent/tabs")
    async def agent_add_tab(req: Request):
        body = await req.json()
        return store.add_tab(body.get("name"), body.get("project"))

    @app.patch("/api/agent/tabs/{tid}")
    async def agent_patch_tab(tid: str, req: Request):
        try:
            return store.patch_tab(tid, await req.json())
        except (KeyError, ValueError) as e:
            fail(e)

    @app.delete("/api/agent/tabs/{tid}")
    def agent_delete_tab(tid: str):
        try:
            return store.delete_tab(tid)
        except (KeyError, ValueError) as e:
            fail(e)

    @app.post("/api/agent/chats")
    async def agent_new_chat(req: Request):
        body = await req.json()
        try:
            return store.new_chat(body.get("tab"), body.get("parent"), body.get("title"))
        except (KeyError, ValueError) as e:
            fail(e)

    @app.get("/api/agent/chats/{cid}")
    def agent_chat(cid: str):
        try:
            return store.chat(cid)
        except (KeyError, ValueError) as e:
            fail(e)

    @app.get("/api/agent/chats/{cid}/lineage")
    def agent_lineage(cid: str):
        try:
            store.chat(cid)
            return {"chats": store.lineage(cid)}
        except (KeyError, ValueError) as e:
            fail(e)

    @app.put("/api/agent/chats/{cid}")
    async def agent_save_chat(cid: str, req: Request):
        try:
            return store.save_chat(cid, await req.json())
        except (KeyError, ValueError) as e:
            fail(e)

    @app.delete("/api/agent/chats/{cid}")
    def agent_delete_chat(cid: str):
        try:
            return store.delete_chat(cid)
        except (KeyError, ValueError) as e:
            fail(e)

    @app.post("/api/agent/renders")
    async def agent_save_render(req: Request):
        form = await req.form()
        passes, meta = {}, {}
        for key, val in form.multi_items():
            if key == "meta":
                try:
                    meta = json.loads(str(val))
                except ValueError:
                    meta = {}
            elif hasattr(val, "read"):
                passes[key] = await val.read()
        try:
            return store.save_render(passes, meta if isinstance(meta, dict) else {})
        except (KeyError, ValueError) as e:
            fail(e)

    @app.get("/api/agent/renders/{rid}")
    def agent_render_meta(rid: str):
        try:
            return store.render_meta(rid)
        except (KeyError, ValueError) as e:
            fail(e)

    @app.get("/api/agent/renders/{rid}/{name}.png")
    def agent_render_file(rid: str, name: str):
        try:
            return FileResponse(store.render_file(rid, name), media_type="image/png",
                                headers={"Cache-Control": "max-age=31536000, immutable"})
        except (KeyError, ValueError) as e:
            fail(e)

    @app.get("/api/agent/code-index")
    def agent_code_index():
        return JSONResponse(code.build())

    @app.get("/api/agent/memory")
    def agent_get_memory():
        return store.get_memory()

    @app.put("/api/agent/memory")
    async def agent_put_memory(req: Request):
        body = await req.json()
        return store.save_memory(body if isinstance(body, dict) else {})

    @app.post("/api/agent/memory/event")
    async def agent_memory_event(req: Request):
        body = await req.json()
        return store.record_memory_event(body if isinstance(body, dict) else {})

    @app.delete("/api/agent/memory")
    def agent_delete_memory(scope: str = "all", projectId: str | None = None, match: str | None = None):
        return store.clear_memory(scope=scope, project_id=projectId, match=match)

    app.state.agent_store = store
    # phase 2: the daily training from the dataset (Google Drive or a folder)
    from app import agent_training
    agent_training.register(app, work)
    # phase 3: dataset skills (PBR materials, rough 6-view models, render-set export, comparison)
    from app import agent_phase3
    agent_phase3.register(app, work)
    # media phase 2: textures the Agent draws saved as library materials
    from app import agent_paint
    agent_paint.register(app, work)

    from app import agent_genai
    agent_genai.register(app, work)
    from app import agent_model3d
    agent_model3d.register(app, work)
    return store
