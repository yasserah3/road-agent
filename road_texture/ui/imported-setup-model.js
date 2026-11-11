// Validation shared by visual editing and Apply; geometry remains in source-local metres.
export function validateFloorBands(floors){
 const seen=new Set();
 for(const f of floors){
  if(!Number.isInteger(f.number)||f.number<1||f.number>200||seen.has(f.number)||!Number.isFinite(f.elevation_m)||f.elevation_m<0||!Number.isFinite(f.height_m)||f.height_m<.5||f.height_m>100)throw new Error('Use unique floor numbers, non-negative elevations and heights between 0.5 and 100 m.');
  seen.add(f.number);
 }
 const ordered=floors.slice().sort((a,b)=>a.elevation_m-b.elevation_m);
 for(let i=1;i<ordered.length;i++)if(ordered[i].elevation_m<ordered[i-1].elevation_m+ordered[i-1].height_m-.001)throw new Error('Floor height bands must not overlap.');
}
export function validateUnitBoundary(p,units,id,number,footprint,G){
 if(!G.valid(p))throw new Error('Draw a simple boundary with at least three corners. Edges must not cross.');
 if(p.some(a=>Math.abs(a[0])>footprint.width_m/2+.01||Math.abs(a[1])>footprint.depth_m/2+.01))throw new Error('Keep the unit boundary inside the model footprint.');
 if(units.some(u=>u.floor===number&&u.id!==id&&G.overlap(p,u.polygon||G.rectangle(u.bounds))))throw new Error('This unit overlaps another unit on the floor.');
}
export function validateImportedSetup(floors,units,footprint,G){
 validateFloorBands(floors);
 if(!units.length)throw new Error('Draw at least one unit.');
 if(floors.some(f=>!units.some(u=>u.floor===f.number)))throw new Error('Define at least one unit on every floor, or delete unused floor suggestions.');
 for(const u of units){
  if(!String(u.number).trim())throw new Error('Every unit needs a number.');
  const f=floors.find(f=>f.number===u.floor);
  if(!f||Math.abs(f.elevation_m-u.elevation_m)>.001||Math.abs(f.height_m-u.height_m)>.001)throw new Error('Unit floor levels must match the reviewed floor bands.');
  validateUnitBoundary(u.polygon||G.rectangle(u.bounds),units,u.id,u.floor,footprint,G);
 }
}
