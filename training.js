import {streets} from './poker.js'

// Count only heads-up responses on this street to the user's opening bet.
// Reading the log up to the response avoids selecting only showdowns.
export function opponentRead(history,seat,street) {
  if(!seat||!street) return
  let n=0,folds=0,raises=0
  for(const h of history.slice(0,300)) {
    const active=new Set(h.seats?h.seats.flatMap((p,i)=>p?[i]:[]):[0,1,2,3,4,5])
    for(let j=0;j<h.log.length;j++) {
      const e=h.log[j]
      if(e.kind==='fold') active.delete(e.i)
      if(e.street!==street||e.i!==0||e.kind!=='raise'||e.facing!==0||active.size!==2) continue
      const reply=h.log[j+1]
      if(reply?.i===seat&&reply.street===street) {
        n++
        if(reply.kind==='fold') folds++
        if(reply.kind==='raise') raises++
      }
      break
    }
  }
  return {seat,n,folds,raises}
}

export function scene(v) {
  if(v.cost&&!v.canRaise&&v.opponents.length===1) return streets[v.street]+' · 全下跟弃'
  if(v.street) return streets[v.street]+(v.cost?' · 面对下注':' · 过牌或下注')
  if(v.raises>1) return '翻前 · 再加注底池'
  if(v.raises) return v.pos==='BB'?'翻前 · 大盲防守':'翻前 · 面对加注'
  return v.opponents.some(o=>o.actions.some(e=>e.amount))?'翻前 · 有人跟入':'翻前 · 首次入池'
}
export function focus(r) {
  if(r.kind==='showdown') return '先算跟注额占跟注后底池的比例，再估计对方有多少强牌和诈唬。'
  if(!r.street) return r.pos==='BB'?'比较补齐大盲所需的价格，注意开池位置和加注大小。':
    '先数身后还有几个人，再看有效筹码。越早行动，越要留意身后的再加注。'
  if(r.cost) return '跟注能赢哪些下注牌？如果加注，会不会只留下比你强的牌？'
  return '下注前先列出愿意跟注的弱牌，再列出可能被逼走的强牌。两类都少时，考虑过牌。'
}
export function report(history) {
  const pool=history.slice(0,300)
  const rows=pool.flatMap((h,i)=>h.reviews.flatMap((r,j)=>r.version===2?[{i,j,r}]:[]))
  const measured=rows.filter(x=>x.r.gap!==undefined)
  const groups=new Map()
  for(const row of rows) {
    const {r}=row
    const key=r.scene
    if(!groups.has(key)) groups.set(key,{key,count:0,graded:0,misses:0,evCount:0,gap:0,items:[]})
    const g=groups.get(key)
    g.count++
    g.items.push(row)
    if(Number.isFinite(r.score)) {
      g.graded++
      if(r.score<95) g.misses++
    }
    if(r.gap!==undefined) {g.evCount++;g.gap+=r.gap}
  }
  const priority=(a,b)=>b.misses-a.misses||b.gap-a.gap||b.count-a.count
  const order=(a,b)=>(a.r.score??101)-(b.r.score??101)||(b.r.gap||0)-(a.r.gap||0)
  const areas=[...groups.values()].sort(priority)
  for(const area of areas) area.items.sort(order)
  const positions=new Map()
  for(const h of pool) {
    const key=h.count===2?'单挑 '+h.pos:h.pos
    if(!positions.has(key)) positions.set(key,{key,n:0,entered:0,raised:0})
    const p=positions.get(key)
    const actions=h.log.filter(e=>!e.i&&!e.street&&e.amount>0)
    p.n++
    if(actions.some(e=>e.kind==='call'||e.kind==='raise')) p.entered++
    if(actions.some(e=>e.kind==='raise')) p.raised++
  }
  return {rows:rows.sort(order),areas,positions:[...positions.values()],measured:measured.length,
    gap:measured.reduce((sum,x)=>sum+x.r.gap,0)}
}
