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
export const UI_ARRANGEMENTS=['topbar','rail','rail-right','dock','bottombar','centered','leftdock','corners'];

// Enhance UI. The visual pass always runs: theme, readable type, rounded corners and
// hover/press feedback. The layout pass (options.layout) also places and sizes the
// page's semantic parts for the target viewport and gives them entrance motion:
//   brand card and navigation share one top row; side panels open below it, beside
//   the screen edges, and stop above the footer; the footer is centred at the bottom;
//   buttons size to their text on one line; custom floating controls keep their own
//   coordinates but are pulled back on screen and out from under the top row.
// Nested content keeps its place inside its panel. Button actions and slider settings
// are carried over untouched.
export function enhanceUI(elements,current,theme,options={}){
 const {width=1440,height=900,motion='subtle',replaceMotion=true,layout=true}=options;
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
 // Rules every arrangement follows: an 8 px spacing grid (8/12/16/24), one outer margin,
 // navigation grouped in one container, 40 px touch targets, no overlap between the
 // brand/navigation, side panels and footer, and the centre of the 3D view kept clear.
 const mobile=width<700,margin=mobile?8:24,gap=mobile?8:16,row=mobile?44:56,control=40;
 const arrangement=mobile?'corners':(UI_ARRANGEMENTS.includes(options.arrangement)?options.arrangement:'topbar');
 const patch=e=>patches[e.id]||(patches[e.id]={...current[e.id],id:e.id,kind:e.kind,css:{...current[e.id]?.css}});
 const clear=(v,...keys)=>{for(const k of keys)delete v.css[k];};
 const unplace=v=>{v.anchor=null;clear(v,'left','right','top','bottom','width','height','maxWidth','minHeight');};
 const top=elements.filter(e=>!nested(e));
 const header=top.find(e=>e.tag==='header'),brand=elements.find(e=>isBrand(e)&&!ancestors(e).some(a=>containers.has(a.tag))),nav=elements.find(e=>e.tag==='nav'&&!ancestors(e).some(a=>containers.has(a.tag)));
 const footer=top.find(e=>e.tag==='footer'),panels=top.filter(e=>e.tag==='aside');
 const navButtons=nav?elements.filter(e=>clickableOf(e)&&e.layout?.parent===nav.id):[];
 const textWidth=e=>text(e).length*7.6+28;
 const brandWidth=brand?Math.max(150,Math.min(260,text(brand).split('\n')[0].length*8+40)):0;
 const flat=v=>{delete v.style;delete v.style_source;Object.assign(v.css,{background:'transparent',borderColor:'transparent',boxShadow:'none',backdropFilter:'none'});};
 const sizeButtons=(column)=>{for(const b of navButtons){const v=patch(b);v.anchor=null;clear(v,'left','right','top','bottom','width','minWidth','minHeight');Object.assign(v.css,{height:px(control),padding:'0px 16px',whiteSpace:'nowrap',display:'inline-flex',alignItems:'center',justifyContent:column?'flex-start':'center',lineHeight:'1',...(column?{textAlign:'left'}:{})});}};
 const placeBrand=(left,topY,w)=>{if(!brand)return;const v=patch(brand);v.anchor='top-left';clear(v,'right','bottom');Object.assign(v.css,{left:px(left),top:px(topY),height:px(row),...(w?{width:px(w)}:{}),padding:mobile?'0px 12px':'0px 20px',display:'flex',flexDirection:'column',justifyContent:'center',alignItems:'flex-start',whiteSpace:'nowrap',boxSizing:'border-box'});if(!w)delete v.css.width;v.enter='down';};
 let reserved={top:0,bottom:0,left:0,right:0};                    // screen edges taken by the arrangement
 // Every arrangement starts from a clean slate for the parts it arranges, so nothing from an
 // earlier arrangement lingers (a styled header bar would otherwise become the frame that fixed
 // children are positioned in, and a rail's column direction would stay on the navigation).
 const layoutKeys=['left','right','top','bottom','width','height','maxWidth','minHeight','maxHeight','display','flexDirection','flexWrap','alignItems','justifyContent','gap','padding','textAlign','whiteSpace','lineHeight'];
 const fresh=e=>{if(!e)return;const v=patch(e);v.anchor=null;delete v.enter;for(const k of layoutKeys)delete v.css[k];for(const k of ['background','borderColor'])if(v.css[k]==='transparent')delete v.css[k];for(const k of ['boxShadow','backdropFilter'])if(v.css[k]==='none')delete v.css[k];};
 [header,brand,nav,footer,...panels,...navButtons].forEach(fresh);
 if(header&&!['topbar','bottombar'].includes(arrangement)){const v=patch(header);if(UI_THEMES[v.style])delete v.style;delete v.css.borderRadius;}

 if(arrangement==='topbar'){
  // One full-width bar: brand at the start, navigation at the end.
  if(header){const v=patch(header);v.style=theme;v.anchor=null;clear(v,'right','bottom','height','maxWidth');Object.assign(v.css,{left:px(margin),top:px(margin),width:share(width-2*margin,width)+'vw',minHeight:px(row+8),padding:'4px 8px 4px 4px',display:'flex',alignItems:'center',justifyContent:'space-between',gap:px(gap),borderRadius:'18px',boxSizing:'border-box'});v.enter='down';}
  if(brand){const v=patch(brand);unplace(v);flat(v);Object.assign(v.css,{padding:'0px 16px',display:'flex',flexDirection:'column',justifyContent:'center',alignItems:'flex-start',whiteSpace:'nowrap',color:tokens.color});delete v.enter;}
  if(nav){const v=patch(nav);unplace(v);flat(v);Object.assign(v.css,{display:'flex',flexWrap:'wrap',alignItems:'center',justifyContent:'flex-end',gap:'8px',padding:'0px'});delete v.enter;sizeButtons(false);}
  const needed=navButtons.reduce((n,e)=>n+textWidth(e)+8,brandWidth+48),rows=Math.max(1,Math.ceil(needed/(width-2*margin)));
  reserved.top=margin+row+8+(rows-1)*(control+8);
 }else if(arrangement==='rail'){
  // A vertical navigation rail under the brand on the left; panels open beside it.
  const railWidth=Math.max(brandWidth,Math.min(240,Math.max(...navButtons.map(textWidth),160)+24));
  placeBrand(margin,margin,railWidth);
  if(nav){const v=patch(nav);v.anchor='top-left';clear(v,'right','bottom','height','maxWidth');Object.assign(v.css,{left:px(margin),top:px(margin+row+gap),width:px(railWidth),display:'flex',flexDirection:'column',flexWrap:'nowrap',alignItems:'stretch',justifyContent:'flex-start',gap:'8px',padding:'8px',boxSizing:'border-box'});v.enter='left';sizeButtons(true);}
  reserved.left=margin+railWidth;
 }else if(arrangement==='dock'){
  // Brand top-left, navigation docked at the bottom centre, footer controls in a top-right card.
  placeBrand(margin,margin);
  if(nav){const v=patch(nav);v.anchor='bottom-center';clear(v,'left','right','top','height','width');Object.assign(v.css,{bottom:px(margin),maxWidth:share(width-2*margin,width)+'vw',display:'flex',flexWrap:'wrap',alignItems:'center',justifyContent:'center',gap:'8px',padding:'8px',boxSizing:'border-box'});v.enter='up';sizeButtons(false);}
  reserved.top=margin+row;reserved.bottom=margin+control+16;
 }else if(arrangement==='rail-right'){
  // The rail on the right: brand and stacked navigation at the right edge; panels open on the left.
  const railWidth=Math.max(brandWidth,Math.min(240,Math.max(...navButtons.map(textWidth),160)+24));
  if(brand){const v=patch(brand);v.anchor='top-right';clear(v,'left','bottom');Object.assign(v.css,{right:px(margin),top:px(margin),width:px(railWidth),height:px(row),padding:'0px 20px',display:'flex',flexDirection:'column',justifyContent:'center',alignItems:'flex-start',whiteSpace:'nowrap',boxSizing:'border-box'});v.enter='down';}
  if(nav){const v=patch(nav);v.anchor='top-right';clear(v,'left','bottom','height','maxWidth');Object.assign(v.css,{right:px(margin),top:px(margin+row+gap),width:px(railWidth),display:'flex',flexDirection:'column',flexWrap:'nowrap',alignItems:'stretch',justifyContent:'flex-start',gap:'8px',padding:'8px',boxSizing:'border-box'});v.enter='right';sizeButtons(true);}
  reserved.right=margin+railWidth;
 }else if(arrangement==='bottombar'){
  // One full-width bar at the bottom; the footer controls become a card at the top centre.
  if(header){const v=patch(header);v.style=theme;v.anchor='bottom-left';clear(v,'right','top','height','maxWidth');Object.assign(v.css,{left:px(margin),bottom:px(margin),width:share(width-2*margin,width)+'vw',minHeight:px(row+8),padding:'4px 8px 4px 4px',display:'flex',alignItems:'center',justifyContent:'space-between',gap:px(gap),borderRadius:'18px',boxSizing:'border-box'});v.enter='up';}
  if(brand){const v=patch(brand);unplace(v);flat(v);Object.assign(v.css,{padding:'0px 16px',display:'flex',flexDirection:'column',justifyContent:'center',alignItems:'flex-start',whiteSpace:'nowrap',color:tokens.color});delete v.enter;}
  if(nav){const v=patch(nav);unplace(v);flat(v);Object.assign(v.css,{display:'flex',flexWrap:'wrap',alignItems:'center',justifyContent:'flex-end',gap:'8px',padding:'0px'});delete v.enter;sizeButtons(false);}
  reserved.bottom=margin+row+8+gap;
 }else if(arrangement==='centered'){
  // Brand centred at the top with the navigation centred under it.
  if(brand){const v=patch(brand);v.anchor='top-left';clear(v,'right','bottom');Object.assign(v.css,{left:px((width-brandWidth)/2),top:px(margin),width:px(brandWidth),height:px(row),padding:'0px 20px',display:'flex',flexDirection:'column',justifyContent:'center',alignItems:'center',textAlign:'center',whiteSpace:'nowrap',boxSizing:'border-box'});v.enter='down';}
  let navHeight=0;
  if(nav){const v=patch(nav),total=navButtons.reduce((n,e)=>n+textWidth(e)+8,16),needed=Math.min(width-2*margin,total),rows=Math.max(1,Math.ceil(total/(width-2*margin)));navHeight=rows*control+(rows-1)*8+16;
   v.anchor='top-left';clear(v,'right','bottom','height','maxWidth');Object.assign(v.css,{left:px((width-needed)/2),top:px(margin+row+8),width:px(needed),display:'flex',flexWrap:'wrap',alignItems:'center',justifyContent:'center',gap:'8px',padding:'8px',boxSizing:'border-box'});v.enter='down';sizeButtons(false);}
  reserved.top=margin+row+8+navHeight;
 }else if(arrangement==='leftdock'){
  // Brand top-left; a compact vertical dock floats at the middle of the left edge.
  placeBrand(margin,margin);
  const dockWidth=Math.min(200,Math.max(...navButtons.map(textWidth),120)+16),dockHeight=navButtons.length*(control+8)+8;
  if(nav){const v=patch(nav);v.anchor='top-left';clear(v,'right','bottom','height','maxWidth');Object.assign(v.css,{left:px(margin),top:px(Math.max(margin+row+gap,(height-dockHeight)/2)),width:px(dockWidth),display:'flex',flexDirection:'column',flexWrap:'nowrap',alignItems:'stretch',justifyContent:'center',gap:'8px',padding:'8px',borderRadius:'22px',boxSizing:'border-box'});v.enter='left';sizeButtons(false);}
  reserved.top=margin+row;reserved.left=margin+dockWidth;
 }else{
  // Corners: brand top-left and navigation top-right on one row.
  placeBrand(margin,margin);
  if(nav){const v=patch(nav),available=mobile?width-2*margin:width-3*margin-brandWidth,needed=navButtons.reduce((n,e)=>n+textWidth(e)+8,16);
   const rows=Math.max(1,Math.ceil(needed/Math.max(120,available-16))),navHeight=rows*control+(rows-1)*8+16;
   v.anchor='top-right';clear(v,'left','bottom','height','width','maxWidth');
   Object.assign(v.css,{top:px(mobile&&brand?margin+row+8:margin),right:px(margin),display:'flex',flexWrap:'wrap',alignItems:'center',justifyContent:mobile?'center':'flex-end',gap:'8px',padding:'8px',minHeight:px(row),boxSizing:'border-box'});
   if(mobile)v.css.width=px(width-2*margin);else v.css.maxWidth=share(available,width)+'vw';v.enter='down';sizeButtons(false);
   reserved.top=(mobile&&brand?margin+row+8:margin)+Math.max(row,navHeight);
  }else reserved.top=brand?margin+row:0;
 }
 // Footer controls.
 let footerReserve=reserved.bottom;
 if(footer){
  const v=patch(footer);clear(v,'left','top','right','bottom','width','height');
  if(arrangement==='dock'){
   v.anchor='top-right';Object.assign(v.css,{top:px(margin),right:px(margin),width:px(Math.min(360,width-2*margin)),display:'flex',flexDirection:'column',flexWrap:'nowrap',alignItems:'stretch',justifyContent:'flex-start',gap:'8px',padding:'16px',boxSizing:'border-box'});v.enter='down';
   reserved.right=margin+Math.min(360,width-2*margin);
  }else if(arrangement==='bottombar'){
   v.anchor='top-center';Object.assign(v.css,{top:px(margin),maxWidth:share(width-2*margin,width)+'vw',display:'flex',flexWrap:'wrap',alignItems:'center',justifyContent:'center',gap:px(gap),padding:'12px 16px',boxSizing:'border-box'});v.enter='down';
   reserved.top=margin+(footer.layout?.rect?.height||64);
  }else if(arrangement==='rail-right'){
   v.anchor='bottom-left';Object.assign(v.css,{left:px(margin),bottom:px(margin),maxWidth:share(width-reserved.right-gap-margin,width)+'vw',display:'flex',flexWrap:'wrap',alignItems:'center',justifyContent:'center',gap:px(gap),padding:'12px 16px',boxSizing:'border-box'});v.enter='up';
   footerReserve=(footer.layout?.rect?.height||64)+margin+gap;
  }else if(arrangement==='rail'||arrangement==='leftdock'){
   v.anchor='bottom-left';Object.assign(v.css,{left:px(reserved.left+gap),bottom:px(margin),maxWidth:share(width-reserved.left-gap-margin,width)+'vw',display:'flex',flexWrap:'wrap',alignItems:'center',justifyContent:'center',gap:px(gap),padding:'12px 16px',boxSizing:'border-box'});v.enter='up';
   footerReserve=(footer.layout?.rect?.height||64)+margin+gap;
  }else{
   v.anchor='bottom-center';Object.assign(v.css,{bottom:px(margin),maxWidth:share(width-2*margin,width)+'vw',display:'flex',flexWrap:'wrap',alignItems:'center',justifyContent:'center',gap:px(gap),padding:'12px 16px',boxSizing:'border-box'});v.enter='up';
   footerReserve=(footer.layout?.rect?.height||64)+margin+gap;
  }
 }
 const headerBottom=reserved.top;
 // Side panels: below the top row, beside the rail, clear of the footer card and dock.
 const panelWidth=Math.min(360,width-2*margin);
 for(const p of panels){
  const v=patch(p),wasRight=v.anchor?.endsWith('-right')||(p.layout?.right&&p.layout.right!=='auto'&&p.layout.left==='auto')||(p.layout?.rect?.x||0)>width/2;
  let side=wasRight?'right':'left',offset=margin,panelTop=Math.max(reserved.top+gap,margin);
  if(arrangement==='rail'){side='left';offset=reserved.left+gap;panelTop=margin;}
  if(arrangement==='dock'){side='left';panelTop=reserved.top+gap;}
  if(arrangement==='rail-right'){side='left';panelTop=margin;}
  if(arrangement==='leftdock'){side='right';panelTop=reserved.top+gap;}
  const maxHeight=Math.max(120,height-panelTop-Math.max(footerReserve,margin));
  v.anchor='top-'+side;clear(v,'left','right','bottom','height','top');
  Object.assign(v.css,{top:px(panelTop),[side]:px(offset),width:px(panelWidth),maxWidth:share(width-2*margin,width)+'vw',maxHeight:share(maxHeight,height)+'vh',padding:'16px',boxSizing:'border-box'});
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
 const arranged=new Set([header,brand,nav,footer,...panels,...navButtons].filter(Boolean).map(e=>e.id));
 for(const e of elements){
  const own=patches[e.id]||current[e.id];if(arranged.has(e.id)||!own?.css||!['left','right','top','bottom'].some(k=>own.css[k]!==undefined))continue;
  const v=patch(e),w=parseFloat(v.css.width)||e.layout?.rect?.width||120,h=parseFloat(v.css.height)||e.layout?.rect?.height||44;
  for(const [key,size,span] of [['left',w,width],['right',w,width],['top',h,height],['bottom',h,height]])if(v.css[key]!==undefined){const n=parseFloat(v.css[key]);if(Number.isFinite(n)&&(n<margin||n>span-size-margin))v.css[key]=px(Math.max(margin,Math.min(n,span-size-margin)));}
  if(e.created&&!nested(e)){if(v.css.top!==undefined&&parseFloat(v.css.top)<headerBottom)v.css.top=px(headerBottom+gap);v.enter=v.enter||'fade';}
 }
 return patches;
}
