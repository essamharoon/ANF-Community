// Backwards-compatible import for existing adapters.
export {uri,resource,html} from './chat-ui.mjs'

// Adapter-owned options. The community editor only consumes section metadata.
export function revelSections(kind){
  const sections=[]
  if(['search','details','tickets','myTickets'].includes(kind))
    sections.push({key:'showSearch',label:'Show event search',initial:kind==='search'})
  if(kind==='myTickets')sections.push({key:'showDemo',label:'Show demo actions',initial:false,actions:['resell','transfer']})
  return sections
}
