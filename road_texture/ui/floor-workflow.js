import {createStorey,rectOf,setFootprint} from './building-model.js';
import {structural,setRectangleRoom} from './room-geometry.js';

// A new shell uses the envelope below, not its openings, stairs or room layout.
// Those remain available through the separate Duplicate storey command.
export function newFloorFromOutline(model,below,{height=3,freeBuild=false,draw=false}={}){
  if(!below || below.kind!=='floor' || !rectOf(below))throw new Error('Draw a floor before adding another.');
  const floor=createStorey('floor',height);
  if(freeBuild){floor.free_build=true;floor.workshop=[];}
  if(draw)return floor;
  const rect={...rectOf(below)};
  if(structural(below)&&!freeBuild){
    setRectangleRoom(floor,rect,model.defaults.wall_thickness_m);
    const source=below.rooms[0];
    if(source){floor.rooms[0].style_id=source.style_id;floor.rooms[0].materials=structuredClone(source.materials);}
  }else setFootprint(floor,rect);
  return floor;
}
