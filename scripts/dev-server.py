#!/usr/bin/env python3
"""
Local development HTTP server for Dylen T2.
Serves static files with no-cache headers, binds to 127.0.0.1 by default,
and blocks dotfiles and private/tooling directories (.git, agent/, node_modules/).
"""
import argparse
import functools
import posixpath
import sys
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote, urlsplit

REPO_ROOT = Path(__file__).resolve().parent.parent
BLOCKED_TOP_LEVEL = {'.git', 'agent', 'node_modules'}


def is_blocked_path(raw_path: str) -> bool:
    parsed = urlsplit(raw_path).path
    decoded = unquote(parsed)
    if '\x00' in decoded or '\\' in decoded:
        return True
    normalized = posixpath.normpath('/' + decoded)
    parts = [part for part in normalized.split('/') if part]
    if not parts:
        return False
    if parts[0] in BLOCKED_TOP_LEVEL:
        return True
    return any(part.startswith('.') for part in parts)


class NoCacheHTTPRequestHandler(SimpleHTTPRequestHandler):
    def _reject_if_blocked(self) -> bool:
        if is_blocked_path(self.path):
            self.send_error(404, 'Not Found')
            return True
        return False

    def do_GET(self):
        if self._reject_if_blocked():
            return
        super().do_GET()

    def do_HEAD(self):
        if self._reject_if_blocked():
            return
        super().do_HEAD()

    def end_headers(self):
        self.send_header('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0')
        self.send_header('Pragma', 'no-cache')
        self.send_header('Expires', '0')
        super().end_headers()


def run(port: int = 8000, bind: str = '127.0.0.1'):
    server_address = (bind, port)
    handler = functools.partial(NoCacheHTTPRequestHandler, directory=str(REPO_ROOT))
    httpd = ThreadingHTTPServer(server_address, handler)
    display_host = 'localhost' if bind in ('127.0.0.1', 'localhost') else bind
    print(f'Starting Dylen T2 development server at http://{display_host}:{port}/ (no-cache enabled, bound to {bind})...')
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        print('\nShutting down server.')
        httpd.server_close()


def main(argv=None):
    parser = argparse.ArgumentParser(description='Serve Dylen T2 locally with no-cache headers.')
    parser.add_argument('port', nargs='?', type=int, default=8000, help='Port to listen on (default: 8000)')
    parser.add_argument('--bind', default='127.0.0.1', help='Address to bind to (default: 127.0.0.1)')
    args = parser.parse_args(argv)
    run(port=args.port, bind=args.bind)


if __name__ == '__main__':
    main(sys.argv[1:])
