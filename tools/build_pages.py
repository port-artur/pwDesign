"""Export the public design preview for a GitHub Pages project site."""

import argparse
import re
import shutil
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
WEB_FILES = (
    "index.html", "theme.css", "atlas.css", "night.css", "access.css",
    "account.js", "atlas.js", "access.js", "atlas/index.html",
    "join/index.html", "join/entry.js", "join/join.js", "join/join.css", "join/atlas-theme.css",
    "cabinet/index.html", "cabinet/cabinet.css", "cabinet/cabinet.js",
    "portal/index.html", "portal/atlas.css", "portal/entry.js",
    "motion/atlas-motion.js", "motion/atlas-aura.min.js", "motion/pass-wind.min.js",
)

# Root-relative URLs occur in markup, srcset lists, CSS and JavaScript strings.
# Limit substitutions to site paths so external URLs and bundled library code stay intact.
SITE_URL = re.compile(
    r"""(?P<start>["'`(]|,\s*)/(?=(?:art|assets|api|auth|reference|atlas|join|cabinet|portal)/"""
    r"""|(?:theme|atlas|night|access)\.(?:css|js)\b|[?#"'`])"""
)
ART_FILE = re.compile(r"/(art/[A-Za-z0-9_./-]+\.(?:webp|png|svg|woff2))\b")


def build(destination, base_path):
    destination = destination.resolve()
    if destination == ROOT:
        raise ValueError("Choose an export directory separate from the source directory.")
    base = "/" + base_path.strip("/") + "/" if base_path.strip("/") else "/"
    assets = {
        "art/fonts/Manrope-OFL.txt", "art/fonts/STIX-OFL.txt", "art/icons/LICENSE",
        "motion/three-LICENSE.txt", "reference/evidence/registration-form.json",
    }
    for path in (ROOT / "reference/assets/professions").glob("*.png"):
        assets.add(path.relative_to(ROOT).as_posix())

    for name in WEB_FILES:
        source = (ROOT / name).read_text(encoding="utf-8")
        assets.update(ART_FILE.findall(source))
        target = destination / name
        target.parent.mkdir(parents=True, exist_ok=True)
        # Only the app's texture paths need rebasing inside the third-party bundles.
        if name.endswith(".min.js"):
            source = source.replace('"/art/', '"' + base + 'art/')
        else:
            source = SITE_URL.sub(lambda match: match["start"] + base, source)
        target.write_text(source, encoding="utf-8", newline="\n")

    for name in sorted(assets):
        target = destination / name
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(ROOT / name, target)
    (destination / ".nojekyll").touch()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("destination", type=Path)
    parser.add_argument("--base-path", default="/newtag-design/")
    args = parser.parse_args()
    build(args.destination, args.base_path)
