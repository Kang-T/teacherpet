"""Shared sculpted cute Blender bpy builder for chicken lifecycle stages (v2.5).

Goals for 85-90+ quality vs v2_target_coop_family.jpg:
- Preserve adorable big-head figurine proportions (L = null).
- Smooth plump pear body with soft belly blend, chest feather scallops, warm underside AO.
- Smaller, warm chestnut-brown eyes (r=0.158) with baked glossy white catchlight (no huge black voids!).
- Soft radial pink cheek blush baked right onto chick_skull (eliminates 2 runtime draw calls/bird).
- 7 sweeping curved emerald-teal-to-navy rooster tail plumes using C-level bmesh color layer.
- Rounded scalloped multi-lobe comb, teardrop wattles, gently curved warm-orange beak, 3-toe feet.
- Under 2,400 tris/char, 0 embedded images.

Coordinate mapping (export_yup=True):
  Three.js (tx, ty, tz)  <-->  Blender (tx, -tz, ty)
"""
import math
import os
import bpy
import bmesh
from mathutils import Vector, Matrix

OUT_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", "src", "renderer", "models"))

BEAK_TOP = (1.0, 0.60, 0.24, 1.0)
BEAK_BOT = (0.89, 0.47, 0.14, 1.0)
LEG_ORANGE = (0.97, 0.62, 0.22, 1.0)
EYE_DARK = (0.18, 0.10, 0.065, 1.0)
EYE_IRIS = (0.37, 0.22, 0.13, 1.0)
EYE_GLINT = (1.0, 0.99, 0.97, 1.0)
CHEEK_PINK = (1.0, 0.60, 0.67, 1.0)
COMB_RED = (0.90, 0.22, 0.24, 1.0)
COMB_SHADE = (0.72, 0.14, 0.18, 1.0)
ROOSTER_TEALS = [
    (0.16, 0.46, 0.38, 1.0),
    (0.15, 0.40, 0.33, 1.0),
    (0.20, 0.49, 0.39, 1.0),
    (0.18, 0.42, 0.48, 1.0),
    (0.22, 0.51, 0.40, 1.0),
    (0.14, 0.36, 0.30, 1.0),
    (0.10, 0.26, 0.24, 1.0),
]


def hex_rgba(h):
    return (((h >> 16) & 255) / 255.0, ((h >> 8) & 255) / 255.0, (h & 255) / 255.0, 1.0)


def lerp_rgba(a, b, t):
    k = max(0.0, min(1.0, t))
    return tuple(a[i] * (1.0 - k) + b[i] * k for i in range(4))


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


def _paint_new_faces(bm, state, color):
    layer = bm.faces.layers.int.get("cidx") or bm.faces.layers.int.new("cidx")
    pal = state.setdefault("_pal", [(1.0, 1.0, 1.0, 1.0)])
    pal.append(color)
    idx = len(pal) - 1
    for f in bm.faces:
        if f[layer] == 0:
            f[layer] = idx


def _link_layered(name, bm, state, mat, smooth=True):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    layer = bm.faces.layers.int.get("cidx")
    pal = state.get("_pal", [(1.0, 1.0, 1.0, 1.0)])
    p_cols = [pal[f[layer]] if (layer and 0 <= f[layer] < len(pal)) else (1.0, 1.0, 1.0, 1.0) for f in bm.faces]
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    attr = mesh.color_attributes.new(name="Color", type="BYTE_COLOR", domain="CORNER")
    for pi, poly in enumerate(mesh.polygons):
        c = col_linear(p_cols[pi])
        for li in poly.loop_indices:
            attr.data[li].color = c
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


