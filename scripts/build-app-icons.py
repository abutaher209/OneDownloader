#!/usr/bin/env python3
"""Alternate launcher icons (Settings > Appearance > App icon): one geometry, many colourways.

Run from anywhere:  python3 scripts/build-app-icons.py
Draws the owner's logo (white 1 + small down-arrow) (the geometry below, from his uploaded artwork) in one colourway per
icon, and writes text only into assets/app-icons/:

  drawable/ic_launcher_alt_<rid>_fg.xml     VectorDrawable 108dp, the artwork, transparent
  drawable/ic_launcher_alt_<rid>_bg.xml     VectorDrawable 108dp, the tile (only for a tile that is not one colour: CRT)
  drawable/ic_launcher_alt_mono_<shape>.xml VectorDrawable 108dp, white, for Android 13 themed icons
  values/ic_launcher_alt_colors.xml             one <color> per distinct solid tile (@color/ic_launcher_alt_bg_<HEX>)
  mipmap-anydpi-v26/ic_launcher_alt_<rid>.xml   <adaptive-icon> (bg + fg + monochrome), API 26+
  mipmap-anydpi/ic_launcher_alt_<rid>.xml       API 24-25 fallback: ONE vector (tile + artwork), 48dp,
                                                cropped to the middle 72 of 108 so it fills the icon
  previews.ts                                   the same artwork for react-native-svg: shared shapes + a table

Paths are written in the shortest M/H/V/L form (relative or absolute per command). Files with identical
content are written once: every colourway shares one mono drawable and one foreground shape set. A solid
tile is a colour resource, not a vector. previews.ts keeps each shape once.

<rid> is the icon id with "-" turned into "_" (Android resource names cannot contain "-").
plugins/withAppIcons.js copies drawable/ and the two mipmap folders into android/app/src/main/res at prebuild.
Output is deterministic: running it twice changes nothing.

Why a single vector for API 24-25: those versions cannot read <adaptive-icon>. A launcher icon there is
any drawable, and a vector is a few KB with no density buckets (no PNGs in the repo). minSdk is 24, where
VectorDrawable and android:fillType (evenOdd) both exist.
"""
import json, math, os, re, sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
OUT = os.path.join(ROOT, "assets", "app-icons")


