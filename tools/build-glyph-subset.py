# tools/build-glyph-subset.py — build-time only glyph subset generator for the
# offline viewer (Phase 15, plan 15-04, VIEW-04; argv options added in Phase 20,
# plan 20-01). Enumerates codepoints from the ACTIVE pin's drivable road names
# (+ space), rasterizes each char from a host system font at 24px, computes a
# tiny-sdf-compatible signed distance field, hand-encodes the glyphs.proto
# message, and writes one .pbf per 256-bucket plus coverage.json under the
# chosen output directory. Generated .pbf files are the committed artifacts,
# so fresh clones need no Python. Fails closed (stderr ERROR + exit 1) on a
# missing font or any required codepoint absent from the font cmap.
# Usage: python tools/build-glyph-subset.py [--fontstack NAME]
#        [--extra-codepoints CP,CP,...] [--out DIR]
# With no arguments every value equals the Phase 15 defaults (fontstack
# system-sans, no extra codepoints, toolkit/viewer/glyphs/system-sans), so the
# run reproduces the committed viewer bucket byte-for-byte. --extra-codepoints
# takes DECIMAL codepoints on argv (never raw characters), unioned into the
# enumerated set before font resolution; a font lacking one fails closed.
import argparse
import hashlib
import json
import os
import re
import sys

import numpy as np
from PIL import Image, ImageDraw, ImageFont
from fontTools.ttLib import TTFont

SIZE, BUFFER, RADIUS, CUTOFF = 24, 3, 8, 0.25

REPO_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
EXTRACT_ROOT = os.path.join(REPO_ROOT, 'mods', 'putrajaya_test', 'extract')
DEFAULT_GLYPH_DIR = os.path.join(REPO_ROOT, 'toolkit', 'viewer', 'glyphs', 'system-sans')
DEFAULT_FONTSTACK_NAME = 'system-sans'

DRIVABLE_CLASSES = {
    'motorway', 'trunk', 'primary', 'secondary', 'tertiary',
    'minor', 'residential', 'unclassified', 'service',
}

FONT_CANDIDATES = [
    r'C:\Windows\Fonts\segoeui.ttf',
    r'C:\Windows\Fonts\arial.ttf',
    r'C:\Windows\Fonts\Roboto-Regular.ttf',
    r'C:\Windows\Fonts\LiberationSans-Regular.ttf',
    r'C:\Windows\Fonts\DejaVuSans.ttf',
]


def fail(message):
    print('ERROR: ' + message, file=sys.stderr)
    sys.exit(1)


def parse_args(argv):
    parser = argparse.ArgumentParser(
        description='Build a small-sdf glyph subset for the offline viewer.')
    parser.add_argument('--fontstack', default=DEFAULT_FONTSTACK_NAME,
                        help='fontstack name and bucket identity (default: system-sans)')
    parser.add_argument('--extra-codepoints', default='',
                        help='comma-separated DECIMAL codepoints to add to the enumerated set (default: none)')
    parser.add_argument('--out', default=DEFAULT_GLYPH_DIR,
                        help='output glyph directory (default: toolkit/viewer/glyphs/system-sans)')
    args = parser.parse_args(argv)
    if not re.fullmatch(r'[\w.-]+', args.fontstack) or '..' in args.fontstack:
        fail(f'invalid --fontstack name: {args.fontstack!r}')
    if args.out == '':
        fail('--out must name a directory')
    return args


def parse_extra_codepoints(spec):
    if spec == '':
        return []
    extra = []
    for part in spec.split(','):
        part = part.strip()
        if not re.fullmatch(r'\d+', part):
            fail(f'--extra-codepoints entries must be decimal codepoints, got {part!r}')
        cp = int(part)
        if cp > 0x10FFFF:
            fail(f'--extra-codepoints codepoint out of range: {cp}')
        extra.append(cp)
    return extra


def parent_class(cls):
    text = cls if isinstance(cls, str) else ''
    return text[:-len('_link')] if text.endswith('_link') else text


def enumerate_codepoints(features):
    codepoints = {0x20}
    for feature in features:
        if not isinstance(feature, dict):
            fail(f'feature entry is not an object: {type(feature).__name__}')
        props = feature.get('properties')
        if props is None:
            props = {}
        if not isinstance(props, dict):
            fail(f'feature properties is not an object: {type(props).__name__}')
        if props.get('kind') != 'road':
            continue
        if parent_class(props.get('class')) not in DRIVABLE_CLASSES:
            continue
        name = props.get('name')
        # Literal exact-subset rule (IN-03): every codepoint of every
        # non-empty name counts — whitespace-only names are not skipped.
        if not isinstance(name, str) or name == '':
            continue
        for ch in name:
            codepoints.add(ord(ch))
    return sorted(codepoints)


