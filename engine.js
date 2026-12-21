import {deck,rank,round} from './poker.js'
import {riverGame} from './river.js'
import {combo,tier,openings} from './ranges.js'

const clip=(x,l=0,h=1)=>Math.max(l,Math.min(h,x))
const probability=x=>1/(1+Math.exp(-x))
const order=['SB','BB','UTG','HJ','CO','BTN']
const after=(a,b)=>order.indexOf(a)>order.indexOf(b)
const pairs=deck.flatMap(a=>deck.slice(a+1).map(b=>({a,b,t:tier([a,b])})))
const key=(a,b)=>Math.min(a,b)*52+Math.max(a,b)
function draw(a,b,board) {
  if(board.length===5) return 0
  const suit=new Uint8Array(4)
  let m=0
  for(const c of [a,b,...board]) {
    suit[Math.floor(c/13)]++
    m|=1<<(c%13+1)
  }
  if(m&8192) m|=1
  let outs=0
  for(let i=0;i<=9;i++) {
    const missing=(31<<i)&~m
    if(missing&&!(missing&(missing-1))) outs|=missing
  }
  const flush=suit[Math.floor(a/13)]===4||suit[Math.floor(b/13)]===4
  return (flush?.19:0)+(outs?outs&(outs-1)?.16:.08:0)
}
// Re-evaluate each earlier decision on the public cards available at that time.
function features(rows,board) {
  const values=rows.map(({a,b})=>({a,b,value:rank([a,b,...board])})).sort((a,b)=>a.value-b.value)
  const out=[]
  for(let i=0,j=0;i<values.length;i=j) {
    while(j<values.length&&values[j].value===values[i].value) j++
    for(let k=i;k<j;k++) {
      const {a,b,value}=values[k]
      out[key(a,b)]={value,pct:(i+j)/2/values.length,draw:draw(a,b,board)}
    }
  }
  return out
}
function likelihood(row,player,boards) {
  let weight=1
  for(const e of player.actions) {
    if(!e.street) {
      const raise=e.kind==='raise'
      const baseline=raise?e.facing<=100?openings[player.pos]:e.facing<=500?1.8:.5
        :e.facing<=100?5:e.facing<=400?(player.pos==='BB'?5:3.4):e.facing<=1400?1.8:.6
      const bias=raise?(e.facing<=100?player.read?.open:0):player.read?.enter
      const ceiling=baseline+(bias||0)*(raise?1.1:.92)
      if(raise||e.amount) {
        weight*=.014+.986*probability((ceiling+.45-row.t)*1.95)
        if(!raise&&row.t===0&&e.facing<=400) weight*=.16
        if(raise&&e.amount>=2500&&row.t>1) weight*=.08
      } else if(row.t<2) weight*=.15
      continue
    }
    const {pct,draw}=boards[e.street][key(row.a,row.b)]
    const strength=clip(pct+draw*.8)
    if(e.kind==='raise') {
      const size=(e.amount-e.facing)/(e.pot+e.cost)
      const tendency=e.facing?0:player.read?.bet||0
      const cutoff=.69+.105*Math.min(1.6,size)+(e.facing?.09:0)-.105*tendency
      const value=probability((strength-cutoff)*14)
      const bluff=(.085+.9*draw)*(1-pct)**.8*(1+.78*tendency)
      weight*=.016+.86*value+bluff
    } else if(e.amount) {
      const price=e.cost/(e.cost+e.pot)
      weight*=(.025+.92*probability((strength-.21-price*1.05)*11))*(pct>.94?.57:1)
    } else weight*=1-.54*strength**3
  }
  return weight
}
export function ranges(v) {
  if(!v.street) return {rows:pairs,others:v.opponents.map(o=>pairs.map(r=>likelihood(r,o,[])))}
  const available=pairs.filter(r=>!v.board.includes(r.a)&&!v.board.includes(r.b))
  const boards=[]
  for(let s=1;s<=v.street;s++) boards[s]=features(available,v.board.slice(0,s+2))
  const rows=available.map(r=>({...r,...boards[v.street]?.[key(r.a,r.b)]}))
  if(v.street===3) rows.sort((a,b)=>a.value-b.value)
  const hero=rows.findIndex(r=>key(r.a,r.b)===key(...v.hand))
  const own=v.street===3&&v.opponents.length===1?rows.map(r=>likelihood(r,v,boards)):null
  const others=v.opponents.map(o=>rows.map(r=>likelihood(r,o,boards)))
  return {rows,hero,own,others}
}
export function candidateSizes(v) {
  if(!v.canRaise) return []
  const max=Math.min(v.max,Math.max(...v.opponents.map(o=>o.stack+o.bet)))
  if(max<v.min) return []
  const pot=v.pot+v.cost
  const cuts=v.cost?[.5,.85,1.3]:[.33,.70,1.15]
  const sizes=cuts.map(x=>clip(round(v.current+x*pot),v.min,max))
  if(max-v.current<=pot*2.25) sizes.push(max)
  return [...new Set(sizes.map(x=>max-x<.18*pot?max:x))]
}
function cumulative(w) {
  let total=0
  const c=w.map(x=>total+=x)
  return r=>{
    const pick=r*total
    let l=0,h=c.length-1
    while(l<h) {
      const m=(l+h)>>1
      if(pick<c[m]) h=m
      else l=m+1
    }
    return l
  }
}
function entropy() {
  const arr=new Uint32Array(8192)
  let i=arr.length
  return ()=>{
    if(i===arr.length) {crypto.getRandomValues(arr);i=0}
    return arr[i++]/2**32
  }
}
function responses(v,rows,sizes) {
  return v.opponents.map(o=>rows.map(r=>{
    const force=clip(r.pct+r.draw*.82)
    const last=o.actions.at(-1)
    const committed=last?.street===v.street&&last.kind==='raise'
    return sizes.map(target=>{
      const extra=Math.min(o.stack,target-o.bet)
      if(extra<=0) return 1
      const price=extra/(v.pot+target-v.bet+extra)
      const threshold=.215+price*1.07+.06*Math.log2(v.opponents.length)
        +(v.cost?.055:0)-(committed?.055:0)
      const fraction=(target-v.current)/(v.pot+v.cost)
      const shift=fraction>=.75?o.read?.large:o.read?.fold
      return .012+.984*probability(12*(force-threshold-.19*(shift||0)))
    })
  }))
}

