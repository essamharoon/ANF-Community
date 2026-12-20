import {DatabaseSync} from 'node:sqlite';
import {createHash} from 'node:crypto';
import type {Principal} from './core.ts';

export type Traffic='discover'|'read'|'write';
export interface Quota {
  take(principal:Principal,traffic:Traffic):boolean|Promise<boolean>
}
export type Limits=Record<Traffic,{tenant:number;agent:number;user:number}>;

// One shared local file per deployment. Remote replicas need a shared atomic provider.
export class SqliteQuota implements Quota {
  #db:DatabaseSync;
  #limits:Limits;
  #lastSweep=-1;
  constructor(file:string,limits:Limits){
    this.#limits=structuredClone(limits);
    for(const kind of ['discover','read','write'] as const){
      for(const key of ['tenant','agent','user'] as const){
        const n=this.#limits[kind]?.[key];
        if(!Number.isSafeInteger(n)||n<1)throw Error('Invalid quota');
      }
    }
    this.#db=new DatabaseSync(file);
    this.#db.exec(`PRAGMA busy_timeout=250; PRAGMA journal_mode=WAL;
      CREATE TABLE IF NOT EXISTS anf_quota(bucket INTEGER,k TEXT,n INTEGER,PRIMARY KEY(bucket,k)) STRICT;`);
  }
  take(p:Principal,kind:Traffic){
    const db=this.#db,limits=this.#limits[kind];
    const bucket=Math.floor(Date.now()/60000);
    const keys:Array<['tenant'|'agent'|'user',string]>=[['tenant',''],['agent',p.agentId]];
    if(p.userId)keys.push(['user',p.userId]);
    db.exec('BEGIN IMMEDIATE');
    try{
      if(this.#lastSweep!==bucket)db.prepare('DELETE FROM anf_quota WHERE bucket<?').run(bucket-1);
      const update=db.prepare(`INSERT INTO anf_quota VALUES(?,?,1)
        ON CONFLICT(bucket,k) DO UPDATE SET n=n+1 WHERE n<?`);
      for(const [dimension,id] of keys){
        const key=createHash('sha256').update(JSON.stringify([kind,p.tenantId,dimension,id])).digest('hex');
        if(!update.run(bucket,key,limits[dimension]).changes){
          db.exec('ROLLBACK');return false;
        }
      }
      db.exec('COMMIT');this.#lastSweep=bucket;return true;
    }catch(e){db.exec('ROLLBACK');throw e}
  }
  close(){this.#db.close()}
}
