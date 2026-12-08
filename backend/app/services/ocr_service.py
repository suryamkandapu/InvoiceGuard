import io
import re
from PIL import Image, ImageEnhance, ImageFilter, ImageOps
import pytesseract

TESSERACT_TIMEOUT_SEC = 30
OCR_CONFIG = "--oem 3 --psm 4"


def _auto_orient_image(image: Image.Image) -> Image.Image:
    """Fix EXIF orientation and use Tesseract OSD to correct 90/180/270-degree scan rotation."""
    img = ImageOps.exif_transpose(image)
    try:
        osd = pytesseract.image_to_osd(img, config="--psm 0", timeout=10)
        match = re.search(r"Rotate:\s*(\d+)", osd)
        if match:
            angle = int(match.group(1))
            if angle in (90, 180, 270):
                img = img.rotate(-angle, expand=True)
    except Exception:
        # OSD can fail on sparse pages or screenshots; continue safely with original orientation
        pass
    return img


def preprocess_image_for_ocr(image: Image.Image) -> Image.Image:
    """Clean and normalize low-quality, low-contrast, or small images for accurate OCR."""
    img = _auto_orient_image(image)
    img = img.convert("L")  # Grayscale

    # Upscale small/low-DPI images so Tesseract reads numbers & punctuation reliably
    width, height = img.size
    if width < 1400:
        scale = 1400 / max(width, 1)
        new_size = (int(width * scale), int(height * scale))
        img = img.resize(new_size, Image.Resampling.LANCZOS)

    # Normalize contrast, boost clarity, and lightly sharpen text edges
    img = ImageOps.autocontrast(img, cutoff=1)
    img = ImageEnhance.Contrast(img).enhance(1.5)
    img = img.filter(ImageFilter.SHARPEN)
    return img


def extract_text_from_image_bytes(image_bytes: bytes) -> str:
    """Run preprocessing + Tesseract OCR on raw PNG/JPEG/WebP bytes."""
    with Image.open(io.BytesIO(image_bytes)) as raw_img:
        processed = preprocess_image_for_ocr(raw_img)
        text = pytesseract.image_to_string(
            processed, config=OCR_CONFIG, timeout=TESSERACT_TIMEOUT_SEC
        )
        return text.strip()


def extract_text_from_pil_image(image: Image.Image) -> str:
    """Run preprocessing + Tesseract OCR on an in-memory PIL Image (e.g., rendered PDF page)."""
    processed = preprocess_image_for_ocr(image)
    text = pytesseract.image_to_string(
        processed, config=OCR_CONFIG, timeout=TESSERACT_TIMEOUT_SEC
    )
    return text.strip()