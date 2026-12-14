#!/usr/bin/env python3
"""ChronoTrace local collector server (pure Python 3 stdlib).

Binds 127.0.0.1:<port> (default 8199) with CORS headers so ChronoTrace Web/Desktop UIs
can poll newly pushed profiles or traces from real project runs.
"""

from __future__ import annotations

from collections import deque
from datetime import datetime, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import threading
from typing import Any

DEFAULT_PORT = 8199
BODY_CAP = 25 * 1024 * 1024  # 25 MB


class CollectorState:
    """Thread-safe in-memory ring buffer for ingested profiles."""

    def __init__(self, maxlen: int = 20) -> None:
        self.lock = threading.Lock()
        self.seq = 0
        self.latest: dict[str, Any] | None = None
        self.history: deque[dict[str, Any]] = deque(maxlen=maxlen)

    def store(self, filename: str, payload_text: str) -> dict[str, Any]:
        ts = datetime.now(timezone.utc).isoformat()
        with self.lock:
            self.seq += 1
            entry = {
                "seq": self.seq,
                "filename": filename,
                "timestamp": ts,
                "bytes": len(payload_text.encode("utf-8")),
                "payload": payload_text,
            }
            self.latest = entry
            self.history.append({
                "seq": self.seq,
                "filename": filename,
                "timestamp": ts,
                "bytes": entry["bytes"],
            })
            return {"seq": self.seq, "filename": filename, "bytes": entry["bytes"], "status": "stored"}


def make_handler(state: CollectorState) -> type[BaseHTTPRequestHandler]:
    """Create a request handler bound to an isolated CollectorState instance."""

    class CollectorHandler(BaseHTTPRequestHandler):
        def log_message(self, format: str, *args: Any) -> None:  # noqa: A002
            return

        def _send_json(self, status: int, data: Any) -> None:
            raw = json.dumps(data).encode("utf-8")
            self.send_response(status)
            self.send_header("Access-Control-Allow-Origin", "*")
            self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
            self.send_header("Access-Control-Allow-Headers", "Content-Type, X-ChronoTrace-Filename")
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(raw)))
            self.end_headers()
            self.wfile.write(raw)

        def do_OPTIONS(self) -> None:
            self.send_response(204)
            self.send_header("Access-Control-Allow-Origin", "*")
            self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
            self.send_header("Access-Control-Allow-Headers", "Content-Type, X-ChronoTrace-Filename")
            self.end_headers()

        def do_GET(self) -> None:
            route = self.path.split("?", 1)[0]
            if route == "/api/health":
                with state.lock:
                    self._send_json(200, {
                        "status": "ok",
                        "service": "chronotrace-collector",
                        "seq": state.seq,
                        "count": len(state.history),
                    })
                return
            if route == "/api/latest":
                with state.lock:
                    entry = state.latest or {"seq": 0, "filename": None, "timestamp": None, "payload": None}
                self._send_json(200, entry)
                return
            if route == "/api/history":
                with state.lock:
                    hist = list(state.history)
                self._send_json(200, {"history": hist})
                return
            self._send_json(404, {"error": "not found"})

        def do_POST(self) -> None:
            route = self.path.split("?", 1)[0]
            if route != "/api/ingest":
                self._send_json(404, {"error": "not found"})
                return
            raw_len = self.headers.get("Content-Length")
            if raw_len is None or not raw_len.isdigit():
                self._send_json(400, {"error": "missing or invalid Content-Length"})
                return
            cl = int(raw_len)
            if cl <= 0 or cl > BODY_CAP:
                self._send_json(413 if cl > BODY_CAP else 400, {"error": f"payload size invalid ({cl} bytes)"})
                return
            payload_text = self.rfile.read(cl).decode("utf-8", errors="replace")
            filename = self.headers.get("X-ChronoTrace-Filename", "profile.json").strip() or "profile.json"
            if payload_text.lstrip().startswith("{"):
                try:
                    parsed = json.loads(payload_text)
                    if isinstance(parsed, dict) and isinstance(parsed.get("title"), str) and filename == "profile.json":
                        slug = "".join(ch if ch.isalnum() or ch in "-_" else "_" for ch in parsed["title"])
                        if slug:
                            filename = f"{slug}.json"
                except json.JSONDecodeError:
                    self._send_json(400, {"error": "invalid JSON payload"})
                    return
            receipt = state.store(filename, payload_text)
            self._send_json(201, receipt)

    return CollectorHandler


def start_collector_server(host: str = "127.0.0.1", port: int = DEFAULT_PORT) -> ThreadingHTTPServer:
    """Create a ThreadingHTTPServer bound to host:port."""
    state = CollectorState()
    return ThreadingHTTPServer((host, port), make_handler(state))


def stop_collector_server(server: ThreadingHTTPServer) -> None:
    """Shut down and close the collector server."""
    server.shutdown()
    server.server_close()
