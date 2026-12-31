#!/usr/bin/env python3
"""Serve index.html as an attachment so a tap on the link downloads the .html.

    python3 tools/serve-download.py [port]
The game itself is still the same self-contained index.html used by the preview.
"""
import http.server
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


class Handler(http.server.SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=ROOT, **kwargs)

    def end_headers(self):
        path = self.path.split('?', 1)[0]
        name = 'game.html' if path in ('/', '/game.html') else ('wuxia.html' if path in ('/index.html', '/wuxia.html') else None)
        if name:
            if path == '/':
                self.path = '/game.html'
            self.send_header('Content-Disposition', f'attachment; filename="{name}"')
            self.send_header('Cache-Control', 'no-store')
        super().end_headers()


if __name__ == '__main__':
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8081
    server = http.server.ThreadingHTTPServer(('0.0.0.0', port), Handler)
    print(f'download server on 0.0.0.0:{port}', flush=True)
    server.serve_forever()
