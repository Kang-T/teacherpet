"""Build sculpted cute figurine pig.glb & spotted piglet.glb for TeacherPet 3D v2.5.

Draw-call optimized: snout + nostrils + rosy cheek blush are merged directly into pig_skull,
and glossy catchlights are baked into pig_eye_L/R (cuts ~7 runtime draw calls per pig!).
"""
import math
import os
import sys
import bpy
import bmesh
from mathutils import Vector, Matrix

sys.path.insert(0, os.path.dirname(__file__))
import bird_common as BC

PINK = BC.hex_rgba(0xF7BFC0)
BELLY = BC.hex_rgba(0xFDE0DC)
SNOUT = BC.hex_rgba(0xF19896)
NOSTRIL = BC.hex_rgba(0x6E3733)
HOOF = BC.hex_rgba(0x5E3C32)
EAR_INNER = BC.hex_rgba(0xF7A4AE)
EYE_DARK = BC.hex_rgba(0x2B1912)
EYE_GLINT = (1.0, 0.99, 0.97, 1.0)
CHEEK = BC.hex_rgba(0xF26D8A)
SPOT_BROWN = BC.hex_rgba(0x885334)


def lerp(a, b, t):
    return BC.lerp_rgba(a, b, t)


def spot_weight(x, y, z, spots):
    w = 0.0
    for sx, sy, sz, sr in spots:
        d = math.sqrt((x - sx) ** 2 + (y - sy) ** 2 + (z - sz) ** 2)
        if d < sr:
            w = max(w, min(1.0, (sr - d) / (sr * 0.28)))
    return w


def build_torso(mat, spotted=False):
    bm = bmesh.new()
    spots = [
        (0.46, 1.66, -0.30, 0.64),
        (-0.56, 1.48, 0.46, 0.54),
        (0.12, 1.54, -1.02, 0.50),
        (0.54, 1.36, 0.52, 0.44),
    ] if spotted else []

    def chubby_pig(x, y, z, _th, _ph):
        rump = 1.0 + 0.06 * max(0.0, -z / 1.4)
        return (x * rump, y, z)

    BC.add_ellipsoid_to_bm(bm, 18, 11, 1.02, 0.90, 1.46, Matrix.Translation((0.0, 1.15, 0.0)), chubby_pig)

    def torso_col(tx, ty, tz):
        c = PINK
        if ty < 1.15 and abs(tz) < 1.38:
            c = lerp(PINK, BELLY, max(0.0, min(1.0, (1.15 - ty) / 0.52)) * 0.88)
        if spots:
            sw = spot_weight(tx, ty, tz, spots)
            if sw > 0:
                c = lerp(c, SPOT_BROWN, sw * 0.92)
        ao = 0.0
        if ty < 0.78:
            ao = max(ao, min(1.0, (0.78 - ty) / 0.58) * 0.28)
        if tz > 1.05 and ty > 0.85:
            ao = max(ao, min(1.0, (tz - 1.05) / 0.45) * 0.16)
        if ao > 0:
            sh = (0.84, 0.63, 0.61, 1.0)
            c = tuple(c[i] * ((1.0 - ao) + sh[i] * ao) if i < 3 else 1.0 for i in range(4))
        return c

    BC.link_obj("pig_torso", bm, mat, True, torso_col)


def build_skull_merged(mat, spotted=False):
    bm = bmesh.new()
    st = {}

    def chubby_head(x, y, z, _th, _ph):
        cheek = 1.0 + (0.09 if y < 0.05 else 0.0)
        return (x * cheek, y, z)

    BC.add_ellipsoid_to_bm(bm, 16, 10, 0.64, 0.60, 0.61, None, chubby_head)
    layer = bm.faces.layers.int.new("cidx")
    pal = st.setdefault("_pal", [(1.0, 1.0, 1.0, 1.0)])
    for f in bm.faces:
        f[layer] = -1

    BC.add_capped_cyl(bm, (0.0, -0.10, 0.48), (0.0, -0.10, 0.74), 0.34, 0.30, 14)
    BC._paint_new_faces(bm, st, SNOUT)

    for sx in (-1, 1):
        BC.add_capped_cyl(bm, (sx * 0.11, -0.10, 0.72), (sx * 0.11, -0.10, 0.77), 0.055, 0.052, 7)
    BC._paint_new_faces(bm, st, NOSTRIL)

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    layer = bm.faces.layers.int.get("cidx")
    face_idxs = [f[layer] for f in bm.faces]
    mesh = bpy.data.meshes.new("pig_skull")
    bm.to_mesh(mesh)
    bm.free()

    attr = mesh.color_attributes.new(name="Color", type="BYTE_COLOR", domain="CORNER")
    verts = mesh.vertices
    head_spots = [(0.34, 0.36, 0.18, 0.40), (-0.36, 0.28, 0.22, 0.28)] if spotted else []
    for pi, poly in enumerate(mesh.polygons):
        fi = face_idxs[pi]
        if fi > 0 and fi < len(pal):
            fixed = BC.col_linear(pal[fi])
            for li in poly.loop_indices:
                attr.data[li].color = fixed
            continue
        for li in poly.loop_indices:
            v = verts[mesh.loops[li].vertex_index].co
            tx, ty, tz = v.x, v.z, -v.y
            c = PINK
            for sx in (-1, 1):
                dx = (tx - sx * 0.36) / 0.23
                dy = (ty + 0.06) / 0.17
                dz = (tz - 0.44) / 0.28
                d = math.sqrt(dx * dx + dy * dy + dz * dz)
                if d < 1.0 and tz > 0.16:
                    c = lerp(c, CHEEK, ((1.0 - d) ** 1.15) * 0.94)
            if head_spots:
                sw = spot_weight(tx, ty, tz, head_spots)
                if sw > 0:
                    c = lerp(c, SPOT_BROWN, sw * 0.9)
            ao = min(1.0, max(0.0, (-0.14 - ty) / 0.50)) * 0.24
            sh = (0.84, 0.63, 0.61, 1.0)
            c = tuple(c[i] * ((1.0 - ao) + sh[i] * ao) if i < 3 else 1.0 for i in range(4))
            attr.data[li].color = BC.col_linear(c)

    obj = bpy.data.objects.new("pig_skull", mesh)
    obj.data.materials.append(mat)
    for p in obj.data.polygons:
        p.use_smooth = True
    bpy.context.collection.objects.link(obj)


