"""Verify all 11 GLB models in src/renderer/models/ against Whalebook budgets (v2.5)."""
import json
import os
import struct
import sys

MODELS_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", "src", "renderer", "models"))

BIRD_NODES = [
    "chick_body", "chick_skull", "chick_wing_L", "chick_wing_R",
    "chick_beak_top", "chick_beak_bot", "chick_leg_L", "chick_leg_R",
    "chick_eye_L", "chick_eye_R", "chick_lid_top_L", "chick_lid_top_R",
    "chick_lid_bot_L", "chick_lid_bot_R", "chick_cheek_L", "chick_cheek_R",
]
PIG_NODES = [
    "pig_torso", "pig_skull", "pig_ear_L", "pig_ear_R",
    "pig_leg_FL", "pig_leg_FR", "pig_leg_BL", "pig_leg_BR",
    "pig_tail", "pig_eye_L", "pig_eye_R",
]
DIORAMA_PACKS = {"coop.glb", "pigsty.glb", "garden.glb", "props_diorama.glb"}

BUDGETS = {
    "egg.glb": {"max_tris": 600, "max_kb": 150.0, "max_images": 0, "required_nodes": ["egg_bottom", "egg_top", "egg_pip"], "require_vcol_on": ["egg_bottom", "egg_top"]},
    "chick.glb": {"max_tris": 2400, "max_kb": 150.0, "max_images": 0, "required_nodes": BIRD_NODES + ["chick_tuft"], "require_vcol_on": ["chick_body", "chick_skull", "chick_eye_L"]},
    "young.glb": {"max_tris": 2400, "max_kb": 150.0, "max_images": 0, "required_nodes": BIRD_NODES + ["chick_comb", "chick_tail"], "require_vcol_on": ["chick_body", "chick_skull", "chick_eye_L"]},
    "hen.glb": {"max_tris": 2500, "max_kb": 150.0, "max_images": 0, "required_nodes": BIRD_NODES + ["chick_comb", "chick_wattle", "chick_tail"], "require_vcol_on": ["chick_body", "chick_skull", "chick_eye_L"]},
    "rooster.glb": {"max_tris": 2900, "max_kb": 180.0, "max_images": 0, "required_nodes": BIRD_NODES + ["chick_comb", "chick_wattle", "chick_tail", "chick_ruff"], "require_vcol_on": ["chick_body", "chick_skull", "chick_tail", "chick_eye_L"]},
    "pig.glb": {"max_tris": 2200, "max_kb": 150.0, "max_images": 0, "required_nodes": PIG_NODES, "require_vcol_on": ["pig_torso", "pig_skull", "pig_leg_FL"]},
    "piglet.glb": {"max_tris": 2200, "max_kb": 150.0, "max_images": 0, "required_nodes": PIG_NODES, "require_vcol_on": ["pig_torso", "pig_skull", "pig_leg_FL"]},
    "coop.glb": {"max_tris": 4200, "max_kb": 280.0, "max_images": 0, "required_nodes": ["coop_body", "coop_roof", "coop_ridge"], "require_vcol_on": ["coop_body", "coop_roof"]},
    "pigsty.glb": {"max_tris": 4200, "max_kb": 280.0, "max_images": 0, "required_nodes": ["pigsty_shelter", "pigsty_straw", "pigsty_fence"], "require_vcol_on": ["pigsty_shelter", "pigsty_straw"]},
    "garden.glb": {"max_tris": 5600, "max_kb": 380.0, "max_images": 0, "required_nodes": ["garden_bed", "garden_sprouts", "garden_growing", "garden_ripe"], "require_vcol_on": ["garden_bed", "garden_ripe"]},
    "props_diorama.glb": {
        "max_tris": 4800, "max_kb": 300.0, "max_images": 0,
        "required_nodes": ["prop_nest", "prop_basket", "prop_perch", "prop_feeder", "prop_waterer", "prop_lamp_stand", "prop_dustpit", "prop_wormbucket", "prop_trough", "prop_wallow_rim"],
        "require_vcol_on": ["prop_nest", "prop_feeder"],
    },
}

CHAR_CAP_TRIS = 3000


def parse_glb(path):
    with open(path, "rb") as f:
        data = f.read()
    magic, version, length = struct.unpack_from("<III", data, 0)
    if magic != 0x46546C67 or version != 2 or length != len(data):
        raise ValueError(f"Invalid GLB: {path}")
    chunk_len, chunk_type = struct.unpack_from("<II", data, 12)
    if chunk_type != 0x4E4F534A:
        raise ValueError(f"First chunk not JSON: {path}")
    return json.loads(data[20:20 + chunk_len].decode("utf-8")), len(data)


def count_prim_tris(gltf, prim):
    mode = prim.get("mode", 4)
    acc = gltf.get("accessors", [])
    n = acc[prim["indices"]]["count"] if "indices" in prim else acc[prim["attributes"]["POSITION"]]["count"]
    return n // 3 if mode == 4 else (max(0, n - 2) if mode in (5, 6) else 0)


def check_model(filename, cfg):
    path = os.path.join(MODELS_DIR, filename)
    if not os.path.exists(path):
        return False, f"{filename}: MISSING", [f"Missing {path}"]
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
        mesh_info[nd.get("name") or f"mesh_{nd.get('mesh')}"] = (m_tris, has_vcol)
    errs = []
    if total_tris > cfg["max_tris"]:
        errs.append(f"tris {total_tris} > {cfg['max_tris']}")
    if filename not in DIORAMA_PACKS and total_tris > CHAR_CAP_TRIS:
        errs.append(f"char tris {total_tris} > {CHAR_CAP_TRIS}")
    if size_kb > cfg["max_kb"]:
        errs.append(f"size {size_kb:.2f}KB > {cfg['max_kb']:.1f}KB")
    if len(images) > cfg["max_images"]:
        errs.append(f"images {len(images)} > {cfg['max_images']}")
    miss = [nm for nm in cfg["required_nodes"] if nm not in node_map]
    if miss:
        errs.append(f"missing nodes: {miss}")
    for nm in cfg.get("require_vcol_on", []):
        if nm in mesh_info and not mesh_info[nm][1]:
            errs.append(f"missing COLOR_0 on {nm}")
    st = "PASS" if not errs else "FAIL"
    return not errs, f"| {filename} | {total_tris} / {cfg['max_tris']} | {size_kb:.2f} KB (b64 {b64_kb:.2f} KB) / {cfg['max_kb']:.0f} KB | {len(images)} | {len(node_map)} | {st} |", errs


def main():
    print("| Model | Tris (actual / budget) | Size | Images | Nodes | Status |")
    print("| :--- | :--- | :--- | :--- | :--- | :--- |")
    all_errs = []
    for fn, cfg in BUDGETS.items():
        ok, line, errs = check_model(fn, cfg)
        print(line)
        all_errs.extend([f"{fn}: {e}" for e in errs])
    if all_errs:
        print("\nBUDGET ERRORS:")
        for e in all_errs:
            print("  ERROR:", e)
        sys.exit(1)
    print("\nALL GLB BUDGET CHECKS PASSED")


if __name__ == "__main__":
    main()
