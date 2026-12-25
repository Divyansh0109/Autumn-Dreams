import { createSupabaseStore } from '../lib/supabase-store.js';
import { handleRequest } from '../lib/studio.js';
export default {
  async fetch(request) {
    try { return await handleRequest(request,createSupabaseStore(process.env),process.env); }
    catch { return Response.json({error:'Database configuration is invalid. Check your Vercel environment variables.'},{status:503,headers:{'Cache-Control':'no-store'}}); }
  }
};
