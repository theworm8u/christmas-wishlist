import {createClient} from 'npm:@supabase/supabase-js@2.49.4'
import {parseHTML} from 'npm:linkedom@0.18.12'
const cors={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization, apikey, content-type, x-client-info','Access-Control-Allow-Methods':'POST, OPTIONS'}
const reply=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{...cors,'Content-Type':'application/json'}})
const allowed=new Set((Deno.env.get('METADATA_ALLOWED_HOSTS')||'www.amazon.com,amazon.com,www.target.com,target.com,www.walmart.com,walmart.com,www.bestbuy.com,bestbuy.com,www.lego.com,lego.com,www.rei.com,rei.com,www.etsy.com,etsy.com,www.barnesandnoble.com,barnesandnoble.com').split(',').map(x=>x.trim().toLowerCase()))
function validate(raw:string){const u=new URL(raw);if(u.protocol!=='https:'||u.username||u.password||u.port||!allowed.has(u.hostname))throw Error('This retailer is not supported for automatic lookup. Enter details manually.');return u}
function clean(v:unknown,max:number){return typeof v==='string'?v.replace(/\s+/g,' ').trim().slice(0,max):''}
function image(v:unknown,base:URL){try{const u=new URL(typeof v==='string'?v:'',base);return v&&u.protocol==='https:'&&!u.username&&!u.password?u.href.slice(0,2048):null}catch{return null}}
function findProduct(v:any):any{if(!v||typeof v!=='object')return null;if(Array.isArray(v)){for(const x of v){const p=findProduct(x);if(p)return p}return null}if([v['@type']].flat().includes('Product'))return v;for(const x of Object.values(v)){const p=findProduct(x);if(p)return p}return null}
Deno.serve(async req=>{
 if(req.method==='OPTIONS')return new Response(null,{headers:cors})
 if(req.method!=='POST')return reply({error:'Method not allowed'},405)
 const auth=req.headers.get('Authorization');if(!auth)return reply({error:'Sign in required'},401)
 const db=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_ANON_KEY')!,{global:{headers:{Authorization:auth}}})
 const {data:{user},error}=await db.auth.getUser();if(error||!user)return reply({error:'Sign in required'},401)
 const owner=await db.rpc('is_owner');if(owner.error||!owner.data)return reply({error:'Owner access required'},403)
 const quota=await db.rpc('consume_metadata_quota');if(quota.error||!quota.data)return reply({error:'Lookup limit reached. Try again in a minute.'},429)
 try{
 const body=await req.text();if(body.length>4096)throw Error('Request too large');const {url}=JSON.parse(body);let u=validate(url)
 let response:Response|undefined
 const signal=AbortSignal.timeout(10000)
 for(let i=0;i<5;i++){
 response=await fetch(u,{redirect:'manual',signal,headers:{Accept:'text/html','User-Agent':'ChristmasWishlist/1.0'}})
 if([301,302,303,307,308].includes(response.status)){const loc=response.headers.get('location');await response.body?.cancel();if(!loc)throw Error('Invalid redirect');u=validate(new URL(loc,u).href);response=undefined;continue}break
 }
 if(!response?.ok||!response.body||!response.headers.get('content-type')?.includes('text/html'))throw Error('Retailer did not return an accessible product page.')
 const reader=response.body.getReader();let size=0,html='';const decoder=new TextDecoder()
 while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>2_000_000){await reader.cancel();throw Error('Product page too large.')}html+=decoder.decode(value,{stream:true})}html+=decoder.decode()
 const {document}=parseHTML(html);let p:any=null;for(const el of document.querySelectorAll('script[type="application/ld+json"]')){try{p=findProduct(JSON.parse(el.textContent||''));if(p)break}catch{}}
 const meta=(key:string)=>Array.from(document.querySelectorAll('meta')).find(e=>e.getAttribute('property')===key||e.getAttribute('name')===key)?.getAttribute('content')||''
 const offer=Array.isArray(p?.offers)?p.offers[0]:p?.offers
 const amount=offer?.price??meta('product:price:amount');const currency=offer?.priceCurrency??meta('product:price:currency')
 const im=Array.isArray(p?.image)?p.image[0]:p?.image
 const name=clean(p?.name||meta('og:title')||document.title,200)
 if(!name)throw Error('No product title found. Enter details manually.')
 return reply({name,description:clean(p?.description||meta('og:description')||meta('description'),3000),image_url:image((typeof im==='object'?im?.url:im)||meta('og:image'),u),price:amount!==undefined&&amount!==''?clean([currency,amount].filter(Boolean).join(' '),80):null,product_url:url})
 }catch(e){return reply({error:e instanceof Error?e.message:'Could not retrieve product details.'},422)}
})
