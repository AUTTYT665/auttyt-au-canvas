import argparse
import base64
import binascii
import errno
import ipaddress
import json
import mimetypes
import os
import shutil
import socket
import struct
import sys
import threading
import uuid
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from http.client import HTTPException
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.parse import urlsplit, urlunsplit
from urllib.request import HTTPRedirectHandler, ProxyHandler, Request, build_opener
from xiaoyang_package import MAX_PACKAGE, PackageError, parse_xiaoyang


ROOT = Path(__file__).resolve().parent
SKILL = ROOT / "skills" / "ecommerce-detail.skill.json"
FILES = {"/" + name: ROOT / name for name in (
    "index.html", "canvas.js", "canvas.css", "detail-flow.js", "detail-flow.css",
    "canvas-links.js", "canvas-node-types.js", "canvas-node-types.css", "node-menus.js", "node-menus.css",
    "image-node.js", "proof-node.js", "production-nodes.css", "image-node.css",
    "project-store.js", "project-home.js", "project-home.css",
    "project-convert.js", "project-media.js", "import-view.js", "import-view.css",
)}
FILES.update({"/": ROOT / "index.html", "/api/skill": SKILL})
TUTORIAL = ROOT / "examples" / "tutorial.xiaoyang"
IDENTITY = {"id": "peichuang-detail-canvas", "version": 4}
PACKAGE_SLOTS = threading.BoundedSemaphore(2)
MAX_REQUEST = 16 * 1024 * 1024
MAX_RESPONSE = 4 * 1024 * 1024
MAX_IMAGE_BYTES = 12 * 1024 * 1024
MAX_IMAGE_RESPONSE = 18 * 1024 * 1024
DEFAULT_PORT = 8766


class InputError(ValueError):
    """A validation error worded for the person using the canvas."""


class DoNotRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def loopback(hostname):
    if hostname == "localhost":
        return True
    try:
        return ipaddress.ip_address(hostname).is_loopback
    except ValueError:
        return False


def model_url(value, route):
    if not isinstance(value, str) or not value.strip():
        raise InputError("请填写模型服务地址。")
    value = value.strip()
    if any(char.isspace() or ord(char) < 32 for char in value):
        raise InputError("模型服务地址含有无效字符。")
    try:
        parsed = urlsplit(value)
        hostname = parsed.hostname
        port = parsed.port
    except ValueError:
        raise InputError("请检查模型服务地址和端口。") from None
    if not hostname or parsed.username is not None or parsed.password is not None or parsed.query or parsed.fragment:
        raise InputError("请填写不带账号、查询参数和片段的服务地址。")
    if port == 0 or not (parsed.scheme == "https" or parsed.scheme == "http" and loopback(hostname)):
        raise InputError("远程模型服务需使用 HTTPS，本机服务可以使用 HTTP。")
    path = parsed.path.rstrip("/") or "/v1"
    for suffix in ("/chat/completions", "/images/generations", "/images/edits"):
        if path.endswith(suffix):
            path = path[:-len(suffix)]
            break
    path += route
    return urlunsplit((parsed.scheme, parsed.netloc, path, "", "")), loopback(hostname)


def validate_messages(messages):
    if not isinstance(messages, list) or not 1 <= len(messages) <= 100:
        raise InputError("请求缺少有效的消息列表。")
    for message in messages:
        if not isinstance(message, dict) or message.get("role") not in ("system", "user", "assistant", "developer"):
            raise InputError("消息角色无效。")
        content = message.get("content")
        if isinstance(content, str):
            continue
        if not isinstance(content, list) or not content:
            raise InputError("消息内容需要是文字或图文列表。")
        for part in content:
            if isinstance(part, dict) and part.get("type") == "text" and isinstance(part.get("text"), str):
                continue
            image = part.get("image_url") if isinstance(part, dict) and part.get("type") == "image_url" else None
            if not isinstance(image, dict) or not isinstance(image.get("url"), str) or not image["url"]:
                raise InputError("图文消息中的图片或文字格式无效。")


