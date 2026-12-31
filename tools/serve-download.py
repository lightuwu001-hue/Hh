#!/usr/bin/env python3
"""Serve the single-file game as an attachment named index.html.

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

    # ทุกทางเข้าของพอร์ตนี้บันทึกเป็นชื่อ index.html ตามที่ผู้ใช้ต้องการ
    DOWNLOAD_PATHS = ('/', '/download', '/index.html', '/game.html', '/wuxia.html')
    FILE_NAME = 'index.html'

    def send_head(self):
        # ต้องเปลี่ยน path ก่อน SimpleHTTPRequestHandler แปลเป็นชื่อไฟล์ (ไม่งั้น /download 404)
        raw = self.path
        path = raw.split('?', 1)[0]
        self._force_download = path in self.DOWNLOAD_PATHS
        if self._force_download:
            target = '/game.html' if path == '/' else '/index.html'
            if path != target:
                self.path = target + ('?' + raw.split('?', 1)[1] if '?' in raw else '')
        return super().send_head()

    def end_headers(self):
        if getattr(self, '_force_download', False):
            self.send_header('Content-Disposition', f'attachment; filename="{self.FILE_NAME}"')
            self.send_header('Cache-Control', 'no-store')
        # /download.html = หน้าปุ่มดาวน์โหลด (แสดงผลปกติ ไม่บังคับ attachment)
        super().end_headers()


if __name__ == '__main__':
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8081
    server = http.server.ThreadingHTTPServer(('0.0.0.0', port), Handler)
    print(f'download server on 0.0.0.0:{port}', flush=True)
    server.serve_forever()
