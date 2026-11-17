import {createBuilding,createStorey,setFootprint,rectOf} from './building-model.js';
import {setRectangleRoom} from './room-geometry.js';
import {createOpening,addOpening} from './opening-model.js';
import {setRoof} from './roof-model.js';
import {applyStyle} from './style-model.js';

// Original starter content, built through the same geometry contracts as manual editing.
export function createStarterHouse(name='Starter house'){
  const model=createBuilding(name,'starter-house');
  for(let i=0;i<2;i++){
    const floor=createStorey('floor',i===0?3.2:3);
    setRectangleRoom(floor,{x:0,z:0,w:10,l:8},model.defaults.wall_thickness_m);
    applyStyle(floor,'stone-studio');
    if(i===0)addOpening(floor,createOpening('door',floor.walls[0].id,4.4));
    for(const index of [1,2,3])addOpening(floor,createOpening('window',floor.walls[index].id,2));
    if(i===1)addOpening(floor,createOpening('window',floor.walls[0].id,4.3));
    model.storeys.push(floor);
  }
  const roof=createStorey('roof',1);setFootprint(roof,rectOf(model.storeys[1]));setRoof(roof,{type:'gable'});model.storeys.push(roof);
  return model;
}
