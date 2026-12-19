"""Shared low-poly cute Blender bpy builder for chicken lifecycle stages (chick/young/hen/rooster).

Coordinate mapping (export_yup=True):
  Three.js (tx, ty, tz)  <-->  Blender (tx, -tz, ty)
"""
import math
import os
import bpy
import bmesh
from mathutils import Vector, Matrix

OUT_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", "src", "renderer", "models"))

BEAK_TOP = (1.0, 0.5804, 0.2196, 1.0)      # #FF9438
BEAK_BOT = (0.8784, 0.4627, 0.1216, 1.0)   # #E0761F
LEG_ORANGE = (0.9686, 0.6353, 0.2275, 1.0) # #F7A23A
EYE_DARK = (0.1176, 0.0784, 0.0627, 1.0)   # #1E1410
CHEEK_PINK = (1.0, 0.6157, 0.6902, 1.0)    # #FF9DB0
COMB_RED = (0.9098, 0.1961, 0.2353, 1.0)   # #E8323C
ROOSTER_TEALS = [
    (0.1843, 0.4196, 0.3098, 1.0),         # #2F6B4F
    (0.1216, 0.3059, 0.2275, 1.0),         # #1F4E3A
    (0.2431, 0.4902, 0.3529, 1.0),         # #3E7D5A
    (0.1412, 0.3216, 0.2471, 1.0),         # #24523F
    (0.1843, 0.4196, 0.3098, 1.0),         # #2F6B4F
]


def hex_rgba(h):
    return (((h >> 16) & 255) / 255.0, ((h >> 8) & 255) / 255.0, (h & 255) / 255.0, 1.0)


def t2b(tx, ty, tz):
    return Vector((tx, -tz, ty))


