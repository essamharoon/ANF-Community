import {createHash} from 'node:crypto'
import {createHybrid} from '../../src/hybrid.ts'
import {policyDigest} from '../../src/core.ts'
import {contentRisk} from '../../src/guardrails.ts'
import {compile,publicJSON,check} from '../../console/connectors.mjs'
import {sharedRead} from '../../console/flows.mjs'
import {catalog,policy,proxyRead} from '../../console/revel.mjs'
import {subscriber} from './sync.mjs'

function guard(value){check(!contentRisk(value),'Untrusted content')}

export function linkedGateway(env,store,concurrency,{reader=publicJSON,send,transport=proxyRead}={}){
  return subscriber(env,store.syncQuery,(snapshot,valid)=>{
    const {apps,shared,designs,revel,agents}=snapshot
    const services=[]
    if(revel)services.push(...policy(catalog(transport).handlers,()=>revel.theme))
    for(const app of apps){
      services.push(compile(app,async url=>{
        check(url.origin===new URL(app.base).origin && await valid())
        const data=await reader(url,valid)
        check(await valid())
        return data
      },()=>designs,guard))
    }
    for(const flow of shared)services.push(sharedRead(flow,guard,valid,send))
    if(!services.length)return (_req,res)=>res.status(401).json({ok:false,error:'unauthenticated'})
    const grants=new Map(agents.map(a=>[a.digest,a]))
    const active=new Map(agents.map(a=>[a.id,a.expires]))
    const {app}=createHybrid({
      services,approvedDigest:policyDigest(services),maxConcurrent:concurrency,
      audit:store.audit,quota:store.quota,
      identity:{async verify(token){
        const grant=grants.get(createHash('sha256').update(token).digest('hex'))
        if(!grant||grant.expires<=Date.now()||!await valid())return null
        return {tenantId:'anf-staging',agentId:grant.id,scopes:grant.scopes}
      }},
      authorize:async({principal,effect,input})=>effect==='read'&&!contentRisk(input)&&
        active.get(principal.agentId)>Date.now()&&await valid()
    })
    return app
  })
}
