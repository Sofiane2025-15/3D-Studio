#!/usr/bin/env python3
"""Generate the default 'event_stand.glb' asset (pure stdlib, no deps).

Builds a minimal, clean startup-style trade-show stand out of box primitives
and writes a spec-valid glTF 2.0 binary (.glb) file.
"""
import json
import os
import struct

OUT = os.path.normpath(os.path.join(os.path.dirname(__file__), "..", "public", "models", "event_stand.glb"))


def box_verts(sx, sy, sz):
    """24-vertex (4 per face, outward CCW winding) unit box geometry."""
    hx, hy, hz = sx / 2.0, sy / 2.0, sz / 2.0
    faces = [
        ((hx, -hy, -hz), (hx, hy, -hz), (hx, hy, hz), (hx, -hy, hz)),    # +X
        ((-hx, -hy, hz), (-hx, hy, hz), (-hx, hy, -hz), (-hx, -hy, -hz)),  # -X
        ((-hx, hy, hz), (hx, hy, hz), (hx, hy, -hz), (-hx, hy, -hz)),     # +Y
        ((-hx, -hy, -hz), (hx, -hy, -hz), (hx, -hy, hz), (-hx, -hy, hz)),  # -Y
        ((-hx, -hy, hz), (hx, -hy, hz), (hx, hy, hz), (-hx, hy, hz)),     # +Z
        ((hx, -hy, -hz), (-hx, -hy, -hz), (-hx, hy, -hz), (hx, hy, -hz)),  # -Z
    ]
    normals = [(1, 0, 0), (-1, 0, 0), (0, 1, 0), (0, -1, 0), (0, 0, 1), (0, 0, -1)]
    pos, nrm, idx = [], [], []
    for face, n in zip(faces, normals):
        base = len(pos) // 3
        for v in face:
            pos.extend(v)
        for _ in face:
            nrm.extend(n)
        idx.extend([base, base + 1, base + 2, base, base + 2, base + 3])
    return pos, nrm, idx


def hex2rgb(h):
    h = h.lstrip("#")
    return tuple(int(h[i:i + 2], 16) / 255.0 for i in (0, 2, 4))


# name, size, position, color, roughness, metalness, [emissive, emissiveIntensity]
PARTS = [
    ("platform",        (4.0, 0.08, 3.0),    (0, 0.04, 0),          "#181b2e", 0.55, 0.10),
    ("back_wall",       (4.0, 2.5, 0.08),    (0, 1.33, -1.46),      "#f4f5f9", 0.90, 0.00),
    ("left_wall",       (0.08, 2.5, 3.0),    (-1.96, 1.33, 0),      "#f4f5f9", 0.90, 0.00),
    ("header",          (4.0, 0.6, 0.12),    (0, 2.28, -1.40),      "#4f46e5", 0.35, 0.10),
    ("light_strip",     (3.9, 0.05, 0.04),   (0, 1.95, -1.39),      "#eef2ff", 0.40, 0.00, "#c7d2fe", 1.0),
    ("logo_panel",      (1.7, 0.9, 0.04),    (-0.15, 1.35, -1.41),  "#7c3aed", 0.30, 0.15),
    ("counter_body",    (1.9, 0.95, 0.55),   (0.5, 0.555, 0.6),     "#ffffff", 0.50, 0.00),
    ("counter_top",     (2.05, 0.06, 0.7),   (0.5, 1.06, 0.6),      "#d9cfc3", 0.70, 0.00),
    ("counter_accent",  (1.9, 0.1, 0.02),    (0.5, 0.78, 0.886),    "#22d3ee", 0.40, 0.20),
    ("totem_a",         (0.55, 1.9, 0.16),   (-1.35, 1.03, 0.9),    "#4f46e5", 0.35, 0.10),
    ("totem_screen",    (0.45, 1.1, 0.03),   (-1.35, 1.28, 1.0),    "#0b1020", 0.30, 0.00, "#38bdf8", 0.8),
    ("poster_a",        (0.6, 1.5, 0.05),    (0.85, 1.05, -1.395),  "#22d3ee", 0.50, 0.00),
    ("poster_b",        (0.6, 1.5, 0.05),    (1.45, 1.05, -1.395),  "#a78bfa", 0.50, 0.00),
    ("table",           (0.7, 0.75, 0.7),    (-0.85, 0.455, 0.85),  "#e5e7eb", 0.60, 0.00),
]


