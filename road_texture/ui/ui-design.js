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
export function enhanceUI(elements,current,theme,{width=1440,height=900,motion='subtle',replaceMotion=true,updateLayout=true}={}){
 if(!UI_THEMES[theme]||!UI_MOTIONS.includes(motion))throw new Error('Choose a supported style and motion.');
 const byId=new Map(elements.map(e=>[e.id,e])),patches={};
 const nav=elements.find(e=>e.tag==='nav'),navButtons=elements.filter(e=>e.kind==='button'&&e.layout?.parent===nav?.id),rowWidth=Math.max(100,width-52),rows=Math.max(1,Math.ceil((navButtons.reduce((n,e)=>n+Math.max(64,e.layout?.rect?.width||96)+8,0)||576)/rowWidth));
 const mobilePanelTop=88+16+rows*40+Math.max(0,rows-1)*8+16;

 const insidePanel=e=>{let parent=byId.get(e.layout?.parent);for(let i=0;parent&&i<50;i++,parent=byId.get(parent.layout?.parent))if(['aside','section','nav','footer'].includes(parent.tag))return true;return false;};
 for(const e of elements){
  const v={...current[e.id],id:e.id,kind:e.kind,css:{...current[e.id]?.css}},rect=e.layout?.rect||{},nested=insidePanel(e);
  const clickable=(['button','tab','slider'].includes(e.kind)&&e.tag!=='nav')||e.tag==='a',textual=e.kind==='label'||/^h[123]$/.test(e.tag),formControl=['input','select','textarea'].includes(e.tag),container=['nav','aside','footer','section'].includes(e.tag),brand=String(e.classes||'').split(' ').includes('brand')||(e.tag==='div'&&e.section==='Header');
  if(!clickable&&!container&&!brand&&!textual&&!formControl)continue;
  if(textual)v.css.color=UI_THEMES[theme].color;
  if(container||brand||clickable||formControl){v.style=theme;delete v.style_source;for(const key of ['background','color','borderColor'])delete v.css[key];}
  if(clickable){v.motion=motion;v.replace_motion=replaceMotion;}
  if(!updateLayout){patches[e.id]=v;continue;}
  if(textual)v.css.fontSize='14px';
  if(container||brand||clickable||formControl){v.style=theme;delete v.style_source;Object.assign(v.css,{borderRadius:clickable?'10px':'16px',fontSize:'14px',boxSizing:'border-box'});}
  if(clickable){Object.assign(v.css,{minHeight:'40px',padding:'10px',fontWeight:'600'});if(e.tag==='button'||e.tag==='a'){const text=String(v.text??e.displayText??e.label??''),icon=text.length<=2;Object.assign(v.css,{height:'40px',width:Math.max(icon?40:64,Math.min(width-72,280,text.length*7+24))+'px'});}v.motion=motion;v.replace_motion=replaceMotion;}
  if(/^h[123]$/.test(e.tag))Object.assign(v.css,{fontSize:(e.tag==='h1'?22:e.tag==='h2'?18:15)+'px',fontWeight:'700'});
  if(!nested&&(e.tag==='nav'||e.tag==='footer'||e.tag==='aside'||brand)){
   for(const k of ['left','top','right','bottom','height'])delete v.css[k];
   if(e.tag==='nav'){v.anchor='top-right';Object.assign(v.css,{top:width<700?'88px':'18px',right:'18px',width:Math.max(100,Math.min(width-36,width<700?width-36:720))+'px',maxWidth:'94vw',display:'flex',flexWrap:'wrap',alignItems:'center',justifyContent:'flex-end',gap:'8px',padding:'8px'});}
   else if(e.tag==='footer'){v.anchor='bottom-center';Object.assign(v.css,{bottom:'18px',width:Math.max(100,Math.min(860,width-36))+'px',maxWidth:'94vw',padding:'12px',gap:'12px',display:'flex',flexWrap:'wrap',alignItems:'center',justifyContent:'center'});}
   else if(brand){v.anchor='top-left';Object.assign(v.css,{left:'18px',top:'18px',padding:'14px'});}
   else if(e.tag==='aside'){v.anchor=v.anchor?.endsWith('-right')||(e.layout?.right&&e.layout.right!=='auto'&&e.layout.left==='auto')||rect.x>width/2?'top-right':'top-left';Object.assign(v.css,{top:width<700?mobilePanelTop+'px':'96px',width:Math.max(100,Math.min(340,width-36))+'px',maxWidth:'94vw',maxHeight:Math.max(120,height-(width<700?mobilePanelTop+180:210))+'px',padding:'16px'});}
  }
  // Keep existing positioning of custom controls and nested content unless a
  // semantic container above provides a predictable, responsive layout.
  patches[e.id]=v;
 }
 return patches;
}
