"""기본 캐릭터 그림을 앱에 넣기 좋은 모양으로 다듬는다.

v1.4.21 에서 사진 캐릭터를 올릴 때 쓰는 배경 지우기(app/app.js 의
scanImageEdges → cutImageBackground → softenCutEdges → alphaBounds → 정사각형 맞추기)를
그대로 옮겨, 흰 배경 그림을 투명 PNG 한 장(256×256)으로 만들어 둔다.
그래서 기본 캐릭터도 '내 이미지 올리기'로 넣은 그림과 똑같이 깔끔하게 뜬다.

사용:
  python3 tools/prep-char-asset.py <원본.png> <app/assets/이름.png> [--size 256]
"""
import sys
from PIL import Image

BG_UNIFORM_MIN = 0.5
BG_HARD = 44.0
BG_CREEP = 13.0
BG_SOFT = 96.0
BG_MIN_CUT = 0.015
BG_MAX_CUT = 0.965
BG_SPECK = 0.03
BG_KEEP_MIN = 0.5


def scan_edges(px, w, h):
    n = clear = 0
    buckets = {}
    sr = sg = sb = 0

    def add(x, y):
        nonlocal n, clear, sr, sg, sb
        i = (y * w + x) * 4
        n += 1
        if px[i + 3] < 24:
            clear += 1
            return
        r, g, b = px[i], px[i + 1], px[i + 2]
        sr += r; sg += g; sb += b
        key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4)
        bk = buckets.setdefault(key, [0, 0, 0, 0])
        bk[0] += r; bk[1] += g; bk[2] += b; bk[3] += 1

    for x in range(w):
        add(x, 0); add(x, h - 1)
    for y in range(1, h - 1):
        add(0, y); add(w - 1, y)
    best = max(buckets.values(), key=lambda bk: bk[3]) if buckets else None
    opaque = max(1, n - clear)
    if best:
        bg = (best[0] / best[3], best[1] / best[3], best[2] / best[3])
        uniform = best[3] / opaque
    else:
        bg = (sr / opaque, sg / opaque, sb / opaque)
        uniform = 0
    return {"clear": clear / n if n else 0, "uniform": uniform, "bg": bg}


def dist_bg(px, i, bg):
    dr = px[i] - bg[0]; dg = px[i + 1] - bg[1]; db = px[i + 2] - bg[2]
    return (dr * dr + dg * dg + db * db) ** 0.5


def cut_background(px, w, h, bg):
    N = w * h
    cut = bytearray(N)
    queue = [0] * N
    head = tail = 0

    def push(p):
        nonlocal tail
        if not cut[p]:
            cut[p] = 1
            queue[tail] = p
            tail += 1

    for x in range(w):
        for p in (x, (h - 1) * w + x):
            i = p * 4
            if px[i + 3] < 24 or dist_bg(px, i, bg) <= BG_HARD * 1.35:
                push(p)
    for y in range(1, h - 1):
        for p in (y * w, y * w + w - 1):
            i = p * 4
            if px[i + 3] < 24 or dist_bg(px, i, bg) <= BG_HARD * 1.35:
                push(p)

    while head < tail:
        p = queue[head]; head += 1
        x = p % w; y = (p - x) // w
        pi = p * 4
        pr, pg, pb = px[pi], px[pi + 1], px[pi + 2]

        def step(q):
            if cut[q]:
                return
            qi = q * 4
            if px[qi + 3] < 24 or dist_bg(px, qi, bg) <= BG_HARD:
                push(q); return
            dr = px[qi] - pr; dg = px[qi + 1] - pg; db = px[qi + 2] - pb
            if dr * dr + dg * dg + db * db <= BG_CREEP * BG_CREEP:
                push(q)

        if x > 0: step(p - 1)
        if x < w - 1: step(p + 1)
        if y > 0: step(p - w)
        if y < h - 1: step(p + w)

    kept = drop_specks(cut, w, h)
    if not kept or kept < BG_KEEP_MIN:
        return None
    erased = 0
    for p in range(N):
        if cut[p]:
            px[p * 4 + 3] = 0
            erased += 1
    ratio = erased / N
    if ratio < BG_MIN_CUT or ratio > BG_MAX_CUT:
        return None
    return cut


