import {reference} from './preflop.js'
import {scene} from './training.js'
import {closed,compare,chosen,grade,verdict} from './decision.js'
import {Player,evaluate} from './engine.js'
import {combo,tier,openings} from './ranges.js'
export {combo}
import {deck,rank,round,bb,category,streets} from './poker.js'

export const agents=[
  ['你','训练席'],['Blaze','松凶'],['Frost','紧凶'],['Mochi','松被动'],['Rex','激进'],['Echo','均衡']
]
const clamp=(v,lo=0,hi=1)=>Math.min(hi,Math.max(lo,v))
const random=()=>crypto.getRandomValues(new Uint32Array(1))[0]/2**32

// Sample unknown opponents without replacement. Never query the dealt deck.
export function equity(v,n,detail={}) {
  const outcomes=Array(v.opponents.length+2).fill(0)
  const known=[...v.hand,...v.board], pool=deck.filter(c=>!known.includes(c))
  const limits=v.opponents.map(o=>{
    const pre=o.actions.filter(a=>!a.street)
    if(pre.some(a=>a.kind==='raise')) return pre.some(a=>a.amount>=800)?1:openings[o.pos]
    return pre.some(a=>a.amount>0)?(o.pos==='BB'?6:4):7
  })
  let sum=0
  const entropy=new Uint32Array(8192)
  let ptr=entropy.length
  function pick(start) {
    if(ptr===entropy.length) {crypto.getRandomValues(entropy);ptr=0}
    const j=start+Math.floor(entropy[ptr++]/2**32*(pool.length-start))
    ;[pool[j],pool[start]]=[pool[start],pool[j]]
    return pool[start]
  }
  for(let trial=0;trial<n;trial++) {
    let k=0
    const vs=[]
    for(const limit of limits) {
      let h
      for(let attempt=0;attempt<12;attempt++) {
        h=[pick(k),pick(k+1)]
        if(limit===7||tier(h)<=limit||random()<.055) break
      }
      vs.push(h)
      k+=2
    }
    const board=v.board.slice()
    while(board.length<5) board.push(pick(k++))
    const hero=rank([...v.hand,...board])
    let shares=1
    for(const h of vs) {
      const other=rank([...h,...board])
      if(other>hero) {shares=0;break}
      if(other===hero) shares++
    }
    outcomes[shares]++
    if(shares) sum+=1/shares
  }
  Object.assign(detail,{outcomes,n,opponents:v.opponents.length})
  return sum/n
}

