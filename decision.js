import {ranges,simulate,candidateSizes} from './engine.js'
import {riverGame} from './river.js'
import {bb,category} from './poker.js'

// Replaying the same simulation lets a custom size face exactly the same
// hands and runouts. This stream never supplies cards to the real game.
function stream(seed) {
  return ()=>{
    seed=(seed+0x6D2B79F5)>>>0
    let x=Math.imul(seed^(seed>>>15),1|seed)
    x^=x+Math.imul(x^(x>>>7),61|x)
    return ((x^(x>>>14))>>>0)/2**32
  }
}
export function closed(v) {
  return !v.side && v.opponents.every(o=>o.bet>=v.bet+v.cost)
}
const limit=v=>Math.min(v.max,Math.max(...v.opponents.map(o=>o.bet+o.stack)))
function river(v,model,sizes) {
  const {rows,hero,own,others}=model
  const seat=['SB','BB','UTG','HJ','CO','BTN']
  const first=seat.indexOf(v.pos)<seat.indexOf(v.opponents[0].pos)
  const report={}
  const game=riverGame(rows,hero,own,others[0],{...v,max:limit(v)},sizes,first,480,null,report)
  let win=0,tie=0,total=0
  for(let i=0;i<rows.length;i++) {
    const {a,b,value}=rows[i]
    if(v.hand.includes(a)||v.hand.includes(b)) continue
    const w=others[0][i]
    total+=w
    if(rows[hero].value>value) win+=w
    if(rows[hero].value===value) tie+=w
  }
  const calc={weighted:{win:win/total,tie:tie/total},n:990,opponents:1}
  return {ev:report.ev,eq:game.eq,calc}
}
function projection(v,model,sizes,seed) {
  const m=v.opponents.length
  const outcomes=Array(m+2).fill(0)
  const {eq,ev,count,called}=simulate(v,model,sizes,7200,stream(seed),outcomes)
  const calc={opponents:m,n:count,range:true}
  if(v.street===2&&m===1) {
    const sum=outcomes.reduce((a,b)=>a+b,0)
    calc.weighted={win:outcomes[1]/sum,tie:outcomes[2]/sum}
  } else calc.outcomes=outcomes
  return {ev:[0,eq*(v.pot+v.cost)-v.cost,...ev],eq,calc,called}
}

export function compare(v,reference,extra) {
  const cap=limit(v), m=v.opponents.length
  const seed=reference?.seed??crypto.getRandomValues(new Uint32Array(1))[0]
  const sizes=candidateSizes(v)
  if(v.canRaise) {
    sizes.push(Math.min(cap,reference.target))
    if(extra) sizes.push(Math.min(cap,extra))
  }
  const unique=[...new Set(sizes)].sort((a,b)=>a-b)
  const model=ranges(v)
  const solved=v.street===3&&m===1
  const {ev,eq,calc,called}=solved?river(v,model,unique):projection(v,model,unique,seed)
  // A short opponent can call for less than a full minimum raise.
  // Map the contested amount back to the legal amount displayed by the UI.
  const actions=unique.map((x,i)=>({
    k:'raise',amount:extra&&extra>=cap&&x===cap?extra:Math.max(x,v.min),effective:x,
    ...(called?{foldPct:Math.round((1-called[i])*1000)/10}:{})
  }))
  const choices=[{k:'fold',amount:0},{k:'call',amount:v.cost},...actions]
    .map((a,i)=>({...a,ev:Math.round(ev[i])})).slice(v.cost?0:1)
  const top=choices.reduce((a,b)=>a.ev>=b.ev?a:b)
  const target=top.k==='raise'?top.amount:Math.min(reference.target,Math.max(cap,v.min))
  const tolerance=Math.max(1,Math.round((v.pot+v.cost)*(solved?.005:v.canRaise?.05:.015)))
  const kind=solved?'river':v.canRaise?'model':'showdown'
  const hand=category([...v.hand,...v.board])
  const reason=top.k==='fold'?hand+'面对当前下注，继续投入的估算收益低于弃牌。先核对对手范围和跟注门槛。':
    top.k==='raise'?hand+'，'+(eq>.55?'下注前想想哪些更弱的牌会付钱。':'这次下注依赖弃牌收益，想想对方能放下哪些更强的牌。'):
    v.cost?hand+'，跟注保留了对方的诈唬。'+(v.canRaise?'加注可能让较弱的牌弃牌。':'比较摊牌份额和保本门槛。'):
    hand+'，过牌保留摊牌机会。下注前先找出会跟注的弱牌，或能被你逼走的强牌。'
  return {kind,choices,top,target,tolerance,reason,seed,calc,eq:Math.round(eq*1000)/10}
}

export function chosen(a,k,amount) {
  return a.choices.find(c=>c.k===k&&(k!=='raise'||c.amount===amount))
}
export function grade(a,k,amount) {
  const selected=chosen(a,k,amount)
  if(!selected) throw Error('无法评估该动作')
  const {view,seed,...summary}=a
  if(a.kind==='book'&&selected.ev===undefined) {
    const {gap,...base}=summary
    return {...base,k,amount:selected.amount,score:null,loss:0,sizeLoss:0,leak:''}
  }
  let loss=0,sizeLoss=0,gap
  if(a.kind==='range') {
    // Frequency is a population target, not the value of one decision.
    if(a.mix[k]<5) loss=a.mix[k]===0?35:12
    if(k==='raise') {
      const risk=x=>Math.min(x-a.bet,a.effective)
      const ratio=Math.abs(Math.log2(risk(amount)/risk(a.target)))
      sizeLoss=Math.min(25,Math.round(16*Math.max(0,ratio-.5)))
    }
  } else {
    gap=Math.max(0,a.top.ev-selected.ev)
    const excess=Math.max(0,gap-a.tolerance)
    loss=Math.min(90,Math.round(100*excess/(a.pot+a.cost)))
  }
  const score=100-loss-sizeLoss
  const leak=score>=95?'':sizeLoss>=10||k==='raise'&&a.top.k==='raise'?'下注尺度':
    k==='fold'?'过度弃牌':k==='raise'?'过度激进':a.top.k==='raise'?'错过主动下注':'跟注过宽'
  return {...summary,k,amount:selected.amount,score,loss,sizeLoss,leak,...(gap===undefined?{}:{gap})}
}
export function verdict(r) {
  if(r.score===null) return '参考模型没有该选项，不计分。'
  if(r.kind==='range') return r.sizeLoss?'重点复查下注尺度。':r.loss?'该动作在参考范围中很少出现，结合位置复查。':'动作在参考范围内。'
  if(r.kind==='book') return '与基准最高收益相差 '+bb(r.gap)+' BB。'
  if(r.gap<=r.tolerance) return '与最高估算收益相差 '+bb(r.gap)+' BB，在容差内。'
  return '与最高估算收益相差 '+bb(r.gap)+' BB。'
}
