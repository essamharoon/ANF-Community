// Read public descriptions only. No cookies, tokens, script execution or operation calls.
import {request} from 'node:https'
import {Resolver} from 'node:dns/promises'
import {baseURL,publicAddress,check} from './connectors.mjs'

const limit=3000000
function address(value,base){
  if(typeof value!=='string'||!value||value.length>512||/[\\\s?#@%]/.test(value))throw Error('Invalid URL')
  const url=new URL(value,base)
  // Connector paths normally exclude leading dots. Allow the registered metadata directory here.
  baseURL(url.origin+url.pathname.replace(/^\/\.well-known\//,'/well-known/'))
  return url
}
export async function readDocument(url,signal,{resolver=new Resolver({timeout:1500,tries:2}),connect=request}={}){
  const cancel=()=>resolver.cancel()
  signal.throwIfAborted()
  signal.addEventListener('abort',cancel,{once:true})
  let answers
  try{answers=await resolver.resolve4(url.hostname+'.')}
  finally{signal.removeEventListener('abort',cancel)}
  signal.throwIfAborted()
  if(!answers.length||!answers.every(publicAddress))throw Error('Public address required')
  return new Promise((resolve,reject)=>{
    const req=connect({hostname:answers[0],servername:url.hostname,agent:false,signal,path:url.pathname,
      maxHeaderSize:32768,headers:{Host:url.hostname,Accept:'application/json, text/html, application/*+json',
        'Accept-Encoding':'identity','User-Agent':'ANF-Discovery/1'}},res=>{
      res.on('error',reject)
      if([301,302,303,307,308].includes(res.statusCode)&&res.headers.location){
        resolve({redirect:res.headers.location})
        res.destroy()
        return
      }
      const type=res.headers['content-type']||''
      if(res.statusCode!==200||!/^(?:text\/html|application\/(?:[\w.-]+\+)?json)\s*(?:;|$)/i.test(type)||
        !['identity',undefined].includes(res.headers['content-encoding'])||Number(res.headers['content-length'])>limit){
        res.destroy(Error('Unsupported document'))
        return
      }
      const parts=[]
      let size=0
      res.on('data',chunk=>{
        if((size+=chunk.length)>limit)res.destroy(Error('Document exceeds limit'))
        else parts.push(chunk)
      })
      res.on('end',()=>resolve({text:Buffer.concat(parts).toString(),link:res.headers.link||''}))
    })
    req.on('error',reject)
    req.end()
  })
}

function descriptions(page,site){
  const explicit=new Set(),roots=new Set()
  function add(value,base=false){
    try{
      const url=address(value,site)
      if(base&&!/\.json$/i.test(url.pathname)){
        if(roots.size<2&&url.href.length<490)roots.add(url.href.replace(/\/$/,''))
      }else if(explicit.size<3&&url.href.length<=512)explicit.add(url.href)
    }catch{} // Unusable hints never become targets.
  }
  for(const part of (page.link||'').split(',')){
    const link=part.match(/<([^>]{1,512})>/)
    if(link&&/\brel\s*=\s*["']?service-desc\b/i.test(part))add(link[1])
  }
  // Read static attributes and quoted configuration values without evaluating HTML or JS.
  const html=page.text.slice(0,1000000)
  for(const [tag] of html.matchAll(/<(?:link|a|meta)\s[^<>]{1,1500}>/gi)){
    const attrs=Object.fromEntries([...tag.matchAll(/\s([\w-]+)\s*=\s*["']([^"']{1,512})["']/g)].map(m=>[m[1].toLowerCase(),m[2]]))
    if(attrs.href&&(/\bservice-desc\b/i.test(attrs.rel||'')||/\b(openapi|swagger)\.json$/i.test(attrs.href)))add(attrs.href)
    if(attrs.content&&/^(?:openapi|swagger|api-url|api-base-url)$/i.test(attrs.name))add(attrs.content,/^api-/i.test(attrs.name))
  }
  for(const [,key,value] of html.matchAll(/["']((?:[a-z0-9]+_)*api_?(?:base_?)?url|(?:openapi|swagger)_?url)["']\s*:\s*["']([^"']{1,512})["']/gi)){
    add(value,!/^(openapi|swagger)/i.test(key))
  }
  roots.add(site.origin)
  const candidates=new Set(explicit)
  for(const root of roots){
    for(const path of ['/openapi.json','/api/openapi.json','/swagger.json']){
      if(path.startsWith('/api/')&&root.endsWith('/api'))continue
      candidates.add(root+path)
    }
  }
  return candidates
}

export async function discover(input,{allowed,read=readDocument}){
  const text=typeof input==='string'?input.trim():''
  let site
  try{site=address(/^https?:/i.test(text)?text:'https://'+text)}
  catch{check(false,'Enter a public HTTPS website or OpenAPI JSON URL without credentials, query or fragment.')}
  check(allowed(site),'Use an external website permitted by the deployment policy.')
  const seen=new Set(),deadline=AbortSignal.timeout(22000)
  async function get(url){
    for(let redirects=0;redirects<=2;redirects++){
      if(deadline.aborted||seen.size>=9||seen.has(url.href)||!allowed(url))return
      seen.add(url.href)
      const page=await read(url,AbortSignal.any([deadline,AbortSignal.timeout(7000)]))
      if(page.redirect){url=address(page.redirect,url);continue}
      if(typeof page.text!=='string'||Buffer.byteLength(page.text)>limit)return
      let spec
      if(page.text.trimStart().startsWith('{')){
        try{spec=JSON.parse(page.text)}catch{}
      }
      if(/^3[.][01][.]\d+$/.test(spec?.openapi)&&spec.paths&&typeof spec.paths==='object'&&!Array.isArray(spec.paths)&&Object.keys(spec.paths).length){
        return {spec,source:url.href}
      }
      return {page,url}
    }
  }
  const initial=await get(site).catch(()=>null)
  if(initial?.spec)return initial
  if(initial?.page){
    for(const href of descriptions(initial.page,initial.url)){
      if(deadline.aborted||seen.size>=9)break
      const result=await get(address(href)).catch(()=>null)
      if(result?.spec)return result
    }
  }
  check(false,'Could not find a public OpenAPI 3.0 or 3.1 JSON description. Paste its HTTPS URL or upload a JSON file.')
}
