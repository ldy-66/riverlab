export const positions = ['BTN','SB','BB','UTG','HJ','CO']
export const streets = ['翻牌前','翻牌','转牌','河牌']
export const types = ['高牌','一对','两对','三条','顺子','同花','葫芦','四条','同花顺']
export const ranks = '23456789TJQKA', suits = '♠♥♣♦'
export const face = c => ranks[c%13]+suits[Math.floor(c/13)]
export const deck = Array.from({length:52},(_,i)=>i)
export const bb = n => String(n/100)
export const round = n => Math.round(n/25)*25

// A fresh random stream for shuffling. Rejection avoids modulo bias.
function randomIndex(n) {
  const limit = 2**32 - (2**32 % n)
  let x
  do x = crypto.getRandomValues(new Uint32Array(1))[0]
  while (x>=limit)
  return x%n
}
export function shuffle() {
  const cards = deck.slice()
  for(let i=51;i>0;i--) {
    const j=randomIndex(i+1)
    ;[cards[i],cards[j]]=[cards[j],cards[i]]
  }
  return cards
}

function straight(mask) {
  if(mask & 1<<14) mask |= 2
  for(let h=14; h>=5; h--) if(((mask>>(h-4))&31)===31) return h
  return 0
}
// Lexicographic ordering encoded as category and five 4-bit kickers.
export function rank(cards) {
  const counts=new Uint8Array(15), flush=new Uint8Array(4), masks=[0,0,0,0]
  let mask=0
  for(const c of cards) {
    const r=c%13+2, s=Math.floor(c/13)
    counts[r]++
    flush[s]++
    masks[s]|=1<<r
    mask|=1<<r
  }
  function top(m,n) {
    let val=0
    for(let i=14; i>=2 && n; i--) if(m&1<<i) {
      val=val*16+i
      n--
    }
    return val
  }
  let quad=0, trip=0, p=0, q=0, f=0
  for(let i=0;i<4;i++) if(flush[i]>=5) f=masks[i]
  if(f && straight(f)) return 8*2**20+straight(f)
  for(let i=14;i>=2;i--) {
    if(counts[i]===4) quad=i
    else if(counts[i]===3&&!trip) trip=i
    else if(counts[i]>=2) {
      if(!p) p=i
      else if(!q) q=i
    }
  }
  if(quad) return 7*2**20+quad*16+top(mask^(1<<quad),1)
  if(trip&&p) return 6*2**20+trip*16+p
  if(f) return 5*2**20+top(f,5)
  const hi=straight(mask)
  if(hi) return 4*2**20+hi
  if(trip) return 3*2**20+trip*256+top(mask^(1<<trip),2)
  if(q) return 2*2**20+p*256+q*16+top(mask^(1<<p)^(1<<q),1)
  if(p) return 2**20+p*4096+top(mask^(1<<p),3)
  return top(mask,5)
}
export const category = cards => types[rank(cards)>>20]
export const pot = g => g.players.reduce((t,p)=>t+p.total,0)
export const active = g => g.players.filter(p=>!p.out)
function pay(p,n) {
  p.stack-=n
  p.bet+=n
  p.total+=n
}
export function deal(id=1,depth=100,state=null) {
  const cards=shuffle(), starting=state?.stacks.slice()??Array(6).fill(depth*100)
  const alive=starting.map((n,i)=>n>0?i:-1).filter(i=>i>=0)
  if(!starting[0]||alive.length<2) throw Error('本场已结束')
  const count=alive.length
  const nextSeat=after=>alive.find(i=>i>after)??alive[0]
  // When play becomes heads-up, advance the big blind first so the same
  // seat never pays it twice. The button posts the small blind and acts first.
  const button=!state?(id+2)%6:count===2?nextSeat(nextSeat(state.big)):nextSeat(state.button)
  const small=count===2?button:nextSeat(button), big=nextSeat(small)
  const order=alive.slice(alive.indexOf(button)).concat(alive.slice(0,alive.indexOf(button)))
  const labels=count===2?['BTN','BB']:['BTN','SB','BB',...positions.slice(9-count)]
  const players=starting.map((stack,i)=>({
    i,pos:labels[order.indexOf(i)]??'',stack,bet:0,total:0,out:!stack,eliminated:!stack,acted:null,hand:[],last:''
  }))
  for(let r=0;r<2;r++) for(let j=1;j<=count;j++) players[order[j%count]].hand.push(cards.pop())
  const g={id,depth,starting,count,players,button,small,big,cards,board:[],street:0,current:100,step:100,raises:0,
    match:state?.match??id,handNo:(state?.handNo??0)+1,log:[],reviews:[],turn:big}
  for(const i of [small,big]) {
    const p=players[i]
    pay(p,Math.min(p.stack,i===small?50:100))
    if(!p.stack) p.last='全下'
    g.log.push({i,street:0,text:i===small?'小盲':'大盲',amount:p.bet,kind:'blind'})
  }
  advance(g)
  return g
}
export function nextHand(g) {
  if(!g.done||g.over) throw Error('无法继续下一手')
  return deal(g.id+1,g.depth,{...g,stacks:g.players.map(p=>p.stack)})
}
export function options(g) {
  const p=g.players[g.turn], max=p.stack+p.bet, cost=Math.min(p.stack,g.current-p.bet)
  const min=Math.min(max,g.current+g.step)
  const canRaise=max>g.current && (p.acted===null||g.current-p.acted>=g.step)
    && g.players.some(o=>o!==p&&!o.out&&o.stack+o.bet>g.current)
  // An all-in caller cannot win chips above their own total contribution.
  const eligible=g.players.reduce((s,o)=>s+Math.min(o.total,p.total+p.stack),0)
  return {cost,min,max,canRaise,current:g.current,bet:p.bet,pot:eligible}
}
// Only public information and the acting player's own cards cross the agent boundary.
export function observe(g) {
  const p=g.players[g.turn]
  const actions=i=>g.log.filter(e=>e.i===i&&e.kind!=='blind').map(({compute,...action})=>action)
  return {...options(g),count:g.count,total:p.total,folded:g.players.filter(o=>o.out&&o.total).map(o=>o.total),
    side:active(g).length>2&&active(g).some(o=>!o.stack||o.stack+o.bet<g.current),pos:p.pos,hand:p.hand.slice(),board:g.board.slice(),street:g.street,
    raises:g.raises,actions:actions(p.i),
    opponents:active(g).filter(o=>o!==p).map(o=>({
      pos:o.pos,stack:o.stack,total:o.total,bet:o.bet,actions:actions(o.i)
    }))}
}
export function act(g,kind,amount,showAction=false) {
  if(g.done||g.waiting) throw Error('当前不能行动')
  const p=g.players[g.turn], o=options(g)
  if(kind==='fold'&&o.cost) {
    p.out=true
    p.last='弃牌'
  } else if(kind==='call') {
    pay(p,o.cost)
    p.last=o.cost?'跟注':'过牌'
  } else if(kind==='raise'&&o.canRaise&&Number.isInteger(amount)&&amount>=o.min&&amount<=o.max) {
    pay(p,amount-p.bet)
    g.step=Math.max(g.step,amount-g.current)
    p.last=g.current?'加注':'下注'
    g.current=amount
    g.raises++
  } else throw Error('无效操作')
  if(!p.stack) p.last='全下'
  g.log.push({i:p.i,street:g.street,kind,text:p.last,streetBet:p.bet,pot:o.pot,cost:o.cost,facing:o.current,amount:kind==='raise'?p.bet:kind==='call'?o.cost:0})
  p.acted=g.current
  if(showAction) g.waiting=true
  else advance(g)
}
export function advance(g,showBoard=false) {
  g.waiting=false
  while(true) {
    const live=active(g), able=live.filter(p=>p.stack>0)
    if(live.length===1) return settle(g)
    if(able.length===1) g.current=Math.max(...live.map(p=>p.bet))
    for(let j=1;j<=6;j++) {
      const p=g.players[(g.turn+j)%6]
      if(!p.out&&p.stack&&(p.bet<g.current||p.acted===null&&able.length>1)) {
        g.turn=p.i
        return
      }
    }
    if(g.street===3) return settle(g)
    g.street++
    g.turn=g.button
    g.cards.pop()
    for(let j=0;j<(g.street===1?3:1);j++) g.board.push(g.cards.pop())
    g.current=g.raises=0
    g.step=100
    for(const p of g.players) {
      p.bet=0
      p.acted=null
      if(!p.out) p.last=p.stack?'':'全下'
    }
    if(showBoard&&able.length<=1) {g.waiting=true;return}
  }
}
export function settle(g) {
  const live=active(g)
  const scores=g.players.map(p=>p.out?-1:rank([...p.hand,...g.board]))
  let base=0
  g.awards=[]
  for(const level of [...new Set(g.players.map(p=>p.total))].sort((a,b)=>a-b)) {
    if(!level) continue
    const group=g.players.filter(p=>p.total>=level)
    const pool=(level-base)*group.length
    base=level
    if(group.length===1) {
      group[0].stack+=pool
      group[0].total-=pool
      group[0].bet=Math.max(0,group[0].bet-pool)
      continue
    }
    const best=Math.max(...group.map(p=>scores[p.i]))
    const winners=group.filter(p=>scores[p.i]===best).sort((a,b)=>(a.i+5-g.button)%6-(b.i+5-g.button)%6)
    winners.forEach((p,j)=>{
      const amount=Math.floor(pool/winners.length)+(j<pool%winners.length?1:0)
      p.stack+=amount
      g.awards.push({i:p.i,amount})
    })
  }
  g.winners=[...new Set(g.awards.map(a=>a.i))]
  g.showdown=live.length>1
  g.done=true
  g.net=g.players[0].stack-g.starting[0]
  g.remaining=g.players.filter(p=>p.stack>0).length
  g.over=!g.players[0].stack||g.remaining===1
  g.busted=g.players.filter(p=>!p.eliminated&&!p.stack).map(p=>p.i)
  g.turn=-1
}
