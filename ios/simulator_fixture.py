"""Loopback-only iOS UI fixture. No database, credentials or external requests."""
import json
from http.server import BaseHTTPRequestHandler, HTTPServer
from urllib.parse import parse_qs, urlsplit

BUSINESSES = {"a": ("Alpha", "5"), "empty": ("Beta", "2")}


class Handler(BaseHTTPRequestHandler):
    def reply(self, status, data, cookie=None):
        body = json.dumps(data).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        if cookie:
            self.send_header("Set-Cookie", cookie + "; Path=/; HttpOnly; SameSite=Lax")
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        self.handle_api(None)

    def do_POST(self):
        size = int(self.headers.get("Content-Length", "0"))
        if not 0 < size <= 2048 or self.headers.get("x-wgos-enterprise") != "1":
            return self.reply(400, {})
        body = json.loads(self.rfile.read(size))
        if not isinstance(body, dict):
            return self.reply(400, {})
        self.handle_api(body)

    def handle_api(self, body):
        url = urlsplit(self.path)
        if url.path == "/api/auth/sign-in/email" and body:
            if body.get("email") == "owner@example.test" and body.get("password") == "fixture-demo":
                return self.reply(200, {}, "fixture=owner")
            return self.reply(403, {})
        if self.headers.get("Cookie") != "fixture=owner":
            return self.reply(403, {})
        if url.path == "/api/auth/sign-out" and body is not None:
            return self.reply(200, {}, "fixture=; Max-Age=0")
        if url.path != "/api/enterprise":
            return self.reply(404, {})
        if not url.query and body is None:
            return self.reply(200, {"brands": [{"id": k, "name": v[0]} for k, v in BUSINESSES.items()]})
        ids = parse_qs(url.query).get("brand", [])
        if len(ids) != 1 or ids[0] not in BUSINESSES:
            return self.reply(404, {})
        brand = ids[0]
        count = BUSINESSES[brand][1]
        if body is not None:
            if body.get("action") != "ASK" or body.get("useModel") is not False:
                return self.reply(403, {})
            return self.reply(200, {"brandId": brand, "mode": "local", "topic": "pipeline",
                                    "text": count + " non-archived opportunities."})
        report = {"brandId": brand, "operations": {"counts": {"non_archived_opportunities": count}},
                  "invoices": {"groups": []}, "coverage": {"matched": "0", "different": "0", "unverified": "0"}}
        self.reply(200, {"report": report, "modelAvailable": False, "grants": [], "digests": {}, "reviews": []})


if __name__ == "__main__":
    HTTPServer(("127.0.0.1", 3489), Handler).serve_forever()
