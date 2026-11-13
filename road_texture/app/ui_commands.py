"""Small deterministic UI command planner. No model, external service or code execution."""
import re
from copy import deepcopy

STYLES=('glossy','gradient','flat','outlined','glass','soft')
KINDS=('tab','button','panel','header','footer','label','image')
ANCHORS=('top-left','top-center','top-right','center-left','center','center-right','bottom-left','bottom-center','bottom-right')

def plan(command,elements=()):
 text=str(command).strip()[:2000];low=text.lower()
 action=next((action for action,words in [('create',r'create|add|make a|new'),('move',r'move|position|place'),('resize',r'resize|bigger|smaller|larger|dimensions|width|height|length|wider|taller|narrower|shorter'),('text',r'rename|text'),('style',r'style|glossy|gradient|flat|outlined|glass|soft'),('hide',r'hide'),('show',r'show'),('delete',r'delete|remove')] if re.search(r'\b(?:'+words+r')\b',low)),None)
 if action is None:return {'status':'clarify','message':'Use create, move, resize, style, hide, show or delete, and name the UI element.'}
 kind=next((k for k in KINDS if re.search(r'\b'+k+r's?\b',low)),None)
 style=next((s for s in STYLES if re.search(r'\b'+s+r'\b',low)),None)
 anchor=next((a for a in sorted(ANCHORS,key=len,reverse=True) if a.replace('-',' ') in low.replace('-',' ')),None)
 quoted=re.findall(r'["\']([^"\']+)["\']',text)
 selector={'kind':kind,'all':bool(re.search(r'\ball\b|\bevery\b',low))}
 candidates=[e for e in elements if e.get('kind')==kind] if kind else list(elements)
 if quoted and action!='create':candidates=[e for e in candidates if quoted[0].lower() in [str(e.get('id','')).lower(),str(e.get('label','')).lower()]]
 if action!='create':
  if not candidates:return {'status':'clarify','message':'Choose an existing element or name its label or ID in quotes.'}
  if len(candidates)>1 and not selector['all']:return {'status':'choose_target','message':'Which element should change?','choices':[{'id':e['id'],'label':e.get('label',e['id'])} for e in candidates]}
  selector['ids']=[e['id'] for e in candidates]
 elif kind is None:return {'status':'clarify','message':'What should I create: a tab, button, panel, header, footer, label or image?'}
 values={};fields=[]
 for key in ('width','height','x','y'):
  match=re.search(r'\b'+('(?:height|length)' if key=='height' else key)+r'\s*(?:[:=]|is|of)?\s*(\d+(?:\.\d+)?)\s*(?:px|pixels)?\b',low)
  if match:values[key]=float(match.group(1))
 if action in ('create','resize'):
  for key in ('width','height'):
   if key not in values:fields.append({'key':key,'label':key.capitalize()+' (px)','min':1,'max':10000})
 if action=='move' and anchor is None:
  for key in ('x','y'):
   if key not in values:fields.append({'key':key,'label':key.upper()+' (px)','min':0,'max':10000})
 if action=='style' and style is None:return {'status':'clarify','message':'Choose a style: '+', '.join(STYLES)+'.'}
 if action=='text' and len(quoted)<2:return {'status':'clarify','message':'Quote the target ID and replacement text, for example: rename "mode" to "Navigate".'}
 inherit=action=='create' and bool(re.search(r'\bsame\b|\bmatch\b',low))
 source=next((e for e in candidates if e.get('kind')==kind),None)
 if inherit and source is None:return {'status':'clarify','message':'Select the existing element whose style should be copied.'}
 result={'status':'needs_values' if fields else 'ready','command':text,'action':action,'target':selector,'kind':kind,'style':style,'anchor':anchor,'values':values,'fields':fields,'label':quoted[0] if quoted and action=='create' else 'New '+str(kind),'appearance_only':True}
 if inherit:result['style_source']=source['id']
 if action=='text':result['text']=quoted[-1]
 return validate(result)

def validate(command_plan):
 for key,value in command_plan.get('values',{}).items():
  if key not in ('width','height','x','y') or not isinstance(value,(float,int)) or not (1 if key in ('width','height') else 0)<=value<=10000:raise ValueError('Enter valid pixel values from '+('1' if key in ('width','height') else '0')+' to 10000.')
 return command_plan

def supply(command_plan,answers):
 result=deepcopy(command_plan)
 if result.get('status') not in ('needs_values','ready'):raise ValueError('Clarify the command before supplying values.')
 allowed={f['key'] for f in result['fields']}
 for key,value in answers.items():
  if key not in allowed:raise ValueError('Unexpected value: '+key)
  try:result['values'][key]=float(value)
  except (TypeError,ValueError):raise ValueError('Enter a number for '+key) from None
 validate(result);result['fields']=[f for f in result['fields'] if f['key'] not in result['values']];result['status']='needs_values' if result['fields'] else 'ready';return result
