// Development only. Load a trusted local application module, never a remote URL.
import {pathToFileURL} from 'node:url'
import {resolve} from 'node:path'
import {randomUUID} from 'node:crypto'
import {createServer} from 'node:http'
import {agentChannel,planChannel} from '../src/index.ts'

const path=process.argv[2]
if(!path){
  process.argv.push('--serve')
  await import('../examples/agent-channel.ts')
}else{
  if(process.env.NODE_ENV==='production')throw Error('Use agentChannel with your own production providers')
  const {spec,selection,handlers}=await import(pathToFileURL(resolve(path)).href)
  const {profile,config,channel}=planChannel(spec,selection)
  const credential=randomUUID()
  const app=agentChannel({spec,profile,config,handlers,credential,endorsement:()=>'',
    providers:{
      identity:{verify:async key=>key===credential?{agentId:'local',tenantId:'development',scopes:['channel:public']}:null},
      approvals:{verifyAndConsume:async()=>false},
      audit:{append:async({stage,capability,outcome})=>console.log(stage,capability,outcome??'')}
    }
  })
  createServer((req,res)=>{
    if(req.headers.host!=='127.0.0.1:4180'||req.headers.origin){
      res.writeHead(403).end();return
    }
    req.headers.host=profile.domain
    app(req,res)
  }).listen(4180,'127.0.0.1',()=>{
    console.log('Local MCP endpoint http://127.0.0.1:4180/mcp')
    console.log('Local preview only. No issuer endorsement.',channel)
  })
}
