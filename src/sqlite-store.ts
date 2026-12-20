import { DatabaseSync } from 'node:sqlite';
import type { AuditSink, AuditEvent, ClaimStore, Claim, Json } from './core.ts';

/** Durable local spike. SQLite transactions atomically claim individual keys.
 * Pending/uncertain work remains blocked after restart; never blindly replay.
 * Result payloads stored here are synthetic demo data only. */
export class SqliteStore implements ClaimStore, AuditSink {
  #db:DatabaseSync;
  constructor(path:string){
    this.#db=new DatabaseSync(path);
    this.#db.exec(`PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; PRAGMA busy_timeout=5000;
      CREATE TABLE IF NOT EXISTS claims (scope TEXT PRIMARY KEY, digest TEXT NOT NULL, status TEXT NOT NULL CHECK(status IN ('pending','done','uncertain')), result TEXT);
      CREATE TABLE IF NOT EXISTS audit (seq INTEGER PRIMARY KEY, event_id TEXT UNIQUE NOT NULL, request_id TEXT NOT NULL, at TEXT NOT NULL, event TEXT NOT NULL);`);
  }
  acquire(scope:string,digest:string):Claim|null{
    const result=this.#db.prepare("INSERT INTO claims(scope,digest,status) VALUES(?,?,'pending') ON CONFLICT(scope) DO NOTHING").run(scope,digest);
    if(result.changes===1||result.changes===1n)return null;
    const row=this.#db.prepare('SELECT digest,status,result FROM claims WHERE scope=?').get(scope);
    if(!row)throw Error('Claim disappeared; retry safely');
    return {digest:String(row.digest),status:row.status as Claim['status'],result:typeof row.result==='string'?JSON.parse(row.result):undefined};
  }
  release(scope:string){this.#db.prepare("DELETE FROM claims WHERE scope=? AND status='pending'").run(scope)}
  finish(scope:string,status:'done'|'uncertain',result?:Json){
    const r=this.#db.prepare("UPDATE claims SET status=?,result=? WHERE scope=? AND status='pending'").run(status,result===undefined?null:JSON.stringify(result),scope);
    if(r.changes!==1&&r.changes!==1n)throw Error('No pending claim');
  }
  async append(event:AuditEvent){
    this.#db.prepare('INSERT INTO audit(event_id,request_id,at,event) VALUES(?,?,?,?)').run(event.id,event.requestId,new Date().toISOString(),JSON.stringify(event));
  }
  auditEvents():AuditEvent[]{return this.#db.prepare('SELECT event FROM audit ORDER BY seq').all().map(r=>JSON.parse(String(r.event)))}
  close(){this.#db.close()}
}
