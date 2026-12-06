# Time the ammo counter in a recording of the HUD's lower-right corner.
# Every change of the left number is an event: a shot (count drops by 1) or a reload (back to full).
# Usage: python tools/ammo_timing.py shots/video/ammo.mkv [x0,y0,x1,y1]
#   the optional box is the left number inside the 240x120 crop (Pharah's single digit sits further right: 90,35,132,85)
import subprocess, sys, re, pathlib
import numpy as np
from PIL import Image

video = pathlib.Path(sys.argv[1])
out = video.with_suffix("")
out.mkdir(exist_ok=True)
W, H = 240, 120
NUM = tuple(int(v) for v in sys.argv[2].split(',')) if len(sys.argv) > 2 else (30, 35, 105, 85)   # left-number box inside the 240x120 crop

# raw frames + their real timestamps
raw = subprocess.run(["ffmpeg", "-v", "error", "-i", str(video), "-fps_mode", "passthrough", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], capture_output=True).stdout
frames = np.frombuffer(raw, np.uint8).reshape(-1, H, W, 3)
pts = subprocess.run(["ffprobe", "-v", "error", "-select_streams", "v", "-show_entries", "frame=pts_time", "-of", "csv=p=0", str(video)],
                     capture_output=True, text=True).stdout.split()
t = np.array([float(x) for x in pts])[:len(frames)]
x0, y0, x1, y1 = NUM
# near-pure-white pixels only, so light parts of the scene behind the HUD don't count as a change
digits = frames[:, y0:y1, x0:x1].min(axis=3) > 225

events = []      # (time, frame index)
prev = digits[0]
for i in range(1, len(digits)):
    # a new number differs from the last one by a good share of its pixels
    if (digits[i] ^ prev).sum() > 0.3 * max(prev.sum(), digits[i].sum()):
        events.append((t[i], i))
        prev = digits[i]
print(f"{len(frames)} frames over {t[-1] - t[0]:.2f}s ({(len(frames) - 1) / (t[-1] - t[0]):.1f} fps), {len(events)} changes")

# contact sheet of the number after each change, to check the sequence by eye
cols = 20
sheet = Image.new("RGB", (cols * (x1 - x0), ((len(events) + 1) // cols + 1) * (y1 - y0)))
for k, (_, i) in enumerate([(t[0], 0)] + events):
    sheet.paste(Image.fromarray(np.ascontiguousarray(frames[i, y0:y1, x0:x1])), ((k % cols) * (x1 - x0), (k // cols) * (y1 - y0)))
sheet.save(out / "changes.png")
for k, (ti, i) in enumerate(events):
    gap = ti - events[k - 1][0] if k else 0
    print(f"{k:3d} t={ti:8.3f} gap={gap:6.3f}")
