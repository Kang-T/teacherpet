"""Build sculpted 85-90+ cozy miniature diorama GLBs for TeacherPet 3D v2.5.

Generates 4 rich yet lightweight GLBs in src/renderer/models/:
  - coop.glb          (coop_body, coop_roof, coop_ridge)
  - pigsty.glb        (pigsty_shelter, pigsty_straw, pigsty_fence)
  - garden.glb        (garden_bed, garden_sprouts, garden_growing, garden_ripe)
  - props_diorama.glb (10 upgraded cozy props)

Uses persistent C-level bmesh int layer ('cidx') so every face keeps exact warm linear
vertex color + baked warm crevice AO across recalc_face_normals.
"""
import math
import os
import sys
import bpy
import bmesh
from mathutils import Vector, Matrix

sys.path.insert(0, os.path.dirname(__file__))
import bird_common as BC


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def rgb(hex_val):
    return BC.hex_rgba(hex_val)


def tint_ao(rgba, ao, sh=(0.64, 0.50, 0.39)):
    k = max(0.0, min(0.65, ao))
    return (
        rgba[0] * ((1.0 - k) + sh[0] * k),
        rgba[1] * ((1.0 - k) + sh[1] * k),
        rgba[2] * ((1.0 - k) + sh[2] * k),
        1.0,
    )


def m_tr(x=0.0, y=0.0, z=0.0, rx=0.0, ry=0.0, rz=0.0):
    return (
        Matrix.Translation((x, y, z))
        @ Matrix.Rotation(ry, 4, "Y")
        @ Matrix.Rotation(rx, 4, "X")
        @ Matrix.Rotation(rz, 4, "Z")
    )


def _paint_new_faces(bm, fc, color):
    layer = bm.faces.layers.int.get("cidx") or bm.faces.layers.int.new("cidx")
    pal = fc.setdefault("_pal", [(1.0, 1.0, 1.0, 1.0)])
    pal.append(color)
    idx = len(pal) - 1
    for f in bm.faces:
        if f[layer] == 0:
            f[layer] = idx


def add_box(bm, sx, sy, sz, matrix, color, fc, bevel=0.0):
    res = bmesh.ops.create_cube(bm, size=1.0)
    verts = res["verts"]
    sm = Matrix.Diagonal((sx, sy, sz, 1.0))
    xf = matrix @ sm
    for v in verts:
        p = xf @ v.co
        v.co = BC.t2b(p.x, p.y, p.z)
    if bevel > 0.0:
        vset = set(verts)
        edges = [e for e in bm.edges if e.verts[0] in vset and e.verts[1] in vset]
        bmesh.ops.bevel(bm, geom=edges, offset=bevel, segments=1, affect='EDGES', clamp_overlap=True)
    _paint_new_faces(bm, fc, color)
    return verts


def add_cyl(bm, p0, p1, r0, r1, segs, color, fc):
    BC.add_capped_cyl(bm, p0, p1, r0, r1, segs)
    _paint_new_faces(bm, fc, color)


def add_ellip(bm, seg_u, seg_v, radii, matrix, color, fc, shape_fn=None):
    BC.add_ellipsoid_to_bm(bm, seg_u, seg_v, radii[0], radii[1], radii[2], matrix, shape_fn)
    _paint_new_faces(bm, fc, color)


def add_torus(bm, major, minor, seg_u, seg_v, matrix, color, fc, arc=math.tau):
    rings = []
    closed = abs(arc - math.tau) < 1e-3
    count = seg_u if closed else seg_u + 1
    for iu in range(count):
        th = (iu / seg_u) * arc
        ct, st = math.cos(th), math.sin(th)
        row = []
        for iv in range(seg_v):
            ph = (iv / seg_v) * math.tau
            cp, sp = math.cos(ph), math.sin(ph)
            rr = major + minor * cp
            p = matrix @ Vector((rr * ct, minor * sp, rr * st))
            row.append(bm.verts.new(BC.t2b(p.x, p.y, p.z)))
        rings.append(row)
    for iu in range(seg_u):
        nu = (iu + 1) % len(rings)
        for iv in range(seg_v):
            nv = (iv + 1) % seg_v
            bm.faces.new((rings[iu][iv], rings[nu][iv], rings[nu][nv], rings[iu][nv]))
    if not closed:
        bm.faces.new(list(reversed(rings[0])))
        bm.faces.new(rings[-1])
    _paint_new_faces(bm, fc, color)


def apply_box_uv(mesh, scale=0.45):
    uv_layer = mesh.uv_layers.new(name="UVMap")
    verts = mesh.vertices
    for poly in mesh.polygons:
        n = poly.normal
        ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
        for li in poly.loop_indices:
            v = verts[mesh.loops[li].vertex_index].co
            if az >= ax and az >= ay:
                uv_layer.data[li].uv = (v.x * scale, v.y * scale)
            elif ax >= ay:
                uv_layer.data[li].uv = (v.y * scale, v.z * scale)
            else:
                uv_layer.data[li].uv = (v.x * scale, v.z * scale)


def finalize_mesh(name, bm, fc, mat, smooth=True, ao_fn=None, uv_scale=0.45):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    layer = bm.faces.layers.int.get("cidx")
    pal = fc.get("_pal", [(1.0, 1.0, 1.0, 1.0)])
    p_cols = [pal[f[layer]] if (layer and 0 <= f[layer] < len(pal)) else (1.0, 1.0, 1.0, 1.0) for f in bm.faces]
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()

    apply_box_uv(mesh, uv_scale)
    attr = mesh.color_attributes.new(name="Color", type="BYTE_COLOR", domain="CORNER")
    verts = mesh.vertices
    for pi, poly in enumerate(mesh.polygons):
        base_c = p_cols[pi] if pi < len(p_cols) else (1.0, 1.0, 1.0, 1.0)
        for li in poly.loop_indices:
            v = verts[mesh.loops[li].vertex_index].co
            tx, ty, tz = v.x, v.z, -v.y
            c = tint_ao(base_c, ao_fn(tx, ty, tz)) if ao_fn else base_c
            attr.data[li].color = BC.col_linear(c)

    obj = bpy.data.objects.new(name, mesh)
    obj.data.materials.append(mat)
    if smooth:
        for p in obj.data.polygons:
            p.use_smooth = True
    bpy.context.collection.objects.link(obj)
    return obj


def export_glb(filename):
    os.makedirs(BC.OUT_DIR, exist_ok=True)
    out = os.path.join(BC.OUT_DIR, filename)
    bpy.ops.export_scene.gltf(
        filepath=out,
        export_format="GLB",
        export_yup=True,
        export_apply=True,
        export_texcoords=True,
        export_normals=True,
        export_materials="EXPORT",
        export_vertex_color="MATERIAL",
    )
    print(f"Exported {out} ({os.path.getsize(out)} bytes)")