// Compare a check/call with several bet sizes on shared runouts. The call
// model sees current cards only. The result of a runout is used for payout only.
export function simulate(v,model,sizes,n,rng,outcomes=null) {
  const {rows,others}=model, m=others.length
  const samplers=others.map(cumulative), probs=responses(v,rows,sizes)
  const money=sizes.map(()=>0), paid=sizes.map(()=>0)
  // Precompute which pots the acting player can win against short callers.
  const layers=sizes.map(target=>{
    if(m<=1||!v.opponents.some(o=>o.stack+o.bet<target)) return null
    const commit=v.total-v.bet+target
    const caps=v.opponents.map(o=>Math.min(commit,o.stack+o.total))
    const levels=[...new Set([...caps,commit])].sort((a,b)=>a-b)
    let prev=0
    return levels.map(limit=>{
      const from=prev
      prev=limit
      const width=limit-from
      const dead=(v.folded||[]).reduce((sum,n)=>sum+clip(n-from,0,width),0)
      const base=width+dead
      return {base,width,limit,from}
    })
  })
  const inPlay=new Uint8Array(52), picks=new Int32Array(m), results=new Int8Array(m)
  const rolls=new Float64Array(m), board=v.board.slice()
  for(const c of [...v.hand,...v.board]) inPlay[c]=1
  let weight=0,wins=0,count=0
  function score(w) {
    const actual=rank([...v.hand,...board])
    let split=1
    for(let j=0;j<m;j++) {
      const {a,b}=rows[picks[j]]
      const delta=results[j]=Math.sign(actual-rank([a,b,...board]))
      if(delta<0) split=0
      if(!delta&&split) split++
    }
    count++
    if(outcomes) outcomes[split]+=w
    wins+=split?w/split:0
    weight+=w
    for(let k=0;k<sizes.length;k++) {
      const target=sizes[k], invest=target-v.bet
      let share=1, extra=0
      if(layers[k]) {
        let payout=0,matched=false
        for(const {base,width,limit,from} of layers[k]) {
          let pool=base,split=1
          for(let j=0;j<m;j++) {
            const o=v.opponents[j], follows=rolls[j]<probs[j][picks[j]][k]
            const paidTo=follows?Math.min(o.total+o.stack,v.total+invest):o.total
            pool+=clip(paidTo-from,0,width)
            if(follows&&paidTo>=limit) {
              matched=true
              if(results[j]<0) split=0
              else if(!results[j]&&split) split++
            }
          }
          if(split) payout+=pool/split
        }
        money[k]+=w*(payout-invest)
        if(matched) paid[k]+=w
        continue
      }
      for(let j=0;j<m;j++) {
        const chance=probs[j][picks[j]][k]
        if(m===1) {
          const prize=split?(v.pot+invest+target-v.opponents[0].bet)/split:0
          money[k]+=w*((1-chance)*v.pot+chance*(prize-invest))
          paid[k]+=w*chance
          break
        }
        if(rolls[j]>=chance) continue
        extra+=target-v.opponents[j].bet
        if(results[j]<0) share=0
        else if(!results[j]&&share) share++
      }
      if(m>1) {
        money[k]+=w*((share?(v.pot+invest+extra)/share:0)-invest)
        if(extra) paid[k]+=w
      }
    }
  }
  if(v.street===2&&m===1) {
    for(let j=0;j<rows.length;j++) {
      const {a,b}=rows[j]
      if(inPlay[a]||inPlay[b]) continue
      picks[0]=j
      for(const c of deck) if(!inPlay[c]&&c!==a&&c!==b) {
        board[4]=c
        score(others[0][j])
      }
    }
  } else {
    for(let t=0;t<n;t++) {
      const start=Math.floor(rng()*m)
      for(let j=0;j<m;j++) {
        const seat=(start+j)%m
        let r
        do {
          picks[seat]=samplers[seat](rng())
          r=rows[picks[seat]]
        } while(inPlay[r.a]||inPlay[r.b])
        inPlay[r.a]=inPlay[r.b]=1
        rolls[seat]=rng()
      }
      for(let i=v.board.length;i<5;i++) {
        let c
        do c=Math.floor(rng()*52)
        while(inPlay[c])
        board[i]=c
        inPlay[c]=1
      }
      score(1)
      for(const p of picks) inPlay[rows[p].a]=inPlay[rows[p].b]=0
      for(let i=v.board.length;i<5;i++) inPlay[board[i]]=0
    }
  }
  return {count,eq:wins/weight,ev:money.map(x=>x/weight),called:paid.map(x=>x/weight)}
}

