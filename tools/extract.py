# blender: weld + decimate -> npz (verts, tri loops with uv/normal) + textures
import bpy,sys,numpy as np,os
a=sys.argv[sys.argv.index('--')+1:]; f,out=a[0],a[1]; ratios=[float(x) for x in a[2:]]
bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.gltf(filepath=f)
o=[o for o in bpy.data.objects if o.type=='MESH'][0]; bpy.context.view_layer.objects.active=o; o.select_set(True)
o.parent=None; bpy.ops.object.transform_apply(location=True,rotation=True,scale=True) if False else None
M=np.array(o.matrix_world)
bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.remove_doubles(threshold=1e-5); bpy.ops.object.mode_set(mode='OBJECT')
base=o.data.copy()
for k,r in enumerate(ratios):
    o.data=base.copy(); o.modifiers.clear()
    if r<1:
        m=o.modifiers.new('d','DECIMATE'); m.ratio=r; m.use_collapse_triangulate=True
    dg=bpy.context.evaluated_depsgraph_get(); me=o.evaluated_get(dg).to_mesh()
    for p in me.polygons: p.use_smooth=True
    me.calc_loop_triangles(); me.calc_normals_split() if hasattr(me,'calc_normals_split') else None
    v=np.array([x.co[:] for x in me.vertices])@M[:3,:3].T+M[:3,3]
    vn=np.array([x.normal[:] for x in me.vertices])@M[:3,:3].T
    t=np.array([x.vertices[:] for x in me.loop_triangles]); l=np.array([x.loops[:] for x in me.loop_triangles])
    uv=np.array([x.uv[:] for x in me.uv_layers[0].data])
    # to glTF axes: x, z, -y  (front = +z)
    g=lambda q: np.stack([q[:,0],q[:,2],-q[:,1]],1)
    np.savez(f'{out}_{k}.npz',v=g(v),n=g(vn),t=t,uv=uv[l]); print('MESH',out,k,len(v),len(t))
for i in bpy.data.images:
    if i.size[0]: i.filepath_raw=f'{out}_{i.name}.png'; i.file_format='PNG'; i.save()
