import {request} from 'node:https'
import {Resolver} from 'node:dns/promises'
import {isIPv4} from 'node:net'

export function publicAddress(ip){
  if(!isIPv4(ip)||ip==='168.63.129.16')return false
  const [a,b,c]=ip.split('.').map(Number)
  return a>0&&a<224&&a!==10&&a!==127&&!(a===100&&b>=64&&b<=127)&&!(a===169&&b===254)&&
    !(a===172&&b>=16&&b<=31)&&!(a===192&&(b===168||b===0||b===88&&c===99))&&
    !(a===198&&(b===18||b===19||b===51&&c===100))&&!(a===203&&b===0&&c===113)
}

function privateAddress(ip){
  if(!isIPv4(ip))return false
  const [a,b]=ip.split('.').map(Number)
  return a===10||a===172&&b>=16&&b<=31||a===192&&b===168
}

// Only deployment settings may select the trusted Docker network alias.
function proxyAlias(env){
  const setting=env.ANF_COOLIFY_PROXY||'auto'
  if(setting==='off')return null
  if(setting==='auto')return env.COOLIFY_RESOURCE_UUID||env.COOLIFY_URL||env.COOLIFY_FQDN?'coolify-proxy':null
  if(!/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(setting))throw new RouteError('Check ANF_COOLIFY_PROXY. Use auto, off or a Docker network alias.')
  return setting
}

async function resolve(resolver,name,signal){
  signal.throwIfAborted()
  const cancel=()=>resolver.cancel()
  signal.addEventListener('abort',cancel,{once:true})
  try{return await resolver.resolve4(name+'.')}
  finally{signal.removeEventListener('abort',cancel)}
}

// Only fixed, credential-free diagnostics are eligible for display in the owner console.
export class RouteError extends Error {}
class PermissionError extends Error {}
const timedOut=Symbol('TCP connect timeout')
export async function outbound(url,signal,{method='GET',headers={Accept:'application/json'},payload,
  active=()=>true,maxHeaderSize=16384}={},{
  resolver=new Resolver({timeout:1500,tries:2}),connect=request,env=process.env,connectMs=2000
}={}){
  if(url.protocol!=='https:'||url.port||url.username||url.password||url.hash)throw Error('Invalid destination')
  const alias=proxyAlias(env)
  let addresses
  try{addresses=await resolve(resolver,url.hostname,signal)}
  catch{throw new RouteError('Public DNS lookup failed. Check the hostname and server DNS.')}
  if(!addresses.length||!addresses.every(publicAddress))throw new RouteError('Public address required. Check all IPv4 records.')

  async function attempt(ip,allowFallback){
    if(!await active())throw new PermissionError('Authorization changed')
    signal.throwIfAborted()
    return new Promise((accept,reject)=>{
      let connected=false,timer
      const req=connect({method,hostname:ip,servername:url.hostname,agent:false,signal,maxHeaderSize,
        rejectUnauthorized:true,path:url.pathname+url.search,
        headers:{...headers,Host:url.hostname,'Accept-Encoding':'identity'}},accept)
      const stop=()=>clearTimeout(timer)
      req.once('close',stop)
      req.on('error',error=>{
        stop()
        if(allowFallback&&!connected&&error.code==='ETIMEDOUT'&&error.syscall==='connect')reject(timedOut)
        else reject(error)
      })
      req.once('socket',socket=>{
        function established(){connected=true;stop()}
        if(socket.connecting)socket.once('connect',established)
        else established()
        // No HTTP headers or body are submitted until TLS and policy have both succeeded.
        async function send(){
          established()
          try{
            if(!socket.authorized)throw new RouteError('Check the HTTPS certificate for this domain.')
            if(!await active())throw new PermissionError('Authorization changed')
            signal.throwIfAborted()
            if(!req.destroyed)req.end(payload)
          }catch(error){req.destroy(error)}
        }
        if(socket.authorized)void send()
        else socket.once('secureConnect',send)
      })
      if(allowFallback)timer=setTimeout(()=>{
        if(connected||req.destroyed)return
        req.destroy()
        reject(timedOut)
      },connectMs)
    })
  }
  try{return await attempt(addresses[0],!!alias)}
  catch(error){
    if(error!==timedOut)throw error
  }
  // No retry after a TCP connection, including TLS failures and ambiguous writes.
  signal.throwIfAborted()
  let proxies
  try{proxies=await resolve(resolver,alias,signal)}
  catch{throw new RouteError('Direct HTTPS timed out. Check that the Coolify proxy shares the application network.')}
  if(!proxies.length||!proxies.every(privateAddress))throw new RouteError('The Coolify proxy must resolve only to private network addresses.')
  try{return await attempt(proxies[0],false)}
  catch(error){
    if(error instanceof PermissionError)throw error
    throw new RouteError('Direct HTTPS timed out. Check the Coolify proxy route and TLS certificate for this domain.')
  }
}
