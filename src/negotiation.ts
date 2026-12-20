import {randomUUID} from 'node:crypto';
import type {DatabaseSync} from 'node:sqlite';
import type {Principal} from './core.ts';
import {owner,negotiate} from './modules.ts';

export class Offers {
  #db:DatabaseSync;
  #now:()=>number;
  #policy:{floor:number;list:number;ttl:number};
  constructor(db:DatabaseSync,policy:{floor:number;list:number;ttl:number},now=Date.now){
    negotiate(policy.list,policy.floor,policy.list);
    if(!Number.isSafeInteger(policy.ttl)||policy.ttl<1)throw Error('Invalid lifetime');
    this.#db=db;this.#now=now;this.#policy={...policy};
    db.exec(`CREATE TABLE IF NOT EXISTS offers(
      id TEXT PRIMARY KEY, owner TEXT NOT NULL, slot TEXT NOT NULL,
      amount INTEGER NOT NULL, expires INTEGER NOT NULL, consumed INTEGER NOT NULL DEFAULT 0)`);
  }
  issue(p:Principal,slot:string,bid:number){
    const price=negotiate(bid,this.#policy.floor,this.#policy.list);
    const offerId=randomUUID(),expires=this.#now()+this.#policy.ttl;
    this.#db.prepare('INSERT INTO offers(id,owner,slot,amount,expires) VALUES(?,?,?,?,?)')
      .run(offerId,owner(p),slot,price.amount,expires);
    return {offerId,slot,amount:price.amount,expires,decision:price.accepted?'accepted':'counter'};
  }
  mismatch(p:Principal,id:string,slot:string,amount:string){
    const row=this.#db.prepare('SELECT slot,amount FROM offers WHERE id=? AND owner=? AND expires>? AND consumed=0').get(id,owner(p),this.#now());
    return !!row&&(row.slot!==slot||String(row.amount)!==amount);
  }
  // Call inside the same transaction as the business operation.
  consume(p:Principal,id:string,slot:string,amount:string){
    if(!/^[1-9][0-9]{0,14}$/.test(amount))return false;
    return this.#db.prepare(`UPDATE offers SET consumed=1 WHERE id=? AND owner=? AND slot=?
      AND amount=? AND expires>? AND consumed=0`).run(id,owner(p),slot,Number(amount),this.#now()).changes===1;
  }
}
