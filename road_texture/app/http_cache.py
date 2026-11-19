"""Large generated files the browser may keep: it asks again every time (no-cache), and an
unchanged file is answered 304 Not Modified instead of being sent again."""
import hashlib

from fastapi import Response
from fastapi.responses import FileResponse


def etag_of(path):
    """The same tag FileResponse sends: from the file's modification time and size."""
    st = path.stat()
    return '"' + hashlib.md5(f"{st.st_mtime}-{st.st_size}".encode(), usedforsecurity=False).hexdigest() + '"'


def cached_file(request, path, media_type):
    tag = etag_of(path)
    asked = request.headers.get("if-none-match", "") if request is not None else ""
    if asked and tag in [t.strip() for t in asked.split(",")]:
        return Response(status_code=304, headers={"ETag": tag, "Cache-Control": "no-cache"})
    response = FileResponse(path, media_type=media_type, headers={"Cache-Control": "no-cache"})
    return response
