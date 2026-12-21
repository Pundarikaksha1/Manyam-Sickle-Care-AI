import http from 'node:http';
import worker from '../dist/server/index.js';
import {nodeApiMiddleware} from '../server/node-adapter.mjs';
import {authApiMiddleware} from '../server/auth.mjs';
const env={GEMINI_API_KEY:process.env.GEMINI_API_KEY||'',GEMINI_MODEL:process.env.GEMINI_MODEL||''};
const api=nodeApiMiddleware(env);
const authApi=authApiMiddleware();
const port=Number(process.env.PORT||4173),host=process.env.PORT?'0.0.0.0':'127.0.0.1';
http.createServer((req,res)=>{authApi(req,res,()=>api(req,res,async()=>{try{const response=await worker.fetch(new Request('http://'+req.headers.host+req.url,{method:req.method,headers:req.headers}),env);res.writeHead(response.status,Object.fromEntries(response.headers));res.end(Buffer.from(await response.arrayBuffer()))}catch{res.writeHead(500);res.end('Preview could not serve the request.')}})).catch(()=>{if(!res.headersSent)res.writeHead(500);res.end()})}).listen(port,host,()=>console.log(`Production Worker listening on http://${host}:${port}/`));
