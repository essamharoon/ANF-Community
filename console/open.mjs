import {providerEndpoint} from '../src/directory.ts'
import {defineService,setPermissions} from '../src/core.ts'
import {aiCatalog,searchCatalog} from '../src/discovery.ts'
import {mountShowcase,demoSkills} from '../src/showcase.ts'

const cardType='application/mcp-server-card+json'
export function catalogService({origin,directory,tenant,example,demoEnabled,directoryA2a}){
  const name=origin.startsWith('http://localhost')?'localhost.invalid':new URL(origin).hostname
  const urn='urn:air:'+name+':'
  return setPermissions(defineService({id:'publication',capabilities:{
    list:{effect:'read',fields:{},description:'Read approved public directory metadata only',handler(){
      const items=[{identifier:urn+'directory:mcp',type:cardType,url:origin+'/registry/mcp/server-card',
        displayName:'ANF Community directory',description:'Look up public services by keyword, country and language.',
        tags:['search','directory'],representativeQueries:['Find a business','Search for a service','ابحث عن خدمة']}]
      if(directoryA2a)items.push({...items[0],identifier:urn+'directory:a2a',type:'application/a2a-agent-card+json',
        url:origin+'/.well-known/agent-card.json',displayName:'ANF Community directory · A2A'})
      if(demoEnabled()){
        const common={description:'Five synthetic, read-only examples. No inventory or bookings.',
          tags:demoSkills.map(s=>s.sector),representativeQueries:demoSkills.map(s=>s.description+' · '+s.keywords)}
        items.push({...common,identifier:urn+'examples:mcp',displayName:'ANF examples · MCP',type:cardType,url:origin+'/demo/mcp/server-card'},
          {...common,identifier:urn+'examples:a2a',displayName:'ANF examples · A2A',type:'application/a2a-agent-card+json',url:origin+(directoryA2a?'/demo':'')+'/.well-known/agent-card.json'})
      }
      const ex=example()
      if(ex)items.push({identifier:urn+'revel:web',type:'text/html',url:'https://'+ex.domain+'/',displayName:'Revel · operator demo',
        description:ex.en,tags:[ex.country,ex.category,'demo',...ex.keywords],representativeQueries:[ex.en,ex.ar,'Find football tickets','تذاكر مباريات']})
      // The console publishes its own directory records. It cannot speak for a third-party server card.
      for(const {status,listing:p} of directory.list(tenant)){
        if(status!=='verified'||p.visibility!=='public')continue
        const endpoint=providerEndpoint(p,origin)
        if(!endpoint)continue
        for(const s of p.services){
          const labels=[s.en,s.ar,...Object.values(s.descriptions??{})].filter(Boolean)
          items.push({identifier:urn+'listing/'+p.domain+'/'+s.id,type:'application/json',
          displayName:p.name+' · '+labels[0],description:labels[1]??labels[0],tags:[p.category,s.effect,...p.languages,...p.countries,...s.keywords],
          representativeQueries:labels,data:{domain:p.domain,endpoint,protocol:'mcp',
            auth:p.auth,id:s.id,approval:s.approval,delegation:s.delegation}})
        }
      }
      return aiCatalog(items)
    }}
  }}),{list:{scopes:['directory:search']}})
}
export function installOpen({app,origin,engine,guest,small,demoEnabled,directoryA2a,quota,audit}){
  const link='<'+origin+'/.well-known/ai-catalog.json>; rel="ai-catalog"'
  app.use((req,res,next)=>{if(req.method==='GET')res.set('Link',link);next()})
  function publish(res,type,value){
    res.set({'Access-Control-Allow-Origin':'*','Content-Type':type}).send(JSON.stringify(value))
  }
  const get=async res=>{
    const out=await engine.invoke({capability:'publication.list',credential:guest,input:{}})
    if(out.ok)return out.result
    res.status(out.error==='rate_limited'?429:503).json({errorCode:'UNAVAILABLE',message:'Directory unavailable'})
  }
  app.get(['/.well-known/ard.json','/.well-known/ai-catalog.json'],async(_,res)=>{
    const doc=await get(res)
    if(doc)publish(res,'application/ai-catalog+json',doc)
  })
  const card=(path,server,description)=>app.get(path+'/server-card',(_,res)=>publish(res,cardType,{
    $schema:'https://static.modelcontextprotocol.io/schemas/v1/server-card.schema.json',name:server,description,
    version:'1.0.0-rc.4',remotes:[{type:'streamable-http',url:origin+path,supportedProtocolVersions:['2025-11-25']}]
  }))
  card('/registry/mcp','org.anf/directory','Public service directory. Read-only metadata.')
  if(demoEnabled()){
    card('/demo/mcp','org.anf/examples','Synthetic examples. Read only.')
    mountShowcase(app,origin,quota,audit,directoryA2a?'/demo':'')
  }
  app.post('/search',small,async(req,res)=>{
    const bad=()=>res.status(400).json({errorCode:'INVALID_ARGUMENT',message:'Check query, supported filters and page token.'})
    if(!req.is('application/json')||req.headers.origin&&req.headers.origin!==origin||req.originalUrl.includes('?'))return bad()
    const doc=await get(res)
    if(doc)try{res.json(searchCatalog(doc,req.body,origin+'/'))}catch{return bad()}
  })
  app.post('/explore',(_,res)=>res.status(501).json({errorCode:'UNIMPLEMENTED',message:'Facets unavailable'}))
  app.get('/agents',(_,res)=>res.status(501).json({errorCode:'UNIMPLEMENTED',message:'Use POST /search'}))
}
