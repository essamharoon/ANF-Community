import {cardLanguages,mount,css,markup} from './public/card-renderer.js'
// One trusted view for projected ANF reads. No provider HTML, URLs or scripts are evaluated.
export const uri='ui://anf/journeys-v13.html'
export const resource={uri,name:'ANF interactive results',mimeType:'text/html;profile=mcp-app',
  _meta:{'openai/widgetCSP':{connect_domains:[],resource_domains:['https://revel-api.eh4.me']},ui:{prefersBorder:true,csp:{connectDomains:[],resourceDomains:['https://revel-api.eh4.me']}}}}
export const viewMeta={ui:{resourceUri:uri},'openai/outputTemplate':uri,'openai/widgetAccessible':true}

const {tag}=cardLanguages()
export function presentation(route,result,actions,designs={},locale){
  const columns=result.presentation?.columns
  const fields=Array.isArray(columns)?columns.filter(x=>typeof x==='string').slice(0,40):[]
  return {'anf/actions':actions,'anf/view':{version:2,...(tag(locale)?{locale:tag(locale)}:{}),designs,title:route.title,fields,
    type:route.journey||'collection',truncated:!!result.truncated}}
}

export const html=`<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><style>${css}</style><body dir="auto">${markup}<script>${cardLanguages.toString()}
(${mount.toString()})()</script></body></html>`
