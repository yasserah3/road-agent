"""Rebuild the web-ready library from the user-supplied archives. No embedded scripts run."""
import argparse,json,subprocess,zipfile,shutil
from pathlib import Path
from PIL import Image
p=argparse.ArgumentParser();p.add_argument('--buildings',type=Path,required=True);p.add_argument('--foliage',type=Path,required=True);p.add_argument('--blender',type=Path,required=True);a=p.parse_args()
root=Path(__file__).resolve().parents[1];scratch=root/'.dev-workspace'/'modular-rebuild';output=root/'road_texture'/'ui'/'modular';output.mkdir(parents=True,exist_ok=True)
for archive,folder in [(a.buildings,'buildings'),(a.foliage,'foliage')]:
 target=scratch/folder;target.mkdir(parents=True,exist_ok=True)
 with zipfile.ZipFile(archive) as z:
  for item in z.infolist():
   if not (target/item.filename).resolve().is_relative_to(target.resolve()):raise ValueError('Unsafe archive path')
  z.extractall(target)
 blend=next(target.rglob('*.blend'))
 export_target=output/folder if folder=='buildings' else scratch/'foliage-ready'
 subprocess.run([str(a.blender),'--background','--factory-startup','--disable-autoexec',str(blend),'--python',str(root/'scripts'/'export_modular_blender.py'),'--',str(export_target)],check=True)
 if folder=='foliage':subprocess.run([str(a.blender),'--background','--factory-startup','--disable-autoexec',str(blend),'--python',str(root/'scripts'/'export_foliage_assemblies.py'),'--',str(output/'assemblies.json')],check=True)
 (output/folder).mkdir(exist_ok=True)
 for item in export_target.glob('*.json'):shutil.copy2(item,output/folder/item.name) if item.resolve()!=(output/folder/item.name).resolve() else None
 texture_source=next(target.rglob('textures')) if folder=='buildings' else export_target/'packed'
 (output/'textures').mkdir(exist_ok=True)
 for f in texture_source.glob('*BaseColor*png'):
  im=Image.open(f).convert('RGB');im.thumbnail((1024,1024));im.save(output/'textures'/(f.stem+'.jpg'),quality=88)
entries=[]
for folder in ['buildings','foliage']:
 for e in json.loads((output/folder/'index.json').read_text()):e['url']='/modular/'+folder+'/'+e['id']+'.json';entries.append(e)
(output/'catalog.json').write_text(json.dumps({'version':1,'parts':entries},indent=2))
print('Rebuilt',len(entries),'parts. Packed source texture files can remain in the ignored build cache.')
