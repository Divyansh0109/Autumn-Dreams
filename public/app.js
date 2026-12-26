(() => {
const $=id=>document.getElementById(id), initial=window.INITIAL_SCENES;
const clone=o=>JSON.parse(JSON.stringify(o));
let scenes=clone(initial), active='scene-1', mode='overview', theme='dark', font=19, saveTimer, toastTimer;
let focus=false,localOK=true,admin=false,setupAvailable=false,configured=false,ready=false,revision=0,dirty=false,saving=null,legacyDraft=null,backupDraft=null,sessionToken=null;
try{sessionToken=sessionStorage.getItem('autumn-admin-session')||null}catch{};
try{
 const cached=JSON.parse(localStorage.getItem('autumn-studio-v1')||'null');
 const prefs=JSON.parse(localStorage.getItem('autumn-studio-preferences')||'null')||cached;
 if(cached?.scenes?.length)legacyDraft=cached;
 backupDraft=JSON.parse(localStorage.getItem('autumn-studio-admin-draft')||'null');
 if(prefs){theme=prefs.theme==='paper'?'paper':'dark';font=Math.max(15,Math.min(25,Number(prefs.font)||19));}
}catch(e){localOK=false;}
if(!scenes.some(s=>s.id===active))active=scenes[0].id;
const current=()=>scenes.find(s=>s.id===active);
const wordcount=s=>s.body.replace(/^>\s?/gm,'').trim().split(/\s+/).filter(Boolean).length;
const readtime=s=>Math.max(1,Math.ceil(wordcount(s)/200))+' min read';
const index=()=>scenes.findIndex(s=>s.id===active);
const num=i=>String(i+1).padStart(2,'0');
const roman=i=>['I','II','III','IV','V','VI','VII','VIII','IX','X'][i]||String(i+1);
const el=(tag,cls,text)=>{let e=document.createElement(tag);if(cls)e.className=cls;if(text!==undefined)e.textContent=text;return e};
function prefs(){try{localStorage.setItem('autumn-studio-preferences',JSON.stringify({active,theme,font}));localOK=true}catch(e){localOK=false}}
function setAdminSession(token){sessionToken=/^[a-f0-9]{64}$/.test(token||'')?token:null;try{if(sessionToken)sessionStorage.setItem('autumn-admin-session',sessionToken);else sessionStorage.removeItem('autumn-admin-session')}catch{}}
function apiURL(path,query={}){return '/api/studio?'+new URLSearchParams({route:path,...query}).toString()}
async function api(path,method='GET',data,query={}){const headers={Accept:'application/json'};if(data!==undefined)headers['Content-Type']='application/json';if(sessionToken)headers['X-Autumn-Admin-Session']=sessionToken;let res;try{res=await fetch(apiURL(path,query),{method,credentials:'same-origin',cache:'no-store',headers,body:data!==undefined?JSON.stringify(data):undefined})}catch{throw new Error('Unable to connect. Please try again.')}let value;try{value=await res.json()}catch{throw new Error('The server returned an unexpected response. Please try opening the site in its own browser tab.')}if(!res.ok)throw new Error(value.error||'Request failed. Please try again.');return value}
function writeBackup(){try{backupDraft={scenes:clone(scenes),active};localStorage.setItem('autumn-studio-admin-draft',JSON.stringify(backupDraft))}catch(e){localOK=false}}
function markDirty(){if(!admin)return;dirty=true;writeBackup();$('savedText').textContent='Unsaved changes';}
async function save(){prefs();clearTimeout(saveTimer);if(!admin||!dirty)return saving||true;if(saving)return saving;
 saving=(async()=>{try{while(dirty){dirty=false;$('savedText').textContent='Saving to manuscript…';const result=await api('/api/manuscript','PUT',{revision,scenes:clone(scenes)});revision=result.revision} $('savedText').textContent='Saved to manuscript';try{localStorage.removeItem('autumn-studio-admin-draft');backupDraft=null}catch{}return true}catch(error){dirty=true;writeBackup();$('savedText').textContent='Unsaved — retry or export';notify(error.message);return false}finally{saving=null}})();return saving;
}
function queueSave(){markDirty();clearTimeout(saveTimer);saveTimer=setTimeout(save,650)}
function updateAdminUI(){document.querySelectorAll('[data-admin]').forEach(e=>e.hidden=!admin);$('adminBtn').textContent=admin?'Admin •':'Admin';$('adminSideBtn').lastChild.textContent=admin?' Admin settings':' Admin access';$('savedText').textContent=admin?(dirty?'Unsaved changes':'Admin · manuscript synced'):(ready?'Reader access':'Read-only · offline');$('adminBtn').setAttribute('aria-label',admin?'Admin settings':'Admin login');}
async function refreshState(){try{let state=await api('/api/state');admin=state.admin;setupAvailable=state.setupAvailable;configured=state.configured;revision=state.revision;scenes=state.scenes;ready=true;if(!admin&&sessionToken)setAdminSession(null);if(!scenes.some(s=>s.id===active))active=scenes[0].id;if(!admin&&mode==='write')mode='overview';updateAdminUI();render();return true}catch(error){ready=false;admin=false;if(mode==='write')mode='overview';updateAdminUI();render();notify('Could not connect to the manuscript. Reading offline.');return false}}
function notify(text){$('toast').textContent=text;$('toast').classList.add('visible');clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').classList.remove('visible'),2400)}
const beats=[['A solitary writer','The wind carries'],['An unexpected arrival','The girl finally reaches'],['The poem','A gust of wind swept'],['The silence turns warm','The sun gently begins'],['A number, not a goodbye','The Moon was at the door']];
function parse(body,target,withBeats=false){target.replaceChildren();let beatMap=[];let parts=body.trim().split(/\n\s*\n/).filter(Boolean);if(!parts.length){target.append(el('p','thought','Your scene begins here.'));return beatMap}
for(let i=0;i<parts.length;i++){let part=parts[i].trim(), node;const dialogue=part.match(/^([^\n:]{1,45}):\s*\n([\s\S]+)$/);if(part.startsWith('>')){node=el('div','verse',part.replace(/^>\s?/gm,''))}else if(dialogue){node=el('div','dialogue');node.append(el('div','speaker '+dialogue[1].trim().toLowerCase().replace(/[^a-z]/g,''),dialogue[1]),el('div','spoken'+(dialogue[2].trim().startsWith('[')&&dialogue[2].trim().endsWith(']')?' thought':''),dialogue[2].trim()))}else if(part.startsWith('[')&&part.endsWith(']')){node=el('p','thought',part)}else if(/^.{1,50}monologue$/i.test(part)){node=el('div','monologue',part)}else{node=el('p','',part)}node.id=target.id+'-block-'+i;node.style.scrollMarginTop='105px';if(withBeats){const matching=beats.find(b=>part.replace(/^>\s?/,'').startsWith(b[1]));if(matching)beatMap.push({name:matching[0],id:node.id})}target.append(node)}
return beatMap}
function sidebar(){let list=$('sceneList');list.replaceChildren();scenes.forEach((s,i)=>{let b=el('button','scene-button'+(s.id===active?' active':''));b.setAttribute('aria-current',s.id===active?'page':'false');let label=el('span','scene-label');label.append(el('b','',s.name||'Untitled scene'),el('small','',readtime(s)));b.append(el('span','scene-number',num(i)),label);if(s.id===active)b.append(el('span','selected-dot'));b.onclick=()=>select(s.id);list.append(b)})}
function select(id){if(!scenes.some(s=>s.id===id))return;active=id;if(mode!=='write')mode='overview';save();render();scrollTo({top:0,behavior:'instant'});$('sidebar').classList.remove('open')}
let commentRequest=0,coverVersions={},commentScene=null;
function coverURL(id){return apiURL('/api/cover',{sceneId:id,v:coverVersions[id]||'1'})}
function renderCover(){const bg='url("'+coverURL(active)+'"),url("/hero.png")';$('hero').style.backgroundImage=bg;$('coverPreview').style.backgroundImage=bg;}
function render(){const s=current(),i=index();sidebar();renderCover();$('overviewSceneNumber').textContent='SCENE '+num(i)+' · NOTES';$('overviewTitle').textContent=s.name||'Untitled scene';$('overviewReadTime').textContent=readtime(s);$('sceneTotal').textContent=scenes.length+' scene'+(scenes.length===1?'':'s');$('sceneSummary').replaceChildren();(s.summary||'').trim().split(/\n\s*\n/).filter(Boolean).forEach(p=>$('sceneSummary').append(el('p','',p)));if(!s.summary?.trim())$('sceneSummary').append(el('p','subtle','A summary will be added by the writer.'));$('sceneSummaryInput').value=s.summary||'';$('heroTag').textContent='SCENE '+num(i);$('heroTitle').textContent=s.name||'Untitled Scene';$('heroCaption').textContent=s.id==='scene-1'?'A quiet evening. An unexpected encounter.':s.slugline||'A new moment unfolds.';$('heroSetting').textContent=s.id==='scene-1'?'Early autumn · Evening':s.slugline||'New scene';$('readTime').textContent=readtime(s);$('sceneIndex').textContent='Scene '+roman(i);$('slugline').textContent=s.slugline||'UNTITLED SCENE';$('contextTitle').textContent=s.name||'Untitled scene';$('contextMeta').textContent=wordcount(s).toLocaleString()+' words · '+readtime(s);$('castSection').hidden=s.id!=='scene-1';let beatMap=parse(s.body,$('reader'),s.id==='scene-1');if(!beatMap.length&&s.body.trim())beatMap=[{name:'Beginning',id:'reader-block-0'}];$('beatList').replaceChildren();beatMap.forEach((b,i)=>{const btn=el('button','beat-link'+(i===0?' current':''),b.name);btn.dataset.target=b.id;btn.onclick=()=>document.getElementById(b.id)?.scrollIntoView({behavior:'smooth',block:'start'});$('beatList').append(btn)});if(!beatMap.length)$('beatList').append(el('p','subtle','No scene beats yet.'));$('sceneEnd').querySelector(':scope > span').textContent='END OF SCENE '+num(i);$('prevScene').disabled=i===0;$('nextScene').textContent=i===scenes.length-1?(admin?'New scene':'End of manuscript'):'Next scene';$('nextScene').disabled=i===scenes.length-1&&!admin;$('prevScene').onclick=()=>select(scenes[index()-1]?.id);$('nextScene').onclick=()=>index()===scenes.length-1?newScene():select(scenes[index()+1].id);$('sceneName').value=s.name;$('sceneSlug').value=s.slugline;$('scriptEditor').value=s.body;$('sceneNotes').value=s.notes||'';renderPreview();applyMode();progress();if(mode!=='write')loadComments();}
function renderPreview(){let s=current();parse(s.body,$('preview'));$('wordCount').textContent=wordcount(s)+' words';}
function applyMode(){for(const [id,value] of [['homeBtn','overview'],['readBtn','read'],['writeBtn','write']]){$(id).classList.toggle('active',mode===value);$(id).setAttribute('aria-pressed',mode===value)}$('hero').hidden=mode==='write';$('readingLayout').hidden=mode!=='read';$('overviewPane').hidden=mode!=='overview';$('editorPane').hidden=mode!=='write';$('commentsPane').hidden=mode==='write';}
function setMode(m){if(m==='write'&&!admin)return openAdmin();mode=m;render();window.scrollTo({top:0,behavior:'instant'})}
function newScene(name='Untitled scene',body=''){if(!admin)return openAdmin();const s={id:'scene-'+Date.now()+'-'+Math.random().toString(36).slice(2,6),name,slugline:'',body,notes:'',summary:''};scenes.push(s);active=s.id;mode='write';markDirty();save();render();$('sidebar').classList.remove('open');window.scrollTo({top:0,behavior:'instant'});$('sceneName').focus();$('sceneName').select()}
function setTheme(){document.body.classList.toggle('paper',theme==='paper');$('themeBtn').textContent=theme==='paper'?'☀':'☾';$('themeBtn').setAttribute('title',theme==='paper'?'Switch to dark theme':'Switch to paper theme');document.documentElement.style.setProperty('--reader-size',font+'px')}
function progress(){if(mode!=='read')return;const a=$('reader').getBoundingClientRect();const pct=Math.round(Math.max(0,Math.min(100,(window.innerHeight-a.top-70)/Math.max(1,a.height)*100)));$('progressFill').style.width=pct+'%';$('progressLabel').textContent=pct+'% read';let items=[...$('beatList').querySelectorAll('button')];let now=items[0];items.forEach(item=>{if(document.getElementById(item.dataset.target)?.getBoundingClientRect().top<180)now=item});items.forEach(i=>i.classList.toggle('current',i===now))}
function dialog(title,build){$('dialogTitle').textContent=title;$('dialogContent').replaceChildren();build($('dialogContent'));$('dialog').showModal()}
function btn(label,fn,primary=false){const b=el('button',primary?'primary-btn':'outline-btn',label);b.type='button';b.onclick=fn;return b}
function row(...children){const r=el('div','row');r.append(...children);return r}
function textExport(all=false){const data=(all?scenes:[current()]).map(s=>'SCENE '+num(scenes.indexOf(s))+' — '+s.name+'\n'+s.slugline+'\n\n'+s.body.replace(/^>\s?/gm,'')+'\n\nEND OF SCENE').join('\n\n————————————————\n\n');const link=document.createElement('a');link.href=URL.createObjectURL(new Blob([data],{type:'text/plain;charset=utf-8'}));link.download=(all?'Autumn Dreams':current().name||'Scene')+'.txt';document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(link.href),1000);notify('Text exported')}
$('homeBtn').onclick=()=>setMode('overview');$('homeBrand').onclick=e=>{e.preventDefault();setMode('overview')};$('beginReading').onclick=$('beginReadingBottom').onclick=$('readBtn').onclick=()=>setMode('read');$('writeBtn').onclick=()=>setMode('write');$('editSceneBtn').onclick=()=>setMode('write');$('doneBtn').onclick=async()=>{if(!admin)return;const ok=await save();if(ok){setMode('overview');notify('Scene saved to the manuscript')}};
$('newBtn').onclick=$('newLink').onclick=()=>newScene();
$('themeBtn').onclick=()=>{theme=theme==='paper'?'dark':'paper';setTheme();save()};$('focusBtn').onclick=()=>{focus=!focus;document.body.classList.toggle('focus',focus);$('focusBtn').setAttribute('aria-pressed',focus);notify(focus?'Focus mode on':'Focus mode off')};
$('fontDown').onclick=()=>{font=Math.max(15,font-1);setTheme();save()};$('fontUp').onclick=()=>{font=Math.min(25,font+1);setTheme();save()};
$('menuBtn').onclick=()=>{$('sidebar').classList.toggle('open');$('menuBtn').setAttribute('aria-expanded',$('sidebar').classList.contains('open'))};
$('topBtn').onclick=()=>window.scrollTo({top:0,behavior:'smooth'});window.addEventListener('scroll',progress,{passive:true});
$('sceneName').oninput=e=>{if(!admin)return;current().name=e.target.value;sidebar();queueSave()};$('sceneSlug').oninput=e=>{if(!admin)return;current().slugline=e.target.value;queueSave()};$('scriptEditor').oninput=e=>{if(!admin)return;current().body=e.target.value;renderPreview();sidebar();queueSave()};$('sceneSummaryInput').oninput=e=>{if(!admin)return;current().summary=e.target.value;queueSave()};$('sceneNotes').oninput=e=>{if(!admin)return;current().notes=e.target.value;queueSave()};
function insert(text,selectText=''){const a=$('scriptEditor'),start=a.selectionStart,end=a.selectionEnd;const prefix=start&&a.value.slice(0,start).slice(-2)!=='\n\n'?'\n\n':'';a.setRangeText(prefix+text,start,end,'end');a.dispatchEvent(new Event('input'));a.focus();if(selectText){const pos=start+prefix.length+text.indexOf(selectText);a.setSelectionRange(pos,pos+selectText.length)}}
$('actionFormat').onclick=()=>insert('Describe the action.','Describe the action.');$('dialogueFormat').onclick=()=>insert('CHARACTER:\nWrite dialogue.','CHARACTER');$('poemFormat').onclick=()=>insert('> A line of verse\n> Another line','A line of verse');$('thoughtFormat').onclick=()=>insert('[Inner thought.]','Inner thought.');
$('deleteBtn').onclick=()=>dialog('Delete this scene?',c=>{c.append(el('p','',scenes.length===1?'Keep at least one scene in your manuscript.':'This removes the selected scene from the published manuscript.'),row(btn('Cancel',()=>$('dialog').close()),...(scenes.length>1?[btn('Delete',async()=>{if(!admin)return;let i=index();scenes.splice(i,1);active=scenes[Math.max(0,i-1)].id;$('dialog').close();markDirty();render();if(await save())notify('Scene deleted')},true)]:[])))});
$('importBtn').onclick=()=>{if(admin)$('fileInput').click()};$('fileInput').onchange=async e=>{const f=e.target.files[0];if(!f)return;if(!admin)return;if(f.size>180000){notify('Please choose a text file under 180 KB');return}try{newScene(f.name.replace(/\.[^.]+$/,''),await f.text());notify('Text imported')}catch{notify('Could not read this file')}e.target.value=''};
$('notesBtn').onclick=()=>dialog('Scene notes',c=>{let a=el('textarea','dialog-input');a.rows=7;a.value=current().notes||'';a.placeholder='Mood, setting, character intentions…';c.append(a,row(btn('Save notes',async()=>{if(!admin)return;current().notes=a.value.slice(0,30000);$('sceneNotes').value=current().notes;markDirty();$('dialog').close();if(await save())notify('Notes saved')},true)))});
$('overviewBtn').onclick=()=>dialog('Your manuscript',c=>{c.append(el('p','',scenes.length+' scene'+(scenes.length===1?'':'s')+' · '+scenes.reduce((n,s)=>n+wordcount(s),0).toLocaleString()+' words'));scenes.forEach((s,i)=>{let b=el('button','overview-row');b.type='button';b.append(el('span','',num(i)+' · '+(s.name||'Untitled scene')),el('small','',readtime(s)));b.onclick=()=>{$('dialog').close();select(s.id)};c.append(b)});if(admin)c.append(row(btn('New scene',()=>{$('dialog').close();newScene()},true)))});
$('exportBtn').onclick=$('mobileExport').onclick=()=>dialog('Export manuscript',c=>{c.append(el('p','','Keep a copy of your writing, or print the current scene as a PDF.'),row(btn('Current scene · TXT',()=>{textExport();$('dialog').close()},true),btn('All scenes · TXT',()=>{textExport(true);$('dialog').close()}),btn('Print / PDF',()=>{$('dialog').close();setMode('read');setTimeout(()=>print(),150)})))});
window.addEventListener('keydown',e=>{if((e.ctrlKey||e.metaKey)&&e.key==='s'&&admin){e.preventDefault();save().then(ok=>{if(ok)notify('Manuscript saved')})}if(e.key==='Escape'&&focus){focus=false;document.body.classList.remove('focus')}});
window.addEventListener('pagehide',()=>{prefs();if(admin&&dirty)writeBackup()});
window.addEventListener('beforeunload',e=>{if(admin&&(dirty||saving)){e.preventDefault();e.returnValue=''}});
function passwordField(label,autocomplete='current-password'){let wrap=el('label','password-label',label);let input=el('input','dialog-input password-input');input.type='password';input.autocomplete=autocomplete;input.minLength=12;input.maxLength=256;input.required=true;wrap.append(input);return {wrap,input}}
function authDialog(setup){dialog(setup?'Set your admin password':'Admin access',c=>{
 c.append(el('p','',setup?'Create your private password. Only the owner can complete this one-time setup. Choose at least 12 characters.':'Enter the admin password to add and edit scenes. Readers can continue without signing in as admin.'));
 const p=passwordField(setup?'New password':'Password',setup?'new-password':'current-password');c.append(p.wrap);let confirm=setup?passwordField('Confirm password','new-password'):null;if(confirm)c.append(confirm.wrap);
 const feedback=el('p','auth-feedback','');feedback.setAttribute('role','alert');c.append(feedback);
 const submit=btn(setup?'Set password':'Unlock writing desk',async()=>{let password=p.input.value;if(password.length<12){feedback.textContent='Enter at least 12 characters.';return}if(confirm&&confirm.input.value!==password){feedback.textContent='Passwords do not match.';return}submit.disabled=true;feedback.textContent='Checking…';try{const result=await api(setup?'/api/admin/setup':'/api/admin/login','POST',{password});setAdminSession(result.sessionToken);p.input.value='';if(confirm)confirm.input.value='';if(await refreshState()&&admin){$('dialog').close();setMode('write');notify(setup?'Admin password created':'Admin access unlocked')}else{feedback.textContent='Password accepted, but the admin session could not be opened. Open this site in its own browser tab and sign in again.';submit.disabled=false;if(setup){$('dialog').close();authDialog(false)}}}catch(e){feedback.textContent=e.message;submit.disabled=false}},true);
 c.append(row(submit,btn('Cancel',()=>$('dialog').close())));
 [p.input,confirm?.input].filter(Boolean).forEach(input=>input.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();submit.click()}}));
 });}
