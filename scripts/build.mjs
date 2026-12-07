import {build} from 'vite';
import {buildWorker} from './build-worker.mjs';
await build({logLevel:process.argv.includes('error')?'error':'info'});
await buildWorker();
