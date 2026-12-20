import type {DatabaseSync} from 'node:sqlite';
import {defineService,setPermissions,type Principal} from './core.ts';
import {owner} from './modules.ts';

type Result='completed'|'terms_mismatch'|'service_error'|'unavailable'|'unclassified';
export class Reputation {
  #db:DatabaseSync;
  constructor(db:DatabaseSync){
    this.#db=db;
    db.exec(`CREATE TABLE IF NOT EXISTS reputation_events(
      subject TEXT NOT NULL,operation TEXT NOT NULL,
      outcome TEXT NOT NULL CHECK(outcome IN ('completed','terms_mismatch','service_error','unavailable','unclassified')),
      observed TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,PRIMARY KEY(subject,operation));
      CREATE TABLE IF NOT EXISTS outcomes(booking TEXT PRIMARY KEY,owner TEXT,success INTEGER CHECK(success IN (0,1)));
      INSERT OR IGNORE INTO reputation_events(subject,operation,outcome)
      SELECT owner,'legacy:'||booking,CASE WHEN success=1 THEN 'completed' ELSE 'unclassified' END FROM outcomes;`);
  }
  // Only the trusted host records evidence. The agent has no write capability.
  observe(p:Principal,operation:string,result:Result){
    if(!operation)throw Error('Operation required');
    return this.#db.prepare('INSERT INTO reputation_events(subject,operation,outcome) VALUES(?,?,?) ON CONFLICT(subject,operation) DO NOTHING')
      .run(owner(p),operation,result).changes===1;
  }
  summary(p:Principal){
    const rows=this.#db.prepare('SELECT outcome,count(*) AS n FROM reputation_events WHERE subject=? GROUP BY outcome').all(owner(p));
    const count=(name:Result)=>Number(rows.find(r=>r.outcome===name)?.n??0);
    const successful=count('completed'),mismatches=count('terms_mismatch'),eligible=successful+mismatches;
    const excluded=count('unavailable')+count('service_error')+count('unclassified');
    return {successful,mismatches,eligible,excluded,serviceErrors:count('service_error'),unavailable:count('unavailable'),
      completionPercent:eligible>=5?Math.round(1000*successful/eligible)/10:null,
      minimumSample:5};
  }
}
export function reputationService(history:Reputation){
  return setPermissions(defineService({id:'reputation',capabilities:{
    summary:{description:'Completion statistics for your delegated booking activity',effect:'read',fields:{},
      handler:(_,ctx)=>history.summary(ctx.principal)}
  }}),{summary:{scopes:['reputation:read'],delegatedUser:true}});
}