function maybeDraft(){let draft=backupDraft||legacyDraft;if(!draft?.scenes?.length)return null;const normalize=list=>JSON.stringify(list.map(s=>({id:s.id,name:s.name,slugline:s.slugline||'',body:s.body,notes:s.notes||'',summary:s.summary??initial.find(x=>x.id===s.id)?.summary??''})));return normalize(draft.scenes)===normalize(scenes)?null:draft}
function restoreDraft(){let draft=maybeDraft();if(!draft)return;dialog('Restore a browser draft?',c=>{c.append(el('p','','This will replace the published manuscript with the older writing saved on this device. Export the current manuscript first if you want to keep both.'),row(btn('Cancel',()=>$('dialog').close()),btn('Restore and publish',async()=>{if(!admin)return;scenes=clone(draft.scenes).map(s=>({...s,notes:s.notes||'',slugline:s.slugline||'',summary:s.summary??initial.find(x=>x.id===s.id)?.summary??''}));active=draft.active&&scenes.some(s=>s.id===draft.active)?draft.active:scenes[0].id;markDirty();$('dialog').close();render();if(await save())notify('Browser draft restored')},true)))})}
function changePassword(){dialog('Change admin password',c=>{c.append(el('p','','A new password will sign out other admin sessions.'));const old=passwordField('Current password'),p=passwordField('New password','new-password'),again=passwordField('Confirm new password','new-password');const status=el('p','auth-feedback','');c.append(old.wrap,p.wrap,again.wrap,status);const apply=btn('Change password',async()=>{if(p.input.value.length<12||p.input.value!==again.input.value){status.textContent='Use at least 12 characters and matching passwords.';return}apply.disabled=true;try{const result=await api('/api/admin/password','POST',{currentPassword:old.input.value,password:p.input.value});setAdminSession(result.sessionToken);$('dialog').close();notify('Admin password changed')}catch(e){status.textContent=e.message;apply.disabled=false}},true);c.append(row(apply,btn('Cancel',()=>$('dialog').close())))})}
async function logout(){if(!await save())return;try{await api('/api/admin/logout','POST',{});setAdminSession(null);$('dialog').close();mode='overview';await refreshState();notify('Admin signed out')}catch(e){notify(e.message)}}
async function openAdmin(){if(!ready){if(!await refreshState())return}if(!admin){if(!configured&&!setupAvailable){dialog('Admin setup',c=>{c.append(el('p','','The owner must configure the Supabase database and ADMIN_PASSWORD environment variable in Vercel, then redeploy. See README.md.'),row(btn('Close',()=>$('dialog').close())))});return}authDialog(setupAvailable);return}
 dialog('Admin studio',c=>{c.append(el('p','','You have administrator access. Your edits are saved to the shared manuscript.'),row(btn('Writing desk',()=>{$('dialog').close();setMode('write')},true),btn('Add scene',()=>{$('dialog').close();newScene()})),row(btn('Manage comments',()=>{$('dialog').close();setMode('overview');$('commentsPane').scrollIntoView({behavior:'smooth'})}),btn('Change password',()=>{$('dialog').close();changePassword()}),btn('Log out',logout)));if(maybeDraft())c.append(row(btn('Restore browser draft',()=>{$('dialog').close();restoreDraft()})))})
}
$('adminBtn').onclick=$('adminSideBtn').onclick=openAdmin;

