"""Read a native canvas project entirely in memory; asset bytes are never transcoded."""
import base64
import binascii
import io
import json
import math
import mimetypes
from urllib.parse import unquote
import zipfile
import zlib


MIB = 1024 * 1024
MAX_PACKAGE = 256 * MIB
MAX_EXPANDED = 512 * MIB
MAX_ASSET = 128 * MIB
MAX_WORKFLOW = 48 * MIB
MAX_RESPONSE_ASSETS = 320 * MIB
MAX_FILES = 4096
PREFIX = "package://"


class PackageError(ValueError):
    """A readable error that contains no workflow text, file paths or credentials."""


def safe_name(name):
    if not isinstance(name, str) or not name or len(name) > 1024:
        return False
    parts = name.split("/")
    return (not any(part in ("", ".", "..") for part in parts) and "\\" not in name and ":" not in name
            and all(ord(char) >= 32 and ord(char) != 127 for char in name))


def read_json(archive, info, limit):
    if info.file_size > limit:
        raise PackageError("项目的 JSON 文件过大，无法导入。")
    try:
        value = json.loads(archive.read(info).decode("utf-8-sig"), parse_constant=invalid_number)
    except (UnicodeError, json.JSONDecodeError, RecursionError):
        raise PackageError("项目中的 JSON 格式无效。") from None
    if not isinstance(value, dict):
        raise PackageError("项目 JSON 的顶层必须为对象。")
    return value


def invalid_number(_):
    raise PackageError("项目含有无法读取的数值。")


def file_index(archive):
    entries = archive.infolist()
    if len(entries) > MAX_FILES or sum(e.file_size for e in entries) > MAX_EXPANDED:
        raise PackageError("包内文件过多或解压后超过 512 MiB。")
    files = {}
    for entry in entries:
        name = entry.orig_filename[:-1] if entry.is_dir() else entry.orig_filename
        if not safe_name(name):
            raise PackageError("包内含有无效的文件路径。")
        if entry.is_dir():
            continue
        if name in files:
            raise PackageError("包中有同名文件，无法确定应使用的版本。")
        if entry.flag_bits & 1 or entry.compress_type not in (zipfile.ZIP_STORED, zipfile.ZIP_DEFLATED):
            raise PackageError("项目使用了加密或不受支持的压缩方式。")
        files[name] = entry
    return files


def asset_manifest(manifest):
    if manifest.get("packageFormat") == "xiaoyang-package" and manifest.get("packageVersion", 1) != 1:
        raise PackageError("此项目包的版本暂不支持。")
    items = manifest.get("assets", [])
    if not isinstance(items, list) or len(items) > MAX_FILES:
        raise PackageError("素材清单格式无效。")
    metadata = {}
    for item in items:
        if not isinstance(item, dict) or not safe_name(item.get("path")) or item["path"] in metadata:
            raise PackageError("素材清单含有无效或重复的文件路径。")
        metadata[item["path"]] = item
    return metadata


def media_type(path, item, content):
    declared = item.get("mimeType")
    if declared is None or declared == "application/octet-stream":
        declared = mimetypes.guess_type(path)[0]
    if not isinstance(declared, str):
        raise PackageError("无法识别包中某个素材的媒体类型。")
    mime = declared.strip().lower()
    mime = {"image/jpg": "image/jpeg", "audio/x-wav": "audio/wav"}.get(mime, mime)
    major, sep, subtype = mime.partition("/")
    if (major not in ("image", "audio", "video") or not sep or not subtype or len(subtype) > 80
            or any(not (c.isascii() and (c.isalnum() or c in ".+-")) for c in subtype)):
        raise PackageError("包中引用了非图片、音频或视频类型的素材。")
    signatures = {
        "image/png": content.startswith(b"\x89PNG\r\n\x1a\n"),
        "image/jpeg": content.startswith(b"\xff\xd8\xff"),
        "image/webp": content[:4] == b"RIFF" and content[8:12] == b"WEBP",
        "image/gif": content.startswith((b"GIF87a", b"GIF89a")),
    }
    if not content or not signatures.get(mime, True):
        raise PackageError("包中素材已损坏，或内容与标注的类型不一致。")
    return mime


