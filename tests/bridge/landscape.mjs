// Paint the distant layers once. Texture, silhouettes and water all use
// a local sequence, independent of how often the movie seeks or loops.
export function random(seed) {
  return ()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
}

export function landscape() {
  const bg=document.createElement('canvas')
  bg.width=1280; bg.height=2080
  const c=bg.getContext('2d'), rand=random(344)
  const poly=(fill,...pts)=>{
    c.fillStyle=fill; c.beginPath()
    for(let i=0;i<pts.length;i+=2) c.lineTo(pts[i],pts[i+1])
    c.closePath(); c.fill()
  }
  function grad(y,end,...colors) {
    const g=c.createLinearGradient(0,y,0,end)
    colors.forEach((v,i)=>g.addColorStop(i/(colors.length-1),v))
    return g
  }
  const sea=1110
  c.fillStyle=grad(0,930,'#51b7dc','#9be1ee','#ffedc5','#fff1c8')
  c.fillRect(0,0,1280,sea)
  const sun=c.createRadialGradient(950,425,65,950,425,480)
  sun.addColorStop(0,'#fffada');sun.addColorStop(0.25,'#ffecae90');sun.addColorStop(1,'#ffda9800')
  c.fillStyle=sun;c.fillRect(0,0,1280,1000)
  c.beginPath();c.arc(950,425,75,0,2*Math.PI);c.fillStyle='#fffde5';c.fill()
  // Wind-swept banks of cumulus.
  for(const [x,y,w] of [[15,250,375],[290,306,206],[1000,201,450],[60,505,280],[925,489,375],[475,560,290],[815,282,93]]) {
    c.fillStyle=grad(y-w*0.25,y,'#ffffff','#fff6db93')
    c.beginPath()
    for(let i=0;i<17;i++) {
      const t=i/16, r=w*(0.035+Math.sin(t*Math.PI)*(0.03+rand()*0.16))
      c.moveTo(x+w*t+r,y);c.ellipse(x+w*t,y,r*1.35,r,0,Math.PI,Math.PI*2)
    }
    c.fill()
    poly('#fffbdfac',x-25,y+7,x+w*0.88,y+7,x+w*0.7,y+11,x+20,y+10)
  }
  function mountain(x,y,w,h,light,dark,snow) {
    const foot=y+h
    poly(light,x-w,foot,x-.55*w,y+.49*h,x-.42*w,y+.4*h,x-.36*w,y+.41*h,x,y,
      x+.23*w,y+.32*h,x+.3*w,y+.34*h,x+.6*w,y+.72*h,x+w,foot)
    poly(dark,x,y,x-.1*w,y+.43*h,x+.08*w,y+.72*h,x-.26*w,y+.55*h,x-w,foot,
      x-.55*w,y+.49*h,x-.42*w,y+.4*h,x-.36*w,y+.41*h)
    poly(dark,x+.23*w,y+.32*h,x+.3*w,y+.34*h,x+.67*w,foot,x+.29*w,y+.58*h)
    if(snow) {
      poly('#fff6de',x,y,x+.23*w,y+.32*h,x+.08*w,y+.2*h,x+.12*w,y+.37*h,
        x-.045*w,y+.22*h,x-.14*w,y+.39*h,x-.12*w,y+.25*h,x-.29*w,y+.33*h)
      poly('#d5e5e5',x,y,x-.045*w,y+.22*h,x-.14*w,y+.39*h,x-.12*w,y+.25*h,x-.29*w,y+.33*h)
    }
  }
  mountain(700,675,380,280,'#f1d7bc','#dbccbd',false)
  mountain(1160,533,410,391,'#edc9a5','#c6bdba',true)
  mountain(180,515,470,423,'#c7c9c4','#a6b8bf',true)
  mountain(359,590,394,366,'#e0cfc2','#aebfc2',true)
  mountain(864,638,378,320,'#e1cfc3','#b2bfc0',true)
  for(const [base,amp,phase,color,shade,trees] of [
    [799,65,2,'#90b4b8','#d0d5c3',0],[887,67,0.3,'#6296a1','#b2ccbc',13],
    [978,72,2.1,'#538f96','#a2c6bc',21],[1074,57,0.4,'#367981','#7abab1',26]]) {
    const fill=grad(base-amp-20,base+amp,color,shade)
    const points=[]
    for(let x=0;x<=1280;x+=4) {
      const y=base+Math.cos((x-640)/206+phase-1.1)*amp+Math.sin(x/70+phase*5)*17
        -Math.abs(640-x)*0.13+rand()*6
      points.push(x,y)
      const h=trees*(0.16+rand())
      if(trees)poly(fill,x-h*.25,y+10,x,y-h,x+h*.25,y+10)
    }
    poly(fill,...points,1280,sea,0,sea)
  }
  for(const [x,y,s] of [[647,594,11],[695,575,17],[735,607,8],[255,429,18],[302,407,10]]) {
    c.beginPath(); c.moveTo(x-s,y-6)
    c.quadraticCurveTo(x-3,y-5,x,y);c.quadraticCurveTo(x+4,y-8,x+s,y-8)
    c.lineWidth=2.6;c.strokeStyle='#465965';c.stroke()
  }
  c.fillStyle=grad(sea,2010,'#9bdfcb','#23babc','#098aa8','#08638a','#083d61')
  c.fillRect(0,sea,1280,990)
  // Reflected coastline, broken up by small horizontal waves.
  c.globalAlpha=0.28
  for(let i=0;i<330;i+=3) c.drawImage(bg,0,sea-i-4,1280,4,rand()*26-13,sea+i,1280,3)
  c.globalAlpha=1
  for(let i=0;i<1700;i++) {
    const x=rand()*1280, y=sea+rand()*970
    const width=3+rand()**3*(40+(y-sea)*0.09)
    const bright=Math.abs(x-940)<rand()*160
    c.fillStyle=bright?'#fff5b890':rand()<0.5?'#bcfff83a':'#00587621'
    c.fillRect(x,y,width,1+rand()*3)
  }
  return bg
}
