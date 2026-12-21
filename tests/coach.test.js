import test from 'node:test'
import assert from 'node:assert/strict'
import {deal,observe,face,deck} from '../poker.js'
import {Coach} from '../agents.js'
import {grade} from '../decision.js'
import {report,opponentRead} from '../training.js'
import {oddsLesson} from '../odds.js'
const coach=new Coach()
const cards=s=>s.split(' ').map(c=>deck.find(x=>face(x)===c))
const spot={street:3,hand:cards('2♥ 3♦'),board:cards('T♣ J♣ Q♣ K♣ A♣'),pos:'BB',actions:[],raises:0,
  cost:0,current:0,bet:0,pot:1000,max:5000,min:100,canRaise:true,total:500,
  opponents:[{pos:'BTN',actions:[],stack:5000,bet:0,total:500}]}
test('UTG T9s 弃牌和参考加注均不扣分，翻前不虚构损失',()=>{
  const v=observe(deal())
  v.hand=cards('T♠ 9♠')
  const a=coach.analyze(v)
  // The pinned solve prefers folding, but raising loses only 0.0031 BB.
  assert.equal(a.kind,'book')
  assert.equal(a.choices.find(x=>x.k==='raise').raw,-31)
  const r=coach.grade(a,'fold')
  assert.equal(r.score,100)
  assert.equal(r.leak,'')
  assert.equal(r.gap,0)
  assert.equal(coach.grade(a,'raise',250).score,100)
  const big=coach.grade(a,'raise',4500)
  assert.equal(big.score,null)
  assert.equal(big.gap,undefined)
  assert.equal(grade(big,'raise',250).score,100)
})
test('公共皇家同花顺，先行动时过牌和各尺度下注收益相同',()=>{
  const a=coach.analyze(spot)
  assert.equal(a.kind,'river')
  assert.ok(a.choices.length>=4)
  for(const c of a.choices) {
    assert.equal(c.ev,500)
    assert.equal(coach.grade(a,c.k,c.amount).score,100)
  }
})
test('后行动持绝对坚果，过牌收下现有底池，下注收益不超有效后手',()=>{
  const a=coach.analyze({...spot,pos:'BTN',hand:cards('T♣ J♣'),board:cards('2♥ 3♦ Q♣ K♣ A♣'),
    opponents:[{...spot.opponents[0],pos:'BB',stack:80}]})
  assert.equal(a.choices[0].ev,1000)
  const r=coach.grade(a,'raise',5000)
  const bet=r.choices.find(c=>c.amount===5000)
  assert.equal(bet.effective,80)
  assert.ok(bet.ev>=1000&&bet.ev<=1080)
  assert.equal(r.score,100)
})
test('翻牌自定义下注复用整批样本，重练不泄露模拟状态或改写记录',()=>{
  const a=coach.analyze({...spot,street:1,board:spot.board.slice(0,3)})
  assert.equal(a.calc.n,7200)
  const r=coach.grade(a,'raise',617)
  assert.deepEqual(r.calc,a.calc)
  assert.equal(r.choices.length,a.choices.length+1)
  for(const c of a.choices) assert.deepEqual(r.choices.find(e=>e.amount===c.amount),c)
  assert.equal(r.view,undefined)
  assert.equal(r.seed,undefined)
  const saved=structuredClone(r)
  assert.equal(grade(r,r.top.k,r.top.amount).score,100)
  assert.deepEqual(r,saved)
})
test('转牌全下直接比较摊牌收益，保留加权概率明细',()=>{
  const a=coach.analyze({...spot,street:2,board:spot.board.slice(0,4),cost:500,current:500,canRaise:false,
    opponents:[{...spot.opponents[0],bet:500,stack:0}]})
  assert.equal(a.kind,'showdown')
  assert.equal(a.calc.n,45540)
  assert.match(oddsLesson(a,spot.hand),/45,540/)
  const {win,tie}=a.calc.weighted
  assert.equal(a.choices[1].ev,Math.round((win+tie/2)*1500-500))
})
test('多人未跟齐或存在边池时，不把全桌摊牌份额当成 EV',()=>{
  for(const side of [true,false]) {
    const v={...spot,side,cost:100,current:100,min:200,opponents:[spot.opponents[0],{...spot.opponents[0],pos:'CO',bet:100}]}
    const a=coach.analyze(v)
    assert.equal(a.kind,'range')
    assert.equal(coach.grade(a,'call').gap,undefined)
  }
})
test('对手统计只取目标席位单挑回应，个人报告区分旧版并限制最近 300 手',()=>{
  const h={seats:['BTN','','BB','','',''],pos:'BTN',count:2,log:[
    {street:1,i:0,kind:'raise',amount:100,facing:0},{street:1,i:2,kind:'fold'}],reviews:[]}
  const r=coach.grade(coach.analyze(spot),'call')
  const data=Array(301).fill(h)
  data[0]={...h,reviews:[r,{score:5}]}
  assert.equal(opponentRead(data,2,1).folds,300)
  assert.equal(opponentRead(data,1,1).n,0)
  assert.equal(opponentRead([{...h,seats:['SB','BTN','BB']}],2,1).n,0)
  const result=report(data)
  assert.equal(result.rows.length,1)
  assert.equal(result.measured,1)
  assert.equal(result.positions[0].n,300)
  assert.equal(result.positions[0].entered,0)
})
