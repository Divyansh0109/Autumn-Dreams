import test from 'node:test';
import assert from 'node:assert/strict';
import {handleRequest} from '../lib/studio.js';
import {createSupabaseStore} from '../lib/supabase-store.js';
import endpoint from '../api/studio.js';
function memoryStore(){
 let credentials=null,manuscript=null;const sessions=new Map(),attempts=new Map();
 return {
  getCredentials:async()=>credentials,
  insertCredentials:async(salt,password_hash)=>{credentials??={salt,password_hash}},
  getManuscript:async()=>manuscript,
  getSession:async(hash,now)=>sessions.get(hash)>now?{expires_at:sessions.get(hash)}:null,
  createSession:async(hash,expires)=>sessions.set(hash,expires),
  deleteSession:async(hash)=>sessions.delete(hash),
  reserveAttempt:async(key,now,cutoff)=>{let row=attempts.get(key);if(!row||row.start<=cutoff)row={start:now,tries:0};row.tries++;attempts.set(key,row);return row.tries},
  clearAttempts:async(key)=>attempts.delete(key),
  saveManuscript:async(revision,scenes_json)=>{if((manuscript?.revision??0)!==revision)return false;manuscript={revision:revision+1,scenes_json};return true},
  rotatePassword:async(oldHash,salt,password_hash)=>{if(credentials.password_hash!==oldHash)return false;credentials={salt,password_hash};sessions.clear();return true}
 }
}
const base='https://test.vercel.app';
const env={ADMIN_PASSWORD:'FreshTestPassword123!'};
function req(store,path,method='GET',body,token,extra={},vars=env){
 const headers={...(body===undefined?{}:{'Content-Type':'application/json','Origin':base}),...(token?{'X-Autumn-Admin-Session':token}:{}),...extra};
 return handleRequest(new Request(base+'/api/studio?route='+encodeURIComponent(path),{method,headers,...(body===undefined?{}:{body:JSON.stringify(body)})}),store,vars);
}
test('only Scene 1 is preloaded; unconfigured deployment is safely read-only',async()=>{
 const data=await(await req(null,'/api/state')).json();
 assert.equal(data.scenes.length,1);assert.equal(data.scenes[0].name,'The Park Bench');
 assert.equal(data.admin,false);assert.equal(data.configured,false);assert.ok(!('notes' in data.scenes[0]));
 assert.ok(data.scenes[0].body.includes('People are plural, Maple.'));
 assert.equal((await req(null,'/api/admin/login','POST',{password:env.ADMIN_PASSWORD})).status,503);
});
test('environment bootstrap, denied writes, admin saves, conflicts, logout and password rotation',async()=>{
 const store=memoryStore();
 let state=await(await req(store,'/api/state')).json();assert.equal(state.configured,true);assert.equal(state.admin,false);
 assert.equal((await req(store,'/api/manuscript','PUT',{revision:0,scenes:[]})).status,401);
 assert.equal((await req(store,'/api/admin/setup','POST',{password:'OtherPass1234!'})).status,403);
 assert.equal((await req(store,'/api/admin/login','POST',{password:'IncorrectPassword!'})).status,401);
 assert.equal((await req(store,'/api/admin/login','POST',{password:env.ADMIN_PASSWORD},null,{Origin:'https://other.test'})).status,403);
 let login=await req(store,'/api/admin/login','POST',{password:env.ADMIN_PASSWORD});assert.equal(login.status,200);
 assert.match(login.headers.get('set-cookie'),/HttpOnly/);let {sessionToken}=await login.json();assert.match(sessionToken,/^[a-f0-9]{64}$/);
 state=await(await req(store,'/api/state','GET',undefined,sessionToken)).json();assert.equal(state.admin,true);
 let scenes=state.scenes.concat({id:'scene-2',name:'Scene 2',slugline:'EXT. NIGHT',body:'Test scene.',notes:'Private notes'});
 assert.equal((await req(store,'/api/manuscript','PUT',{revision:state.revision,scenes},sessionToken)).status,200);
 assert.equal((await req(store,'/api/manuscript','PUT',{revision:state.revision,scenes},sessionToken)).status,409);
 state=await(await req(store,'/api/state')).json();assert.equal(state.scenes.length,2);assert.ok(!('notes' in state.scenes[1]));
 const old=sessionToken;
 const change=await req(store,'/api/admin/password','POST',{currentPassword:env.ADMIN_PASSWORD,password:'UpdatedTestPassword456!'},sessionToken);assert.equal(change.status,200);
 assert.equal((await(await req(store,'/api/state','GET',undefined,old)).json()).admin,false);
 assert.equal((await req(store,'/api/admin/login','POST',{password:env.ADMIN_PASSWORD})).status,401);
 login=await req(store,'/api/admin/login','POST',{password:'UpdatedTestPassword456!'});assert.equal(login.status,200);sessionToken=(await login.json()).sessionToken;
 assert.equal((await req(store,'/api/admin/logout','POST',{},sessionToken)).status,200);
 assert.equal((await req(store,'/api/manuscript','PUT',{revision:1,scenes},sessionToken)).status,401);
});
test('login attempts limited; no unprotected password setup',async()=>{
 const store=memoryStore();
 for(let i=0;i<8;i++)assert.equal((await req(store,'/api/admin/login','POST',{password:'WrongPassword123!'})).status,401);
 assert.equal((await req(store,'/api/admin/login','POST',{password:env.ADMIN_PASSWORD})).status,429);
 const fresh=memoryStore();assert.equal((await req(fresh,'/api/admin/login','POST',{password:'AnythingLongEnough!'},null,{},{})).status,503);
});
test('Supabase store uses server-only key and expected RPC routes',async()=>{
 const calls=[];
 const fakeFetch=async(url,opts)=>{calls.push({url,opts});return new Response(url.includes('studio_save_manuscript')?'true':'[]',{status:200})};
 const store=createSupabaseStore({SUPABASE_URL:'https://example.supabase.co',SUPABASE_SERVICE_ROLE_KEY:'sb_secret_test_only'},fakeFetch);
 await store.getCredentials();assert.equal(await store.saveManuscript(0,'[]',1),true);
 assert.equal(calls[0].opts.headers.apikey,'sb_secret_test_only');assert.equal(calls[0].opts.headers.Authorization,undefined);
 assert.match(calls[1].url,/rest\/v1\/rpc\/studio_save_manuscript$/);assert.deepEqual(JSON.parse(calls[1].opts.body),{p_revision:0,p_content:'[]',p_now:1});
 assert.equal(createSupabaseStore({}),null);
});
test('Vercel API entrypoint exposes Scene 1 without environment configuration',async()=>{
 if(process.env.SUPABASE_URL&&process.env.SUPABASE_SERVICE_ROLE_KEY)return;
 const res=await endpoint.fetch(new Request(base+'/api/studio?route=%2Fapi%2Fstate'));
 assert.equal(res.status,200);assert.equal((await res.json()).scenes[0].name,'The Park Bench');
});
