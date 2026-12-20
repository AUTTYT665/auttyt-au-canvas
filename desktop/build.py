"""Build the local Apple Silicon .app with a relocatable standalone CPython runtime."""
import os
from pathlib import Path
import plistlib
import shutil
import subprocess
import sys
import tempfile

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from server import FILES, SKILL, TUTORIAL


def build_icon(source, destination):
    with tempfile.TemporaryDirectory() as tmp:
        iconset = Path(tmp) / "AUCanvas.iconset"
        iconset.mkdir()
        for points in (16, 32, 128, 256, 512):
            for scale, suffix in ((1, ""), (2, "@2x")):
                pixels = str(points * scale)
                image = iconset / f"icon_{points}x{points}{suffix}.png"
                subprocess.run(["sips", "-z", pixels, pixels, str(source), "--out", str(image)],
                               stdout=subprocess.DEVNULL, check=True)
        subprocess.run(["iconutil", "-c", "icns", str(iconset), "-o", str(destination)], check=True)


def build(output, runtime):
    contents = output / "Contents"
    executable = contents / "MacOS" / "AUCanvas"
    resources = contents / "Resources"
    web = resources / "canvas"
    output.mkdir(parents=True, exist_ok=False)
    executable.parent.mkdir(parents=True)
    web.mkdir(parents=True)
    python_home = resources / "python"
    python = python_home / "bin" / "python3"
    python.parent.mkdir(parents=True)
    shutil.copyfile(runtime / "bin" / "python3", python)
    python.chmod(0o755)
    stdlib, = (runtime / "lib").glob("python3.*")
    shutil.copytree(stdlib, python_home / "lib" / stdlib.name,
                    ignore=shutil.ignore_patterns("__pycache__", "*.pyc", "site-packages", "ensurepip", "idlelib",
                                                  "tkinter", "turtledemo", "config-*-darwin", "lib-dynload"))
    (python_home / "lib" / stdlib.name / "lib-dynload").mkdir()
    subprocess.run([str(python), "-EBs", "-c", "import encodings,ssl,hashlib,sqlite3,zipfile,socket,zlib,fcntl"], check=True)
    sources = {*FILES.values(), SKILL, *(ROOT / name for name in ("server.py", "desktop_store.py", "xiaoyang_package.py"))}
    if TUTORIAL.is_file():
        sources.add(TUTORIAL)
    for source in sources:
        dest = web / source.relative_to(ROOT)
        dest.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(source, dest)
    plist = {
        "CFBundleIdentifier": "com.auttyt.aucanvas", "CFBundleDisplayName": "AU画布",
        "CFBundleName": "AU画布", "CFBundleExecutable": "AUCanvas", "CFBundlePackageType": "APPL",
        "CFBundleShortVersionString": "1.0", "CFBundleVersion": "2", "CFBundleIconFile": "AUCanvas",
        "CFBundleDevelopmentRegion": "zh_CN", "CFBundleLocalizations": ["zh_CN"],
        "LSMinimumSystemVersion": "14.0", "NSHighResolutionCapable": True,
        "NSDocumentsFolderUsageDescription": "AU画布在文稿中的 AU画布/项目库 文件夹保存你的项目和素材。",
        "NSAppTransportSecurity": {"NSAllowsLocalNetworking": True},
    }
    with (contents / "Info.plist").open("wb") as stream:
        plistlib.dump(plist, stream)
    subprocess.run(["xcrun", "swiftc", "-swift-version", "5", "-O", "-target", "arm64-apple-macos14.0",
                    str(ROOT / "desktop/main.swift"), "-o", str(executable)], check=True)
    build_icon(ROOT / "desktop/AUCanvas.png", resources / "AUCanvas.icns")
    subprocess.run(["codesign", "--force", "--sign", "-", "--identifier", "com.auttyt.aucanvas.python", str(python)], check=True)
    subprocess.run(["codesign", "--force", "--sign", "-", str(output)], check=True)
    subprocess.run(["codesign", "--verify", "--deep", "--strict", str(output)], check=True)


if __name__ == "__main__":
    runtime = os.environ.get("AU_PYTHON_RUNTIME", "~/.local/share/uv/python/cpython-3.12-macos-aarch64-none")
    build(Path(sys.argv[1]).resolve(), Path(runtime).expanduser().resolve())
