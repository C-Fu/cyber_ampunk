# Headless Blender export: authors a unit-cube tower (or similar primitive) with
# kit-convention node naming and exports a raw GLB for the compress stage.
# Usage: blender --background --python tools/blender-export.py -- --name twr_cube --size 30 --out assets-src/unit-cube/twr_cube.glb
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


def make_cube(name, size, collection):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(0, 0, size / 2.0))
    obj = bpy.context.active_object
    obj.name = name
    obj.data.name = name
    obj.scale = (size, size, size)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    for c in obj.users_collection:
        c.objects.unlink(obj)
    collection.objects.link(obj)
    return obj


def main():
    args = parse_args()
    name = args.get("name", "twr_cube")
    size = float(args.get("size", "30"))
    out = args.get("out")
    if not out:
        print("ERROR: --out required", file=sys.stderr)
        sys.exit(1)

    # Clean scene.
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.unit_settings.system = "METRIC"
    scene.unit_settings.scale_length = 1.0

    coll = bpy.data.collections.new("KitAsset")
    scene.collection.children.link(coll)

    base = make_cube(name, size, coll)
    # LOD levels: for a cube the same geometry is acceptable (the captured kit
    # itself reuses meshes across LOD pairs); structure presence is the convention.
    for lod in ("_lod1", "_lod2"):
        lod_obj = base.copy()
        lod_obj.data = base.data.copy()
        lod_obj.name = name + lod
        lod_obj.data.name = name + lod
        coll.objects.link(lod_obj)

    os.makedirs(os.path.dirname(out), exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=out,
        export_format="GLB",
        export_yup=True,
        use_selection=False,
        export_apply=True,
        export_materials="NONE",
    )
    print("exported:", out, [o.name for o in coll.objects])


main()
