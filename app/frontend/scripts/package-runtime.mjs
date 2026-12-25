import { build } from 'esbuild';
await build({entryPoints:['scripts/isolated.mjs'],bundle:true,format:'iife',platform:'browser',target:'es2020',minify:true,outfile:'src/pages/runtime.txt',legalComments:'inline'});