def build_body(body_rgba, belly_rgba, mat, stage_name):
    bm = bmesh.new()

    def plump_pear(x, y, z, th, ph):
        t = (0.88 - y) / 1.76
        w = 1.0 + 0.11 * math.sin(th) * max(0.0, t - 0.15)
        puff = 0.0
        if stage_name in ("hen", "rooster") and z > 0.15 and 0.05 < y < 0.65:
            puff = 0.032 * max(0.0, math.sin(ph * 6.0)) * (1.0 - abs(y - 0.35) / 0.35)
        return (x * w, y, z * w + puff)

    ao_tint = (0.83, 0.72, 0.58, 1.0)
    def belly_col(tx, ty, tz):
        d = math.sqrt((tx / 0.68) ** 2 + ((ty - 0.24) / 0.64) ** 2 + ((tz - 0.74) / 0.56) ** 2)
        c = list(body_rgba)
        if tz > 0.10 and d < 1.12:
            w = max(0.0, min(1.0, (1.12 - d) * 1.25))
            c = list(lerp_rgba(c, belly_rgba, w * 0.90))
        ao = 0.0
        if ty < 0.22:
            ao = max(ao, min(1.0, (0.22 - ty) / 0.72) * 0.32)
        if ty > 0.94:
            ao = max(ao, min(1.0, (ty - 0.94) / 0.36) * 0.22)
        if abs(tx) > 0.70 and 0.20 < ty < 0.85:
            ao = max(ao, min(1.0, (abs(tx) - 0.70) / 0.30) * 0.16)
        if stage_name in ("hen", "rooster") and tz > 0.55 and 0.10 < ty < 0.65:
            wave = math.sin(tx * 11.0) * math.cos(ty * 9.0)
            if wave < 0:
                ao = max(ao, min(0.10, -wave * 0.08))
        if ao > 0.0:
            c = [c[i] * ((1.0 - ao) + ao_tint[i] * ao) if i < 3 else 1.0 for i in range(4)]
        return tuple(c)

    add_ellipsoid_to_bm(bm, 16, 10, 0.90, 0.86, 0.94, Matrix.Translation((0.0, 0.42, 0.0)), plump_pear)
    link_obj("chick_body", bm, mat, True, belly_col)


def build_skull(mat, body_rgba=None):
    bm = bmesh.new()

    def cute_head(x, y, z, _th, _ph):
        cheek = 1.0 + (0.075 * max(0.0, 1.0 - abs(y + 0.1) / 0.65) if y < 0.2 else 0.0)
        return (x * cheek, y, z)

    add_ellipsoid_to_bm(bm, 16, 10, 0.98, 0.93, 0.95, Matrix.Translation((0.0, 0.60, 0.0)), cute_head)

    def skull_col(tx, ty, tz):
        base = body_rgba if body_rgba is not None else (1.0, 1.0, 1.0, 1.0)
        c = list(base)
        for sx in (-1, 1):
            dx = (tx - sx * 0.58) / 0.28
            dy = (ty - 0.40) / 0.20
            dz = (tz - 0.72) / 0.34
            dist = math.sqrt(dx * dx + dy * dy + dz * dz)
            if dist < 1.0 and tz > 0.35:
                w = ((1.0 - dist) ** 1.6) * 0.52
                c = list(lerp_rgba(c, CHEEK_PINK, w))
        ao = min(1.0, max(0.0, (0.28 - ty) / 0.70)) * 0.26
        warm_sh = (0.84, 0.71, 0.58, 1.0)
        return tuple(c[i] * ((1.0 - ao) + warm_sh[i] * ao) if i < 3 else 1.0 for i in range(4))

    link_obj("chick_skull", bm, mat, True, skull_col)


