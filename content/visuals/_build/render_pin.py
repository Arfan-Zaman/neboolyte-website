# Chrome map pin on blue-black, lemon location rings. Neboolyte post visual (Google Maps topic).
# Run:  /Applications/Blender.app/Contents/MacOS/Blender -b -P render_pin.py -- <out.png> [samples] [width]
import bpy, sys, math
from mathutils import Vector

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
OUT = argv[0] if argv else "/tmp/pin.png"
SAMPLES = int(argv[1]) if len(argv) > 1 else 256
WIDTH = int(argv[2]) if len(argv) > 2 else 1080
LOOP = len(argv) > 3 and argv[3] == "loop"   # 48-frame pulse loop: rings ripple out from the pin tip
FRAMES = 48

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
scene.render.resolution_y = int(WIDTH * 1350 / 1080)
scene.render.image_settings.file_format = "PNG"
scene.view_settings.view_transform = "Standard"
scene.view_settings.look = "None"

# World: studio gradient for reflections, flat brand ground (#0A0F16) to the camera.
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
bg = wn.nodes.new("ShaderNodeBackground"); bg.inputs[0].default_value = (0.0030, 0.0048, 0.0080, 1)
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

def emitter(name, color, cam_strength, light_strength):
    m = bpy.data.materials.new(name); m.use_nodes = True
    nt = m.node_tree; nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    em = nt.nodes.new("ShaderNodeEmission"); em.inputs[0].default_value = (*color, 1)
    lp = nt.nodes.new("ShaderNodeLightPath")
    ma = nt.nodes.new("ShaderNodeMath"); ma.operation = "MULTIPLY_ADD"
    ma.inputs[1].default_value = cam_strength - light_strength; ma.inputs[2].default_value = light_strength
    nt.links.new(lp.outputs["Is Camera Ray"], ma.inputs[0]); nt.links.new(ma.outputs[0], em.inputs[1])
    nt.links.new(em.outputs[0], out.inputs[0])
    return m

LEMON = (0.7379, 1.0, 0.0452)  # #DFFF3C linear
chrome = principled("chrome", (0.86, 0.88, 0.91), 1.0, 0.07)
dark = principled("dark", (0.02, 0.025, 0.035), 1.0, 0.25)
floor_m = principled("floor", (0.0007, 0.0012, 0.0022), 0.0, 0.42)
for key in ("Specular IOR Level", "Specular"):
    if key in floor_m.node_tree.nodes["Principled BSDF"].inputs: floor_m.node_tree.nodes["Principled BSDF"].inputs[key].default_value = 0.03
lemon_m = emitter("lemon", LEMON, 1.0, 4.0)
lemon_soft = emitter("lemon_soft", LEMON, 0.35, 1.2)

def link(o): bpy.context.collection.objects.link(o); return o

def smooth(o, levels=3):
    for p in o.data.polygons: p.use_smooth = True
    m = o.modifiers.new("sub", "SUBSURF"); m.levels = levels; m.render_levels = levels

# ---- pin: teardrop solid of revolution ----
R, ZC = 1.0, 2.35          # head radius, head centre height; tip at z=0
d = ZC
alpha = math.asin(R / d)
L = math.sqrt(d * d - R * R)
prof = []
for i in range(0, 13):
    t = i / 12
    prof.append((L * t * math.sin(alpha), L * t * math.cos(alpha)))
tx, tz = prof[-1]
a0 = math.atan2(tz - ZC, tx)
for i in range(1, 25):
    a = a0 + (math.pi / 2 - a0) * i / 24
    prof.append((R * math.cos(a), ZC + R * math.sin(a)))
prof[0] = (0.0, 0.0); prof[-1] = (0.0, ZC + R)
SEG = 96
verts, faces = [], []
for s in range(SEG):
    ang = 2 * math.pi * s / SEG
    for (r, z) in prof:
        verts.append((r * math.cos(ang), r * math.sin(ang), z))
n = len(prof)
for s in range(SEG):
    s2 = (s + 1) % SEG
    for i in range(n - 1):
        faces.append((s * n + i, s * n + i + 1, s2 * n + i + 1, s2 * n + i))
me = bpy.data.meshes.new("pin"); me.from_pydata(verts, [], faces); me.update()
me.validate(); bpy.ops.object.select_all(action="DESELECT")
pin = link(bpy.data.objects.new("pin", me)); pin.data.materials.append(chrome)
for p in pin.data.polygons: p.use_smooth = True
bpy.context.view_layer.objects.active = pin; pin.select_set(True)
bpy.ops.object.mode_set(mode="EDIT"); bpy.ops.mesh.remove_doubles(threshold=0.0005); bpy.ops.object.mode_set(mode="OBJECT")
pin.location.z = 0.06

