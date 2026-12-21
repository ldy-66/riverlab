import {deal,nextHand,advance,act,observe,options,pot,bb,streets,face,category,round} from './poker.js'
import {agents,bots,Coach,actionName,best,combo} from './agents.js'
import {openVault} from './vault.js'
import {commit,resume} from './progress.js'
import {oddsLesson} from './odds.js'
import {openingHistory} from './preflop.js'
import {grade,verdict} from './decision.js'
import {report,focus,opponentRead} from './training.js'
import {icon} from './icons.js'
import {opponentView,profile,metrics,styles,adjustment} from './memory.js'
import {reviewDraft,draftLink} from './review-draft.js'

const $=q=>document.querySelector(q)
const modal=$('#modal'), coach=new Coach()
const name=i=>agents[i][0]
const num=n=>'#'+String(n).padStart(4,'0')
const signed=n=>(n>0?'+':'')+bb(n)
const color=n=>n>0?'green':n<0?'pink':''
const avg=values=>{
  const a=values.filter(Number.isFinite)
  return a.length?Math.round(a.reduce((s,n)=>s+n,0)/a.length):'—'
}
const points=n=>n===null?'未计分':n+' 分'
const mean=hands=>avg(hands.flatMap(h=>h.reviews.map(r=>r.score)))
const net=hands=>hands.reduce((s,h)=>s+h.net,0)
const balance=n=>'<strong class="'+color(n)+'">'+signed(n)+' BB</strong>'
const avatar=i=>'<span class="avatar a'+i+'"></span>'
const chip='<span class="chip"></span>'
const card=c=>{
  if(c===undefined) return '<span class="blank"></span>'
  const [r,s]=face(c)
  return '<span class="card '+('♥♦'.includes(s)?'red':'')+'"><b>'+(r==='T'?'10':r)+'</b><small>'+s+'</small><em>'+s+'</em></span>'
}
const cards=h=>h.map(card).join('')
const label=(a,k,amount)=>actionName(a,k)+(amount?' '+bb(amount)+' BB':'')
const recommendation=a=>a.top?label(a,a.top.k,a.top.amount):label(a,best(a.mix),best(a.mix)==='raise'?a.target:best(a.mix)==='call'?a.cost:0)
let g,analysis,records=[],session=[],vault=null,timer,toastTimer,ctx,writing=Promise.resolve()
const config={speed:1450,sound:true,hints:true,learn:true}
const notify=s=>{
  $('#toast').textContent=s
  $('#toast').classList.add('show')
  clearTimeout(toastTimer)
  toastTimer=setTimeout(()=>$('#toast').classList.remove('show'),3600)
}
function tone(freq) {
  if(!config.sound||!ctx) return
  const osc=ctx.createOscillator(), gain=ctx.createGain()
  osc.type='sine'
  osc.frequency.value=freq
  gain.gain.value=.055
  gain.gain.exponentialRampToValueAtTime(.0001,ctx.currentTime+.14)
  osc.connect(gain).connect(ctx.destination)
  osc.start()
  osc.stop(ctx.currentTime+.15)
}
function cancelTurn() {
  clearTimeout(timer)
  ticket++
  pending=null
  accelerated=false
}
function next(id) {
  cancelTurn()
  const continuing=g?.done&&!g.over
  g=continuing?nextHand(g):deal(id)
  if(!continuing) session=[]
  analysis=null
  tone(520)
  run()
}
function save(hand=null) {
  if(!vault) return
  const owner=vault, snapshot=structuredClone({g,analysis})
  writing=writing.then(()=>commit(owner,snapshot,hand)).catch(e=>notify('未保存。'+e.message))
}
function restore(state) {
  cancelTurn()
  if(!state) {
    g=null
    next((records[0]?.id||0)+1)
    return
  }
  g=state.g
  analysis=state.analysis?.version===2&&!(state.analysis.street===0&&state.analysis.kind==='range')?state.analysis:null
  session=records.filter(h=>h.match===g.match)
  run(true)
}
function finish() {
  const h={id:g.id,when:Date.now(),depth:g.depth,pos:g.players[0].pos,hand:g.players[0].hand,board:g.board,net:g.net,
    handNo:g.handNo,match:g.match,starting:g.starting,count:g.count,over:g.over,remaining:g.remaining,
    stacks:g.players.map(p=>p.stack),seats:g.players.map(p=>p.pos),busted:g.busted,
    reviews:g.reviews,score:mean([g]),log:g.log,winners:g.winners,pot:pot(g),shown:g.players.map(p=>({i:p.i,pos:p.pos,hand:p.i===0||g.showdown&&!p.out?p.hand:[]}))}
  session.unshift(h)
  records.unshift(h)
  save(h)
  tone(g.net>0?880:320)
}
let worker,ticket=0,accelerated=false,pending=null
function requestMove(immediate=false) {
  const id=++ticket, seat=g.turn, view=opponentView(g,records,config.learn), start=performance.now()
  const accept=move=>{
    if(id!==ticket||g.turn!==seat||g.done) return
    pending=()=>{
      if(id!==ticket) return
      pending=null
      const [kind,amount,info]=move
      act(g,kind,amount,true)
      g.log.at(-1).compute=info
      if(!g.players[0].out) tone(245)
      run()
    }
    const pause=accelerated||immediate?0:Math.min(900,config.speed)
    timer=setTimeout(pending,Math.max(0,pause-(performance.now()-start)))
  }
  function fallback() {
    worker?.terminate()
    worker=null
    if(id===ticket) accept(bots[seat].decide(view))
  }
  try {
    worker??=new Worker(new URL('./opponent.js',import.meta.url),{type:'module'})
    worker.onmessage=({data})=>{if(data.ticket===id) accept(data.move)}
    worker.onerror=fallback
    worker.postMessage({ticket:id,seat,view})
  } catch {fallback()}
}
function run(resuming=false,immediate=false) {
  if(g.done) {
    accelerated=false
    if(!resuming) finish()
  } else if(g.waiting) {
    // Keep the latest bet visible before clearing a street or paying the pot.
    pending=()=>{
      pending=null
      const street=g.street
      advance(g,true)
      run(false,g.street===street)
    }
    timer=setTimeout(pending,accelerated?0:config.speed)
  } else if(!g.turn) {
    accelerated=false
    if(!analysis) {
      const view=observe(g)
      analysis=coach.analyze(view)
      if(analysis.ref?.opening) analysis.sample=openingHistory(records,analysis)
      if(view.opponents.length===1&&view.street&&!view.cost&&view.canRaise) {
        const seat=g.players.find(p=>p.pos===view.opponents[0].pos)
        analysis.read=opponentRead(records,seat.i,view.street)
      }
    }
  } else requestMove(immediate)
  if(!g.done&&!resuming) save()
  display()
}
function human(k) {
  if(g.turn!==0||g.done||g.waiting||!analysis||modal.open) return
  const amount=amountValue()
  if(k==='raise'&&(!options(g).canRaise||!validAmount(amount))) return notify('请在允许范围内输入金额')
  if(k==='fold'&&!analysis.cost) return
  const review=coach.grade(analysis,k,amount)
  act(g,k,amount,true)
  g.reviews.push(review)
  analysis=null
  tone(390)
  run()
}
function header() {
  $('#account').innerHTML=icon('user')+(vault?vault.name:'登录 / 注册')
  const sound=$('[data-do=audio]')
  sound.innerHTML=icon(config.sound?'volume':'mute')
  sound.title=config.sound?'关闭音效':'开启音效'
}
function seat(p) {
  if(p.eliminated) return ''
  const i=p.i, hero=!i, turn=!g.waiting&&g.turn===i, win=g.done&&g.winners.includes(i)
  const show=hero||g.done&&g.showdown&&!p.out
  const hand=show?cards(p.hand):'<i class="back"></i><i class="back"></i>'
  const recent=g.log.at(-1)
  const highlight=!g.done&&recent.i===i&&recent.street===g.street
  const status=win?'获胜':turn?(hero?'轮到你':'思考中'):p.last
  return `<div class="seat s${i} ${turn?'on':''} ${p.out?'out':''} ${win?'won':''}" title="${agents[i][1]}">
    <div class="hole">${hand}</div>
    <div class="tag">${hero?avatar(i):'<button class="inspect" data-do="memory" data-value="'+i+'" title="查看 '+name(i)+' 的记忆" aria-label="查看 '+name(i)+' 的记忆">'+avatar(i)+'</button>'}<div><b>${name(i)}<small>${g.count===2&&i===g.button?'SB':p.pos}</small></b><strong>${bb(p.stack)} <small>BB</small></strong></div></div>
    ${g.button===i?'<span class="dealer">D</span>':''}
    ${status?'<span class="status '+(highlight?'recent '+recent.kind:'')+'">'+status+'</span>':''}
    </div>${p.bet&&!g.done?'<div class="bet b'+i+(highlight?' newest '+recent.kind:'')+'">'+chip+bb(p.bet)+' <small>BB</small></div>':''}`
}
function display() {
  header()
  $('#count').textContent=(g.done?g.remaining:g.count)+' 人'
  $('#number').textContent='第 '+g.handNo+' 手'
  $('#players').innerHTML=g.players.map(seat).join('')
  $('#center').innerHTML=`<div class="pot"><span class="stack">${chip.repeat(3)}</span>底池 <b>${bb(pot(g))} BB</b></div>
    <div class="board">${Array.from({length:5},(_,i)=>card(g.board[i])).join('')}</div>`
  $('.phase').textContent=g.done?(g.showdown?'摊牌':'本手结束'):streets[g.street]
  $('#session').innerHTML=`<h3>${icon('chart')}本场战绩<button class="memory-link" data-do="memory" data-value="1">对手记忆</button><button class="icon" data-do="stats" title="训练统计">${icon('right')}</button></h3>
    <div class="metrics"><div>已打手数<b>${session.length}</b></div><div>平均评分<b class="purple">${mean(session)}</b></div><div>净赢筹码<b class="${color(net(session))}">${signed(net(session))} <small>BB</small></b></div></div>`
  dock()
  coaching()
  $('#timeline').innerHTML='<h3>'+icon('list')+'行动记录<button class="icon" data-do="log" title="查看本手行动">'+icon('expand')+'</button></h3><div class="flow">'+logHTML(g.log,g.players)+'</div>'
  const flow=$('.flow')
  flow.scrollTop=flow.scrollHeight
}
function logHTML(log,players) {
  return log.map((e,i)=>(!i||e.street!==log[i-1].street?'<h5>'+streets[e.street]+'</h5>':'')+
    '<div class="entry">'+avatar(e.i)+'<b>'+name(e.i)+'</b><small>'+players[e.i].pos+'</small><span class="'+({fold:'muted',call:'green',raise:'purple'}[e.kind]||'')+'">'+e.text+'</span>'+(e.amount?bb(e.amount)+' BB':'')+'</div>').join('')
}
const modes={book:'100 BB 翻前基准',range:'经验范围参考',model:'单轮估算',river:'河牌求解',showdown:'摊牌比较'}
function referenceTable(a,compact) {
  return '<div class="ev-table benchmark'+(compact?' compact':'')+'">'+a.choices.map(c=>{
    const chosen=c.k===a.k&&c.amount===a.amount
    const near=c.ev!==undefined&&a.top.ev-c.ev<=a.tolerance
    const value=c.raw===undefined?'未覆盖':compact?signed(c.ev)+' BB':(c.raw>0?'+':'')+(c.raw/10000).toFixed(4)+' BB'
    const act=c.k==='call'&&a.ref.opening?'跛入':label(a,c.k,c.amount)
    return '<div class="'+(chosen?'picked ':'')+(near?'near':'')+'"><span>'+act+
      (chosen?' · 已选':'')+'</span><small>'+(c.ev===undefined?'—':a.mix[c.k]+'%')+'</small><b>'+value+'</b></div>'
  }).join('')+'</div>'
}
function referenceNote(r) {
  const {ref,sample}=r
  const headline=r.score===null?'参考树未包含此动作或金额，不计分。':
    '基准差距 '+bb(r.gap)+' BB · 扣 '+r.loss+' 分。'
  const assumption=ref.exact?'':'本手 '+ref.count+' 人，在场最短起始筹码 '+bb(ref.depth)+' BB，按相同位置近似。'
  const p=ref.opening?r.pos:ref.key.split('-')[0]
  const context=sample?.n?'此前最近 300 手，'+r.pos+' 同人数、同尺度开池 '+sample.n+' 次，直接收盲 '+sample.walk+' 次，遇再加注 '+sample.three+' 次。':''
  const risk=r.target-r.bet
  const lesson=ref.opening?'如果有人继续就放弃，开到 '+bb(r.target)+' BB 需要全桌弃牌 '+
    bb(risk)+' ÷ ('+bb(risk)+' + '+bb(r.pot)+') ≈ '+(100*risk/(r.pot+risk)).toFixed(1)+'% 才保本。实际还有翻后收益。':
    '跟注需补 '+bb(r.cost)+' BB。还要考虑后手再加注、翻后位置和对手的开池范围。'
  return '<div class="coach-detail"><b>'+headline+'</b> '+assumption+
    ' GTO Lab 六人桌 100 BB 参考值。频率是基准模型的选择比例，收益以弃牌为零。分数按 0.01 BB 精度比较。</div>'+
    '<details class="reads"><summary>翻前依据 · '+p+' 开池范围 '+ref.width+'%</summary><p>'+lesson+' '+context+
    '</p><p>开池率按 1,326 种组合加权。'+ref.iterations+' 轮求解，翻后按单挑估值，未针对当前五名对手求解。胜率模拟独立计算。</p>'+
    '<a class="purple" target="_blank" rel="noopener noreferrer" href="https://github.com/alfredzimmer/gto-lab/blob/'+ref.revision+
    '/solver/poker_solver/preflop/preflop_6max.json">查看原始数据 · '+ref.key+'</a></details>'
}
function evTable(a,compact=false) {
  if(a.kind==='book') return referenceTable(a,compact)
  const raises=a.choices.filter(c=>c.k==='raise')
  const bestRaise=raises.reduce((best,c)=>!best||c.ev>best.ev?c:best,null)
  const list=compact?a.choices.filter(c=>c.k!=='raise'||c===bestRaise):a.choices
  return '<div class="ev-table'+(compact?' compact':'')+'">'+list.map(c=>{
    const picked=c.k===a.k&&c.amount===a.amount, good=a.top.ev-c.ev<=a.tolerance
    const detail=!compact&&c.effective<c.amount?'（有效 '+bb(c.effective)+'）':''
    return '<div class="'+(good?'near ':'')+(picked?'picked':'')+'"><span>'+label(a,c.k,c.amount)+detail+'</span>'+
      (compact?'':'<small>'+(picked?'你的选择':'')+'</small>')+'<b>'+signed(c.ev)+' BB</b></div>'
  }).join('')+'</div>'
}
function readNote(a) {
  const r=a.read
  if(!r) return ''
  const advice=r.n<8?'样本少，先按基础策略练习。':
    r.folds/r.n>=.55?'对方常弃牌。可优先用有补牌的弱牌尝试半诈唬，留意下注大小。':
    r.raises/r.n>.25?'留意对手再加注，下注前先想好被加注后的计划。':
    '对方经常继续，优先寻找能被更弱牌跟注的价值下注。'
  return '<div class="exploit"><b>针对 '+name(r.seat)+'</b> · 此前最多 300 手中，单挑'+streets[a.street]+
    '面对你率先下注 '+r.n+' 次，弃牌 '+r.folds+' 次，再加注 '+r.raises+' 次。'+
    (a.street===3?advice.replace('有补牌的弱牌尝试半诈唬','缺少摊牌价值的牌尝试诈唬'):advice)+'仅供观察，不计入评分。</div>'
}
function strategyNote(r) {
  const bet=r.k==='raise'?r.choices.find(c=>c.k==='raise'&&c.amount===r.amount):r.top.k==='raise'?r.top:null
  if(!bet||r.kind==='range'||r.calc.opponents!==1) return ''
  const risk=bet.effective-r.bet
  const need=Math.round(1000*risk/(risk+r.pot))/10
  const modeled=bet.foldPct===undefined?'':'模型估计对手弃牌 '+bet.foldPct+'%。'
  return '<details class="reads"><summary>这笔下注需要多少弃牌率？</summary><p>以'+label(r,bet.k,bet.amount)+
    ' 为例，如果被跟注就必输，冒险 '+bb(risk)+' BB 争取 '+bb(r.pot)+' BB，需要对方弃牌 '+
    bb(risk)+' ÷ ('+bb(risk)+' + '+bb(r.pot)+') ≈ '+need+'% 才能保本。'+modeled+
    '有摊牌胜率时，所需弃牌率会降低。还要比较过牌或跟注的收益。</p></details>'
}
function feedback(r) {
  if(r.kind==='book') return referenceNote(r)
  if(!r.kind) return '<small>旧版评分 · 动作 −'+r.loss+' 分　尺度 −'+r.sizeLoss+' 分</small>'
  const detail=r.kind==='range'?'本次不估算 EV。':
    '最高 EV '+signed(r.top.ev)+' − 所选 ('+signed(r.top.ev-r.gap)+') = '+bb(r.gap)+' BB，容差 '+bb(r.tolerance)+' BB。'
  const caveat=r.kind==='river'?'按行动估计范围，单挑河牌求解 480 轮，省略后续再加注。':
    r.kind==='model'?'模型假设本轮跟弃后直接摊牌，未计算后续下注和再加注。':
    r.kind==='range'?(r.calc.side?'边池需分开计算。':r.street?'仍有人尚未跟齐。':'翻前范围来自位置与起手牌分档。'):'按估计范围计算跟注后摊牌收益。'
  return '<div class="coach-detail"><b>'+modes[r.kind]+' · '+(r.gap===undefined?'范围扣 '+r.loss+' 分，尺度扣 '+r.sizeLoss+' 分':'扣 '+r.loss+' 分')+
    '</b><br>'+detail+' '+caveat+'</div>'+strategyNote(r)+readNote(r)
}
function bars(a) {
  if(a.kind&&a.kind!=='range') return evTable(a)
  if(a.callEV!==undefined) return '<div class="equity">跟注 EV <b>'+signed(a.callEV)+' BB</b><span></span>弃牌 EV <b>0 BB</b></div>'
  return ['raise','call','fold'].filter(k=>k==='raise'?a.allowRaise!==false:k!=='fold'||a.cost).map(k=>`
  <div class="bar ${k}"><span>${actionName(a,k)}</span><div><i style="width:${a.mix[k]}%"></i></div><b>${a.mix[k]}%</b></div>`).join('')
}
function coaching() {
  let html='<h3>'+icon('spark')+'AI 教练 <small class="live">监测中</small><button class="icon" data-do="hints" title="'+(config.hints?'隐藏提示':'显示提示')+'">'+icon(config.hints?'eye':'hidden')+'</button></h3>'
  if(g.done) {
    const h=records[0]
    html+='<div class="advice"><span>决策评分</span><strong>'+h.score+' <small>/ 100</small></strong></div><p>'+coach.summarize(h.reviews)+'</p><button class="subtle full" data-do="review" data-value="0">查看本手复盘 '+icon('right')+'</button>'
  } else if(!config.hints) html+='<p>已隐藏实时提示。牌局结束后可查看评分与建议。</p>'
  else if(!analysis) html+='<p><span class="pulse"></span> 正在观察牌桌行动…</p>'
  else {
    const a=analysis
    html+=`<div class="advice"><span>${modes[a.kind]} <button class="icon" data-do="rules" title="评分与策略说明">${icon('info')}</button></span><strong class="${a.top.k}">${recommendation(a)}</strong></div>
      ${a.kind==='range'?bars(a):evTable(a,true)}
      <div class="note">${icon('flash')}<span>${a.reason}${a.ref&&!a.ref.exact?' 按相同位置近似。':''}${a.kind==='model'?' 假设本轮后直接摊牌。':''}</span></div>
      ${a.ref?'<div class="equity">GTO Lab · 参考频率与 EV <b>'+(a.ref.opening?a.pos:a.ref.key.split('-')[0])+' 开池 '+a.ref.width+'%</b></div>':'<div class="equity">估算底池份额 <b>'+a.eq+'%</b><span></span>底池赔率 <b>'+a.price+'%</b></div>'}`
  }
  $('#coach').innerHTML=html
}
function dock() {
  const el=$('#dock')
  if(g.done) {
    const w=g.players[g.winners[0]]
    const label=g.over?(g.players[0].stack?'你赢下整桌 · 600 BB':'你已出局 · 本场结束'):
       g.winners.map(name).join('、')+(g.winners.length>1?' 分池':' 赢得底池')+' · '+bb(pot(g))+' BB'
    const note=g.over?'共 '+session.length+' 手 · 评分 '+mean(session):
       g.busted.length?g.busted.map(name).join('、')+' 出局，剩 '+g.remaining+' 人':
       g.showdown?category([...w.hand,...g.board]):'其余玩家弃牌'
    el.innerHTML=`<div class="ended"><div><b>${label}</b><p>${note}　${g.over?'本场':'本手'} ${balance(g.over?net(session):g.net)}</p></div>
      <button class="subtle" data-do="review" data-value="0">本手复盘</button><button class="primary" data-do="next">${g.over?'新开一场':'下一手'} ${icon('arrow')}</button></div>`
    return
  }
  if(!analysis) {
    const event=g.log.at(-1)
    const move=g.waiting&&event.street===g.street
    const action=move?name(event.i)+' · '+event.text+(event.amount?' '+bb(event.amount)+' BB':''):g.waiting?'发出'+streets[g.street]:'等待 '+name(g.turn)+' 行动…'
    el.innerHTML='<div class="waiting"><div class="announce '+(move?event.kind:'')+'" role="status">'+(move?avatar(event.i):'<span class="pulse"></span>')+action+'</div><button class="subtle" data-do="skip">快进 '+icon('right')+'</button></div>'
    return
  }
  const o=options(g),a={...analysis,target:config.hints?analysis.target:Math.max(o.min,Math.min(o.max,o.current+round((o.pot+o.cost)*.5)))}
  const choices=!g.street?(g.raises?['2.5x','3x','4x']:['2x','2.5x','3x']):['33%','50%','75%','底池']
  el.innerHTML=`<div class="sizes ${o.canRaise?'':'disabled'}">
    <div class="picks">${[...choices,'全下'].map(t=>'<button data-do="size" data-value="'+t+'">'+t+'</button>').join('')}</div>
    <input type="range" id="range" aria-label="下注滑块" min="${o.min}" max="${o.max}" step="1" value="${a.target}">
    <label class="amount"><input id="amount" aria-label="下注金额" inputmode="decimal" type="number" min="${bb(o.min)}" max="${bb(o.max)}" step=".01" value="${bb(a.target)}"> BB</label>
    </div><div class="actions">
    <button class="fold" data-do="fold" ${o.cost?'':'disabled'}>弃牌<kbd>F</kbd></button>
    <button class="call" data-do="call">${label(a,'call',o.cost)}<kbd>C</kbd></button>
    <button class="primary" data-do="raise" ${o.canRaise?'':'disabled'}></button>
    </div>`
  if(!o.canRaise) el.querySelectorAll('.sizes input,.sizes button').forEach(b=>b.disabled=true)
  $('#range').oninput=e=>setSize(round(+e.target.value))
  $('#amount').oninput=()=>syncSize(amountValue())
  $('#amount').onchange=()=>setSize(amountValue()||o.min)
  syncSize(a.target)
}
function validAmount(n) {const o=options(g);return n>=o.min&&n<=o.max}
function amountValue(){return Math.round(Number($('#amount').value)*100)}
function syncSize(n) {
  const o=options(g)
  $('#range').value=n
  $('#range').style.setProperty('--fill',(n-o.min)/Math.max(1,o.max-o.min)*100+'%')
  $('[data-do=raise]').innerHTML=(o.canRaise?(n===o.max?'全下':actionName(analysis,'raise')+'到')+' '+bb(n)+' BB':'无法加注')+'<kbd>R</kbd>'
  document.querySelectorAll('.picks button').forEach(b=>b.classList.toggle('chosen',sizeOf(b.dataset.value)===n))
}
function sizeOf(t) {
  const o=options(g)
  return t==='全下'?o.max:t.includes('x')?round(o.current*parseFloat(t)):o.current+round((o.pot+o.cost)*(t==='底池'?1:parseFloat(t)/100))
}
function setSize(n) {
  const o=options(g)
  const amount=Math.max(o.min,Math.min(n,o.max))
  $('#amount').value=bb(amount)
  syncSize(amount)
}
// Freeze play while reading a hand or switching accounts.
let pausedGame
modal.addEventListener('close',()=>{
  if(modal.open) return
  exercises=[]
  const previous=pausedGame
  pausedGame=null
  if(previous===g) run(true)
})
function show(title,body,wide=false) {
  if(!modal.open&&!g.done&&!analysis) {
    pausedGame=g
    cancelTurn()
  }
  modal.className=wide?'wide':''
  modal.innerHTML='<div class="modalTitle"><h2>'+title+'</h2><button class="icon" data-do="close" title="关闭">'+icon('close')+'</button></div><div class="content">'+body+'</div>'
  if(!modal.open) modal.showModal()
  $('.content').scrollTop=0
}
function auth(create=false) {
  if(vault) return show('本机账号','<h3>'+icon('user')+vault.name+'</h3><p>已记录 '+records.length+' 手，平均评分 '+mean(records)+' 分。退出后重新登录可继续本场。请勿清除浏览器数据。</p><button class="subtle full" data-do="logout">退出登录</button>')
  show(create?'注册本机账号':'登录本机账号',`<form id="auth">
    <label>账号<input name="user" placeholder="2–16 位中文、字母、数字或下划线" maxlength="16" autocomplete="username" required></label>
    <label>本地密码<input name="password" placeholder="${create?'至少 8 位，请使用独立密码':'输入本机账号密码'}" type="password" minlength="${create?8:1}" maxlength="128" autocomplete="${create?'new':'current'}-password" required></label>
    <p>账号、得分和牌局仅保存在当前浏览器。密码不会上传，忘记密码或清除数据后无法找回。${records.length?(create?'注册会导入当前游客记录。':'登录会替换本次游客记录。'):''}</p>
    <div id="error"></div><button type="submit" class="primary full">${create?'注册并登录':'登录'}</button>
    <button type="button" class="text full" data-do="${create?'login':'register'}">${create?'已有账号，去登录':'没有账号？注册本机账号'}</button>
  </form>`)
  $('#auth').onsubmit=async e=>{
    e.preventDefault()
    const form=e.target, button=form.querySelector('[type=submit]'), err=form.querySelector('#error')
    button.disabled=true
    try {
      const user=form.user.value.trim()
      if(!/^[\u4e00-\u9fa5a-zA-Z0-9_]{2,16}$/.test(user)) throw Error('请检查账号格式')
      const {v,history}=await openVault(user,form.password.value,create,records)
      const progress=await resume(v,history)
      if(!form.isConnected||!modal.open) return
      vault=v
      modal.close()
      if(create) {save();header()}
      else {
        config.learn=true
        records=progress.records
        restore(progress.state)
      }
      notify('已登录 '+v.name)
    } catch(e) {err.textContent=e.message}
    finally {button.disabled=false}
  }
}
function historyPanel(page=0) {
  const first=Number(page||0)*50
  let last
  const list=records.slice(first,first+50).map((h,j)=>{
    const key=h.match||'legacy'
    let title=''
    if(last!==key) {
      const round=records.filter(r=>r.match===h.match)
      const end=round[0]
      const state=end.over?(end.stacks[0]?'夺冠':'出局'):'进行中'
      title=h.match?'<h3 class="round-heading">场次 '+num(h.match)+' · '+state+' · '+round.length+' 手 · '+mean(round)+' 分</h3>':'<h3>早期独立手牌</h3>'
      last=key
    }
    return title+`<button class="handrow" data-do="review" data-value="${first+j}">
    <span>${h.match?'第 '+h.handNo+' 手':num(h.id)}<small>${new Date(h.when).toLocaleDateString()}</small></span>
    <div class="mini">${cards(h.hand)}</div><span>${h.pos}</span>${balance(h.net)}<b>${h.score} 分</b>${icon('right')}</button>`
  }).join('')
  const link=(p,title)=>'<button class="subtle full" data-do="history" data-value="'+p+'">'+title+'</button>'
  show('牌局复盘',list?(first?link(+page-1,'上一页'):'')+list+(records.length>first+50?link(+page+1,'下一页'):''):'<p>完成一手牌后，这里会显示你的决策和评分。</p>',true)
}
function review(i) {
  const h=records[i]
  show((h.match?'场次 '+num(h.match)+' · 第 '+h.handNo+' 手':'手牌 '+num(h.id))+' · 复盘',`<div class="summary"><div class="mini">${cards(h.hand)}</div>${h.pos} · ${h.starting?bb(h.starting[0])+' → '+bb(h.stacks[0]):h.depth} BB ${balance(h.net)}<b>${h.score} 分</b></div>
    <p>${coach.summarize(h.reviews)}</p>
    ${h.reviews.length?'<button id="draft" class="subtle full">'+icon('spark')+' 用 Codex 复盘</button>':''}
    ${h.reviews.map((r,j)=>`<div class="decision">
      <h3>${streets[r.street]} · 底池 ${bb(r.pot)} BB <b>${points(r.score)}</b></h3>
      ${r.board.length?'<div class="mini">'+cards(r.board)+'</div>':''}
      <p>你的选择　<b>${label(r,r.k,r.amount)}</b>　建议　<b class="purple">${recommendation(r)}</b></p>
      ${bars(r)}
      <p>${r.reason}</p>
      ${oddsLesson(r,h.hand)}
      ${feedback(r)}
      ${r.kind?'<button class="text drill-link" data-do="practice" data-value="'+i+','+j+'">重练这一步 '+icon('right')+'</button>':''}
    </div>`).join('')}
    <h3>最终牌面 · ${h.winners.map(name).join('、')}获胜</h3><div class="mini">${cards(h.board)||'未发公共牌'}</div>
    ${h.shown.slice(1).filter(p=>p.hand.length).map(p=>'<p>'+name(p.i)+'　'+p.hand.map(face).join(' ')+'　'+category([...p.hand,...h.board])+'</p>').join('')}
    <details><summary>完整行动记录</summary>${logHTML(h.log,h.shown)}</details>
    ${learnedNotes(h.log)}
    ${calculationLog(h.log)}
    <button class="subtle full" data-do="history" data-value="${Math.floor(i/50)}">全部牌局</button>`,true)
  if($('#draft')) $('#draft').onclick=()=>previewDraft(h)
}
function previewDraft(h) {
  show('用 Codex 复盘',`<p>仅包含本手截至你最后一次行动的牌局信息。打开后会在桌面端新建草稿，由你确认发送。发送后按 Codex 当前账号计量。</p>
    <textarea class="draft" rows="9" aria-label="复盘草稿" readonly></textarea>
    <a class="primary full launch">打开 Codex 草稿 ${icon('arrow')}</a>
    <button class="subtle full" id="copyDraft">复制复盘内容</button>
    <p class="copyStatus" role="status">如果浏览器未唤起桌面端，可复制到当前对话。</p>
    <button class="text full" id="backReview">返回本手复盘</button>`,true)
  const field=$('.draft'), status=$('.copyStatus')
  field.value=reviewDraft(h)
  const link=draftLink(field.value)
  if(link.length<=2000) $('.launch').href=link
  else {
    $('.launch').remove()
    status.textContent='本手记录较长，请复制到 Codex 对话。'
  }
  $('#copyDraft').onclick=async()=>{
    try {
      await navigator.clipboard.writeText(field.value)
      status.textContent='已复制，可粘贴到 Codex 对话。'
    } catch {
      field.focus()
      field.select()
      status.textContent='已选中草稿，请使用系统复制功能。'
    }
  }
  $('#backReview').onclick=()=>records.includes(h)?review(records.indexOf(h)):historyPanel()
}
function calculationLog(log) {
  const list=log.filter(e=>e.compute)
  if(!list.length) return ''
  return '<details><summary>对手计算记录</summary>'+list.map(e=>{
    const {method,count,iterations,ms}=e.compute
    return '<p><b>'+streets[e.street]+' · '+name(e.i)+' · '+e.text+'</b><br>'+method+' '+count.toLocaleString('zh-CN')+' 次'+
      (iterations?' · CFR+ '+iterations+' 轮':'')+' · '+ms+' ms</p>'
  }).join('')+'</details>'
}
function memory(i=1) {
  i=+i
  const data=profile(i,records,g), style=styles[i]
  const active=Object.entries(data).filter(([,s])=>s.signal).sort((a,b)=>Math.abs(b[1].signal)-Math.abs(a[1].signal))
  const labels=active.slice(0,3).map(([key,s])=>adjustment(key,s.signal))
  const summary=!config.learn?'已暂停针对性调整，对手使用基础策略。':
    labels.length?labels.join(' · '):'还没有明显倾向，暂按基础策略行动。'
  show('对手记忆',`<div class="op-tabs">${agents.slice(1).map(([n],j)=>
      '<button data-do="memory" data-value="'+(j+1)+'" aria-pressed="'+(i===j+1)+'">'+avatar(j+1)+n+'</button>').join('')}</div>
    <div class="read-card">
      <h3>${name(i)} · ${agents[i][1]}<small>${config.learn?'实时学习':'基础策略'}</small></h3>
      <p>${style.focus}。每隔 ${style.half} 手，旧记录的权重减半。</p>
      <strong>${summary}</strong>
    </div>
    <div class="read-row legend"><span>你的公开行动</span><span>发生 / 机会</span><span>${name(i)} 估计</span></div>
    ${Object.entries(data).map(([key,s])=>`
      <div class="read-row" data-stat="${key}"><span>${metrics[key][0]}</span>
        <span>${s.hits} / ${s.n}</span>
        <b class="${s.signal&&config.learn?'purple':''}">${s.n>=3?Math.round(100*s.rate)+'%':'—'}</b></div>`).join('')}
    <p class="memory-tip">${Math.min(records.length,300)} 手历史${g.done?'':'及本手已发生的行动'}。同类机会满 3 次后才启用估计，近期行动和直接交手权重更高。河牌大注指至少 75% 底池。</p>
    <p class="memory-tip">${vault?'只使用最近 300 手学习。得分和牌局保存在本浏览器。':'游客记录刷新后清空。注册本机账号可保留本次记录。'}</p>
    <button class="subtle full" data-do="settings">训练设置 ${icon('right')}</button>`,true)
}
function learnedNotes(log) {
  const used=log.filter(e=>e.compute?.read)
  if(!used.length) return ''
  return '<details class="reads"><summary>对手如何针对你 · '+used.length+' 次决策</summary>'+
    used.map(e=>{
      const reasons=Object.entries(e.compute.read).filter(([key])=>Object.hasOwn(metrics,key))
      return '<p><b>'+streets[e.street]+' · '+name(e.i)+' · '+e.text+'</b><br>'+
        reasons.map(([key,sign])=>metrics[key][0]+(sign>0?'偏高':'偏低')+' → '+adjustment(key,sign)).join('<br>')+'</p>'
    }).join('')+'</details>'
}
let exercises=[],cursor=0
function practice(value) {
  if(value?.includes(',')) {
    const [i,j]=value.split(',').map(Number)
    exercises=[{i,j,r:records[i].reviews[j]}]
  } else {
    const data=report(records)
    exercises=(value==='all'?data.rows:data.areas[+value].items).slice(0,10)
  }
  cursor=0
  question()
}
function question() {
  const {i,j,r}=exercises[cursor], h=records[i]
  const log=[]
  let step=0
  for(const e of h.log) {
    if(e.i===0&&e.kind!=='blind'&&step++===j) break
    log.push(e)
  }
  const choices=r.choices.map((c,id)=>({c,id})).filter(({c})=>r.kind!=='book'||c.ev!==undefined).sort((a,b)=>a.c.amount-b.c.amount)
  show('决策重练 · '+(cursor+1)+' / '+exercises.length,`<div class="study">
    <h3>${h.count} 人桌 · ${r.pos} · ${streets[r.street]}</h3>
    <div class="study-cards"><div class="mini">${cards(h.hand)}</div><div class="mini">${cards(r.board)}</div></div>
    <p>可争取底池 ${bb(r.pot)} BB　需补 ${bb(r.cost)} BB　有效后手 ${bb(r.effective)} BB</p>
    <details><summary>查看此前行动</summary>${logHTML(log,h.shown)}</details>
    <div id="attempt"><p>重新选一次，不影响原分数和牌桌筹码。</p><div class="options">
    ${choices.map(({c,id})=>'<button class="subtle" data-do="attempt" data-value="'+id+'">'+label(r,c.k,c.amount)+'</button>').join('')}
    </div></div></div>`,true)
}
function attempt(id) {
  const {i,r}=exercises[cursor], c=r.choices[+id]
  const retry=grade(r,c.k,c.amount)
  const next=cursor+1<exercises.length
  $('#attempt').innerHTML=`<div class="decision">
    <h3>本次 ${points(retry.score)} <b>原来 ${points(r.score)}</b></h3>
    <p>本次选了 ${label(r,c.k,c.amount)}，原来是 ${label(r,r.k,r.amount)}。</p>
    ${bars(retry)}<p>${verdict(retry)} ${retry.reason}</p>
    ${feedback(retry)}${oddsLesson(retry,records[i].hand)}
    </div><button class="primary full" data-do="${next?'another':'stats'}">${next?'下一题':'回到训练统计'}</button>
    <button class="text full" data-do="review" data-value="${i}">查看原手牌</button>`
}
function personal() {
  const {areas,rows,positions,measured,gap}=report(records)
  const section=rows.length?`<div class="study-highlight">
    <h3>优先重练 · ${areas[0].key}</h3>
    <p>${focus(areas[0].items[0].r)}</p>
    <button class="primary full" data-do="practice" data-value="all">按得分从低到高重练 · ${Math.min(10,rows.length)} 题 ${icon('arrow')}</button>
    </div>
    <h3>按场景练习</h3>
    <p class="memory-tip">最近 ${Math.min(300,records.length)} 手中有 ${rows.length} 次新版决策。可比较收益的 ${measured} 次，所选动作与最高估算收益相差合计 ${measured?bb(gap)+' BB':'—'}。这是逐次决策的估计，不能当作实际亏损。</p>
    <div class="breakdown legend"><span>场景</span><span>低于 95 / 已评分</span><span>估算差距</span></div>
    ${areas.map((s,index)=>'<button class="breakdown" data-do="practice" data-value="'+index+'"><span>'+s.key+'</span><span>'+s.misses+' / '+s.graded+'</span><b>'+(s.evCount?bb(s.gap)+' BB':'—')+icon('right')+'</b></button>').join('')}`:
    '<p>打一手新牌即可重练决策。旧版评分保留在历史记录中。</p>'
  const pct=(v,n)=>Math.round(100*v/n)+'%'
  return section+(positions.length?`<h3>位置与打法 · 最近 ${Math.min(300,records.length)} 手</h3>
    <div class="breakdown legend"><span>位置 · 手数</span><span>主动入池</span><span>翻前加注</span></div>
    ${positions.map(p=>'<div class="breakdown"><span>'+p.key+' · '+p.n+' 手</span><span>'+pct(p.entered,p.n)+'</span><span>'+pct(p.raised,p.n)+'</span></div>').join('')}
    <p class="memory-tip">先对比早位和庄位的主动入池率。单挑单列，样本少时无需给自己定型。</p>`:'')
}
function stats() {
  const reviews=records.flatMap(h=>h.reviews)
  const pct=kind=>records.length?Math.round(records.filter(h=>h.log.some(a=>!a.i&&!a.street&&a.amount>0&&kind.includes(a.kind))).length*100/records.length)+'%':'—'
  show('训练统计',`<p>${vault?vault.name:'游客'} · 累计 ${records.length} 手 · ${reviews.length} 次决策</p>
    <div class="metrics"><div>平均评分<b>${mean(records)}</b></div><div>主动入池率<b>${pct(['call','raise'])}</b></div><div>翻前加注率<b>${pct(['raise'])}</b></div></div>
    <button class="subtle full" data-do="memory" data-value="1">查看对手记忆 ${icon('right')}</button>
    <p>已完成 ${records.filter(h=>h.over).length} 场，夺冠 ${records.filter(h=>h.over&&h.stacks[0]).length} 场。每场初始 100 BB。</p>
    ${personal()}
    <h3>各阶段平均分</h3>${streets.map((s,i)=>{
      const r=reviews.filter(a=>a.street===i&&Number.isFinite(a.score))
      return '<div class="bar raise"><span>'+s+'</span><div><i style="width:'+(r.length?avg(r.map(x=>x.score)):0)+'%"></i></div><b>'+avg(r.map(x=>x.score))+'</b></div>'
    }).join('')}
    <button class="subtle full" data-do="rules">评分与策略说明</button>`,true)
}
function rules() {
  show('评分与策略说明',`<h3>先看差距，再看分数</h3>
  <p>EV 指从当前动作开始估计的平均净收益，已投入的筹码不再扣一次。弃牌 EV 为零。估算差距等于候选动作中的最高 EV 减去所选 EV。翻后可估算的自定义下注也会参与比较。</p>
  <p>从 100 分中扣去超出容差的差距占跟注后底池的百分数，四舍五入，最多扣 90 分。容差是教学用缓冲，不能当作统计置信区间。手牌分和平均分按决策取平均，实际输赢不计分。</p>
  <h3>翻前依据</h3>
  <p>100 BB 翻前基准 · GTO Lab 六人桌 2,000 轮求解，覆盖五个位置首开、十五种首次面对标准开池的局面。小盲开到 3 BB，其他位置 2.5 BB。翻后按单挑估值。不同人数、筹码时近似参考，同位置的不同对手可能有不同打法。</p>
  <p>基准 EV 以弃牌为零，按 0.01 BB 精度比较，保留一个最小筹码的容差。只按收益差扣分，基准节点未覆盖的跛入或其他金额不计入均分。旧记录沿用原评分。</p>
  <h3>其他分析方式</h3>
  <p>范围参考 · 超出基准的翻前场景、复杂边池或还有人未跟齐时使用。按位置与起手牌分档，翻后参考简化的单轮策略。动作频率至少 5% 就不扣动作分，低于 5% 扣 12 分，0% 扣 35 分。有效新增投入与参考值的比值超过 1.41 倍或低于 0.71 倍时，对超出部分每翻倍或减半扣 16 分，最多 25 分。</p>
  <p>单轮估算 · 对多种下注额使用相同的 7,200 次抽样，单挑转牌加权枚举 45,540 种结果。简化为跟注或弃牌后直接摊牌，忽略后续下注。容差为跟注后底池的 5%。</p>
  <p>河牌求解 · 单挑按公开行动给 990 种可能底牌赋权，使用 CFR+ 迭代 480 轮，比较多个下注额。未展开全部再加注。容差为 0.5%。</p>
  <p>摊牌比较 · 可直接比较跟注与弃牌时，用预计底池份额乘跟注后底池，再减去补齐金额。翻前模拟 1,800 次，容差 2.5%，翻牌或转牌容差 1.5%，河牌单挑按枚举结果计分。</p>
  <p>模型依赖范围假设，没有求解整桌的 GTO。针对对手的观察独立展示。旧记录沿用原评分，场景练习只用新版决策。</p>
  <h3>五位对手</h3><p>五个席位逐次独立计算。每次按公开行动更新范围，单挑转牌和河牌枚举所有可能牌组，单挑河牌有可选下注尺度时再做 CFR+ 求解。行动速度只影响显示间隔。复盘中可查看对手计算记录。</p>${agents.slice(1).map(([n,t],i)=>'<div class="entry">'+avatar(i+1)+n+'<span>'+t+'</span></div>').join('')}`)
}
function settings() {
  const choice=(key,title,opts)=>'<h3>'+title+'</h3><div class="choices">'+opts.map(([v,t])=>'<button data-do="'+key+'" data-value="'+v+'" class="'+(config[key]===v?'chosen':'')+'">'+t+'</button>').join('')+'</div>'
  show('训练设置',choice('speed','每次行动停留时间',[[2300,'2.3 秒'],[1450,'1.45 秒'],[800,'0.8 秒']])+choice('mode','教练提示',[[1,'实时建议'],[0,'仅复盘']])+choice('learning','对手策略',[[1,'针对性学习'],[0,'基础策略']])+'<button class="text" data-do="memory" data-value="1">查看对手记忆 '+icon('right')+'</button><p>切换后从下一次计算生效。基础策略不使用跨手记忆，牌局仍正常保存。</p><p>每人起始 100 BB，输光离桌。你出局或赢下整桌时结束。仅使用虚拟筹码。快捷键 F 弃牌、C 过牌或跟注、R 下注或加注。</p><button class="subtle full" data-do="rules">评分与策略说明</button>')
  document.querySelectorAll('[data-do=learning]').forEach(b=>b.classList.toggle('chosen',!!+b.dataset.value===config.learn))
  document.querySelectorAll('[data-do=mode]').forEach(b=>b.classList.toggle('chosen',!!+b.dataset.value===config.hints))
}
function skip() {
  accelerated=true
  if(pending) {
    clearTimeout(timer)
    pending()
  }
}
const actions={
  practice,attempt,another:()=>{cursor++;question()},
  memory,learning:v=>{config.learn=!!+v;settings()},
  train:()=>modal.close(),history:historyPanel,review:i=>review(+i),stats,rules,settings,close:()=>modal.close(),
  hints:()=>{config.hints=!config.hints;coaching();dock()},
  mode:v=>{config.hints=!!+v;settings();coaching();dock()},
  speed:v=>{config.speed=+v;settings()},
  audio:()=>{config.sound=!config.sound;header();tone(600)},
  account:()=>auth(),login:()=>auth(),register:()=>auth(true),
  logout:async()=>{cancelTurn();await writing;vault=null;records=[];session=[];config.learn=true;modal.close();g=null;next(1)},
  expand:()=>document.body.classList.toggle('focus'),
  log:()=>show('本手行动记录',logHTML(g.log,g.players)),
  next:()=>{if(g.done) next(g.id+1)},size:t=>setSize(sizeOf(t)),skip,
  fold:()=>human('fold'),call:()=>human('call'),raise:()=>human('raise')
}
document.addEventListener('click',e=>{
  const button=e.target.closest('[data-do]')
  if(!button) return
  e.preventDefault()
  if(config.sound&&window.AudioContext) ctx??=new AudioContext()
  actions[button.dataset.do](button.dataset.value)
})
modal.addEventListener('click',e=>{if(e.target===modal)modal.close()})
document.addEventListener('keydown',e=>{
  if(modal.open||e.target.matches('input')||e.repeat||e.altKey||e.metaKey||e.ctrlKey) return
  const key=e.key.toLowerCase()
  if(key==='escape') document.body.classList.remove('focus')
  if(['f','c','r'].includes(key)) human({f:'fold',c:'call',r:'raise'}[key])
})
next(1)

