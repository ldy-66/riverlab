import {test} from 'node:test'
import assert from 'node:assert/strict'
import {deal,act,observe,deck,face} from '../poker.js'
import {opponentView,profile} from '../memory.js'
import {evaluate} from '../engine.js'
function river(i=1) {
  const g=deal(4)
  while(g.street!==3) act(g,g.turn===0&&!g.street?'raise':g.turn===0||g.turn===i?'call':'fold',250)
  return g
}
function habit(folds,i=1,size=600) {
  const g=river(i)
  act(g,'raise',size)
  act(g,folds?'fold':'call')
  return {pos:g.players[0].pos,log:g.log}
}
const cards=s=>s.split(' ').map(t=>deck.find(c=>face(c)===t))
import {bots} from '../agents.js'
import {openVault,persist} from '../vault.js'
const repeat=(h,n)=>Array(n).fill(h)
test('同类机会不足三次不启用，按实际行动计数，不重复统计本手',()=>{
  const h=habit(true)
  assert.equal(profile(1,[h,h]).big.signal,0)
  assert.ok(profile(1,[h,h,h]).big.signal>0)
  const checked=habit(false,1,100)
  const stats=profile(1,[h,checked])
  assert.deepEqual([stats.big.hits,stats.big.n,stats.river.n,stats.bet.n],[1,1,2,4])
  const g=river()
  act(g,'raise',600)
  act(g,'fold')
  assert.equal(profile(1,[h],g).big.n,1)
  assert.equal(profile(1,repeat(h,320)).big.n,300)
})
test('用户行动即时更新，盲注不计入主动入池，放弃后取消针对',()=>{
  const g=deal(2)
  assert.equal(profile(1,[],g).enter.n,0)
  while(g.turn!==5) act(g,'fold')
  act(g,'raise',300)
  assert.equal(profile(5,[],g).steal.n,0)
  act(g,'fold')
  const h={pos:'BB',log:g.log}
  assert.equal(profile(5,[h]).steal.hits,1)
  assert.equal(profile(5,[h]).enter.hits,0)
  const live=deal()
  act(live,'raise',250)
  const two=[{pos:'UTG',log:live.log},{pos:'UTG',log:live.log}]
  assert.equal(profile(1,two).open.signal,0)
  assert.equal(opponentView(live,two).reasons.open,1)
  act(live,'raise',800)
  while(live.turn!==0) act(live,'fold')
  act(live,'fold')
  assert.equal(profile(1,[{pos:'UTG',log:live.log}]).three.hits,1)
  const out=deal()
  act(out,'fold')
  assert.deepEqual(opponentView(out,repeat(h,20)),observe(out))
})
test('反复弃盲后对手扩大偷盲范围，反复放弃开池后对手增加再加注',()=>{
  function steal() {
    const g=deal(2)
    while(g.turn!==5) act(g,'fold')
    return g
  }
  const g=steal(),past=steal()
  g.players[5].hand=cards('K♥ 8♠')
  act(past,'raise',300)
  act(past,'fold')
  const folds=repeat({pos:'BB',log:past.log},12)
  const active=evaluate(opponentView(g,folds))
  const cold=evaluate(observe(g))
  assert.ok(active.weights[2]>cold.weights[2])
  const raised=deal()
  act(raised,'raise',250)
  const v=structuredClone(raised)
  v.players[1].hand=cards('A♥ 5♥')
  act(raised,'raise',800)
  while(raised.turn!==0) act(raised,'fold')
  const call=structuredClone(raised)
  act(raised,'fold')
  act(call,'call')
  const vs=h=>evaluate(opponentView(v,repeat({pos:'UTG',log:h.log},15))).weights[2]
  assert.ok(vs(raised)>vs(call))
})
test('同一牌面下，五个对手都按历史调整河牌下注，关闭学习恢复基线',()=>{
  for(let i=1;i<=5;i++) {
    const g=river(i)
    g.board=cards('A♣ 8♣ 7♥ 3♠ 2♦')
    g.players[i].hand=cards('Q♥ J♦')
    const folds=repeat(habit(true,i),12),calls=repeat(habit(false,i),12)
    const vsFold=opponentView(g,folds),vsCall=opponentView(g,calls)
    assert.deepEqual(opponentView(g,folds,false),observe(g))
    const p=evaluate(vsFold),q=evaluate(vsCall)
    assert.ok(p.weights[1]+.1<q.weights[1])
    assert.ok(Math.abs(p.weights.reduce((a,b)=>a+b,0)-1)<1e-9)
    assert.equal(bots[i].decide(vsFold)[2].read.big,1)
    console.log('seat',i,'river bet % vs folds / calls', ...[p,q].map(r=>((1-r.weights[1])*100).toFixed(1)))
  }
})
test('近期行动能够逆转旧倾向，Rex 比 Echo 更快改变，直接交手权重更大',()=>{
  const a=habit(true,1),b=habit(false,1)
  const list=[...repeat(b,25),...repeat(a,70)]
  assert.ok(profile(4,list).big.signal<0)
  assert.ok(profile(5,list).big.signal>0)
  assert.ok(profile(1,[a]).big.total>profile(2,[a]).big.total)
  assert.ok(profile(5,[...repeat(b,80),...repeat(a,30)]).big.signal<0)
})
test('观察不采集私牌、未来牌、评分或账号。历史读取仅通过当前账号',async()=>{
  const h=habit(true)
  const g=river()
  const before=opponentView(g,repeat(h,5))
  g.cards.reverse()
  g.players[0].hand=[10,11]
  Object.assign(h,{hand:[10,11],net:300,score:5,name:'private',reviews:['private']})
  assert.deepEqual(opponentView(g,repeat(h,5)),before)
  const store=new Map()
  const original=Object.getOwnPropertyDescriptor(globalThis,'localStorage')
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
    getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v)
  }})
  try {
    const a=await openVault('alice','memory-test',true,[])
    await persist(a.v,repeat(h,7))
    const b=await openVault('bill','memory-test',true,[])
    assert.equal(profile(2,b.history).big.n,0)
    const restored=await openVault('alice','memory-test',false,[])
    assert.equal(profile(2,restored.history).big.hits,7)
    assert.deepEqual(profile(2,restored.history),profile(2,repeat(h,7)))
  } finally {
    if(original) Object.defineProperty(globalThis,'localStorage',original)
    else delete globalThis.localStorage
  }
})
