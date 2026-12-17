"""Automated tests for AetherPaint Python Local AI Bridge."""

from __future__ import annotations

import sys
import unittest
from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from app.processors.image_ops import (  # noqa: E402
    decode_data_url,
    encode_data_url,
    extract_lineart,
    prepare_outpaint,
    remove_background,
    upscale_image,
)
from app.service import get_health_payload, handle_discover_models, handle_prompt_enhance  # noqa: E402


def _make_sample_data_url(w: int = 64, h: int = 64) -> str:
    img = Image.new("RGBA", (w, h), (255, 255, 255, 255))
    draw = ImageDraw.Draw(img)
    draw.ellipse((14, 14, w - 14, h - 14), fill=(99, 102, 241, 255), outline=(15, 23, 42, 255), width=3)
    return encode_data_url(img)


class TestAetherPaintBackend(unittest.TestCase):
    def test_health_payload(self) -> None:
        health = get_health_payload("stdlib")
        self.assertEqual(health["status"], "ok")
        self.assertIn("capabilities", health)

    def test_tiled_upscaler_2x_and_4x(self) -> None:
        src = _make_sample_data_url(64, 48)
        out2, w2, h2, _ = upscale_image(src, factor=2)
        self.assertEqual((w2, h2), (128, 96))
        self.assertEqual(decode_data_url(out2).size, (128, 96))

        out4, w4, h4, _ = upscale_image(src, factor=4)
        self.assertEqual((w4, h4), (256, 192))
        self.assertEqual(decode_data_url(out4).size, (256, 192))

    def test_background_removal(self) -> None:
        src = _make_sample_data_url(64, 64)
        out_url, _ = remove_background(src)
        out_img = decode_data_url(out_url)
        # Corner pixel should be transparent, center circle opaque
        self.assertLess(out_img.getpixel((0, 0))[3], 15)
        self.assertGreater(out_img.getpixel((32, 32))[3], 220)

    def test_lineart_extraction(self) -> None:
        src = _make_sample_data_url(64, 64)
        out_url, _ = extract_lineart(src, threshold=210)
        out_img = decode_data_url(out_url)
        self.assertEqual(out_img.size, (64, 64))
        # White corner becomes transparent
        self.assertEqual(out_img.getpixel((0, 0))[3], 0)

    def test_outpaint_padding(self) -> None:
        src = _make_sample_data_url(64, 64)
        padded, mask, nw, nh = prepare_outpaint(src, top=16, right=32, bottom=16, left=32)
        self.assertEqual((nw, nh), (128, 96))
        self.assertEqual(decode_data_url(padded).size, (128, 96))
        self.assertEqual(decode_data_url(mask).size, (128, 96))

    def test_model_discovery_and_prompt_enhance(self) -> None:
        res = handle_discover_models({"providers": [], "extra_dirs": []})
        self.assertGreaterEqual(len(res["models"]), 3)
        enh = handle_prompt_enhance({"params": {"prompt": "cyberpunk cat"}, "provider": {}})
        self.assertIn("cyberpunk cat", enh["enhancedPrompt"])


if __name__ == "__main__":
    unittest.main()
