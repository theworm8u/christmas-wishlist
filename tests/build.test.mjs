import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
test('Vite uses relative base and hash routing for Pages',()=>{
 assert.match(readFileSync('vite.config.ts','utf8'),/base:'\.\/'/)
 assert.match(readFileSync('src/main.tsx','utf8'),/location.hash==='#admin'/)
})
test('migration keeps claim hashes outside exposed schema and uses conditional atomic update',()=>{
 const sql=readFileSync('supabase/migrations/202612050001_init.sql','utf8')
 assert.match(sql,/create table private.claims/)
 assert.match(sql,/update public.gifts set claimed=true where id=p_id and claimed=false/)
 assert.match(sql,/enable row level security/)
})