# ─────────────────────────────────────────────────────────────
# 1. COOP.GLB — Honey-oak plank coop + scallop terracotta tiles
# ─────────────────────────────────────────────────────────────
def build_coop():
    clear_scene()
    wood_mat = BC.make_vcol_material("coop_wood_mat", roughness=0.80)
    roof_mat = BC.make_vcol_material("coop_roof_mat", roughness=0.70)

    W, D, H = 3.6, 2.6, 2.0
    oak = rgb(0xDBA66D)
    oak_dark = rgb(0xBF864E)
    timber = rgb(0x8C5D34)
    trim = rgb(0xC9935B)
    door_in = rgb(0x2F1D10)
    glass = rgb(0x9BCBE4)
    straw = rgb(0xE9C35F)
    straw_h = rgb(0xF4D57A)
    gold = rgb(0xE6B13E)
    white = rgb(0xFFFFFF)
    tile_alt = rgb(0xEFEAE4)

    bm, fc = bmesh.new(), {}
    # Main honey-oak body
    add_box(bm, W, H, D, m_tr(0, H / 2 + 0.22, 0), oak, fc, bevel=0.05)
    # Horizontal plank trim bands
    for i in range(5):
        py = 0.42 + i * 0.42
        add_box(bm, W + 0.05, 0.06, D + 0.05, m_tr(0, py, 0), oak_dark, fc)
    # 4 chunky chamfered stilts
    for lx in (-W / 2 + 0.24, W / 2 - 0.24):
        for lz in (-D / 2 + 0.24, D / 2 - 0.24):
            add_box(bm, 0.30, 0.34, 0.30, m_tr(lx, 0.17, lz), timber, fc, bevel=0.03)
    # Beveled warm corner posts
    for cx in (-W / 2 + 0.05, W / 2 - 0.05):
        for cz in (-D / 2 + 0.05, D / 2 - 0.05):
            add_box(bm, 0.22, H + 0.12, 0.22, m_tr(cx, H / 2 + 0.22, cz), trim, fc, bevel=0.03)
    # Gable triangle fill (stepped planks)
    rh = 1.18
    for i in range(5):
        t = i / 5.0
        gw = (W + 0.08) * (1.0 - t)
        add_box(bm, gw, rh / 4.2, D + 0.02, m_tr(0, H + 0.22 + rh * (t + 0.11), 0), oak if i % 2 == 0 else oak_dark, fc)
    # Gable attic vent window
    add_box(bm, 0.50, 0.50, 0.10, m_tr(0, H + 0.64, D / 2 + 0.05), timber, fc, bevel=0.02)
    add_box(bm, 0.32, 0.32, 0.12, m_tr(0, H + 0.64, D / 2 + 0.06), door_in, fc)
    # Arched cozy doorway + thick timber frame
    add_box(bm, 1.10, 0.96, 0.14, m_tr(0, 0.70, D / 2 + 0.02), door_in, fc)
    add_cyl(bm, (0, 1.16, D / 2 - 0.05), (0, 1.16, D / 2 + 0.09), 0.55, 0.55, 12, door_in, fc)
    add_torus(bm, 0.59, 0.11, 12, 6, m_tr(0, 1.16, D / 2 + 0.03, rx=math.pi / 2), timber, fc, math.pi)
    for sx in (-0.60, 0.60):
        add_box(bm, 0.18, 0.98, 0.16, m_tr(sx, 0.70, D / 2 + 0.03), timber, fc, bevel=0.02)
    # Lush golden straw peeking out of doorway!
    add_ellip(bm, 10, 5, (0.50, 0.14, 0.32), m_tr(0, 0.28, D / 2 - 0.02), straw, fc)
    for i in range(5):
        a = -0.6 + i * 0.3
        add_box(bm, 0.28, 0.04, 0.06, m_tr(math.sin(a) * 0.28, 0.34, D / 2 + 0.10, ry=a + 0.4), straw_h, fc)
    # Chunky plank ramp with rounded cleats
    add_box(bm, 1.12, 0.11, 1.82, m_tr(0, 0.22, D / 2 + 0.80, rx=0.23), oak_dark, fc, bevel=0.02)
    for i in range(4):
        add_box(bm, 0.98, 0.07, 0.11, m_tr(0, 0.29 + (3 - i) * 0.076, D / 2 + 0.36 + i * 0.36, rx=0.23), timber, fc, bevel=0.015)
    # Side window with timber shutters + cross mullions
    for side in (-1, 1):
        wx = side * (W / 2 + 0.02)
        add_box(bm, 0.12, 0.80, 0.90, m_tr(wx, 1.44, 0.16), timber, fc, bevel=0.02)
        add_box(bm, 0.13, 0.62, 0.72, m_tr(wx + side * 0.01, 1.44, 0.16), glass, fc)
        add_box(bm, 0.15, 0.64, 0.07, m_tr(wx + side * 0.02, 1.44, 0.16), timber, fc)
        add_box(bm, 0.15, 0.07, 0.74, m_tr(wx + side * 0.02, 1.44, 0.16), timber, fc)
    # Cozy left nesting side box with sloped roof lid
    add_box(bm, 0.80, 0.92, 1.78, m_tr(-W / 2 - 0.36, 1.00, -0.18), oak_dark, fc, bevel=0.03)
    add_box(bm, 1.02, 0.13, 1.98, m_tr(-W / 2 - 0.40, 1.52, -0.18, rz=0.28), oak, fc, bevel=0.02)
    # Subtle gable roof ball finial
    add_cyl(bm, (0, H + 0.22 + rh + 0.08, 0), (0, H + 0.22 + rh + 0.54, 0), 0.04, 0.035, 6, timber, fc)
    add_ellip(bm, 8, 5, (0.11, 0.11, 0.11), m_tr(0, H + 0.22 + rh + 0.60, 0), gold, fc)

    def coop_ao(_tx, ty, tz):
        ao = 0.0
        if ty < 0.55:
            ao = max(ao, (0.55 - ty) / 0.55 * 0.38)
        if 1.85 < ty < 2.38:
            ao = max(ao, (ty - 1.85) / 0.53 * 0.32)
        if tz > D / 2 - 0.15 and ty < 1.6 and abs(_tx) < 0.8:
            ao = max(ao, 0.18)
        return ao

    finalize_mesh("coop_body", bm, fc, wood_mat, smooth=False, ao_fn=coop_ao, uv_scale=0.38)

    # Curved overlapping scallop terracotta roof tiles (pure white vertex-color base for skin tinting!)
    bm_r, fcr = bmesh.new(), {}
    ow = 0.42
    slope_len = math.hypot(W / 2 + ow, rh) + 0.16
    ang = math.atan2(rh, W / 2 + ow)
    depth_r = D + ow * 2 + 0.28
    for side in (-1, 1):
        cx = side * (W / 2 + ow) / 2.0
        cy = H + 0.22 + rh / 2.0 + 0.08
        rot = m_tr(cx, cy, 0) @ Matrix.Rotation(-side * ang, 4, "Z")
        add_box(bm_r, slope_len, 0.12, depth_r, rot, white, fcr)
        # 4 rows x 6 overlapping scalloped tiles
        for ri in range(4):
            sx = side * (slope_len * 0.38 - ri * slope_len * 0.24)
            for ci in range(6):
                sz = -depth_r * 0.42 + ci * (depth_r * 0.168)
                t_xf = rot @ m_tr(sx, 0.095 + ri * 0.025, sz, rz=-side * 0.06)
                add_ellip(bm_r, 6, 4, (slope_len * 0.16, 0.065, depth_r * 0.095), t_xf, white if (ri + ci) % 2 == 0 else tile_alt, fcr)

    finalize_mesh("coop_roof", bm_r, fcr, roof_mat, smooth=True, ao_fn=lambda _x, y, _z: max(0.0, (2.6 - y) * 0.22), uv_scale=0.55)

    bm_rg, fcrg = bmesh.new(), {}
    add_cyl(bm_rg, (0, H + 0.22 + rh + 0.14, -depth_r / 2 - 0.05), (0, H + 0.22 + rh + 0.14, depth_r / 2 + 0.05), 0.14, 0.14, 8, white, fcrg)
    finalize_mesh("coop_ridge", bm_rg, fcrg, roof_mat, smooth=True, uv_scale=0.5)

    export_glb("coop.glb")


