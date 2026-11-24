# KLCC Petronas Twin Towers authoring (MAP-05): two tapered towers with stepped
# setbacks, skybridge, podium. Faithful silhouette, kit-pipeline LODs.
# Usage: blender --background --python tools/klcc-model.py -- --out assets-src/klcc/klcc_towers.glb
import bpy
import sys
import os


def parse_args():
    argv = sys.argv[sys.argv.index("--") + 1:]
    args = {}
    i = 0
    while i < len(argv):
        if argv[i].startswith("--"):
            args[argv[i][2:]] = argv[i + 1] if i + 1 < len(argv) else ""
            i += 2
        else:
            i += 1
    return args


# Tower profile: total height 150 units (tallest in the map), 8-sided, setbacks.
TOWER_H = 150.0
SEGMENTS = [  # (fraction_start, fraction_end, radius)
    (0.00, 0.18, 11.0),
    (0.18, 0.40, 10.0),
    (0.40, 0.62, 9.0),
    (0.62, 0.84, 8.0),
    (0.84, 1.00, 7.0),
]
TOWER_SEP = 35.0  # center-to-center
PODIUM_W, PODIUM_D, PODIUM_H = 95.0, 75.0, 8.0
BRIDGE_H_FRAC = 0.44
BRIDGE_LEN = TOWER_SEP - 2 * 7.0 + 10.0
BRIDGE_W, BRIDGE_H = 8.0, 4.0


def add_cylinder(name, radius, depth, location, collection, sides=8):
    bpy.ops.mesh.primitive_cylinder_add(vertices=sides, radius=radius, depth=depth, location=location)
    obj = bpy.context.active_object
    obj.name = name
    obj.data.name = name
    for c in obj.users_collection:
        c.objects.unlink(obj)
    collection.objects.link(obj)
    return obj


def add_box(name, size, location, collection):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=location)
    obj = bpy.context.active_object
    obj.name = name
    obj.data.name = name
    obj.scale = size
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    for c in obj.users_collection:
        c.objects.unlink(obj)
    collection.objects.link(obj)
    return obj


def make_tower(name, cx, collection, lod=0):
    """One tower with stepped setbacks. lod 0 = all segments; 1 = two merged
    segments (tapered only); 2 = single box silhouette."""
    if lod == 2:
        return add_box(name, (14.0, 14.0, TOWER_H), (cx, 0, TOWER_H / 2.0), collection)
    segs = SEGMENTS if lod == 0 else [SEGMENTS[0], SEGMENTS[-1]]
    top = None
    for i, (f0, f1, r) in enumerate(segs):
        h = (f1 - f0) * TOWER_H
        z = f0 * TOWER_H + h / 2.0
        seg = add_cylinder(f"{name}_seg{i}" if lod == 0 else name, r, h, (cx, 0, z), collection)
        top = seg
    return top


def main():
    args = parse_args()
    out = args.get("out")
    if not out:
        print("ERROR: --out required", file=sys.stderr)
        sys.exit(1)

    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.unit_settings.system = "METRIC"
    scene.unit_settings.scale_length = 1.0

    coll = bpy.data.collections.new("KLCC")
    scene.collection.children.link(coll)

    for tower_i, cx in enumerate((-TOWER_SEP / 2.0, TOWER_SEP / 2.0)):
        base = f"twr_klcc_{tower_i + 1}"
        # lod0: full setbacks
        for i, (f0, f1, r) in enumerate(SEGMENTS):
            h = (f1 - f0) * TOWER_H
            z = f0 * TOWER_H + h / 2.0
            add_cylinder(f"{base}_seg{i}" if i else base, r, h, (cx, 0, z), coll)
        # lod1: tapered (two segments) — one object
        lod1_h = TOWER_H
        add_cylinder(f"{base}_lod1", 10.0, lod1_h, (cx, 0, lod1_h / 2.0), coll)
        # lod2: box silhouette
        add_box(f"{base}_lod2", (14.0, 14.0, TOWER_H), (cx, 0, TOWER_H / 2.0), coll)

    # Skybridge (part of tower 1's mesh group at lod0: attached geometry).
    bridge_z = BRIDGE_H_FRAC * TOWER_H
    add_box("twr_klcc_1_bridge", (BRIDGE_LEN, BRIDGE_W, BRIDGE_H), (0, 0, bridge_z), coll)

    # Podium (lod0 of both towers share the base look; model it under tower 1).
    add_box("twr_klcc_1_podium", (PODIUM_W, PODIUM_D, PODIUM_H), (0, 0, PODIUM_H / 2.0), coll)

    # Merge everything extra into each tower's base node: setback segments,
    # bridge, podium — one node per tower per LOD level (kit.json maps one node
    # per level; orphan meshes break the game's geometry grouping).
    for tower_i in (1, 2):
        base = coll.objects.get(f"twr_klcc_{tower_i}")
        if not base:
            continue
        extras = [o for o in coll.objects if o.name.startswith(f"twr_klcc_{tower_i}_seg")]
        if tower_i == 1:
            extras += [o for o in coll.objects if o.name in ("twr_klcc_1_bridge", "twr_klcc_1_podium")]
        for obj in extras:
            for o in coll.objects:
                o.select_set(o == obj or o == base)
            bpy.context.view_layer.objects.active = base
            bpy.ops.object.join()
        base.name = f"twr_klcc_{tower_i}"

    os.makedirs(os.path.dirname(out), exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=out,
        export_format="GLB",
        export_yup=True,
        use_selection=False,
        export_apply=True,
        export_materials="NONE",
    )
    names = [o.name for o in coll.objects]
    print("exported:", out, names)


main()
