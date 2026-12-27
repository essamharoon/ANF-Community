import {execFileSync} from 'node:child_process'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
const out=mkdtempSync(join(tmpdir(),'anf-pack-'))
try{
  const [{filename}]=JSON.parse(execFileSync('npm',['pack','--ignore-scripts','--json','--pack-destination',out],{encoding:'utf8'}))
  execFileSync(process.execPath,['scripts/consumer.mjs',join(out,filename)],{stdio:'inherit'})
}finally{rmSync(out,{recursive:true,force:true})}
