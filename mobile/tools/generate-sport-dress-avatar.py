"""Build the green sport dress avatar with Blender, preserving the source GLB."""

from pathlib import Path

import bpy

MOBILE_ROOT = Path(__file__).resolve().parent.parent
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=str(MOBILE_ROOT / 'assets/models/vozual_woman_avatar_hands_v4_mobile_matte_sleeves.glb'))
body=bpy.data.objects['NUG_Base_Body']
import bmesh
bm=bmesh.new(); bm.from_mesh(body.data)
for x in [-.585,.585]:
 bmesh.ops.bisect_plane(bm,geom=list(bm.verts)+list(bm.edges)+list(bm.faces),dist=0.00001,plane_co=(x,0,0),plane_no=(1,0,0),clear_inner=False,clear_outer=False)
# Split along tangent planes of the rounded neckline so the material edge
# follows the curve rather than the original coarse body triangles.
for step in range(-8,9):
 x=step * .02
 slope=3.0*x
 z=1.395 + 1.5*x*x
 bmesh.ops.bisect_plane(bm,geom=list(bm.verts)+list(bm.edges)+list(bm.faces),dist=0.00001,plane_co=(x,0,z),plane_no=(-slope,0,1),clear_inner=False,clear_outer=False)
# Cut the strip boundaries on the outer upper surface of each sleeve.
for side in (-1, 1):
 for level in (1.482, 1.490):
  bmesh.ops.bisect_plane(bm,geom=list(bm.verts)+list(bm.edges)+list(bm.faces),dist=0.00001,plane_co=(0,0,level),plane_no=(side * .55,0,1),clear_inner=False,clear_outer=False)
bm.to_mesh(body.data); bm.free(); body.data.update()
def mat(name,color):
 m=bpy.data.materials.new(name);m.diffuse_color=(*color,1);m.use_nodes=True
 bs=m.node_tree.nodes.get('Principled BSDF');bs.inputs['Base Color'].default_value=(*color,1);bs.inputs['Roughness'].default_value=.9
 return m
green=mat('VOZUAL_Forest_Dress',(0.008,0.038,0.016)); stripe=mat('VOZUAL_Sage_Sleeve_Accent',(0.34,0.48,0.31))
for material in (green,stripe):body.data.materials.append(material)
green_i,stripe_i=[len(body.data.materials)-2+i for i in range(2)]
for p in body.data.polygons:
 name=body.data.materials[p.material_index].name
 if name not in ('NUG_Skin_Arm','NUG_Nails','NUG_Skin_Body'): continue
 v=[body.data.vertices[i] for i in p.vertices]; x=sum(abs(q.co.x) for q in v)/len(v)
 if name=='NUG_Nails':
  continue
 elif name=='NUG_Skin_Arm':
  if x>=.585:continue
  else:
   z=sum(q.co.z for q in v)/len(v)
   p.material_index=stripe_i if .18<x<.565 and 1.482 < z + .55*x < 1.490 else green_i
 elif name=='NUG_Skin_Body' and sum(q.co.z for q in v)/len(v)<1.395 + 1.5 * min(x, 0.16) ** 2:
  p.material_index=green_i
obj=bpy.data.objects['SNP_OP_Dress'];obj.data.materials.clear();obj.data.materials.append(green)
bpy.ops.export_scene.gltf(filepath=str(MOBILE_ROOT / 'assets/models/vozual_woman_avatar_sport_v1.glb'),export_format='GLB',export_def_bones=True,export_armature_object_remove=False,export_animations=False,export_morph=False,export_skins=True,export_all_influences=False,export_influence_nb=4,export_cameras=False,export_lights=False,export_materials='EXPORT',export_image_format='AUTO',export_yup=True)
