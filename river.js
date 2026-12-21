// Heads-up river subgame. Rows are every private combination not blocked by
// the board, sorted weakest first. Both ranges are built from public actions.
// An inclusive rank sweep computes exact compatible mass and split-pot wins
// for all 1,081 rows without materializing a dense pair-by-pair payoff matrix.
function sweep(rows) {
  const n=rows.length, mass=new Float64Array(n), win=new Float64Array(n)
  const all=new Float64Array(52), seen=new Float64Array(52), tie=new Float64Array(52)
  return function(w) {
    all.fill(0)
    seen.fill(0)
    let sum=0,lower=0
    for(let i=0;i<n;i++) {
      const {a,b}=rows[i]
      sum+=w[i]; all[a]+=w[i]; all[b]+=w[i]
    }
    for(let i=0,j=0;i<n;i=j) {
      let equal=0
      tie.fill(0)
      while(j<n&&rows[j].value===rows[i].value) {
        const {a,b}=rows[j]
        equal+=w[j]; tie[a]+=w[j]; tie[b]+=w[j]
        j++
      }
      for(let k=i;k<j;k++) {
        const {a,b}=rows[k]
        mass[k]=sum-all[a]-all[b]+w[k]
        win[k]=lower-seen[a]-seen[b]+.5*(equal-tie[a]-tie[b]+w[k])
      }
      for(let k=i;k<j;k++) {
        const {a,b}=rows[k]
        seen[a]+=w[k]; seen[b]+=w[k]
      }
      lower+=equal
    }
    return {mass,win}
  }
}

// Binary regret matching with nonnegative cumulative regrets.
function binary(n) {
  const yes=new Float64Array(n), no=new Float64Array(n), p=new Float64Array(n).fill(.5)
  function update(i,delta) {
    yes[i]=Math.max(0,yes[i]+(1-p[i])*delta)
    no[i]=Math.max(0,no[i]-p[i]*delta)
    p[i]=yes[i]+no[i]?yes[i]/(yes[i]+no[i]):.5
  }
  return {p,update}
}
export function riverGame(rows,hero,own,other,v,sizes,first,iterations=480,trace=null,report=null) {
  const n=rows.length, P=v.pot+v.cost, d=v.cost/P
  const totals=sweep(rows)(other), measure=sweep(rows)
  const eq=totals.win[hero]/totals.mass[hero]
  if(!sizes.length) return {eq,weights:eq>=d?[0,1]:[1,0],iterations:0}
  const branches=sizes.map(t=>({x:(t-v.current)/P,defend:binary(n)}))
  const delayed=first&&!v.cost, y=Math.min(.75,(v.max-v.current)/P)
  const probe=binary(n), bluffCatch=binary(n)
  // Branches 0 and 1 are fold and call/check. Each bet has a separate response.
  const vec=()=>new Float64Array(n), matrix=()=>Array.from({length:2+sizes.length},vec)
  const regret=matrix(), play=matrix(), value=matrix(), tmp=vec()
  // For the coach, evaluate each action against the opponent's linearly
  // averaged strategy. After checking, best respond to the average probe.
  const sums=play.map(()=>0)
  let probeGain=0,probeWins=0
  const avg=play.map(()=>0), start=v.cost?0:1
  for(let t=1;t<=iterations;t++) {
    for(let i=0;i<n;i++) {
      let sum=0
      for(let j=start;j<play.length;j++) sum+=regret[j][i]
      for(let j=start;j<play.length;j++) play[j][i]=sum?regret[j][i]/sum:1/(play.length-start)
      value[1][i]=totals.win[i]-d*totals.mass[i]
    }
    if(trace) trace(t,play,branches,probe.p,bluffCatch.p)
    for(let j=start;j<play.length;j++) avg[j]+=t*play[j][hero]
    for(let j=2;j<play.length;j++) {
      const {x,defend}=branches[j-2]
      for(let i=0;i<n;i++) tmp[i]=other[i]*defend.p[i]
      const {mass,win}=measure(tmp)
      for(let i=0;i<n;i++) {
        value[j][i]=(1-d)*totals.mass[i]+(1+2*x)*win[i]-(1+x)*mass[i]
        tmp[i]=own[i]*play[j][i]
      }
      measure(tmp)
      for(let i=0;i<n;i++) defend.update(i,(1+2*x)*win[i]-x*mass[i])
    }
    if(delayed) {
      // Out of position, checking leaves a bet and a fold/call response.
      for(let i=0;i<n;i++) tmp[i]=other[i]*probe.p[i]
      const {mass,win}=measure(tmp)
      for(let i=0;i<n;i++) {
        const gain=(1+2*y)*win[i]-y*mass[i]
        if(report&&i===hero) {
          probeGain+=t*gain
          probeWins+=t*win[i]
        }
        value[1][i]+=bluffCatch.p[i]*gain-win[i]
        tmp[i]=own[i]*play[1][i]*bluffCatch.p[i]
        bluffCatch.update(i,gain)
      }
      measure(tmp)
      for(let i=0;i<n;i++) {
        value[0][i]=y*(2*win[i]-mass[i])
        tmp[i]=own[i]*play[1][i]-tmp[i]
      }
      measure(tmp)
      for(let i=0;i<n;i++) probe.update(i,value[0][i]+mass[i]-win[i])
    }
    if(report) {
      sums[1]+=t*(totals.win[hero]-d*totals.mass[hero])
      for(let j=2;j<sums.length;j++) sums[j]+=t*value[j][hero]
    }
    for(let i=0;i<n;i++) {
      let mean=0
      for(let j=start;j<play.length;j++) mean+=play[j][i]*value[j][i]
      for(let j=start;j<play.length;j++) regret[j][i]=Math.max(0,regret[j][i]+value[j][i]-mean)
    }
  }
  if(report) {
    sums[1]+=Math.max(0,probeGain)-probeWins
    report.ev=sums.map(x=>P*x*2/(iterations*(iterations+1)*totals.mass[hero]))
  }
  return {eq,weights:avg.map(w=>w*2/(iterations*(iterations+1))),iterations}
}
