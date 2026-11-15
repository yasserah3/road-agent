// Deterministic design tokens and layout rules shared by Toolkit and saved HTML.
export const UI_THEMES={
 glossy:{background:'linear-gradient(135deg,#ffffff55,#143348dd 55%,#071b2cdd)',color:'#ffffff',border:'1px solid #ffffff70',backdropFilter:'blur(22px)',boxShadow:'0 12px 32px #0005'},
 glass:{background:'#173449bb',color:'#ffffff',border:'1px solid #c4e8ff70',backdropFilter:'blur(18px)'},
 gradient:{background:'linear-gradient(130deg,#3268bd,#78389d)',color:'#ffffff',border:'1px solid #ffffff60'},
 flat:{background:'#244052',color:'#ffffff',border:'1px solid #547184'},
 outlined:{background:'#102331ee',color:'#dcf6ff',border:'2px solid #75d4ff'},
 soft:{background:'#e0e7ef',color:'#203348',border:'1px solid #ffffff',boxShadow:'0 6px 18px #0003'},
 midnight:{background:'#101a32ee',color:'#f1f5ff',border:'1px solid #687ba5'},
 aurora:{background:'linear-gradient(135deg,#133b47ee,#382659ee)',color:'#eefffc',border:'1px solid #85dccb'},
 ocean:{background:'linear-gradient(130deg,#06446a,#087d88)',color:'#ffffff',border:'1px solid #85dce8'},
 forest:{background:'#173e32ee',color:'#f1fff5',border:'1px solid #83b69b'},
 sunset:{background:'linear-gradient(130deg,#722e45,#ac4f2d)',color:'#fff8ed',border:'1px solid #f3b28d'},
 monochrome:{background:'#202020ee',color:'#ffffff',border:'1px solid #a1a1a1'},
 ivory:{background:'#faf4e9f5',color:'#332c21',border:'1px solid #aa9680',boxShadow:'0 8px 24px #0003'},
 slate:{background:'#263342f5',color:'#f2f7fc',border:'1px solid #8293a6'},
 royal:{background:'linear-gradient(135deg,#252150,#51367a)',color:'#fff6ff',border:'1px solid #b29ce7'},
 neon:{background:'#101d29f5',color:'#c7ffff',border:'1px solid #68f2df',boxShadow:'0 0 12px #3be8d733'},
 clay:{background:'#e6d3c4f5',color:'#3e3028',border:'1px solid #a88b75',boxShadow:'0 8px 24px #0003'},
 minimal:{background:'#fffffffa',color:'#142738',border:'1px solid #7a8d9d'},
 carbon:{background:'linear-gradient(135deg,#202329,#363b43)',color:'#f6f8fc',border:'1px solid #8a95a6'},
 rose:{background:'#4d263cee',color:'#fff2f7',border:'1px solid #e5a7bf'}
};
export const UI_MOTIONS=['none','subtle','lift','glow','press'];

