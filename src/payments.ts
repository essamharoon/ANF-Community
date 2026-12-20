import {randomUUID} from 'node:crypto';
import type {DatabaseSync} from 'node:sqlite';
import {defineService,setPermissions,type Principal,type Json} from './core.ts';
import {owner} from './modules.ts';

export class SandboxDecline extends Error {}
export type PaymentState='held'|'captured'|'voided'|'refunded';
export type Payment={receipt:string;booking:string;amount:number;state:PaymentState};
export interface Payments {
  hold(p:Principal,booking:string,amount:number):string;
  capture(p:Principal,receipt:string):boolean;
  void(p:Principal,receipt:string):boolean;
  refund(p:Principal,receipt:string):boolean;
  get(p:Principal,receipt:string):Payment|null;
}

// The domain transaction belongs to the calling application. The journal
// triggers participate in the same SQLite statement as the state transition.
export class SandboxPayments implements Payments {
  #db:DatabaseSync;
  #limit:number;
  constructor(db:DatabaseSync,limit:number){
    if(!Number.isSafeInteger(limit)||limit<1)throw Error('Invalid payment limit');
    this.#db=db;this.#limit=limit;
    db.exec(`CREATE TABLE IF NOT EXISTS sandbox_ledger(
      receipt TEXT PRIMARY KEY,booking TEXT UNIQUE,owner TEXT,amount INTEGER CHECK(amount>0));`);
    if(!db.prepare('PRAGMA table_info(sandbox_ledger)').all().some(c=>c.name==='state')){
      db.exec("ALTER TABLE sandbox_ledger ADD COLUMN state TEXT NOT NULL DEFAULT 'captured' CHECK(state IN ('held','captured','refunded','voided'))");
    }
    db.exec(`CREATE TABLE IF NOT EXISTS payment_events(
      seq INTEGER PRIMARY KEY, receipt TEXT NOT NULL,state TEXT NOT NULL,
      created TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, UNIQUE(receipt,state));
      INSERT OR IGNORE INTO payment_events(receipt,state) SELECT receipt,state FROM sandbox_ledger;
      CREATE TRIGGER IF NOT EXISTS ledger_create AFTER INSERT ON sandbox_ledger BEGIN
        INSERT INTO payment_events(receipt,state) VALUES(NEW.receipt,NEW.state);
      END;
      CREATE TRIGGER IF NOT EXISTS ledger_update AFTER UPDATE OF state ON sandbox_ledger BEGIN
        INSERT INTO payment_events(receipt,state) VALUES(NEW.receipt,NEW.state);
      END;`);
  }
  hold(p:Principal,booking:string,amount:number){
    if(!booking||!Number.isSafeInteger(amount)||amount<1||amount>this.#limit)throw new SandboxDecline('Sandbox payment declined');
    const receipt=randomUUID();
    this.#db.prepare("INSERT INTO sandbox_ledger(receipt,booking,owner,amount,state) VALUES(?,?,?,?,'held')").run(receipt,booking,owner(p),amount);
    return receipt;
  }
  #transition(p:Principal,receipt:string,from:PaymentState,to:PaymentState){
    return this.#db.prepare('UPDATE sandbox_ledger SET state=? WHERE receipt=? AND owner=? AND state=?')
      .run(to,receipt,owner(p),from).changes===1;
  }
  capture(p:Principal,receipt:string){return this.#transition(p,receipt,'held','captured')}
  void(p:Principal,receipt:string){return this.#transition(p,receipt,'held','voided')}
  refund(p:Principal,receipt:string){return this.#transition(p,receipt,'captured','refunded')}
  get(p:Principal,receipt:string):Payment|null{
    const row=this.#db.prepare('SELECT receipt,booking,amount,state FROM sandbox_ledger WHERE owner=? AND receipt=?').get(owner(p),receipt);
    return row?{receipt,booking:String(row.booking),amount:Number(row.amount),state:row.state as PaymentState}:null;
  }
}

export function sandboxService(ledger:Payments){
  const service=defineService({id:'payments',capabilities:{
    status:{description:'Get your own sandbox receipt',effect:'read',fields:{receipt:'string'},
      handler:({receipt},{principal}):Json=>ledger.get(principal,receipt)},
    refund:{description:'Full test refund only. Appointment stays booked.',effect:'write',fields:{receipt:'string',amount:'string'},
      handler:({receipt,amount},{principal}):Json=>{
        const row=ledger.get(principal,receipt);
        if(!row||String(row.amount)!==amount||!ledger.refund(principal,receipt))return {refunded:false};
        return {refunded:true,amount:row.amount,receipt};
      }}
  }});
  return setPermissions(service,{
    status:{scopes:['sandbox:read'],delegatedUser:true},
    refund:{scopes:['sandbox:refund'],delegatedUser:true,approval:true}
  });
}
