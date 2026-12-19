"""Realistic low-poly Blender bpy builder for chicken lifecycle stages (chick/young/hen/rooster).

Coordinate mapping (export_yup=True):
  Three.js (tx, ty, tz)  <-->  Blender (tx, -tz, ty)
Preserves chick3d.js named-node pivot contract while upgrading proportions to natural avian anatomy.
"""
import math
import os
import bpy
import bmesh
from mathutils import Vector, Matrix

OUT_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", "src", "renderer", "models"))

BEAK_TOP = (0.90, 0.64, 0.24, 1.0)
BEAK_BOT = (0.76, 0.50, 0.17, 1.0)
LEG_OCHRE = (0.85, 0.58, 0.20, 1.0)
EYE_IRIS = (0.28, 0.16, 0.08, 1.0)
EYE_PUPIL = (0.05, 0.04, 0.03, 1.0)
COMB_RED = (0.78, 0.12, 0.14, 1.0)
WATTLE_RED = (0.74, 0.11, 0.13, 1.0)
ROOSTER_TEALS = [
    (0.09, 0.24, 0.19, 1.0),
    (0.06, 0.17, 0.15, 1.0),
    (0.13, 0.30, 0.22, 1.0),
    (0.07, 0.19, 0.17, 1.0),
    (0.11, 0.27, 0.20, 1.0),
]

PROFILES = {
    "chick": dict(
        body_r=(0.68, 0.62, 0.80), body_c=(0.0, 0.34, -0.02),
        neck_top=(0.0, 0.28, 0.26), neck_r0=0.40, neck_r1=0.28,
        head_r=(0.50, 0.46, 0.52), head_c=(0.0, 0.54, 0.32),
        wing_r=(0.15, 0.30, 0.42), wing_pos=(0.06, -0.22, -0.06),
        eye_r=0.115, beak_rx=0.105, beak_ry=0.085, beak_len=0.22,
        leg_h=0.58, leg_r=0.055, toe_len=0.34,
        comb=0.0, wattle=0.0, tail=0.0, ruff=None,
        body_back=0xEBC248, body_belly=0xFAE596, body_accent=0xCFA032,
        head_top=0xEBC248, head_cheek=0xF7DE84,
        wing_base=0xE6B93E, wing_tip=0xBF8F28,
    ),
    "young": dict(
        body_r=(0.72, 0.68, 1.02), body_c=(0.0, 0.38, -0.08),
        neck_top=(0.0, 0.46, 0.22), neck_r0=0.42, neck_r1=0.24,
        head_r=(0.39, 0.39, 0.45), head_c=(0.0, 0.72, 0.28),
        wing_r=(0.16, 0.36, 0.56), wing_pos=(0.06, -0.24, -0.10),
        eye_r=0.095, beak_rx=0.095, beak_ry=0.08, beak_len=0.26,
        leg_h=0.62, leg_r=0.052, toe_len=0.36,
        comb=0.55, wattle=0.35, tail=0.55, ruff=None,
        body_back=0xD7B47C, body_belly=0xF2E2C2, body_accent=0xA67F4E,
        head_top=0xDFBF8B, head_cheek=0xEFE0C0,
        wing_base=0xC89F66, wing_tip=0x8B633A,
    ),
    "hen": dict(
        body_r=(0.80, 0.74, 1.12), body_c=(0.0, 0.40, -0.10),
        neck_top=(0.0, 0.52, 0.22), neck_r0=0.46, neck_r1=0.25,
        head_r=(0.38, 0.39, 0.44), head_c=(0.0, 0.78, 0.28),
        wing_r=(0.18, 0.40, 0.62), wing_pos=(0.08, -0.25, -0.12),
        eye_r=0.092, beak_rx=0.095, beak_ry=0.082, beak_len=0.27,
        leg_h=0.62, leg_r=0.056, toe_len=0.38,
        comb=0.95, wattle=0.85, tail=0.85, ruff=None,
        body_back=0xB87642, body_belly=0xE4C396, body_accent=0x7F4C28,
        head_top=0xC9864E, head_cheek=0xDFAF7B,
        wing_base=0xA86838, wing_tip=0x6A3D20,
    ),
    "rooster": dict(
        body_r=(0.80, 0.78, 1.16), body_c=(0.0, 0.44, -0.10),
        neck_top=(0.0, 0.62, 0.26), neck_r0=0.48, neck_r1=0.26,
        head_r=(0.38, 0.40, 0.46), head_c=(0.0, 0.90, 0.30),
        wing_r=(0.19, 0.42, 0.66), wing_pos=(0.08, -0.26, -0.12),
        eye_r=0.092, beak_rx=0.10, beak_ry=0.085, beak_len=0.29,
        leg_h=0.66, leg_r=0.062, toe_len=0.42,
        comb=1.45, wattle=1.25, tail=1.55, ruff=0xDF9634,
        body_back=0xA64E26, body_belly=0x2D3C36, body_accent=0x24302C,
        head_top=0xD8872C, head_cheek=0xE8A84C,
        wing_base=0x9A421F, wing_tip=0x213630,
    ),
}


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