// Enhance UI. The visual pass always runs: theme, readable type, rounded corners and
// hover/press feedback. The layout pass (options.layout) also places and sizes the
// page's semantic parts for the target viewport and gives them entrance motion:
//   brand card and navigation share one top row; side panels open below it, beside
//   the screen edges, and stop above the footer; the footer is centred at the bottom;
//   buttons size to their text on one line; custom floating controls keep their own
//   coordinates but are pulled back on screen and out from under the top row.
// Nested content keeps its place inside its panel. Button actions and slider settings
// are carried over untouched.
export function enhanceUI(elements,current,theme,{width=1440,height=900,motion='subtle',replaceMotion=true,layout=true}={}){
 if(!UI_THEMES[theme]||!UI_MOTIONS.includes(motion))throw new Error('Choose a supported style and motion.');
 const tokens=UI_THEMES[theme],byId=new Map(elements.map(e=>[e.id,e])),patches={};
 const textTags=new Set(['label','p','span','small','strong','em','b','i','li','dt','dd','output','legend','summary','h1','h2','h3','h4']);
 const containers=new Set(['nav','aside','footer','section']);
 const px=n=>Math.round(n)+'px',share=(n,of)=>Math.max(1,Math.min(100,n/of*100)).toFixed(1);
 const classes=e=>String(e.classes||'').split(/\s+/);
 const isBrand=e=>classes(e).includes('brand');
 const ancestors=e=>{const out=[];let p=byId.get(e.layout?.parent);for(let i=0;p&&i<50;i++,p=byId.get(p.layout?.parent))out.push(p);return out;};
 const nested=e=>ancestors(e).some(a=>containers.has(a.tag)||isBrand(a));
 const text=e=>String(current[e.id]?.text??e.displayText??e.label??'').trim();
 const iconOnly=e=>text(e).length<=2;
 const clickableOf=e=>(['button','tab'].includes(e.kind)&&e.tag!=='nav'&&e.tag!=='input'&&!e.created)||e.tag==='a'||(e.created&&['button','tab'].includes(e.kind));
 const rangeInput=e=>e.tag==='input'&&e.kind==='slider';

 // ---- visual pass
 for(const e of elements){
  const v={...current[e.id],id:e.id,kind:e.kind,css:{...current[e.id]?.css}};
  const brand=isBrand(e),clickable=clickableOf(e),container=containers.has(e.tag)||(e.created&&e.kind==='slider');
  const formControl=['input','select','textarea'].includes(e.tag)&&!rangeInput(e),textual=!clickable&&!container&&!brand&&(textTags.has(e.tag)||e.kind==='label')&&!formControl;
  if(!clickable&&!container&&!brand&&!textual&&!formControl)continue;
  if(container||brand||clickable||formControl){v.style=theme;delete v.style_source;Object.assign(v.css,{borderRadius:clickable?'10px':formControl?'8px':'16px',boxSizing:'border-box'});}
  if(container||brand)v.css.fontSize='14px';
  if(textual){
   v.css.color=tokens.color;
   if(/^h[1-4]$/.test(e.tag))Object.assign(v.css,{fontSize:({h1:22,h2:18,h3:15,h4:14})[e.tag]+'px',fontWeight:'700',lineHeight:'1.25'});
   else if(e.tag==='small')Object.assign(v.css,{fontSize:'12px',opacity:'0.75'});
   else v.css.fontSize='14px';
  }
  if(clickable){Object.assign(v.css,{fontSize:'14px',fontWeight:'600'});v.motion=motion;v.replace_motion=replaceMotion;}
  if(formControl)v.css.fontSize='14px';
  patches[e.id]=v;
 }
 if(!layout)return patches;

 // ---- layout pass
 const mobile=width<700,margin=mobile?8:18,gap=12,row=mobile?44:52,control=row-12;
 const patch=e=>patches[e.id]||(patches[e.id]={...current[e.id],id:e.id,kind:e.kind,css:{...current[e.id]?.css}});
 const clear=(v,...keys)=>{for(const k of keys)delete v.css[k];};
 const top=elements.filter(e=>!nested(e));
 const brand=top.find(isBrand),nav=top.find(e=>e.tag==='nav'),footer=top.find(e=>e.tag==='footer'),panels=top.filter(e=>e.tag==='aside');
 const textWidth=e=>text(e).length*7.6+28;

 let brandWidth=0;
 if(brand){
  const v=patch(brand);brandWidth=Math.max(brand.layout?.rect?.width||0,Math.min(260,text(brand).split('\n')[0].length*8+36));
  v.anchor='top-left';clear(v,'right','bottom','width');
  Object.assign(v.css,{left:px(margin),top:px(margin),height:px(row),padding:mobile?'0px 12px':'0px 18px',display:'flex',flexDirection:'column',justifyContent:'center',alignItems:'flex-start',whiteSpace:'nowrap',boxSizing:'border-box'});
  v.enter='down';
 }
 let headerBottom=brand?margin+row:0;
 if(nav){
  const v=patch(nav),buttons=elements.filter(e=>clickableOf(e)&&e.layout?.parent===nav.id);
  const available=mobile?width-2*margin:width-3*margin-brandWidth,needed=buttons.reduce((n,e)=>n+textWidth(e)+6,12);
  const rows=Math.max(1,Math.ceil(needed/Math.max(120,available-12))),navHeight=rows*control+(rows-1)*6+12;
  v.anchor='top-right';clear(v,'left','bottom','height','width','maxWidth');
  Object.assign(v.css,{top:px(mobile&&brand?margin+row+8:margin),right:px(margin),display:'flex',flexWrap:'wrap',alignItems:'center',justifyContent:mobile?'center':'flex-end',gap:'6px',padding:'5px',minHeight:px(row),boxSizing:'border-box'});
  if(mobile)v.css.width=px(width-2*margin);else v.css.maxWidth=share(available,width)+'vw';
  v.enter='down';
  for(const b of buttons){const bv=patch(b);clear(bv,'width','minWidth','minHeight');Object.assign(bv.css,{height:px(control),padding:'0px 14px',whiteSpace:'nowrap',display:'inline-flex',alignItems:'center',justifyContent:'center',lineHeight:'1'});}
  headerBottom=Math.max(headerBottom,(mobile&&brand?margin+row+8:margin)+Math.max(row,navHeight));
 }
 let footerReserve=0;
 if(footer){
  const v=patch(footer);v.anchor='bottom-center';clear(v,'left','top','right','width','height');
  Object.assign(v.css,{bottom:px(margin),maxWidth:share(width-2*margin,width)+'vw',display:'flex',flexWrap:'wrap',alignItems:'center',justifyContent:'center',gap:px(gap),padding:'10px 16px',boxSizing:'border-box'});
  v.enter='up';footerReserve=(footer.layout?.rect?.height||64)+margin+gap;
 }
 const panelTop=headerBottom+gap,panelWidth=Math.min(340,width-2*margin);
 for(const p of panels){
  const v=patch(p),wasRight=v.anchor?.endsWith('-right')||(p.layout?.right&&p.layout.right!=='auto'&&p.layout.left==='auto')||(p.layout?.rect?.x||0)>width/2;
  const side=wasRight?'right':'left',maxHeight=Math.max(120,height-panelTop-Math.max(footerReserve,margin));
  v.anchor='top-'+side;clear(v,'left','right','bottom','height','top');
  Object.assign(v.css,{top:px(panelTop),[side]:px(margin),width:px(panelWidth),maxWidth:share(width-2*margin,width)+'vw',maxHeight:share(maxHeight,height)+'vh',padding:'16px',boxSizing:'border-box'});
  v.enter=side;
 }
 // Controls inside panels: one comfortable height; long labels may wrap.
 for(const e of elements){
  if(!nested(e)||ancestors(e).includes(nav)||!(clickableOf(e)||['input','select'].includes(e.tag))||rangeInput(e))continue;
  const v=patch(e);clear(v,'width','height');
  if(clickableOf(e)&&iconOnly(e))Object.assign(v.css,{width:'32px',height:'32px',padding:'0px',display:'inline-flex',alignItems:'center',justifyContent:'center'});
  else Object.assign(v.css,{minHeight:'36px',padding:'0px 12px'});
 }
 // Controls placed by hand (custom ones, or ones dragged out of their panel) keep their
 // coordinates unless they are off screen; custom floating ones also leave the top row.
 const arranged=new Set([brand,nav,footer,...panels].filter(Boolean).map(e=>e.id));
 for(const e of elements){
  const own=patches[e.id]||current[e.id];if(arranged.has(e.id)||!own?.css||!['left','right','top','bottom'].some(k=>own.css[k]!==undefined))continue;
  const v=patch(e),w=parseFloat(v.css.width)||e.layout?.rect?.width||120,h=parseFloat(v.css.height)||e.layout?.rect?.height||44;
  for(const [key,size,span] of [['left',w,width],['right',w,width],['top',h,height],['bottom',h,height]])if(v.css[key]!==undefined){const n=parseFloat(v.css[key]);if(Number.isFinite(n)&&(n<margin||n>span-size-margin))v.css[key]=px(Math.max(margin,Math.min(n,span-size-margin)));}
  if(e.created&&!nested(e)){if(v.css.top!==undefined&&parseFloat(v.css.top)<headerBottom)v.css.top=px(headerBottom+gap);v.enter=v.enter||'fade';}
 }
 return patches;
}
