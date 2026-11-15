"""Validated declarative button actions. No user-supplied scripts."""
import re
from urllib.parse import urlsplit

ACTIONS={
 'none':(), 'open_link':('url',), 'toggle_panel':('target',), 'show_panel':('target',), 'hide_panel':('target',),
 'reset_view':(), 'fullscreen':(), 'camera':('mode',), 'lighting':('preset',), 'sky':('sky',),
 'focus_building':('building',), 'focus_floor':('floor',), 'explore_unit':('floor','unit'), 'open_gallery':(),
}
LABELS={'url':'Link URL','target':'Panel ID or name','mode':'Camera mode: free, orbit or toggle','preset':'Lighting: dawn, day or night','sky':'Sky ID or name','building':'Building ID or name','floor':'Floor ID, name or number','unit':'Unit ID or number'}
def validate(value,partial=False):
 if not isinstance(value,dict) or value.get('type','none') not in ACTIONS:raise ValueError('Choose a supported button action.')
 result={'type':value.get('type','none')}
 for key in ('url','target','mode','preset','sky','building','floor','unit'):
  if key in value and str(value[key]).strip():
   text=str(value[key]).strip()
   if len(text)>2000 or any(ord(c)<32 for c in text):raise ValueError('Invalid action '+key+'.')
   result[key]=text
 for key in ACTIONS[result['type']]:
  if key not in result and not partial:raise ValueError('Enter '+LABELS[key]+'.')
 if 'url' in result:
  url=result['url'];scheme=urlsplit(url).scheme.lower()
  if not ((scheme in ('http','https') and urlsplit(url).netloc) or scheme in ('mailto','tel') or (url.startswith(('#','/')) and not url.startswith('//'))):raise ValueError('Use an http, https, mailto, tel or local page link.')
 if result.get('mode') not in (None,'free','orbit','toggle'):raise ValueError('Choose free, orbit or toggle camera mode.')
 if result.get('preset') not in (None,'dawn','day','night'):raise ValueError('Choose dawn, day or night lighting.')
 return result

def parse(text):
 # Only infer behavior when the request explicitly describes a click action.
 match=re.search(r'\b(?:that|which|when clicked|on click|action|to (?=open|show|hide|toggle|reset|switch|focus|enter)|opens|resets|switches|toggles|focuses)\b(.*)',text,re.I)
 if not match:return None
 low=match.group(0).lower();result={}
 if re.search(r'gallery',low):result['type']='open_gallery'
 elif re.search(r'link|website|https?://|url',low):
  result['type']='open_link';url=re.search(r'(?:https?://|mailto:|tel:)[^\s"\']+',match.group(0))
  if url:result['url']=url[0]
 elif 'fullscreen' in low or 'full screen' in low:result['type']='fullscreen'
 elif re.search(r'reset|home view',low):result['type']='reset_view'
 elif re.search(r'camera|orbit|free cam',low):
  result['type']='camera';mode=next((v for v in ('free','orbit','toggle') if re.search(r'\b'+v+r'\b',low)),None)
  if mode:result['mode']=mode
 elif 'sky' in low or 'hdri' in low:result['type']='sky'
 elif re.search(r'lighting|\bday\b|\bnight\b|\bdawn\b',low):
  result['type']='lighting';preset=next((v for v in ('day','night','dawn') if re.search(r'\b'+v+r'\b',low)),None)
  if preset:result['preset']=preset
 elif re.search(r'unit|apartment',low):result['type']='explore_unit'
 elif 'floor' in low:result['type']='focus_floor'
 elif 'building' in low or 'villa' in low:result['type']='focus_building'
 elif re.search(r'panel|toggle|show|hide',low):result['type']='hide_panel' if 'hide' in low else 'show_panel' if 'show' in low else 'toggle_panel'
 else:raise ValueError('Supported button actions: links, panels, gallery, building/floor/unit focus, camera, lighting, sky, fullscreen and reset view.')
 quoted=re.findall(r'["\']([^"\']+)["\']',match.group(0))
 key=next((key for key in ACTIONS[result['type']] if key not in result),None)
 if key and quoted:result[key]=quoted[0]
 return validate(result,partial=True)
