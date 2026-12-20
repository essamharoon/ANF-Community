import {Reputation,reputationService} from '../src/reputation.ts';
import {SandboxDecline,SandboxPayments,sandboxService} from '../src/payments.ts';
import {Offers} from '../src/negotiation.ts';
import {preferences} from '../src/memory.ts';
import { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
import {defineService,setPermissions,run,type IdentityProvider,type Principal,type Json} from '../src/core.ts';
import {Grants} from '../src/grants.ts';
import {SqliteStore} from '../src/sqlite-store.ts';
import {Memory,owner} from '../src/modules.ts';

export function openBookings(file:string,issuer:IdentityProvider){
  const db=new DatabaseSync(file);
  db.exec(`PRAGMA busy_timeout=5000;
  CREATE TABLE IF NOT EXISTS reservations(id TEXT PRIMARY KEY,tenant TEXT,slot TEXT,owner TEXT,amount INTEGER,UNIQUE(tenant,slot));`);
  const store=new SqliteStore(file),grants=new Grants(file,issuer);
  const memory=new Memory(db),ledger=new SandboxPayments(db,9000),history=new Reputation(db);
  const offers=new Offers(db,{floor:8000,list:10000,ttl:300000});
  const slots=['morning','afternoon'];
  const available=(p:Principal)=>slots.filter(s=>!db.prepare('SELECT 1 FROM reservations WHERE tenant=? AND slot=?').get(p.tenantId,s));
  const service=defineService({id:'appointments',capabilities:{
    availability:{description:'Available slots for the sample day',effect:'read',fields:{},handler:(_,ctx)=>({slots:available(ctx.principal)})},
    quote:{description:'Request a five-minute test offer for a slot',effect:'write',fields:{slot:'string',bid:'string'},handler:({slot,bid},{principal:p}):Json=>{
      if(!/^[1-9][0-9]{0,14}$/.test(bid)||!available(p).includes(slot))return {decision:'rejected'};
      return offers.issue(p,slot,Number(bid));
    }},
    reserve:{description:'Accept a specific offer and book, sandbox only',effect:'write',fields:{offerId:'string',slot:'string',amount:'string'},handler:({offerId,slot,amount},{principal:p}):Json=>{
      db.exec('BEGIN IMMEDIATE');
      try{
        if(offers.mismatch(p,offerId,slot,amount)){
          history.observe(p,'mismatch:'+offerId,'terms_mismatch');
          db.exec('COMMIT');return {booked:false,reason:'invalid_offer'};
        }
        if(!offers.consume(p,offerId,slot,amount)){db.exec('ROLLBACK');return {booked:false,reason:'invalid_offer'}}
        if(!available(p).includes(slot)){db.exec('ROLLBACK');history.observe(p,'unavailable:'+offerId,'unavailable');return {booked:false,reason:'unavailable'}}
        const id=randomUUID();
        db.prepare('INSERT INTO reservations VALUES(?,?,?,?,?)').run(id,p.tenantId,slot,owner(p),Number(amount));
        const receipt=ledger.hold(p,id,Number(amount));
        if(!ledger.capture(p,receipt))throw Error('Capture failed');
        history.observe(p,'booking:'+id,'completed');
        memory.put(p,'lastBooking',id,3600000);
        db.exec('COMMIT');
        return {booked:true,id,receipt,amount:Number(amount)};
      }catch(e){
        if(db.isTransaction)db.exec('ROLLBACK');
        if(!(e instanceof SandboxDecline))history.observe(p,'service:'+offerId,'service_error');
        throw e
      }
    }},
    status:{description:'Own booking history and last booking reference',effect:'read',fields:{},handler:(_,{principal:p})=>({
      lastBooking:memory.get(p,'lastBooking')??null,...(()=>{const total=Number(db.prepare('SELECT COUNT(*) n FROM reservations WHERE owner=?').get(owner(p))?.n);return {successful:total,total}})(),
      bookings:db.prepare('SELECT id,slot,amount FROM reservations WHERE owner=?').all(owner(p)).map(r=>({id:String(r.id),slot:String(r.slot),amount:Number(r.amount)}))
    })}
  }});
  const read={scopes:['booking:read'],delegatedUser:true};
  const secured=setPermissions(service,{availability:read,quote:{scopes:['booking:negotiate'],delegatedUser:true},status:read,reserve:{scopes:['booking:write','sandbox:pay'],delegatedUser:true,approval:true}});
  const runtime=run({services:[secured,reputationService(history),sandboxService(ledger),preferences(memory,{time:['morning','afternoon']})],identity:grants,approvals:grants,audit:store,claims:store});
  return {runtime,grants,store,close(){store.close();grants.close();db.close()}};
}
