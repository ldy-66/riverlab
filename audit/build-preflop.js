// Rebuild the browser's numeric reference without running any upstream code.
// Pass a local copy of the pinned JSON, or omit the argument to fetch it.
import {createHash} from 'node:crypto'
import {readFileSync,writeFileSync} from 'node:fs'
import assert from 'node:assert/strict'
const revision='1a5b8bc75efbc004779bc3af0e44186a972b4d79'
const url='https://raw.githubusercontent.com/alfredzimmer/gto-lab/'+revision+'/solver/poker_solver/preflop/preflop_6max.json'
const bytes=process.argv[2]?readFileSync(process.argv[2]):Buffer.from(await (await fetch(url)).arrayBuffer())
assert.equal(createHash('sha256').update(bytes).digest('hex'),'80dfae138fb85fbd046edcac0603a0526b6dbb1cb86280ab48ac0a66ac88cb7c')
const {nodes,config,classes,iterations}=JSON.parse(bytes)
assert.equal(config.stack,100)
assert.equal(new Set(classes).size,169)
const lines=[
  '// Generated with node audit/build-preflop.js. See GTO-LAB-LICENSE.txt (MIT).',
  '// Numeric strategy and action values from '+url,
  'export const source='+JSON.stringify({revision,iterations,stack:config.stack,fourBet:config.fourbet}),
  'export const classes='+JSON.stringify(classes),
  'export const lines={'
]
let count=0
for(const n of nodes) {
  const prior=n.path.split(' ').filter(s=>s&&!s.endsWith(':f'))
  if(prior.length>1||prior.some(s=>!s.includes(':r'))) continue
  assert.ok(n.trained&&!n.rare)
  const key=prior.length?prior[0].split(':')[0]+'-'+n.position:n.position
  const raise=n.actions.length-1
  assert.deepEqual(n.actions.slice(0,-1),prior.length?['f','c']:['f'])
  assert.ok(n.actions[raise].startsWith('r'))
  lines.push('  '+JSON.stringify(key)+':{target:'+Math.round(+n.actions[raise].slice(1)*100)+',')
  for(let i=1;i<=raise;i++) {
    const action=i===raise?'raise':'call'
    // Source EV includes posted blinds. Use folding at this node as zero.
    const relative=n.ev[i].map((x,j)=>Math.round((x-n.ev[0][j])*10000))
    lines.push('    '+action+':'+JSON.stringify(n.strategy[i])+',')
    lines.push('    '+action+'EV:'+JSON.stringify(relative)+',')
  }
  lines.push('  },')
  count++
}
assert.equal(count,20)
writeFileSync(new URL('../preflop-data.js',import.meta.url),lines.join('\n')+'\n}\n')
