#!/usr/bin/env python3
"""Checks that the themes, the code and the documentation agree with theme.schema.json.

    pip install jsonschema
    modules/themes/check.py                 checks everything in this repository
    modules/themes/check.py path/to/theme   checks one theme
"""
import filecmp
import json
import re
import sys
from pathlib import Path

import jsonschema

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent
RULES = json.loads((HERE / "theme.schema.json").read_text())
problems = []


def read_theme(folder):
    # Notes that begin with // and a comma after the last value are allowed, as on the server.
    text = (folder / "theme.json").read_text(encoding="utf-8")
    text = re.sub(r'("(?:\\.|[^"\\])*")|//[^\n]*', lambda m: m[1] or "", text)
    text = re.sub(r'("(?:\\.|[^"\\])*")|,(?=\s*[}\]])', lambda m: m[1] or "", text)
    return json.loads(text)


def check_theme(folder):
    theme = read_theme(folder)
    for e in jsonschema.Draft7Validator(RULES).iter_errors(theme):
        problems.append(f"{folder.name}: {'.'.join(map(str, e.path)) or 'theme.json'}: {e.message}")

    def files(node):
        if isinstance(node, dict):
            for value in node.values():
                files(value)
        elif isinstance(node, list):
            for value in node:
                files(value)
        elif isinstance(node, str) and "://" not in node and re.search(r"\.(svg|png|jpe?g|webp|gif|avif|webm|mp4|ogg|mp3|wav|woff2?|ttf|otf|css)$", node, re.I):
            if not (folder / node).is_file():
                problems.append(f"{folder.name}: there is no file {node}")

    files(theme)


def rule(path):
    node = RULES
    for key in path.split("."):
        node = node["properties"][key]
        if "$ref" in node:
            node = RULES["definitions"][node["$ref"].split("/")[-1]]
    return node


def same(what, found, expected):
    found, expected = sorted(set(map(str, found))), sorted(map(str, expected))
    if found != expected:
        problems.append(f"{what}: the code has {found}, theme.schema.json has {expected}")


def script(name):
    return (ROOT / "skin" / name).read_text(encoding="utf-8")


def listed(text, name):
    """The words in a list such as const SHAPES = ['a', 'b']."""
    return re.findall(r"'([^']+)'", re.search(rf"\b{name} = \[(.*?)\]", text, re.S)[1])


def keys(text, start):
    """The names in a group such as const PLAIN = { a: ..., b: ... } that is spread over several lines."""
    block = re.search(rf"\b{start} = {{\n(.*?)\n\s*}};", text, re.S)[1]
    indent = re.match(r"\s*", block)[0]
    return re.findall(rf"^{indent}(\w+):", block, re.M)


def check_code():
    theme = (HERE / "loader/02-theme.js").read_text(encoding="utf-8")
    sounds, memory, options = (script(n) for n in ("sounds.js", "app/15-memory.js", "app/03-options.js"))
    for name, path in {
        "SHAPES": "posters.shape",
        "HOVERS": "posters.hover",
        "CORNERS": "corners",
        "TRAILS": "pointer.trail",
        "CLICKS": "pointer.click",
        "LOADERS": "loading.move",
    }.items():
        same(name, listed(theme, name), rule(path)["enum"])
    same("VIEWS", listed(options, "VIEWS"), rule("settings.view")["enum"])
    same("ICONS", keys(script("app/01-icons.js"), "ICONS"), RULES["properties"]["icons"]["propertyNames"]["enum"])
    same("sounds", keys(sounds, "PLAIN") + listed(sounds, "EXTRA") + ["voice"], rule("sounds")["properties"])
    same("settings", re.findall(r"\bs\.(\w+)", re.search(r"function preset.*?\n}", theme, re.S)[0]), rule("settings")["properties"])
    room = int(re.search(r"const ROOM = (\d+)", memory)[1])
    same("clutter", range(room + 1), rule("settings.clutter")["enum"])
    subjects = (ROOT / "plugin/Daily/DailySources.cs").read_text(encoding="utf-8")
    same("picture of the day", re.findall(r'^\s+new\("(\w+)", "', subjects, re.M), rule("settings.pictureOfTheDay")["items"]["enum"])


def check_docs():
    text = "".join((HERE / n).read_text(encoding="utf-8") for n in ("README.md", "reference.md"))
    code = set(re.findall(r"[\w$#-]+", " ".join(re.findall(r"`([^`\n]+)`", text) + re.findall(r"```.*?```", text, re.S))))

    def names(node):
        for key, value in node.get("properties", {}).items():
            yield key
            yield from names(value)
        if isinstance(node.get("items"), dict):
            yield from names(node["items"])
        for value in node.get("anyOf", []):
            yield from names(value)
        yield from (v for v in node.get("enum", []) + node.get("propertyNames", {}).get("enum", []) if isinstance(v, str))

    every = set(names(RULES)).union(*(names(d) for d in RULES["definitions"].values())) - {"$schema"}
    for name in sorted(every - code):
        problems.append(f"documentation: {name} is not in README.md or reference.md")


def check_example():
    ours, copy = HERE / "official/deep-space", HERE / "examples/deep-space"
    names = {str(p.relative_to(d)) for d in (ours, copy) for p in d.rglob("*") if p.is_file()}
    _, changed, missing = filecmp.cmpfiles(ours, copy, sorted(names), shallow=False)
    for name in changed + missing:
        problems.append(f"examples/deep-space: {name} differs from official/deep-space")


if len(sys.argv) > 1:
    check_theme(Path(sys.argv[1]).resolve())
else:
    for main in sorted([*HERE.glob("official/*/theme.json"), HERE / "starter/theme.json"]):
        check_theme(main.parent)
    check_code()
    check_docs()
    check_example()

print("\n".join(problems) or "Everything agrees.")
sys.exit(1 if problems else 0)
