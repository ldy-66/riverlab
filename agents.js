import {deck,rank,round,bb,category,streets,ranks} from './poker.js'

export const agents=[
  ['你','训练席'],['Blaze','松凶'],['Frost','紧凶'],['Mochi','松被动'],['Rex','激进'],['Echo','均衡']
]
const clamp=(v,lo=0,hi=1)=>Math.min(hi,Math.max(lo,v))
const random=()=>crypto.getRandomValues(new Uint32Array(1))[0]/2**32

export function combo(hand) {
  const [a,b]=hand.slice().sort((a,b)=>b%13-a%13)
  return ranks[a%13]+ranks[b%13]+(a%13===b%13?'':Math.floor(a/13)===Math.floor(b/13)?'s':'o')
}
// Cumulative opening tiers. Entries in each row are the extra combinations for later positions.
const tiers=[
  'AA KK QQ AKs AKo',
  'JJ TT AQs AQo AJs KQs',
  '99 88 77 ATs A9s A8s A7s A5s A4s AJo KJs KTs KQo QJs QTs JTs T9s 98s',
  '66 55 A6s A3s A2s ATo KJo K9s QJo Q9s J9s T8s 87s 76s',
  '44 33 22 A9o A8o KTo K8s K7s K6s K5s QTo Q8s JTo J8s 97s 86s 65s 54s',
  'A7o A6o A5o A4o A3o A2o K9o K8o K4s K3s K2s Q9o Q7s Q6s Q5s Q4s Q3s J9o J7s J6s T9o T7s T6s 98o 96s 95s 87o 85s 75s 74s 64s 53s 43s',
  'K7o K6o K5o Q8o Q2s J8o J5s T8o T5s 97o 94s 86o 84s 76o 73s 65o 63s 54o 52s 42s 32s'
]
const levels=new Map(tiers.flatMap((line,i)=>line.split(' ').map(c=>[c,i])))
const tier=h=>levels.get(combo(h))??7
const openings={UTG:2,HJ:3,CO:4,BTN:5,SB:5,BB:4}

// Sample unknown opponents without replacement. Never query the dealt deck.
export function equity(v,n) {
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
    if(shares) sum+=1/shares
  }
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
    const lim=openings[v.pos]+loose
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
  const eq=!v.street&&n<200&&v.current<1800&&v.cost/(v.pot+v.cost)<=.39?0:equity(v,n)
  const target=sizing(v)
  const mix=v.street?postflop(v,eq,target,loose,aggro):preflop(v,eq,loose,aggro)
  if(!v.canRaise) {mix.call+=mix.raise;mix.raise=0}
  return {mix,target,eq:Math.round(eq*1000)/10}
}
class Player {
  constructor(id,loose,aggro) { Object.assign(this,{id,loose,aggro}) }
  decide(v) {
    const {mix,target}=policy(v,90,this.loose,this.aggro)
    const roll=random()*100
    const k=roll<mix.fold?'fold':roll<mix.fold+mix.call?'call':'raise'
    const size=clamp(round(target*(1+this.aggro+(random()-.5)*.26)),v.min,v.max)
    return [k,size]
  }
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

export class Coach {
  analyze(v) {
    const {mix,target,eq}=policy(v,1800)
    return {mix,target,eq,allowRaise:v.canRaise,price:Math.round(v.cost/(v.pot+v.cost)*1000)/10,reason:explain(v,mix,target,eq),
      board:v.board,street:v.street,current:v.current,cost:v.cost,pot:v.pot,bet:v.bet}
  }
  grade(a,k,amount) {
    const main=best(a.mix)
    const loss=Math.round(75*(1-Math.sqrt(a.mix[k]/a.mix[main])))
    const sizeLoss=k==='raise'?Math.min(25,Math.round(18*Math.abs(Math.log2((amount-a.bet)/(a.target-a.bet))))):0
    const score=100-loss-sizeLoss
    const leak=sizeLoss>=10?'下注尺度':loss<14?'':k==='fold'?'过度弃牌':k==='raise'?'过度激进':main==='raise'?'错过主动下注':'跟注过宽'
    return {...a,k,amount:k==='raise'?amount:k==='call'?a.cost:0,score,loss,sizeLoss,leak}
  }
  summarize(list) {
    if(!list.length) return '本手无需主动决策。'
    const worst=list.reduce((a,b)=>a.score<b.score?a:b)
    const where=streets[worst.street]
    if(worst.score>=90) return '本手各次选择都接近建议策略。复习'+where+'的判断依据，换一个位置再比较。'
    return where+'的'+actionName(worst,worst.k)+'值得回看。'+worst.reason
  }
}

