import {checksum} from './recovery.mjs'
import {createWriteStream,createReadStream} from 'node:fs'
import {link,lstat,rm,realpath,open} from 'node:fs/promises'
import {pipeline} from 'node:stream/promises'
import {randomUUID} from 'node:crypto'
import {basename,dirname,join} from 'node:path'
import {fileURLToPath} from 'node:url'

// Run separately, with read-only access to encrypted snapshots and no vault key.
export async function archive(file,destination,expected){
  const name=basename(file)
  if(!/^anf-\d{13}\.enc$/.test(name)||!/^[a-f0-9]{64}$/.test(expected)||!(await lstat(file)).isFile()||
    !(await lstat(destination)).isDirectory()||await realpath(dirname(file))===await realpath(destination))throw Error('Invalid archive parameters')
  const final=join(destination,name),temp=join(destination,'.anf-'+randomUUID())
  const source=await open(file,'r')
  try{
    const header=Buffer.alloc(4)
    await source.read(header,0,4,0)
    if(header.toString()!=='ANF1')throw Error('Expected encrypted snapshot')
    await pipeline(createReadStream(file,{fd:source,start:0,autoClose:false}),createWriteStream(temp,{flags:'wx',mode:0o600,flush:true}))
    if(await checksum(temp)!==expected)throw Error('Archive verification failed')
    // The destination must support atomic create-if-absent. Never replace an existing object.
    await link(temp,final)
    return {name,sha256:expected}
  }finally{await source.close();await rm(temp,{force:true})}
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
  if(process.argv.length!==5)throw Error('Expected encrypted snapshot, existing archive directory and independently verified checksum')
  console.log(JSON.stringify(await archive(...process.argv.slice(2))))
}
