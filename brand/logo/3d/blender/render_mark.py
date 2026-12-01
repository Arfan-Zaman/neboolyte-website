# Neboolyte mark F, path-traced in Blender Cycles. Exact geometry from the same formula as site/src/motion/mark-f.js.
# Run:  blender -b -P render_mark.py -- <out_dir> [samples] [width]
import bpy, bmesh, math, sys
from mathutils import Vector

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
OUT = argv[0] if argv else "//"
SAMPLES = int(argv[1]) if len(argv) > 1 else 320
WIDTH = int(argv[2]) if len(argv) > 2 else 2400

# ---------- shape (mirrors mark-f.js) ----------
VW, VH, CX, CY = 240, 112, 120, 56
SL, SR, A, K = 0.74, 1.14, 92, 1.25
GAP = (0.86, 0.985)
LIGHT = (0.872, 0.973)
OX = CX + (A * (SL - SR)) / 2
S = 1 / 40
DEPTH = 0.2          # how far the strands separate at the crossing
TAU = math.tau

def P(u):
    t = (u % 1) * TAU
    s, c = math.sin(t), math.cos(t)
    d = 1 + s * s
    k = SR if c >= 0 else SL
    x = OX + (k * A * c) / d
    y = CY + (k * K * A * s * c) / d
    return Vector(((x - CX) * S, -math.sin(u * TAU) * DEPTH, -(y - CY) * S))   # X right, -Y toward camera, Z up

# ---------- profile: a flat band with rounded edges and a recessed channel on the front face ----------
def profile(a, b, r, channel):
    # A domed band: elliptical cross-section, so the face curves and picks up rich reflections.
    # Listed anticlockwise starting at the right edge; the front (camera side) is negative depth.
    pts, m = [], 48
    w, dp = 0.026, 0.028
    for i in range(m):
        ang = TAU * i / m
        n, d = a * math.cos(ang), b * math.sin(ang)
        if channel and d < 0 and abs(n) < w:      # skip the strip where the channel is cut
            continue
        pts.append((n, d))
    if channel:
        # insert the channel between the last point left of centre and the first right of it
        idx = next(i for i, (n, d) in enumerate(pts) if d < 0 and n > 0)
        front = -b * math.sqrt(max(0.0, 1 - (w / a) ** 2))
        pts[idx:idx] = [(-w, front), (-w * 0.6, front + dp), (w * 0.6, front + dp), (w, front)]
    return pts

def sweep(name, u0, u1, a, b, r, mat, channel=False, n=None, offset=0.0, round_tube=None):
    n = n or max(16, int(abs(u1 - u0) * 900))
    prof = profile(a, b, r, channel) if round_tube is None else [
        (round_tube * math.cos(TAU * i / 16), round_tube * math.sin(TAU * i / 16)) for i in range(16)]
    m = len(prof)
    verts, faces = [], []
    Y = Vector((0, 1, 0))
    for i in range(n + 1):
        u = u0 + (u1 - u0) * i / n
        p = P(u)
        T = (P(u + 1e-4) - P(u - 1e-4)).normalized()
        N = T.cross(Y).normalized()          # in the plane of the logo, across the band
        D = N.cross(T).normalized()          # depth axis
        if D.y < 0: D, N = -D, -N
        p = p + D * offset
        for (pn, pd) in prof:
            verts.append(p + N * pn + D * pd)
    for i in range(n):
        for j in range(m):
            a0, a1 = i * m + j, i * m + (j + 1) % m
            faces.append((a0, a1, a1 + m, a0 + m))
    faces.append(tuple(range(m - 1, -1, -1)))                      # start cap
    faces.append(tuple(n * m + j for j in range(m)))               # end cap
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata([tuple(v) for v in verts], [], faces)
    mesh.update()
    for poly in mesh.polygons: poly.use_smooth = len(poly.vertices) == 4
    bm = bmesh.new(); bm.from_mesh(mesh); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(mesh); bm.free()
    ob = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(ob)
    ob.data.materials.append(mat)
    try:
        mod = ob.modifiers.new("edge", "EDGE_SPLIT"); mod.split_angle = math.radians(40)
    except Exception: pass
    return ob

