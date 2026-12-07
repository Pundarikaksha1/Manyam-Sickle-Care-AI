import {handleGeminiAPI} from './gemini.mjs';
import {assets} from './asset-manifest.generated.mjs';
export default {async fetch(request,env){
  if(new URL(request.url).pathname.startsWith('/api/'))return await handleGeminiAPI(request,env)||new Response('Not found',{status:404,headers:{'Cache-Control':'no-store'}});
  if(!['GET','HEAD'].includes(request.method))return new Response('Method not allowed',{status:405});
  let pathname;try{pathname=decodeURIComponent(new URL(request.url).pathname)}catch{return new Response('Bad request',{status:400})}
  const asset=assets[pathname==='/'?'/index.html':pathname];if(!asset)return new Response('Not found',{status:404});
  const headers={'Content-Type':asset.type,'Content-Encoding':'gzip','Cache-Control':pathname==='/sw.js'||pathname==='/'||pathname==='/index.html'?'no-cache':'public, max-age=3600','X-Content-Type-Options':'nosniff','Vary':'Accept-Encoding'};
  if(pathname==='/sw.js')headers['Service-Worker-Allowed']='/';
  return new Response(request.method==='HEAD'?null:Uint8Array.from(atob(asset.data),char=>char.charCodeAt(0)),{headers,encodeBody:'manual'});
}};