# ─────────────────────────────────────────────────────────────
# 2. PIGSTY.GLB — Cedar half-roof shelter + lush 3D straw + lashed log fence
# ─────────────────────────────────────────────────────────────
def build_pigsty():
    clear_scene()
    wood_mat = BC.make_vcol_material("pigsty_wood_mat", roughness=0.82)
    straw_mat = BC.make_vcol_material("pigsty_straw_mat", roughness=0.92)

    timber = rgb(0x9E6B40)
    timber_d = rgb(0x704827)
    shingle_a = rgb(0xB57947)
    shingle_b = rgb(0x965E33)
    shingle_c = rgb(0xC98E58)
    rope = rgb(0xD8BA88)
    straw_a = rgb(0xE8BE55)
    straw_b = rgb(0xF6D97C)
    straw_c = rgb(0xC99838)
    sign_bg = rgb(0xF2E5C9)

    bm_s, fcs = bmesh.new(), {}
    SW, SD, SH = 5.6, 3.2, 2.35
    sx0, sz0 = 0.0, -1.75
    # 4 chamfered corner posts + diagonal knee braces
    for px in (-SW / 2 + 0.22, SW / 2 - 0.22):
        add_box(bm_s, 0.24, SH, 0.24, m_tr(sx0 + px, SH / 2, sz0 - SD / 2 + 0.22), timber_d, fcs, bevel=0.03)
        add_box(bm_s, 0.24, SH + 0.42, 0.24, m_tr(sx0 + px, (SH + 0.42) / 2, sz0 + SD / 2 - 0.22), timber_d, fcs, bevel=0.03)
        # Knee braces on front & sides
        sign = -1 if px > 0 else 1
        add_box(bm_s, 0.65, 0.14, 0.14, m_tr(sx0 + px + sign * 0.28, SH + 0.05, sz0 + SD / 2 - 0.22, rz=sign * -0.78), timber, fcs, bevel=0.015)
        add_box(bm_s, 0.14, 0.65, 0.14, m_tr(sx0 + px, SH - 0.05, sz0 + SD / 2 - 0.50, rx=0.78), timber, fcs, bevel=0.015)
    # Horizontal plank windbreak walls (back + partial sides)
    for i in range(4):
        py = 0.28 + i * 0.36
        add_box(bm_s, SW - 0.22, 0.31, 0.15, m_tr(sx0, py, sz0 - SD / 2 + 0.20), timber if i % 2 == 0 else shingle_a, fcs)
        for px in (-SW / 2 + 0.18, SW / 2 - 0.18):
            add_box(bm_s, 0.15, 0.31, SD - 0.38, m_tr(sx0 + px, py, sz0 - 0.04), timber if i % 2 == 0 else shingle_a, fcs)
    # Pitched rustic wooden shingle roof (thick staggered cedar shakes w/ layered step relief!)
    rxf = m_tr(sx0, SH + 0.30, sz0, rx=-0.16)
    add_box(bm_s, SW + 0.74, 0.14, SD + 0.78, rxf, timber_d, fcs, bevel=0.02)
    cols = [shingle_a, shingle_b, shingle_c]
    for ri in range(4):
        z_off = -SD * 0.37 + ri * (SD * 0.255)
        stagger = (SW * 0.065) if (ri % 2 == 1) else 0.0
        for ci in range(7):
            x_off = -SW * 0.48 + ci * (SW * 0.158) + stagger
            if x_off > SW * 0.56:
                continue
            w_sh = SW * 0.146
            d_sh = SD * (0.295 + (0.04 if (ri == 3 and ci % 2 == 0) else 0.0))
            y_sh = 0.115 + (3 - ri) * 0.028 + ((ci % 2) * 0.012)
            tilt_x = 0.075 + ((ci + ri) % 2) * 0.022
            add_box(bm_s, w_sh, 0.13, d_sh, rxf @ m_tr(x_off, y_sh, z_off, rx=tilt_x), cols[(ri * 2 + ci) % 3], fcs)
    # Front ridge beam trim + side bargeboards
    add_box(bm_s, SW + 0.84, 0.20, 0.22, rxf @ m_tr(0, 0.17, SD / 2 + 0.33), timber_d, fcs, bevel=0.025)
    add_box(bm_s, SW + 0.84, 0.18, 0.22, rxf @ m_tr(0, 0.22, -SD / 2 - 0.30), timber_d, fcs, bevel=0.025)

    def shelter_ao(tx, ty, tz):
        ao = 0.0
        if ty < 0.65:
            ao = max(ao, (0.65 - ty) / 0.65 * 0.44)
        if 1.80 < ty < 2.65 and tz < sz0 + SD / 2:
            ao = max(ao, 0.34)
        # Subtle plank seam shading + corner grounding
        if ty < SH and abs(tx) > SW * 0.42:
            ao = max(ao, 0.16)
        return min(0.55, ao + 0.08 * (math.sin(ty * 17.0) * 0.5 + 0.5))

    finalize_mesh("pigsty_shelter", bm_s, fcs, wood_mat, smooth=False, ao_fn=shelter_ao, uv_scale=0.35)

    # Lush tufted golden straw bed: recessed core + 48 criss-crossed & radiating sheaves!
    bm_st, fcst = bmesh.new(), {}
    def straw_bump(x, y, z, th, ph):
        w = 0.055 * math.sin(ph * 11.0) * math.sin(th) + 0.025 * math.cos(x * 5.5 + z * 6.0)
        return (x, max(0.01, y + w), z)
    add_ellip(bm_st, 12, 4, (2.58, 0.33, 1.42), m_tr(sx0, 0.16, sz0 + 0.24), straw_a, fcst, straw_bump)
    # Outer radiating straw halo fanning past rim
    for i in range(26):
        a = i / 26.0 * math.tau + (i % 2) * 0.08
        tx = sx0 + math.cos(a) * 2.38
        tz = sz0 + 0.24 + math.sin(a) * 1.28
        ty = 0.20 + (i % 3) * 0.055
        ln = 0.68 + (i % 3) * 0.16
        col = straw_b if i % 3 == 0 else (straw_a if i % 3 == 1 else straw_c)
        add_box(bm_st, ln, 0.068, 0.115, m_tr(tx, ty, tz, rx=0.12 * math.sin(i * 1.7), ry=-a + (i % 3 - 1) * 0.26, rz=-0.16 - (i % 2) * 0.08), col, fcst)
    # Inner criss-crossed golden tufts covering the entire bed surface
    for i in range(22):
        a = i * 2.39996  # golden angle scatter
        rad = math.sqrt((i + 0.5) / 22.0) * 2.15
        tx = sx0 + math.cos(a) * rad * 1.05
        tz = sz0 + 0.24 + math.sin(a) * rad * 0.62
        ty = 0.21 + (1.0 - min(1.0, rad / 1.8)) * 0.10
        ln = 0.60 + (i % 3) * 0.14
        col = straw_b if i % 2 == 0 else straw_a
        add_box(bm_st, ln, 0.046, 0.088, m_tr(tx, ty, tz, rx=0.10 * math.cos(i), ry=a * 1.7, rz=0.15 * math.sin(i)), col, fcst)
    finalize_mesh("pigsty_straw", bm_st, fcst, straw_mat, smooth=True, ao_fn=lambda _x, y, _z: max(0.0, (0.20 - y) * 1.7), uv_scale=0.65)

    # Rustic double-rail log fence with rope lashings wrapping spacious pig yard (wide front open!)
    bm_f, fcf = bmesh.new(), {}
    fx0, fx1, fz0, fz1 = -4.2, 4.2, -3.55, 2.25
    posts = [
        (fx0, fz0), (fx0, -1.6), (fx0, 0.3), (fx0, fz1),
        (-1.8, fz0), (1.8, fz0),
        (fx1, fz0), (fx1, -1.6), (fx1, 0.3), (fx1, fz1),
    ]
    for px, pz in posts:
        add_cyl(bm_f, (px, 0, pz), (px, 1.22, pz), 0.165, 0.150, 8, timber_d, fcf)
        add_ellip(bm_f, 7, 4, (0.165, 0.09, 0.165), m_tr(px, 1.22, pz), timber, fcf)
        for ry in (0.42, 0.86):
            add_torus(bm_f, 0.195, 0.062, 6, 4, m_tr(px, ry, pz), rope, fcf)
    for ry in (0.42, 0.86):
        add_cyl(bm_f, (fx0, ry, fz0), (fx1, ry, fz0), 0.122, 0.122, 7, timber, fcf)
        add_cyl(bm_f, (fx0, ry, fz0), (fx0, ry, fz1), 0.122, 0.122, 7, timber, fcf)
        add_cyl(bm_f, (fx1, ry, fz0), (fx1, ry, fz1), 0.122, 0.122, 7, timber, fcf)
    # Corner wooden toilet sign (framed plaque + cute brown emblem dots so it reads clearly)
    sx_p, sz_p = fx1 + 0.98, -0.35
    add_cyl(bm_f, (sx_p, 0, sz_p), (sx_p, 1.32, sz_p), 0.075, 0.068, 6, timber_d, fcf)
    add_box(bm_f, 1.30, 0.82, 0.11, m_tr(sx_p, 1.18, sz_p, ry=-0.20), timber_d, fcf)
    add_box(bm_f, 1.12, 0.64, 0.115, m_tr(sx_p, 1.18, sz_p + 0.012, ry=-0.20), sign_bg, fcf)
    # Bold high-contrast cute toilet emblem (tiered swirl icon left + bold dash lines right)
    em_col = rgb(0x4E2E18)
    for ex, ey, rx_e, ry_e in [(-0.24, 1.04, 0.19, 0.10), (-0.24, 1.16, 0.14, 0.09), (-0.24, 1.27, 0.085, 0.075)]:
        add_ellip(bm_f, 6, 3, (rx_e, ry_e, 0.05), m_tr(sx_p + ex * 0.98, ey, sz_p + 0.078 - ex * 0.20, ry=-0.20), em_col, fcf)
    for ey in (1.26, 1.12):
        add_box(bm_f, 0.34, 0.085, 0.05, m_tr(sx_p + 0.22 * 0.98, ey, sz_p + 0.078 - 0.22 * 0.20, ry=-0.20), em_col, fcf)

    finalize_mesh("pigsty_fence", bm_f, fcf, wood_mat, smooth=True, ao_fn=lambda _x, y, _z: max(0.0, (0.35 - y) * 1.1), uv_scale=0.42)
    export_glb("pigsty.glb")