# ---------- scene ----------
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.engine = "CYCLES"
try:
    prefs = bpy.context.preferences.addons["cycles"].preferences
    prefs.compute_device_type = "METAL"; prefs.get_devices()
    for d in prefs.devices: d.use = True
    scene.cycles.device = "GPU"
except Exception as e:
    print("GPU not set:", e)
scene.cycles.samples = SAMPLES
scene.cycles.use_denoising = True
scene.cycles.max_bounces = 10
scene.render.resolution_x = WIDTH
scene.render.resolution_y = int(WIDTH * 9 / 16)
scene.render.image_settings.file_format = "PNG"
scene.view_settings.view_transform = "Standard"
scene.view_settings.look = "None"

world = bpy.data.worlds.new("w"); scene.world = world; world.use_nodes = True
wn = world.node_tree; wn.nodes.clear()
w_out = wn.nodes.new("ShaderNodeOutputWorld")
tc = wn.nodes.new("ShaderNodeTexCoord"); sep = wn.nodes.new("ShaderNodeSeparateXYZ")
mp = wn.nodes.new("ShaderNodeMapRange"); mp.inputs[1].default_value = -1; mp.inputs[2].default_value = 1
ramp = wn.nodes.new("ShaderNodeValToRGB"); cr = ramp.color_ramp
cr.elements[0].position = 0.0; cr.elements[0].color = (0.004, 0.005, 0.007, 1)
cr.elements[1].position = 1.0; cr.elements[1].color = (0.30, 0.34, 0.40, 1)
for pos, col in ((0.47, (0.006, 0.008, 0.012, 1)), (0.55, (0.16, 0.19, 0.24, 1)), (0.63, (0.015, 0.02, 0.028, 1)), (0.72, (1.0, 1.0, 1.0, 1)), (0.80, (0.05, 0.06, 0.08, 1)), (0.88, (0.5, 0.57, 0.68, 1))):
    e = cr.elements.new(pos); e.color = col
env = wn.nodes.new("ShaderNodeBackground"); env.inputs[1].default_value = 1.0
bg = wn.nodes.new("ShaderNodeBackground"); bg.inputs[0].default_value = (0.0035, 0.005, 0.008, 1)
lpw = wn.nodes.new("ShaderNodeLightPath"); mixw = wn.nodes.new("ShaderNodeMixShader")
wn.links.new(tc.outputs["Generated"], sep.inputs[0]); wn.links.new(sep.outputs["Z"], mp.inputs[0]); wn.links.new(mp.outputs[0], ramp.inputs[0])
wn.links.new(ramp.outputs[0], env.inputs[0]); wn.links.new(lpw.outputs["Is Camera Ray"], mixw.inputs[0])
wn.links.new(env.outputs[0], mixw.inputs[1]); wn.links.new(bg.outputs[0], mixw.inputs[2]); wn.links.new(mixw.outputs[0], w_out.inputs[0])

def principled(name, color, metallic, rough, coat=0.0):
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*color, 1)
    b.inputs["Metallic"].default_value = metallic
    b.inputs["Roughness"].default_value = rough
    for key in ("Coat Weight", "Clearcoat"):
        if key in b.inputs: b.inputs[key].default_value = coat
    return m

def emitter(name, color, cam_strength, light_strength, gloss=0.0):
    # Looks exactly the brand colour to the camera, but throws stronger light on what is around it.
    m = bpy.data.materials.new(name); m.use_nodes = True
    nt = m.node_tree; nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    em = nt.nodes.new("ShaderNodeEmission"); em.inputs[0].default_value = (*color, 1)
    lp = nt.nodes.new("ShaderNodeLightPath")
    ma = nt.nodes.new("ShaderNodeMath"); ma.operation = "MULTIPLY_ADD"
    ma.inputs[1].default_value = cam_strength - light_strength; ma.inputs[2].default_value = light_strength
    nt.links.new(lp.outputs["Is Camera Ray"], ma.inputs[0]); nt.links.new(ma.outputs[0], em.inputs[1])
    if gloss > 0:
        gl = nt.nodes.new("ShaderNodeBsdfGlossy"); gl.inputs["Roughness"].default_value = 0.04
        mx = nt.nodes.new("ShaderNodeMixShader"); mx.inputs[0].default_value = gloss
        nt.links.new(em.outputs[0], mx.inputs[1]); nt.links.new(gl.outputs[0], mx.inputs[2]); nt.links.new(mx.outputs[0], out.inputs[0])
    else:
        nt.links.new(em.outputs[0], out.inputs[0])
    return m