function pre(v,eq,loose,aggression) {
  const t=tier(v.hand), h=combo(v.hand), price=v.cost/(v.pot+v.cost)
  const limpers=v.opponents.filter(o=>o.actions.some(a=>a.kind==='call'&&a.amount)).length
  const strong=h==='AA'||h==='KK'
  const margin=clip((eq-1/(1+v.opponents.length))*.8,-.15,.15)
  const read=v.opponents.find(o=>o.read)?.read
  let enter,raise,amount
  if(!v.raises) {
    const opening=openings[v.pos]+(v.count===2&&v.pos==='BTN'?.85:0)+loose*.38+.88*(read?.steal||0)
    enter=clip(.7+(opening-t)*.72+margin)
    if(!v.cost) enter=1
    const flat=limpers?.22:v.pos==='SB'?.32:0
    raise=strong?1:!v.cost?clip(.58+(3-t)*.28+margin+aggression*.4):clip(1-flat+Math.min(flat,aggression*.55))
    amount=({BTN:225,CO:225,SB:300,BB:300}[v.pos]||250)+100*limpers
  } else {
    const opener=v.opponents.find(o=>o.actions.some(e=>e.kind==='raise'))
    const late=['CO','BTN','SB'].includes(opener?.pos)
    const blind=v.pos==='BB'
    const ip=opener&&after(v.pos,opener.pos)
    const deep=v.current>=1800||v.max<=v.current
    const scale=v.current/(v.raises===1?250:950)
    const cutoff=(v.raises===1?(blind?4.45:ip?2.4:1.95):v.raises===2?1.22:.22)
      +(late?.48:-.12)+loose*.33-.88*Math.log2(scale)
      +(v.raises===1?.82*(read?.open||0):0)
    const realization=deep?1:clip((ip?.95:.865)+(h.endsWith('s')?.055:0)-.025*limpers,.7,1)
    const edge=eq*realization-price
    const byPrice=clip(.5+edge*6+loose*.07)
    enter=deep?byPrice:clip(.75*clip(.65+(cutoff-t)*.55)+.25*byPrice)
    if(t>=cutoff+1.5&&!deep) enter*=blind?.45:.07
    if(strong||h==='QQ'&&!deep) enter=1
    if(deep&&edge<-.08&&!strong) enter=0
    const blocker=['A5s','A4s','A3s'].includes(h)
    raise=strong?.96:t===0?.81:t===1?.46:blocker?.38:blind?.085:.16
    if(!deep&&v.raises===1&&!strong) {
      const light=read?.three||0
      if(t>=2) {
        raise=clip(raise+light*(blocker?.35:.17))
        if(blocker&&light>0) enter=clip(enter+.33*light)
      }
    }
    if(deep&&t>0) raise=0
    else raise=clip(raise+aggression*.42+(ip?0:.04))
    amount=v.current*((v.raises===1?(ip?3:3.9):(ip?2.24:2.55))+.7*limpers)
    if(amount>v.max*.38) amount=v.max
  }
  if(!v.canRaise) raise=0
  return {weights:[1-enter,enter*(1-raise),enter*raise],sizes:[clip(round(amount),v.min,v.max)]}
}
function post(v,sim,sizes,loose,aggro,first) {
  const {eq,ev,called}=sim
  const P=v.cost+v.pot
  const future=v.street<3&&v.current<v.max
  const realization=future?1-(first?.115:.052)*(1-eq):1
  const passive=eq*P*realization-v.cost
  const values=[v.cost?0:-Infinity,passive+(v.cost?.011*loose*P:0)]
  for(let i=0;i<sizes.length;i++) {
    const risk=(sizes[i]-v.current)/P
    // A response model with no future raises overvalues large thin bets.
    const penalty=(1-eq)*(.044+.08*risk)*called[i]+(1-eq)*Math.max(0,risk-.72)*.12
      +(eq<.32&&v.street<3?.043:0)+(v.cost&&eq<.45?.066:0)
    values.push(ev[i]+P*(aggro*.115-penalty))
  }
  const max=Math.max(...values), temperature=.032*P
  const weights=values.map(x=>max-x>.16*P?0:Math.exp((x-max)/temperature))
  return {weights,values}
}
// Blend a bounded response to observed calling habits into the river policy.
// Use all compatible holdings, with the same public range and legal bet sizes
// as the solver. Negative signals suppress extra bluffs with weak hands.
function riverResponse(v,model,game,sizes) {
  const read=v.opponents[0].read
  if(!sizes.length||!read) return
  const shifts=sizes.map(t=>((t-v.current)/(v.pot+v.cost)>=.75?read.large:read.fold)||0)
  const fraction=.36*Math.max(...shifts.map(Math.abs))
  if(!fraction) return
  const {rows,hero,others}=model
  const chance=responses(v,rows,sizes)[0]
  const gains=sizes.map(()=>0)
  let mass=0
  for(let j=0;j<rows.length;j++) {
    const r=rows[j]
    if(v.hand.includes(r.a)||v.hand.includes(r.b)) continue
    const share=(1+Math.sign(rows[hero].value-r.value))*.5
    const w=others[0][j]
    mass+=w
    for(let k=0;k<sizes.length;k++) {
      const extra=sizes[k]-v.current
      const net=share*(v.pot+v.cost+2*extra)-v.cost-extra
      gains[k]+=w*(v.pot+chance[j][k]*(net-v.pot))
    }
  }
  const P=v.pot+v.cost
  const values=[v.cost?0:-Infinity,game.eq*P-v.cost,...gains.map(x=>x/mass)]
  const peak=Math.max(...values)
  const w=values.map(x=>Math.exp((x-peak)/(.055*P)))
  if(game.eq<.42) {
    for(let k=0;k<shifts.length;k++) {
      if(shifts[k]<0) w[k+2]=Math.min(w[k+2],game.weights[k+2]*w[1]*(1+shifts[k]))
    }
  }
  const total=w.reduce((a,b)=>a+b,0)
  if(total>0) game.weights=game.weights.map((p,i)=>p*(1-fraction)+fraction*w[i]/total)
}

