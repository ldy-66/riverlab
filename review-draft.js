import {bb,face,positions,streets} from './poker.js'

// Build a draft from the selected completed hand only, with no account
// fields, timestamps, opponent hole cards, final result or coach verdict.
export function reviewDraft(h) {
  if(!h.reviews.length) throw Error('本手没有需要复盘的决策')
  const pos=i=>positions.find(p=>p===h.shown[i].pos)
  const lines=[
    '请用中文复盘这手'+(h.count?h.count+'人桌':'六人桌')+'无限注德州练习。逐街只用当时已知信息，重点讲最值得改进的一步、底池赔率、对手范围和替代打法。标明估算，勿编造求解器频率。只需文字回复。',
    '单位 BB，盲注 0.5/1，'+(h.starting?'起始筹码 '+h.starting.map((s,i)=>s?pos(i)+' '+bb(s):'').filter(Boolean).join('、'):'每人起始 '+Number(h.depth))+'。我在 '+pos(0)+'，手牌 '+h.hand.map(face).join(' ')+'。跟注记补入量，加注记总额。'
  ]
  let decisions=0, street=-1
  for(const e of h.log) {
    if(e.street!==street) {
      street=e.street
      lines.push(streets[street]+' '+h.board.slice(0,street?street+2:0).map(face).join(' ')+' ')
    }
    if(e.kind==='blind') continue
    const action=e.kind==='fold'?'弃':e.kind==='call'?(e.amount?'跟':'过'):'加至'
    let extra=''
    if(e.i===0) {
      const r=h.reviews[decisions++]
      extra='(底池'+bb(r.pot)+'，需补'+bb(r.cost)+')'
    }
    lines[lines.length-1]+=pos(e.i)+extra+action+(e.amount?bb(e.amount):'')+' '
    if(decisions===h.reviews.length) break
  }
  return lines.map(s=>s.trim()).join('\n')
}
export const draftLink=prompt=>'codex://new?prompt='+encodeURIComponent(prompt)