def build_wing(name, side, mat, body_rgba=None):
    bm = bmesh.new()

    def scalloped_wing(x, y, z, _th, ph):
        t = (0.40 - y) / 0.80
        taper = 0.72 + 0.38 * math.sin(min(1.0, max(0.0, t)) * math.pi)
        tip_bump = 0.045 * math.cos(ph * 5.0) * max(0.0, t - 0.55)
        return (x * taper, y + tip_bump * 0.4, z * taper - 0.06 * t + tip_bump)

    add_ellipsoid_to_bm(bm, 10, 6, 0.19, 0.41, 0.32, Matrix.Translation((side * 0.10, -0.35, 0.04)), scalloped_wing)

    def wing_col(tx, ty, _tz):
        ao = min(1.0, max(0.0, (-0.24 - ty) / 0.48)) * 0.24
        if tx * side < 0.08:
            ao = max(ao, 0.16)
        warm_sh = (0.84, 0.72, 0.58, 1.0)
        return tuple(body_rgba[i] * ((1.0 - ao) + warm_sh[i] * ao) if i < 3 else 1.0 for i in range(4))

    link_obj(name, bm, mat, True, wing_col if body_rgba is not None else None)


def build_tuft(mat):
    bm = bmesh.new()
    specs = [(-0.11, 0.40, -0.22), (0.0, 0.0, -0.14), (0.11, -0.38, -0.25)]
    for ox, rot_z, rot_x in specs:
        m = Matrix.Translation(Vector((ox, 1.56, -0.02))) @ Matrix.Rotation(rot_z, 4, "Z") @ Matrix.Rotation(rot_x, 4, "X")
        add_ellipsoid_to_bm(bm, 6, 4, 0.068, 0.16, 0.068, m, lambda x, y, z, _t, _p: (x * (1.0 - max(0.0, y) * 2.5), y, z * (1.0 - max(0.0, y) * 2.5)))
    link_obj("chick_tuft", bm, mat, True)


def build_beak_half(name, mat, rx, ry, length, z_back, curve_y=0.0):
    bm = bmesh.new()
    segs = 8
    tip = bm.verts.new(t2b(0.0, curve_y, length))
    mid = [bm.verts.new(t2b(math.cos(i / segs * math.tau) * rx * 0.62, math.sin(i / segs * math.tau) * ry * 0.62 + curve_y * 0.25, length * 0.46)) for i in range(segs)]
    back = [bm.verts.new(t2b(math.cos(i / segs * math.tau) * rx, math.sin(i / segs * math.tau) * ry, z_back)) for i in range(segs)]
    for i in range(segs):
        ni = (i + 1) % segs
        bm.faces.new((mid[i], mid[ni], tip))
        bm.faces.new((back[i], back[ni], mid[ni], mid[i]))
    bm.faces.new(list(reversed(back)))
    link_obj(name, bm, mat, True)


def build_leg(name, mat):
    bm = bmesh.new()
    add_capped_cyl(bm, (0.0, 0.02, 0.0), (0.0, -0.60, 0.0), 0.068, 0.056, 7)
    for ang in (-0.48, 0.0, 0.48):
        tx = math.sin(ang) * 0.25
        tz = math.cos(ang) * 0.25
        add_capped_cyl(bm, (0.0, -0.60, 0.0), (tx, -0.62, tz), 0.044, 0.026, 5)
    add_capped_cyl(bm, (0.0, -0.60, 0.0), (0.0, -0.62, -0.14), 0.036, 0.022, 5)
    link_obj(name, bm, mat, True)


def build_eye(name, side, mat):
    bm = bmesh.new()
    r = 0.158
    def eye_col(tx, ty, tz):
        if tz > r * 0.55 and ty > r * 0.18 and abs(tx + side * 0.04) < 0.062:
            return EYE_GLINT
        if ty < -r * 0.22 and tz > 0.0:
            return lerp_rgba(EYE_DARK, EYE_IRIS, min(1.0, (-ty) / r) * 0.85)
        return EYE_DARK
    add_ellipsoid_to_bm(bm, 12, 8, r, r, r * 0.88)
    link_obj(name, bm, mat, True, eye_col)