def resolve_font(codepoints):
    tried = []
    for candidate in FONT_CANDIDATES:
        if not os.path.isfile(candidate):
            tried.append(f'{candidate}: not present')
            continue
        try:
            tt_font = TTFont(candidate)
            try:
                cmap = tt_font.getBestCmap()
            finally:
                tt_font.close()
        except Exception as exc:
            tried.append(f'{candidate}: unreadable cmap ({exc})')
            continue
        try:
            ImageFont.truetype(candidate, SIZE)
        except Exception as exc:
            tried.append(f'{candidate}: truetype load failed ({exc})')
            continue
        missing = [cp for cp in codepoints if cp not in cmap]
        if not missing:
            return candidate
        tried.append(f'{candidate}: missing {len(missing)} codepoints')
    fail('no candidate font covers the required codepoints (' + '; '.join(tried) + ')')
    return None


def sdf_bitmap(mask):
    ink = np.argwhere(mask)
    background = np.argwhere(~mask)
    if len(ink) == 0 or len(background) == 0:
        fail('signed-distance computation needs both ink and background pixels')
    height, width = mask.shape
    yy, xx = np.mgrid[0:height, 0:width]

    def dist_to(points):
        best = np.full((height, width), 1e18)
        for py, px in points:
            best = np.minimum(best, (yy - py) ** 2 + (xx - px) ** 2)
        return np.sqrt(best)

    signed = np.where(mask, -dist_to(background), dist_to(ink))
    vals = np.clip(np.round(255 - 255 * (signed / RADIUS + CUTOFF)), 0, 255)
    return vals.astype(np.uint8).tobytes()


def render_glyph(font_path, ch):
    font = ImageFont.truetype(font_path, SIZE)
    ascent, _descent = font.getmetrics()
    advance = round(font.getlength(ch))
    pad = 128
    canvas_size = 256
    image = Image.new('L', (canvas_size, canvas_size), 0)
    draw = ImageDraw.Draw(image)
    # Anchor "la" (left-ascender) is Pillow's default for textbbox/text.
    draw.text((pad, pad), ch, font=font, fill=255)
    bbox = draw.textbbox((pad, pad), ch, font=font)
    left_rel = bbox[0] - pad
    top_rel = bbox[1] - pad
    x0 = bbox[0] - BUFFER
    y0 = bbox[1] - BUFFER
    x1 = bbox[2] + BUFFER
    y1 = bbox[3] + BUFFER
    if x0 < 0 or y0 < 0 or x1 > canvas_size or y1 > canvas_size:
        fail(f'glyph for U+{ord(ch):04X} overflows the raster canvas')
    crop = image.crop((x0, y0, x1, y1))
    mask = np.asarray(crop) > 127
    if not mask.any():
        # Space (and any ink-less glyph): zero-size bitmap, advance only.
        return b'', 0, 0, 0, 0, advance
    bitmap = sdf_bitmap(mask)
    width = bbox[2] - bbox[0] + 2 * BUFFER
    height = bbox[3] - bbox[1] + 2 * BUFFER
    left = left_rel - BUFFER
    top = ascent - top_rel + BUFFER
    return bitmap, width, height, left, top, advance


def varint(n):
    out = bytearray()
    while True:
        byte = n & 0x7F
        n >>= 7
        if n:
            out.append(byte | 0x80)
        else:
            out.append(byte)
            return bytes(out)


def zigzag(n):
    return (n << 1) ^ (n >> 31)


def tag(field, wire):
    return varint((field << 3) | wire)


def len_field(field, payload):
    return tag(field, 2) + varint(len(payload)) + payload


def u32_field(field, value):
    return tag(field, 0) + varint(value)


def s32_field(field, value):
    return tag(field, 0) + varint(zigzag(value))


def encode_glyph(cp, bitmap, width, height, left, top, advance):
    return (
        u32_field(1, cp)
        + len_field(2, bitmap)
        + u32_field(3, width)
        + u32_field(4, height)
        + s32_field(5, left)
        + s32_field(6, top)
        + u32_field(7, advance)
    )


def encode_pbf(name, rng, glyphs):
    stack = len_field(1, name.encode('utf-8')) + len_field(2, rng.encode('utf-8'))
    for glyph in glyphs:
        stack += len_field(3, glyph)
    return len_field(1, stack)