def srgb_to_linear(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def col_linear(rgba):
    return (srgb_to_linear(rgba[0]), srgb_to_linear(rgba[1]), srgb_to_linear(rgba[2]), rgba[3])


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def make_vcol_material(name, roughness=0.86, double_sided=False):
    mat = bpy.data.materials.new(name=name)
    mat.use_backface_culling = not double_sided
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = 0.0
    vcol = nt.nodes.new("ShaderNodeVertexColor")
    vcol.layer_name = "Color"
    nt.links.new(vcol.outputs["Color"], bsdf.inputs["Base Color"])
    return mat


def make_solid_material(name, rgba, roughness=0.65, double_sided=False):
    mat = bpy.data.materials.new(name=name)
    mat.use_backface_culling = not double_sided
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = col_linear(rgba)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = 0.0
    return mat


def paint_mesh_vcol(mesh, color_fn):
    attr = mesh.color_attributes.new(name="Color", type="BYTE_COLOR", domain="CORNER")
    verts = mesh.vertices
    for poly in mesh.polygons:
        for loop_idx in poly.loop_indices:
            v = verts[mesh.loops[loop_idx].vertex_index].co
            tx, ty, tz = v.x, v.z, -v.y
            attr.data[loop_idx].color = col_linear(color_fn(tx, ty, tz))


def link_obj(name, bm, mat, smooth=True, color_fn=None):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    if color_fn is not None:
        paint_mesh_vcol(mesh, color_fn)
    obj = bpy.data.objects.new(name, mesh)
    obj.data.materials.append(mat)
    if smooth:
        for p in obj.data.polygons:
            p.use_smooth = True
    bpy.context.collection.objects.link(obj)
    return obj


def add_ellipsoid_to_bm(bm, seg_u, seg_v, rx, ry, rz, matrix=None, shape_fn=None):
    xform = matrix if matrix is not None else Matrix.Identity(4)

    def xpt(x, y, z):
        p = xform @ Vector((x, y, z))
        return t2b(p.x, p.y, p.z)

    top = bm.verts.new(xpt(0.0, ry, 0.0))
    rings = []
    for iv in range(1, seg_v):
        th = iv / seg_v * math.pi
        st, ct = math.sin(th), math.cos(th)
        row = []
        for iu in range(seg_u):
            ph = iu / seg_u * math.tau
            x, y, z = rx * st * math.cos(ph), ry * ct, rz * st * math.sin(ph)
            if shape_fn:
                x, y, z = shape_fn(x, y, z, th, ph)
            row.append(bm.verts.new(xpt(x, y, z)))
        rings.append(row)
    bot = bm.verts.new(xpt(0.0, -ry, 0.0))

    for iu in range(seg_u):
        ni = (iu + 1) % seg_u
        bm.faces.new((top, rings[0][ni], rings[0][iu]))
    for ir in range(len(rings) - 1):
        for iu in range(seg_u):
            ni = (iu + 1) % seg_u
            bm.faces.new((rings[ir][iu], rings[ir][ni], rings[ir + 1][ni], rings[ir + 1][iu]))
    last = rings[-1]
    for iu in range(seg_u):
        ni = (iu + 1) % seg_u
        bm.faces.new((last[iu], last[ni], bot))


def add_capped_cyl(bm, p0_t, p1_t, r0, r1, segs):
    v0, v1 = Vector(p0_t), Vector(p1_t)
    axis = v1 - v0
    if axis.length < 1e-6:
        return
    z_dir = axis.normalized()
    up = Vector((0, 0, 1)) if abs(z_dir.z) < 0.9 else Vector((1, 0, 0))
    x_dir = up.cross(z_dir).normalized()
    y_dir = z_dir.cross(x_dir).normalized()
    ring0, ring1 = [], []
    for i in range(segs):
        a = i / segs * math.tau
        ca, sa = math.cos(a), math.sin(a)
        pt0 = v0 + (x_dir * ca + y_dir * sa) * r0
        pt1 = v1 + (x_dir * ca + y_dir * sa) * r1
        ring0.append(bm.verts.new(t2b(pt0.x, pt0.y, pt0.z)))
        ring1.append(bm.verts.new(t2b(pt1.x, pt1.y, pt1.z)))
    for i in range(segs):
        ni = (i + 1) % segs
        bm.faces.new((ring0[i], ring0[ni], ring1[ni], ring1[i]))
    bm.faces.new(list(reversed(ring0)))
    bm.faces.new(ring1)


def build_body(body_rgba, belly_rgba, mat):
    bm = bmesh.new()

    def plump(x, y, z, th, _ph):
        w = 1.0 + 0.08 * math.sin(th) * max(0.0, -y / 0.86)
        return (x * w, y, z * w)

    def belly_col(tx, ty, tz):
        d = math.sqrt((tx / 0.65) ** 2 + ((ty - 0.20) / 0.60) ** 2 + ((tz - 0.72) / 0.50) ** 2)
        if tz > 0.15 and d < 1.05:
            w = max(0.0, min(1.0, (1.05 - d) * 1.4))
            return tuple(body_rgba[i] * (1.0 - w) + belly_rgba[i] * w for i in range(4))
        return body_rgba

    add_ellipsoid_to_bm(bm, 12, 8, 0.90, 0.855, 0.918, Matrix.Translation((0.0, 0.42, 0.0)), plump)
    link_obj("chick_body", bm, mat, True, belly_col)


def build_skull(mat):
    bm = bmesh.new()

    def cute_head(x, y, z, _th, _ph):
        cheek = 1.0 + (0.06 if y < 0.1 else 0.0)
        return (x * cheek, y, z)

    add_ellipsoid_to_bm(bm, 12, 8, 1.0, 0.95, 0.97, Matrix.Translation((0.0, 0.60, 0.0)), cute_head)
    link_obj("chick_skull", bm, mat, True)


def build_wing(name, side, mat):
    bm = bmesh.new()

    def teardrop(x, y, z, _th, _ph):
        t = (0.38 - y) / 0.76
        taper = 0.75 + 0.35 * math.sin(min(1.0, max(0.0, t)) * math.pi)
        return (x * taper, y, z * taper - 0.04 * t)

    add_ellipsoid_to_bm(bm, 8, 5, 0.17, 0.38, 0.28, Matrix.Translation((side * 0.10, -0.36, 0.05)), teardrop)
    link_obj(name, bm, mat, True)


def build_tuft(mat):
    bm = bmesh.new()
    segs = 5
    specs = [(-0.11, 0.36, -0.22), (0.0, 0.0, -0.15), (0.11, -0.36, -0.24)]
    for ox, rot_z, rot_x in specs:
        tip = Vector((0.0, 0.19, 0.0))
        ring = [Vector((math.cos(i / segs * math.tau) * 0.075, -0.12, math.sin(i / segs * math.tau) * 0.075)) for i in range(segs)]
        m = Matrix.Translation(Vector((ox, 1.60, -0.04))) @ Matrix.Rotation(rot_z, 4, "Z") @ Matrix.Rotation(rot_x, 4, "X")
        tv = bm.verts.new(t2b(*(m @ tip)))
        rv = [bm.verts.new(t2b(*(m @ p))) for p in ring]
        for i in range(segs):
            ni = (i + 1) % segs
            bm.faces.new((rv[i], rv[ni], tv))
        bm.faces.new(list(reversed(rv)))
    link_obj("chick_tuft", bm, mat, True)


def build_beak_half(name, mat, rx, ry, length, z_back):
    bm = bmesh.new()
    segs = 6
    tip = bm.verts.new(t2b(0.0, 0.0, length))
    mid = [bm.verts.new(t2b(math.cos(i / segs * math.tau) * rx * 0.58, math.sin(i / segs * math.tau) * ry * 0.58, length * 0.42)) for i in range(segs)]
    back = [bm.verts.new(t2b(math.cos(i / segs * math.tau) * rx, math.sin(i / segs * math.tau) * ry, z_back)) for i in range(segs)]
    for i in range(segs):
        ni = (i + 1) % segs
        bm.faces.new((mid[i], mid[ni], tip))
        bm.faces.new((back[i], back[ni], mid[ni], mid[i]))
    bm.faces.new(list(reversed(back)))
    link_obj(name, bm, mat, True)


def build_leg(name, mat):
    bm = bmesh.new()
    add_capped_cyl(bm, (0.0, 0.02, 0.0), (0.0, -0.60, 0.0), 0.068, 0.058, 6)
    for yaw in (-0.55, 0.0, 0.55):
        add_capped_cyl(bm, (0.0, -0.60, 0.0), (math.sin(yaw) * 0.34, -0.60, math.cos(yaw) * 0.34), 0.058, 0.038, 5)
    link_obj(name, bm, mat, True)


def build_eye(name, mat):
    bm = bmesh.new()
    add_ellipsoid_to_bm(bm, 8, 6, 0.24, 0.24, 0.24)
    link_obj(name, bm, mat, True)


def build_eyelid_hemi(name, mat):
    bm = bmesh.new()
    r, seg_u, seg_v = 0.255, 8, 3
    pole = bm.verts.new(t2b(0.0, r, 0.0))
    rings = []
    for iv in range(1, seg_v + 1):
        th = (iv / seg_v) * (math.pi / 2.0)
        st, ct = math.sin(th), math.cos(th)
        rings.append([bm.verts.new(t2b(r * st * math.cos(iu / seg_u * math.tau), r * ct, r * st * math.sin(iu / seg_u * math.tau))) for iu in range(seg_u)])
    for iu in range(seg_u):
        ni = (iu + 1) % seg_u
        bm.faces.new((pole, rings[0][ni], rings[0][iu]))
    for ir in range(len(rings) - 1):
        for iu in range(seg_u):
            ni = (iu + 1) % seg_u
            bm.faces.new((rings[ir][iu], rings[ir][ni], rings[ir + 1][ni], rings[ir + 1][iu]))
    link_obj(name, bm, mat, True)


def build_cheek(name, mat):
    bm = bmesh.new()
    add_ellipsoid_to_bm(bm, 8, 4, 0.20, 0.14, 0.06)
    link_obj(name, bm, mat, True)


def build_comb(comb_scale, mat):
    bm = bmesh.new()
    n = 4
    for i in range(n):
        k = 1.0 - abs(i - (n - 1) / 2.0) / n
        r = 0.19 * comb_scale * (0.7 + k * 0.6)
        m = Matrix.Translation((0.0, 1.45 + k * 0.12 * comb_scale, 0.42 - i * 0.26)) @ Matrix.Rotation((i - (n - 1) / 2.0) * 0.12, 4, "Z")
        add_ellipsoid_to_bm(bm, 6, 4, r * 0.55, r * 1.25, r * 0.90, m)
    link_obj("chick_comb", bm, mat, True)


def build_wattle(wattle_scale, mat):
    bm = bmesh.new()
    r = 0.13 * wattle_scale
    add_ellipsoid_to_bm(bm, 6, 4, r * 0.6, r * 1.2, r * 0.6, Matrix.Translation((0.0, 0.20, 0.95)))
    link_obj("chick_wattle", bm, mat, True)


def build_ruff(ruff_rgba):
    mat = make_solid_material("chick_ruff_mat", ruff_rgba, roughness=0.88)
    bm = bmesh.new()
    def scallop(x, y, z, th, ph):
        k = 1.0 + 0.08 * math.cos(ph * 7.0) * math.sin(th)
        return (x * k, y, z * k)
    add_ellipsoid_to_bm(bm, 12, 5, 0.86, 0.36, 0.84, Matrix.Translation((0.0, 1.08, 0.28)), scallop)
    link_obj("chick_ruff", bm, mat, True)


def build_tail(tail_scale, body_rgba, is_rooster):
    bm = bmesh.new()
    n = 5 if tail_scale > 1.0 else 3
    loop_colors = []
    for i in range(n):
        spread = (i - (n - 1) / 2.0) * 0.16
        fcol = ROOSTER_TEALS[i % len(ROOSTER_TEALS)] if is_rooster else body_rgba
        m = Matrix.Translation((spread, 0.95 + tail_scale * 0.35 - abs(spread) * 0.4, -0.95 - abs(spread) * 0.2)) @ Matrix.Rotation(-0.75 + abs(spread) * 0.3, 4, "X") @ Matrix.Rotation(spread * 0.9, 4, "Z")
        def curve_feather(x, y, z, _th, _ph, _r=is_rooster):
            if _r:
                t = max(0.0, (y + 0.3) / 0.6)
                return (x, y, z - 0.16 * t * t)
            return (x, y, z)
        before = len(bm.faces)
        add_ellipsoid_to_bm(bm, 6, 4, 0.077, 0.324 * tail_scale, 0.132, m, curve_feather)
        bm.faces.ensure_lookup_table()
        for f in bm.faces[before:]:
            for _ in f.verts:
                loop_colors.append(fcol)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new("chick_tail")
    bm.to_mesh(mesh)
    bm.free()
    if is_rooster:
        attr = mesh.color_attributes.new(name="Color", type="BYTE_COLOR", domain="CORNER")
        for idx, rgba in enumerate(loop_colors):
            if idx < len(attr.data):
                attr.data[idx].color = col_linear(rgba)
        mat = make_vcol_material("chick_tail_mat", roughness=0.52)
    else:
        mat = make_solid_material("chick_tail_mat", body_rgba, roughness=0.88)
    obj = bpy.data.objects.new("chick_tail", mesh)
    obj.data.materials.append(mat)
    for p in obj.data.polygons:
        p.use_smooth = True
    bpy.context.collection.objects.link(obj)


def build_stage(stage_name, body_hex, belly_hex, comb=0.0, wattle=0.0, tail=0.0, ruff_hex=None):
    clear_scene()
    os.makedirs(OUT_DIR, exist_ok=True)
    body_rgba = hex_rgba(body_hex)
    belly_rgba = hex_rgba(belly_hex)

    body_vcol_mat = make_vcol_material("chick_body_mat", roughness=0.86)
    body_solid_mat = make_solid_material("chick_main_mat", body_rgba, roughness=0.86)
    lid_mat = make_solid_material("chick_lid_mat", body_rgba, roughness=0.86, double_sided=True)
    beak_top_mat = make_solid_material("chick_beak_top_mat", BEAK_TOP, roughness=0.45)
    beak_bot_mat = make_solid_material("chick_beak_bot_mat", BEAK_BOT, roughness=0.45)
    leg_mat = make_solid_material("chick_leg_mat", LEG_ORANGE, roughness=0.65)
    eye_mat = make_solid_material("chick_eye_mat", EYE_DARK, roughness=0.14)
    cheek_mat = make_solid_material("chick_cheek_mat", CHEEK_PINK, roughness=0.95)
    comb_mat = make_solid_material("chick_comb_mat", COMB_RED, roughness=0.55)

    build_body(body_rgba, belly_rgba, body_vcol_mat)
    build_skull(body_solid_mat)
    build_wing("chick_wing_L", -1, body_solid_mat)
    build_wing("chick_wing_R", 1, body_solid_mat)
    build_beak_half("chick_beak_top", beak_top_mat, 0.17, 0.14, 0.22, -0.14)
    build_beak_half("chick_beak_bot", beak_bot_mat, 0.14, 0.11, 0.17, -0.11)
    build_leg("chick_leg_L", leg_mat)
    build_leg("chick_leg_R", leg_mat)
    build_eye("chick_eye_L", eye_mat)
    build_eye("chick_eye_R", eye_mat)
    build_eyelid_hemi("chick_lid_top_L", lid_mat)
    build_eyelid_hemi("chick_lid_top_R", lid_mat)
    build_eyelid_hemi("chick_lid_bot_L", lid_mat)
    build_eyelid_hemi("chick_lid_bot_R", lid_mat)
    build_cheek("chick_cheek_L", cheek_mat)
    build_cheek("chick_cheek_R", cheek_mat)

    if stage_name == "chick":
        build_tuft(make_solid_material("chick_tuft_mat", hex_rgba(0xF2C230), roughness=0.85))
    if comb > 0:
        build_comb(comb, comb_mat)
    if wattle > 0:
        build_wattle(wattle, comb_mat)
    if tail > 0:
        build_tail(tail, body_rgba, stage_name == "rooster")
    if ruff_hex is not None:
        build_ruff(hex_rgba(ruff_hex))

    out_path = os.path.join(OUT_DIR, f"{stage_name}.glb")
    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format="GLB",
        export_yup=True,
        export_apply=True,
        export_texcoords=False,
        export_normals=True,
        export_materials="EXPORT",
        export_vertex_color="MATERIAL",
    )
    print(f"Exported {out_path} ({os.path.getsize(out_path)} bytes)")
    return out_path