def main():
    mat_defs, mat_idx = [], {}
    buffer_views, accessors, meshes, nodes = [], [], [], []
    offset = 0

    def mat_for(color_hex, rough, metal, emissive=None, em=0.0):
        key = (color_hex, round(rough, 3), round(metal, 3), emissive, round(em, 3))
        if key in mat_idx:
            return mat_idx[key]
        m = {
            "pbrMetallicRoughness": {
                "baseColorFactor": list(hex2rgb(color_hex)) + [1.0],
                "metallicFactor": metal,
                "roughnessFactor": rough,
            }
        }
        if emissive:
            m["emissiveFactor"] = [min(1.0, c * em) for c in hex2rgb(emissive)]
        mat_idx[key] = len(mat_defs)
        mat_defs.append(m)
        return mat_idx[key]

    def add_box(part):
        nonlocal offset
        (name, size, pos, color, rough, metal) = part[:6]
        emissive, em = (part[6], part[7]) if len(part) > 7 else (None, 0.0)
        pos_v, nrm_v, idx_v = box_verts(*size)
        pos_b = struct.pack("<%df" % len(pos_v), *pos_v)
        nrm_b = struct.pack("<%df" % len(nrm_v), *nrm_v)
        idx_b = struct.pack("<%dH" % len(idx_v), *idx_v)
        idx_b += b"\0" * ((4 - len(idx_b) % 4) % 4)
        for data, target in ((pos_b, 34962), (nrm_b, 34962), (idx_b, 34963)):
            buffer_views.append({"buffer": 0, "byteOffset": offset, "byteLength": len(data), "target": target})
            offset += len(data)
        mins = [min(pos_v[3 * j + a] for j in range(24)) for a in range(3)]
        maxs = [max(pos_v[3 * j + a] for j in range(24)) for a in range(3)]
        pos_view = len(buffer_views) - 3
        accessors.append({"bufferView": pos_view, "componentType": 5126, "count": 24,
                          "type": "VEC3", "min": mins, "max": maxs})
        accessors.append({"bufferView": pos_view + 1, "componentType": 5126, "count": 24, "type": "VEC3"})
        accessors.append({"bufferView": pos_view + 2, "componentType": 5123, "count": 36, "type": "SCALAR"})
        meshes.append({"name": name, "primitives": [{
            "attributes": {"POSITION": 0, "NORMAL": 1}, "indices": 2,
            "material": mat_for(color, rough, metal, emissive, em), "mode": 4}]})
        nodes.append({"name": name, "mesh": len(meshes) - 1, "translation": list(pos)})

    for part in PARTS:
        add_box(part)

    gltf = {
        "asset": {"version": "2.0", "generator": "standio"},
        "scene": 0,
        "scenes": [{"name": "EventStand", "nodes": list(range(len(nodes)))}],
        "nodes": nodes,
        "meshes": meshes,
        "materials": mat_defs,
        "accessors": accessors,
        "bufferViews": buffer_views,
        "buffers": [{"byteLength": offset}],
    }

    json_bytes = json.dumps(gltf, separators=(",", ":")).encode("utf-8")
    json_bytes += b" " * ((4 - len(json_bytes) % 4) % 4)
    bin_data = bytes(offset)  # content is all zeros/unused placeholder — see note
    # NOTE: we must embed REAL binary data. Rebuild binary from the views:
    bin_data = bytearray(offset)
    for i, bv in enumerate(buffer_views):
        pass  # placeholder; real data re-packed below
    # Simpler: rebuild by re-emitting in the same order
    bin_data = bytearray()
    for i, part in enumerate(PARTS):
        pos_v, nrm_v, idx_v = box_verts(*part[1])
        bin_data += struct.pack("<%df" % len(pos_v), *pos_v)
        bin_data += struct.pack("<%df" % len(nrm_v), *nrm_v)
        idx_b = struct.pack("<%dH" % len(idx_v), *idx_v)
        bin_data += idx_b + b"\0" * ((4 - len(idx_b) % 4) % 4)
    assert len(bin_data) == offset, (len(bin_data), offset)

    json_padded = json_bytes
    bin_padded = bytes(bin_data) + b"\0" * ((4 - len(bin_data) % 4) % 4)
    total = 12 + 8 + len(json_padded) + 8 + len(bin_padded)
    out = struct.pack("<III", 0x46546C67, 2, total)
    out += struct.pack("<II", len(json_padded), 0x4E4F534A) + json_padded
    out += struct.pack("<II", len(bin_padded), 0x004E4942) + bin_padded

    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    with open(OUT, "wb") as f:
        f.write(out)

    # ---------- self-validation ----------
    data = open(OUT, "rb").read()
    assert data[:4] == b"glTF" and struct.unpack("<I", data[4:8])[0] == 2
    assert struct.unpack("<I", data[8:12])[0] == len(data)
    jlen, jtype = struct.unpack("<II", data[12:20])
    gj = json.loads(data[20:20 + jlen].decode("utf-8"))
    blen, btype = struct.unpack("<II", data[20 + jlen:28 + jlen])
    assert jtype == 0x4E4F534A and btype == 0x004E4942
    assert gj["buffers"][0]["byteLength"] <= blen
    COMP = {5126: 4, 5123: 2, 5125: 2}
    TSIZE = {"SCALAR": 1, "VEC3": 3}
    for acc in gj["accessors"]:
        bv = gj["bufferViews"][acc["bufferView"]]
        need = acc["count"] * COMP[acc["componentType"]] * TSIZE[acc["type"]]
        assert need <= bv["byteLength"], ("accessor overflow", acc, bv)
    print("OK wrote %s (%d bytes, %d boxes, %d materials)" % (OUT, len(data), len(gj["meshes"]), len(gj["materials"])))


if __name__ == "__main__":
    main()