// CFR+ on a one-street heads-up abstraction. Player A checks to showdown
// or bets one size. B may call or fold. Each player privately knows a bucket.
export function solve(size, N=16, iterations=150) {
  const nodes=Array.from({length:2*N},()=>({r:[0,0],p:.5,sum:0}))
  const gain=new Float64Array(N*2)
  for(let t=1;t<=iterations;t++) {
    gain.fill(0)
    for(let a=0;a<N;a++) for(let b=0;b<N;b++) {
      const win=Math.sign(a-b)
      const check=win*.5, called=win*(size+.5), call=nodes[N+b].p
      gain[a]+=(1-call)*.5+call*called-check
      gain[N+b]+=nodes[a].p*(.5-called)
    }
    nodes.forEach((node,i)=>{
      const {p,r}=node
      node.sum+=t*p
      r[0]=Math.max(0,r[0]-p*gain[i])
      r[1]=Math.max(0,r[1]+(1-p)*gain[i])
      node.p=r[0]+r[1]?r[1]/(r[0]+r[1]):.5
    })
  }
  const mix=nodes.map(n=>n.sum*2/(iterations*(iterations+1)))
  return {bet:mix.slice(0,N),call:mix.slice(N)}
}
function sizing(v) {
  let amount
  if(!v.street) amount=v.raises?v.current*(['SB','BB'].includes(v.pos)?4:3):250+100*v.opponents.filter(o=>o.actions.some(a=>a.kind==='call')).length
  else amount=v.current+(v.pot+v.cost)*(v.street===1?.5:.75)
  return clamp(round(amount),v.min,v.max)
}
function distribution(fold,raise) {
  const f=Math.round(100*clamp(fold)), r=Math.min(100-f,Math.round(100*clamp(raise)))
  return {raise:r,call:100-f-r,fold:f}
}
function preflop(v,eq,loose,aggro) {
  const t=tier(v.hand), price=v.cost/(v.pot+v.cost)
  if(!v.raises) {
    const lim=openings[v.pos]+loose+(v.count===2&&v.pos==='BTN'?.85:0)
    const enter=clamp(.69+(lim-t)*.65,0,1)
    const limped=v.opponents.some(o=>o.actions.length)
    if(!v.cost) return distribution(0,enter*(.75+aggro))
    const flat=limped?.33:v.pos==='SB'?.29:0
    return distribution(1-enter,enter*(1-flat+aggro))
  }
  const blind=v.pos==='BB'
  const lim=(v.raises===1?(blind?5:2.55):v.raises===2?1.15:.1)+loose
  const penalty=Math.max(0,Math.log2(v.current/(v.raises===1?300:1100)))*.65
  const value=t===0&&['AA','KK'].includes(combo(v.hand))
  let enter=clamp(.72+(lim-t-penalty)*.48,.015,.99)
  if(v.current>=1800||price>.39) enter=clamp(.5+(eq-price-.035+loose*.04)*5,.01,.98)
  if(value) enter=1
  const bluff=['A5s','A4s'].includes(combo(v.hand))&&v.raises===1
  const r=t===0?.87:t===1?.49:bluff?.38:blind?.07:.16
  return distribution(1-enter, v.canRaise?enter*clamp(r+aggro):0)
}
function postflop(v,eq,target,loose,aggro) {
  const multi=v.opponents.length, price=v.cost/(v.pot+v.cost)
  const percentile=clamp(eq**(1/multi)+loose*.045,0,.999)
  const index=Math.floor(percentile*16)
  if(!v.cost) {
    const bet=solve((target-v.bet)/v.pot).bet[index]
    const bluffScale=eq<.35?.45/multi:1
    const freq=(bet*.73+eq*.27+aggro)*bluffScale
    return distribution(0,v.canRaise?freq:0)
  }
  const facing=v.cost/Math.max(100,v.pot-v.cost)
  const defend=solve(facing).call[index]
  const edge=eq-price-(v.street===3?.075:.11)+loose*.047
  const enter=clamp(.74*clamp(.5+edge*4.5)+.26*defend,.01,.995)
  const r=eq>.75?.64:eq>.57?.28:eq<.2?.11:.055
  return distribution(1-enter,v.canRaise?enter*clamp(r+aggro):0)
}
export const actionName=(v,k)=>k==='raise'?(v.current?'加注':'下注'):k==='call'?(v.cost?'跟注':'过牌'):'弃牌'
export const best=m=>Object.keys(m).sort((a,b)=>m[b]-m[a])[0]
function policy(v,n,loose=0,aggro=0) {
  const calc={}
  const eq=equity(v,n,calc)
  const target=sizing(v)
  const mix=v.street?postflop(v,eq,target,loose,aggro):preflop(v,eq,loose,aggro)
  if(!v.canRaise) {mix.call+=mix.raise;mix.raise=0}
  return {mix,target,calc,eq:Math.round(eq*1000)/10}
}
export const bots=[null,new Player(1,.85,.07),new Player(2,-.55,.055),new Player(3,1.1,-.21),new Player(4,.45,.16),new Player(5,0,0)]

function explain(v,mix,target,eq) {
  const k=best(mix), h=combo(v.hand), t=tier(v.hand)
  const odds=Math.round(100*v.cost/(v.pot+v.cost))
  if(!v.street) {
    if(!v.raises) {
      if(!v.cost) return k==='raise'?'大盲位面对跛入，可以加注到 '+bb(target)+' BB，争取隔离对手。':'大盲位可以免费查看翻牌，保留筹码观察牌面。'
      if(k==='fold') return h+' 在 '+v.pos+' 位偏弱，'+(v.pos==='SB'?'翻牌后还要率先行动。':'入池后容易被更强的起手牌压制。')+'建议弃牌，等待更好的机会。'
      return h+' 在 '+v.pos+' 位'+(t<2?'属于强牌':'可以主动入池')+'，建议加注到 '+bb(target)+' BB，'+(t<2?'从较弱的牌中获取价值。':'争取直接拿下盲注。')
    }
    if(k==='fold') return '面对 '+bb(v.current)+' BB 的下注，'+h+' 继续成本偏高。注意对手加注后范围已经收紧。'
    if(k==='raise') return h+' 适合再加注至 '+bb(target)+' BB，向对手的中等牌施压，并争取主动权。'
    return '跟注需补 '+bb(v.cost)+' BB，底池赔率对应约 '+odds+'% 的盈亏平衡胜率。用 '+h+' 控制入池成本。'
  }
  const made=category([...v.hand,...v.board]), seats=v.opponents.length>1?'多人底池':'单挑底池'
  if(k==='fold') return seats+'中目前为'+made+'，跟注需约 '+odds+'% 胜率。考虑对手下注范围，建议减少边缘跟注。'
  if(k==='raise') return made+'，'+(eq>55?'可以主动做大底池，向较弱牌收取价值。':'可用半诈唬或诈唬争取对手弃牌。')+'建议'+actionName(v,k)+'至 '+bb(target)+' BB。'
  return seats+'中目前为'+made+'。'+(v.cost?'跟注需约 '+odds+'% 胜率，优先控制底池，避免不必要的再加注。':'优先过牌，保留摊牌价值，控制底池规模。')
}

