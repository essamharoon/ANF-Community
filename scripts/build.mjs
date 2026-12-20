import {cpSync,readFileSync,writeFileSync,rmSync,copyFileSync,readdirSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
rmSync('dist',{recursive:true,force:true});
execFileSync(process.execPath,['node_modules/typescript/bin/tsc','-p','tsconfig.build.json'],{stdio:'inherit'});
copyFileSync('src/template.html','dist/template.html');
for(const f of readdirSync('dist',{recursive:true}).filter(x=>x.endsWith('.d.ts'))){
 const path='dist/'+f;
 writeFileSync(path,readFileSync(path,'utf8').replace(/(\.\.?\/[^'"\n]+)\.ts(['"])/g,'$1.js$2'));
}
copyFileSync('src/dashboard.html','dist/dashboard.html');
cpSync('src/showcase','dist/showcase',{recursive:true});
