import { DatabaseSync } from 'node:sqlite';
import { createHash,randomBytes } from 'node:crypto';
import type {ApprovalProvider, IdentityProvider, Principal} from './core.ts';
const hash=(value:string)=>createHash('sha256').update(value).digest('hex');

// Provisioning is host-only. No tools expose grants or approval creation.
export class Grants implements IdentityProvider, ApprovalProvider {
  #db:DatabaseSync;
  #issuer:IdentityProvider;
  constructor(file:string,issuer:IdentityProvider){
    this.#issuer=issuer;
    this.#db=new DatabaseSync(file);
    this.#db.exec(`PRAGMA busy_timeout=5000;
    CREATE TABLE IF NOT EXISTS grants(tenant TEXT,agent TEXT,subject TEXT,permissions TEXT,until_ms INTEGER,PRIMARY KEY(tenant,agent));
    CREATE TABLE IF NOT EXISTS approvals(proof TEXT PRIMARY KEY,binding TEXT,until_ms INTEGER);`);
  }
  delegate(p:Principal,until:number){
    if(!p.userId||!p.tenantId||!p.agentId||!Number.isSafeInteger(until)||until<=Date.now())throw Error('Invalid grant');
    this.#db.prepare('INSERT OR REPLACE INTO grants VALUES(?,?,?,?,?)').run(p.tenantId,p.agentId,p.userId,JSON.stringify(p.scopes),until);
  }
  revoke(tenant:string,agent:string){
    this.#db.prepare('DELETE FROM grants WHERE tenant=? AND agent=?').run(tenant,agent);
  }
  async verify(token:string):Promise<Principal|null>{
    const p=await this.#issuer.verify(token);
    if(!p)return null;
    const row=this.#db.prepare('SELECT * FROM grants WHERE tenant=? AND agent=? AND until_ms>?').get(p.tenantId,p.agentId,Date.now());
    if(!row)return null;
    const permissions:string[]=JSON.parse(String(row.permissions));
    return {...p,userId:String(row.subject),scopes:p.scopes.filter(s=>permissions.includes(s))};
  }
  approve(binding:string,ttl=60000){
    if(!Number.isSafeInteger(ttl)||ttl<=0||ttl>300000)throw Error('Invalid lifetime');
    const token=randomBytes(32).toString('hex');
    this.#db.prepare('INSERT INTO approvals VALUES(?,?,?)').run(hash(token),hash(binding),Date.now()+ttl);
    return token;
  }
  async verifyAndConsume(token:string,binding:string){
    if(typeof token!=='string'||token.length!==64)return false;
    return this.#db.prepare('DELETE FROM approvals WHERE proof=? AND binding=? AND until_ms>?').run(hash(token),hash(binding),Date.now()).changes===1;
  }
  close(){this.#db.close()}
}
