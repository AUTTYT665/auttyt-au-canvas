"""A local project library. Each visible project has one atomic manifest and its own media files."""
import base64
import binascii
import hashlib
import json
import math
import mimetypes
import os
import re
import shutil
import tempfile
import time
import uuid
from contextlib import contextmanager
from pathlib import Path

if os.name == "nt":
    import msvcrt
else:
    import fcntl


class StoreError(ValueError):
    def __init__(self, message, code="PROJECT_INVALID", status=400):
        super().__init__(message)
        self.code = code
        self.status = status


MANIFEST = "项目.json"
MEDIA = "素材"
FILENAME = re.compile(r"[a-f0-9]{64}\.[a-z0-9]{1,12}")
HEADER = re.compile(r"data:((?:image|video|audio)/[a-z0-9.+-]+)(?:;[^,\r\n]{1,200})?;base64", re.I)
UUID = re.compile(r"[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}")
EXTENSIONS = {"image/jpeg": ".jpg", "image/svg+xml": ".svg", "audio/mpeg": ".mp3",
              "audio/wav": ".wav", "audio/x-wav": ".wav", "audio/mp4": ".m4a"}
SUMMARY = ("nodeCount", "edgeCount", "assetCount", "preview")


def _require(condition, message):
    if not condition:
        raise StoreError(message)


def _damaged():
    return StoreError("项目文件或素材不完整，请检查项目文件夹里的备份。", "PROJECT_CORRUPT", 422)


def _now():
    return time.time_ns() // 1_000_000


def _name(value):
    _require(isinstance(value, str) and value.strip(), "请输入项目名称。")
    return value.strip()


def _project_id(value):
    _require(isinstance(value, str) and UUID.fullmatch(value), "项目编号无效。")
    return value


def _folder_name(meta):
    label = re.sub(r'[/:\\\x00-\x1f]', "_", meta["name"]).strip(". ") or "项目"
    return label[:40] + " — " + meta["id"]


def _sync_dir(path):
    if os.name == "nt":
        return  # Windows supports fsync on the written file, not on a directory.
    fd = os.open(path, os.O_RDONLY)
    try:
        os.fsync(fd)
    finally:
        os.close(fd)


def _write(path, content):
    """Publish the complete new file by rename, on the same filesystem."""
    fd, tmp = tempfile.mkstemp(dir=path.parent, prefix=".writing-")
    try:
        with os.fdopen(fd, "wb") as out:
            out.write(content)
            out.flush()
            os.fsync(out.fileno())
        os.replace(tmp, path)
        _sync_dir(path.parent)
    finally:
        Path(tmp).unlink(missing_ok=True)


def _json(path, value):
    _write(path, json.dumps(value, ensure_ascii=False, allow_nan=False, separators=(",", ":")).encode("utf8"))


def _read(path):
    try:
        return json.loads(path.read_bytes())
    except (FileNotFoundError, UnicodeError, ValueError, RecursionError):
        raise _damaged() from None


def _number(value):
    return type(value) in (float, int) and math.isfinite(value)


def _check_graph(snapshot, summary):
    _require(isinstance(snapshot, dict) and isinstance(summary, dict), "项目快照或摘要无效。")
    graph = snapshot.get("graph")
    _require(isinstance(graph, dict) and isinstance(graph.get("nodes"), list)
             and isinstance(graph.get("edges"), list), "项目缺少节点或连线。")
    preview = summary.get("preview")
    _require(isinstance(preview, dict) and isinstance(preview.get("edges"), list)
             and isinstance(preview.get("nodes"), list)
             and len(preview["nodes"]) == len(graph["nodes"]) == summary.get("nodeCount")
             and len(graph["edges"]) == summary.get("edgeCount")
             and type(summary.get("assetCount")) is int and summary["assetCount"] >= 0,
             "项目摘要与节点、连线数量不一致。")
    view = snapshot.get("view")
    _require(view is None or isinstance(view, dict) and all(_number(view.get(k)) for k in ("x", "y", "z"))
             and view["z"] > 0, "项目视口无效。")
    ids = set()
    for node in graph["nodes"]:
        _require(isinstance(node, dict) and isinstance(node.get("id"), str) and node["id"]
                 and node["id"] not in ids and isinstance(node.get("data"), dict)
                 and isinstance(node.get("kind"), str) and _number(node.get("x")) and _number(node.get("y")),
                 "项目节点格式无效。")
        ids.add(node["id"])
    for edge in graph["edges"]:
        _require(isinstance(edge, dict) and isinstance(edge.get("source"), str) and edge["source"] in ids
                 and isinstance(edge.get("target"), str) and edge["target"] in ids
                 and edge["source"] != edge["target"], "连线引用的节点无效。")
    return {k: summary[k] for k in SUMMARY}