LEMON = (0.7379, 1.0, 0.0452)       # #DFFF3C in linear light
chrome = principled("chrome", (0.86, 0.88, 0.91), 1.0, 0.085)
dark = principled("dark", (0.03, 0.035, 0.045), 1.0, 0.28)
floor_m = principled("floor", (0.004, 0.005, 0.007), 0.0, 0.22)
for key in ("Specular IOR Level", "Specular"):
    if key in floor_m.node_tree.nodes["Principled BSDF"].inputs: floor_m.node_tree.nodes["Principled BSDF"].inputs[key].default_value = 0.12
lemon_m = emitter("lemon", LEMON, 1.0, 3.0, gloss=0.16)
line_m = emitter("line", LEMON, 1.0, 2.2)

a, b, r = 0.185, 0.092, 0.05
sweep("band", GAP[1], GAP[0] + 1, a, b, r, chrome, channel=True)
sweep("line", GAP[1] + 0.02, GAP[0] + 1 - 0.02, 0, 0, 0, line_m, offset=-(b - 0.018), round_tube=0.0105)
sweep("piece", GAP[0] + 0.0035, GAP[1] - 0.0035, a * 0.93, b * 0.93, r, lemon_m)
sweep("collar_a", GAP[1] - 0.0035, GAP[1] + 0.003, a * 1.06, b * 1.14, r, dark, n=6)
sweep("collar_b", GAP[0] + 1 - 0.003, GAP[0] + 1 + 0.0035, a * 1.06, b * 1.14, r, dark, n=6)

# No floor: the mark is rendered on a transparent background so it can sit on any page or scene.
scene.render.film_transparent = True
scene.render.image_settings.color_mode = "RGBA"

def area(name, loc, size, size_y, energy, color=(1, 1, 1), target=(0, 0, 0)):
    l = bpy.data.lights.new(name, "AREA"); l.shape = "RECTANGLE"; l.size = size; l.size_y = size_y; l.energy = energy; l.color = color
    o = bpy.data.objects.new(name, l); bpy.context.collection.objects.link(o); o.location = loc
    o.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
    return o

area("top", (0, -1.5, 5.5), 9, 2.2, 420)
area("left", (-6.5, -3, 1.2), 0.9, 6, 300, (0.78, 0.86, 1.0))
area("right", (6.5, -2, 0.4), 0.7, 5, 300, (0.95, 0.97, 1.0))
area("rim", (0.5, 5, 2.4), 6, 1.2, 700, (0.8, 0.88, 1.0))
area("front", (0, -9, 2.2), 10, 3, 60)
area("lemon_fill", (2.2, -1.2, 1.5), 1.4, 0.5, 60, LEMON, target=(1.2, 0, 0.3))

def camera(name, loc, target, lens=58):
    c = bpy.data.cameras.new(name); c.lens = lens
    c.dof.use_dof = True; c.dof.aperture_fstop = 5.6; c.dof.focus_distance = (Vector(loc) - Vector(target)).length
    o = bpy.data.objects.new(name, c); bpy.context.collection.objects.link(o); o.location = loc
    o.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
    return o

shots = {
    "front": camera("front", (0, -12.5, 0.1), (0, 0, -0.12)),
    "hero": camera("hero", (3.6, -11.2, 1.6), (0.1, 0, -0.2)),
}
for name, cam in shots.items():
    scene.camera = cam
    scene.render.filepath = f"{OUT}/neboolyte-mark-{name}.png"
    bpy.ops.render.render(write_still=True)
    print("rendered", name)
