"""Serve the Atlas frontend and archived client locally with a guest-only API."""

import argparse
import gzip
import json
from functools import lru_cache, partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit


ROOT = Path(__file__).resolve().parent
ARCHIVE = ROOT / "reference"
ICONS = json.loads((ARCHIVE / "evidence/profession-files.json").read_text("utf-8"))
PREVIEW_DETAIL = "Предпросмотр. Для входа и отправки заявки откройте действующий портал."

@lru_cache(maxsize=32)
def compressed_asset(path, modified_ns):
    """Keep a compressed representation for this version of a local asset."""
    return gzip.compress(path.read_bytes(), compresslevel=8, mtime=0)


class PreviewHandler(SimpleHTTPRequestHandler):
    def list_directory(self, path):
        self.send_error(404)

    def readonly(self):
        self.respond(503, {"detail": PREVIEW_DETAIL})

    def respond(self, status, value):
        body = json.dumps(value, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(body)

    def do_GET(self):
        path = urlsplit(self.path).path
        if path == "/api/session":
            return self.respond(200, {"user": None, "telegram_enabled": True})
        if path == "/api/registration-form":
            self.path = "/reference/evidence/registration-form.json"
        elif path in ICONS:
            self.path = "/reference/" + ICONS[path]
        elif path.startswith(("/api/", "/auth/")):
            return self.readonly()
        elif path.startswith("/assets/") and not Path(self.translate_path(path)).is_file():
            self.path = "/reference" + path
        elif path in ("/portal/", "/portal/index.html"):
            body = (ROOT / "portal/index.html").read_bytes().replace(
                b"<!-- preview -->", b'<meta name="atlas-preview" content="guest">'
            )
            self.send_response(200)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            if self.command != "HEAD":
                self.wfile.write(body)
            return
        file = Path(self.translate_path(self.path))
        gzip_allowed = any(
            item.strip().split(";")[0] == "gzip" and
            all(param.strip() not in ("q=0", "q=0.0", "q=0.00", "q=0.000") for param in item.split(";")[1:])
            for item in self.headers.get("Accept-Encoding", "").lower().split(",")
        )
        if gzip_allowed and file.suffix in {".js", ".css", ".json"} and file.is_file():
            body = compressed_asset(file, file.stat().st_mtime_ns)
            self.send_response(200)
            self.send_header("Content-Type", self.guess_type(str(file)))
            self.send_header("Content-Encoding", "gzip")
            self.send_header("Vary", "Accept-Encoding")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            if self.command != "HEAD":
                self.wfile.write(body)
            return
        if self.command == "HEAD":
            return super().do_HEAD()
        return super().do_GET()

    do_HEAD = do_GET

    def do_POST(self):
        if urlsplit(self.path).path == "/api/analytics/events":
            self.send_response(204)
            self.end_headers()
            return
        self.readonly()

    do_PATCH = do_PUT = do_DELETE = readonly


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, default=4173)
    args = parser.parse_args()
    handler = partial(PreviewHandler, directory=ROOT)
    with ThreadingHTTPServer(("127.0.0.1", args.port), handler) as server:
        print(f"http://127.0.0.1:{server.server_port}/", flush=True)
        server.serve_forever()
