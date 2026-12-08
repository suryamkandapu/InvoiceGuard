import io
import numpy as np
from PIL import Image, ImageEnhance, ImageOps
import pytesseract

TESSERACT_TIMEOUT_SEC = 55
OCR_CONFIG = "--oem 3 --psm 6"
OCR_FALLBACK_CONFIG = "--oem 3 --psm 4"
TARGET_WIDTH = 1600
MAX_WIDTH = 2200


def _estimate_skew_angle_deg(gray_arr: np.ndarray) -> float:
    """Estimate small tilt angle (-15..15 deg) via horizontal projection variance."""
    thresh = np.percentile(gray_arr, 35)
    dark = (gray_arr < thresh).astype(np.uint8)
    if dark.mean() < 0.01 or dark.mean() > 0.65:
        return 0.0

    h, w = dark.shape
    scale = min(1.0, 800.0 / max(h, w))
    if scale < 1.0:
        pil_d = Image.fromarray(dark * 255).resize(
            (max(1, int(w * scale)), max(1, int(h * scale))), Image.Resampling.NEAREST
        )
        dark = (np.asarray(pil_d) > 127).astype(np.uint8)

    best_angle = 0.0
    best_score = -1.0
    for tenthq in range(-150, 151, 5):
        angle = tenthq / 10.0
        if abs(angle) < 0.25:
            score = float(np.var(dark.sum(axis=1)))
        else:
            rot = Image.fromarray(dark * 255).rotate(
                angle, resample=Image.Resampling.BILINEAR, expand=False, fillcolor=0
            )
            arr_rot = (np.asarray(rot) > 127).astype(np.uint8)
            score = float(np.var(arr_rot.sum(axis=1)))
        if score > best_score:
            best_score = score
            best_angle = angle
    return best_angle


def preprocess_image_for_ocr(image: Image.Image) -> Image.Image:
    """
    Preprocess a copy of the input image for Tesseract OCR based on image quality:
    - Preserve input image; work on a grayscale copy with EXIF orientation applied
    - Normalize dark/low-light backgrounds so text appears dark on light background
    - Deskew mild tilt when detected
    - Upscale low-resolution images or cap oversized images
    - Enhance contrast gently without stroke-eroding median/blur filters
    """
    img = ImageOps.exif_transpose(image.copy()).convert("L")

    arr = np.asarray(img, dtype=np.float32)
    mean_luma = float(arr.mean())
    std_luma = float(arr.std())

    # If the image is dark/inverted overall, invert so Tesseract sees dark strokes on light page
    if mean_luma < 95:
        img = ImageOps.invert(img)
        arr = np.asarray(img, dtype=np.float32)
        mean_luma = float(arr.mean())
        std_luma = float(arr.std())

    skew_angle = _estimate_skew_angle_deg(arr.astype(np.uint8))
    if abs(skew_angle) >= 0.5:
        img = img.rotate(
            skew_angle, resample=Image.Resampling.BICUBIC, expand=True, fillcolor=255
        )

    width, height = img.size
    if width > MAX_WIDTH:
        scale = MAX_WIDTH / max(width, 1)
        img = img.resize(
            (int(width * scale), int(height * scale)), Image.Resampling.LANCZOS
        )
    elif width < TARGET_WIDTH:
        scale = TARGET_WIDTH / max(width, 1)
        img = img.resize(
            (int(width * scale), int(height * scale)), Image.Resampling.LANCZOS
        )

    if mean_luma < 120 or std_luma < 45:
        img = ImageOps.autocontrast(img, cutoff=1)
        img = ImageEnhance.Contrast(img).enhance(1.3)
    else:
        img = ImageOps.autocontrast(img, cutoff=1)
        img = ImageEnhance.Contrast(img).enhance(1.15)

    return img


def _score_ocr_text(text: str) -> int:
    alnum = sum(ch.isalnum() for ch in text)
    lines = [ln.strip() for ln in text.splitlines() if ln.strip()]
    return alnum + len(lines) * 8


def _run_tesseract_with_fallback(processed: Image.Image) -> str:
    primary = pytesseract.image_to_string(
        processed, config=OCR_CONFIG, timeout=TESSERACT_TIMEOUT_SEC
    ).strip()
    non_empty_lines = [ln.strip() for ln in primary.splitlines() if ln.strip()]
    if len(primary) < 120 or len(non_empty_lines) < 5:
        fallback = pytesseract.image_to_string(
            processed, config=OCR_FALLBACK_CONFIG, timeout=TESSERACT_TIMEOUT_SEC
        ).strip()
        if _score_ocr_text(fallback) > _score_ocr_text(primary):
            return fallback
    return primary


def extract_text_from_image_bytes(image_bytes: bytes) -> str:
    """Run preprocessing + Tesseract OCR on raw PNG/JPEG/WebP bytes without mutating input."""
    with Image.open(io.BytesIO(image_bytes)) as raw_img:
        processed = preprocess_image_for_ocr(raw_img)
        return _run_tesseract_with_fallback(processed)


def extract_text_from_pil_image(image: Image.Image) -> str:
    """Run preprocessing + Tesseract OCR on a PIL Image copy without mutating input."""
    processed = preprocess_image_for_ocr(image)
    return _run_tesseract_with_fallback(processed)