def _blob_ref(url, directory):
    """Preserve the original data-URL header while writing byte-identical media."""
    if isinstance(url, dict):
        key, header = url.get("desktopAsset"), url.get("header")
        _require(isinstance(key, str) and FILENAME.fullmatch(key) and isinstance(header, str)
                 and HEADER.fullmatch(header), "素材索引无效。")
        if not (directory / key).is_file():
            raise StoreError("项目的本地素材文件缺失。", "ASSET_MISSING", 409)
        return {"desktopAsset": key, "header": header}
    _require(isinstance(url, str), "素材内容无效。")
    # Limit header inspection so a large prompt or a non-media string stays untouched.
    comma = url.find(",", 0, 320)
    match = HEADER.fullmatch(url, 0, comma) if comma > 0 else None
    if not match:
        return url  # Non-base64 source URLs or text must round-trip unchanged.
    try:
        content = base64.b64decode(url[comma + 1:], validate=True)
    except (ValueError, binascii.Error):
        return url  # Retain the exact source representation of unusual imported data.
    mime = match.group(1).lower()
    extension = EXTENSIONS.get(mime) or mimetypes.guess_extension(mime) or ".bin"
    if not re.fullmatch(r"\.[a-z0-9]{1,12}", extension):
        extension = ".bin"
    key = hashlib.sha256(content).hexdigest() + extension
    destination = directory / key
    if not destination.exists():
        _write(destination, content)
    return {"desktopAsset": key, "header": url[:comma]}


def _resolve(ref, directory):
    if isinstance(ref, str):
        return ref
    try:
        key = ref["desktopAsset"]
        if not FILENAME.fullmatch(key) or not HEADER.fullmatch(ref["header"]):
            raise _damaged()
        content = (directory / key).read_bytes()
        if hashlib.sha256(content).hexdigest() != key.split(".")[0]:
            raise _damaged()
        return ref["header"] + "," + base64.b64encode(content).decode("ascii")
    except (FileNotFoundError, TypeError, KeyError):
        raise _damaged() from None


def _pack(snapshot, directory):
    graph, pool = snapshot["graph"], snapshot.get("mediaPool", {"urls": [], "slots": []})
    _require(isinstance(pool, dict) and isinstance(pool.get("urls"), list)
             and isinstance(pool.get("slots"), list), "项目素材池无效。")
    urls = pool["urls"]
    refs = [_blob_ref(url, directory) for url in urls]
    slots, paths = [], set()
    for slot in pool["slots"]:
        _require(isinstance(slot, list) and len(slot) == 2, "项目素材位置无效。")
        path, index = slot
        _require(isinstance(path, list) and path and type(index) is int and 0 <= index < len(refs),
                 "项目素材位置无效。")
        value = graph
        for key in path:
            _require(isinstance(value, dict) and isinstance(key, str) and key in value
                     or isinstance(value, list) and type(key) is int and 0 <= key < len(value),
                     "项目素材引用缺失。")
            value = value[key]
        _require(value is None and tuple(path) not in paths, "项目素材位置重复或损坏。")
        paths.add(tuple(path))
        slots.append(slot)
    indexes = {url: i for i, url in enumerate(urls) if isinstance(url, str)}

    def visit(value, path):
        if isinstance(value, dict):
            return {key: visit(child, path + [key]) for key, child in value.items()}
        if isinstance(value, list):
            return [visit(child, path + [i]) for i, child in enumerate(value)]
        if isinstance(value, str) and value[:5].lower() == "data:" and value[:11].lower().startswith(
                ("data:image/", "data:video/", "data:audio/")):
            if value not in indexes:
                indexes[value] = len(refs)
                refs.append(_blob_ref(value, directory))
            slots.append([path, indexes[value]])
            return None
        return value

    return {"graph": visit(graph, []), "view": snapshot.get("view"), "mediaPool": {"urls": refs, "slots": slots}}


