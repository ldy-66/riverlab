import test from 'node:test'
import assert from 'node:assert/strict'
import {deal,act,observe,deck,face} from '../poker.js'
import {combo} from '../ranges.js'
import {reference,openingHistory} from '../preflop.js'
import {classes,lines} from '../preflop-data.js'
import {Coach} from '../agents.js'
import {grade} from '../decision.js'
import {report} from '../training.js'

const coach=new Coach()
const cards=s=>s.split(' ').map(t=>deck.find(c=>face(c)===t))
const hands=new Map()
for(const a of deck) for(const b of deck) if(a<b) {
  const key=combo([a,b])
  if(!hands.has(key)) hands.set(key,[])
  hands.get(key).push([a,b])
}
function reach(to,from,amount) {
  const g=deal()
  while(g.players[g.turn].pos!==to) {
    if(g.players[g.turn].pos===from) act(g,'raise',amount??(from==='SB'?300:250))
    else act(g,'fold')
  }
  return observe(g)
}
test('五个首开位和十五个面对开池位，逐一核对每类底牌、动作、EV 和花色对称性',()=>{
  assert.equal(Object.keys(lines).length,20)
  assert.equal(hands.size,169)
  let cases=0
  for(const [key,line] of Object.entries(lines)) {
    const [p,q]=key.split('-')
    const v=q?reach(q,p):reach(p)
    for(const [h,combos] of hands) {
      const i=classes.indexOf(h)
      assert.ok(i>=0)
      const a=reference({...v,hand:combos[0]})
      assert.equal(a.ref.key,key)
      assert.equal(a.ref.exact,true)
      assert.ok(a.target>=v.min&&a.target<=v.max)
      assert.equal(a.mix.raise+a.mix.call+a.mix.fold,100)
      assert.equal(a.choices[0].ev,0)
      for(const c of a.choices) {
        assert.ok(Number.isFinite(c.ev))
        if(c.k!=='fold')assert.equal(c.raw,line[c.k+'EV'][i])
        if(a.mix[c.k]>0)assert.equal(grade({...v,...a},c.k,c.amount).score,100)
      }
      for(const hand of combos) {
        const r=reference({...v,hand})
        assert.deepEqual(r.mix,a.mix)
        assert.equal(r.top.ev,a.top.ev)
        cases++
      }
    }
  }
  assert.equal(cases,26520)
})
test('复测首入池选择与对照，六人枪口位开池率按 1326 种组合加权',()=>{
  const v=reach('UTG')
  const examples=[['A♠ T♥',522],['6♠ 6♥',2156],['K♠ J♥',458],['T♠ 9♠',-31],['3♥ 9♦',null]]
  for(const [s,value] of examples) {
    const a=coach.analyze({...v,hand:cards(s)})
    assert.equal(a.ref.width,16.03)
    if(value!==null) {
      assert.equal(a.choices.at(-1).raw,value)
      assert.equal(coach.grade(a,'raise',250).score,100)
      if(value>0)assert.equal(a.top.k,'raise')
    } else assert.equal(a.top.k,'fold')
  }
  assert.equal(coach.analyze({...reach('HJ','UTG'),hand:cards('A♠ T♥')}).top.k,'fold')
  const blind=coach.analyze({...reach('BB','SB'),hand:cards('7♣ A♥')})
  assert.equal(blind.top.k,'call')
  assert.equal(blind.top.raw,13586)
  assert.equal(coach.grade(blind,'call').score,100)
})
test('非标准开池、跟入、短码、再加注和单挑不会误套翻前基准',()=>{
  assert.equal(reference(reach('BB','BTN',225)),undefined)
  const g=deal()
  act(g,'call')
  assert.equal(reference(observe(g)),undefined)
  const h=deal()
  act(h,'raise',250);act(h,'raise',750)
  assert.equal(reference(observe(h)),undefined)
  assert.equal(reference(observe(deal(1,20))),undefined)
  const v=reach('BTN')
  assert.equal(reference({...v,count:2}),undefined)
  assert.equal(reference({...v,max:9600}).ref.exact,false)
})
test('未覆盖的金额或跛入不伪造EV、不当成零分，重练仍可对照基准',()=>{
  const a=coach.analyze({...reach('UTG'),hand:cards('A♠ T♥')})
  for(const r of [coach.grade(a,'raise',310),coach.grade(a,'call')]){
    assert.equal(r.score,null)
    assert.equal(r.gap,undefined)
    assert.equal(r.leak,'')
    assert.equal(grade(r,'raise',250).score,100)
    const stats=report([{pos:'UTG',reviews:[r],log:[]}])
    assert.equal(stats.areas[0].misses,0)
    assert.equal(stats.measured,0)
  }
})
test('同位置、人数与尺度的个人记录单列，不用无关样本或结果改写策略',()=>{
  const a=coach.analyze(reach('UTG'))
  const one={pos:'UTG',count:6,log:[{i:0,kind:'raise',street:0,amount:250},{i:1,kind:'fold',street:0}]}
  const more={...one,log:[...one.log,{i:2,kind:'raise',street:0,amount:800}]}
  assert.deepEqual(openingHistory([one,more,{...one,pos:'HJ'},{...one,count:5},{...one,log:[{...one.log[0],amount:300}]}],a),
    {n:2,walk:1,three:1})
})
