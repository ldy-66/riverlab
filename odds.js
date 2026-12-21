import {bb,ranks,suits} from './poker.js'
const pct=x=>(x*100).toFixed(1)+'%'

// A draw counts unseen cards that complete the specified pattern, not wins.
export function drawExample(hand,board) {
  if(board.length!==3&&board.length!==4) return ''
  const known=[...hand,...board], remaining=52-known.length
  const rankSet=new Set(known.map(c=>c%13))
  const flush=suits.split('').findIndex((_,i)=>known.filter(c=>Math.floor(c/13)===i).length===4)
  const candidates=new Set()
  let straight=false
  for(let start=-1;start<=8;start++) {
    const missing=Array.from({length:5},(_,i)=>(start+i+13)%13).filter(r=>!rankSet.has(r))
    if(!missing.length) straight=true
    if(missing.length===1) candidates.add(missing[0])
  }
  let outs,description
  if(flush>=0&&hand.some(c=>Math.floor(c/13)===flush)) {
    outs=9
    description='已见 4 张'+suits[flush]+'，还剩 13 − 4 = 9 张能成同花'
  } else if(!straight&&candidates.size&&new Set(board.map(c=>c%13)).size<4) {
    outs=candidates.size*4
    description='补到 '+[...candidates].map(r=>ranks[r]).join(' 或 ')+' 能成顺子，共 '+outs+' 张'
  } else return ''
  const miss=remaining-outs
  const both=board.length===3?'。两张内至少命中一次 ≈ 1 − '+miss+'/47 × '+(miss-1)+'/46 = '+pct(1-miss/47*(miss-1)/46):''
  return description+'。未见 52 − '+known.length+' = '+remaining+' 张，下一张命中约 '+outs+' ÷ '+remaining+' = '+pct(outs/remaining)+both+'。成牌仍可能输。'
}
export function oddsLesson(r,hand) {
  const c=r.calc, lines=[]
  if(c?.outcomes) {
    const [lost,won,...shares]=c.outcomes
    const tied=c.n-won-lost
    const terms=shares.map((n,i)=>n?n+' ÷ '+(i+2):'').filter(Boolean)
    lines.push('面对 '+c.opponents+' 人，按'+(c.range?'各轮':'翻前')+'行动估计对手范围，随机补齐未见牌 '+c.n+' 次。')
    lines.push('独赢 '+won+' 次，平分 '+tied+' 次，输 '+lost+' 次。独赢率 '+won+' ÷ '+c.n+' = <b>'+pct(won/c.n)+'</b>。')
    lines.push('平分按人数折算，底池份额 ≈ ('+[won,...terms].join(' + ')+') ÷ '+c.n+' = <b>'+r.eq+'%</b>。')
  } else if(c?.weighted) {
    const {win,tie}=c.weighted
    if(r.street===2) lines.push('46 张未知牌有 46 × 45 ÷ 2 = 1,035 种对手底牌，每种再看 44 张河牌，共 45,540 种结果，按行动加权。')
    else lines.push('52 张减去自己的 2 张和 5 张公牌，对手有 45 × 44 ÷ 2 = 990 种底牌。按对手行动给组合加权。')
    lines.push('独赢率 '+pct(win)+'，平分率 '+pct(tie)+'。底池份额 ≈ '+pct(win)+' + '+pct(tie)+' ÷ 2 = <b>'+r.eq+'%</b>。')
  } else lines.push('本手保存的底池份额为 '+r.eq+'%。早期记录没有保留独赢与平分明细。')
  if(c?.side) lines.push('有玩家全下，各池的对手可能不同。以上是对全部对手的摊牌估计，边池要分开算。')
  else if(r.ref?.opening) lines.push('这是所有人都看到摊牌时的预计份额。开池可能直接收盲，也会改变跟注者的范围，不能用这项份额直接算开池收益。')
  else if(r.cost) lines.push('若跟注后直接摊牌，保本需 '+bb(r.cost)+' ÷ ('+bb(r.pot)+' + '+bb(r.cost)+') = <b>'+r.price+'%</b>。')
  else lines.push('这一步可以免费过牌，无需补筹码。')
  if(r.callEV!==undefined) lines.push('跟注收益 ≈ '+r.eq+'% × '+bb(r.pot+r.cost)+' − '+bb(r.cost)+' ≈ '+bb(r.callEV)+' BB。')
  const draw=drawExample(hand,r.board)
  if(draw) lines.push(draw)
  return '<div class="lesson"><b>胜率怎么算</b>'+lines.map(line=>'<div>'+line+'</div>').join('')+'</div>'
}
