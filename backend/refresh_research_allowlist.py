"""Refresh the inference allowlist from manually approved research images only."""

import hashlib
import json
from pathlib import Path

from PIL import Image, UnidentifiedImageError


ROOT = Path(__file__).resolve().parent
IMAGE_DIR = ROOT / "research_test_images"
ALLOWLIST_PATH = ROOT / "research_allowlist.json"
MAX_UPLOAD_BYTES = 10 * 1024 * 1024
MAX_IMAGE_PIXELS = 16_000_000
SUPPORTED = {".jpg", ".jpeg", ".png"}


def main():
    approved = {}
    for path in sorted(IMAGE_DIR.iterdir()):
        if not path.is_file() or path.suffix.lower() not in SUPPORTED:
            continue
        data = path.read_bytes()
        if not data or len(data) > MAX_UPLOAD_BYTES:
            raise SystemExit(f"Rejected {path.name}: empty or larger than 10 MB")
        try:
            with Image.open(path) as image:
                if image.format not in {"JPEG", "PNG"}:
                    raise SystemExit(f"Rejected {path.name}: only JPEG and PNG are approved")
                if image.width * image.height > MAX_IMAGE_PIXELS:
                    raise SystemExit(f"Rejected {path.name}: dimensions exceed the API limit")
                image.verify()
        except (UnidentifiedImageError, OSError, ValueError) as error:
            raise SystemExit(f"Rejected {path.name}: invalid image ({error})") from error
        approved[hashlib.sha256(data).hexdigest()] = path.name

    if not approved:
        raise SystemExit("No approved research images found; the existing allowlist was not changed.")

    temporary = ALLOWLIST_PATH.with_suffix(".json.tmp")
    temporary.write_text(json.dumps(approved, indent=4) + "\n", encoding="utf-8")
    temporary.replace(ALLOWLIST_PATH)
    print(f"Allowlisted {len(approved)} approved research images.")


if __name__ == "__main__":
    main()
