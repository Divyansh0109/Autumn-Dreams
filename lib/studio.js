import { INITIAL_SCENES } from './initial-scenes.js';
const encoder = new TextEncoder();
const SESSION_SECONDS = 12 * 60 * 60, WINDOW = 15 * 60, MAX_TRIES = 8;
const now = () => Math.floor(Date.now() / 1000);
const hex = bytes => Array.from(new Uint8Array(bytes), n => n.toString(16).padStart(2,'0')).join('');
const fromHex = value => Uint8Array.from(value.match(/.{2}/g) || [], b => parseInt(b,16));
const random = n => hex(crypto.getRandomValues(new Uint8Array(n)));
const digest = async value => hex(await crypto.subtle.digest('SHA-256',encoder.encode(value)));
function equal(a,b) { if(typeof a!=='string'||typeof b!=='string'||a.length!==b.length)return false;let x=0;for(let i=0;i<a.length;i++)x|=a.charCodeAt(i)^b.charCodeAt(i);return x===0; }
async function derive(password,salt) {
  const key=await crypto.subtle.importKey('raw',encoder.encode(password),'PBKDF2',false,['deriveBits']);
  return hex(await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt:fromHex(salt),iterations:100000},key,256));
}
const validPassword = password => typeof password==='string' && password.length>=12 && password.length<=256;
const json=(data,status=200,extra={})=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff',...extra}});
const fail=(error,status)=>json({error},status);
const cookie=(token,secure,maxAge=SESSION_SECONDS)=>'autumn_admin='+token+'; Path=/; HttpOnly; Max-Age='+maxAge+(secure?'; SameSite=None; Secure; Partitioned':'; SameSite=Strict');
const fallbackSummary = id => INITIAL_SCENES.find(s=>s.id===id)?.summary||'';
const validId = id => typeof id==='string'&&/^[-A-Za-z0-9_]{1,100}$/.test(id);
function publicScenes(scenes,admin){ return scenes.map(s=>{const summary=s.summary??fallbackSummary(s.id);return admin?{...s,summary}:({id:s.id,name:s.name,slugline:s.slugline,body:s.body,summary});}); }
async function sceneExists(store,id){
  if(!validId(id))return false;
  const stored=await store.getManuscript(),scenes=stored?JSON.parse(stored.scenes_json):INITIAL_SCENES;
  return scenes.some(s=>s.id===id);
}
const defaultCover = () => new Response(null,{status:302,headers:{Location:'/hero.png','Cache-Control':'no-store'}});
const commentFields = c => ({id:c.id,scene_id:c.scene_id,name:c.name,body:c.body,created_at:c.created_at,approved:c.approved});
function validScenes(scenes) {
  if(!Array.isArray(scenes)||scenes.length<1||scenes.length>100)return null;
  const seen=new Set(), result=[];
  for(const s of scenes){
    if(!s||typeof s.id!=='string'||!/^[-A-Za-z0-9_]{1,100}$/.test(s.id)||seen.has(s.id)||
      typeof s.name!=='string'||s.name.length>180||typeof s.slugline!=='string'||s.slugline.length>280||
      typeof s.body!=='string'||s.body.length>180000||typeof s.notes!=='string'||s.notes.length>30000||(s.summary!==undefined&&(typeof s.summary!=='string'||s.summary.length>12000)))return null;
    seen.add(s.id);result.push({id:s.id,name:s.name,slugline:s.slugline,body:s.body,notes:s.notes,summary:s.summary??fallbackSummary(s.id)});
  }
  const serialized=JSON.stringify(result);return serialized.length<=600000?serialized:null;
}
async function input(req,limit=900000){
  if(Number(req.headers.get('content-length')||0)>limit)throw Object.assign(new Error('Request too large.'),{status:413});
  const raw=await req.text();
  if(raw.length>limit)throw Object.assign(new Error('Request too large.'),{status:413});
  try { const data=JSON.parse(raw);if(!data||typeof data!=='object'||Array.isArray(data))throw Error();return data; }
  catch { throw Object.assign(new Error('Invalid request.'),{status:400}); }
}
async function session(req,store){
  const header=req.headers.get('x-autumn-admin-session');
  const token=(req.headers.get('cookie')||'').match(/(?:^|;\s*)autumn_admin=([a-f0-9]{64})(?:;|$)/)?.[1];
  for(const candidate of new Set([header,token].filter(t=>/^[a-f0-9]{64}$/.test(t||'')))){
    const hash=await digest(candidate);if(await store.getSession(hash,now()))return hash;
  }
  return null;
}
async function createSession(store){
  const token=random(32),time=now();await store.createSession(await digest(token),time+SESSION_SECONDS,time);return token;
}
async function rate(req,store){
  const ip=(req.headers.get('x-vercel-forwarded-for')||req.headers.get('x-forwarded-for')||'local').split(',')[0].trim();
  const key=await digest(ip),time=now(),count=await store.reserveAttempt(key,time,time-WINDOW);
  return {allowed:Number(count)<=MAX_TRIES,key};
}
export async function handleRequest(req,store,env={}){
  const url=new URL(req.url);
  // A single Vercel serverless function routes all operations by this query.
  const path=url.searchParams.get('route')||url.pathname;
  const method=req.method,secure=url.protocol==='https:';
  try{
    if(method!=='GET'&&req.headers.get('origin')!==url.origin)return fail('Invalid request origin.',403);
    if(!store){
      if(path==='/api/cover'&&method==='GET')return defaultCover();
      if(path==='/api/state'&&method==='GET')return json({scenes:publicScenes(INITIAL_SCENES,false),revision:0,admin:false,configured:false,setupAvailable:false,storageConfigured:false});
      return fail('Database not configured. Set the Supabase environment variables in Vercel and redeploy.',503);
    }
    const initialPassword=env.ADMIN_PASSWORD;
    if(path==='/api/state'&&method==='GET'){
      const admin=!!await session(req,store),stored=await store.getManuscript(),credentials=await store.getCredentials();
      const scenes=stored?JSON.parse(stored.scenes_json):INITIAL_SCENES;
      return json({scenes:publicScenes(scenes,admin),revision:stored?.revision??0,admin,configured:!!credentials||validPassword(initialPassword),setupAvailable:false,storageConfigured:true});
    }
    // Public comments are deliberately moderated before publication.
    if(path==='/api/comments'&&method==='GET'){
      const id=url.searchParams.get('sceneId');
      if(!await sceneExists(store,id))return fail('Scene not found.',404);
      const isAdmin=!!await session(req,store);
      try{return json({comments:(await store.listComments(id,isAdmin)).map(commentFields)});}
      catch{return fail('Comments are unavailable. The owner must run shire-migration.sql.',503);}
    }
    if(path==='/api/comments'&&method==='POST'){
      const {sceneId,name,body,website}=await input(req,16000);
      if(!await sceneExists(store,sceneId))return fail('Scene not found.',404);
      if(typeof name!=='string'||typeof body!=='string'||name.trim().length<1||name.trim().length>60||body.trim().length<1||body.trim().length>1500||website)return fail('Enter a name and a comment (up to 1500 characters).',400);
      const ip=(req.headers.get('x-vercel-forwarded-for')||req.headers.get('x-forwarded-for')||'local').split(',')[0].trim();
      const time=now(),count=await store.reserveAttempt(await digest('shire-comments:'+ip),time,time-600);
      if(Number(count)>3)return fail('Too many comments. Please try again in 10 minutes.',429);
      try{await store.addComment({id:crypto.randomUUID(),scene_id:sceneId,name:name.trim(),body:body.trim(),created_at:time,approved:false});}
      catch{return fail('Comments are unavailable. Try again later.',503);}
      return json({ok:true,pending:true},201);
    }
    if(path==='/api/comments/moderate'&&method==='POST'){
      if(!await session(req,store))return fail('Admin authentication required.',401);
      const {id,sceneId,action}=await input(req,4096);
      if(!await sceneExists(store,sceneId)||typeof id!=='string'||!/^[-a-f0-9]{36}$/.test(id)||!['approve','hide','delete'].includes(action))return fail('Invalid moderation request.',400);
      await store.moderateComment(sceneId,id,action);return json({ok:true});
    }
    if(path==='/api/cover'&&method==='GET'){
      const id=url.searchParams.get('sceneId');
      if(!await sceneExists(store,id))return defaultCover();
      try{
        const cover=await store.getCover(id);
        if(!cover)return defaultCover();
        return new Response(Buffer.from(cover.jpeg_base64,'base64'),{headers:{'Content-Type':'image/jpeg','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
      }catch{return defaultCover();}
    }
    if(path==='/api/cover'&&method==='POST'){
      if(!await session(req,store))return fail('Admin authentication required.',401);
      const {sceneId,image}=await input(req,850000);
      if(!await sceneExists(store,sceneId))return fail('Scene not found. Save the scene first.',404);
      try{
        if(image===null){await store.deleteCover(sceneId);return json({ok:true});}
        if(typeof image!=='string'||image.length>740000||!/^[A-Za-z0-9+/]+={0,2}$/.test(image))return fail('Please upload a JPEG cover under 550 KB.',400);
        const bytes=Buffer.from(image,'base64');
        if(bytes.length<4||bytes[0]!==255||bytes[1]!==216||bytes[2]!==255||bytes.at(-2)!==255||bytes.at(-1)!==217)return fail('Invalid JPEG cover.',400);
        await store.saveCover(sceneId,image,now());return json({ok:true});
      }catch{return fail('Cover storage is unavailable. The owner must run shire-migration.sql.',503);}
    }
    if(path==='/api/admin/setup'&&method==='POST')return fail('Set ADMIN_PASSWORD in your Vercel project environment variables. Then log in.',403);
    if(path==='/api/admin/login'&&method==='POST'){
      const limit=await rate(req,store);if(!limit.allowed)return fail('Too many attempts. Try again in 15 minutes.',429);
      const {password}=await input(req,4096);
      if(!validPassword(password))return fail('Incorrect password.',401);
      let stored=await store.getCredentials();
      // Bootstrap ONLY when the server environment contains the owner's chosen password.
      if(!stored){
        if(!validPassword(initialPassword))return fail('Admin password not configured. Set ADMIN_PASSWORD in Vercel.',503);
        if(!equal(await digest(password),await digest(initialPassword)))return fail('Incorrect password.',401);
        const salt=random(16);await store.insertCredentials(salt,await derive(password,salt),now());
        stored=await store.getCredentials();
      }
      if(!stored||!equal(await derive(password,stored.salt),stored.password_hash))return fail('Incorrect password.',401);
      await store.clearAttempts(limit.key);
      const token=await createSession(store);return json({ok:true,sessionToken:token},200,{'Set-Cookie':cookie(token,secure)});
    }
    if(path==='/api/admin/logout'&&method==='POST'){
      const hash=await session(req,store);if(hash)await store.deleteSession(hash);
      return json({ok:true},200,{'Set-Cookie':cookie('',secure,0)});
    }
    if(path==='/api/admin/password'&&method==='POST'){
      if(!await session(req,store))return fail('Sign in as admin first.',401);
      const limit=await rate(req,store);if(!limit.allowed)return fail('Too many attempts. Try again in 15 minutes.',429);
      const {currentPassword,password}=await input(req,4096);
      if(!validPassword(password))return fail('Use at least 12 characters (up to 256).',400);
      const stored=await store.getCredentials();
      if(!stored||!validPassword(currentPassword)||!equal(await derive(currentPassword,stored.salt),stored.password_hash))return fail('Current password is incorrect.',401);
      const salt=random(16),hash=await derive(password,salt);
      if(!await store.rotatePassword(stored.password_hash,salt,hash,now()))return fail('Password changed elsewhere. Please sign in again.',409);
      await store.clearAttempts(limit.key);
      const token=await createSession(store);return json({ok:true,sessionToken:token},200,{'Set-Cookie':cookie(token,secure)});
    }
    if(path==='/api/manuscript'&&method==='PUT'){
      if(!await session(req,store))return fail('Admin authentication required.',401);
      const data=await input(req),content=validScenes(data.scenes);
      if(!content||!Number.isSafeInteger(data.revision)||data.revision<0)return fail('Invalid manuscript or size limit reached.',400);
      if(!await store.saveManuscript(data.revision,content,now()))return fail('Another editor has changed the manuscript. Export your draft before reloading.',409);
      return json({ok:true,revision:data.revision+1});
    }
    return fail('Not found.',404);
  }catch(error){
    if(error.status)return fail(error.message,error.status);
    console.error('Shire database or API error:',error?.name);
    return fail('The studio database is unavailable. Check Supabase settings and schema.sql, then retry.',503);
  }
}
