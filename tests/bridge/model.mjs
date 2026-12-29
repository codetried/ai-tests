import * as THREE from '../../node_modules/three/build/three.module.js'
import {random} from './landscape.mjs'
import {rules as R} from './config.mjs'

const cube=new THREE.BoxGeometry(), round=new THREE.CylinderGeometry(1,1,1,20)
const mats=new Map()
function paint(color) {
  if(typeof color==='object') return color
  if(!mats.has(color)) mats.set(color,new THREE.MeshLambertMaterial({color,flatShading:true}))
  return mats.get(color)
}
export function group(parent,x=0,y=0,z=0) {
  const g=new THREE.Group()
  parent.add(g);g.position.set(x,y,z);return g
}
function mesh(g,shape,c,x,y,z) {
  const o=new THREE.Mesh(shape,paint(c))
  g.add(o);o.position.set(x,y,z);return o
}
export function box(g,c,x,y,z,w,h,d) {
  const o=mesh(g,cube,c,x,y,z)
  o.scale.set(w,h,d);return o
}
export function disc(g,c,x,y,z,r,d) {
  const o=mesh(g,round,c,x,y,z)
  o.scale.set(r,d,r);o.rotation.x=Math.PI/2;return o
}
function profile(g,c,points,z,depth,bevel=.035) {
  const path=new THREE.Shape(points.map(([x,y])=>new THREE.Vector2(x,y)))
  const shape=new THREE.ExtrudeGeometry(path,{depth,bevelThickness:bevel,bevelSize:bevel,bevelSegments:1})
  return mesh(g,shape,c,0,0,z-depth/2)
}

const ink='#192031', rubber='#222430', chrome='#adc4ce', ice='#fff7d1', gold='#ffad12', dark='#b85409'

export function truck(parent) {
  const g=group(parent), wheels=[], rand=random(77)
  box(g,ink,-.03,.86,0,5.87,.45,2.1)
  box(g,dark,-.1,1.14,0,5.8,.21,2.17)
  // Cab with sloped windscreen, visor, side glass and separate hood.
  profile(g,gold,[[.68,1.17],[.68,3.05],[1.99,3.05],[2.43,2.1],[2.43,1.17]],0,2.11,.065)
  profile(g,'#1b3c54',[[.82,2],[.82,2.91],[1.94,2.91],[2.37,2]],0,2.18)
  profile(g,'#468aa5',[[.97,2.18],[.97,2.81],[1.8,2.81],[2.11,2.18]],1.125,.02,.006)
  profile(g,'#97d8d9',[[1,2.2],[1,2.8],[1.54,2.8]],1.147,.015,0)
  box(g,gold,1.42,3.1,0,1.87,.16,2.38)
  box(g,ice,1.43,3.19,0,1.75,.04,2.26)
  box(g,ink,1.21,3.26,0,.37,.11,.4)
  box(g,'#ff6303',1.21,3.4,0,.23,.21,.25)
  box(g,gold,2.56,1.55,0,.91,.86,2.22)
  box(g,ink,3.03,1.54,0,.08,.77,1.52)
  for(let i=0;i<5;i++) box(g,chrome,3.08,1.26+i*.14,0,.08,.055,1.4)
  box(g,chrome,3.04,.87,0,.41,.35,2.52)
  box(g,ink,3.23,.86,0,.07,.17,1.3)
  for(const z of [-1,1]) {
    box(g,ice,3.04,1.42,z,.1,.3,.37)
    box(g,gold,2,2.48,z*1.13,.14,1.09,.1).rotation.z=.39
    box(g,ink,2.12,2.48,z*1.32,.08,.09,.46)
    box(g,ink,2.2,2.43,z*1.52,.23,.43,.12)
    box(g,ink,.98,1.86,z*1.14,.28,.08,.06)
    box(g,chrome,.48,2.27,z*.92,.17,2.14,.19)
    box(g,ink,.48,3.33,z*.92,.21,.12,.23)
    box(g,ink,.48,1.68,z*.92,.26,.88,.26)
    box(g,chrome,.23,.65,z*1.03,1,.6,.34)
    for(const x of [-.08,.54]) box(g,ink,x,.65,z*1.22,.09,.61,.05)
    box(g,'#f03827',-3.01,1,z,.13,.25,.3)
  }
  // Dump body with rolled rim, deep side ribs and a load of broken stone.
  const rock=new THREE.DodecahedronGeometry(1,0)
  for(let i=0;i<35;i++) {
    const x=rand()*3-2.8
    const o=mesh(g,rock,['#535261','#796963','#635960'][i%3],x,2.71+rand()*.32,rand()*1.35-.67)
    o.scale.set(.32+rand()*.25,.3+rand()*.24,.48);o.rotation.z=rand()*5
  }
  profile(g,'#ed7710',[[-3.29,2.85],[-2.8,1.42],[.25,1.42],[.25,2.85]],0,2.47,.07)
  box(g,gold,-1.51,2.88,0,3.91,.22,2.71)
  box(g,gold,-1.3,1.47,0,3.37,.22,2.67)
  for(let i=0;i<=4;i++) box(g,gold,-2.97+i*.77,2.15,1.31,.16,1.36,.16).rotation.z=.27
  for(let i=0;i<5;i++) box(g,ice,-2.74+i*.62,1.49,1.36,.27,.11,.03)
  for(const x of [-2.27,-1.03,R.truck.halfBase]) {
    const w=group(g,x,.605,0); wheels.push(w)
    disc(w,ink,0,0,0,.615,2.56)
    for(let i=0;i<16;i++){
      const a=i*Math.PI/8
      box(w,rubber,Math.cos(a)*.563,Math.sin(a)*.563,1.12,.11,.17,.42).rotation.z=a
    }
    disc(w,rubber,0,0,1.29,.53,.1)
    disc(w,chrome,0,0,1.35,.355,.1)
    disc(w,ink,0,0,1.41,.25,.025)
    disc(w,'#f6b937',0,0,1.44,.15,.06)
    for(let i=0;i<6;i++) disc(w,ice,.204*Math.cos(i*1.047),.204*Math.sin(i*1.047),1.46,.036,.035)
  }
  return (frame)=>{
    g.position.set(frame.x,(frame.front+frame.rear)/2,0)
    g.rotation.z=Math.atan2(frame.front-frame.rear,2*R.truck.halfBase)
    for(const w of wheels) w.rotation.z=-frame.x/.605
  }
}

