/**
 * Server-only Supabase Data API adapter. No SDK dependency or browser DB key.
 * Supports the legacy service_role JWT and the modern sb_secret_... API key.
 */
export function createSupabaseStore(env = process.env, request = fetch) {
  const url = env.SUPABASE_URL?.trim().replace(/\/+$/, '');
  const key = env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !key) return null;
  const parsed = new URL(url);
  if (parsed.protocol !== 'https:' || parsed.username || parsed.password || parsed.pathname !== '/') {
    throw new Error('SUPABASE_URL must be the HTTPS project origin.');
  }
  if (key.startsWith('sb_publishable_')) throw new Error('A server-only Supabase key is required.');
  const base = parsed.origin + '/rest/v1/';
  const headers = { apikey: key, 'Content-Type': 'application/json', Accept: 'application/json' };
  if (!key.startsWith('sb_secret_')) headers.Authorization = 'Bearer ' + key;
  async function call(path, method = 'GET', body, prefer) {
    const res = await request(base + path, {
      method,
      headers: {...headers, ...(prefer ? {Prefer: prefer} : {})},
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: 'no-store',
      signal: AbortSignal.timeout(12000)
    });
    if (!res.ok) throw new Error('Database request failed (' + res.status + '). Verify Supabase configuration and run schema.sql.');
    if (res.status === 204) return null;
    const text = await res.text();
    return text ? JSON.parse(text) : null;
  }
  const first = async path => (await call(path))?.[0] ?? null;
  const rpc = (name, args) => call('rpc/' + name, 'POST', args);
  return {
    listComments: (id,admin) => call('shire_comments?scene_id=eq.'+encodeURIComponent(id)+(admin?'':'&approved=eq.true')+'&select=id,scene_id,name,body,created_at,approved&order='+(admin?'approved.asc,created_at.desc':'created_at.desc')+'&limit=200'),
    addComment: row => call('shire_comments','POST',row,'return=minimal'),
    moderateComment: (sceneId,id,action) => call('shire_comments?scene_id=eq.'+encodeURIComponent(sceneId)+'&id=eq.'+encodeURIComponent(id),action==='delete'?'DELETE':'PATCH',action==='delete'?undefined:{approved:action==='approve'},'return=minimal'),
    getCover: id => first('shire_covers?scene_id=eq.'+encodeURIComponent(id)+'&select=jpeg_base64&limit=1'),
    saveCover: (id,image,time) => call('shire_covers?on_conflict=scene_id','POST',{scene_id:id,jpeg_base64:image,updated_at:time},'resolution=merge-duplicates,return=minimal'),
    deleteCover: id => call('shire_covers?scene_id=eq.'+encodeURIComponent(id),'DELETE',undefined,'return=minimal'),
    getCredentials: () => first('studio_admin_credentials?id=eq.1&select=salt,password_hash&limit=1'),
    async insertCredentials(salt, hash, now) {
      // If another first login won the race, ignore this insert and re-read.
      await call('studio_admin_credentials?on_conflict=id', 'POST',
        {id:1,salt,password_hash:hash,changed_at:now}, 'resolution=ignore-duplicates,return=minimal');
    },
    getManuscript: () => first('studio_manuscript?id=eq.1&select=revision,scenes_json&limit=1'),
    async getSession(hash, now) {
      return first('studio_admin_sessions?token_hash=eq.' + encodeURIComponent(hash) + '&expires_at=gt.' + now + '&select=expires_at&limit=1');
    },
    async createSession(hash, expires, now) {
      await call('studio_admin_sessions?expires_at=lte.' + now, 'DELETE', undefined, 'return=minimal');
      await call('studio_admin_sessions', 'POST', {token_hash:hash,expires_at:expires}, 'return=minimal');
    },
    deleteSession: (hash) => call('studio_admin_sessions?token_hash=eq.' + encodeURIComponent(hash), 'DELETE', undefined, 'return=minimal'),
    reserveAttempt: (key, now, cutoff) => rpc('studio_reserve_attempt',{p_key:key,p_now:now,p_cutoff:cutoff}),
    clearAttempts: (key) => call('studio_login_limits?attempt_key=eq.' + encodeURIComponent(key), 'DELETE', undefined, 'return=minimal'),
    saveManuscript: (revision, content, now) => rpc('studio_save_manuscript',{p_revision:revision,p_content:content,p_now:now}),
    rotatePassword: (oldHash,salt,hash,now) => rpc('studio_rotate_password',{p_old_hash:oldHash,p_salt:salt,p_hash:hash,p_now:now})
  };
}
