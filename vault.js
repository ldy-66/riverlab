import {initialProfiles} from './seeds.js'
const enc=new TextEncoder(),dec=new TextDecoder()
const to64=bytes=>{
  let s=''
  for(let i=0;i<bytes.length;i+=8192) s+=String.fromCharCode(...bytes.subarray(i,i+8192))
  return btoa(s)
}
const from64=s=>Uint8Array.from(atob(s),ch=>ch.charCodeAt(0))
const keyFor=name=>'riverlab.v1.'+name
async function derive(password,salt) {
  const seed=await crypto.subtle.importKey('raw',enc.encode(password),'PBKDF2',false,['deriveKey'])
  return crypto.subtle.deriveKey({name:'PBKDF2',salt,iterations:600000,hash:'SHA-256'},seed,{name:'AES-GCM',length:256},false,['encrypt','decrypt'])
}
export async function openVault(name,password,create,history) {
  const id=keyFor(name)
  const before=localStorage.getItem(id)
  const seed=initialProfiles[to64(new Uint8Array(await crypto.subtle.digest('SHA-256',enc.encode(id))))]
  if(create&&(before||seed)) throw Error('已有同名账号，请直接登录')
  if(!create&&!before&&!seed) throw Error('本浏览器未找到该账号')
  const data=before?JSON.parse(before):seed
  const salt=data?from64(data.salt):crypto.getRandomValues(new Uint8Array(16))
  const key=await derive(password,salt)
  const v={name,key,salt:to64(salt),version:before}
  if(create) await persist(v,history)
  else {
    try {
      history=JSON.parse(dec.decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:from64(data.iv),additionalData:enc.encode(id)},key,from64(data.body))))
    } catch {throw Error('密码错误或本地数据损坏')}
  }
  if(!create&&!before) {
    const fresh=crypto.getRandomValues(new Uint8Array(16))
    v.key=await derive(password,fresh)
    v.salt=to64(fresh)
    await persist(v,history)
  }
  return {v,history}
}
export async function persist(v,history) {
  const id=keyFor(v.name)
  const iv=crypto.getRandomValues(new Uint8Array(12))
  const body=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:enc.encode(id)},v.key,enc.encode(JSON.stringify(history)))
  const next=JSON.stringify({salt:v.salt,iv:to64(iv),body:to64(new Uint8Array(body))})
  if(localStorage.getItem(id)!==v.version) throw Error('其他标签页已修改记录，请重新登录')
  localStorage.setItem(id,next)
  v.version=next
}
