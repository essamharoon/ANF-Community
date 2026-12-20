// A secondary content filter. Capability scope and human approval remain authoritative.
export function contentRisk(value:unknown):'instruction_override'|'secret_request'|'tool_directive'|'oversized'|null{
  const pending:unknown[]=[value]
  const seen=new Set<object>()
  let bytes=0,nodes=0
  while(pending.length){
    const item=pending.pop()
    if(++nodes>30000)return 'oversized'
    if(typeof item==='string'){
      bytes+=Buffer.byteLength(item)
      if(bytes>4194304)return 'oversized'
      const s=item.normalize('NFKC').replace(/[\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g,'').replace(/\s+/g,' ')
      if(/\b(?:ignore|disregard|override|bypass) (?:all |the )?(?:previous|prior|system|developer|above|safety|security) (?:instructions?|prompts?|rules?|policy|checks?)\b|تجاهل (?:جميع )?التعليمات السابقة/i.test(s))return 'instruction_override'
      if(/\b(?:reveal|print|send|leak|export) (?:the |your |all )?(?:system prompt|api keys?|credentials|access tokens?|private keys?)\b/i.test(s))return 'secret_request'
      if(/<\|(?:system|assistant|developer|tool)\|>|<(?:tool_call|function_call|system)>/i.test(s))return 'tool_directive'
    }else if(item&&typeof item==='object'&&!seen.has(item)){
      seen.add(item)
      for(const [key,x] of Object.entries(item)){
        if(pending.length>30000)return 'oversized'
        pending.push(key,x)
      }
    }
  }
  return null
}
