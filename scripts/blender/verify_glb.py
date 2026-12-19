"""Verify all generated .glb assets against Whalebook low-power budgets.

Uses Python standard library only (no pip packages).
Exits 0 if all checks pass, 1 if any budget or structural check fails.
"""
import json
import os
import struct
import sys

MODELS_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", "src", "renderer", "models"))

COMMON_BIRD_NODES = [
    "chick_body", "chick_skull", "chick_wing_L", "chick_wing_R",
    "chick_beak_top", "chick_beak_bot",
    "chick_leg_L", "chick_leg_R",
    "chick_eye_L", "chick_eye_R",
    "chick_lid_top_L", "chick_lid_top_R", "chick_lid_bot_L", "chick_lid_bot_R",
    "chick_cheek_L", "chick_cheek_R",
]

BUDGETS = {
    "egg.glb": {
        "max_tris": 600,
        "max_kb": 150.0,
        "max_images": 0,
        "required_nodes": [
            "egg_bottom", "egg_top", "egg_pip", "egg_beak",
            *[f"egg_crack_{i:02d}" for i in range(12)],
        ],
        "require_vcol_on": ["egg_bottom", "egg_top"],
    },
    "chick.glb": {
        "max_tris": 1500,
        "max_kb": 150.0,
        "max_images": 0,
        "required_nodes": COMMON_BIRD_NODES + ["chick_tuft"],
        "require_vcol_on": ["chick_body"],
    },
    "young.glb": {
        "max_tris": 1500,
        "max_kb": 150.0,
        "max_images": 0,
        "required_nodes": COMMON_BIRD_NODES + ["chick_comb", "chick_tail"],
        "require_vcol_on": ["chick_body"],
    },
    "hen.glb": {
        "max_tris": 1600,
        "max_kb": 150.0,
        "max_images": 0,
        "required_nodes": COMMON_BIRD_NODES + ["chick_comb", "chick_wattle", "chick_tail"],
        "require_vcol_on": ["chick_body"],
    },
    "rooster.glb": {
        "max_tris": 1900,
        "max_kb": 150.0,
        "max_images": 0,
        "required_nodes": COMMON_BIRD_NODES + ["chick_comb", "chick_wattle", "chick_tail", "chick_ruff"],
        "require_vcol_on": ["chick_body", "chick_tail"],
    },
    "pig.glb": {
        "max_tris": 1400,
        "max_kb": 150.0,
        "max_images": 0,
        "required_nodes": [
            "pig_torso", "pig_skull", "pig_snout", "pig_ear_L", "pig_ear_R",
            "pig_leg_FL", "pig_leg_FR", "pig_leg_BL", "pig_leg_BR",
            "pig_tail", "pig_eye_L", "pig_eye_R", "pig_cheek_L", "pig_cheek_R",
        ],
        "require_vcol_on": ["pig_torso", "pig_snout", "pig_leg_FL"],
    },
}



CHAR_CAP_TRIS = 3000


def parse_glb(path):
    with open(path, "rb") as f:
        data = f.read()
    magic, version, length = struct.unpack_from("<III", data, 0)
    if magic != 0x46546C67:
        raise ValueError(f"Invalid GLB magic: {hex(magic)}")
    if version != 2:
        raise ValueError(f"Unsupported glTF version: {version}")
    if length != len(data):
        raise ValueError(f"Header length {length} != file size {len(data)}")
    chunk_len, chunk_type = struct.unpack_from("<II", data, 12)
    if chunk_type != 0x4E4F534A:
        raise ValueError(f"First chunk is not JSON: {hex(chunk_type)}")
    gltf = json.loads(data[20:20 + chunk_len].decode("utf-8"))
    return gltf, len(data)


def count_prim_tris(gltf, prim):
    mode = prim.get("mode", 4)
    accessors = gltf.get("accessors", [])
    n = accessors[prim["indices"]]["count"] if "indices" in prim else accessors[prim["attributes"]["POSITION"]]["count"]
    if mode == 4:
        return n // 3
    if mode in (5, 6):
        return max(0, n - 2)
    return 0


def check_model(filename, cfg):
    path = os.path.join(MODELS_DIR, filename)
    errors = []
    if not os.path.exists(path):
        return False, f"{filename}: MISSING ({path})", [f"Missing {path}"]

    gltf, size_bytes = parse_glb(path)
    size_kb = size_bytes / 1024.0
    b64_kb = ((size_bytes + 2) // 3 * 4) / 1024.0
    nodes = gltf.get("nodes", [])
    meshes = gltf.get("meshes", [])
    images = gltf.get("images", [])

    node_map = {n.get("name"): n for n in nodes if n.get("name")}
    total_tris = 0
    mesh_info = {}
    for nd in nodes:
        if "mesh" not in nd:
            continue
        m = meshes[nd["mesh"]]
        m_tris = sum(count_prim_tris(gltf, p) for p in m.get("primitives", []))
        has_vcol = any("COLOR_0" in p.get("attributes", {}) for p in m.get("primitives", []))
        total_tris += m_tris
        nm = nd.get("name") or f"mesh_{nd.get('mesh')}"
        mesh_info[nm] = (m_tris, has_vcol)

    max_tris = cfg["max_tris"]
    max_kb = cfg["max_kb"]
    max_img = cfg["max_images"]
    if total_tris > max_tris:
        errors.append(f"tris {total_tris} > budget {max_tris}")
    if total_tris > CHAR_CAP_TRIS:
        errors.append(f"tris {total_tris} > global cap {CHAR_CAP_TRIS}")
    if size_kb > max_kb:
        errors.append(f"size {size_kb:.2f}KB > budget {max_kb:.1f}KB")
    if len(images) > max_img:
        errors.append(f"images {len(images)} > budget {max_img}")

    missing_nodes = [nm for nm in cfg["required_nodes"] if nm not in node_map]
    if missing_nodes:
        errors.append(f"missing nodes: {missing_nodes}")

    for nm in cfg.get("require_vcol_on", []):
        if nm in mesh_info and not mesh_info[nm][1]:
            errors.append(f"missing COLOR_0 vertex color on {nm}")

    ok = len(errors) == 0
    status = "PASS" if ok else "FAIL"
    summary = (
        f"| {filename} | {total_tris} / {max_tris} | "
        f"{size_kb:.2f} KB (b64 {b64_kb:.2f} KB) / {max_kb:.0f} KB | "
        f"{len(images)} | {len(node_map)} | {status} |"
    )
    return ok, summary, errors


def main():
    print("| Model | Tris (actual / budget) | Size | Images | Nodes | Status |")
    print("| :--- | :--- | :--- | :--- | :--- | :--- |")
    all_errors = []
    for fn, cfg in BUDGETS.items():
        ok, report, errs = check_model(fn, cfg)
        print(report)
        if not ok:
            all_errors.extend([f"{fn}: {e}" for e in errs])
    if all_errors:
        print("\nBUDGET ERRORS:")
        for e in all_errors:
            print("  ERROR:", e)
        sys.exit(1)
    print("\nALL GLB BUDGET CHECKS PASSED")


if __name__ == "__main__":
    main()