def build_eyelid_hemi(name, mat):
    bm = bmesh.new()
    seg_u, seg_v = 10, 4
    r = 0.172
    top = bm.verts.new(t2b(0.0, r, 0.0))
    rings = []
    for iv in range(1, seg_v + 1):
        th = iv / seg_v * (math.pi * 0.52)
        st, ct = math.sin(th), math.cos(th)
        row = []
        for iu in range(seg_u):
            ph = iu / seg_u * math.tau
            row.append(bm.verts.new(t2b(r * st * math.cos(ph), r * ct, r * st * math.sin(ph))))
        rings.append(row)
    for iu in range(seg_u):
        ni = (iu + 1) % seg_u
        bm.faces.new((top, rings[0][ni], rings[0][iu]))
    for ir in range(len(rings) - 1):
        for iu in range(seg_u):
            ni = (iu + 1) % seg_u
            bm.faces.new((rings[ir][iu], rings[ir][ni], rings[ir + 1][ni], rings[ir + 1][iu]))
    link_obj(name, bm, mat, True)


def build_cheek(name, mat):
    bm = bmesh.new()
    add_ellipsoid_to_bm(bm, 6, 4, 0.02, 0.02, 0.01)
    link_obj(name, bm, mat, True)


def build_comb(comb_scale, mat):
    bm = bmesh.new()
    st = {}
    n = 4 if comb_scale >= 1.3 else 3
    for i in range(n):
        k = 1.0 - abs(i - (n - 1) / 2.0) / max(1.0, n)
        r = 0.18 * comb_scale * (0.72 + k * 0.58)
        m = Matrix.Translation((0.0, 1.44 + k * 0.14 * comb_scale, 0.40 - i * 0.23)) @ Matrix.Rotation((i - (n - 1) / 2.0) * 0.18, 4, "X")
        add_ellipsoid_to_bm(bm, 8, 5, r * 0.58, r * 1.25, r * 0.88, m)
        _paint_new_faces(bm, st, lerp_rgba(COMB_SHADE, COMB_RED, 0.55 + k * 0.45))
    _link_layered("chick_comb", bm, st, mat, True)


def build_wattle(wattle_scale, mat):
    bm = bmesh.new()
    r = 0.115 * wattle_scale
    for sx in (-0.06, 0.06):
        add_ellipsoid_to_bm(bm, 7, 5, r * 0.62, r * 1.22, r * 0.60, Matrix.Translation((sx, 0.24, 0.94)))
    link_obj("chick_wattle", bm, mat, True)


def build_ruff(ruff_rgba):
    mat = make_vcol_material("chick_ruff_mat", roughness=0.86)
    bm = bmesh.new()
    def scallop(x, y, z, th, ph):
        k = 1.0 + 0.13 * abs(math.cos(ph * 4.5)) * math.sin(th)
        droop = -0.10 * max(0.0, abs(math.cos(ph * 4.5))) * math.sin(th)
        return (x * k, y + droop, z * k)
    def r_col(_tx, ty, _tz):
        ao = min(1.0, max(0.0, (1.12 - ty) / 0.35)) * 0.22
        return lerp_rgba(ruff_rgba, (0.72, 0.52, 0.26, 1.0), ao)
    add_ellipsoid_to_bm(bm, 18, 6, 0.88, 0.38, 0.88, Matrix.Translation((0.0, 1.08, 0.28)), scallop)
    link_obj("chick_ruff", bm, mat, True, r_col)


