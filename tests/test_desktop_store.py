import base64
import copy
import hashlib
import json
import tempfile
import threading
import unittest
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from unittest.mock import patch

from desktop_store import DesktopStore, StoreError


DATA = b"unchanged image bytes"
URL = "data:image/png;base64," + base64.b64encode(DATA).decode()
NODE = {"id": "n", "kind": "image", "x": 7, "y": 8, "data": {"image": URL, "other": [URL]}}
VIEW = {"x": 1, "y": 2, "z": 0.4}


def example():
    graph = {"nodes": [copy.deepcopy(NODE)], "edges": []}
    return {"snapshot": {"graph": graph, "view": VIEW}, "summary": {
        "nodeCount": 1, "edgeCount": 0, "assetCount": 1,
        "preview": {"nodes": [{"id": "n", "kind": "image", "x": 7, "y": 8, "w": 220, "h": 180}], "edges": []}}}


class DiskProjects(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.store = DesktopStore(self.root)

    def call(self, action, **fields):
        return self.store.handle({"action": action, **fields})

    def test_media_survive_reopen_and_reference_only_save(self):
        data = example()
        created = self.call("initialize", **data)
        key = created["assetRefs"][0]["desktopAsset"]
        self.assertEqual(key, hashlib.sha256(DATA).hexdigest() + ".png")
        folder = next(self.root.glob("电商详情 — *"))
        self.assertEqual([p.read_bytes() for p in (folder / "素材").iterdir()], [DATA])
        self.assertNotIn(URL, (folder / "项目.json").read_text())
        self.store = DesktopStore(self.root)
        loaded = self.call("load", id=created["id"])
        packed = loaded["snapshot"]
        self.assertEqual(packed["mediaPool"]["urls"], [URL])
        self.assertEqual(packed["mediaPool"]["slots"], [
            [["nodes", 0, "data", "image"], 0], [["nodes", 0, "data", "other", 0], 0]])
        packed["mediaPool"]["urls"] = loaded["assetRefs"]
        packed["graph"]["nodes"][0]["x"] = 35
        saved = self.call("save", id=created["id"], snapshot=packed, summary=data["summary"], revision=1)
        self.assertEqual(saved["graphRevision"], 2)
        self.assertEqual(json.loads((folder / "上次保存.json").read_text())["snapshot"]["graph"]["nodes"][0]["x"], 7)
        self.assertEqual(self.call("load", id=saved["id"])["snapshot"]["graph"]["nodes"][0]["x"], 35)
        self.assertNotIn("assetRefs", self.call("list")[0])
        self.assertEqual(len(list((folder / "素材").iterdir())), 1)

    def test_failed_commit_keeps_prior_graph(self):
        data = example()
        meta = self.call("create", name="项目", **data)
        data["snapshot"]["graph"]["nodes"][0]["x"] = 15
        with patch("desktop_store._json", side_effect=OSError("disk full")):
            with self.assertRaises(StoreError) as error:
                self.call("save", id=meta["id"], revision=1, **data)
        self.assertEqual(error.exception.code, "PROJECT_IO")
        recovered = self.call("load", id=meta["id"])
        self.assertEqual(recovered["revision"], 1)
        self.assertEqual(recovered["snapshot"]["graph"]["nodes"][0]["x"], 7)

    def test_writers_cannot_overwrite_same_revision(self):
        data = example()
        meta = self.call("create", name="并行项目", **data)
        gate = threading.Barrier(2)

        def save(x):
            modified = copy.deepcopy(data)
            modified["snapshot"]["graph"]["nodes"][0]["x"] = x
            store = DesktopStore(self.root)
            gate.wait()
            try:
                return store.handle({"action": "save", "id": meta["id"], "revision": 1, **modified})["graphRevision"]
            except StoreError as exc:
                return exc.code

        with ThreadPoolExecutor(max_workers=2) as pool:
            results = list(pool.map(save, [8, 9]))
        self.assertCountEqual(results, [2, "PROJECT_CONFLICT"])
        self.assertIn(self.call("load", id=meta["id"])["snapshot"]["graph"]["nodes"][0]["x"], [8, 9])

    def test_migrate_retries_keep_later_desktop_changes(self):
        data = example()
        meta = {"id": "f66def4b-ace7-4996-8618-833a06f2872e", "name": "原画布",
                "createdAt": 18000, "updatedAt": 18001, "lastOpenedAt": 18002, "graphRevision": 8, **data["summary"]}
        migration = {"meta": meta, "snapshot": data["snapshot"]}
        self.assertEqual(self.call("migrate", **migration)["status"], "imported")
        self.call("rename", id=meta["id"], name="已修改")
        self.call("touch", id=meta["id"])
        again = self.call("migrate", **migration)
        self.assertEqual(again["status"], "existing")
        self.assertEqual(again["meta"]["name"], "已修改")
        self.assertGreater(again["meta"]["lastOpenedAt"], meta["lastOpenedAt"])
        self.assertEqual(self.call("initialize", **data)["id"], meta["id"])
        self.assertEqual(len(self.call("list")), 1)

    def test_shared_assets_and_repeat_package_import(self):
        data = example()
        data.update(name="案例", info={"sha256": "tutorial"})
        first = self.call("import", **data)
        self.assertEqual(self.call("import", **data, reuse=True)["id"], first["id"])
        self.assertEqual(self.call("import", **data)["name"], "案例 (2)")
        item = {"image": URL, "width": 32, "height": 64, "name": "素材"}
        self.call("assets", items=[item, item])
        self.assertEqual(self.call("assets", items=[item]), [item])
        self.store = DesktopStore(self.root)
        self.assertEqual(self.call("assets"), [item])

    def test_invalid_asset_reference_or_slot_does_not_advance_revision(self):
        data = example()
        meta = self.call("initialize", **data)
        loaded = self.call("load", id=meta["id"])["snapshot"]
        loaded["mediaPool"]["urls"][0] = {"desktopAsset": "../escape", "header": "data:image/png;base64"}
        with self.assertRaises(StoreError):
            self.call("save", id=meta["id"], snapshot=loaded, summary=data["summary"], revision=1)
        loaded["mediaPool"]["urls"] = [URL]
        loaded["mediaPool"]["slots"][0][0] = ["nodes", 1, "data", "image"]
        with self.assertRaises(StoreError):
            self.call("save", id=meta["id"], snapshot=loaded, summary=data["summary"], revision=1)
        self.assertEqual(self.call("load", id=meta["id"])["revision"], 1)


if __name__ == "__main__":
    unittest.main()