def drop_specks(cut, w, h):
    N = w * h
    seen = bytearray(N)
    stack = [0] * N
    total = sum(1 for p in range(N) if cut[p])
    if not total:
        return 0
    min_size = max(24, round(total * BG_SPECK))
    kept = 0
    for p in range(N):
        if not cut[p] or seen[p]:
            continue
        top = 0; size = 0
        seen[p] = 1; stack[top] = p; top += 1
        comp = []
        while top:
            top -= 1
            q = stack[top]
            size += 1
            comp.append(q)
            x = q % w; y = (q - x) // w
            for q2, ok in ((q - 1, x > 0), (q + 1, x < w - 1), (q - w, y > 0), (q + w, y < h - 1)):
                if ok and cut[q2] and not seen[q2]:
                    seen[q2] = 1
                    stack[top] = q2; top += 1
        if size >= min_size:
            kept += size
        else:
            for q in comp:
                cut[q] = 0
    return kept / total


def soften_edges(px, w, h, cut, bg):
    N = w * h
    edge = bytearray(N)
    for p in range(N):
        if cut[p]:
            continue
        x = p % w; y = (p - x) // w
        if ((x > 0 and cut[p - 1]) or (x < w - 1 and cut[p + 1]) or
                (y > 0 and cut[p - w]) or (y < h - 1 and cut[p + w])):
            edge[p] = 1
    for p in range(N):
        if not edge[p]:
            continue
        i = p * 4
        d = dist_bg(px, i, bg)
        px[i + 3] = round(255 * max(0.0, min(1.0, (d - 8) / (BG_SOFT - 8))))


def fill_holes(px, w, h, orig_alpha):
    """테두리와 이어지지 않은 투명 구멍은 되살린다.

    선이 살짝 끊긴 자리로 배경 지우기가 새어 들어가 얼굴·배 안쪽 흰색이
    비어 버리는 경우가 있다(예: 턱 괸 학생). 선 안쪽처럼 밖과 이어지지 않은
    구멍은 그림의 일부이므로 원래 알파로 되돌린다."""
    N = w * h
    seen = bytearray(N)
    stack = []
    for x in range(w):
        for p in (x, (h - 1) * w + x):
            if px[p * 4 + 3] < 16 and not seen[p]:
                seen[p] = 1
                stack.append(p)
    for y in range(1, h - 1):
        for p in (y * w, y * w + w - 1):
            if px[p * 4 + 3] < 16 and not seen[p]:
                seen[p] = 1
                stack.append(p)
    while stack:
        p = stack.pop()
        x = p % w
        y = (p - x) // w
        for q, ok in ((p - 1, x > 0), (p + 1, x < w - 1), (p - w, y > 0), (p + w, y < h - 1)):
            if ok and px[q * 4 + 3] < 16 and not seen[q]:
                seen[q] = 1
                stack.append(q)
    filled = 0
    for p in range(N):
        if px[p * 4 + 3] < 16 and not seen[p]:
            px[p * 4 + 3] = orig_alpha[p * 4 + 3]
            filled += 1
    return filled


def seal_and_fill(im):
    """완성본에서 1px 짜리 선 끊김으로 생긴 구멍을 흰색으로 메운다.

    턱 괸 학생처럼 머리카락 선이 한두 픽셀 끊겨 있으면 배경 지우기가
    얼굴 흰색까지 새어 들어간다. 선을 3×3 으로 한 번 닫아 끊긴 자리를 잇고,
    그 안에 갇힌 투명 구멍만 흰색으로 채운다(바깥 배경은 그대로). """
    from PIL import ImageFilter

    alpha = im.getchannel('A')
    opaque = alpha.point(lambda v: 255 if v >= 16 else 0)
    closed = opaque.filter(ImageFilter.MaxFilter(3)).filter(ImageFilter.MinFilter(3))

    w, h = im.size
    px = bytearray(im.tobytes())
    cpx = closed.tobytes()
    N = w * h
    seen = bytearray(N)
    stack = []
    for x in range(w):
        for p in (x, (h - 1) * w + x):
            if not cpx[p] and not seen[p]:
                seen[p] = 1
                stack.append(p)
    for y in range(1, h - 1):
        for p in (y * w, y * w + w - 1):
            if not cpx[p] and not seen[p]:
                seen[p] = 1
                stack.append(p)
    while stack:
        p = stack.pop()
        x = p % w
        y = (p - x) // w
        for q, ok in ((p - 1, x > 0), (p + 1, x < w - 1), (p - w, y > 0), (p + w, y < h - 1)):
            if ok and not cpx[q] and not seen[q]:
                seen[q] = 1
                stack.append(q)

    filled = 0
    for p in range(N):
        if not cpx[p] and not seen[p] and px[p * 4 + 3] < 250:
            px[p * 4] = px[p * 4 + 1] = px[p * 4 + 2] = 255
            px[p * 4 + 3] = 255
            filled += 1
    return Image.frombytes('RGBA', (w, h), bytes(px)), filled


