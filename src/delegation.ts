import {createHash,randomBytes} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import type {IdentityProvider,Principal} from './core.ts';

const hash=(s:string)=>createHash('sha256').update(s).digest('hex');
type Consent={tenantId:string;agentId:string;userId:string;scopes:string[];expiresAt:number};

/** Host-only consent store. Never expose issue() as a tool or accept consent from the model. */
export class DelegatedIdentity implements IdentityProvider{
 #db:DatabaseSync;
 #issuer:IdentityProvider;
 constructor(file:string,issuer:IdentityProvider){
  this.#issuer=issuer;
  this.#db=new DatabaseSync(file);
  this.#db.exec(`PRAGMA busy_timeout=5000;
    CREATE TABLE IF NOT EXISTS anf_consent (
      id TEXT PRIMARY KEY, token_hash TEXT NOT NULL, tenant TEXT NOT NULL, agent TEXT NOT NULL,
      subject TEXT NOT NULL, scopes TEXT NOT NULL, expires INTEGER NOT NULL
    ) STRICT;`);
 }
 async issue(token:string,consent:Consent){
  const {tenantId,agentId,userId,expiresAt}=consent;
  const scopes=[...consent.scopes];
  const p=await this.#issuer.verify(token);
  const now=Date.now();
  if(!p||p.userId||!tenantId||!agentId||p.tenantId!==tenantId||p.agentId!==agentId||
     typeof userId!=='string'||!userId.trim()||!Array.isArray(consent.scopes)||!scopes.length||
     scopes.some(s=>typeof s!=='string'||!s||!p.scopes.includes(s))||
     !Number.isSafeInteger(expiresAt)||expiresAt<=now||expiresAt>now+900000||
     !token||token.includes('~')||token.length>8192)throw Error('Invalid consent');
  const key=randomBytes(32).toString('base64url'),grantId=hash(key);
  this.#db.prepare('DELETE FROM anf_consent WHERE expires<=?').run(now);
  this.#db.prepare('INSERT INTO anf_consent VALUES(?,?,?,?,?,?,?)')
    .run(grantId,hash(token),tenantId,agentId,userId,JSON.stringify(scopes),expiresAt);
  return {grantId,credential:token+'~'+key};
 }
 revoke(grantId:string){
  return this.#db.prepare('DELETE FROM anf_consent WHERE id=?').run(grantId).changes===1;
 }
 async verify(credential:string):Promise<Principal|null>{
  if(typeof credential!=='string'||credential.length>8236)return null;
  const parts=credential.split('~'),[token,key]=parts;
  if(parts.length!==2||!token||!/^[A-Za-z0-9_-]{43}$/.test(key))return null;
  const p=await this.#issuer.verify(token);
  if(!p||p.userId)return null;
  const grantId=hash(key);
  const row=this.#db.prepare('SELECT subject,scopes FROM anf_consent WHERE id=? AND token_hash=? AND tenant=? AND agent=? AND expires>?')
    .get(grantId,hash(token),p.tenantId,p.agentId,Date.now());
  if(!row)return null;
  const approved:string[]=JSON.parse(String(row.scopes));
  return {agentId:p.agentId,tenantId:p.tenantId,userId:String(row.subject),grantId,
    scopes:p.scopes.filter(s=>approved.includes(s))};
 }
 close(){this.#db.close()}
}