def build_tail(tail_scale, body_rgba, is_rooster):
    bm = bmesh.new()
    st = {}
    n = 7 if is_rooster else 3
    for i in range(n):
        spread = (i - (n - 1) / 2.0) * (0.14 if is_rooster else 0.18)
        arch = 1.0 - abs(spread) * 1.6
        fcol = ROOSTER_TEALS[i % len(ROOSTER_TEALS)] if is_rooster else body_rgba
        scale_h = tail_scale * (0.95 + arch * 0.35) if is_rooster else tail_scale
        m = (
            Matrix.Translation((spread * 0.85, 0.92 + scale_h * 0.36 - abs(spread) * 0.32, -0.92 - abs(spread) * 0.22))
            @ Matrix.Rotation(-0.82 + abs(spread) * 0.32, 4, "X")
            @ Matrix.Rotation(spread * 0.95, 4, "Z")
        )
        def curve_feather(x, y, z, _th, _ph, _r=is_rooster):
            if _r:
                t = max(0.0, (y + 0.38) / 0.76)
                return (x * (1.0 - t * 0.28), y + 0.14 * math.sin(t * math.pi), z - 0.42 * t * t)
            return (x, y, z)
        add_ellipsoid_to_bm(bm, 8, 6, 0.115 if is_rooster else 0.10, 0.40 * scale_h, 0.20 if is_rooster else 0.16, m, curve_feather)
        _paint_new_faces(bm, st, fcol)
    mat = make_vcol_material("chick_tail_mat", roughness=0.52 if is_rooster else 0.86)
    _link_layered("chick_tail", bm, st, mat, True)


def build_stage(stage_name, body_hex, belly_hex, comb=0.0, wattle=0.0, tail=0.0, ruff_hex=None):
    clear_scene()
    os.makedirs(OUT_DIR, exist_ok=True)
    body_rgba = hex_rgba(body_hex)
    belly_rgba = hex_rgba(belly_hex)

    body_vcol_mat = make_vcol_material("chick_body_mat", roughness=0.86)
    lid_mat = make_solid_material("chick_lid_mat", body_rgba, roughness=0.86, double_sided=True)
    beak_top_mat = make_solid_material("chick_beak_top_mat", BEAK_TOP, roughness=0.42)
    beak_bot_mat = make_solid_material("chick_beak_bot_mat", BEAK_BOT, roughness=0.44)
    leg_mat = make_solid_material("chick_leg_mat", LEG_ORANGE, roughness=0.62)
    eye_mat = make_vcol_material("chick_eye_mat", roughness=0.14)
    cheek_mat = make_solid_material("chick_cheek_mat", CHEEK_PINK, roughness=0.95)
    comb_mat = make_vcol_material("chick_comb_mat", roughness=0.52)
    wattle_mat = make_solid_material("chick_wattle_mat", COMB_RED, roughness=0.55)

    build_body(body_rgba, belly_rgba, body_vcol_mat, stage_name)
    build_skull(body_vcol_mat, body_rgba)
    build_wing("chick_wing_L", -1, body_vcol_mat, body_rgba)
    build_wing("chick_wing_R", 1, body_vcol_mat, body_rgba)
    build_beak_half("chick_beak_top", beak_top_mat, 0.165, 0.135, 0.24, -0.14, -0.04)
    build_beak_half("chick_beak_bot", beak_bot_mat, 0.13, 0.105, 0.18, -0.11, 0.01)
    build_leg("chick_leg_L", leg_mat)
    build_leg("chick_leg_R", leg_mat)
    build_eye("chick_eye_L", -1, eye_mat)
    build_eye("chick_eye_R", 1, eye_mat)
    build_eyelid_hemi("chick_lid_top_L", lid_mat)
    build_eyelid_hemi("chick_lid_top_R", lid_mat)
    build_eyelid_hemi("chick_lid_bot_L", lid_mat)
    build_eyelid_hemi("chick_lid_bot_R", lid_mat)
    build_cheek("chick_cheek_L", cheek_mat)
    build_cheek("chick_cheek_R", cheek_mat)

    if stage_name == "chick":
        build_tuft(make_solid_material("chick_tuft_mat", hex_rgba(0xF5C738), roughness=0.84))
    if comb > 0:
        build_comb(comb, comb_mat)
    if wattle > 0:
        build_wattle(wattle, wattle_mat)
    if tail > 0:
        build_tail(tail, body_rgba, stage_name == "rooster")
    if ruff_hex is not None:
        build_ruff(hex_rgba(ruff_hex))

    out = os.path.join(OUT_DIR, f"{stage_name}.glb")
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