def build_ear(name, side, mat, spotted=False):
    bm = bmesh.new()
    m = Matrix.Translation((0.0, 0.18, 0.05)) @ Matrix.Rotation(0.62, 4, "X") @ Matrix.Rotation(side * -0.40, 4, "Z")
    BC.add_ellipsoid_to_bm(bm, 10, 6, 0.22, 0.26, 0.068, m, lambda x, y, z, _t, _p: (x * (1.0 - max(0.0, y) * 1.4), y, z))
    base_col = SPOT_BROWN if (spotted and side > 0) else PINK
    def ear_col(_tx, _ty, tz):
        return EAR_INNER if tz > 0.065 else base_col
    BC.link_obj(name, bm, mat, True, ear_col)


def build_leg(name, mat):
    bm = bmesh.new()
    st = {}
    BC.add_capped_cyl(bm, (0.0, -0.005, 0.0), (0.0, -0.52, 0.0), 0.21, 0.185, 10)
    BC._paint_new_faces(bm, st, PINK)
    BC.add_capped_cyl(bm, (0.0, -0.51, 0.0), (0.0, -0.64, 0.0), 0.195, 0.205, 10)
    BC._paint_new_faces(bm, st, HOOF)
    BC._link_layered(name, bm, st, mat, True)


def build_tail(mat):
    bm = bmesh.new()
    major, minor, segs_u, segs_v = 0.135, 0.048, 12, 6
    rings = []
    for iu in range(segs_u + 1):
        th = (iu / segs_u) * math.pi * 1.7
        cy, cz = math.sin(th) * major, -math.cos(th) * major
        row = []
        for iv in range(segs_v):
            ph = iv / segs_v * math.tau
            ny, nz, nx = math.sin(th) * math.cos(ph), -math.cos(th) * math.cos(ph), math.sin(ph)
            row.append(bm.verts.new(BC.t2b(nx * minor, cy + ny * minor, cz + nz * minor)))
        rings.append(row)
    for iu in range(segs_u):
        for iv in range(segs_v):
            nv = (iv + 1) % segs_v
            bm.faces.new((rings[iu][iv], rings[iu + 1][iv], rings[iu + 1][nv], rings[iu][nv]))
    bm.faces.new(list(reversed(rings[0])))
    bm.faces.new(rings[-1])
    BC.link_obj("pig_tail", bm, mat, True)


def build_eye(name, side, mat):
    bm = bmesh.new()
    r = 0.088
    def eye_col(tx, ty, tz):
        if tz > r * 0.45 and ty > r * 0.16 and abs(tx - side * 0.015) < 0.036:
            return EYE_GLINT
        return EYE_DARK
    BC.add_ellipsoid_to_bm(bm, 10, 6, r, r, r)
    BC.link_obj(name, bm, mat, True, eye_col)


def build_variant(filename, spotted):
    BC.clear_scene()
    os.makedirs(BC.OUT_DIR, exist_ok=True)
    out = os.path.join(BC.OUT_DIR, filename)

    vcol_mat = BC.make_vcol_material("pig_vcol_mat", roughness=0.82)
    snout_mat = BC.make_vcol_material("pig_snout_mat", roughness=0.68)
    skin_mat = BC.make_solid_material("pig_skin_mat", PINK, roughness=0.82)
    eye_mat = BC.make_vcol_material("pig_eye_mat", roughness=0.22)

    build_torso(vcol_mat, spotted)
    build_skull_merged(snout_mat, spotted)
    build_ear("pig_ear_L", -1, vcol_mat, spotted)
    build_ear("pig_ear_R", 1, vcol_mat, spotted)
    build_leg("pig_leg_FL", vcol_mat)
    build_leg("pig_leg_FR", vcol_mat)
    build_leg("pig_leg_BL", vcol_mat)
    build_leg("pig_leg_BR", vcol_mat)
    build_tail(skin_mat)
    build_eye("pig_eye_L", -1, eye_mat)
    build_eye("pig_eye_R", 1, eye_mat)

    bpy.ops.export_scene.gltf(
        filepath=out,
        export_format="GLB",
        export_yup=True,
        export_apply=True,
        export_texcoords=False,
        export_normals=True,
        export_materials="EXPORT",
        export_vertex_color="MATERIAL",
    )
    print(f"Exported {out} ({os.path.getsize(out)} bytes)")


def main():
    build_variant("pig.glb", False)
    build_variant("piglet.glb", True)


if __name__ == "__main__":
    main()