def _refs(snapshot):
    return [item if isinstance(item, dict) else None for item in snapshot["mediaPool"]["urls"]]


class DesktopStore:
    def __init__(self, root):
        self.root = Path(root).expanduser()
        self.root.mkdir(parents=True, exist_ok=True)

    @contextmanager
    def _lock(self):
        # A separately opened descriptor per request serializes threads *and* other processes.
        with (self.root / ".library.lock").open("a+b") as lock:
            if os.name == "nt":
                lock.seek(0)
                msvcrt.locking(lock.fileno(), msvcrt.LK_LOCK, 1)
            else:
                fcntl.flock(lock, fcntl.LOCK_EX)
            yield

    def _projects(self):
        projects = {}
        for directory in self.root.iterdir():
            if directory.name.startswith(".") or not directory.is_dir():
                continue
            project_id = directory.name.rsplit(" — ", 1)[-1]
            if UUID.fullmatch(project_id):
                if project_id in projects:
                    raise _damaged()
                projects[project_id] = directory
        return projects

    def _record(self, directory):
        record = _read(directory / MANIFEST)
        if not isinstance(record, dict) or not isinstance(record.get("meta"), dict) or record.get("version") != 1:
            raise _damaged()
        meta, snapshot = record["meta"], record.get("snapshot")
        if (not directory.name.endswith(" — " + str(meta.get("id"))) or not isinstance(meta.get("name"), str)
                or not all(_number(meta.get(k)) for k in ("createdAt", "updatedAt", "lastOpenedAt", "graphRevision"))
                or not isinstance(snapshot, dict) or not isinstance(snapshot.get("mediaPool"), dict)):
            raise _damaged()
        pool = snapshot["mediaPool"]
        if not isinstance(pool.get("urls"), list) or not isinstance(pool.get("slots"), list):
            raise _damaged()
        return record

    def _create(self, meta, snapshot):
        temporary = Path(tempfile.mkdtemp(dir=self.root, prefix=".new-"))
        try:
            media = temporary / MEDIA
            media.mkdir()
            snapshot = _pack(snapshot, media)
            _json(temporary / MANIFEST, {"version": 1, "meta": meta, "snapshot": snapshot})
            temporary.rename(self.root / _folder_name(meta))
            _sync_dir(self.root)
        finally:
            if temporary.exists():
                shutil.rmtree(temporary)
        return {**meta, "assetRefs": _refs(snapshot)}

    def _assets(self, payload):
        directory = self.root / "共享素材库"
        directory.mkdir(exist_ok=True)
        index = directory / "索引.json"
        stored = _read(index) if index.exists() else []
        if "items" in payload:
            items = payload["items"]
            _require(isinstance(items, list), "共享素材列表无效。")
            present = {json.dumps(a["image"], sort_keys=True) for a in stored}
            for item in items:
                _require(isinstance(item, dict) and isinstance(item.get("image"), str), "共享素材无效。")
                image = _blob_ref(item["image"], directory)
                key = json.dumps(image, sort_keys=True)
                if key not in present:
                    stored.append({**item, "image": image})
                    present.add(key)
            _json(index, stored)
        return [{**item, "image": _resolve(item["image"], directory)} for item in stored]

    def handle(self, payload):
        _require(isinstance(payload, dict) and isinstance(payload.get("action"), str), "项目库请求无效。")
        try:
            with self._lock():
                return self._handle(payload)
        except OSError as error:
            raise StoreError("无法读写本机项目库，请检查磁盘空间和文件夹权限。", "PROJECT_IO", 500) from error

    def _handle(self, p):
        action = p["action"]
        if action == "assets":
            return self._assets(p)
        projects = self._projects()
        if action == "list":
            metas = [self._record(directory)["meta"] for directory in projects.values()]
            return sorted(metas, key=lambda m: (-m["lastOpenedAt"], -m["updatedAt"], -m["createdAt"], m["id"]))
        if action == "initialize" and projects:
            metas = (self._record(directory)["meta"] for directory in projects.values())
            return min(metas, key=lambda m: (m["createdAt"], m["id"]))
        if action == "migrate":
            meta = p.get("meta")
            _require(isinstance(meta, dict), "迁移的原项目索引无效。")
            project_id = _project_id(meta.get("id"))
            if project_id in projects:
                return {"status": "existing", "meta": self._record(projects[project_id])["meta"]}
            _name(meta.get("name"))
            _require(all(_number(meta.get(k)) for k in ("createdAt", "updatedAt", "lastOpenedAt"))
                     and type(meta.get("graphRevision")) is int and meta["graphRevision"] > 0,
                     "原项目时间或版本信息无效。")
            _check_graph(p.get("snapshot"), meta)
            self._create(meta, p["snapshot"])
            return {"status": "imported", "meta": meta}
        if action in ("initialize", "create", "import"):
            name = "电商详情" if action == "initialize" else _name(p.get("name"))
            info = p.get("info")
            if action == "import":
                _require(isinstance(info, dict) and isinstance(info.get("sha256"), str) and info["sha256"],
                         "导入项目缺少原文件摘要。")
                metas = [self._record(directory)["meta"] for directory in projects.values()]
                if p.get("reuse"):
                    for meta in metas:
                        if meta.get("importInfo", {}).get("sha256") == info["sha256"]:
                            return meta
                used = {m["name"] for m in metas}
                base, suffix = name, 1
                while name in used:
                    suffix += 1
                    name = f"{base} ({suffix})"
            summary = _check_graph(p.get("snapshot"), p.get("summary"))
            now = _now()
            meta = {"id": str(uuid.uuid4()), "name": name, "createdAt": now, "updatedAt": now,
                    "lastOpenedAt": 0, "graphRevision": 1, **summary}
            if info:
                meta["importInfo"] = info
            return self._create(meta, p["snapshot"])
        _require(action in ("load", "save", "touch", "rename", "delete"), "未知的项目库操作。")
        project_id = _project_id(p.get("id"))
        directory = projects.get(project_id)
        if directory is None:
            raise StoreError("该项目不存在。", "PROJECT_MISSING", 404)
        record = self._record(directory)
        meta, snapshot = record["meta"], record["snapshot"]
        if action == "load":
            refs = _refs(snapshot)
            snapshot["mediaPool"]["urls"] = [_resolve(ref, directory / MEDIA) for ref in snapshot["mediaPool"]["urls"]]
            return {"snapshot": snapshot, "revision": meta["graphRevision"], "assetRefs": refs}
        if action in ("save", "delete") and p.get("revision") != meta["graphRevision"]:
            raise StoreError("其他窗口已保存较新的画布。请先导出当前修改，再重新打开该项目。", "PROJECT_CONFLICT", 409)
        if action == "delete":
            archived = self.root / ".已移除"
            archived.mkdir(exist_ok=True)
            directory.rename(archived / (directory.name + "." + uuid.uuid4().hex[:8]))
            _sync_dir(archived)
            _sync_dir(self.root)
            return {"id": project_id}
        if action == "save":
            summary = _check_graph(p.get("snapshot"), p.get("summary"))
            snapshot = _pack(p["snapshot"], directory / MEDIA)
            _write(directory / "上次保存.json", (directory / MANIFEST).read_bytes())
            record["snapshot"] = snapshot
            meta.update(summary, graphRevision=meta["graphRevision"] + 1)
        if action == "rename":
            meta["name"] = _name(p.get("name"))
        if action == "touch":
            meta["lastOpenedAt"] = max(_now(), meta["lastOpenedAt"] + 1)
        else:
            meta["updatedAt"] = max(_now(), meta["updatedAt"] + 1)
        _json(directory / MANIFEST, record)
        return {**meta, "assetRefs": _refs(snapshot)} if action == "save" else meta
