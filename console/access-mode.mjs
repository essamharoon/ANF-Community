// Modes describe individual capabilities. The provider owns approvals.
// Never trust an agent, a workflow draft or a model to supply this evidence.
export function accessMode(value){
  if(!['public','verified','private'].includes(value))throw Error('Expected public, verified or private access')
  return value
}
export function permitsAccess(mode,installation,decision){
  accessMode(mode)
  if(mode==='public')return installation==null && decision==null
  const {client,callback}=installation||{}
  if(typeof client!=='string'||!/^[-\w.]{1,200}$/.test(client)||typeof callback!=='string')return false
  let url
  try{url=new URL(callback)}catch{return false}
  return url.protocol==='https:'&&!url.username&&!url.password&&!url.search&&!url.hash&&url.href===callback&&
    decision?.version===2&&decision.client===client&&decision.callback===callback&&
    decision.verified===true&&decision.allowed!==false&&decision.mode===mode&&(mode==='verified'||decision.allowed===true)
}
