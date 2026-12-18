import test from 'node:test'
import assert from 'node:assert/strict'
import {deck,face} from '../poker.js'
import {Coach} from '../agents.js'
import {draftLink,reviewDraft} from '../review-draft.js'

const cards=text=>text.split(' ').map(faceText=>deck.find(c=>face(c)===faceText))
const spot={street:3,hand:cards('3♥ 2♦'),board:cards('T♣ J♣ Q♣ K♣ A♣'),pos:'BTN',actions:[],raises:1,
  cost:9400,current:9400,bet:0,pot:10600,max:9400,min:9400,canRaise:false,
  opponents:[{pos:'BB',actions:[{street:3,kind:'raise',amount:9400,pot:1200,cost:0,facing:0}],stack:0,bet:9400}]}
const coach=new Coach()
test('公共皇家同花顺，跟注分池比弃牌多得 6 BB',()=>{
  const a=coach.analyze(spot)
  assert.equal(a.callEV,600)
  assert.equal(a.eq,50)
  assert.equal(a.mix.call,100)
  assert.equal(coach.grade(a,'call',0).score,100)
  assert.ok(coach.grade(a,'fold',0).score<100)
})
test('河牌面对全下，必胜和极弱牌按收益选择',()=>{
  const board=cards('A♣ K♣ Q♣ 5♥ 8♠')
  const best=coach.analyze({...spot,hand:cards('J♣ T♣'),board})
  assert.equal(best.callEV,spot.pot)
  assert.equal(best.mix.call,100)
  const bad=coach.analyze({...spot,board})
  assert.ok(bad.callEV<0)
  assert.equal(bad.mix.fold,100)
  assert.equal(coach.grade(bad,'fold',0).score,100)
})
test('复盘草稿只传该手行动当时所见信息，忽略账号、对手暗牌和弃牌后牌面',()=>{
  const h={depth:100,hand:spot.hand,board:spot.board,shown:[{pos:'BTN'},{pos:'BB',hand:cards('7♥ 7♦')}],
    name:'privateUser',password:'privatePassword',reviews:[{cost:100,pot:150},{cost:200,pot:450}],
    log:[{i:0,kind:'raise',street:0,amount:250},{i:1,kind:'call',amount:150,street:0},
      {i:1,kind:'raise',street:1,amount:200},{i:0,kind:'fold',street:1},{i:1,street:2,kind:'raise',amount:800}]}
  const draft=reviewDraft(h), url=new URL(draftLink(draft))
  assert.match(draft,/翻牌 T♣ J♣ Q♣/)
  assert.match(draft,/底池4.5，需补2/)
  assert.doesNotMatch(draft,/7♥|7♦|K♣|A♣|private|转牌/)
  assert.equal(url.protocol,'codex:')
  assert.equal(url.host,'new')
  assert.deepEqual([...url.searchParams],[['prompt',draft]])
})
