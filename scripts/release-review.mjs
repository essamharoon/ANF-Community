// Offline evidence completeness check. No publishing, live calls or secret inputs.
import {readFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'

export const required=['owner','security','privacy','support','isolation','restore','escrow','paging','rollback','capacity','onboarding','provider']
export function gaps(report,review,now=Date.now()){
  const missing=[]
  const age=now-Date.parse(report.at)
  if(report.schema!==2||!Number.isFinite(age)||age<0||age>3600000)missing.push('fresh readiness export')
  if(report.environment!=='production'||!report.origin?.startsWith('https://')||report.origin!==review.origin||
    new URL(report.origin).origin!==report.origin)missing.push('production deployment')
  if(!/^[0-9a-f]{40}$/.test(report.revision)||report.revision!==review.revision)missing.push('matching full commit')
  if(!Array.isArray(report.blockers)||report.blockers.length||report.automatedChecksPassed!==true)
    missing.push('resolve automated blockers')
  if(!['read','transaction'].includes(review.scope))missing.push('release scope')
  const fields=review.scope==='transaction'?[...required,'receipts','duplicates','reconciliation','reversal']:required
  for(const key of fields){
    const evidence=review.evidence?.[key]
    const elapsed=now-Date.parse(evidence?.date)
    if(evidence?.outcome!=='pass'||!Number.isFinite(elapsed)||elapsed<0||elapsed>30*86400000||
      !/^[A-Za-z0-9_-]{3,80}$/.test(evidence?.reference||'')||!evidence?.reviewer?.trim())missing.push(key)
  }
  return missing
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
  try{
    const read=path=>JSON.parse(readFileSync(path,'utf8'))
    const missing=gaps(read(process.argv[2]),read(process.argv[3]))
    if(missing.length){
      console.error('Hold release. Missing or invalid evidence:',missing.join(', '))
      process.exitCode=1
    }else console.log('Records complete. Independent verification and owner approval still required. No deployment or listing performed.')
  }catch{console.error('Provide readiness and review JSON files.');process.exitCode=1}
}
