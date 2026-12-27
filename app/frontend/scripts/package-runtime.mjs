import { build } from 'esbuild';
const base={bundle:true,format:'iife',platform:'browser',target:'es2020',minify:true,legalComments:'inline'};
const react=await build({...base,entryPoints:['scripts/react-guest.mjs'],write:false,define:{'process.env.NODE_ENV':'"production"'}});
await build({...base,entryPoints:['scripts/isolated.mjs'],define:{REACT_SOURCE:JSON.stringify(react.outputFiles[0].text)},outfile:'src/pages/runtime.txt'});
