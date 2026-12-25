import { createServer } from 'node:http';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { resolve,extname,relative,isAbsolute } from 'node:path';
import studio from '../api/studio.js';
if(existsSync('.env.local'))process.loadEnvFile('.env.local');
const root=resolve('public'),port=Number(process.env.PORT)||3000;
const mime={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'application/javascript; charset=utf-8','.png':'image/png','.ttf':'font/ttf'};
createServer(async(req,res)=>{
  try{
    const u=new URL(req.url,'http://'+req.headers.host);
    if(u.pathname==='/api/studio'){
      const headers=new Headers(req.headers);const chunks=[];
      for await(const c of req)chunks.push(c);
      const request=new Request(u,{method:req.method,headers,...(['GET','HEAD'].includes(req.method)?{}:{body:Buffer.concat(chunks)})});
      const r=await studio.fetch(request);res.writeHead(r.status,Object.fromEntries(r.headers));res.end(Buffer.from(await r.arrayBuffer()));return;
    }
    const pathname=u.pathname==='/'||u.pathname==='/admin'||u.pathname==='/admin/'?'/index.html':decodeURIComponent(u.pathname);
    const file=resolve(root,'.'+pathname);
    const rel=relative(root,file);
    if(!rel||rel.startsWith('..')||isAbsolute(rel)){res.writeHead(404);res.end('Not found');return}
    const bytes=await readFile(file);res.writeHead(200,{'Content-Type':mime[extname(file)]||'application/octet-stream','Cache-Control':'no-cache'});res.end(bytes);
  }catch{res.writeHead(404);res.end('Not found')}
}).listen(port,'127.0.0.1',()=>console.log('Autumn Dreams running at http://localhost:'+port+' (admin: /admin)'));