def inspect_workflow(workflow):
    flow = workflow.get("flow", workflow)
    native = isinstance(flow, dict) and isinstance(flow.get("nodes"), list) and isinstance(flow.get("edges"), list)
    legacy = isinstance(workflow.get("nodes"), list) and isinstance(workflow.get("connections"), list)
    if not (native or legacy):
        raise PackageError("workflow.json 缺少可识别的画布节点和连线。")
    counts = {}
    external = local = visited = 0
    stack = [(workflow, 0)]
    while stack:
        value, depth = stack.pop()
        visited += 1
        if depth > 160 or visited > 1_000_000:
            raise PackageError("工作流层级过深或数据项过多。")
        if isinstance(value, (list, dict)):
            values = value.values() if isinstance(value, dict) else value
            if len(stack) + len(value) > 1_000_000:
                raise PackageError("工作流包含的数据项过多。")
            stack.extend((child, depth + 1) for child in values)
        elif isinstance(value, str):
            if value.startswith(PREFIX):
                if len(value) > 2048:
                    raise PackageError("素材引用的路径过长。")
                counts[value] = counts.get(value, 0) + 1
            elif value.startswith(("http://", "https://")):
                external += 1
            elif value.startswith(("blob:", "file:", "/__local-image-assets/")):
                local += 1
        elif isinstance(value, float) and not math.isfinite(value):
            invalid_number(value)
    return counts, external, local


def parse_xiaoyang(payload):
    if not payload or len(payload) > MAX_PACKAGE:
        raise PackageError("项目包须为 256 MiB 以内的 ZIP 文件。")
    try:
        with zipfile.ZipFile(io.BytesIO(payload)) as archive:
            files = file_index(archive)
            manifest = read_json(archive, files["manifest.json"], 4 * MIB) if "manifest.json" in files else {}
            workflow_path = manifest.get("workflow", "workflow.json")
            if not safe_name(workflow_path) or workflow_path not in files:
                raise PackageError("项目包里找不到 workflow.json，或清单指向的工作流不存在。")
            workflow = read_json(archive, files[workflow_path], MAX_WORKFLOW)
            metadata = asset_manifest(manifest)
            references, external, local = inspect_workflow(workflow)
            assets, cache, missing = {}, {}, []
            encoded_bytes = resolved = unresolved = 0
            for ref, count in references.items():
                path = ref[len(PREFIX):]
                if path not in files:
                    path = unquote(path)
                if not safe_name(path) or not path.startswith("assets/"):
                    raise PackageError("工作流含有无效的包内素材路径。")
                if path not in files:
                    missing.append(path)
                    unresolved += count
                    continue
                info = files[path]
                if not 0 < info.file_size <= MAX_ASSET:
                    raise PackageError("包内单个素材为空或超过 128 MiB。")
                item = metadata.get(path, {})
                if "size" in item and info.file_size != item["size"]:
                    raise PackageError("包内素材与清单中的大小不符。")
                encoded_bytes += 4 * ((info.file_size + 2) // 3)
                if encoded_bytes > MAX_RESPONSE_ASSETS:
                    raise PackageError("项目的内联媒体超过 320 MiB，暂无法在本机画布打开。")
                if path not in cache:
                    raw = archive.read(info)
                    mime = media_type(path, item, raw)
                    cache[path] = "data:" + mime + ";base64," + base64.b64encode(raw).decode("ascii")
                assets[ref] = cache[path]
                resolved += count
            report = {
                "assetFiles": sum(name.startswith("assets/") for name in files),
                "resolvedAssets": len(cache), "resolvedReferences": resolved,
                "unresolvedReferences": unresolved, "missingAssets": missing,
                "externalReferences": external, "localReferences": local,
            }
            return {"workflow": workflow, "assets": assets, "report": report}
    except PackageError:
        raise
    except (zipfile.BadZipFile, EOFError, RuntimeError, zlib.error, binascii.Error, OSError, ValueError):
        raise PackageError("项目包无法读取或校验失败，请使用完整的原始文件。") from None
