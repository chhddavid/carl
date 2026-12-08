"""Trusted filesystem operations invoked by the Worker."""

import base64
import codecs
import json
import os
from pathlib import Path
import pwd
import stat
import subprocess
import sys

CHECKOUT = Path("/workspace/repo")
MAX_FILES = 200
MAX_BYTES = 5_000_000
LFS_HEADER = b"version https://git-lfs.github.com/spec/v1"
ARTIFACT_EXCLUDES = (
    "node_modules/", "__pycache__/", "*.pyc", ".pytest_cache/", "coverage/",
    "dist/", "build/", ".venv/", ".next/", ".turbo/",
)


class InvalidCheckout(ValueError):
    pass


def resolve(path):
    result = subprocess.check_output(["realpath", "-mz", "--", path])
    return Path(os.fsdecode(result[:-1]))


def confined(path, *, follow=True):
    parts = path.split("/")
    if not path or path.startswith("/") or any(part.lower() in ("..", ".git") for part in parts):
        raise InvalidCheckout("Choose a path inside the checkout, outside .git.")
    target = CHECKOUT / path
    if not follow and path == ".":
        raise InvalidCheckout("Choose a file inside the checkout.")
    resolved = resolve(target if follow else target.parent)
    if not resolved.is_relative_to(CHECKOUT) or ".git" in resolved.relative_to(CHECKOUT).parts:
        raise InvalidCheckout("The path resolves outside the editable checkout.")
    return resolved if follow else resolved / target.name


def prepare():
    carl = pwd.getpwnam("carl")
    for root, dirs, files in os.walk(CHECKOUT):
        if Path(root) == CHECKOUT:
            dirs.remove(".git")
        for name in dirs + files:
            os.chown(Path(root) / name, carl.pw_uid, carl.pw_gid, follow_symlinks=False)
    CHECKOUT.chmod(0o1777)


def git_output(*argv):
    return subprocess.check_output(["git", *argv], cwd=CHECKOUT)


def git_paths(*argv):
    return git_output(*argv).decode("utf-8").split("\0")[:-1]


def changes(base):
    diff = git_paths("diff", "--no-ext-diff", "--no-textconv", "--no-renames",
                     "--ignore-submodules=none", "--name-status", "-z", base, "--")
    paths = {path: status for status, path in zip(diff[::2], diff[1::2], strict=True)}
    list_untracked = ("ls-files", "--others", "--exclude-standard", "-z")
    untracked = git_paths(*list_untracked, *(f"--exclude={pattern}" for pattern in ARTIFACT_EXCLUDES))
    for path in untracked:
        paths.setdefault(path, "A")
    if len(paths) > MAX_FILES:
        raise InvalidCheckout("The change exceeds 200 files.")

    submodules = {
        entry.split("\t", 1)[1] for entry in git_paths("ls-files", "--stage", "-z")
        if entry.startswith("160000 ")
    }
    remaining = MAX_BYTES
    files = []
    for name, status in paths.items():
        if name in submodules or name.endswith("/"):
            raise InvalidCheckout("Carl cannot publish changes to Git submodules.")
        if status == "D":
            files.append({"path": name, "status": "deleted"})
            continue
        path = confined(name, follow=False)
        permissions = path.lstat().st_mode
        if stat.S_ISLNK(permissions):
            confined(name)
            mode = "120000"
            data = os.fsencode(os.readlink(path))
        elif stat.S_ISREG(permissions):
            mode = "100755" if permissions & stat.S_IXUSR else "100644"
            with path.open("rb") as file:
                data = file.read(remaining + 1)
        else:
            raise InvalidCheckout("Carl can publish only regular files and symlinks.")
        remaining -= len(data)
        if remaining < 0:
            raise InvalidCheckout("The change exceeds 5 MB.")
        if data.startswith(LFS_HEADER):
            raise InvalidCheckout("Carl cannot publish Git LFS pointers.")
        files.append({
            "path": name,
            "status": "changed",
            "mode": mode,
            "content": base64.b64encode(data).decode("ascii"),
        })
    print(json.dumps(files, ensure_ascii=False))


def regular_file(name):
    path = confined(name)
    if not path.is_file():
        raise InvalidCheckout("Choose an existing regular file.")
    return path


def read_file(name):
    path = regular_file(name)
    with path.open("rb") as file:
        data = file.read(512 * 1024 + 1)
    if len(data) > 512 * 1024:
        raise InvalidCheckout("The file exceeds the 512 KiB text editor limit.")
    sys.stdout.buffer.write(data.decode("utf-8").encode("utf-8"))


def read_prefix(name, limit):
    size = int(limit)
    with regular_file(name).open("rb") as file:
        data = file.read(size + 1)
    decoder = codecs.getincrementaldecoder("utf-8")()
    text = decoder.decode(data[:size], final=len(data) <= size)
    sys.stdout.buffer.write(text.encode("utf-8"))


def read_lines(name, offset, limit):
    start = int(offset)
    end = start + int(limit) if limit else float("inf")
    content = bytearray()
    byte_limit = 16 * 1024
    lines = 0
    previous = b""
    truncated = False
    with regular_file(name).open("rb") as file:
        while chunk := file.readline(64 * 1024):
            if start <= lines < end:
                remaining = byte_limit - len(content)
                content.extend(chunk[:remaining])
                truncated |= len(chunk) > remaining
            lines += chunk.endswith(b"\n")
            previous = chunk
    lines += bool(previous) and not previous.endswith(b"\n")
    decoder = codecs.getincrementaldecoder("utf-8")()
    print(json.dumps({
        "content": decoder.decode(content, final=not truncated),
        "totalLines": lines,
        "truncated": truncated,
    }))


def write_file(name):
    path = confined(name)
    if path.exists() and not path.is_file():
        raise InvalidCheckout("Choose a regular file.")
    data = sys.stdin.buffer.read(512 * 1024 + 1)
    if len(data) > 512 * 1024:
        raise InvalidCheckout("The content exceeds the 512 KiB text editor limit.")
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(data)


def main(action, *args):
    if action == "run":
        cwd, command = args
        os.chdir(confined(cwd))
        os.execv("/bin/sh", ["sh", "-c", command])
    if action == "prepare":
        prepare()
    elif action == "changes":
        changes(*args)
    elif action == "read":
        read_file(*args)
    elif action == "read-prefix":
        read_prefix(*args)
    elif action == "read-lines":
        read_lines(*args)
    elif action == "write":
        write_file(*args)


if __name__ == "__main__":
    try:
        main(*sys.argv[1:])
    except InvalidCheckout as error:
        sys.stderr.write(f"CARL_VALIDATION: {error}\n")
        sys.exit(2)
    except (OSError, UnicodeError, subprocess.CalledProcessError):
        sys.stderr.write("CARL_VALIDATION: Could not read or write the requested checkout path.\n")
        sys.exit(2)
