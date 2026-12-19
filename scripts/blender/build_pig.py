"""Build cute low-poly pig.glb shared by sow, grower, and piglet stages.

Coordinate mapping (export_yup=True):
  Three.js (tx, ty, tz)  <-->  Blender (tx, -tz, ty)
All meshes are modeled at sow scale (k=1.0, headK=1.0) in their parent pivot frames so
pig3d.js can scale by SIZE[stage] and headK while preserving all animations and mud tinting.
"""
import math
import os
import sys
import bpy
import bmesh
from mathutils import Vector, Matrix

sys.path.insert(0, os.path.dirname(__file__))
import bird_common as BC

OUT_PATH = os.path.join(BC.OUT_DIR, "pig.glb")

PINK = BC.hex_rgba(0xF6BFB8)
BELLY = BC.hex_rgba(0xFBD9D3)
SNOUT = BC.hex_rgba(0xF19C98)
NOSTRIL = BC.hex_rgba(0x7A3E3A)
HOOF = BC.hex_rgba(0x5A3A30)
EYE_DARK = BC.hex_rgba(0x1E1410)
CHEEK = BC.hex_rgba(0xF58FA0)


def lerp_rgba(a, b, t):
    k = max(0.0, min(1.0, t))
    return tuple(a[i] * (1.0 - k) + b[i] * k for i in range(4))


def build_torso(mat):
    bm = bmesh.new()
    BC.add_ellipsoid_to_bm(bm, 14, 9, 1.0, 0.88, 1.45, Matrix.Translation((0.0, 1.15, 0.0)))

    def torso_col(_tx, ty, tz):
        # Soft lighter belly patch underneath
        if ty < 1.12 and abs(tz) < 1.35:
            w = max(0.0, min(1.0, (1.12 - ty) / 0.55))
            return lerp_rgba(PINK, BELLY, w * 0.85)
        return PINK

    BC.link_obj("pig_torso", bm, mat, True, torso_col)


def build_skull(mat):
    bm = bmesh.new()
    BC.add_ellipsoid_to_bm(bm, 12, 8, 0.62, 0.59, 0.59)
    BC.link_obj("pig_skull", bm, mat, True)


def build_snout(mat):
    bm = bmesh.new()
    # Flat snout disc pointing along +Z centered at local origin
    BC.add_capped_cyl(bm, (0.0, 0.0, -0.14), (0.0, 0.0, 0.14), 0.34, 0.30, 12)
    # 2 dark nostrils painted with vertex color
    loop_colors = []
    bm.faces.ensure_lookup_table()
    base_count = len(bm.faces)
    for _ in range(base_count):
        loop_colors.append(SNOUT)
    for sx in (-1, 1):
        before = len(bm.faces)
        BC.add_capped_cyl(bm, (sx * 0.11, 0.0, 0.12), (sx * 0.11, 0.0, 0.165), 0.055, 0.055, 6)
        bm.faces.ensure_lookup_table()
        for f in bm.faces[before:]:
            loop_colors.append(NOSTRIL)

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new("pig_snout")
    bm.to_mesh(mesh)
    bm.free()
    attr = mesh.color_attributes.new(name="Color", type="BYTE_COLOR", domain="CORNER")
    idx = 0
    for poly_i, poly in enumerate(mesh.polygons):
        col = BC.col_linear(loop_colors[poly_i] if poly_i < len(loop_colors) else SNOUT)
        for _ in poly.loop_indices:
            attr.data[idx].color = col
            idx += 1
    obj = bpy.data.objects.new("pig_snout", mesh)
    obj.data.materials.append(mat)
    for p in obj.data.polygons:
        p.use_smooth = True
    bpy.context.collection.objects.link(obj)


def build_ear(name, side, mat):
    bm = bmesh.new()
    segs = 4
    m = Matrix.Translation((0.0, 0.18, 0.05)) @ Matrix.Rotation(0.55, 4, "X") @ Matrix.Rotation(side * -0.35, 4, "Z")
    tip = bm.verts.new(BC.t2b(*(m @ Vector((0.0, 0.23, 0.0)))))
    ring = [bm.verts.new(BC.t2b(*(m @ Vector((math.cos(i / segs * math.tau) * 0.22, -0.23, math.sin(i / segs * math.tau) * 0.08))))) for i in range(segs)]
    for i in range(segs):
        ni = (i + 1) % segs
        bm.faces.new((ring[i], ring[ni], tip))
    bm.faces.new(list(reversed(ring)))
    BC.link_obj(name, bm, mat, True)


