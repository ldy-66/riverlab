import test from 'node:test'
import assert from 'node:assert/strict'
import {deal,act,options,observe,rank,shuffle,category,deck,face,pot,settle} from '../poker.js'
import {opponentView} from '../memory.js'
import {Coach,bots,solve} from '../agents.js'
const hand=s=>s.split(' ').map(c=>deck.find(i=>face(i)===c))
test('洗牌每副包含 52 张不同的牌，位置每手轮换',()=>{
  for(let r=0;r<1000;r++) assert.deepEqual(shuffle().sort((a,b)=>a-b),deck)
  assert.equal(new Set(deck.slice(0,6).map(i=>deal(i+1).players[0].pos)).size,6)
})
test('牌型与踢脚比较',()=>{
  const examples=['A♥ K♥ T♦ 9♣ 8♣','A♥ A♣ T♦ 9♣ 8♣','A♥ A♣ T♦ T♣ 8♣','A♥ A♣ A♦ T♣ 8♣','A♥ 2♣ 3♦ 4♣ 5♣','T♥ 6♥ 2♥ 4♥ 5♥','A♥ A♣ A♦ T♣ T♥','A♥ A♣ A♦ A♠ T♥','A♥ 2♥ 3♥ 4♥ 5♥']
  examples.forEach((s,i)=>assert.equal(rank(hand(s))>>20,i))
  assert.equal(category(hand('A♥ A♣ A♦ T♣ T♥ T♠ 7♠')),'葫芦')
  assert.ok(rank(hand('6♠ 2♣ 3♦ 4♣ 5♣'))>rank(hand(examples[4])))
  assert.ok(rank(hand('A♣ A♠ T♥ 9♥ 8♥ 7♦ 4♦'))>rank(hand('A♣ A♠ T♥ 9♥ 7♥ 5♦ 4♦')))
  assert.equal(rank(hand('T♣ J♣ Q♣ K♣ A♣ 5♠ 7♠')),rank(hand('T♣ J♣ Q♣ K♣ A♣ 5♣ 7♣')))
})
test('五张牌穷举 2598960 种组合的各牌型数',()=>{
  const totals=Array(9).fill(0)
  for(let a=0;a<48;a++)for(let b=a+1;b<49;b++)for(let c=b+1;c<50;c++)for(let d=c+1;d<51;d++)for(let e=d+1;e<52;e++) totals[rank([a,b,c,d,e])>>20]++
  assert.deepEqual(totals,[1302540,1098240,123552,54912,10200,5108,3744,624,40])
})
test('过牌与完整下注轮、大小盲、最小再加注',()=>{
  const g=deal()
  assert.equal(g.turn,0)
  assert.equal(pot(g),150)
  assert.throws(()=>act(g,'raise',150))
  act(g,'raise',300)
  assert.equal(options(g).min,500)
  for(let i=0;i<5;i++) act(g,'call')
  assert.equal(g.turn,4)
  assert.equal(g.street,1)
  assert.equal(pot(g),1800)
  assert.throws(()=>act(g,'fold'))
  for(let i=0;i<18;i++) act(g,'call')
  assert.equal(g.board.length,5)
  assert.ok(g.done)
})
test('不足最小加注的全下不重新开放加注',()=>{
  const g=deal()
  g.players[1].stack=350
  act(g,'raise',300)
  act(g,'raise',350)
  for(let i=0;i<4;i++) act(g,'fold')
  assert.equal(options(g).canRaise,false)
  assert.equal(options(g).cost,50)
  act(g,'call')
  assert.ok(g.done)
})
test('多个边池、退还超额投入和平分奇数筹码',()=>{
  const g=deal()
  g.board=hand('2♠ 3♣ 7♣ 8♦ T♠')
  const h=['A♥ A♠','K♥ K♣','Q♥ Q♦','J♥ J♦','9♥ 9♦','6♥ 6♦']
  g.players.forEach((p,i)=>{p.hand=hand(h[i]);p.stack=0;p.total=[100,200,300,400,0,0][i];p.out=i>=4})
  settle(g)
  assert.deepEqual(g.players.map(p=>p.stack),[400,300,200,100,0,0])
  assert.equal(pot(g),900)
  const s=deal()
  s.board=hand('T♣ J♣ Q♣ K♣ A♣')
  s.players.forEach((p,i)=>{p.stack=0;p.total=i<3?101:0;p.out=i>=2})
  settle(s)
  assert.deepEqual(s.players.map(p=>p.stack),[152,151,0,0,0,0])
})
test('智能体输入不存在暗牌和牌堆，评分只取决于当时的决策',()=>{
  const g=deal(), v=observe(g), c=new Coach()
  g.players[1].hand=[30,42]
  g.cards.reverse()
  assert.deepEqual(observe(g),v)
  const a=c.analyze(v)
  assert.equal(Object.values(a.mix).reduce((x,y)=>x+y),100)
  assert.deepEqual(c.grade(a,'call'),c.grade(a,'call'))
  const table=solve(.75)
  assert.ok(table.bet.at(-1)>.95)
  assert.ok(table.call[0]<.05)
})
test('模拟 1000 手连续学习对局，验证结算与筹码守恒',()=>{
  const history=[],learning=new Set()
  for(let i=1;i<=1000;i++) {
    const g=deal(i,[40,100,200][i%3])
    for(let j=0;!g.done;j++) {
      assert.ok(j<250)
      const v=opponentView(g,history)
      const [k,n,info]=bots[g.turn||1].decide(v)
      if(info.read) learning.add(g.turn)
      act(g,k,n)
      assert.ok(g.players.every(p=>p.stack>=0))
    }
    assert.equal(g.players.reduce((a,p)=>a+p.stack,0),600*g.depth)
    assert.equal(pot(g),g.awards.reduce((s,a)=>s+a.amount,0))
    history.unshift({pos:g.players[0].pos,log:g.log})
  }
  assert.deepEqual([...learning].sort(),[1,2,3,4,5])
})
