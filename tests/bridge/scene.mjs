import * as THREE from '../../node_modules/three/build/three.module.js'
import {landscape,random} from './landscape.mjs'
import {box,disc,group,shores,truck} from './model.mjs'
import {simulate} from './physics.mjs'
import {rules as R} from './config.mjs'

const W=1080,H=1920,ink='#233146'
const clamp=(a,b,c)=>Math.min(c,Math.max(a,b))
const green=new THREE.Color('#14d76b'), yellow=new THREE.Color('#ffdd18'), red=new THREE.Color('#fa2117')
function bridge(scene,design) {
  const members=design.beams.map(({material,a,b})=>{
    const g=group(scene)
    const color=new THREE.MeshLambertMaterial()
    const road=material==='road'
    const z=design.nodes[a].y>0 || design.nodes[b].y>0?-1.7:1.75
    if(road) {
      box(g,'#384054',0,-.18,0,1,.36,3.54)
      box(g,'#686d76',0,-.02,0,1,.065,3.53)
      for(const x of [-.25,.25]) box(g,'#fffada',x,.029,0,.26,.02,.1)
      box(g,ink,0,-.3,1.79,1,.64,.27)
      box(g,color,0,-.28,1.96,1,.4,.14)
      box(g,color,0,-.16,-1.78,1,.27,.12)
    } else {
      const w={steel:.5,wood:.43,cable:.18}[material]
      box(g,ink,0,0,z,1,w+.105,.32)
      box(g,color,0,0,z+.19,1,w,.2)
      if(material==='steel')
        for(const y of [-.19,.19]) box(g,color,0,y,z+.27,1,.075,.13)
    }
    return {g,color,a,b}
  })
  const pins=design.nodes.map(n=>{
    const g=group(scene,0,0,n.y>0?-1.27:2.16)
    disc(g,ink,0,0,0,.33,.13)
    disc(g,'#94afbb',0,0,.08,.2,.08)
    disc(g,'#384358',0,0,.14,.103,.08)
    return g
  })
  return f=>{
    members.forEach(({g,color,a,b},i)=>{
      const [x,y]=f.nodes[a], [X,Y]=f.nodes[b], s=f.stress[i]
      g.visible=s!==null
      g.position.set((x+X)/2,(y+Y)/2,0)
      g.scale.x=Math.hypot(X-x,Y-y)
      g.rotation.z=Math.atan2(Y-y,X-x)
      if(s<.55)color.color.copy(green).lerp(yellow,(s/.55)**1.5)
      else color.color.copy(yellow).lerp(red,clamp(0,(s-.55)/.4,1))
    })
    pins.forEach((g,i)=>{g.position.x=f.nodes[i][0];g.position.y=f.nodes[i][1]})
  }
}

function debris(scene,events) {
  return events.flatMap((e,i)=>[-1,1].map(side=>{
    const part=group(scene)
    box(part,ink,0,0,0,e.length*.46,.42,.3)
    box(part,'#fa3817',0,0,.18,e.length*.46,.29,.12)
    return time=>{
      const t=time-e.step/R.hz
      part.visible=t>0 && t<2.1
      const d=side*e.length*.25
      part.position.set(e.x+d*Math.cos(e.angle)+(e.vx+side*1.1)*t,
        e.y+d*Math.sin(e.angle)+(e.vy+.6)*t-4.905*t*t,1.84)
      part.rotation.z=e.angle+side*t*(2+i%4)
    }
  }))
}

function label(c,tonnes) {
  c.save()
  const text=tonnes+' t'
  c.font='900 96px Arial, sans-serif'
  const w=Math.max(254,c.measureText(text).width+86)
  c.beginPath(); c.roundRect(540-w/2,305,w,140,38)
  c.fillStyle='#132838';c.shadowColor='#22485855';c.shadowBlur=22;c.shadowOffsetY=10;c.fill()
  c.shadowColor='transparent'
  c.strokeStyle='#ffcb54';c.lineWidth=7;c.stroke()
  c.fillStyle='#fffbea';c.textAlign='center';c.fillText(text,540,409,900)
  c.restore()
}