def model_settings(data, route):
    if not isinstance(data, dict):
        raise InputError("请求应为 JSON 对象。")
    url, local = model_url(data.get("baseUrl"), route)
    model = data.get("model")
    api_key = data.get("apiKey", "")
    if not isinstance(model, str) or not model.strip():
        raise InputError("请填写模型名称。")
    if not isinstance(api_key, str) or any(not 32 <= ord(c) < 127 for c in api_key):
        raise InputError("请检查 API Key 的格式。")
    return url, local, model.strip(), api_key.strip()


def call_service(url, local, api_key, body, mime, timeout, limit):
    headers = {"Content-Type": mime, "Accept": "application/json"}
    if api_key:
        headers["Authorization"] = "Bearer " + api_key
    opener = build_opener(ProxyHandler({}), DoNotRedirect()) if local else build_opener(DoNotRedirect())
    request = Request(url, data=body, headers=headers, method="POST")
    try:
        with opener.open(request, timeout=timeout) as upstream:
            raw = upstream.read(limit + 1)
    except HTTPError as error:
        status = error.code
        error.close()
        details = {
            400: "请检查模型是否支持当前输入和参数。",
            401: "请检查 API Key。", 403: "请检查账号的模型权限。",
            404: "请检查服务地址和模型名称。", 429: "请求过于频繁或额度不足。",
        }
        return 502, {"error": f"模型服务返回 HTTP {status}。{details.get(status, '请检查服务配置或稍后重试。')}"}
    except (TimeoutError, socket.timeout):
        return 504, {"error": "模型服务响应超时。任务可能已经受理，请先核实运行记录。"}
    except (URLError, OSError, UnicodeError, HTTPException):
        return 502, {"error": "连接模型服务失败，请检查服务地址、网络与 HTTPS 证书。"}
    if len(raw) > limit:
        return 502, {"error": "模型返回内容过大，请减少文本或图片的输出大小。"}
    try:
        return 200, json.loads(raw)
    except (ValueError, RecursionError):
        return 502, {"error": "模型服务未返回有效 JSON。"}


def run_model(data):
    url, local, model, api_key = model_settings(data, "/chat/completions")
    messages = data.get("messages")
    validate_messages(messages)
    body = json.dumps({"model": model, "messages": messages, "stream": False}, ensure_ascii=False).encode()
    status, response = call_service(url, local, api_key, body, "application/json", 120, MAX_RESPONSE)
    if status != 200:
        return status, response
    try:
        result = response["choices"][0]["message"]["content"]
        if isinstance(result, list):
            result = "\n".join(part["text"] for part in result if isinstance(part, dict) and isinstance(part.get("text"), str))
        if not isinstance(result, str) or not result.strip():
            raise ValueError()
    except (ValueError, IndexError, KeyError, TypeError):
        return 502, {"error": "模型服务未返回可用的文本，请检查模型兼容性。"}
    return 200, {"text": result}


def list_models(data):
    if not isinstance(data, dict):
        raise InputError("请求应为 JSON 对象。")
    url, local = model_url(data.get("baseUrl"), "/models")
    api_key = data.get("apiKey", "")
    if not isinstance(api_key, str) or any(not 32 <= ord(c) < 127 for c in api_key):
        raise InputError("请检查 API Key 的格式。")
    headers = {"Accept": "application/json"}
    if api_key.strip():
        headers["Authorization"] = "Bearer " + api_key.strip()
    opener = build_opener(ProxyHandler({}), DoNotRedirect()) if local else build_opener(DoNotRedirect())
    try:
        with opener.open(Request(url, headers=headers), timeout=20) as upstream:
            raw = upstream.read(2 * 1024 * 1024 + 1)
    except HTTPError as error:
        details = {401: "请检查 API Key。", 403: "账号没有读取模型列表的权限。", 404: "服务地址未提供模型列表接口。"}
        return 502, {"error": f"模型服务返回 HTTP {error.code}。{details.get(error.code, '请检查服务配置。')}"}
    except (TimeoutError, socket.timeout):
        return 504, {"error": "获取模型列表超时。"}
    except (URLError, OSError, UnicodeError, HTTPException):
        return 502, {"error": "连接模型服务失败，请检查服务地址、网络与 HTTPS 证书。"}
    if len(raw) > 2 * 1024 * 1024:
        return 502, {"error": "模型列表响应过大。"}
    try:
        payload = json.loads(raw)
        rows = payload.get("data") if isinstance(payload, dict) else None
        models = sorted({item["id"].strip() for item in rows if isinstance(item, dict) and isinstance(item.get("id"), str) and item["id"].strip()}) if isinstance(rows, list) else []
    except (ValueError, TypeError, RecursionError):
        models = []
    if not models:
        return 502, {"error": "服务未返回 OpenAI 兼容的模型列表。"}
    return 200, {"models": models}