export function evaluate(v,loose=0,aggro=0,rng=entropy()) {
  const model=ranges(v)
  const first=v.opponents.some(o=>after(o.pos,v.pos)&&o.stack)
  let sizes=v.street?candidateSizes(v):[]
  if(v.street===3&&v.opponents.length===1) {
    const {rows,hero,own,others}=model
    const game=riverGame(rows,hero,own,others[0],v,sizes,first)
    if(!sizes.length) {
      let win=0,tie=0,total=0
      for(let i=0;i<rows.length;i++) {
        const r=rows[i]
        if(v.hand.includes(r.a)||v.hand.includes(r.b)) continue
        total+=others[0][i]
        if(rows[hero].value>r.value) win+=others[0][i]
        else if(rows[hero].value===r.value) tie+=others[0][i]
      }
      game.weighted={win:win/total,tie:tie/total}
    }
    riverResponse(v,model,game,sizes)
    if(game.eq>1-1e-9) {
      game.weights[0]=0
      if(!game.weights.some(w=>w>0)) game.weights[1]=1
    }
    return {...game,count:990,sizes,method:'河牌枚举'}
  }
  const samples=v.street?7200:v.raises?3600:2000
  const sim=simulate(v,model,sizes,samples,rng)
  const policy=v.street?post(v,sim,sizes,loose,aggro,first):pre(v,sim.eq,loose,aggro)
  return {...sim,sizes,...policy,method:v.street===2&&v.opponents.length===1?'转牌枚举':'范围模拟'}
}

export class Player {
  constructor(id,loose,aggro) {Object.assign(this,{id,loose,aggro})}
  decide(v) {
    const start=performance.now(), rng=entropy()
    const {weights,sizes,count,method,iterations}=evaluate(v,this.loose,this.aggro,rng)
    let roll=rng()*weights.reduce((sum,w)=>sum+w,0), j=0
    while(j<weights.length-1&&(roll-=weights[j])>=0) j++
    const info={method,count,iterations,ms:Math.max(1,Math.round(performance.now()-start))}
    if(v.reasons) info.read=v.reasons
    return [j===0?'fold':j===1?'call':'raise',j>=2?sizes[j-2]:0,info]
  }
}
