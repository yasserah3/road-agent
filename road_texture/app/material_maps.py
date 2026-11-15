"""Recognize material-map filenames without guessing ambiguous map assignments."""
import re
from pathlib import PurePath

CHANNELS = {
 'base_color': ('basecolor','basecolour','albedo','diffuse','diff','color','colour'),
 'specular': ('specular','spec'),
 'roughness': ('roughness','rough'),
 'glossiness': ('glossiness','gloss','smoothness'),
 'ambient_occlusion': ('ambientocclusion','occlusion','ao'),
 'opacity': ('opacity','alpha','transparency'),
 'normal': ('normal','normalgl','normaldx','normalopengl','normaldirectx','nor','nrm'),
 'metallic': ('metallic','metalness'),
 'height': ('height','displacement','disp','bump'),
}
EXTENSIONS={'.png','.jpg','.jpeg','.tif','.tiff','.tga','.exr','.bmp','.webp'}

def classify(filename):
 name=PurePath(str(filename).replace('\\','/')).name
 extension=PurePath(name).suffix.lower()
 if extension not in EXTENSIONS:raise ValueError('Choose image maps in PNG, JPEG, TIFF, TGA, EXR, BMP or WebP format.')
 stem=name[:-len(extension)]
 matches=re.findall(r'(?<!\d)(1\d{3})(?!\d)',stem)
 if len(matches)>1:raise ValueError('More than one possible UDIM number in '+name+'. Assign its tile explicitly.')
 tile=int(matches[0]) if matches else None
 if tile is not None and not 1001<=tile<=1999:raise ValueError('Use UDIM tile numbers from 1001 to 1999.')
 tokens=re.findall(r'[a-z]+',stem.lower())
 # Accept both BaseColor and Base_Color, AmbientOcclusion and Ambient_Occlusion.
 candidates=set(tokens)|{tokens[i]+tokens[i+1] for i in range(len(tokens)-1)}
 channels=[channel for channel,aliases in CHANNELS.items() if candidates.intersection(aliases)]
 # A normal's convention suffix is part of the channel, never a second map.
 channel=channels[0] if len(channels)==1 else None
 normal=None
 if channel=='normal':
  if any(t in candidates for t in ('normaldx','normaldirectx','directx','dx')):normal='directx'
  elif any(t in candidates for t in ('normalgl','normalopengl','opengl','gl')):normal='opengl'
 return {'filename':name,'channel':channel,'tile':tile,'normal_convention':normal,
         'needs_assignment':channel is None or channel=='normal' and normal is None}

def plan(filenames,kind='standard'):
 if kind not in ('standard','udim'):raise ValueError('Choose Standard or UDIM material.')
 maps=[classify(name) for name in filenames]
 if not maps:raise ValueError('Choose at least one material map.')
 occupied=set();warnings=[]
 for item in maps:
  if kind=='standard' and item['tile'] is not None:
   warnings.append(item['filename']+' has a UDIM number. Confirm Standard or switch to UDIM.')
  if kind=='udim' and item['tile'] is None:item['needs_assignment']=True
  if item['channel']:
   key=(item['channel'],item['tile'] if kind=='udim' else None)
   if key in occupied:raise ValueError('Multiple maps for the same channel and tile. Review '+item['filename']+'.')
   occupied.add(key)
 if any(c=='roughness' for c,_ in occupied) and any(c=='glossiness' for c,_ in occupied):
  warnings.append('Both roughness and glossiness were supplied. Choose which channel drives roughness.')
 tiles=sorted({item['tile'] for item in maps if item['tile'] is not None})
 if kind=='udim':
  for channel in {item['channel'] for item in maps if item['channel']}:
   missing=[tile for tile in tiles if (channel,tile) not in occupied]
   if missing:warnings.append(channel+' is missing tiles '+', '.join(map(str,missing))+'.')
 return {'kind':kind,'maps':maps,'tiles':tiles,'warnings':warnings,
         'needs_review':any(item['needs_assignment'] for item in maps) or bool(warnings)}
