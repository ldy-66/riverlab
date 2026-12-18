import test from 'node:test'
import assert from 'node:assert/strict'
import {deal,nextHand,options,advance,act,observe,deck,face,pot} from '../poker.js'
import {Coach} from '../agents.js'
import {oddsLesson,drawExample} from '../odds.js'
const cards=text=>text.split(' ').map(s=>deck.find(c=>face(c)===s))
const stacks=g=>g.players.map(p=>p.stack)
const start=(chips,button=5,big=1)=>deal(99,100,{stacks:chips,button,big,match:1,handNo:98})
test('每人 100 BB，跨手保留精确筹码、净赢、盲注与场次',()=>{
  const g=deal()
  assert.equal(g.starting.reduce((a,b)=>a+b),60000)
  act(g,'raise',250)
  while(!g.done) act(g,'fold')
  assert.equal(g.net,150)
  const h=nextHand(g)
  assert.deepEqual(h.starting,stacks(g))
  assert.equal(h.match,1)
  assert.equal(h.handNo,2)
  assert.equal(h.players[0].stack,10050)
  while(!h.done) act(h,'fold')
  assert.equal(h.net,50)
})
test('三人淘汰到单挑，庄家为小盲，翻前先行、翻后后行',()=>{
  const g=start([30000,0,5000,0,25000,0])
  assert.deepEqual(g.players.map(p=>p.pos),['BTN','','SB','','BB',''])
  assert.equal(g.turn,0)
  assert.equal(g.players[1].hand.length,0)
  g.players[0].hand=cards('A♠ A♣')
  g.players[2].hand=cards('K♠ K♣')
  g.cards=cards('9♦ 2♦ 7♠ 2♣ 6♦ 5♠ 3♣ 2♥')
  act(g,'raise',5000)
  act(g,'call')
  act(g,'fold')
  assert.deepEqual(g.busted,[2])
  const h=nextHand(g)
  assert.equal(h.count,2)
  assert.equal(h.small,h.button)
  assert.notEqual(h.big,g.big)
  assert.equal(h.turn,h.button)
  act(h,'call')
  act(h,'call')
  assert.equal(h.turn,h.big)
  while(!h.done) act(h,'call')
  const t=nextHand(h)
  assert.equal(t.big,h.small)
})
test('单挑短码盲注不能超扣，自动结算或仅补实际差额',()=>{
  const a=start([59980,0,20,0,0,0],5,0)
  assert.ok(a.done)
  assert.equal(pot(a),40)
  assert.equal(stacks(a).reduce((a,b)=>a+b),60000)
  const b=start([59930,0,70,0,0,0],5,0)
  assert.equal(options(b).cost,20)
  assert.equal(options(b).canRaise,false)
  act(b,'call')
  assert.equal(pot(b),140)
})
test('单挑大额全下只计算能争取的底池，两种终局都不能继续发牌',()=>{
  for(const lose of [false,true]) {
    const g=start([1000,59000,0,0,0,0],5,1)
    const hero=lose?'K♠ K♣':'A♠ A♣'
    g.players[0].hand=cards(hero)
    g.players[1].hand=cards(lose?'A♠ A♣':'K♠ K♣')
    g.cards=cards('9♦ 2♦ 7♠ 2♣ 6♦ 5♠ 3♣ 2♥')
    act(g,'raise',59000)
    assert.equal(options(g).cost,900)
    assert.equal(options(g).pot,1100)
    act(g,'call')
    assert.equal(pot(g),2000)
    assert.equal(g.over,lose)
    if(lose) assert.throws(()=>nextHand(g))
  }
  const s=start([30000,30000,0,0,0,0])
  s.players[0].hand=cards('A♠ A♣')
  s.players[1].hand=cards('K♠ K♣')
  s.cards=cards('9♦ 2♦ 7♠ 2♣ 6♦ 5♠ 3♣ 2♥')
  act(s,'raise',30000)
  act(s,'call')
  assert.equal(s.players[0].stack,60000)
  assert.ok(s.over)
  assert.throws(()=>nextHand(s))
})
test('逐个展示最后的跟注和全下发牌，结算前不清空下注标记',()=>{
  const g=start([30000,30000,0,0,0,0])
  act(g,'raise',30000,true)
  assert.ok(g.waiting)
  assert.throws(()=>act(g,'call'))
  advance(g,true)
  act(g,'call',0,true)
  assert.equal(g.players[g.turn].bet,30000)
  for(const n of [3,4,5]) {
    advance(g,true)
    assert.ok(g.waiting)
    assert.equal(g.board.length,n)
  }
  advance(g,true)
  assert.ok(g.done)
})
test('每次决策保存当时的模拟明细，可复算独赢率和多人分池份额',()=>{
  const g=deal(), a=new Coach().analyze(observe(g))
  assert.equal(a.calc.outcomes.reduce((s,n)=>s+n),1800)
  const share=a.calc.outcomes.reduce((s,n,i)=>s+(i?n/i:0),0)
  assert.equal(a.eq,Math.round(share/1800*1000)/10)
  assert.match(oddsLesson(a,g.players[0].hand),/独赢率/)
  assert.match(drawExample(cards('A♠ K♠'),cards('2♠ 7♠ 5♥')),/9 ÷ 47 = 19.1%/)
  assert.match(drawExample(cards('8♣ 9♣'),cards('6♦ 7♥ 2♣')),/8 ÷ 47/)
})
test('1000 场不同筹码与边池随机淘汰赛，全程总额不变且无负筹码',()=>{
  let seed=75
  const rnd=()=>((seed=(1664525*seed+1013904223)>>>0)/4294967296)
  for(let n=0;n<1000;n++) {
    let g=deal(n+1)
    while(true) {
      assert.ok(g.handNo<500)
      while(!g.done) {
        const o=options(g)
        if(o.canRaise&&rnd()<.37) act(g,'raise',rnd()<.4?o.max:o.min+Math.floor(rnd()*(o.max-o.min)))
        else act(g,o.cost&&rnd()<.33?'fold':'call')
      }
      assert.equal(stacks(g).reduce((a,b)=>a+b),60000)
      assert.ok(stacks(g).every(n=>n>=0))
      assert.equal(g.net,g.players[0].stack-g.starting[0])
      if(g.over) break
      g=nextHand(g)
    }
  }
})
