import {rules as R} from './config.mjs'

const fail = message => { throw new Error(message) }
function fields(obj, required, where) {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj) ||
      Object.keys(obj).length !== required.length || !required.every(k => Object.hasOwn(obj,k)))
    fail(where + ' must contain exactly ' + required.join(', '))
}

export function fixed({x,y}) {
  return R.anchors.some(([a,b]) => a === x && b === y)
}

export function validate(design) {
  fields(design, ['nodes','beams'], 'design')
  const {nodes,beams} = design
  for (const [array,key,max] of [[nodes,'nodes',R.maxNodes],[beams,'beams',R.maxBeams]]) {
    if (!Array.isArray(array) || array.length > max) fail(key + ' must be an array of at most ' + max)
  }
  for (const [i,n] of nodes.entries()) {
    const where = 'node ' + i
    fields(n,['x','y'],where)
    const {x,y} = n
    if (![x,y].every(Number.isFinite)) fail(where + ' requires finite numbers')
    if (x<0 || x>R.span || y<R.minY || y>R.maxY) fail(where + ' out of bounds')
    if ((x===0 || x===R.span) && !fixed(n)) fail(where + ' on cliff must be an anchor')
    for(let j=0;j<i;j++)
      if(Math.hypot(nodes[j].x-x,nodes[j].y-y) < R.minSpacing) fail(where + ' too close to node ' + j)
  }
  const pairs = new Set()
  let cost = 0
  for (const [i,bm] of beams.entries()) {
    const where = 'beam ' + i
    fields(bm,['a','b','material'],where)
    const {a,b,material} = bm
    if (![a,b].every(v => Number.isInteger(v) && v>=0 && v<nodes.length)) fail(where + ' invalid node index')
    if (a===b) fail(where + ' self-loop')
    const key = Math.min(a,b) + '/' + Math.max(a,b)
    if (pairs.has(key)) fail(where + ' duplicate pair')
    pairs.add(key)
    if (typeof material !== 'string' || !Object.hasOwn(R.materials,material)) fail(where + ' unknown material')
    const p=nodes[a], q=nodes[b]
    if (material==='road' && (p.y!==0 || q.y!==0)) fail(where + ' road must be at y=0')
    const length = Math.hypot(p.x-q.x,p.y-q.y)
    if (length>R.maxLength) fail(where + ' exceeds maximum length of ' + R.maxLength)
    cost += Math.round(length*R.materials[material].price*100)
  }
  if(cost>R.budget*100) fail('over budget: ' + cost/100 + ' > ' + R.budget)
  return {cost:cost/100}
}
