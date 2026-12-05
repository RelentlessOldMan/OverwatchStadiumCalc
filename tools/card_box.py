"""Find the item tooltip card in an armory screenshot, given the hovered cell (1920x1080 space).
The card's body is a flat (14, 20, 37); it sits centred on the cell, either below it or above it."""
import numpy as np

BG = np.array([14, 20, 37])


def runs(on, gap):
    """(start, end) runs of True, bridging gaps of up to `gap` False entries."""
    out, s, last = [], None, None
    for i, v in enumerate(on):
        if not v:
            continue
        if s is None:
            s = i
        elif i - last > gap + 1:
            out.append((s, last)); s = i
        last = i
    if s is not None:
        out.append((s, last))
    return out


def card_box(im, cx, cy, tol=4):
    a = np.asarray(im.convert('RGB')).astype(int)
    m = np.abs(a - BG).max(axis=2) <= tol
    # rows: longest run of rows that are mostly card background across the middle of the card
    # (bridging the thin separator lines)
    rs = runs(m[:, cx - 125:cx + 126].mean(axis=1) > 0.06, 4)
    if not rs:
        return None
    y0, y1 = max(rs, key=lambda r: r[1] - r[0])
    if y1 - y0 < 90:
        return None
    # columns: those that are mostly card background over the card's rows
    cs = [r for r in runs(m[y0:y1 + 1].mean(axis=0) > 0.4, 4) if r[0] <= cx <= r[1]]
    if not cs:
        return None
    x0, x1 = cs[0]
    # the left build panel has the same colour; the card is centred on the cell, so mirror the clean edge
    if cx - x0 > x1 - cx + 30:
        x0 = cx - (x1 - cx)
    elif x1 - cx > cx - x0 + 30:
        x1 = cx + (cx - x0)
    if x1 - x0 < 200:
        return None
    return int(x0), int(y0), int(x1), int(y1)
