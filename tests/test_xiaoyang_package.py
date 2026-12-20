import base64
import io
import json
import threading
import unittest
from unittest.mock import patch
from urllib.error import HTTPError
from urllib.request import ProxyHandler, Request, build_opener
import zipfile

from http.server import ThreadingHTTPServer
from server import CanvasHandler
import xiaoyang_package as packages


PNG = base64.b64decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAFgwJ/lVjc6AAAAABJRU5ErkJggg==")
NAME = "assets/0001-示意图.png"
REF = "package://" + NAME


def fixture(archive_manifest=True, payload=PNG, path=NAME):
    stream = io.BytesIO()
    workflow = {"schemaVersion": "wuxianhuabu.workflow.v1", "app": "wuxianhuabu", "canvasName": "示例",
                "flow": {"nodes": [{"id": "n", "data": {"imageUrl": REF, "result": [REF], "missing": "package://assets/缺失.png",
                                                         "remote": "https://unused.invalid/example", "old": "blob:test"}}],
                         "edges": [], "viewport": {"x": 3, "y": 9, "zoom": 0.5}}}
    with zipfile.ZipFile(stream, "w", zipfile.ZIP_DEFLATED) as archive:
        if archive_manifest:
            manifest = {"packageVersion": 1, "packageFormat": "xiaoyang-package", "workflow": "workflow.json",
                        "assets": [{"path": path, "mimeType": "image/png", "size": len(payload)}]}
            archive.writestr("manifest.json", json.dumps(manifest))
        archive.writestr("workflow.json", json.dumps(workflow, ensure_ascii=False))
        archive.writestr(path, payload)
    return stream.getvalue(), workflow


class PackageTests(unittest.TestCase):
    def test_manifest_and_plain_zip_keep_workflow_and_deduplicate_media(self):
        for with_manifest in (True, False):
            with self.subTest(manifest=with_manifest):
                raw, original = fixture(with_manifest)
                parsed = packages.parse_xiaoyang(raw)
                self.assertEqual(parsed["workflow"], original)
                self.assertEqual(parsed["assets"], {REF: "data:image/png;base64," + base64.b64encode(PNG).decode()})
                self.assertEqual(parsed["report"], {"assetFiles": 1, "resolvedAssets": 1, "resolvedReferences": 2,
                                                   "missingAssets": ["assets/缺失.png"], "unresolvedReferences": 1,
                                                   "localReferences": 1, "externalReferences": 1})

    def test_invalid_content_and_budget_are_reported(self):
        with self.assertRaises(packages.PackageError):
            packages.parse_xiaoyang(b"not a project zip")
        with self.assertRaises(packages.PackageError):
            packages.parse_xiaoyang(fixture(payload=b"this is text")[0])
        with self.assertRaises(packages.PackageError):
            packages.parse_xiaoyang(fixture(path="/not-relative.png")[0])
        with patch.object(packages, "MAX_RESPONSE_ASSETS", len(PNG)):
            with self.assertRaises(packages.PackageError):
                packages.parse_xiaoyang(fixture()[0])
        with patch.object(packages, "MAX_EXPANDED", 8):
            with self.assertRaises(packages.PackageError):
                packages.parse_xiaoyang(fixture()[0])

    def test_http_endpoint_requires_local_origin_and_raw_file(self):
        with ThreadingHTTPServer(("127.0.0.1", 0), CanvasHandler) as server:
            thread = threading.Thread(target=server.serve_forever, daemon=True)
            thread.start()
            base = f"http://127.0.0.1:{server.server_port}"
            opener = build_opener(ProxyHandler({}))
            raw, workflow = fixture()
            def send(origin, mime):
                request = Request(base + "/api/import-project", data=raw, headers={"Origin": origin, "Content-Type": mime})
                try:
                    with opener.open(request, timeout=4) as response:
                        return response.status, json.load(response)
                except HTTPError as error:
                    with error:
                        return error.code, json.load(error)
            try:
                self.assertEqual(send("https://unused.invalid", "application/octet-stream")[0], 403)
                self.assertEqual(send(base, "application/json")[0], 415)
                status, parsed = send(base, "application/octet-stream")
                self.assertEqual(status, 200)
                self.assertEqual(parsed["workflow"], workflow)
                self.assertEqual(base64.b64decode(parsed["assets"][REF].split(",", 1)[1]), PNG)
            finally:
                server.shutdown()
                thread.join()


if __name__ == "__main__":
    unittest.main()
