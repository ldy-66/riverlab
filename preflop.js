import {lines,classes,source} from './preflop-data.js'
import {combo} from './ranges.js'
import {bb} from './poker.js'

const index=new Map(classes.map((h,i)=>[h,i]))
const seats=['UTG','HJ','CO','BTN','SB','BB']
const combos=h=>h.length===2?6:h.endsWith('s')?4:12
const widths=Object.fromEntries(seats.slice(0,-1).map(p=>[p,
  +(lines[p].raise.reduce((sum,f,i)=>sum+f*combos(classes[i]),0)/1326*100).toFixed(2)]))

// Match only an unopened pot or the first decision vs one standard open.
// No extrapolation to a limp, squeeze, heads-up button or forced all-in.
export function reference(v) {
  if(v.street||v.count<3||!v.canRaise||v.side||v.raises>1||v.actions.length||!v.cost) return
  const active=v.opponents.filter(o=>o.actions.length)
  if(active.length!==v.raises) return
  const opener=active[0]
  if(opener&&(opener.actions.length!==1||opener.actions[0].kind!=='raise'||
      opener.bet!==lines[opener.pos]?.target||v.current!==opener.bet)) return
  if(!opener&&v.current!==100) return
  const key=opener?opener.pos+'-'+v.pos:v.pos
  const line=lines[key]
  if(!line||line.target<v.min||line.target>v.max) return
  const behind=seats.slice(seats.indexOf(v.pos)+1)
  if(v.opponents.length!==behind.length+active.length||behind.some(p=>!v.opponents.some(o=>o.pos===p))) return
  // Require room for the reference tree's 4-bet. Depth deviations are
  // identified in the UI even when all the prescribed actions are legal.
  const threeBet=opener?line.target:Math.max(...behind.map(p=>lines[v.pos+'-'+p].target))
  const stacks=[v.max,...v.opponents.map(o=>o.stack+o.bet)]
  if(Math.min(...stacks)<=Math.round(threeBet*source.fourBet)) return
  const hand=combo(v.hand), i=index.get(hand)
  const choices=[{k:'fold',amount:0,ev:0,raw:0}]
  if(opener) choices.push({k:'call',amount:v.cost,ev:Math.round(line.callEV[i]/100),raw:line.callEV[i]})
  choices.push({k:'raise',amount:line.target,ev:Math.round(line.raiseEV[i]/100),raw:line.raiseEV[i]})
  const raise=Math.round(line.raise[i]*100)
  const call=Math.min(100-raise,Math.round((line.call?.[i]??0)*100))
  const mix={fold:100-raise-call,call,raise}
  const top=choices.reduce((a,b)=>a.ev>b.ev||a.ev===b.ev&&mix[a.k]>=mix[b.k]?a:b)
  const delta=top.ev-Math.max(...choices.filter(x=>x!==top).map(x=>x.ev))
  const alternate=delta<=1?'收益接近，结合身后对手判断。':
    opener?'留意开池位置与跟注成本。':hand.endsWith('o')&&hand[0]==='A'?'击中 A 后仍要留意更强踢脚。':'遇到再加注时重新评估。'
  const seat=opener?'面对 '+opener.pos+' 开到 '+bb(v.current)+' BB':v.pos+' 首入池'
  const exact=v.count===6&&stacks.every(s=>s===source.stack*100)
  const ref={key,hand,exact,revision:source.revision,iterations:source.iterations,opening:!opener,
    width:widths[opener?.pos??v.pos],depth:Math.min(...stacks),count:v.count}
  const reason=hand+' · '+seat+'。'+alternate
  return {kind:'book',top,choices,mix,reason,ref,tolerance:1,target:line.target}
}

// The table read is evidence, not a proxy for EV. Never include the current
// hand or later hands. Keep different table sizes and raise sizes separate.
export function openingHistory(history,a) {
  let n=0,walk=0,three=0
  for(const h of history.slice(0,300)) {
    if(h.pos!==a.pos||h.count!==a.ref.count) continue
    const actions=h.log.filter(e=>!e.street&&e.kind!=='blind'&&e.kind!=='fold')
    const first=actions[0]
    if(first?.i!==0||first.kind!=='raise'||first.amount!==a.target) continue
    n++
    if(actions.length===1) walk++
    if(actions.slice(1).some(e=>e.i!==0&&e.kind==='raise')) three++
  }
  return {n,walk,three}
}