def build_leg(name, mat):
    bm = bmesh.new()
    loop_colors = []
    before = len(bm.faces)
    BC.add_capped_cyl(bm, (0.0, -0.005, 0.0), (0.0, -0.54, 0.0), 0.20, 0.18, 8)
    bm.faces.ensure_lookup_table()
    for _ in bm.faces[before:]:
        loop_colors.append(PINK)

    before2 = len(bm.faces)
    BC.add_capped_cyl(bm, (0.0, -0.53, 0.0), (0.0, -0.64, 0.0), 0.19, 0.20, 8)
    bm.faces.ensure_lookup_table()
    for _ in bm.faces[before2:]:
        loop_colors.append(HOOF)

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    attr = mesh.color_attributes.new(name="Color", type="BYTE_COLOR", domain="CORNER")
    idx = 0
    for poly_i, poly in enumerate(mesh.polygons):
        col = BC.col_linear(loop_colors[poly_i] if poly_i < len(loop_colors) else PINK)
        for _ in poly.loop_indices:
            attr.data[idx].color = col
            idx += 1
    obj = bpy.data.objects.new(name, mesh)
    obj.data.materials.append(mat)
    for p in obj.data.polygons:
        p.use_smooth = True
    bpy.context.collection.objects.link(obj)


def build_tail(mat):
    bm = bmesh.new()
    major = 0.13
    minor = 0.045
    segs_u = 10
    segs_v = 5
    rings = []
    for iu in range(segs_u + 1):
        th = (iu / segs_u) * math.pi * 1.6
        cx = 0.0
        cy = math.sin(th) * major
        cz = -math.cos(th) * major
        row = []
        for iv in range(segs_v):
            ph = iv / segs_v * math.tau
            ny = math.sin(th) * math.cos(ph)
            nz = -math.cos(th) * math.cos(ph)
            nx = math.sin(ph)
            row.append(bm.verts.new(BC.t2b(cx + nx * minor, cy + ny * minor, cz + nz * minor)))
        rings.append(row)
    for iu in range(segs_u):
        for iv in range(segs_v):
            nv = (iv + 1) % segs_v
            bm.faces.new((rings[iu][iv], rings[iu + 1][iv], rings[iu + 1][nv], rings[iu][nv]))
    bm.faces.new(list(reversed(rings[0])))
    bm.faces.new(rings[-1])
    BC.link_obj("pig_tail", bm, mat, True)


def build_eye(name, mat):
    bm = bmesh.new()
    BC.add_ellipsoid_to_bm(bm, 8, 5, 0.085, 0.085, 0.085)
    BC.link_obj(name, bm, mat, True)


def build_cheek(name, mat):
    bm = bmesh.new()
    BC.add_ellipsoid_to_bm(bm, 6, 4, 0.10, 0.06, 0.04)
    BC.link_obj(name, bm, mat, True)


def main():
    BC.clear_scene()
    os.makedirs(BC.OUT_DIR, exist_ok=True)

    torso_mat = BC.make_vcol_material("pig_torso_mat", roughness=0.85)
    skin_mat = BC.make_solid_material("pig_skin_mat", PINK, roughness=0.85)
    snout_mat = BC.make_vcol_material("pig_snout_mat", roughness=0.65)
    leg_mat = BC.make_vcol_material("pig_leg_mat", roughness=0.78)
    eye_mat = BC.make_solid_material("pig_eye_mat", EYE_DARK, roughness=0.28)
    cheek_mat = BC.make_solid_material("pig_cheek_mat", CHEEK, roughness=0.92)

    build_torso(torso_mat)
    build_skull(skin_mat)
    build_snout(snout_mat)
    build_ear("pig_ear_L", -1, skin_mat)
    build_ear("pig_ear_R", 1, skin_mat)
    build_leg("pig_leg_FL", leg_mat)
    build_leg("pig_leg_FR", leg_mat)
    build_leg("pig_leg_BL", leg_mat)
    build_leg("pig_leg_BR", leg_mat)
    build_tail(skin_mat)
    build_eye("pig_eye_L", eye_mat)
    build_eye("pig_eye_R", eye_mat)
    build_cheek("pig_cheek_L", cheek_mat)
    build_cheek("pig_cheek_R", cheek_mat)

    bpy.ops.export_scene.gltf(
        filepath=OUT_PATH,
        export_format="GLB",
        export_yup=True,
        export_apply=True,
        export_texcoords=False,
        export_normals=True,
        export_materials="EXPORT",
        export_vertex_color="MATERIAL",
    )
    print(f"Exported {OUT_PATH} ({os.path.getsize(OUT_PATH)} bytes)")


if __name__ == "__main__":
    main()