# ─────────────────────────────────────────────────────────────
# 3. GARDEN.GLB — Raised timber planter + compost bin + wheelbarrow + lush 3-stage veggies
# ─────────────────────────────────────────────────────────────
def build_garden():
    clear_scene()
    mat = BC.make_vcol_material("garden_mat", roughness=0.80)

    timber = rgb(0xB8824B)
    timber_d = rgb(0x885B32)
    iron = rgb(0x4F4A46)
    soil = rgb(0x5E3E26)
    soil_d = rgb(0x492F1C)
    stone = rgb(0xB7B0A2)
    metal_can = rgb(0x6D9EC4)
    sprout_c = rgb(0x84D14D)
    leaf_mid = rgb(0x4CA641)
    leaf_dark = rgb(0x367F31)
    cabbage_in = rgb(0x95DC6A)
    carrot_o = rgb(0xF57F27)

    bm, fc = bmesh.new(), {}
    BW, BD, BH = 5.0, 4.0, 0.62
    # Raised timber bed planks with beveled edges
    for i in range(2):
        py = 0.16 + i * 0.30
        add_box(bm, BW, 0.27, 0.20, m_tr(0, py, BD / 2), timber if i else timber_d, fc)
        add_box(bm, BW, 0.27, 0.20, m_tr(0, py, -BD / 2), timber if i else timber_d, fc)
        add_box(bm, 0.20, 0.27, BD, m_tr(-BW / 2, py, 0), timber if i else timber_d, fc)
        add_box(bm, 0.20, 0.27, BD, m_tr(BW / 2, py, 0), timber if i else timber_d, fc)
    # 4 corner posts + iron caps
    for cx in (-BW / 2, BW / 2):
        for cz in (-BD / 2, BD / 2):
            add_box(bm, 0.32, BH + 0.14, 0.32, m_tr(cx, (BH + 0.14) / 2, cz), timber_d, fc)
            add_box(bm, 0.35, 0.08, 0.35, m_tr(cx, BH + 0.14, cz), iron, fc)
    # Soil base + 3 plump furrowed soil ridges
    add_box(bm, BW - 0.18, 0.50, BD - 0.18, m_tr(0, 0.27, 0), soil_d, fc)
    # Level beveled soil ridges (uniform top Y=0.595 across all 4 cx positions so center & outer carrots sit identically!)
    for rz in (-1.26, 0.0, 1.26):
        add_box(bm, BW - 0.62, 0.14, 0.72, m_tr(0, 0.525, rz), soil, fc, bevel=0.045)

    # Slatted wooden compost bin angled 16 deg (3/4 view so lid thickness & side slats read clearly!)
    cm = m_tr(-3.75, 0.0, -0.52, ry=0.28)
    for i in range(4):
        py = 0.15 + i * 0.26
        add_box(bm, 1.38, 0.22, 1.38, cm @ m_tr(0, py, 0), timber if i % 2 == 0 else timber_d, fc)
    add_box(bm, 1.24, 0.96, 1.24, cm @ m_tr(0, 0.50, 0), soil_d, fc)
    add_ellip(bm, 7, 4, (0.58, 0.20, 0.58), cm @ m_tr(0, 0.98, 0), soil, fc)
    for k in range(5):
        ak = k * 1.25
        add_ellip(bm, 5, 3, (0.14, 0.08, 0.11), cm @ m_tr(math.cos(ak) * 0.28, 1.12, math.sin(ak) * 0.24), rgb(0x755233) if k % 2 == 0 else rgb(0xD8B45A), fc)
    hinge_m = cm @ m_tr(0, 1.04, -0.69)
    for hx in (-0.42, 0.42):
        add_box(bm, 0.12, 0.10, 0.18, hinge_m @ m_tr(hx, 0.02, 0.0), iron, fc)
    lid_m = hinge_m @ m_tr(0, 0, 0, rx=-2.02)
    add_box(bm, 1.46, 0.12, 1.40, lid_m @ m_tr(0, 0.06, 0.70), timber, fc)
    add_box(bm, 1.50, 0.08, 0.13, lid_m @ m_tr(0, 0.06, 1.38), timber_d, fc)
    for bx in (-0.54, 0.54):
        add_box(bm, 0.13, 0.09, 1.24, lid_m @ m_tr(bx, -0.02, 0.68), timber_d, fc)

    # Cute wooden wheelbarrow (right side)
    wx0, wz0 = 4.18, -0.72
    add_box(bm, 1.25, 0.55, 0.92, m_tr(wx0, 0.62, wz0, rz=-0.10), timber, fc)
    add_ellip(bm, 8, 4, (0.56, 0.26, 0.40), m_tr(wx0, 0.86, wz0, rz=-0.08), soil, fc)
    add_ellip(bm, 5, 3, (0.14, 0.08, 0.12), m_tr(wx0 - 0.18, 1.04, wz0 + 0.08), rgb(0xD8B45A), fc)
    add_torus(bm, 0.27, 0.065, 10, 4, m_tr(wx0 + 0.72, 0.30, wz0, rx=math.pi / 2), iron, fc)
    add_cyl(bm, (wx0 + 0.72, 0.30, wz0 - 0.08), (wx0 + 0.72, 0.30, wz0 + 0.08), 0.17, 0.17, 8, timber, fc)
    add_cyl(bm, (wx0 + 0.72, 0.30, wz0 - 0.11), (wx0 + 0.72, 0.30, wz0 + 0.11), 0.07, 0.07, 6, rgb(0xD8B45A), fc)
    for sz in (-0.34, 0.34):
        add_cyl(bm, (wx0 - 1.15, 0.66, wz0 + sz), (wx0 + 0.68, 0.32, wz0 + sz), 0.05, 0.05, 6, timber_d, fc)
        add_cyl(bm, (wx0 - 0.45, 0.0, wz0 + sz), (wx0 - 0.45, 0.48, wz0 + sz), 0.05, 0.05, 6, timber_d, fc)

    # Cute blue metal watering can (front right, well clear of wheelbarrow wheel) w/ brass sprinkler rose & closed handles
    kx, kz = 3.92, 1.56
    brass = rgb(0xDDB866)
    brass_d = rgb(0xA4823E)
    can_d = rgb(0x4E7CA2)
    add_cyl(bm, (kx, 0.0, kz), (kx, 0.56, kz), 0.28, 0.24, 10, metal_can, fc)
    add_cyl(bm, (kx - 0.19, 0.20, kz + 0.04), (kx - 0.56, 0.50, kz + 0.12), 0.056, 0.036, 6, metal_can, fc)
    # Flared conical brass sprinkler rose nozzle (샤워캡)
    add_cyl(bm, (kx - 0.54, 0.48, kz + 0.11), (kx - 0.67, 0.59, kz + 0.15), 0.036, 0.122, 8, brass, fc)
    add_cyl(bm, (kx - 0.67, 0.59, kz + 0.15), (kx - 0.695, 0.61, kz + 0.16), 0.120, 0.105, 8, brass_d, fc)
    # Solid closed rear pouring handle (3-segment D-grip anchored into wall!) + arched top carry strap
    add_cyl(bm, (kx + 0.21, 0.47, kz - 0.02), (kx + 0.42, 0.44, kz - 0.05), 0.032, 0.032, 6, can_d, fc)
    add_cyl(bm, (kx + 0.42, 0.44, kz - 0.05), (kx + 0.43, 0.16, kz - 0.05), 0.032, 0.032, 6, can_d, fc)
    add_cyl(bm, (kx + 0.43, 0.16, kz - 0.05), (kx + 0.23, 0.14, kz - 0.02), 0.032, 0.032, 6, can_d, fc)
    add_torus(bm, 0.22, 0.028, 8, 4, m_tr(kx, 0.54, kz, rx=-math.pi / 2), can_d, fc, math.pi)

    # True elliptical warm sandstone stepping stones (tagged via custom int layer -> clean UV flattening without magic coords!)
    stone_layer = bm.faces.layers.int.new("is_stone")
    stone_warm = rgb(0xCFC4AE)
    stone_cool = rgb(0xBCB4A4)
    for idx_s, (px, pz, rx, rz, ry_s) in enumerate([(-0.48, 2.70, 0.48, 0.33, 0.24), (0.48, 3.22, 0.52, 0.35, -0.32), (-0.18, 3.74, 0.44, 0.30, 0.18)]):
        prev_n = len(bm.faces)
        add_ellip(bm, 12, 4, (rx, 0.068, rz), m_tr(px, 0.024, pz, ry=ry_s), stone_warm if idx_s % 2 == 0 else stone_cool, fc)
        bm.faces.ensure_lookup_table()
        for fi in range(prev_n, len(bm.faces)):
            bm.faces[fi][stone_layer] = 1
    stone_indices = {i for i, f in enumerate(bm.faces) if f[stone_layer] == 1}

    gb_obj = finalize_mesh("garden_bed", bm, fc, mat, smooth=False, ao_fn=lambda _x, y, _z: max(0.0, (0.35 - y) * 1.05), uv_scale=0.38)
    gb_mesh = gb_obj.data
    uv_l = gb_mesh.uv_layers.active.data
    for pi, poly in enumerate(gb_mesh.polygons):
        if pi in stone_indices:
            poly.use_smooth = True
            for li in poly.loop_indices:
                uv_l[li].uv = (0.5, 0.5)

    # Stage 1: Bright twin-leaf sprouts
    bm1, fc1 = bmesh.new(), {}
    for rz in (-1.26, 0.0, 1.26):
        for cx in (-1.65, -0.55, 0.55, 1.65):
            add_cyl(bm1, (cx, 0.56, rz), (cx, 0.84, rz), 0.035, 0.025, 5, leaf_mid, fc1)
            add_ellip(bm1, 5, 2, (0.17, 0.055, 0.095), m_tr(cx - 0.14, 0.86, rz, rz=0.35), sprout_c, fc1)
            add_ellip(bm1, 5, 2, (0.17, 0.055, 0.095), m_tr(cx + 0.14, 0.86, rz, rz=-0.35), sprout_c, fc1)
    finalize_mesh("garden_sprouts", bm1, fc1, mat, smooth=True, uv_scale=0.8)

    # Stage 2: Growing leafy rosettes
    bm2, fc2 = bmesh.new(), {}
    for rz in (-1.26, 0.0, 1.26):
        for cx in (-1.65, -0.55, 0.55, 1.65):
            for k in range(4):
                a = k / 4.0 * math.tau
                add_ellip(bm2, 5, 2, (0.24, 0.09, 0.14), m_tr(cx + math.cos(a) * 0.16, 0.78, rz + math.sin(a) * 0.16, ry=a, rz=0.28), leaf_mid if k % 2 == 0 else sprout_c, fc2)
    finalize_mesh("garden_growing", bm2, fc2, mat, smooth=True, uv_scale=0.8)

    # Stage 3: Multi-layered cabbages (back), wide curly lettuces (mid), plump carrots w/ 10 feathery fronds (front)!
    cab_outer = rgb(0x2F782E)
    cab_mid = rgb(0x4CA641)
    cab_core = rgb(0xA8E57C)
    let_hi = rgb(0x7FD44E)
    let_lo = rgb(0x4FAE3E)
    car_hi = rgb(0xFA8422)
    bm3, fc3 = bmesh.new(), {}
    for cx in (-1.65, -0.55, 0.55, 1.65):
        # Back row (z=-1.26): plump rounded storybook cabbages (smooth curved outer leaves + soft round inner rosette head)
        add_ellip(bm3, 7, 4, (0.32, 0.28, 0.32), m_tr(cx, 0.88, -1.26), cab_core, fc3)
        for k in range(6):
            a = k / 6.0 * math.tau + 0.15
            add_ellip(bm3, 6, 3, (0.36, 0.26, 0.17), m_tr(cx + math.cos(a) * 0.30, 0.77, -1.26 + math.sin(a) * 0.30, ry=a + math.pi / 2, rx=0.44), cab_outer, fc3)
        for k in range(5):
            a2 = k / 5.0 * math.tau + 0.52
            add_ellip(bm3, 5, 3, (0.27, 0.21, 0.14), m_tr(cx + math.cos(a2) * 0.20, 0.86, -1.26 + math.sin(a2) * 0.20, ry=a2 + math.pi / 2, rx=0.30), cab_mid, fc3)
        # Uniform level soil ridge surface Y = 0.595 across all 4 cx positions (zero center burial!)
        y_surf = 0.595
        # Middle row (z=0.0): plump smooth rounded ruffled lime salad lettuces (fuller dome + 5 curved petals!)
        let_bright = rgb(0x9AE85A)
        let_gold = rgb(0xBCEF78)
        add_ellip(bm3, 6, 3, (0.27, 0.22, 0.26), m_tr(cx, y_surf + 0.19, 0.0), let_gold, fc3)
        for k in range(5):
            a = k / 5.0 * math.tau + 0.22
            add_ellip(bm3, 6, 3, (0.30, 0.15, 0.22), m_tr(cx + math.cos(a) * 0.25, y_surf + 0.15, math.sin(a) * 0.22, ry=a, rz=-0.26), let_bright if k % 2 == 0 else let_lo, fc3)
        # Front row (z=+1.26): all 4 carrots uniformly plump & seated cleanly on flat soil ridge + 10 balanced feathery fronds!
        c_idx = int(round((cx + 1.65) / 1.10))
        add_ellip(bm3, 7, 3, (0.23, 0.14, 0.23), m_tr(cx, y_surf + 0.052, 1.26), car_hi, fc3)
        for k in range(10):
            # Zero-mean per-frond jitter (sin wave -> identical average height & width across all 4 carrots!)
            jit = math.sin(k * 2.3 + c_idx * 1.7) * 0.022
            a = k / 10.0 * math.tau + c_idx * 0.35 + jit * 1.2
            outer = (k % 2 == 0)
            tilt = (0.86 if outer else 0.38) + jit * 1.5
            rad = (0.155 if outer else 0.072) + jit * 0.12
            h_y = y_surf + (0.27 if outer else 0.35) + jit * 0.35
            ln_y = (0.27 if outer else 0.23) + jit * 0.35
            w_x = 0.074 if outer else 0.062
            col_f = cab_outer if (k % 3 == 0) else (cab_mid if outer else let_hi)
            add_ellip(bm3, 5, 3, (w_x, ln_y, 0.044), m_tr(cx + math.cos(a) * rad, h_y, 1.26 + math.sin(a) * rad, rx=math.sin(a) * tilt, rz=-math.cos(a) * tilt), col_f, fc3)
    finalize_mesh("garden_ripe", bm3, fc3, mat, smooth=True, ao_fn=lambda _x, y, _z: max(0.0, (0.76 - y) * 0.55), uv_scale=0.8)

    export_glb("garden.glb")


