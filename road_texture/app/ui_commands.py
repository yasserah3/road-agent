"""Small deterministic UI command planner. No model, external service or code execution."""
import re
import math
from copy import deepcopy
from app import button_actions as BA

STYLES=('glossy','gradient','flat','outlined','glass','soft','midnight','aurora','ocean','forest','sunset','monochrome','ivory','slate','royal','neon','clay','minimal','carbon','rose')
KINDS=('tab','button','panel','header','footer','label','image','slider')
ANCHORS=('top-left','top-center','top-right','center-left','center','center-right','bottom-left','bottom-center','bottom-right')

def plan(command,elements=()):
 text=str(command).strip()[:2000];low=text.lower()
 action=next((action for action,words in [('create',r'create|add|make a|new'),('move',r'move|position|place'),('resize',r'resize|bigger|smaller|larger|dimensions|width|height|length|wider|taller|narrower|shorter'),('text',r'rename|text'),('style',r'style|glossy|gradient|flat|outlined|glass|soft'),('hide',r'hide'),('show',r'show'),('delete',r'delete|remove')] if re.search(r'\b(?:'+words+r')\b',low)),None)
 if action!='create' and re.search(r'\b(assign|bind|action|when clicked|on click)\b',low):action='behavior'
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
 if action=='behavior' and kind is None and len(candidates)==1 and candidates[0].get('kind') in ('button','tab'):kind=candidates[0]['kind']
 if action=='create' and kind is None:return {'status':'clarify','message':'What should I create: a tab, button, panel, header, footer, label, image or slider?'}
 values={};fields=[]
 for key in ('width','height','x','y'):
  match=re.search(r'\b'+('(?:height|length)' if key=='height' else key)+r'\s*(?:[:=]|is|of)?\s*(\d+(?:\.\d+)?)\s*(?:px|pixels)?\b',low)
  if match:values[key]=float(match.group(1))
 if action in ('create','resize'):
  for key in ('width','height'):
   if key not in values:fields.append({'key':key,'label':key.capitalize()+' (px)','min':1,'max':10000})
 if action=='create' and kind=='slider':
  patterns={'min':r'(?:minimum|min)','max':r'(?:maximum|max)','step':r'step','value':r'(?:starting value|start(?:ing)?|value)'}
  for key,pattern in patterns.items():
   match=re.search(r'\b'+pattern+r'\s*(?:[:=]|is|of)?\s*(-?\d+(?:\.\d+)?)\b',low)
   if match:values[key]=float(match.group(1))
   else:fields.append({'key':key,'label':{'min':'Minimum','max':'Maximum','step':'Step','value':'Starting value'}[key],'min':1e-9 if key=='step' else -1e9,'max':1e9})
 if action=='move' and anchor is None:
  for key in ('x','y'):
   if key not in values:fields.append({'key':key,'label':key.upper()+' (px)','min':0,'max':10000})
 if action=='style' and style is None:return {'status':'clarify','message':'Choose a style: '+', '.join(STYLES)+'.'}
 if action=='text' and len(quoted)<2:return {'status':'clarify','message':'Quote the target ID and replacement text, for example: rename "mode" to "Navigate".'}
 inherit=action=='create' and bool(re.search(r'\bsame\b|\bmatch\b',low))
 source=next((e for e in candidates if e.get('kind')==kind),None)
 if inherit and source is None:return {'status':'clarify','message':'Select the existing element whose style should be copied.'}
 result={'status':'needs_values' if fields else 'ready','command':text,'action':action,'target':selector,'kind':kind,'style':style,'anchor':anchor,'values':values,'fields':fields,'label':quoted[0] if quoted and action=='create' else 'New '+str(kind),'appearance_only':True}
 behavior=BA.parse(re.sub(r'[\"\']([^\"\']+)[\"\']','',text,count=1) if quoted else text) if kind in ('button','tab') and action in ('create','behavior') else None
 if action=='behavior' and behavior is None:return {'status':'clarify','message':'Describe what clicking this button should do.'}
 if behavior:
  result['behavior']=behavior;result['appearance_only']=behavior['type']=='none'
  for key in BA.ACTIONS[behavior['type']]:
   if key not in behavior:result['fields'].append({'key':'action_'+key,'label':BA.LABELS[key],'type':'url' if key=='url' else 'text'})
  if result['fields']:result['status']='needs_values'
 if inherit:result['style_source']=source['id']
 if action=='text':result['text']=quoted[-1]
 return validate(result)

def slider_values(values,partial=False):
 result={}
 for key in ('min','max','step','value'):
  if key not in values:
   if partial:continue
   raise ValueError('Enter the slider '+key+'.')
  try:number=float(values[key])
  except (ValueError,TypeError):raise ValueError('Enter a number for slider '+key) from None
  if not math.isfinite(number) or abs(number)>1e9 or (key=='step' and number<1e-9):raise ValueError('Invalid slider '+key+'.')
  result[key]=number
 if 'min' in result and 'max' in result:
  if result['max']<=result['min']:raise ValueError('Slider maximum must be greater than minimum.')
  if 'step' in result and result['step']>result['max']-result['min']:raise ValueError('Slider step must fit within its range.')
 if 'value' in result and (('min' in result and result['value']<result['min']) or ('max' in result and result['value']>result['max'])):raise ValueError('Starting value must be within the slider range.')
 if values.get('target'):
  if not re.fullmatch(r'[A-Za-z_][A-Za-z0-9_.:-]{0,120}',str(values['target'])):raise ValueError('Invalid slider control target.')
  result['target']=str(values['target'])
 return result

def validate(command_plan):
 values=command_plan.get('values',{})
 for key,value in values.items():
  if key.startswith('action_'):
   if not isinstance(value,str):raise ValueError('Enter a text action value.')
   continue
  if key in ('min','max','step','value') and command_plan.get('kind')=='slider':continue
  if key not in ('width','height','x','y') or not isinstance(value,(float,int)) or not (1 if key in ('width','height') else 0)<=value<=10000:raise ValueError('Enter valid pixel values from '+('1' if key in ('width','height') else '0')+' to 10000.')
 if command_plan.get('kind')=='slider':slider_values(values,partial=True)
 if 'behavior' in command_plan:
  for key,value in values.items():
   if key.startswith('action_'):command_plan['behavior'][key[7:]]=value
  command_plan['behavior']=BA.validate(command_plan['behavior'],partial=bool(command_plan.get('fields')))
 return command_plan

def supply(command_plan,answers):
 result=deepcopy(command_plan)
 if result.get('status') not in ('needs_values','ready'):raise ValueError('Clarify the command before supplying values.')
 allowed={f['key'] for f in result['fields']}
 for key,value in answers.items():
  if key not in allowed:raise ValueError('Unexpected value: '+key)
  if key.startswith('action_'):
   result['values'][key]=str(value).strip();continue
  try:result['values'][key]=float(value)
  except (TypeError,ValueError):raise ValueError('Enter a number for '+key) from None
 result['fields']=[f for f in result['fields'] if f['key'] not in result['values']];result['status']='needs_values' if result['fields'] else 'ready';return validate(result)
