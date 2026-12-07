import fs from 'node:fs';
import path from 'node:path';
import {gzipSync} from 'node:zlib';
import {build} from 'esbuild';
export async function buildWorker(){
  const mime={'.html':'text/html;charset=utf-8','.js':'text/javascript;charset=utf-8','.mjs':'text/javascript;charset=utf-8','.css':'text/css;charset=utf-8','.json':'application/json;charset=utf-8','.webmanifest':'application/manifest+json','.svg':'image/svg+xml','.png':'image/png','.webp':'image/webp','.jpg':'image/jpeg','.jpeg':'image/jpeg','.mp3':'audio/mpeg','.woff':'font/woff','.woff2':'font/woff2','.pdf':'application/pdf','.gz':'application/gzip','.txt':'text/plain;charset=utf-8','.wasm':'application/wasm'};
  const assets={};function walk(directory){for(const entry of fs.readdirSync(directory,{withFileTypes:true})){const file=path.join(directory,entry.name);if(entry.isDirectory()){if(!['server','.openai'].includes(entry.name))walk(file)}else{const url='/'+path.relative('dist',file).replaceAll('\\','/');const content=fs.readFileSync(file);assets[url]={type:mime[path.extname(file)]||'application/octet-stream',data:gzipSync(content,{level:9}).toString('base64')}}}}
  walk('dist');fs.writeFileSync('server/asset-manifest.generated.mjs','export const assets='+JSON.stringify(assets)+';\n');fs.mkdirSync('dist/server',{recursive:true});
  await build({entryPoints:['server/worker.mjs'],outfile:'dist/server/index.js',bundle:true,format:'esm',platform:'browser',target:'es2022',minify:true,logLevel:'warning'});
  const size=fs.statSync('dist/server/index.js').size;if(size>60*1024*1024)throw Error('Worker exceeds the supported build size.');
  fs.mkdirSync('dist/.openai',{recursive:true});fs.copyFileSync('.openai/hosting.json','dist/.openai/hosting.json');console.log('Private Site Worker built with '+Object.keys(assets).length+' public assets ('+Math.round(size/1024/1024)+' MiB).');
  // Assets are embedded above; ship only the Worker and hosting metadata.
  // Verify each resolved build-output target before recursive removal on Windows.
  const root=fs.realpathSync('dist');if(root!==path.join(fs.realpathSync(process.cwd()),'dist'))throw Error('Unexpected build directory');
  for(const entry of fs.readdirSync(root)){if(['server','.openai'].includes(entry))continue;const target=fs.realpathSync(path.join(root,entry));const relative=path.relative(root,target);if(!relative||relative.startsWith('..')||path.isAbsolute(relative))throw Error('Build output escaped dist');fs.rmSync(target,{recursive:true,force:true})}
}
