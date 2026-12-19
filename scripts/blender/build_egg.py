"""Build ultra-low-poly egg.glb with split top/bottom shells and vertex colors.

Run:
  /opt/homebrew/bin/blender --background --python scripts/blender/build_egg.py

Coordinate mapping (export_yup=True):
  Three.js (tx, ty, tz)  <-->  Blender (tx, -tz, ty)
"""
import math
import os
import bpy
import bmesh
from mathutils import Vector

OUT_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", "src", "renderer", "models"))
OUT_PATH = os.path.join(OUT_DIR, "egg.glb")

CREAM = (0.955, 0.892, 0.805, 1.0)     # Natural warm farm egg
APRICOT = (0.80, 0.61, 0.44, 1.0)      # Natural light-brown speckles
CRACK_DARK = (0.5412, 0.4157, 0.2902, 1.0)  # #8A6A4A
PIP_DARK = (0.1647, 0.1020, 0.0627, 1.0)    # #2A1A10
BEAK_ORANGE = (1.0, 0.5804, 0.2196, 1.0)    # #FF9438

# Three.js makeEgg() constants:
# R=0.5, CUT=1.15 rad, BASE=0.65, vertical scale=1.3 -> height=1.3, max radius=0.5
R = 0.5
Y_SCALE = 1.3
CUT = 1.15
SEG_U = 16


def t2b(tx, ty, tz):
    return Vector((tx, -tz, ty))


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def srgb_to_linear(c):
    if c <= 0.04045:
        return c / 12.92
    return ((c + 0.055) / 1.055) ** 2.4


def col_linear(rgba):
    return (srgb_to_linear(rgba[0]), srgb_to_linear(rgba[1]), srgb_to_linear(rgba[2]), rgba[3])


def make_vcol_material(name, roughness=0.65, double_sided=False):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    mat.use_backface_culling = not double_sided
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = 0.0
    vcol = nt.nodes.new("ShaderNodeVertexColor")
    vcol.layer_name = "Color"
    nt.links.new(vcol.outputs["Color"], bsdf.inputs["Base Color"])
    return mat


def make_solid_material(name, rgba, roughness=0.7, double_sided=False):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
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
            # Convert Blender vertex back to Three.js coords for intuitive painting
            tx, ty, tz = v.x, v.z, -v.y
            attr.data[loop_idx].color = col_linear(color_fn(tx, ty, tz))


def set_smooth(obj):
    for p in obj.data.polygons:
        p.use_smooth = True


def egg_point(theta, phi, zig_amp=0.0, zig_idx=0):
    # Ovoid taper: slightly narrower at top (theta < pi/2), rounder at bottom
    taper = 1.0 - 0.19 * math.cos(theta)
    th = theta + (zig_amp if (zig_idx % 2 == 0) else -zig_amp)
    r = R * math.sin(th) * taper
    ty = R * math.cos(th) * Y_SCALE
    tx = r * math.cos(phi)
    tz = r * math.sin(phi)
    return t2b(tx, ty, tz)


def egg_color_fn(tx, ty, tz):
    # Soft apricot speckles baked into vertex colors (0 extra meshes/textures)
    spots = [
        (-0.18, 0.25, 0.41, 0.19),
        (0.24, -0.08, 0.40, 0.18),
        (0.06, 0.46, 0.29, 0.17),
        (-0.30, -0.22, 0.34, 0.18),
        (-0.12, 0.12, -0.44, 0.18),
        (0.22, -0.18, -0.39, 0.16),
    ]
    base = list(CREAM)
    for sx, sy, sz, rad in spots:
        d = math.sqrt((tx - sx) ** 2 + (ty - sy) ** 2 + (tz - sz) ** 2)
        if d < rad:
            w = max(0.0, 1.0 - d / rad)
            w = min(1.0, w * 1.15)
            for k in range(3):
                base[k] = base[k] * (1.0 - w) + APRICOT[k] * w
    return tuple(base)


