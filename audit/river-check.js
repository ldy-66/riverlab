// Offline measurement, independent of the solver's rank sweep.
// Compare both players' best responses against linear-average strategies.
// Only applies to the restricted heads-up zero-sum river tree in river.js.
import {deck,face} from '../poker.js'
import {candidateSizes,ranges} from '../engine.js'
import {riverGame} from '../river.js'
import assert from 'node:assert/strict'

function audit(v,first,iterations) {
  const {rows,hero,own,others:[other]}=ranges(v)
  const sizes=candidateSizes(v)
  const pot=v.pot+v.cost, d=v.cost/pot, x=sizes.map(s=>(s-v.current)/pot)
  const delayed=first&&!v.cost, y=Math.min(.75,(v.max-v.current)/pot)
  const vec=()=>new Float64Array(rows.length)
  const root=[vec(),vec(),...sizes.map(vec)], calls=sizes.map(vec), probe=vec(), caught=vec()
  const normalizer=iterations*(iterations+1)/2
  riverGame(rows,hero,own,other,v,sizes,first,iterations,(t,p,branches,bet,catchBet)=>{
    const w=t/normalizer
    for(let i=0;i<rows.length;i++) {
      for(let j=0;j<p.length;j++) root[j][i]+=p[j][i]*w
      for(let k=0;k<x.length;k++) calls[k][i]+=branches[k].defend.p[i]*w
      if(delayed) {
        probe[i]+=bet[i]*w
        // Weight the second action by our own probability of reaching it.
        caught[i]+=p[1][i]*catchBet[i]*w
      }
    }
  })
  // For each opponent combination, minimize A's utility for each line
  // independently, without seeing which compatible cards A actually holds.
  const check=vec(), bet=vec(), foldB=x.map(vec), callB=x.map(vec)
  let upper=0,lower=0,mass=0
  for(let i=0;i<rows.length;i++) {
    const a=rows[i], bets=x.map(()=>0)
    let pass=0,catchGain=0
    for(let j=0;j<rows.length;j++) {
      const b=rows[j]
      if(a.a===b.a||a.a===b.b||a.b===b.a||a.b===b.b) continue
      const w=own[i]*other[j], share=(1+Math.sign(a.value-b.value))/2
      mass+=w
      const showdown=share-d
      pass+=w*showdown*(1-probe[j])
      check[j]+=w*root[1][i]*showdown
      if(delayed) {
        const caughtPayoff=share*(1+2*y)-y
        catchGain+=w*probe[j]*caughtPayoff
        bet[j]+=w*caught[i]*caughtPayoff
      }
      for(let k=0;k<x.length;k++) {
        const called=showdown+x[k]*(2*share-1), fold=1-d
        bets[k]+=w*(fold+calls[k][j]*(called-fold))
        foldB[k][j]+=w*root[k+2][i]*fold
        callB[k][j]+=w*root[k+2][i]*called
      }
    }
    upper+=Math.max(v.cost?0:-Infinity,pass+Math.max(0,catchGain),...bets)
  }
  for(let j=0;j<rows.length;j++) {
    lower+=delayed?Math.min(check[j],bet[j]):check[j]
    for(let k=0;k<x.length;k++) lower+=Math.min(foldB[k][j],callB[k][j])
  }
  // Half of the two unilateral improvement opportunities, in % of starting pot.
  const result=(upper-lower)/(2*mass)*100*pot/v.pot
  assert.ok(Number.isFinite(result)&&result>=-1e-8)
  return +result.toFixed(4)
}
const cards=s=>s.split(' ').map(t=>deck.find(c=>face(c)===t))
const base={street:3,current:0,bet:0,cost:0,min:100,pot:1200,max:9400,canRaise:true,pos:'BTN',
  board:cards('A♣ 8♣ 7♥ 3♠ 2♦'),hand:cards('A♥ 6♠'),
  actions:[{street:0,kind:'raise',amount:250,facing:100}],
  opponents:[{pos:'BB',bet:0,stack:9400,actions:[{street:0,kind:'call',amount:150,facing:250}]}]}
const facing={...base,cost:900,current:900,min:1800,pot:2100,
  opponents:[{pos:'BB',bet:900,stack:8500,actions:[...base.opponents[0].actions,
    {street:3,kind:'raise',amount:900,pot:1200,cost:0,facing:0}]}]}
const spots=[
  ['后位',base,false],
  ['前位',{...base,pos:'BB',actions:base.opponents[0].actions,
    opponents:[{pos:'BTN',stack:9400,bet:0,actions:base.actions}]},true],
  ['面对 75% 底池下注',facing,false],
  ['公共皇家同花顺',{...base,board:cards('T♣ J♣ Q♣ K♣ A♣')},false]
]
console.table(spots.map(([spot,v,first])=>{
  const results={spot}
  for(const n of [30,120,480]) results[n]=audit(v,first,n)
  assert.ok(results[480]<results[30])
  return results
}))