def make_vcol_material(name, roughness=0.84, double_sided=False):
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


def add_ellipsoid_to_bm(bm, seg_u, seg_v, radii, matrix=None, shape_fn=None):
    rx, ry, rz = radii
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


def build_body(stage_name, cfg, mat):
    bm = bmesh.new()
    rx, ry, rz = cfg["body_r"]
    cx, cy, cz = cfg["body_c"]
    back_c = hex_rgba(cfg["body_back"])
    belly_c = hex_rgba(cfg["body_belly"])
    accent_c = hex_rgba(cfg["body_accent"])

    def avian_torso(x, y, z, th, _ph):
        # Puff chest slightly forward (+Z) and taper rump upward/back (-Z)
        if z > 0:
            chest = 1.0 + 0.14 * (z / rz) * max(0.0, 1.0 - abs(y) / ry)
            return (x * chest, y * (0.96 + 0.08 * (z / rz)), z)
        back_t = (-z) / rz
        taper = max(0.45, 1.0 - 0.42 * back_t * back_t)
        lift = 0.24 * back_t * back_t
        return (x * taper, y * (0.85 + 0.15 * taper) + lift, z)

    def body_col(tx, ty, tz):
        # Lower/front chest blends to belly color; rear saddle gets darker feather accent
        belly_w = max(0.0, min(1.0, (0.48 - (ty - cy)) / 0.85 + (tz - cz) * 0.28))
        c = lerp_rgba(back_c, belly_c, belly_w * 0.85)
        if tz < cz - 0.25 and ty > cy - 0.15:
            rear_w = max(0.0, min(1.0, ((cz - 0.25) - tz) / 0.85))
            c = lerp_rgba(c, accent_c, rear_w * 0.65)
        # Subtle feather mottling wave
        wave = 0.04 * math.sin(tx * 7.5 + tz * 6.0)
        return tuple(max(0.0, min(1.0, c[i] + wave)) if i < 3 else 1.0 for i in range(4))

    add_ellipsoid_to_bm(bm, 14, 9, (rx, ry, rz), Matrix.Translation((cx, cy, cz)), avian_torso)
    link_obj("chick_body", bm, mat, True, body_col)


def build_skull(cfg, mat):
    bm = bmesh.new()
    hrx, hry, hrz = cfg["head_r"]
    hx, hy, hz = cfg["head_c"]
    ntx, nty, ntz = cfg["neck_top"]
    top_c = hex_rgba(cfg["head_top"])
    cheek_c = hex_rgba(cfg["head_cheek"])

    # Sculpted curved neck connecting torso into head
    add_capped_cyl(bm, (0.0, -0.22, 0.02), (hx, hy - hry * 0.55, hz - 0.08), cfg["neck_r0"], cfg["neck_r1"], 9)

    def avian_head(x, y, z, _th, _ph):
        # Slightly narrow front face toward beak (+Z)
        taper = 1.0 - 0.18 * max(0.0, z / hrz)
        return (x * taper, y, z)

    add_ellipsoid_to_bm(bm, 10, 7, (hrx, hry, hrz), Matrix.Translation((hx, hy, hz)), avian_head)

    def head_col(_tx, ty, tz):
        w = max(0.0, min(1.0, (hy + 0.1 - ty) / 0.55 + (tz - hz) * 0.25))
        return lerp_rgba(top_c, cheek_c, w * 0.65)

    link_obj("chick_skull", bm, mat, True, head_col)


