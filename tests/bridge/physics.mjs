import {rules as R} from './config.mjs'
import {fixed, validate} from './validate.mjs'

const dt=1/R.hz, T=R.truck
const distance=(p,q)=>Math.sqrt((p.x-q.x)**2+(p.y-q.y)**2)

// A pin-jointed axial spring network with lumped mass. All forces in a
// step see the same positions and velocities, including on fracture.
function structure(design) {
  const nodes=design.nodes.map(n=>({...n,m:R.jointMass,vx:0,vy:0,fx:0,fy:0}))
  const beams=design.beams.map(({a,b,material},i)=>{
    const p=nodes[a], q=nodes[b], length=distance(p,q)
    const mat=R.materials[material]
    p.m+=mat.mass*length/2
    q.m+=mat.mass*length/2
    return {p,q,i,length,mat,k:mat.EA/length,road:material==='road',stress:0,broken:false}
  })
  for(const n of nodes) n.inv=fixed(n)?0:1/n.m
  return {nodes,beams,roads:beams.filter(b=>b.road)}
}

function stepBridge(s,step,events) {
  for(const n of s.nodes) {
    n.fx=0
    n.fy=-R.gravity*n.m
  }
  for(const b of s.beams) {
    if(b.broken) continue
    const {p,q,mat,k}=b
    const d=distance(p,q)
    const ux=(q.x-p.x)/(d||1), uy=(q.y-p.y)/(d||1)
    const elastic=k*(d-b.length)
    const cable=mat.compression===0
    if(cable && elastic<=0) { b.stress=0; continue }
    b.stress=elastic===0?0:Math.abs(elastic)/(elastic>0?mat.tension:mat.compression)
    if(b.stress>=1) {
      b.broken=true
      events.push({step,beam:b.i,mode:elastic>0?'tension':'compression',
        x:(p.x+q.x)/2,y:(p.y+q.y)/2,vx:(p.vx+q.vx)/2,vy:(p.vy+q.vy)/2,
        angle:Math.atan2(q.y-p.y,q.x-p.x),length:d})
      continue
    }
    const rate=(q.vx-p.vx)*ux+(q.vy-p.vy)*uy
    // Limit damping by the mass contributed by this member, so even
    // a heavily connected short joint cannot be overdamped numerically.
    const drag=Math.min(k*R.dampingTime,0.12*mat.mass*b.length/dt)
    const f=Math.max(cable?0:-Infinity,elastic+rate*drag)
    p.fx+=ux*f; p.fy+=uy*f
    q.fx-=ux*f; q.fy-=uy*f
  }
  for(const n of s.nodes) {
    if(!n.inv) continue
    const drag=n.y<R.water?0.997:0.99997
    n.vx=(n.vx+dt*n.fx*n.inv)*drag
    n.vy=(n.vy+dt*n.fy*n.inv)*drag
  }
}

// Vertical, unilateral, inelastic contact. The road receives the equal
// and opposite impulse, distributed using the two linear shape functions.
function contact(w,x,s,invMass,speed) {
  w.v-=R.gravity*dt
  w.grounded=false
  if(x<=0 || x>=R.span) {
    if(w.y>=-0.04 && w.y+w.v*dt<=0) {
      w.y=0; w.v=0; w.grounded=true
    }
  } else {
    let best=null, h=-Infinity, t=0
    for(const b of s.roads) {
      if(b.broken) continue
      const {p,q}=b, dx=q.x-p.x
      if(Math.abs(dx)<0.01) continue
      const u=(x-p.x)/dx
      if(u<0 || u>1) continue
      const y=p.y+u*(q.y-p.y)
      if(y>h && y<=w.y+0.04) {h=y; best=b; t=u}
    }
    if(best && w.y<h+0.025) {
      const {p,q}=best, a=1-t
      const slope=(q.y-p.y)/(q.x-p.x)
      const velocity=a*p.vy+t*q.vy+slope*(speed-a*p.vx-t*q.vx)
      const closing=velocity-w.v+Math.min(0.5,(h-w.y)*0.15/dt)
      if(closing>0 && Math.abs(slope)<0.65) {
        const impulse=closing/(invMass+a*a*p.inv+t*t*q.inv)
        w.v+=impulse*invMass
        p.vy-=a*impulse*p.inv; q.vy-=t*impulse*q.inv
        w.grounded=true
      }
    }
  }
  if(w.y<R.water) w.v*=0.998
  w.y+=dt*w.v
}

export function simulate(design,tonnes,{capture=false}={}) {
  validate(design)
  if(!Number.isFinite(tonnes) || tonnes<=0 || !Number.isFinite(tonnes*1000)) throw Error('load must be positive finite tonnes')
  const s=structure(design), events=[], frames=[]
  const mass=tonnes*1000
  const rear={y:0,v:0,grounded:true}, front={...rear}
  let x=T.start, speed=T.initialSpeed, crossed=false, fallen=false, splash=null
  for(let step=0;step<=R.hz*R.seconds;step++) {
    if(capture && step%(R.hz/R.fps)===0) {
      const energy=s.nodes.reduce((sum,n)=>sum+n.m*(0.5*(n.vx**2+n.vy**2)+R.gravity*n.y),0)
        +s.beams.reduce((sum,b)=>sum+(b.broken?0:0.5*b.k*(b.mat.compression?
          distance(b.p,b.q)-b.length:Math.max(0,distance(b.p,b.q)-b.length))**2),0)
      frames.push({x,rear:rear.y,front:front.y,energy,
        nodes:s.nodes.map(n=>[n.x,n.y]),stress:s.beams.map(b=>b.broken?null:b.stress)})
    }
    if(step===R.hz*R.seconds) break
    stepBridge(s,step,events)
    if(!fallen && (rear.grounded || front.grounded)) speed=Math.min(T.maxSpeed,speed+T.force/mass*dt)
    if(splash) speed*=0.998
    contact(rear,x-T.halfBase,s,2/mass,speed)
    contact(front,x+T.halfBase,s,2/mass,speed)
    x+=speed*dt
    for(const n of s.nodes) { n.x+=n.vx*dt; n.y+=n.vy*dt }
    if(Math.min(rear.y,front.y)<-1) fallen=true
    if(!splash && Math.min(rear.y,front.y)<=R.water) splash={x,step:step+1}
    if(!fallen && x-T.halfBase>=R.span && front.grounded && rear.grounded) crossed=true
    if(!capture && (crossed || fallen)) break
  }
  return {crossed,events,frames,splash}
}

export function score(design,onLoad) {
  const {cost}=validate(design)
  let heaviestTonnes=0
  const runs=[]
  for(let load=R.firstTonnes; ;load+=R.stepTonnes) {
    const {crossed,events}=simulate(design,load)
    const first=events[0]
    const firstBreak=first?{beam:first.beam,step:first.step,mode:first.mode}:null
    runs.push({tonnes:load,crossed,firstBreak})
    onLoad?.(runs.length,load)
    if(!crossed) return {heaviestTonnes,cost,firstBreak,runs}
    heaviestTonnes=load
  }
}