def main():
    args = parse_args(sys.argv[1:])
    glyph_dir = args.out
    fontstack_name = args.fontstack
    active_path = os.path.join(EXTRACT_ROOT, 'active.json')
    try:
        with open(active_path, 'r', encoding='utf-8') as fh:
            active = json.load(fh)
    except (OSError, ValueError) as exc:
        fail(f'could not read pin pointer {active_path}: {exc}')
    pin = active.get('pin') if isinstance(active, dict) else None
    if not isinstance(pin, str) or pin == '':
        fail(f'pin pointer {active_path} carries no pin name')
    # Same validation rule as the viewer client (IN-06): word chars, dots
    # and dashes only, no dot-dot, no separators; the resolved features
    # path must additionally stay under the extract root.
    if not re.fullmatch(r'[\w.-]+', pin) or '..' in pin or '/' in pin or '\\' in pin:
        fail(f'pin pointer {active_path} carries an invalid pin name: {pin!r}')
    features_path = os.path.join(EXTRACT_ROOT, pin, 'features.geojson')
    extract_real = os.path.realpath(EXTRACT_ROOT)
    features_real = os.path.realpath(features_path)
    try:
        contained = os.path.commonpath([extract_real, features_real]) == extract_real
    except ValueError:
        contained = False
    if not contained:
        fail(f'pin features path escapes the extract root: {features_path}')
    try:
        with open(features_path, 'r', encoding='utf-8') as fh:
            feature_collection = json.load(fh)
    except (OSError, ValueError) as exc:
        fail(f'could not load active pin features {features_path}: {exc}')
    features = feature_collection.get('features') if isinstance(feature_collection, dict) else None
    if not isinstance(features, list):
        fail(f'active pin features {features_path} has no features array')

    codepoints = enumerate_codepoints(features)
    extra_codepoints = parse_extra_codepoints(args.extra_codepoints)
    if extra_codepoints:
        codepoints = sorted(set(codepoints).union(extra_codepoints))

    # First candidate covering the full required set wins; coverage is
    # tested per candidate inside resolve_font (WR-09).
    font_path = resolve_font(codepoints)

    buckets = {}
    for cp in codepoints:
        buckets.setdefault(cp // 256, []).append(cp)

    outputs = {}
    ranges = []
    for bucket in sorted(buckets):
        start = bucket * 256
        end = start + 255
        rng = f'{start}-{end}'
        ranges.append(rng)
        glyphs = []
        for cp in buckets[bucket]:
            bitmap, width, height, left, top, advance = render_glyph(font_path, chr(cp))
            glyphs.append(encode_glyph(cp, bitmap, width, height, left, top, advance))
        outputs[f'{rng}.pbf'] = encode_pbf(fontstack_name, rng, glyphs)

    with open(font_path, 'rb') as fh:
        font_sha256 = hashlib.sha256(fh.read()).hexdigest()

    coverage = {
        'font': {'path': font_path, 'sha256': font_sha256},
        'pin': pin,
        'codepoints': codepoints,
        'ranges': ranges,
    }

    # Atomic write phase (WR-08): stage each payload as a temp file in the
    # same directory, fsync, then os.replace it into place. Stale buckets
    # are deleted only after every replacement succeeds, and coverage.json
    # (staged the same way) lands last, so a crash mid-write can never
    # leave a truncated bucket or a coverage file describing a pin that
    # was never fully written.
    os.makedirs(glyph_dir, exist_ok=True)
    try:
        for filename, payload in outputs.items():
            tmp_path = os.path.join(glyph_dir, filename + '.tmp')
            with open(tmp_path, 'wb') as fh:
                fh.write(payload)
                fh.flush()
                os.fsync(fh.fileno())
            os.replace(tmp_path, os.path.join(glyph_dir, filename))
        for stale in os.listdir(glyph_dir):
            if stale.endswith('.pbf') and stale not in outputs:
                os.remove(os.path.join(glyph_dir, stale))
        coverage_tmp = os.path.join(glyph_dir, 'coverage.json.tmp')
        with open(coverage_tmp, 'w', encoding='utf-8') as fh:
            json.dump(coverage, fh, indent=2, sort_keys=True)
            fh.write('\n')
            fh.flush()
            os.fsync(fh.fileno())
        os.replace(coverage_tmp, os.path.join(glyph_dir, 'coverage.json'))
    except OSError as exc:
        for stale in os.listdir(glyph_dir):
            if stale.endswith('.tmp'):
                try:
                    os.remove(os.path.join(glyph_dir, stale))
                except OSError:
                    pass
        fail(f'could not write glyph outputs under {glyph_dir}: {exc}')

    print(f'pin: {pin}')
    print(f'font: {font_path}')
    print(f'codepoints: {len(codepoints)}')
    print('ranges: ' + ', '.join(ranges))


main()