function effects(ctx,run,time,point) {
  function spray(t,x,y,count,water,seed) {
    if(t<0 || t>2) return
    const rng=random(seed)
    for(let i=0;i<count;i++) {
      const life=(water?.75:.35)+rng()*(water?.98:.56)
      const u=t/life, dx=rng()*2-1
      const size=(water?3:4)+rng()*(water?14:12)
      const h=rng()*(water?220:90)
      if(u>=1) continue
      ctx.globalAlpha=(1-u)*(water?1:.63)
      ctx.fillStyle=water?['#ffffff','#c2fffb','#6ee6e8'][i%3]:['#fff2bf','#bc895d','#ffcc67'][i%3]
      ctx.beginPath()
      ctx.ellipse(x+dx*(water?280:110)*u,y-h*(water?4*u*(1-u):u)+30*u*u,
        size*(water?1-u:.45+u),size*(water?1.8-u:.5+u),dx*.68,0,2*Math.PI)
      ctx.fill()
    }
    ctx.globalAlpha=1
  }
  for(const e of run.events) {
    const [x,y]=point(e.x,e.y,2)
    spray(time-e.step/R.hz,x,y,32,false,e.step)
  }
  if(run.splash) {
    const [x,y]=point(run.splash.x,R.water,1)
    const t=time-run.splash.step/R.hz
    if(t>=0) {
      for(let j=0;j<4;j++) {
        const a=t-.21*j
        if(a<=0||a>3.5) continue
        ctx.globalAlpha=(1-a/3.5)*.8
        ctx.strokeStyle='#e2ffff';ctx.lineWidth=7/(1+a)
        ctx.beginPath();ctx.ellipse(x,y,55+126*a,7+16*a,0,0,Math.PI*2);ctx.stroke()
      }
      ctx.globalAlpha=1
      spray(t,x,y,275,true,29)
      spray(t-.17,x+40,y+6,150,true,72)
    }
  }
}

export async function start() {
  const params=new URLSearchParams(location.search)
  const name=params.get('design')??'timber', load=Number(params.get('load')??10)
  if (!/^[a-z0-9][a-z0-9-]*$/.test(name)) throw Error('Invalid design')
  const path=['timber','steel'].includes(name)?'./designs/'+name+'.json':'./entries/'+name+'/bridge.json'
  const response=await fetch(path)
  if(!response.ok) throw Error('Cannot open design '+name)
  const design=await response.json()
  const run=simulate(design,load,{capture:true})
  const canvas=document.querySelector('#film')
  const ctx=canvas.getContext('2d',{alpha:false})
  const renderer=new THREE.WebGLRenderer({antialias:true,alpha:true,preserveDrawingBuffer:true})
  renderer.setSize(W,H)
  renderer.clippingPlanes=[new THREE.Plane(new THREE.Vector3(0,1,0),-R.water)]
  const scene=new THREE.Scene(), width=35.4, height=width*H/W
  const camera=new THREE.OrthographicCamera(-width/2,width/2,height/2,-height/2,.1,220)
  scene.add(new THREE.HemisphereLight('#fff8e6','#b0c5eb',1.87))
  const sun=new THREE.DirectionalLight('#fff0cc',2.45)
  sun.position.set(6,9,5);scene.add(sun)
  const bg=landscape(), move=truck(scene), change=bridge(scene,design)
  const shards=debris(scene,run.events)
  shores(scene)
  const point=(x,y,z)=>{
    const v=new THREE.Vector3(x,y,z).project(camera)
    return [(v.x+1)*W/2,(1-v.y)*H/2]
  }
  function draw(index) {
    if(!Number.isInteger(index)||index<0||index>=run.frames.length)throw Error('Frame must be an integer from 0 to '+(run.frames.length-1))
    const f=run.frames[index], t=index/R.fps
    const dx=clamp(-2.8,(f.x-12)*.18,2.8),dy=clamp(-1.85,(f.rear+f.front)*.093,0)
    camera.position.set(12+dx+15,-1.6+dy+14,95)
    camera.lookAt(12+dx,-1.6+dy,0)
    move(f);change(f)
    for(const shard of shards)shard(t)
    renderer.render(scene,camera)
    ctx.drawImage(bg,Math.round(-100-dx*6),Math.round(-80+dy*12))
    // Project each surviving member onto the water independently.
    ctx.save()
    ctx.lineCap='round'
    for(const [i,b] of design.beams.entries()) {
      if(f.stress[i]===null) continue
      const [a,h]=f.nodes[b.a], [end,k]=f.nodes[b.b]
      if(Math.max(h,k)<R.water)continue
      ctx.lineWidth=b.material==='road'?27:10
      ctx.strokeStyle='#00566c1c'
      ctx.beginPath()
      ctx.moveTo(...point(a,R.water,-h*.7))
      ctx.lineTo(...point(end,R.water,-k*.7))
      ctx.stroke()
    }
    const rng=random(847)
    for(let i=0;i<122;i++) {
      const [x,y]=point(i%2?R.span:0,R.water,0)
      const phase=t*(1+rng())+i
      ctx.fillStyle='rgba(185,255,242,'+(.34+.23*Math.sin(phase))+')'
      ctx.fillRect(x+((i%2?1:-1)*rng()*220)-25+Math.cos(phase)*5,y+24+rng()*32,8+rng()*37,3)
    }
    ctx.restore()
    ctx.drawImage(renderer.domElement,0,0)
    effects(ctx,run,t,point)
    label(ctx,load)
  }
  window.draw=draw
  if(params.has('frame')) draw(Number(params.get('frame')))
  else {
    const start=performance.now()
    const animate=now=>{
      draw(Math.floor(Math.max(0,now-start)*R.fps/1000)%(R.seconds*R.fps))
      requestAnimationFrame(animate)
    }
    animate(start)
  }
}
