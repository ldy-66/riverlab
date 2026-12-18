// Store an encrypted checkpoint and immutable hand records together.
// The v1 vault still holds the original history and unlocks this account.
let db
function openDB() {
  return db??=new Promise((resolve,reject)=>{
    const req=indexedDB.open('riverlab-matches',1)
    req.onupgradeneeded=()=>req.result.createObjectStore('games')
    req.onsuccess=()=>resolve(req.result)
    req.onerror=()=>reject(req.error)
  })
}
const enc=new TextEncoder(),dec=new TextDecoder()
const tag=(v,id)=>enc.encode('riverlab-match/'+v.salt+'/'+id)
async function seal(v,id,value) {
  const iv=crypto.getRandomValues(new Uint8Array(12))
  const body=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:tag(v,id)},v.key,enc.encode(JSON.stringify(value)))
  return {id,iv,body}
}
async function read(v,row) {
  const bytes=await crypto.subtle.decrypt({name:'AES-GCM',iv:row.iv,additionalData:tag(v,row.id)},v.key,row.body)
  return JSON.parse(dec.decode(bytes))
}
export async function resume(v,legacy) {
  const database=await openDB()
  const rows=await new Promise((resolve,reject)=>{
    const store=database.transaction('games').objectStore('games')
    const request=store.getAll(IDBKeyRange.bound([v.salt,0],[v.salt,Number.MAX_SAFE_INTEGER]))
    request.onsuccess=()=>resolve(request.result)
    request.onerror=()=>reject(request.error)
  })
  const checkpoint=rows[0]?.id===0?rows.shift():null
  v.revision=checkpoint?.revision||0
  const state=checkpoint?await read(v,checkpoint):null
  const saved=await Promise.all(rows.reverse().map(row=>read(v,row)))
  return {records:saved.concat(legacy),state}
}
export async function commit(v,state,hand) {
  const database=await openDB()
  const point=await seal(v,0,state)
  const row=hand?await seal(v,hand.id,hand):null
  return new Promise((resolve,reject)=>{
    const tx=database.transaction('games','readwrite')
    const store=tx.objectStore('games')
    const key=[v.salt,0]
    let conflict=false
    const request=store.get(key)
    request.onsuccess=()=>{
      if((request.result?.revision||0)!==(v.revision||0)) {
        conflict=true
        tx.abort()
        return
      }
      point.revision=(v.revision||0)+1
      if(row) store.add(row,[v.salt,row.id])
      store.put(point,key)
    }
    tx.oncomplete=()=>{v.revision=point.revision;resolve()}
    tx.onabort=()=>reject(conflict?Error('其他标签页已保存新进度，请重新登录'):tx.error||Error('浏览器存储不可用'))
  })
}
