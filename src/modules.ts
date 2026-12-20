import {DatabaseSync} from 'node:sqlite';

import type {Principal} from './core.ts';

export function owner(p:Principal){
  if(!p.userId)throw Error('Delegation required');
  return JSON.stringify([p.tenantId,p.agentId,p.userId]);
}
export class Memory {
  #db:DatabaseSync;
  constructor(db:DatabaseSync){
    this.#db=db;
    db.exec('CREATE TABLE IF NOT EXISTS memory(owner TEXT, name TEXT, value TEXT, expires INTEGER, PRIMARY KEY(owner,name))');
  }
  put(p:Principal,name:string,value:string,ttlMs:number){
    if(!/^[a-zA-Z0-9_-]{1,64}$/.test(name)||value.length>512||!Number.isSafeInteger(ttlMs)||ttlMs<1||ttlMs>86400000)throw Error('Invalid memory entry');
    this.#db.prepare('INSERT OR REPLACE INTO memory VALUES(?,?,?,?)').run(owner(p),name,value,Date.now()+ttlMs);
  }
  get(p:Principal,name:string){
    this.#db.prepare('DELETE FROM memory WHERE expires<=?').run(Date.now());
    return this.#db.prepare('SELECT value FROM memory WHERE owner=? AND name=?').get(owner(p),name)?.value as string|undefined;
  }
  forget(p:Principal,name:string){this.#db.prepare('DELETE FROM memory WHERE owner=? AND name=?').run(owner(p),name)}
}
// Integer minor units. Both bounds are supplied by the host.
export function negotiate(bid:number,floor:number,list:number){
  if(![bid,floor,list].every(Number.isSafeInteger)||floor<1||bid<1||floor>list)throw Error('Invalid amount');
  return bid<floor?{accepted:false,amount:floor}:{accepted:true,amount:Math.min(list,bid)};
}
