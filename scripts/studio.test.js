import test from 'node:test';
import assert from 'node:assert/strict';
import {handleRequest} from '../lib/studio.js';
import {createSupabaseStore} from '../lib/supabase-store.js';
import endpoint from '../api/studio.js';
function memoryStore(){
 let credentials=null,manuscript=null;const sessions=new Map(),attempts=new Map(),comments=new Map(),covers=new Map();
 return {
  listComments:async(id,admin)=>[...comments.values()].filter(c=>c.scene_id===id&&(admin||c.approved)),
  addComment:async row=>comments.set(row.id,row),
  moderateComment:async(sceneId,id,action)=>{const c=comments.get(id);if(c?.scene_id!==sceneId)return;if(action==='delete')comments.delete(id);else c.approved=action==='approve'},
  getCover:async id=>covers.get(id)||null,
  saveCover:async(id,jpeg_base64)=>covers.set(id,{jpeg_base64}),
  deleteCover:async id=>covers.delete(id),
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
function req(store,path,method='GET',body,token,extra={},vars=env,query={}){
 const headers={...(body===undefined?{}:{'Content-Type':'application/json','Origin':base}),...(token?{'X-Autumn-Admin-Session':token}:{}),...extra};
 return handleRequest(new Request(base+'/api/studio?'+new URLSearchParams({route:path,...query}),{method,headers,...(body===undefined?{}:{body:JSON.stringify(body)})}),store,vars);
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

test('existing manuscript receives Scene 1 overview without overwriting text; summaries save publicly',async()=>{
 const store=memoryStore(),original=(await(await req(store,'/api/state')).json()).scenes[0];
 assert.match(original.summary,/Scene 1 introduces Leo/);
 const old={id:original.id,name:original.name,slugline:original.slugline,body:'Existing edited screenplay',notes:'private'};
 await store.saveManuscript(0,JSON.stringify([old]));
 let state=await(await req(store,'/api/state')).json();assert.equal(state.scenes[0].body,old.body);assert.match(state.scenes[0].summary,/ordinary evening/);assert.equal('notes' in state.scenes[0],false);
 const token=(await(await req(store,'/api/admin/login','POST',{password:env.ADMIN_PASSWORD})).json()).sessionToken;
 const next={...old,summary:'Updated public overview'};
 assert.equal((await req(store,'/api/manuscript','PUT',{revision:1,scenes:[next]},token)).status,200);
 state=await(await req(store,'/api/state')).json();assert.equal(state.scenes[0].summary,next.summary);assert.equal(state.scenes[0].body,old.body);
});
test('guest comments are scene-specific, pending by default, moderated only by admin, and rate limited',async()=>{
 const store=memoryStore(),query={sceneId:'scene-1'};
 const get=async token=>(await(await req(store,'/api/comments','GET',undefined,token,{},env,query)).json()).comments;
 const comment={...query,name:'Reader',body:'Loved the scene <script>alert(1)</script>'};
 assert.equal((await req(store,'/api/comments','POST',{...comment,sceneId:'invalid'})).status,404);
 assert.equal((await req(store,'/api/comments','POST',{...comment,website:'spam'})).status,400);
 assert.equal((await req(store,'/api/comments','POST',comment)).status,201);
 assert.deepEqual(await get(),[]);
 const token=(await(await req(store,'/api/admin/login','POST',{password:env.ADMIN_PASSWORD})).json()).sessionToken;
 const list=await get(token);assert.equal(list.length,1);assert.equal(list[0].approved,false);
 const mod={...query,id:list[0].id,action:'approve'};
 assert.equal((await req(store,'/api/comments/moderate','POST',mod)).status,401);
 assert.equal((await req(store,'/api/comments/moderate','POST',mod,token)).status,200);
 assert.equal((await get())[0].body,comment.body);
 await req(store,'/api/comments/moderate','POST',{...mod,action:'hide'},token);assert.deepEqual(await get(),[]);
 await req(store,'/api/comments/moderate','POST',{...mod,action:'delete'},token);assert.deepEqual(await get(token),[]);
 for(let i=0;i<2;i++)assert.equal((await req(store,'/api/comments','POST',comment)).status,201);
 assert.equal((await req(store,'/api/comments','POST',comment)).status,429);
});
test('cover uploads require admin; valid images persist and reset to fallback',async()=>{
 const store=memoryStore(),query={sceneId:'scene-1'},image=Buffer.from([255,216,255,224,1,2,255,217]).toString('base64');
 const get=()=>req(store,'/api/cover','GET',undefined,null,{},env,query);
 assert.equal((await get()).headers.get('location'),'/hero.png');
 assert.equal((await req(store,'/api/cover','POST',{...query,image})).status,401);
 const token=(await(await req(store,'/api/admin/login','POST',{password:env.ADMIN_PASSWORD})).json()).sessionToken;
 assert.equal((await req(store,'/api/cover','POST',{...query,image:'not-an-image'},token)).status,400);
 assert.equal((await req(store,'/api/cover','POST',{...query,image},token)).status,200);
 const photo=await get();assert.equal(photo.headers.get('content-type'),'image/jpeg');assert.equal(Buffer.from(await photo.arrayBuffer()).toString('base64'),image);
 assert.equal((await req(store,'/api/cover','POST',{...query,image:null},token)).status,200);assert.equal((await get()).headers.get('location'),'/hero.png');
});
test('missing Shire migration does not break the reading state or default artwork',async()=>{
 const store=memoryStore();store.getCover=async()=>{throw Error('missing table')};store.listComments=store.getCover;
 const query={sceneId:'scene-1'};
 assert.equal((await req(store,'/api/state')).status,200);
 assert.equal((await req(store,'/api/cover','GET',undefined,null,{},env,query)).status,302);
 assert.equal((await req(store,'/api/comments','GET',undefined,null,{},env,query)).status,503);
});