def build_wing(name, side, cfg, mat):
    bm = bmesh.new()
    wx, wy, wz = cfg["wing_r"]
    px, py, pz = cfg["wing_pos"]
    base_c = hex_rgba(cfg["wing_base"])
    tip_c = hex_rgba(cfg["wing_tip"])

    def folded_wing(x, y, z, _th, _ph):
        # Sweep back and taper to pointed flight feathers at rear (-Z)
        back = max(0.0, (-z) / wz)
        taper = max(0.35, 1.0 - 0.58 * back * back)
        drop = -0.14 * back
        return (x * taper, y * (0.75 + 0.25 * taper) + drop, z)

    m = Matrix.Translation((side * px, py, pz)) @ Matrix.Rotation(-0.18, 4, "X") @ Matrix.Rotation(side * 0.12, 4, "Z")
    add_ellipsoid_to_bm(bm, 9, 5, (wx, wy, wz), m, folded_wing)

    def wing_col(_tx, ty, tz):
        w = max(0.0, min(1.0, (pz - tz) / (wz * 1.4) + (py - ty) * 0.6))
        return lerp_rgba(base_c, tip_c, w)

    link_obj(name, bm, mat, True, wing_col)


def build_tuft(mat):
    bm = bmesh.new()
    segs = 5
    specs = [(-0.07, 0.34, -0.25), (0.0, 0.0, -0.18), (0.07, -0.34, -0.25)]
    for ox, rot_z, rot_x in specs:
        tip = Vector((0.0, 0.15, 0.0))
        ring = [Vector((math.cos(i / segs * math.tau) * 0.055, -0.09, math.sin(i / segs * math.tau) * 0.055)) for i in range(segs)]
        m = Matrix.Translation(Vector((ox, 1.02, 0.28))) @ Matrix.Rotation(rot_z, 4, "Z") @ Matrix.Rotation(rot_x, 4, "X")
        tv = bm.verts.new(t2b(*(m @ tip)))
        rv = [bm.verts.new(t2b(*(m @ p))) for p in ring]
        for i in range(segs):
            ni = (i + 1) % segs
            bm.faces.new((rv[i], rv[ni], tv))
        bm.faces.new(list(reversed(rv)))
    link_obj("chick_tuft", bm, mat, True)


def build_beak_half(name, mat, rx, ry, length, is_top):
    bm = bmesh.new()
    segs = 6
    droop = -0.055 if is_top else -0.01
    tip = bm.verts.new(t2b(0.0, droop, length))
    mid = [bm.verts.new(t2b(math.cos(i / segs * math.tau) * rx * 0.56, math.sin(i / segs * math.tau) * ry * 0.56 + (0.01 if is_top else -0.005), length * 0.48)) for i in range(segs)]
    back = [bm.verts.new(t2b(math.cos(i / segs * math.tau) * rx, math.sin(i / segs * math.tau) * ry, -0.08)) for i in range(segs)]
    for i in range(segs):
        ni = (i + 1) % segs
        bm.faces.new((mid[i], mid[ni], tip))
        bm.faces.new((back[i], back[ni], mid[ni], mid[i]))
    bm.faces.new(list(reversed(back)))
    link_obj(name, bm, mat, True)


def build_leg(name, cfg, mat):
    bm = bmesh.new()
    lh = cfg["leg_h"]
    lr = cfg["leg_r"]
    tl = cfg["toe_len"]
    # Feathered drumstick top + slender scaly tarsus
    add_capped_cyl(bm, (0.0, 0.08, -0.02), (0.0, -lh * 0.36, 0.0), lr * 1.85, lr * 1.15, 6)
    add_capped_cyl(bm, (0.0, -lh * 0.34, 0.0), (0.0, -lh, 0.0), lr * 1.05, lr * 0.90, 6)
    # 3 forward splayed toes
    for yaw in (-0.52, 0.0, 0.52):
        add_capped_cyl(bm, (0.0, -lh, 0.0), (math.sin(yaw) * tl, -lh, math.cos(yaw) * tl), lr * 0.78, lr * 0.42, 4)
    # Rear hallux (back toe)
    add_capped_cyl(bm, (0.0, -lh + 0.01, 0.0), (0.0, -lh, -tl * 0.48), lr * 0.68, lr * 0.36, 4)
    link_obj(name, bm, mat, True)


def build_eye(name, cfg, mat):
    bm = bmesh.new()
    r = cfg["eye_r"]
    add_ellipsoid_to_bm(bm, 8, 5, (r, r, r))

    def eye_col(tx, ty, tz):
        # Dark pupil center facing outward +Z, amber-brown iris rim
        d = math.hypot(tx, ty)
        if tz > r * 0.45 and d < r * 0.52:
            return EYE_PUPIL
        return EYE_IRIS

    link_obj(name, bm, mat, True, eye_col)


