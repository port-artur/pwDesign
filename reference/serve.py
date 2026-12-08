"""Preview the archived guest interface on http://127.0.0.1:4174/."""

import argparse
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import json
from pathlib import Path
from urllib.parse import urlsplit


ROOT = Path(__file__).resolve().parent
PROFESSION_FILES = json.loads((ROOT / "evidence/profession-files.json").read_text("utf-8"))


class ArchiveHandler(SimpleHTTPRequestHandler):
    def send_json(self, status, obj):
        body = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        path = urlsplit(self.path).path
        if path == "/api/session":
            self.send_json(200, {"user": None, "telegram_enabled": True})
            return
        if path == "/auth/telegram":
            self.send_json(503, {"detail": "Вход доступен на действующем портале newtag.pw."})
            return
        if path == "/api/registration-form":
            self.path = "/evidence/registration-form.json"
        elif path in PROFESSION_FILES:
            self.path = "/" + PROFESSION_FILES[path]
        super().do_GET()

    def do_POST(self):
        path = urlsplit(self.path).path
        if path == "/api/analytics/events":
            self.send_response(204)
            self.end_headers()
        elif path == "/api/registration-nickname":
            self.send_json(200, {"telegram_login": False})
        else:
            self.send_json(503, {"detail": "Это локальная копия для просмотра. Вход и отправка заявки доступны на newtag.pw."})


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, default=4174)
    args = parser.parse_args()
    handler = partial(ArchiveHandler, directory=ROOT)
    with ThreadingHTTPServer(("127.0.0.1", args.port), handler) as server:
        print(f"http://127.0.0.1:{args.port}/", flush=True)
        server.serve_forever()