def image_header(raw):
    """Read the declared raster dimensions without decompressing untrusted pixels."""
    if (raw.startswith(b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR") and len(raw) >= 57
            and raw.endswith(b"\x00\x00\x00\x00IEND\xaeB\x60\x82")):
        pos, has_pixels = 8, False
        while pos + 12 <= len(raw):
            length = int.from_bytes(raw[pos:pos + 4], "big")
            end = pos + 8 + length
            if end + 4 > len(raw) or binascii.crc32(raw[pos + 4:end]) != int.from_bytes(raw[end:end + 4], "big"):
                break
            has_pixels |= raw[pos + 4:pos + 8] == b"IDAT" and length > 0
            pos = end + 4
        if has_pixels and pos == len(raw):
            return ("image/png", *struct.unpack_from(">II", raw, 16))
    if raw.startswith(b"\xff\xd8") and raw.endswith(b"\xff\xd9"):
        pos = 2
        while pos + 4 <= len(raw) and raw[pos] == 255:
            pos += 1
            marker = raw[pos]
            if marker == 255:  # Padding between segments.
                continue
            pos += 1
            length = int.from_bytes(raw[pos:pos + 2], "big")
            if length < 2 or pos + length > len(raw) or marker == 0xDA:
                break
            if marker in (0xC0, 0xC1, 0xC2, 0xC3, 0xC5, 0xC6, 0xC7, 0xC9, 0xCA, 0xCB, 0xCD, 0xCE, 0xCF):
                if length >= 8 and b"\xff\xda" in raw[pos + length:]:
                    height, width = struct.unpack_from(">HH", raw, pos + 3)
                    return "image/jpeg", width, height
                break
            pos += length
    if (len(raw) >= 30 and raw[:4] == b"RIFF" and raw[8:12] == b"WEBP"
            and int.from_bytes(raw[4:8], "little") + 8 == len(raw)):
        pos = 12
        while pos + 8 <= len(raw):
            kind = raw[pos:pos + 4]
            size = int.from_bytes(raw[pos + 4:pos + 8], "little")
            data = pos + 8
            if data + size > len(raw):
                break
            if kind == b"VP8X" and size == 10:
                width = 1 + int.from_bytes(raw[data + 4:data + 7], "little")
                height = 1 + int.from_bytes(raw[data + 7:data + 10], "little")
                check_dimensions(width, height)
                if raw[data] & 2:
                    raise InputError("WebP 动图暂不支持，请选择静态画面。")
            if kind == b"VP8 " and size >= 10 and raw[data + 3:data + 6] == b"\x9d\x01\x2a":
                width, height = struct.unpack_from("<HH", raw, data + 6)
                return "image/webp", width & 0x3fff, height & 0x3fff
            if kind == b"VP8L" and size > 5 and raw[data] == 0x2f:
                bits = int.from_bytes(raw[data + 1:data + 5], "little")
                return "image/webp", (bits & 0x3fff) + 1, ((bits >> 14) & 0x3fff) + 1
            pos = data + size + size % 2
    raise InputError("需要 PNG、JPEG 或静态 WebP 图片。")


def check_dimensions(width, height):
    if not (0 < width <= 8192 and 0 < height <= 8192 and width * height <= 32_000_000):
        raise InputError("图片尺寸无效或过大，最长边应在 8192 像素以内且总像素不超过 3200 万。")


def decode_image(value, reference=False):
    if not isinstance(value, str) or not value:
        raise InputError("图片缺少 Base64 数据。")
    declared = None
    if value.startswith("data:"):
        header, separator, value = value.partition(",")
        if not separator or header not in ("data:image/png;base64", "data:image/jpeg;base64",
                                            "data:image/jpg;base64", "data:image/webp;base64"):
            raise InputError("图片格式不受支持。")
        declared = header[5:-7].replace("image/jpg", "image/jpeg")
    elif reference:
        raise InputError("参考图需要是本地图片的 data URL。")
    if len(value) > 4 * ((MAX_IMAGE_BYTES + 2) // 3):
        raise InputError("单张图片超过 12 MB。")
    try:
        raw = base64.b64decode(value, validate=True)
    except (ValueError, binascii.Error):
        raise InputError("图片的 Base64 数据无效。") from None
    mime, width, height = image_header(raw)
    if declared and declared != mime:
        raise InputError("图片内容与声明的格式不一致。")
    check_dimensions(width, height)
    return raw, mime


def edit_form(fields, images):
    boundary = "canvas-" + uuid.uuid4().hex
    delimiter = ("--" + boundary + "\r\n").encode()
    chunks = []
    for name, value in fields.items():
        chunks += [delimiter, f'Content-Disposition: form-data; name="{name}"\r\n\r\n'.encode(),
                   value.encode(), b"\r\n"]
    field = "image" if len(images) == 1 else "image[]"
    for index, image in enumerate(images, start=1):
        raw, mime = decode_image(image, reference=True)
        extension = mime.split("/")[1]
        title = f'Content-Disposition: form-data; name="{field}"; filename="reference-{index}.{extension}"\r\n'
        chunks += [delimiter, title.encode(), f"Content-Type: {mime}\r\n\r\n".encode(), raw, b"\r\n"]
    chunks.append(("--" + boundary + "--\r\n").encode())
    return b"".join(chunks), "multipart/form-data; boundary=" + boundary


def run_image(data):
    if not isinstance(data, dict):
        raise InputError("请求应为 JSON 对象。")
    images = data.get("images", [])
    if not isinstance(images, list) or len(images) > 16:
        raise InputError("最多可以连接 16 张参考图。")
    route = "/images/edits" if images else "/images/generations"
    url, local, model, api_key = model_settings(data, route)
    prompt = data.get("prompt")
    if not isinstance(prompt, str) or not prompt.strip():
        raise InputError("请填写生图提示词。")
    size = data.get("size", "auto")
    if size not in ("auto", "1024x1536", "1024x1024", "1536x1024"):
        raise InputError("请使用自动、1024×1536、1024×1024 或 1536×1024 的尺寸。")
    fields = {"model": model, "prompt": prompt.strip(), "size": size}
    if model.lower().startswith("dall-e-"):
        fields["response_format"] = "b64_json"
        if size == "auto":
            del fields["size"]
    if images:
        body, mime = edit_form(fields, images)
    else:
        body, mime = json.dumps(fields, ensure_ascii=False).encode(), "application/json"
    status, response = call_service(url, local, api_key, body, mime, 240, MAX_IMAGE_RESPONSE)
    if status != 200:
        return status, response
    rows = response.get("data") if isinstance(response, dict) else None
    if not isinstance(rows, list) or not rows or not isinstance(rows[0], dict):
        return 502, {"error": "图像服务未返回图片，请检查模型和服务的 Images API 兼容性。"}
    item = rows[0]
    if not item.get("b64_json") and item.get("url"):
        return 502, {"error": "图像服务只返回了临时链接。请先在服务后台查看本次结果，并配置返回 b64_json 图片数据。"}
    try:
        raw, mime = decode_image(item.get("b64_json"))
    except InputError as error:
        return 502, {"error": "图像服务返回了无效图片。" + str(error)}
    return 200, {"image": f"data:{mime};base64," + base64.b64encode(raw).decode("ascii")}


class CanvasHandler(BaseHTTPRequestHandler):
    timeout = 30

    def log_message(self, *args):
        pass

    def begin_response(self, status, mime, length=None):
        self.send_response(status)
        self.send_header("Content-Type", mime)
        if length is None:
            self.close_connection = True
            self.send_header("Connection", "close")
        else:
            self.send_header("Content-Length", str(length))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("X-Frame-Options", "DENY")
        self.send_header("Referrer-Policy", "no-referrer")
        self.end_headers()

    def respond(self, status, content, mime):
        self.begin_response(status, mime, len(content))
        if self.command != "HEAD":
            try:
                self.wfile.write(content)
            except (BrokenPipeError, ConnectionResetError):
                pass

    def send_json(self, status, data):
        self.respond(status, json.dumps(data, ensure_ascii=False).encode(), "application/json; charset=utf-8")

    def local_request(self, require_origin=False):
        port = self.server.server_port
        host = self.headers.get("Host", "")
        origin = self.headers.get("Origin")
        if host not in (f"127.0.0.1:{port}", f"localhost:{port}"):
            self.send_json(403, {"error": "请通过本机地址访问画布。"})
            return False
        if (require_origin or origin is not None) and origin != f"http://{host}":
            self.send_json(403, {"error": "仅允许来自本机画布页面的请求。"})
            return False
        return True

    def do_GET(self):
        if not self.local_request():
            return
        route = self.path.partition("?")[0]
        if route == "/api/health":
            disk = getattr(self.server, "desktop_store", None)
            return self.send_json(200, {**IDENTITY, "desktopStore": True} if disk else IDENTITY)
        if route == "/examples/tutorial.xiaoyang":
            try:
                stream = TUTORIAL.open("rb")
            except OSError:
                return self.send_json(404, {"error": "未找到本机教程原包。"})
            with stream:
                self.begin_response(200, "application/octet-stream", os.fstat(stream.fileno()).st_size)
                if self.command != "HEAD":
                    try:
                        shutil.copyfileobj(stream, self.wfile, 128 * 1024)
                    except (BrokenPipeError, ConnectionResetError, TimeoutError):
                        pass
            return
        target = FILES.get(route)
        if target is None or not target.is_file():
            return self.send_json(404, {"error": "未找到文件。"})
        mime = mimetypes.guess_type(target.name)[0] or "application/octet-stream"
        self.respond(200, target.read_bytes(), mime + "; charset=utf-8")

    do_HEAD = do_GET

    def import_package(self, length):
        if not PACKAGE_SLOTS.acquire(blocking=False):
            return self.send_json(429, {"error": "本机正在处理其他项目，请稍后再导入。"})
        try:
            raw = self.rfile.read(length)
            if len(raw) != length:
                return self.send_json(400, {"error": "项目文件接收不完整。"})
            try:
                parsed = parse_xiaoyang(raw)
            except PackageError as error:
                return self.send_json(400, {"error": str(error)})
            del raw
            self.begin_response(200, "application/json; charset=utf-8")
            encoder = json.JSONEncoder(ensure_ascii=True, allow_nan=False, separators=(",", ":"))
            buffer = bytearray()
            for chunk in encoder.iterencode(parsed):
                encoded = chunk.encode("ascii")
                if len(buffer) + len(encoded) > 128 * 1024:
                    self.wfile.write(buffer)
                    buffer.clear()
                if len(encoded) > 128 * 1024:
                    self.wfile.write(encoded)
                else:
                    buffer.extend(encoded)
            if buffer:
                self.wfile.write(buffer)
        except (BrokenPipeError, ConnectionResetError, TimeoutError):
            self.close_connection = True
        finally:
            PACKAGE_SLOTS.release()

    def do_POST(self):
        if not self.local_request(require_origin=True):
            return
        is_package = self.path == "/api/import-project"
        disk = getattr(self.server, "desktop_store", None) if self.path == "/api/desktop/store" else None
        if not is_package and not disk and self.path not in ("/api/run", "/api/image", "/api/models"):
            return self.send_json(404, {"error": "未找到接口。"})
        content_type = self.headers.get_content_type()
        if is_package and content_type not in ("application/octet-stream", "application/zip", "application/vnd.xiaoyang.package+zip"):
            return self.send_json(415, {"error": "请直接发送 .xiaoyang 项目文件。"})
        if not is_package and content_type != "application/json":
            return self.send_json(415, {"error": "请使用 JSON 请求。"})
        try:
            length = int(self.headers.get("Content-Length", ""))
        except ValueError:
            return self.send_json(411, {"error": "请求缺少有效的内容长度。"})
        if is_package:
            if not 0 < length <= MAX_PACKAGE:
                return self.send_json(413, {"error": "项目包须为 256 MiB 以内的文件。"})
            return self.import_package(length)
        limit = 384 * 1024 * 1024 if disk else MAX_REQUEST
        if not 0 < length <= limit:
            return self.send_json(413, {"error": "单次项目读写超过 384 MiB。" if disk else "请求大小应在 16 MB 以内，请缩小参考图。"})
        try:
            data = json.loads(self.rfile.read(length))
        except (ValueError, UnicodeError, RecursionError):
            return self.send_json(400, {"error": "请求的 JSON 格式无效。"})
        if disk:
            from desktop_store import StoreError
            try:
                return self.send_json(200, disk.handle(data))
            except StoreError as error:
                return self.send_json(error.status, {"error": str(error), "code": error.code})
            except OSError:
                return self.send_json(500, {"error": "项目文件读写失败，请检查项目库权限和磁盘剩余空间。"})
        try:
            if self.path == "/api/models":
                status, payload = list_models(data)
            else:
                status, payload = run_image(data) if self.path == "/api/image" else run_model(data)
        except InputError as error:
            return self.send_json(400, {"error": str(error)})
        except (ValueError, TypeError):
            return self.send_json(400, {"error": "模型配置或消息格式无效，请检查服务地址、模型名称及输入。"})
        self.send_json(status, payload)


def already_running(port):
    if not port:
        return False
    opener = build_opener(ProxyHandler({}), DoNotRedirect())
    try:
        with opener.open(f"http://127.0.0.1:{port}/api/health", timeout=0.3) as response:
            return json.loads(response.read(512)) == IDENTITY
    except (OSError, ValueError, HTTPException):
        return False


def main():
    parser = argparse.ArgumentParser(description="启动本机 AU画布")
    parser.add_argument("--open", action="store_true", help="在默认浏览器中打开画布")
    parser.add_argument("--port", type=int, help="只使用指定的本机端口")
    parser.add_argument("--library", type=Path, help="使用指定的本机项目库文件夹")
    parser.add_argument("--parent-pipe", action="store_true", help=argparse.SUPPRESS)
    args = parser.parse_args()
    if args.port is not None and not 0 <= args.port <= 65535:
        parser.error("端口须为 0–65535")
    ports = [args.port] if args.port is not None else ([18766, 0] if args.library else list(range(DEFAULT_PORT, DEFAULT_PORT + 12)))
    for port in ports:
        if not args.library and already_running(port):
            url = f"http://127.0.0.1:{port}/"
            print(f"AU画布已在运行  {url}", flush=True)
            if args.open:
                webbrowser.open(url)
            return
    for port in ports:
        try:
            server = ThreadingHTTPServer(("127.0.0.1", port), CanvasHandler)
            break
        except OSError as error:
            if error.errno != errno.EADDRINUSE:
                raise
    else:
        sys.exit("可用端口均已被占用，请使用 python3 server.py --port 指定其他端口。")
    with server:
        url = f"http://127.0.0.1:{server.server_port}/"
        if args.library:
            from desktop_store import DesktopStore
            server.desktop_store = DesktopStore(args.library.expanduser())
        if args.parent_pipe:
            def watch_parent():
                sys.stdin.buffer.read()
                server.shutdown()

            threading.Thread(target=watch_parent, daemon=True).start()
            print(json.dumps({"port": server.server_port}), flush=True)
        else:
            print(f"AU画布  {url}\n保留此窗口以使用画布，按 Control-C 退出。", flush=True)
        if args.open:
            webbrowser.open(url)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == "__main__":
    main()
