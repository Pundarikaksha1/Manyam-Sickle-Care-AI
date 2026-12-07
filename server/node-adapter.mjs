import {handleGeminiAPI} from './gemini.mjs';
export function nodeApiMiddleware(env){return async(req,res,next)=>{
  if(!req.url?.startsWith('/api/gemini/'))return next();
  const remote=req.socket.remoteAddress||'';if(!['127.0.0.1','::1','::ffff:127.0.0.1'].includes(remote)){res.writeHead(403,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end('{"code":"local_access_only"}');return}
  const controller=new AbortController();req.once('aborted',()=>controller.abort());res.once('close',()=>{if(!res.writableEnded)controller.abort()});
  try{let size=0;const chunks=[];for await(const chunk of req){size+=chunk.length;if(size>32768){res.writeHead(413,{'Content-Type':'application/json'});res.end('{"code":"large_body"}');return}chunks.push(chunk)}
    const headers=new Headers();for(const [key,value]of Object.entries(req.headers))if(value!==undefined)headers.set(key,Array.isArray(value)?value.join(','):value);const request=new Request('http://'+req.headers.host+req.url,{method:req.method,headers,signal:controller.signal,...(['GET','HEAD'].includes(req.method)?{}:{body:Buffer.concat(chunks)})});const response=await handleGeminiAPI(request,env,{local:true});if(!res.destroyed){res.writeHead(response.status,Object.fromEntries(response.headers));res.end(Buffer.from(await response.arrayBuffer()))}
  }catch{if(!res.destroyed){res.writeHead(500,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end('{"code":"server_error"}')}}
}}
