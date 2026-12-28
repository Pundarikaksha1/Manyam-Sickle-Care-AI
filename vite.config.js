import {defineConfig,loadEnv} from 'vite';
import tailwindcss from '@tailwindcss/vite';
import fs from 'node:fs';
import path from 'node:path';
import {nodeApiMiddleware} from './server/node-adapter.mjs';
function geminiAPI(){return{name:'manyam-gemini-api',configureServer(server){const loaded=loadEnv('',process.cwd(),'');server.middlewares.use(nodeApiMiddleware({GEMINI_API_KEY:process.env.GEMINI_API_KEY||loaded.GEMINI_API_KEY||'',GEMINI_MODEL:process.env.GEMINI_MODEL||loaded.GEMINI_MODEL||''}))}}}
function offlineShell(){return {name:'manyam-offline-shell',closeBundle(){const root=path.resolve('dist');if(!fs.existsSync(root))return;function walk(dir){return fs.readdirSync(dir,{withFileTypes:true}).flatMap(entry=>entry.isDirectory()?walk(path.join(dir,entry.name)):[path.join(dir,entry.name)])}const urls=walk(root).map(file=>'/'+path.relative(root,file).replaceAll('\\','/')).filter(url=>url!=='/sw.js'&&(/\.(js|css|woff2|webp|mp3|webmanifest)$/.test(url)||url.startsWith('/brand/manyam-icon-')||url.startsWith('/ocr/')||url.startsWith('/opencv/')||url==='/registration/demo-card.svg'||url.startsWith('/pdf/')||url.startsWith('/reports/demo-blood-report.')));urls.push('/');const template=fs.readFileSync('public/sw.js','utf8');fs.writeFileSync(path.join(root,'sw.js'),template.replace(/\/\*__PRECACHE__\*\/\[[^;]+\]/,JSON.stringify([...new Set(urls)])))}}}
const backendTarget = (process.env.MANYAM_AI_BACKEND_URL || 'http://127.0.0.1:8000').replace(/\/$/, '');
const proxyRules = {
  '/api/v1': { target: backendTarget, changeOrigin: true },
  '/health': { target: backendTarget, changeOrigin: true },
  '/model-status': { target: backendTarget, changeOrigin: true },
};
export default defineConfig({server:{proxy:proxyRules},plugins:[tailwindcss(),geminiAPI(),offlineShell()],build:{rollupOptions:{output:{manualChunks(id){const file=id.replaceAll('\\','/');if(file.includes('/src/auth.jsx')||file.includes('/src/ReferenceLanding.jsx'))return 'entry-pages';if(file.includes('recharts')||file.includes('d3-'))return 'charts';if(file.includes('@react-three/drei'))return 'three-drei';if(file.includes('@react-three/fiber'))return 'three-fiber';if(file.endsWith('/node_modules/three/build/three.core.js'))return 'three-core';if(file.includes('/node_modules/three/'))return 'three-renderer';if(file.includes('leaflet'))return 'map'}}}}});
