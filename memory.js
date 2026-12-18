import {observe,positions} from './poker.js'

// Half-life (hands), prior sample size, and response to each type of evidence.
// Seat order: Blaze, Frost, Mochi, Rex, Echo.
export const styles=[null,
  {half:32,prior:8,pre:1.12,pressure:1.05,defense:.88,focus:'主动争夺盲注，针对频繁开池增加防守'},
  {half:80,prior:12,pre:.85,pressure:.82,defense:1.15,focus:'关注你的加注范围，谨慎调整防守'},
  {half:55,prior:10,pre:.72,pressure:.64,defense:1.24,focus:'根据你的下注频率调整跟注范围'},
  {half:18,prior:6,pre:1.05,pressure:1.24,defense:1,focus:'侧重近期弃牌率，快速调整施压频率'},
  {half:120,prior:16,pre:.64,pressure:.62,defense:.72,focus:'重视长期样本，小幅偏离基础策略'}
]
// Training priors, not targets for the human or population estimates.
export const metrics={
  enter:['主动入池',.27,'放宽对你入池范围的估计','收紧对你入池范围的估计','pre'],
  open:['率先加注',.25,'扩大对你开池的防守','谨慎应对你的开池','pre'],
  steal:['盲位遇偷盲弃牌',.54,'增加偷盲','减少边缘偷盲','pre'],
  three:['开池后遇再加注弃牌',.53,'增加诈唬再加注','再加注更偏价值牌','pre'],
  bet:['翻后有机会时下注',.44,'增加抓诈唬的防守','尊重你的主动下注','defense'],
  facing:['翻后面对下注弃牌',.4,'增加施压','减少诈唬，扩大价值下注','pressure'],
  flop:['翻牌面对下注弃牌',.4,'增加翻牌施压','减少翻牌诈唬','pressure'],
  turn:['转牌面对下注弃牌',.42,'增加转牌施压','减少转牌诈唬','pressure'],
  river:['河牌面对下注弃牌',.46,'增加河牌诈唬','减少河牌诈唬，侧重价值','pressure'],
  big:['河牌面对大注弃牌',.54,'增加河牌大额施压','大注更偏价值牌','pressure']
}
const byStreet=['','flop','turn','river']
const limit=x=>Math.max(-1,Math.min(1,x))
const late=p=>['CO','BTN','SB'].includes(p)
const blind=p=>p==='SB'||p==='BB'

// Only public actions are read. Reconstruct bet levels for older saved hands
// whose event format predates cost, facing and pot. Exclude forced blinds.
function observeActions(log,pos,report,seats) {
  let street=0, raises=0, aggressor=-1, first=true, limped=false, opened=false
  let pot=0, level=100, large=false, steal=false
  const bets=Array(6).fill(0)
  for(const e of log) {
    if(e.street!==street) {
      street=e.street
      level=raises=0
      aggressor=-1
      bets.fill(0)
    }
    const i=e.i, raise=e.kind==='raise', fold=e.kind==='fold'
    const cost=level-bets[i]
    if(e.kind!=='blind'&&i===0) {
      if(!street) {
        if(first) {
          report('enter',raise||e.kind==='call'&&e.amount>0,aggressor)
          if(!raises&&!limped&&pos!=='BB') {
            report('open',raise,-1)
            opened=raise
          }
          if(steal&&raises===1&&!limped&&(blind(pos)||seats?.[0]==='BTN'&&seats.filter(Boolean).length===2)) report('steal',fold,aggressor)
        } else if(opened&&raises===2) report('three',fold,aggressor)
        first=false
      } else if(cost>0) {
        report('facing',fold,aggressor)
        report(byStreet[street],fold,aggressor)
        if(street===3&&large) report('big',fold,aggressor)
      } else report('bet',raise,-1)
      if(fold) break
    }
    if(raise) {
      large=(e.amount-level)>=.75*(pot+cost)
      if(!street&&!raises) steal=!limped&&late(seats?.[i]??positions[(positions.indexOf(pos)+i)%6])
      raises++
      aggressor=i
      level=e.amount
    } else if(!street&&e.kind==='call'&&e.amount) limped=true
    const added=raise?e.amount-bets[i]:e.amount||0
    bets[i]+=added
    pot+=added
  }
}

export function profile(seat,history,current=null) {
  const style=styles[seat]
  const stats=Object.fromEntries(Object.keys(metrics).map(k=>[k,{n:0,hits:0,total:0,yes:0}]))
  function ingest(log,pos,age,seats) {
    const w=2**(-age/style.half)
    observeActions(log,pos,(key,hit,against)=>{
      const weight=w*(against===seat?1.5:1)
      const s=stats[key]
      s.n++
      s.total+=weight
      if(hit) {s.hits++;s.yes+=weight}
    },seats)
  }
  const live=current&&!current.done
  if(live) ingest(current.log,current.players[0].pos,0,current.players.map(p=>p.pos))
  for(let i=0;i<Math.min(history.length,300);i++) {
    const h=history[i]
    ingest(h.log,h.pos,i+(live?1:0),h.seats)
  }
  for(const [key,s] of Object.entries(stats)) {
    const [,base,,,group]=metrics[key]
    s.rate=(s.yes+base*style.prior)/(s.total+style.prior)
    // Require three actual opportunities, even with extra weight on direct encounters.
    const signal=s.n>=3?(s.rate-base)*3.4*style[group]:0
    s.signal=Math.abs(signal)<.055?0:limit(signal)
  }
  return stats
}

export function adjustment(key,sign) {
  return metrics[key][sign>0?2:3]
}

// Only the compact read for this seat is passed to the worker. The coach
// receives the ordinary observe() view without historical features.
export function opponentView(g,history,enabled=true) {
  const v=observe(g)
  const user=v.opponents.find(o=>o.pos===g.players[0].pos)
  if(!enabled||!user||!g.turn) return v
  const stats=profile(g.turn,history,g)
  const read={}, reasons={}
  const use=key=>{
    const x=stats[key].signal
    if(x) reasons[key]=Math.sign(x)
    return x
  }
  const pre=user.actions.filter(a=>a.street===0)
  if(pre.some(a=>a.kind==='call'&&a.amount)) read.enter=use('enter')
  const opening=pre.some(a=>a.kind==='raise'&&a.facing<=100)
  if(opening) read.open=use('open')
  if(!v.street) {
    if(!v.raises&&late(v.pos)&&blind(user.pos)&&!v.opponents.some(o=>o.actions.length)) {
      read.steal=use('steal')
    }
    if(v.raises===1&&v.canRaise&&user.bet===v.current&&opening) {
      read.three=use('three')
    }
  } else {
    if(user.actions.some(a=>a.street&&a.kind==='raise'&&!a.facing)) read.bet=use('bet')
    if(v.canRaise&&user.stack>0) {
      const street=byStreet[v.street]
      // Sparse street-specific observations back off to all postflop decisions.
      const local=stats[street].n>=3
      read.fold=local?.72*use(street)+.28*use('facing'):.55*use('facing')
      read.large=v.street===3&&stats.big.n>=3?.8*use('big')+.2*read.fold:read.fold
    }
  }
  if(Object.keys(reasons).length) {
    user.read=read
    v.reasons=reasons
  }
  return v
}