def content_bounds(px, w, h):
    """가로로 거의 꽉 찬 줄(그림의 바닥선)을 뺀 나머지 그림의 외곽 상자."""
    line_rows = set()
    for y in range(h):
        n = 0
        for x in range(w):
            if px[(y * w + x) * 4 + 3] >= 16:
                n += 1
        if n > w * 0.5:
            line_rows.add(y)
    x0, y0, x1, y1 = w, h, -1, -1
    for y in range(h):
        if y in line_rows:
            continue
        for x in range(w):
            if px[(y * w + x) * 4 + 3] < 16:
                continue
            x0 = min(x0, x); x1 = max(x1, x)
            y0 = min(y0, y); y1 = max(y1, y)
    if x1 < x0 or y1 < y0:
        return None
    return (x0, y0, x1 - x0 + 1, y1 - y0 + 1)


def alpha_bounds(px, w, h):
    x0, y0, x1, y1 = w, h, -1, -1
    for y in range(h):
        for x in range(w):
            if px[(y * w + x) * 4 + 3] < 16:
                continue
            x0 = min(x0, x); x1 = max(x1, x)
            y0 = min(y0, y); y1 = max(y1, y)
    if x1 < x0 or y1 < y0:
        return None
    return (x0, y0, x1 - x0 + 1, y1 - y0 + 1)


def main():
    if len(sys.argv) < 3:
        print(__doc__)
        return 1
    src, dst = sys.argv[1], sys.argv[2]
    size = 256
    if '--size' in sys.argv:
        size = int(sys.argv[sys.argv.index('--size') + 1])

    im = Image.open(src).convert('RGBA')
    k = min(1, size / max(im.size))
    w, h = max(1, round(im.width * k)), max(1, round(im.height * k))
    im = im.resize((w, h), Image.LANCZOS)
    px = bytearray(im.tobytes())
    orig_alpha = bytes(px)

    scan = scan_edges(px, w, h)
    mode = 'photo'
    if scan['clear'] > 0.25:
        mode = 'sticker'
    elif scan['uniform'] >= BG_UNIFORM_MIN:
        cut = cut_background(px, w, h, scan['bg'])
        if cut:
            soften_edges(px, w, h, cut, scan['bg'])
            holes = fill_holes(px, w, h, bytes(orig_alpha))
            if holes:
                print(f'  선 안쪽 투명 구멍 {holes}px 되살림')
            mode = 'cut'
    if mode == 'photo':
        print('배경을 지우지 못했어요 — 흰 배경 그림인지 확인해 주세요')
        return 2

    bb = alpha_bounds(px, w, h) or (0, 0, w, h)
    work = Image.frombytes('RGBA', (w, h), bytes(px))
    x, y, bw, bh = bb

    # 바닥선(가로로 꽉 찬 줄)은 빼고 '그림 알맹이'만 보고 크기를 맞춘다 —
    # 그래야 납작한 곰돌이·토끼도 멍뭉이와 비슷한 크기로 보이고, 바닥선은
    # 화면 끝까지 이어지던 원래 모습 그대로 잘려 나간다.
    cb = content_bounds(px, w, h) or bb
    pad = round(size * 0.02)
    inner = size - pad * 2
    scale = min(inner / bw, inner / bh, inner / cb[2], inner / cb[3])
    dw, dh = max(1, round(bw * scale)), max(1, round(bh * scale))
    part = work.crop((x, y, x + bw, y + bh)).resize((dw, dh), Image.LANCZOS)
    out = Image.new('RGBA', (size, size), (0, 0, 0, 0))
    # 알맹이를 정가운데에 둔다 (바닥선은 넘치면 잘린다)
    ox = round(size / 2 - ((cb[0] - x) + cb[2] / 2) * scale)
    oy = round(size / 2 - ((cb[1] - y) + cb[3] / 2) * scale)
    out.paste(part, (ox, oy), part)
    out, sealed = seal_and_fill(out)
    if sealed:
        print(f'  끊긴 선 안쪽 {sealed}px 흰색으로 메움')
    out.save(dst, optimize=True)
    print(f'{dst} · {size}×{size} · 배경 {mode} · 원본의 {bw * bh}/{w * h}')
    return 0


if __name__ == '__main__':
    sys.exit(main())