# Front "eye": dark recessed disc + glowing lemon ring, facing the camera (-Y)
bpy.ops.mesh.primitive_cylinder_add(vertices=96, radius=0.44, depth=0.08, location=(0, -0.985, ZC + 0.06), rotation=(math.pi / 2, 0, 0))
eye = bpy.context.object; eye.data.materials.append(dark)
bpy.ops.mesh.primitive_torus_add(major_radius=0.47, minor_radius=0.045, major_segments=128, minor_segments=24, location=(0, -0.99, ZC + 0.06), rotation=(math.pi / 2, 0, 0))
ring = bpy.context.object; ring.data.materials.append(lemon_m)
for o in (eye, ring):
    for p in o.data.polygons: p.use_smooth = True

# Floor and location rings
bpy.ops.mesh.primitive_plane_add(size=80, location=(0, 0, 0))
bpy.context.object.data.materials.append(floor_m)
if not LOOP:
    for rad, minor, mat in ((0.55, 0.022, lemon_m), (1.25, 0.012, lemon_soft), (2.1, 0.008, lemon_soft)):
        bpy.ops.mesh.primitive_torus_add(major_radius=rad, minor_radius=minor, major_segments=192, minor_segments=16, location=(0, 0, 0.0))
        t = bpy.context.object; t.data.materials.append(mat); t.scale.z = 0.4
        for p in t.data.polygons: p.use_smooth = True
else:
    # Three rings, each with its own emitter; each grows from the tip and fades, a third of a cycle apart -> seamless loop.
    for i in range(3):
        m = emitter(f"ripple{i}", LEMON, 1.0, 3.0)
        mul = [n for n in m.node_tree.nodes if n.type == "MATH"][0]
        bpy.ops.mesh.primitive_torus_add(major_radius=1.0, minor_radius=0.012, major_segments=192, minor_segments=16, location=(0, 0, 0.0))
        t = bpy.context.object; t.data.materials.append(m)
        for p in t.data.polygons: p.use_smooth = True
        for f in range(FRAMES + 1):
            ph = ((f / FRAMES) + i / 3) % 1.0
            r = 0.45 + ph * 2.0
            t.scale = (r, r, 0.4); t.keyframe_insert("scale", frame=f + 1)
            k = (1 - ph) ** 1.6
            mul.inputs[1].default_value = k * -2.0; mul.inputs[2].default_value = k * 3.0
            mul.inputs[1].keyframe_insert("default_value", frame=f + 1); mul.inputs[2].keyframe_insert("default_value", frame=f + 1)
        for fc in (t.animation_data.action.fcurves if t.animation_data and t.animation_data.action and hasattr(t.animation_data.action, "fcurves") else []):
            for kp in fc.keyframe_points: kp.interpolation = "LINEAR"
    bpy.ops.mesh.primitive_torus_add(major_radius=0.55, minor_radius=0.022, major_segments=192, minor_segments=16, location=(0, 0, 0.0))
    t = bpy.context.object; t.data.materials.append(lemon_m); t.scale.z = 0.4

def area(name, loc, size, size_y, energy, color=(1, 1, 1), target=(0, 0, 1.5)):
    l = bpy.data.lights.new(name, "AREA"); l.shape = "RECTANGLE"; l.size = size; l.size_y = size_y; l.energy = energy; l.color = color
    o = link(bpy.data.objects.new(name, l)); o.location = loc
    o.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()

area("top", (0, 0.5, 8.0), 4, 1.5, 380)
area("left", (-6.0, -3.0, 2.5), 0.9, 6, 420, (0.78, 0.86, 1.0))
area("right", (6.0, 1.0, 2.6), 0.7, 5, 300, (0.95, 0.97, 1.0))
area("rim", (0.6, 5.5, 4.0), 6, 1.2, 900, (0.8, 0.88, 1.0))
area("lemon_fill", (0.0, -1.6, 0.4), 1.6, 0.4, 70, LEMON, target=(0, 0, 0.8))

cam_d = bpy.data.cameras.new("cam"); cam_d.lens = 66
cam = link(bpy.data.objects.new("cam", cam_d))
cam.location = (2.4, -13.5, 7.2)
target = Vector((0.0, 0.0, 0.9))
cam.rotation_euler = (target - cam.location).to_track_quat("-Z", "Y").to_euler()
cam_d.shift_y = -0.06   # pin sits in the upper part; space for type below
cam_d.dof.use_dof = True; cam_d.dof.aperture_fstop = 4.0; cam_d.dof.focus_distance = (cam.location - Vector((0, -1, ZC))).length
scene.camera = cam
scene.render.filepath = OUT
if LOOP:
    scene.frame_start, scene.frame_end = 1, FRAMES; scene.render.fps = 24
    bpy.ops.render.render(animation=True)
else:
    bpy.ops.render.render(write_still=True)
print("rendered", OUT)
