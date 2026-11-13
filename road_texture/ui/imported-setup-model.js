// Validation shared by visual editing and Apply; geometry remains in source-local metres.
export function validateFloorBands(floors){
 const seen=new Set();
 for(const f of floors){
  if(!Number.isInteger(f.number)||f.number<1||f.number>200||seen.has(f.number)||!Number.isFinite(f.elevation_m)||f.elevation_m<0||!Number.isFinite(f.height_m)||f.height_m<(f.kind==='roof'?.05:.5)||f.height_m>100)throw new Error('Use unique floor numbers, non-negative elevations and heights between 0.5 and 100 m.');
  seen.add(f.number);
 }
 const roofs=floors.filter(f=>f.kind==='roof');if(roofs.length>1)throw new Error('Use one roof as the final level.');
 const ordered=floors.slice().sort((a,b)=>a.elevation_m-b.elevation_m);
 if(roofs.length&&ordered.at(-1)!==roofs[0])throw new Error('The roof must be the last level.');
 for(let i=1;i<ordered.length;i++)if(ordered[i].elevation_m<ordered[i-1].elevation_m+ordered[i-1].height_m-.001)throw new Error('Floor height bands must not overlap.');
}
export function validateUnitBoundary(p,units,id,number,footprint,G){
 if(!G.valid(p))throw new Error('Draw a simple boundary with at least three corners. Edges must not cross.');
 if(p.some(a=>Math.abs(a[0])>footprint.width_m/2+.01||Math.abs(a[1])>footprint.depth_m/2+.01))throw new Error('Keep the unit boundary inside the model footprint.');
 if(units.some(u=>u.floor===number&&u.id!==id&&G.overlap(p,u.polygon||G.rectangle(u.bounds))))throw new Error('This unit overlaps another unit on the floor.');
}
export function validateImportedSetup(floors,units,footprint,G){
 validateFloorBands(floors);
 for(const f of floors){if(f.outline&&!G.valid(f.outline))throw new Error('Use a non-crossing floor outline with at least three corners.');if(f.outline&&Number.isFinite(footprint.height_m)&&f.elevation_m+f.height_m>footprint.height_m+.05)throw new Error('The floor stack exceeds the imported building height. Adjust the level heights before applying.');}
 for(const u of units){
  if(!String(u.number).trim())throw new Error('Every unit needs a number.');
  const f=floors.find(f=>f.number===u.floor);
  if(!f||f.kind==='roof'||Math.abs(f.elevation_m-u.elevation_m)>.001||Math.abs(f.height_m-u.height_m)>.001)throw new Error('Unit floor levels must match the reviewed floor bands.');
  validateUnitBoundary(u.polygon||G.rectangle(u.bounds),units,u.id,u.floor,footprint,G);
 }
}
