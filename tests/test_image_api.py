"""Real loopback HTTP tests. The fake provider receives only synthetic data."""
import base64
import json
import struct
import threading
import unittest
import zlib
from email import policy
from email.parser import BytesParser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.error import HTTPError
from urllib.request import ProxyHandler, Request, build_opener

from server import CanvasHandler


def png(width=1, height=1):
    def chunk(name, content):
        return struct.pack(">I", len(content)) + name + content + struct.pack(">I", zlib.crc32(name + content))
    header = struct.pack(">IIBBBBB", width, height, 8, 0, 0, 0, 0)
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", header) + chunk(b"IDAT", zlib.compress(b"\x00\x7f")) + chunk(b"IEND", b"")


PIXELS = png()
ENCODED = base64.b64encode(PIXELS).decode()
DATA_URL = "data:image/png;base64," + ENCODED


class Provider(BaseHTTPRequestHandler):
    def do_POST(self):
        body = self.rfile.read(int(self.headers["Content-Length"]))
        self.server.calls.append((self.path, self.headers, body))
        status, response = self.server.reply
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        if status == 307:
            self.send_header("Location", "/must-not-retry")
        self.end_headers()
        self.wfile.write(json.dumps(response).encode())

    def log_message(self, *args):
        pass


class ImageHTTPTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.canvas = ThreadingHTTPServer(("127.0.0.1", 0), CanvasHandler)
        cls.provider = ThreadingHTTPServer(("127.0.0.1", 0), Provider)
        for server in (cls.canvas, cls.provider):
            threading.Thread(target=server.serve_forever, daemon=True).start()
        cls.base = f"http://127.0.0.1:{cls.canvas.server_port}"
        cls.upstream = f"http://127.0.0.1:{cls.provider.server_port}/v1"
        cls.opener = build_opener(ProxyHandler({}))

    @classmethod
    def tearDownClass(cls):
        for server in (cls.canvas, cls.provider):
            server.shutdown()
            server.server_close()

    def setUp(self):
        self.provider.calls = []
        self.provider.reply = 200, {"data": [{"b64_json": ENCODED}]}

    def post(self, route="/api/image", origin=None, **changes):
        payload = dict(baseUrl=self.upstream, model="gpt-image-1", apiKey="fixture-only", prompt="测试像素", images=[])
        payload.update(changes)
        request = Request(self.base + route, json.dumps(payload).encode(), headers={
            "Content-Type": "application/json", "Origin": self.base if origin is None else origin,
        })
        try:
            with self.opener.open(request, timeout=3) as response:
                return response.status, json.load(response)
        except HTTPError as error:
            with error:
                return error.code, json.load(error)

    def test_generation_posts_json_to_configured_model(self):
        self.assertEqual(self.post(size="1024x1536", baseUrl=self.upstream + "/chat/completions"), (200, {"image": DATA_URL}))
        self.assertEqual(len(self.provider.calls), 1)
        path, headers, body = self.provider.calls[0]
        self.assertEqual(path, "/v1/images/generations")
        self.assertEqual(headers["Authorization"], "Bearer fixture-only")
        self.assertEqual(json.loads(body), {"model": "gpt-image-1", "prompt": "测试像素", "size": "1024x1536"})

    def test_single_and_multiple_edits_use_real_multipart_files(self):
        for count in (1, 2):
            with self.subTest(count=count):
                self.assertEqual(self.post(images=[DATA_URL] * count), (200, {"image": DATA_URL}))
                path, headers, body = self.provider.calls[-1]
                self.assertEqual(path, "/v1/images/edits")
                message = BytesParser(policy=policy.default).parsebytes(
                    f"Content-Type: {headers['Content-Type']}\r\nMIME-Version: 1.0\r\n\r\n".encode() + body)
                parts = list(message.iter_parts())
                files = [part for part in parts if part.get_filename()]
                self.assertEqual(len(files), count)
                for part in files:
                    self.assertEqual(part.get_param("name", header="content-disposition"), "image" if count == 1 else "image[]")
                    self.assertEqual(part.get_content_type(), "image/png")
                    self.assertEqual(part.get_payload(decode=True), PIXELS)
                fields = {p.get_param("name", header="content-disposition"): p.get_payload(decode=True).decode()
                          for p in parts if not p.get_filename()}
                self.assertEqual(fields, {"model": "gpt-image-1", "prompt": "测试像素", "size": "auto"})

    def test_bad_inputs_are_rejected_before_contacting_provider(self):
        for changes in ({"images": [DATA_URL.replace("image/png", "image/jpeg")]}, {"images": ["https://fixture.invalid"]},
                        {"size": "0x1000"}, {"prompt": " "}, {"images": [DATA_URL] * 17},
                        {"baseUrl": "http://fixture.invalid"}, {"apiKey":"x\r\nBad: test"}):
            with self.subTest(fields=list(changes)):
                self.assertEqual(self.post(**changes)[0], 400)
        self.assertEqual(self.post(origin="https://fixture.invalid")[0], 403)
        self.assertFalse(self.provider.calls)

    def test_invalid_result_does_not_fetch_urls_or_retry(self):
        for response in (
                {"data": [{"url": "http://127.0.0.1/unused"}]},
                {"data": [{"b64_json": base64.b64encode(b"<svg/>").decode()}]},
                {"data": [{"b64_json": base64.b64encode(png(20_000, 1)).decode()}]}, {"data": []}):
            self.provider.reply = 200, response
            status, result = self.post()
            self.assertEqual(status, 502)
            if response.get("data") and "url" in response["data"][0]:
                self.assertIn("b64_json", result["error"])
        for status in (401, 307):
            self.provider.reply = status, {"error": "fixture-only"}
            returned, error = self.post()
            self.assertEqual(returned, 502)
            self.assertIn(str(status), error["error"])
            self.assertNotIn("fixture-only", error["error"])
        self.assertEqual(len(self.provider.calls), 6)
        self.assertTrue(all(call[0] == "/v1/images/generations" for call in self.provider.calls))

    def test_text_endpoint_still_forwards_messages(self):
        self.provider.reply = 200, {"choices": [{"message": {"content": "已收到"}}]}
        messages = [{"role": "user", "content": "测试"}]
        self.assertEqual(self.post("/api/run", model="text-model", messages=messages), (200, {"text": "已收到"}))
        path, _, body = self.provider.calls[0]
        self.assertEqual(path, "/v1/chat/completions")
        self.assertEqual(json.loads(body), {"model": "text-model", "messages": messages, "stream": False})


if __name__ == "__main__":
    unittest.main()
