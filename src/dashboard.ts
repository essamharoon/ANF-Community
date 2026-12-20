import {readFileSync} from 'node:fs';
import {fromPlan,onboardingPlan,parsePlan} from './onboarding.ts';
import {inspectService} from './inspector.ts';

export async function renderDashboard(spec:unknown,raw:unknown){
 const plan=onboardingPlan(spec),config=parsePlan(raw);
 if(config.fingerprint!==plan.config.fingerprint)throw Error('Specification changed');
 const expected=new Map(plan.config.operations.map(o=>[o.id,o]));
 if(new Set(config.operations.map(o=>o.id)).size!==expected.size||config.operations.length!==expected.size||
   config.operations.some(o=>expected.get(o.id)?.path!==o.path||expected.get(o.id)?.method!==o.method))
   throw Error('Review operation list');
 const handlers=Object.fromEntries(plan.review.map(o=>[o.id,()=>false]));
 let report=null;
 if(config.operations.some(o=>o.enabled)){
   const service=fromPlan(spec,config,handlers);
   report=await inspectService(service,config.profiles);
 }
 const data=JSON.stringify({config,report,review:plan.review,manual:plan.manualSchemaReview}).replaceAll('<','\\u003c');
 return readFileSync(new URL('dashboard.html',import.meta.url),'utf8').replace('/*DATA*/',()=>data);
}