# ---- colour helpers --------------------------------------------------------------------------
def _rgb(h):
    h = h.lstrip("#"); return [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
def blend(fg, bg, o):
    f, b = _rgb(fg), _rgb(bg)
    return "#" + "".join(f"{round(255 * (o * x + (1 - o) * y)):02X}" for x, y in zip(f, b))

# ---- path helpers ----------------------------------------------------------------------------
def verts(d):
    """Vertices of an absolute M/H/V/Z path."""
    pts, x, y = [], 0.0, 0.0
    for cmd, nums in re.findall(r"([MHVLZ])([^MHVLZ]*)", d):
        n = [float(v) for v in nums.replace(",", " ").split()]
        if cmd in ("M", "L"): x, y = n[0], n[1]
        elif cmd == "H": x = n[-1]
        elif cmd == "V": y = n[-1]
        if cmd != "Z": pts.append((x, y))
    return pts
def rect(x, y, w, h):
    return f"M{x:g} {y:g} H{x + w:g} V{y + h:g} H{x:g} Z"
def fit(ds, radius, centre=(54, 54)):
    """Scale + translate so every vertex lies within `radius` of the centre (108 box)."""
    p = [v for d in ds for v in verts(d)]
    xs, ys = [a for a, _ in p], [b for _, b in p]
    cx, cy = (min(xs) + max(xs)) / 2, (min(ys) + max(ys)) / 2
    r = max(math.hypot(a - cx, b - cy) for a, b in p)
    s = radius / r
    return s, centre[0] - cx * s, centre[1] - cy * s

def parse_tf(tf):
    """'translate(a b) scale(k) translate(c d)' -> (s, tx, ty) so that x' = s*x + tx, y' = s*y + ty."""
    s, tx, ty = 1.0, 0.0, 0.0
    for name, args in re.findall(r"(translate|scale)\(([^)]*)\)", tf or ""):
        v = [float(a) for a in args.replace(",", " ").split()]
        if name == "translate":
            tx += s * v[0]; ty += s * (v[1] if len(v) > 1 else 0.0)
        else:
            s *= v[0]
    return s, tx, ty

def num(v, places):
    t = f"{v:.{places}f}".rstrip("0").rstrip(".")
    return "0" if t in ("", "-0") else t

def fnum(v):
    """Shortest number text, 4 places, no leading zero (".75", "-.5"). Valid in Android PathParser and SVG."""
    t = num(v, 4)
    if t.startswith("0."): t = t[1:]
    elif t.startswith("-0."): t = "-" + t[2:]
    return t

def polygons(d):
    """Absolute M/H/V/Z path -> list of vertex lists (one per subpath)."""
    polys, cur, x, y = [], None, 0.0, 0.0
    for cmd, nums in re.findall(r"([MHVLZ])([^MHVLZ]*)", d):
        n = [float(v) for v in nums.replace(",", " ").split()]
        if cmd == "M":
            cur = []; polys.append(cur); x, y = n[0], n[1]; cur.append((x, y))
        elif cmd == "L": x, y = n[0], n[1]; cur.append((x, y))
        elif cmd == "H": x = n[-1]; cur.append((x, y))
        elif cmd == "V": y = n[-1]; cur.append((x, y))
    return polys

def simplify(poly):
    """Drop repeated and collinear vertices (axis-aligned runs merge into one step)."""
    p = [(round(a, 4), round(b, 4)) for a, b in poly]
    out = [v for i, v in enumerate(p) if v != p[i - 1]]
    changed = True
    while changed and len(out) > 2:
        changed = False
        for i in range(len(out)):
            a, b, c = out[i - 1], out[i], out[(i + 1) % len(out)]
            if (a[0] == b[0] == c[0]) or (a[1] == b[1] == c[1]):
                out.pop(i); changed = True; break
    return out

def emit(polys):
    """Vertex lists -> the shortest path string. Each command is relative or absolute, whichever is shorter."""
    out, cx, cy = [], 0.0, 0.0
    def pick(rel, ab): return rel if len(rel) <= len(ab) else ab
    for poly in polys:
        poly = simplify(poly)
        if len(poly) < 3: continue
        x0, y0 = poly[0]
        out.append(pick(f"m{fnum(x0 - cx)} {fnum(y0 - cy)}", f"M{fnum(x0)} {fnum(y0)}") if out else f"M{fnum(x0)} {fnum(y0)}")
        cx, cy = x0, y0
        for x, y in poly[1:]:
            if x == cx and y == cy: continue
            if y == cy: out.append(pick(f"h{fnum(x - cx)}", f"H{fnum(x)}"))
            elif x == cx: out.append(pick(f"v{fnum(y - cy)}", f"V{fnum(y)}"))
            else: out.append(pick(f"l{fnum(x - cx)} {fnum(y - cy)}", f"L{fnum(x)} {fnum(y)}"))
            cx, cy = x, y
        out.append("z"); cx, cy = x0, y0
    return "".join(out)

def compact(d):
    """Shrink an absolute M/H/V/Z path without changing the shape."""
    return emit(polygons(d))

def trace(cells):
    """Union of unit grid cells {(col,row)} -> vertex lists of its outline (shared edges cancel)."""
    edges = {}
    def add(a, b):
        if (b, a) in edges: del edges[(b, a)]
        else: edges[(a, b)] = True
    for c, r in sorted(cells):
        add((c, r), (c + 1, r)); add((c + 1, r), (c + 1, r + 1)); add((c + 1, r + 1), (c, r + 1)); add((c, r + 1), (c, r))
    nxt = {}
    for a, b in edges: nxt.setdefault(a, []).append(b)
    polys = []
    for start in sorted(nxt):
        if not nxt.get(start): continue
        poly, cur = [start], start
        while True:
            n = nxt[cur].pop(0)
            if n == start: break
            poly.append(n); cur = n
        polys.append(poly)
    return polys

def abs_path(polys):
    """Vertex lists -> absolute M/H/V/Z text (the form the builders and fit() work with)."""
    out = []
    for poly in polys:
        poly = simplify(poly)
        out.append(f"M{num(poly[0][0], 4)} {num(poly[0][1], 4)}")
        for (px, py), (x, y) in zip(poly, poly[1:]):
            out.append(f"H{num(x, 4)}" if y == py else f"V{num(y, 4)}" if x == px else f"L{num(x, 4)} {num(y, 4)}")
        out.append("Z")
    return " ".join(out)

# ---- the owner's logo geometry (108 box, from his uploaded artwork) ------------------------
def poly(pts):
    return "M" + " L".join(f"{x:g} {y:g}" for x, y in pts) + " Z"

# White bold "1" with a slanted flag, and a small thin down-arrow at its lower right,
# exactly as the owner's web logo. Scaled to sit inside the adaptive-icon safe circle.
LOGO_TF = "translate(4.32 4.32) scale(0.92)"
ONE = poly([(30, 44), (48, 34), (48, 76), (37, 76), (37, 50), (30, 55)])
ARROW = poly([(59, 34), (63, 34), (63, 62), (68, 62), (61, 76), (54, 62), (59, 62)])

def play_logo(tile, mark="#FFFFFF", play=None):
    # Owner's second logo: glowing pink/purple/gold thread play triangle on dark purple.
    # Layered bands approximate the thread artwork in vector form (sharp at any size).
    tri = poly([(38, 30), (80, 54), (38, 78)])
    bands = [("#FF2E9A", poly([(38, 30), (80, 54), (38, 44)])),
             ("#FF7AC3", poly([(38, 40), (72, 54), (38, 52)])),
             ("#8B3DFF", poly([(38, 50), (64, 54), (38, 62)])),
             ("#FFC24D", poly([(38, 58), (70, 56), (38, 72)])),
             ("#FF2E9A", poly([(38, 66), (80, 54), (38, 78)]))]
    layers = [(c, d, False, LOGO_TF) for c, d in bands]
    return layers, [(tri, False, LOGO_TF)], "play"

def one_d(tile, mark="#FFFFFF", play=None):
    layers = [(mark, ONE, False, LOGO_TF), (mark, ARROW, False, LOGO_TF)]
    mono = [(ONE, False, LOGO_TF), (ARROW, False, LOGO_TF)]
    return layers, mono, "1d"


# ---- A-Z / number / ordinal glyph logos (5x7 grid, traced to vector outlines) ----------------
FONT = {
"A":"01110 10001 10001 11111 10001 10001 10001","B":"11110 10001 10001 11110 10001 10001 11110",
"C":"01110 10001 10000 10000 10000 10001 01110","D":"11100 10010 10001 10001 10001 10010 11100",
"E":"11111 10000 10000 11110 10000 10000 11111","F":"11111 10000 10000 11110 10000 10000 10000",
"G":"01110 10001 10000 10111 10001 10001 01111","H":"10001 10001 10001 11111 10001 10001 10001",
"I":"01110 00100 00100 00100 00100 00100 01110","J":"00111 00010 00010 00010 00010 10010 01100",
"K":"10001 10010 10100 11000 10100 10010 10001","L":"10000 10000 10000 10000 10000 10000 11111",
"M":"10001 11011 10101 10101 10001 10001 10001","N":"10001 11001 10101 10011 10001 10001 10001",
"O":"01110 10001 10001 10001 10001 10001 01110","P":"11110 10001 10001 11110 10000 10000 10000",
"Q":"01110 10001 10001 10001 10101 10010 01101","R":"11110 10001 10001 11110 10100 10010 10001",
"S":"01111 10000 10000 01110 00001 00001 11110","T":"11111 00100 00100 00100 00100 00100 00100",
"U":"10001 10001 10001 10001 10001 10001 01110","V":"10001 10001 10001 10001 10001 01010 00100",
"W":"10001 10001 10001 10101 10101 11011 10001","X":"10001 01010 00100 00100 00100 01010 10001",
"Y":"10001 01010 00100 00100 00100 00100 00100","Z":"11111 00001 00010 00100 01000 10000 11111",
"0":"01110 10001 10011 10101 11001 10001 01110","1":"00100 01100 00100 00100 00100 00100 01110",
"2":"01110 10001 00001 00110 01000 10000 11111","3":"11110 00001 00001 01110 00001 00001 11110",
"4":"00010 00110 01010 10010 11111 00010 00010","5":"11111 10000 11110 00001 00001 10001 01110",
"6":"01110 10000 10000 11110 10001 10001 01110","7":"11111 00001 00010 00100 01000 01000 01000",
"8":"01110 10001 10001 01110 10001 10001 01110","9":"01110 10001 10001 01111 00001 00001 01110",
}
def text_path(text):
    cells=set()
    for gi,ch in enumerate(text.upper()):
        for r,row in enumerate(FONT[ch].split()):
            for c,v in enumerate(row):
                if v=="1": cells.add((gi*6+c,r))
    return abs_path(trace(cells))
def text_logo(text):
    def build(tile, mark="#FFFFFF", play=None):
        d=text_path(text)
        w=6*len(text)-1
        s=min(70/w, 48/7)
        tf=f"translate({54-w*s/2:g} {54-7*s/2:g}) scale({s:g})"
        return [(mark,d,False,tf)], [(d,False,tf)], "text-"+text.lower()
    return build
def one_play_logo(tile, mark="#FFFFFF", play=None):
    # Owner's 1 + thread-play logo: glowing white 1 beside pink/purple/gold play on dark purple, no white border.
    bands=[("#FF2E9A",poly([(38,30),(80,54),(38,44)])),("#FF7AC3",poly([(38,40),(72,54),(38,52)])),
           ("#8B3DFF",poly([(38,50),(64,54),(38,62)])),("#FFC24D",poly([(38,58),(70,56),(38,72)])),
           ("#FF2E9A",poly([(38,66),(80,54),(38,78)]))]
    layers=[("#FFFFFF",ONE,False,"translate(-6 8) scale(0.82)")]
    layers+=[(c,d,False,"translate(20 8) scale(0.82)") for c,d in bands]
    mono=[(ONE,False,"translate(-6 8) scale(0.82)"),(poly([(38,30),(80,54),(38,78)]),False,"translate(20 8) scale(0.82)")]
    return layers, mono, "play1"

# ---- the catalogue: the owner's logo, one icon per colour, in picker order -----------------
ICONS = [
    # id, tile, builder
    ("1d-red", "#E30613", lambda t: one_d(t)),
    ("1d-yellow", "#FFC400", lambda t: one_d(t)),
    ("1d-orange", "#F26522", lambda t: one_d(t)),
    ("1d-green", "#1FA84A", lambda t: one_d(t)),
    ("1d-teal", "#008C94", lambda t: one_d(t)),
    ("1d-cyan", "#00A9CE", lambda t: one_d(t)),
    ("1d-blue", "#1450C8", lambda t: one_d(t)),
    ("1d-purple", "#6C2BD9", lambda t: one_d(t)),
    ("1d-pink", "#E93A8B", lambda t: one_d(t)),
    ("1d-black", "#111111", lambda t: one_d(t)),
    ("1d-white", "#FFFFFF", lambda t: one_d(t, mark="#E30613")),
    ("1d-gray", "#6B7280", lambda t: one_d(t)),
    ("play-purple", "#2A065A", lambda t: play_logo(t)),
    ("play-1-purple", "#1B0440", lambda t: one_play_logo(t)),
    ("letter-a", "#E30613", text_logo("A")),
    ("letter-b", "#F26522", text_logo("B")),
    ("letter-c", "#FFC400", text_logo("C")),
    ("letter-d", "#1FA84A", text_logo("D")),
    ("letter-e", "#008C94", text_logo("E")),
    ("letter-f", "#00A9CE", text_logo("F")),
    ("letter-g", "#1450C8", text_logo("G")),
    ("letter-h", "#6C2BD9", text_logo("H")),
    ("letter-i", "#E93A8B", text_logo("I")),
    ("letter-j", "#111111", text_logo("J")),
    ("letter-k", "#0F766E", text_logo("K")),
    ("letter-l", "#B45309", text_logo("L")),
    ("letter-m", "#BE185D", text_logo("M")),
    ("letter-n", "#1D4ED8", text_logo("N")),
    ("letter-o", "#15803D", text_logo("O")),
    ("letter-p", "#7C2D12", text_logo("P")),
    ("letter-q", "#E30613", text_logo("Q")),
    ("letter-r", "#F26522", text_logo("R")),
    ("letter-s", "#FFC400", text_logo("S")),
    ("letter-t", "#1FA84A", text_logo("T")),
    ("letter-u", "#008C94", text_logo("U")),
    ("letter-v", "#00A9CE", text_logo("V")),
    ("letter-w", "#1450C8", text_logo("W")),
    ("letter-x", "#6C2BD9", text_logo("X")),
    ("letter-y", "#E93A8B", text_logo("Y")),
    ("letter-z", "#111111", text_logo("Z")),
    ("number-0", "#00A9CE", text_logo("0")),
    ("number-1", "#1450C8", text_logo("1")),
    ("number-2", "#6C2BD9", text_logo("2")),
    ("number-3", "#E93A8B", text_logo("3")),
    ("number-4", "#111111", text_logo("4")),
    ("number-5", "#0F766E", text_logo("5")),
    ("number-6", "#B45309", text_logo("6")),
    ("number-7", "#BE185D", text_logo("7")),
    ("number-8", "#1D4ED8", text_logo("8")),
    ("number-9", "#15803D", text_logo("9")),
    ("ordinal-1st", "#111111", text_logo("1st")),
    ("ordinal-2nd", "#0F766E", text_logo("2nd")),
    ("ordinal-3rd", "#B45309", text_logo("3rd")),
    ("ordinal-4th", "#BE185D", text_logo("4th")),
    ("ordinal-5th", "#1D4ED8", text_logo("5th")),
    ("ordinal-6th", "#15803D", text_logo("6th")),
    ("ordinal-7th", "#7C2D12", text_logo("7th")),
    ("ordinal-8th", "#E30613", text_logo("8th")),
    ("ordinal-9th", "#F26522", text_logo("9th")),
    ("ordinal-10th", "#FFC400", text_logo("10th")),
]
IDS = [i[0] for i in ICONS]
SCANLINES = {}

def rid(icon_id):
    return icon_id.replace("-", "_")
def name(icon_id):
    return f"ic_launcher_alt_{rid(icon_id)}"

def tile_layers(icon_id, tile):
    """Background layers: the 108 tile as (fill, d, evenodd, transform)."""
    return [(tile, "M0 0H108V108H0Z", False, "")]

# ---- VectorDrawable writers ------------------------------------------------------------------
NS = 'xmlns:android="http://schemas.android.com/apk/res/android"'
HEAD = '<?xml version="1.0" encoding="utf-8"?>\n<!-- Generated by scripts/build-app-icons.py. Do not edit. -->\n'
def n3(v):
    return num(v, 3)

def vd_path(fill, d, eo, indent):
    ft = ' android:fillType="evenOdd"' if eo else ""
    return f'{indent}<path android:fillColor="{fill}"{ft} android:pathData="{compact(d)}"/>\n'

def group_attrs(tf):
    s, tx, ty = parse_tf(tf)
    return (f'android:translateX="{n3(tx)}" android:translateY="{n3(ty)}" '
            f'android:scaleX="{num(s, 5)}" android:scaleY="{num(s, 5)}"')

def vd_layers(layers, indent="    "):
    """Layers as <path> (no transform) or <group> + <path> (translate + uniform scale)."""
    out = ""
    for fill, d, eo, tf in layers:
        if not tf:
            out += vd_path(fill, d, eo, indent)
            continue
        out += f'{indent}<group {group_attrs(tf)}>\n{vd_path(fill, d, eo, indent + "    ")}{indent}</group>\n'
    return out

def vd(layers, size_dp=108, viewport=108, inner_translate=0):
    head = (f'{HEAD}<vector {NS}\n    android:width="{size_dp}dp"\n    android:height="{size_dp}dp"\n'
            f'    android:viewportWidth="{viewport}"\n    android:viewportHeight="{viewport}">\n')
    if inner_translate:
        body = (f'    <group android:translateX="{inner_translate}" android:translateY="{inner_translate}">\n'
                f'{vd_layers(layers, "        ")}    </group>\n')
    else:
        body = vd_layers(layers)
    return head + body + "</vector>\n"

def color_name(hexv):
    return f"ic_launcher_alt_bg_{hexv.lstrip('#').upper()}"

def adaptive(bg_ref, fg, mono):
    return (f'{HEAD}<adaptive-icon {NS}>\n'
            f'    <background android:drawable="{bg_ref}" />\n'
            f'    <foreground android:drawable="@drawable/{fg}" />\n'
            f'    <monochrome android:drawable="@drawable/{mono}" />\n'
            f'</adaptive-icon>\n')

# ---- previews.ts -----------------------------------------------------------------------------
def write(path, text):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w") as f:
        f.write(text)

def main():
    for sub in ("drawable", "mipmap-anydpi", "mipmap-anydpi-v26", "values"):
        d = os.path.join(OUT, sub)
        if os.path.isdir(d):
            for fn in os.listdir(d):
                if fn.startswith("ic_launcher_alt_"):
                    os.remove(os.path.join(d, fn))
    files, colors, preview_rows = {}, {}, {}
    owner = {}                       # drawable text -> the resource name it was first written under
    def share(text, wanted):
        """Write a drawable once; later icons with the same content reuse the first name."""
        if text not in owner:
            owner[text] = wanted
            files[f"drawable/{wanted}.xml"] = text
        return owner[text]
    for icon_id, tile, build in ICONS:
        layers, mono, mkey = build(tile)
        r, base = rid(icon_id), name(icon_id)
        bg = tile_layers(icon_id, tile)
        fg = share(vd(layers), f"{base}_fg")
        mn = share(vd([("#FFFFFF", d, eo, tf) for d, eo, tf in mono]), f"ic_launcher_alt_mono_{mkey}")
        if len(bg) == 1:             # one solid colour: a <color> resource, not a vector
            colors[color_name(tile)] = tile.upper()
            bg_ref = f"@color/{color_name(tile)}"
        else:
            bg_ref = f"@drawable/{share(vd(bg), f'{base}_bg')}"
        files[f"mipmap-anydpi-v26/{base}.xml"] = adaptive(bg_ref, fg, mn)
        # API 24-25: tile + artwork in one 48dp vector whose viewport is the middle 72 of 108.
        files[f"mipmap-anydpi/{base}.xml"] = vd(bg + layers, size_dp=48, viewport=72, inner_translate=-18)
        preview_rows[icon_id] = bg + layers
    files["values/ic_launcher_alt_colors.xml"] = (
        f'{HEAD}<resources>\n' + "".join(f'    <color name="{k}">{colors[k]}</color>\n' for k in sorted(colors)) + "</resources>\n")
    total = 0
    for rel, text in files.items():
        write(os.path.join(OUT, rel), text)
        total += len(text.encode())

    # previews.ts: each distinct shape and transform once, then one row of [fill, shape, evenodd, transform?] per icon.
    shapes, tfs = {}, {}
    def sref(table, key, prefix):
        if key not in table: table[key] = f"{prefix}{len(table)}"
        return table[key]
    rows = []
    for icon_id, layers in preview_rows.items():
        parts = []
        for fill, d, eo, tf in layers:
            row = f"['{fill}', {sref(shapes, compact(d), 'd')}, {'true' if eo else 'false'}"
            if tf:
                s_, tx_, ty_ = parse_tf(tf)
                row += f", {sref(tfs, tf, 't')}"
            parts.append(row + "]")
        rows.append(f"  '{icon_id}': [\n" + "".join(f"    {p},\n" for p in parts) + "  ],\n")
    ts = ["// Generated by scripts/build-app-icons.py. Do not edit.\n",
          "// Preview artwork for Settings > Appearance > App icon, in the same 108 x 108 space as the launcher\n",
          "// icons. Each shape is written once and shared by every icon that uses it. A layer is\n",
          "// [fill, shape, evenodd, transform?]; draw it as a <Path transform={transform}>. These colours belong to\n",
          "// the icons themselves, not to the app theme.\n\n"]
    ts += [f"const {n} = '{k}';\n" for k, n in shapes.items()]
    ts.append("\n")
    ts += [f"const {n} = '{k}';\n" for k, n in tfs.items()]
    ts += ["\n/** One filled path: [fill, path data, evenodd, optional SVG transform]. */\n",
           "export type PreviewLayer = readonly [fill: string, d: string, evenOdd: boolean, transform?: string];\n\n",
           "/** The part of the 108 square a launcher shows (the middle 72). Draw each preview with this viewBox. */\n",
           "export const APP_ICON_PREVIEW_VIEWBOX = '18 18 72 72';\n\n",
           "export const APP_ICON_PREVIEWS: Readonly<Record<string, readonly PreviewLayer[]>> = {\n"]
    ts += rows
    ts.append("};\n")
    text = "".join(ts)
    write(os.path.join(OUT, "previews.ts"), text)
    print(f"{len(ICONS)} icons, {len(files)} files, {total} bytes of XML, previews.ts {len(text.encode())} bytes")

if __name__ == "__main__":
    main()