def build_eyelid_hemi(name, cfg, mat):
    bm = bmesh.new()
    r = cfg["eye_r"] * 1.08
    seg_u, seg_v = 8, 3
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
    # Tiny subtle feather tuft oval (hidden in realistic mode by chick3d.js)
    bm = bmesh.new()
    add_ellipsoid_to_bm(bm, 6, 3, (0.04, 0.03, 0.02))
    link_obj(name, bm, mat, True)


def build_comb(cfg, mat):
    bm = bmesh.new()
    cs = cfg["comb"]
    hx, hy, hz = cfg["head_c"]
    hry = cfg["head_r"][1]
    n = 5 if cs > 1.1 else 4
    for i in range(n):
        t = i / max(1, n - 1)
        arch = math.sin(t * math.pi * 0.85 + 0.25)
        r = 0.095 * (0.65 + cs * 0.55) * (0.72 + arch * 0.45)
        px = 0.0
        py = hy + hry * 0.86 + r * 0.65
        pz = hz + 0.22 - t * 0.46
        rz = (t - 0.5) * 0.22
        m = Matrix.Translation((px, py, pz)) @ Matrix.Rotation(-0.35 + t * 0.55, 4, "X") @ Matrix.Rotation(rz, 4, "Z")
        add_ellipsoid_to_bm(bm, 5, 4, (r * 0.42, r * 1.45, r * 0.72), m)
    link_obj("chick_comb", bm, mat, True)


def build_wattle(cfg, mat):
    bm = bmesh.new()
    ws = cfg["wattle"]
    hx, hy, hz = cfg["head_c"]
    hrz = cfg["head_r"][2]
    r = 0.075 * (0.65 + ws * 0.55)
    for sx in (-1, 1):
        m = Matrix.Translation((sx * 0.055, hy - 0.22 - r * 0.35, hz + hrz * 0.72)) @ Matrix.Rotation(sx * 0.14, 4, "Z")
        add_ellipsoid_to_bm(bm, 5, 4, (r * 0.55, r * 1.55, r * 0.72), m)
    link_obj("chick_wattle", bm, mat, True)


def build_ruff(cfg):
    mat = make_vcol_material("chick_ruff_mat", roughness=0.78)
    bm = bmesh.new()
    top_c = hex_rgba(cfg["ruff"])
    low_c = hex_rgba(0xB8621E)

    # Layered golden-copper hackle cape draping down over chest and shoulders
    def hackle_shape(x, y, z, th, ph):
        k = 1.0 + 0.14 * math.cos(ph * 8.0) * max(0.0, math.sin(th))
        drop = -0.18 * max(0.0, (0.2 - y))
        return (x * k, y + drop, z * k)

    add_ellipsoid_to_bm(bm, 12, 5, (0.58, 0.36, 0.54), Matrix.Translation((0.0, 0.72, 0.22)), hackle_shape)

    def ruff_col(_tx, ty, _tz):
        w = max(0.0, min(1.0, (0.95 - ty) / 0.55))
        return lerp_rgba(top_c, low_c, w)

    link_obj("chick_ruff", bm, mat, True, ruff_col)