// When calling ends the hand, compare the two legal payoffs directly.
// Equity is pot share, including split pots, with all observed actions weighted.
function riverCall(v) {
  const {eq,weighted}=evaluate(v)
  const gain=(v.pot+v.cost)*eq-v.cost
  const even=Math.abs(gain)<1e-7
  const fold=even?50:gain<0?100:0
  const delta=Math.round(gain)
  const split=rank(v.board)===8*2**20+14
  const reason=(split?'公共牌为皇家同花顺，双方必定平分底池。':'已按对手行动加权枚举 990 种可能底牌。')+
    (even?'跟注与弃牌的估算收益相同。':
      '跟注需补 '+bb(v.cost)+' BB，比弃牌'+(split?'':'预计')+(gain>0?'多得':'少得')+' '+
      (delta?bb(Math.abs(delta)):'不足 0.01')+' BB。')
  return {eq:Math.round(eq*1000)/10,mix:{raise:0,call:100-fold,fold},target:v.max,reason,callEV:delta,calc:{weighted,n:990,opponents:1}}
}

const plainChoices=(v,target)=>[
  ...(v.cost?[{k:'fold',amount:0}]:[]),
  {k:'call',amount:v.cost},
  ...(v.canRaise?[{k:'raise',amount:target}]:[])
]
function analyze(v,prior,amount) {
  const info={version:2,scene:scene(v),allowRaise:v.canRaise,price:Math.round(v.cost/(v.pot+v.cost)*1000)/10,
    board:v.board,street:v.street,current:v.current,cost:v.cost,pot:v.pot,bet:v.bet,pos:v.pos,
    effective:Math.min(v.max,Math.max(...v.opponents.map(o=>o.stack+o.bet)))-v.bet}
  const terminal=v.cost&&!v.canRaise&&closed(v)
  if(terminal&&v.street===3&&v.opponents.length===1) {
    const result=riverCall(v)
    return {...info,...result,kind:'showdown',choices:[{k:'fold',amount:0,ev:0},{k:'call',amount:v.cost,ev:result.callEV}],
      top:result.callEV<0?{k:'fold',amount:0,ev:0}:{k:'call',amount:v.cost,ev:result.callEV},tolerance:0}
  }
  if(v.street&&closed(v)) {
    const result=compare(v,{target:sizing(v),seed:prior?.seed},amount)
    return {...info,...result,view:v}
  }
  const book=reference(v)
  if(book) {
    const calc={}
    const eq=Math.round(equity(v,1800,calc)*1000)/10
    return {...info,...book,eq,calc}
  }
  const result=policy(v,1800)
  const {mix,target,eq,calc}=result
  calc.side=!!v.side
  const choices=plainChoices(v,target)
  if(terminal) {
    const share=calc.outcomes.reduce((s,n,i)=>s+(i?n/i:0),0)/calc.n
    const callEV=Math.round(share*(v.pot+v.cost)-v.cost)
    choices[0].ev=0
    choices[1].ev=callEV
    return {...info,...result,kind:'showdown',choices,top:choices[callEV>=0?1:0],callEV,
      tolerance:Math.ceil((v.pot+v.cost)*.025),reason:'跟注后无需再下注。比较估算底池份额和跟注门槛，接近时注意模拟误差。'}
  }
  const top=choices.find(c=>c.k===best(mix))
  return {...info,...result,kind:'range',choices,top,reason:explain(v,mix,target,eq)}
}

export class Coach {
  analyze(v) {return analyze(v)}
  grade(a,k,amount) {
    if(a.kind==='book'&&!chosen(a,k,amount)) {
      const choice={k,amount:k==='call'?a.cost:amount}
      a={...a,choices:[...a.choices,choice]}
    }
    if(k==='raise'&&!chosen(a,k,amount)) {
      if(a.kind==='range') a={...a,choices:[...a.choices,{k,amount}]}
      else a={...analyze(a.view,a,amount),read:a.read}
    }
    return grade(a,k,amount)
  }
  summarize(list) {
    if(!list.length) return '本手无需主动决策。'
    const graded=list.filter(r=>Number.isFinite(r.score))
    if(!graded.length) return '这个动作没有对应的参考收益，保留牌局，不计入均分。'
    const worst=graded.reduce((a,b)=>a.score<b.score?a:b)
    const where=streets[worst.street]
    if(worst.kind) return where+'的'+actionName(worst,worst.k)+'。'+verdict(worst)+' '+worst.reason
    if(worst.score>=90) return '本手各次选择都接近建议策略。复习'+where+'的判断依据，换一个位置再比较。'
    return where+'的'+actionName(worst,worst.k)+'值得回看。'+worst.reason
  }
}