export function shores(scene) {
  const rand=random(129), boulder=new THREE.DodecahedronGeometry(1,0)
  const strata=['#713e3a','#955343','#ac6648','#7c463e','#bd7550','#de935c']
  for(const side of [-1,1]) {
    const g=group(scene,side===1?R.span:0)
    g.scale.x=side
    box(g,'#774340',6,-5.7,0,12,10,7)
    for(let j=0;j<6;j++) {
      const y=-9.65+j*1.55
      for(let k=0;k<6;k++) {
        const w=1.5+rand()*2.2,h=1.5+rand()*.78
        const x=k===0?w/2-.15+rand()*.2:k*2
        const o=box(g,strata[Math.min(5,Math.floor(j*.65+rand()*2))],x,y,rand()*.6,w,h,7.6+rand())
        o.rotation.z=(rand()-.5)*.23
        o.rotation.y=(rand()-.5)*.077
      }
    }
    for(let i=0;i<48;i++) {
      const o=mesh(g,boulder,strata[1+Math.floor(rand()*5)],1.42+rand()*9,-2.16-rand()*8.2,4.1)
      o.scale.set(.5+rand()*1.1,.5+rand()*1.9,.45+rand()*.5);o.rotation.z=rand()*5
    }
    box(g,'#e5ad53',6,-.64,0,12,1,9.5)
    box(g,'#a8b443',6,-.33,0,12,.52,9.6)
    box(g,'#465064',6,-.17,0,12,.34,3.55)
    for(let i=0;i<8;i++) box(g,ice,.6+i*1.75,.012,0,1,.028,.105)
    box(g,'#384054',.28,-.43,0,.64,.97,4.22)
    for(const y of [0,-4]) {
      box(g,'#434357',.36,y-.38,4.92,1.35,1.16,.65)
      box(g,'#f8bc3d',.36,y-.37,5.28,1.26,.91,.12)
      for(let i=0;i<3;i++) box(g,ink,-.05+i*.41,y-.37,5.36,.19,.94,.045).rotation.z=-.42
    }
    for(let i=0;i<75;i++){
      const o=mesh(g,boulder,['#c9c645','#82a544','#dfb347'][i%3],.38+rand()*10,-.18,2.42+rand()*2.3)
      o.scale.set(.3+rand()*.55,.18+rand()*.24,.4)
    }
    for(let i=0;i<9;i++){
      const pine=group(g,2.35+rand()*8,-.25,-2.7-rand()*2)
      const h=2.6+rand()*4.55
      box(pine,'#5d4031',0,.22*h,0,.23,h*.45,.23)
      for(let k=0;k<3;k++){
        mesh(pine,new THREE.ConeGeometry(h*(.249-k*.037),.51*h,8),
          ['#185451','#267052','#419054'][k],0,h*(.42+.18*k),0)
      }
    }
    for(let i=0;i<25;i++){
      const o=mesh(g,boulder,['#573d43','#82554e','#996353'][i%3],rand()*9-.72,-10,2+rand()*5)
      o.scale.set(1+rand(),.5+rand(),1+rand());o.rotation.z=rand()
    }
  }
}
