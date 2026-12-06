import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createClient} from '@supabase/supabase-js'
import {randomBytes} from 'node:crypto'
const {TEST_SUPABASE_URL:url,TEST_SUPABASE_KEY:key,TEST_OWNER_EMAIL:email,TEST_OWNER_PASSWORD:password}=process.env
const enabled=Boolean(url&&key&&email&&password)
const client=()=>createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}})
const secret=()=>randomBytes(32).toString('hex')
test('live database: authorization, atomic claim, release, reset, persistence, CRUD', {skip:!enabled},async()=>{
 const owner=client(), a=client(), b=client()
 const login=await owner.auth.signInWithPassword({email,password});assert.ifError(login.error)
 assert.equal((await owner.rpc('is_owner')).data,true)
 const denied=await a.from('gifts').insert({name:'unauthorized'});assert.ok(denied.error)
 const inserted=await owner.from('gifts').insert({name:'Integration test gift',description:'Plain text'}).select().single();assert.ifError(inserted.error)
 const id=inserted.data.id
 try{
  const s1=secret(),s2=secret()
  const r=await Promise.all([a.rpc('claim_gift',{p_id:id,p_secret:s1}),b.rpc('claim_gift',{p_id:id,p_secret:s2})]);r.forEach(x=>assert.ifError(x.error));assert.equal(r.filter(x=>x.data===true).length,1)
  const winner=r[0].data?s1:s2
  assert.equal((await b.from('gifts').select('claimed').eq('id',id).single()).data.claimed,true)
  assert.equal((await a.rpc('release_gift',{p_id:id,p_secret:secret()})).data,false)
  assert.equal((await a.rpc('release_gift',{p_id:id,p_secret:winner})).data,true)
  assert.equal((await a.rpc('claim_gift',{p_id:id,p_secret:secret()})).data,true)
  assert.ok((await a.rpc('reset_gift',{p_id:id})).error)
  assert.ifError((await owner.rpc('reset_gift',{p_id:id})).error)
  assert.ifError((await owner.from('gifts').update({name:'Updated test gift'}).eq('id',id)).error)
  assert.equal((await client().from('gifts').select('name,claimed').eq('id',id).single()).data.name,'Updated test gift')
  const bad=await owner.functions.invoke('product-metadata',{body:{url:'https://127.0.0.1/'}});assert.ok(bad.error)
  const unauth=await a.functions.invoke('product-metadata',{body:{url:'https://www.target.com/'}});assert.ok(unauth.error)
 }finally{assert.ifError((await owner.from('gifts').delete().eq('id',id)).error);await owner.auth.signOut()}
})