def build_tail(stage_name, cfg):
    bm = bmesh.new()
    ts = cfg["tail"]
    is_rooster = (stage_name == "rooster")
    n = 7 if is_rooster else (5 if stage_name == "hen" else 3)
    base_c = hex_rgba(cfg["body_accent"])
    loop_colors = []

    for i in range(n):
        frac = (i - (n - 1) / 2.0) / max(1.0, (n - 1) / 2.0)
        fcol = ROOSTER_TEALS[i % len(ROOSTER_TEALS)] if is_rooster else lerp_rgba(base_c, hex_rgba(cfg["body_back"]), abs(frac) * 0.45)
        length = (0.62 if is_rooster else 0.34) * (0.85 + 0.35 * (1.0 - abs(frac)))
        px = frac * (0.24 if is_rooster else 0.16)
        py = 0.74 + (1.0 - abs(frac)) * (0.30 if is_rooster else 0.16)
        pz = -1.04 - abs(frac) * 0.08
        rx = (-0.52 if is_rooster else -0.78) + abs(frac) * 0.18
        rz = frac * 0.36
        m = Matrix.Translation((px, py, pz)) @ Matrix.Rotation(rx, 4, "X") @ Matrix.Rotation(rz, 4, "Z")

        def sickle(x, y, z, _th, _ph, _r=is_rooster, _len=length):
            if _r:
                u = max(0.0, (y + _len) / (_len * 2.0))
                return (x * (1.0 - 0.35 * u), y, z - 0.46 * u * u)
            return (x, y, z)

        before = len(bm.faces)
        add_ellipsoid_to_bm(bm, 6, 4, (0.068, length, 0.14 if is_rooster else 0.11), m, sickle)
        bm.faces.ensure_lookup_table()
        for f in bm.faces[before:]:
            for _ in f.verts:
                loop_colors.append(fcol)

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new("chick_tail")
    bm.to_mesh(mesh)
    bm.free()

    attr = mesh.color_attributes.new(name="Color", type="BYTE_COLOR", domain="CORNER")
    for idx, rgba in enumerate(loop_colors):
        if idx < len(attr.data):
            attr.data[idx].color = col_linear(rgba)
    mat = make_vcol_material("chick_tail_mat", roughness=0.42 if is_rooster else 0.82)

    obj = bpy.data.objects.new("chick_tail", mesh)
    obj.data.materials.append(mat)
    for p in obj.data.polygons:
        p.use_smooth = True
    bpy.context.collection.objects.link(obj)


def build_stage(stage_name):
    cfg = PROFILES[stage_name]
    clear_scene()
    os.makedirs(OUT_DIR, exist_ok=True)

    body_mat = make_vcol_material("chick_body_mat", roughness=0.86)
    head_mat = make_vcol_material("chick_head_mat", roughness=0.86)
    wing_mat = make_vcol_material("chick_wing_mat", roughness=0.84)
    lid_mat = make_solid_material("chick_lid_mat", hex_rgba(cfg["head_top"]), roughness=0.86, double_sided=True)
    beak_top_mat = make_solid_material("chick_beak_top_mat", BEAK_TOP, roughness=0.45)
    beak_bot_mat = make_solid_material("chick_beak_bot_mat", BEAK_BOT, roughness=0.45)
    leg_mat = make_solid_material("chick_leg_mat", LEG_OCHRE, roughness=0.68)
    eye_mat = make_vcol_material("chick_eye_mat", roughness=0.14)
    cheek_mat = make_solid_material("chick_cheek_mat", hex_rgba(cfg["head_cheek"]), roughness=0.95)
    comb_mat = make_solid_material("chick_comb_mat", COMB_RED, roughness=0.52)
    wattle_mat = make_solid_material("chick_wattle_mat", WATTLE_RED, roughness=0.52)

    build_body(stage_name, cfg, body_mat)
    build_skull(cfg, head_mat)
    build_wing("chick_wing_L", -1, cfg, wing_mat)
    build_wing("chick_wing_R", 1, cfg, wing_mat)
    build_beak_half("chick_beak_top", beak_top_mat, cfg["beak_rx"], cfg["beak_ry"], cfg["beak_len"], True)
    build_beak_half("chick_beak_bot", beak_bot_mat, cfg["beak_rx"] * 0.86, cfg["beak_ry"] * 0.78, cfg["beak_len"] * 0.82, False)
    build_leg("chick_leg_L", cfg, leg_mat)
    build_leg("chick_leg_R", cfg, leg_mat)
    build_eye("chick_eye_L", cfg, eye_mat)
    build_eye("chick_eye_R", cfg, eye_mat)
    build_eyelid_hemi("chick_lid_top_L", cfg, lid_mat)
    build_eyelid_hemi("chick_lid_top_R", cfg, lid_mat)
    build_eyelid_hemi("chick_lid_bot_L", cfg, lid_mat)
    build_eyelid_hemi("chick_lid_bot_R", cfg, lid_mat)
    build_cheek("chick_cheek_L", cheek_mat)
    build_cheek("chick_cheek_R", cheek_mat)

    if stage_name == "chick":
        tuft_mat = make_solid_material("chick_tuft_mat", hex_rgba(0xDFAF38), roughness=0.88)
        build_tuft(tuft_mat)
    if cfg["comb"] > 0:
        build_comb(cfg, comb_mat)
    if cfg["wattle"] > 0:
        build_wattle(cfg, wattle_mat)
    if cfg["tail"] > 0:
        build_tail(stage_name, cfg)
    if cfg["ruff"] is not None:
        build_ruff(cfg)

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
