import io
from PIL import Image, ImageEnhance, ImageFilter, ImageOps
import pytesseract

TESSERACT_TIMEOUT_SEC = 55
OCR_CONFIG = "--oem 3 --psm 6"
TARGET_WIDTH = 1400
MAX_WIDTH = 1600


def preprocess_image_for_ocr(image: Image.Image) -> Image.Image:
    """Clean and normalize images for fast, accurate Tesseract OCR on constrained CPUs."""
    img = ImageOps.exif_transpose(image)
    img = img.convert("L")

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

    img = ImageOps.autocontrast(img, cutoff=1)
    img = ImageEnhance.Contrast(img).enhance(1.35)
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