def build_shell(name, theta_start, theta_end, rings, zig_edge, mat):
    bm = bmesh.new()
    is_top = (theta_start == 0.0)
    grid = []

    if is_top:
        pole = bm.verts.new(t2b(0.0, R * Y_SCALE, 0.0))
        for ir in range(1, rings + 1):
            t = ir / rings
            th = theta_start + (theta_end - theta_start) * t
            z_amp = 0.038 if (ir == rings and zig_edge) else 0.0
            row = [bm.verts.new(egg_point(th, iu / SEG_U * math.tau, z_amp, iu)) for iu in range(SEG_U)]
            grid.append(row)
        for iu in range(SEG_U):
            iu_next = (iu + 1) % SEG_U
            bm.faces.new((pole, grid[0][iu_next], grid[0][iu]))
        for ir in range(len(grid) - 1):
            for iu in range(SEG_U):
                iu_next = (iu + 1) % SEG_U
                bm.faces.new((grid[ir][iu], grid[ir][iu_next], grid[ir + 1][iu_next], grid[ir + 1][iu]))
    else:
        for ir in range(rings):
            t = ir / rings
            th = theta_start + (theta_end - theta_start) * t
            z_amp = 0.038 if (ir == 0 and zig_edge) else 0.0
            row = [bm.verts.new(egg_point(th, iu / SEG_U * math.tau, z_amp, iu)) for iu in range(SEG_U)]
            grid.append(row)
        pole = bm.verts.new(t2b(0.0, -R * Y_SCALE, 0.0))
        for ir in range(len(grid) - 1):
            for iu in range(SEG_U):
                iu_next = (iu + 1) % SEG_U
                bm.faces.new((grid[ir][iu], grid[ir][iu_next], grid[ir + 1][iu_next], grid[ir + 1][iu]))
        last = grid[-1]
        for iu in range(SEG_U):
            iu_next = (iu + 1) % SEG_U
            bm.faces.new((last[iu], last[iu_next], pole))

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    paint_mesh_vcol(mesh, egg_color_fn)

    obj = bpy.data.objects.new(name, mesh)
    obj.data.materials.append(mat)
    set_smooth(obj)
    # Set analytic ovoid normals so split seam between top & bottom shells is invisible when closed
    norms = []
    for v in mesh.vertices:
        tx, ty, tz = v.co.x, v.co.z, -v.co.y
        nx, ny, nz = tx / (R * R), ty / ((R * Y_SCALE) ** 2), tz / (R * R)
        bn = t2b(nx, ny, nz)
        if bn.length > 1e-6:
            bn.normalize()
        else:
            bn = Vector((0.0, 0.0, 1.0 if is_top else -1.0))
        norms.append(bn)
    mesh.normals_split_custom_set_from_vertices(norms)
    bpy.context.collection.objects.link(obj)
    return obj


def build_crack(name, mat):
    # Tiny wedge bar centered at origin; positioned around rim by world3d.js
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    for v in bm.verts:
        v.co.x *= 0.095
        v.co.y *= 0.022
        v.co.z *= 0.036
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    obj.data.materials.append(mat)
    bpy.context.collection.objects.link(obj)
    return obj


def build_pip(name, mat):
    # Flat dark pip hole patch centered at origin, facing +Z in Three.js (Blender -Y)
    bm = bmesh.new()
    bmesh.ops.create_circle(bm, cap_ends=True, radius=0.075, segments=8)
    for v in bm.verts:
        tx, ty = v.co.x, v.co.y
        v.co = t2b(tx, ty, 0.0)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    obj.data.materials.append(mat)
    set_smooth(obj)
    # Set analytic ovoid normals so split seam between top & bottom shells is invisible when closed
    norms = []
    for v in mesh.vertices:
        tx, ty, tz = v.co.x, v.co.z, -v.co.y
        nx, ny, nz = tx / (R * R), ty / ((R * Y_SCALE) ** 2), tz / (R * R)
        bn = t2b(nx, ny, nz)
        if bn.length > 1e-6:
            bn.normalize()
        else:
            bn = Vector((0.0, 0.0, 1.0 if is_top else -1.0))
        norms.append(bn)
    mesh.normals_split_custom_set_from_vertices(norms)
    bpy.context.collection.objects.link(obj)
    return obj


def build_beak(name, mat):
    # Small orange beak tip centered at origin pointing +Z in Three.js
    bm = bmesh.new()
    segs = 6
    base_z = -0.06
    tip = bm.verts.new(t2b(0.0, 0.0, 0.11))
    ring = []
    for i in range(segs):
        a = i / segs * math.tau
        ring.append(bm.verts.new(t2b(math.cos(a) * 0.065, math.sin(a) * 0.055, base_z)))
    for i in range(segs):
        ni = (i + 1) % segs
        bm.faces.new((ring[i], ring[ni], tip))
    bm.faces.new(list(reversed(ring)))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    obj.data.materials.append(mat)
    set_smooth(obj)
    # Set analytic ovoid normals so split seam between top & bottom shells is invisible when closed
    norms = []
    for v in mesh.vertices:
        tx, ty, tz = v.co.x, v.co.z, -v.co.y
        nx, ny, nz = tx / (R * R), ty / ((R * Y_SCALE) ** 2), tz / (R * R)
        bn = t2b(nx, ny, nz)
        if bn.length > 1e-6:
            bn.normalize()
        else:
            bn = Vector((0.0, 0.0, 1.0 if is_top else -1.0))
        norms.append(bn)
    mesh.normals_split_custom_set_from_vertices(norms)
    bpy.context.collection.objects.link(obj)
    return obj


def main():
    clear_scene()
    os.makedirs(OUT_DIR, exist_ok=True)

    shell_mat = make_vcol_material("egg_shell", roughness=0.58, double_sided=True)
    crack_mat = make_solid_material("egg_crack_mat", CRACK_DARK, roughness=0.95)
    pip_mat = make_solid_material("egg_pip_mat", PIP_DARK, roughness=0.95, double_sided=True)
    beak_mat = make_solid_material("egg_beak_mat", BEAK_ORANGE, roughness=0.45)

    # Local origin of shells is egg center (BASE=0.65 in Three.js world)
    build_shell("egg_bottom", CUT, math.pi, 5, True, shell_mat)
    build_shell("egg_top", 0.0, CUT, 4, True, shell_mat)

    for i in range(12):
        build_crack(f"egg_crack_{i:02d}", crack_mat)

    build_pip("egg_pip", pip_mat)
    build_beak("egg_beak", beak_mat)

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