async function loadComments(){
  const id=active,request=++commentRequest,list=$('commentsList');
  if(commentScene!==id){$('postComment').disabled=true;$('commentBody').value='';$('commentStatus').textContent='';commentScene=id}
  $('commentCount').textContent='';list.replaceChildren(el('p','subtle','Loading comments…'));
  try{
    const result=await api('/api/comments','GET',undefined,{sceneId:id});
    if(request!==commentRequest||active!==id||mode==='write')return;
    $('postComment').disabled=false;list.replaceChildren();
    const count=result.comments.filter(c=>c.approved).length;$('commentCount').textContent=count+' comment'+(count===1?'':'s');
    if(!result.comments.length)list.append(el('p','subtle','No comments yet. Be the first to leave a thought.'));
    for(const c of result.comments){
      const article=el('article','comment-entry'),head=el('div','comment-head'),avatar=el('span','comment-avatar',c.name.slice(0,1).toUpperCase()),details=el('div','comment-details');
      details.append(el('b','',c.name),el('small','',new Date(c.created_at*1000).toLocaleDateString(undefined,{day:'numeric',month:'short',year:'numeric'})));head.append(avatar,details);
      if(admin&&!c.approved)head.append(el('span','comment-pending','Awaiting approval'));
      article.append(head,el('p','comment-text',c.body));
      if(admin){
        const controls=el('div','moderate-actions');
        for(const [label,action] of [[c.approved?'Hide':'Approve',c.approved?'hide':'approve'],['Delete','delete']]){
          const b=btn(label,async()=>{if(action==='delete'&&!confirm('Delete this comment permanently?'))return;b.disabled=true;try{await api('/api/comments/moderate','POST',{sceneId:id,id:c.id,action});if(active===id)loadComments();notify(action==='approve'?'Comment approved':action==='hide'?'Comment hidden':'Comment deleted')}catch(e){notify(e.message);b.disabled=false}});controls.append(b)
        }
        article.append(controls);
      }
      list.append(article);
    }
  }catch(e){if(request!==commentRequest||active!==id)return;list.replaceChildren(el('p','subtle','Comments are currently unavailable. Please try again later.'));$('postComment').disabled=true;}
}
$('commentForm').onsubmit=async e=>{
 e.preventDefault();const id=active,name=$('commentName').value.trim(),body=$('commentBody').value.trim();if(!name||!body)return;
 const b=$('postComment');b.disabled=true;$('commentStatus').textContent='Posting…';
 try{await api('/api/comments','POST',{sceneId:id,name,body,website:$('commentWebsite').value});if(active===id){$('commentBody').value='';$('commentStatus').textContent='Thank you — your comment is awaiting approval.';loadComments();}}
 catch(error){if(active===id)$('commentStatus').textContent=error.message}
 finally{if(active===id)b.disabled=false}
};
async function resizeCover(file){
 if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>20*1024*1024)throw Error('Choose a JPEG, PNG or WebP photo under 20 MB.');
 const bitmap=await createImageBitmap(file);try{
  const scale=Math.min(1,1600/Math.max(bitmap.width,bitmap.height)),canvas=document.createElement('canvas');
  canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));
  const ctx=canvas.getContext('2d');ctx.fillStyle='#25251c';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);
  for(const quality of [.85,.72,.58,.4,.25]){const encoded=canvas.toDataURL('image/jpeg',quality).split(',')[1];if(encoded.length<=730000)return encoded;}
  throw Error('This photo is too large after compression. Choose a smaller photo.');
 }finally{bitmap.close()}
}
async function changeCover(file,id){
 if(!admin)return;const status=$('coverStatus'),upload=$('uploadCover'),reset=$('resetCover');upload.disabled=reset.disabled=true;status.textContent='Saving cover…';
 try{if(!await save())throw Error('Save the scene before changing its photo.');const image=file?await resizeCover(file):null;await api('/api/cover','POST',{sceneId:id,image});coverVersions[id]=Date.now();if(active===id)renderCover();status.textContent=file?'Cover photo updated.':'Default cover restored.';notify(status.textContent)}
 catch(e){status.textContent=e.message}finally{upload.disabled=reset.disabled=false}
}
$('uploadCover').onclick=()=>$('coverInput').click();
$('coverInput').onchange=e=>{const file=e.target.files[0],id=active;if(file)changeCover(file,id);e.target.value=''};
$('resetCover').onclick=()=>{if(confirm('Restore the original cover image?'))changeCover(null,active)};

setTheme();updateAdminUI();render();refreshState().then(()=>{if(location.pathname==='/admin')openAdmin()});
})();
