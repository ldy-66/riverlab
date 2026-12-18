import {test} from 'node:test'
import assert from 'node:assert/strict'
import {deck,face,rank,deal,observe,act} from '../poker.js'
import {bots} from '../agents.js'
import {evaluate} from '../engine.js'
const hand=s=>s.split(' ').map(c=>deck.find(i=>face(i)===c))
const spot=(hole,board,changes={})=>({
  pos:'BTN',actions:[],cost:0,current:0,bet:0,pot:1200,max:9400,min:100,canRaise:true,
  hand:hand(hole),board:hand(board),street:hand(board).length-2,
  opponents:[{pos:'BB',actions:[],stack:9400,bet:0}],...changes
})
test('所有对手都计算翻前范围。早位 72o 弃牌、AA 加注',()=>{
  const v=observe(deal())
  for(const bot of bots.slice(1)) {
    const [move,,info]=bot.decide({...v,hand:hand('7♥ 2♦')})
    assert.equal(move,'fold')
    assert.equal(info.count,2000)
    assert.equal(bot.decide({...v,hand:hand('A♥ A♦')})[0],'raise')
  }
})
test('单挑转牌逐一枚举 1035 × 44，皇家同花顺必胜',()=>{
  const r=evaluate(spot('A♣ K♣','Q♣ J♣ T♣ 4♠'))
  assert.equal(r.count,45540)
  assert.equal(r.eq,1)
  assert.ok(r.sizes.length>=3)
})
test('单挑河牌的组合阻断与逐手穷举结果一致',()=>{
  for(const s of [spot('A♣ 3♠','4♠ 5♠ 6♦ 9♣ K♣'),spot('A♦ Q♥','A♣ 2♥ A♠ 3♠ 5♦'),spot('3♣ 2♦','T♣ J♣ Q♣ K♣ A♣')]){
    const pool=deck.filter(c=>![...s.hand,...s.board].includes(c))
    let win=0
    for(const a of pool) for(const b of pool) if(a<b) {
      win+=(1+Math.sign(rank([...s.hand,...s.board])-rank([a,b,...s.board])))*.5
    }
    const r=evaluate(s)
    assert.equal(r.count,990)
    assert.ok(Math.abs(r.eq-win/990)<1e-9)
    assert.ok(Math.abs(r.weights.reduce((a,b)=>a+b,0)-1)<1e-8)
    assert.equal(r.iterations,120)
    assert.equal(r.weights[0],0)
  }
})
test('下注历史改变范围，面对全下仅比较跟注与弃牌',()=>{
  const s=spot('A♥ 6♠','A♣ 8♣ 7♥ 3♠ 2♦',{cost:9400,current:9400,pot:10600,canRaise:false})
  const normal=evaluate(s)
  s.opponents[0].actions=[{street:1,kind:'raise',amount:500,pot:600,cost:0,facing:0},
    {street:3,kind:'raise',amount:9400,pot:1200,cost:0,facing:0}]
  assert.ok(evaluate(s).eq<normal.eq)
  assert.deepEqual(evaluate({...s,hand:hand('A♥ A♦')}).weights,[0,1])
  assert.deepEqual(evaluate({...s,hand:hand('4♦ 9♣')}).weights,[1,0])
})
test('其他席位的底牌与牌堆变化不影响河牌策略',()=>{
  const g=deal()
  act(g,'call')
  for(let i=0;i<4;i++) act(g,'fold')
  while(g.street<3) act(g,'call')
  const r=evaluate(observe(g))
  g.players[0].hand=[3,4]
  g.cards.reverse()
  assert.deepEqual(evaluate(observe(g)),r)
})