# ─────────────────────────────────────────────────────────────
# 4. PROPS_DIORAMA.GLB — 10 upgraded sculpted props
# ─────────────────────────────────────────────────────────────
def build_props():
    clear_scene()
    mat = BC.make_vcol_material("props_mat", roughness=0.78)
    white_mat = BC.make_vcol_material("props_tint_mat", roughness=0.68)

    straw_a = rgb(0xE8BE55)
    straw_b = rgb(0xC99838)
    straw_h = rgb(0xF6D97C)
    wicker_a = rgb(0xD69D58)
    wicker_b = rgb(0xAC773B)
    wood = rgb(0xC89358)
    wood_d = rgb(0x8C5D34)
    red_cap = rgb(0xDD4B43)
    iron = rgb(0x525864)
    iron_d = rgb(0x3B404A)
    sand = rgb(0xECDCAB)
    sand_d = rgb(0xD1BA84)
    bucket_b = rgb(0x6D9EC9)
    bucket_d = rgb(0x4F7FA8)
    label_c = rgb(0xFFF6E6)
    stone_a = rgb(0x9E8D7B)
    stone_b = rgb(0x7B644D)

    # 1. Lush woven multi-layer golden straw nest
    bm, fc = bmesh.new(), {}
    add_torus(bm, 0.74, 0.26, 14, 7, m_tr(0, 0.26, 0), straw_a, fc)
    add_cyl(bm, (0, 0.0, 0), (0, 0.18, 0), 0.56, 0.70, 12, straw_b, fc)
    for i in range(18):
        a = i / 18.0 * math.tau + (i % 2) * 0.14
        rad = 0.72 + (i % 3) * 0.08
        ty = 0.22 + (i % 3) * 0.09
        col = straw_h if i % 3 == 0 else (straw_a if i % 3 == 1 else straw_b)
        add_box(bm, 0.48, 0.042, 0.070, m_tr(math.cos(a) * rad, ty, math.sin(a) * rad, rx=0.14 * math.sin(i), ry=-a + 0.72, rz=0.22 - (i % 2) * 0.12), col, fc)
    finalize_mesh("prop_nest", bm, fc, mat, smooth=True, ao_fn=lambda _x, y, _z: max(0.0, (0.24 - y) * 1.45))

    # 2. Ribbed wicker egg basket with upright braided arch handle & cozy straw nest lining!
    bm, fc = bmesh.new(), {}
    add_cyl(bm, (0, 0.0, 0), (0, 0.74, 0), 0.54, 0.76, 14, wicker_a, fc)
    for ry in (0.20, 0.44, 0.65):
        rr = 0.55 + ry * 0.28
        add_torus(bm, rr, 0.044, 12, 4, m_tr(0, ry, 0), wicker_b, fc)
    add_torus(bm, 0.76, 0.085, 14, 5, m_tr(0, 0.76, 0), wicker_b, fc)
    # Golden straw cushion filling inside so empty basket clearly reads as egg basket
    add_ellip(bm, 8, 4, (0.64, 0.14, 0.64), m_tr(0, 0.72, 0), straw_h, fc)
    # Upright arched braided handle rising cleanly over the top (+Y via rx=-pi/2)
    add_torus(bm, 0.78, 0.086, 14, 5, m_tr(0, 0.78, 0, rx=-math.pi / 2), rgb(0x784A22), fc, math.pi)
    finalize_mesh("prop_basket", bm, fc, mat, smooth=True, ao_fn=lambda _x, y, _z: max(0.0, (0.30 - y) * 1.0))

    # 3. Chamfered A-frame wooden perch (bar at EXACT Y = 0.95)
    bm, fc = bmesh.new(), {}
    py = 0.95
    for side in (-1, 1):
        for lean in (-1, 1):
            add_cyl(bm, (side * 1.50, 0.0, lean * 0.42), (side * 1.50, py + 0.06, lean * 0.14), 0.085, 0.075, 8, wood_d, fc)
    add_cyl(bm, (-1.78, py, 0.0), (1.78, py, 0.0), 0.105, 0.105, 10, wood, fc)
    add_box(bm, 3.04, 0.09, 0.09, m_tr(0, py * 0.42, 0), wood_d, fc, bevel=0.015)
    finalize_mesh("prop_perch", bm, fc, mat, smooth=True, ao_fn=lambda _x, y, _z: max(0.0, (0.30 - y) * 0.9))

    # 4. Smooth feeder (pure white vertex color base so world3d tints red/blue!)
    bm, fc = bmesh.new(), {}
    white = rgb(0xFFFFFF)
    add_cyl(bm, (0, 0.0, 0), (0, 0.34, 0), 0.76, 0.92, 18, white, fc)
    add_torus(bm, 0.90, 0.06, 18, 6, m_tr(0, 0.35, 0), white, fc)
    add_cyl(bm, (0, 0.32, 0), (0, 1.32, 0), 0.46, 0.34, 16, white, fc)
    add_ellip(bm, 12, 5, (0.36, 0.10, 0.36), m_tr(0, 1.32, 0), white, fc)
    for i in range(6):
        a = i / 6.0 * math.tau
        add_box(bm, 0.05, 0.18, 0.36, m_tr(math.cos(a) * 0.65, 0.40, math.sin(a) * 0.65, ry=a + math.pi / 2), white, fc)
    finalize_mesh("prop_feeder", bm, fc, white_mat, smooth=True, ao_fn=lambda _x, y, _z: max(0.0, (0.28 - y) * 0.55))

    # 5. Smooth waterer base + cap
    bm, fc = bmesh.new(), {}
    add_cyl(bm, (0, 0.0, 0), (0, 0.30, 0), 0.72, 0.82, 18, red_cap, fc)
    add_torus(bm, 0.80, 0.05, 18, 5, m_tr(0, 0.30, 0), red_cap, fc)
    add_cyl(bm, (0, 1.56, 0), (0, 1.76, 0), 0.52, 0.48, 16, red_cap, fc)
    add_ellip(bm, 12, 4, (0.50, 0.09, 0.50), m_tr(0, 1.76, 0), red_cap, fc)
    finalize_mesh("prop_waterer", bm, fc, mat, smooth=True, ao_fn=lambda _x, y, _z: max(0.0, (0.25 - y) * 0.8))

    # 6. Vintage curved bronze gooseneck hanging heat lamp stand (meets shade apex at x=1.20, y=3.35)
    bm, fc = bmesh.new(), {}
    add_cyl(bm, (0, 0.0, 0), (0, 0.16, 0), 0.62, 0.48, 14, iron_d, fc)
    add_cyl(bm, (0, 0.15, 0), (0, 2.86, 0), 0.072, 0.062, 7, iron, fc)
    neck_pts = [
        (0.00, 2.82, 0.0), (0.06, 3.24, 0.0), (0.30, 3.56, 0.0),
        (0.68, 3.66, 0.0), (1.02, 3.54, 0.0), (1.20, 3.30, 0.0),
    ]
    for i in range(len(neck_pts) - 1):
        r0 = 0.062 - i * 0.002
        r1 = 0.062 - (i + 1) * 0.002
        add_cyl(bm, neck_pts[i], neck_pts[i + 1], r0, r1, 7, iron, fc)
    add_cyl(bm, (1.20, 3.28, 0), (1.20, 3.39, 0), 0.092, 0.080, 8, iron_d, fc)
    finalize_mesh("prop_lamp_stand", bm, fc, mat, smooth=True, ao_fn=lambda _x, y, _z: max(0.0, (0.25 - y) * 0.9))

    # 7. Beveled timber sandbox dustpit (warmer golden-ochre tone & richer sculpted sand relief)
    bm, fc = bmesh.new(), {}
    add_box(bm, 4.4, 0.30, 0.26, m_tr(0, 0.15, -1.25), wood, fc, bevel=0.04)
    add_box(bm, 4.4, 0.30, 0.26, m_tr(0, 0.15, 1.25), wood, fc, bevel=0.04)
    add_box(bm, 0.26, 0.30, 2.7, m_tr(-2.15, 0.15, 0), wood, fc, bevel=0.04)
    add_box(bm, 0.26, 0.30, 2.7, m_tr(2.15, 0.15, 0), wood, fc, bevel=0.04)
    for cx in (-2.15, 2.15):
        for cz in (-1.25, 1.25):
            add_box(bm, 0.34, 0.36, 0.34, m_tr(cx, 0.18, cz), wood_d, fc, bevel=0.04)
    sand_base = rgb(0xD8B478)
    sand_h = rgb(0xE8CCA0)
    sand_m = rgb(0xC89F64)
    sand_deep = rgb(0xB48B52)
    add_box(bm, 4.1, 0.18, 2.3, m_tr(0, 0.09, 0), sand_base, fc)
    for sx, sz, rx_s, rz_s, ry_h, c_s in [
        (-1.26, -0.34, 0.86, 0.56, 0.14, sand_m), (0.04, 0.24, 0.96, 0.58, 0.15, sand_h),
        (1.18, -0.22, 0.82, 0.52, 0.14, sand_m), (-0.54, 0.42, 0.68, 0.44, 0.12, sand_deep),
        (0.84, 0.46, 0.66, 0.40, 0.12, sand_deep), (-0.18, -0.46, 0.64, 0.38, 0.13, sand_h),
        (-1.52, 0.60, 0.25, 0.19, 0.11, stone_a), (1.54, -0.64, 0.23, 0.18, 0.10, stone_b),
        (1.32, 0.62, 0.19, 0.15, 0.09, stone_a),
    ]:
        add_ellip(bm, 6, 3, (rx_s, ry_h, rz_s), m_tr(sx, 0.16, sz, ry=sx * 0.4), c_s, fc)
    finalize_mesh("prop_dustpit", bm, fc, mat, smooth=True, ao_fn=lambda x, y, z: max(0.0, (0.20 - y) * 1.2) + (0.12 if abs(x) > 1.75 or abs(z) > 0.9 else 0.0))

    # 8. Cozy blue enamel worm bucket (with integrated soil bed -> -1 Zone 1 draw call!)
    bm, fc = bmesh.new(), {}
    add_cyl(bm, (0, 0.0, 0), (0, 0.68, 0), 0.46, 0.56, 14, bucket_b, fc)
    add_cyl(bm, (0, 0.62, 0), (0, 0.71, 0), 0.49, 0.51, 12, rgb(0x6B4A2E), fc)
    add_torus(bm, 0.56, 0.055, 14, 5, m_tr(0, 0.70, 0), bucket_d, fc)
    add_box(bm, 0.46, 0.26, 0.05, m_tr(0, 0.36, 0.54), label_c, fc, bevel=0.01)
    finalize_mesh("prop_wormbucket", bm, fc, mat, smooth=True, ao_fn=lambda _x, y, _z: max(0.0, (0.25 - y) * 0.85))

    # 9. Hollowed-out thick timber plank pig trough (W=2.4, D=0.9 EXACT footprint, visible feed cavity!)
    bm, fc = bmesh.new(), {}
    add_box(bm, 2.24, 0.12, 0.72, m_tr(0, 0.28, 0), wood_d, fc)  # bottom plank
    add_box(bm, 2.28, 0.38, 0.13, m_tr(0, 0.46, 0.39, rx=0.14), wood, fc, bevel=0.025)   # front sloped wall
    add_box(bm, 2.28, 0.38, 0.13, m_tr(0, 0.46, -0.39, rx=-0.14), wood, fc, bevel=0.025) # back sloped wall
    for sx in (-1.16, 1.16):
        add_box(bm, 0.16, 0.50, 0.96, m_tr(sx, 0.45, 0), wood_d, fc, bevel=0.03)
    for sx in (-0.84, 0.84):
        add_box(bm, 0.20, 0.28, 0.82, m_tr(sx, 0.14, 0), wood_d, fc, bevel=0.03)
    finalize_mesh("prop_trough", bm, fc, mat, smooth=False, ao_fn=lambda _x, y, _z: max(0.0, (0.30 - y) * 1.1))

    # 10. Organic asymmetrical river-stone clusters & muddy tufts around wallow (breaks uniform ring!)
    bm, fc = bmesh.new(), {}
    stone_c = rgb(0x887E72)
    mud_clump = rgb(0x6E5136)
    rim_specs = [
        (0.18, 2.12, 0.42, 0.26, 0.16, stone_a), (0.48, 2.34, 0.26, 0.18, 0.11, stone_c),
        (1.05, 2.08, 0.34, 0.22, 0.14, stone_b), (1.34, 2.26, 0.48, 0.30, 0.18, stone_a),
        (2.08, 2.18, 0.28, 0.19, 0.12, stone_c), (2.52, 2.28, 0.44, 0.28, 0.17, stone_b),
        (2.96, 2.06, 0.24, 0.17, 0.10, stone_a), (3.55, 2.32, 0.46, 0.29, 0.17, stone_c),
        (3.92, 2.10, 0.30, 0.20, 0.13, stone_b), (4.68, 2.24, 0.40, 0.26, 0.15, stone_a),
        (5.12, 2.04, 0.25, 0.18, 0.11, mud_clump), (5.58, 2.30, 0.38, 0.25, 0.14, stone_c),
        (0.76, 1.98, 0.34, 0.24, 0.08, mud_clump), (4.26, 2.02, 0.36, 0.24, 0.08, mud_clump),
    ]
    for idx_r, (ang, rad, rx_s, rz_s, ry_s, col) in enumerate(rim_specs):
        add_ellip(bm, 6, 4, (rx_s, ry_s, rz_s), m_tr(math.cos(ang) * rad, ry_s * 0.42, math.sin(ang) * rad * 0.72, ry=ang + idx_r * 0.7), col, fc)
    finalize_mesh("prop_wallow_rim", bm, fc, mat, smooth=True, ao_fn=lambda _x, y, _z: max(0.0, (0.12 - y) * 1.4))

    export_glb("props_diorama.glb")


def main():
    build_coop()
    build_pigsty()
    build_garden()
    build_props()


if __name__ == "__main__":
    main()
