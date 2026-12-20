// Synthetic read-only host. Replace it with reviewed business services.
export const services=[{
  service:{id:'catalog',capabilities:{
    browse:{description:'Read a sample catalog',effect:'read',fields:{},handler:async()=>({items:['Sample']})}
  }},
  rules:{browse:{scopes:['catalog:read']}}
}]
export function authorize({principal,capability}){
  return principal.tenantId==='sample' && capability==='catalog.browse'
}
