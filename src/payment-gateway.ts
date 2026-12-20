import type {DatabaseSync} from 'node:sqlite'
import type {Principal} from './core.ts'
import {SandboxPayments} from './payments.ts'
import {owner} from './modules.ts'

// Backend-only adapter for Stripe test mode. The caller supplies an already
// approved amount and payment method reference. No card data or live keys.
export type GatewayOperation='hold'|'capture'|'void'|'refund'
export type GatewayRequest={
  operation:GatewayOperation, amount:number, currency:string, reference:string, idempotencyKey:string
}
export interface PaymentGateway {
  execute(request:GatewayRequest):Promise<{reference:string,state:'held'|'captured'|'voided'|'refunded'}>
}
export class StripeTestGateway implements PaymentGateway{
  #key:string
  #transport:typeof fetch
  constructor(key:string,transport:typeof fetch=fetch){
    if(!/^sk_test_[A-Za-z0-9]{8,200}$/.test(key))throw Error('Stripe test key required')
    this.#key=key
    this.#transport=transport
  }
  async execute({operation,amount,currency,reference,idempotencyKey}:GatewayRequest){
    if(!['hold','capture','void','refund'].includes(operation)||!Number.isSafeInteger(amount)||amount<1||amount>99999999||
       !/^[a-z]{3}$/.test(currency)||!/^[a-zA-Z0-9_-]{8,128}$/.test(idempotencyKey)||
       !(operation==='hold'?/^pm_[A-Za-z0-9_]{1,100}$/:/^pi_[A-Za-z0-9_]{1,100}$/).test(reference))throw Error('Invalid test payment')
    const paths={hold:'payment_intents',capture:'payment_intents/'+reference+'/capture',void:'payment_intents/'+reference+'/cancel',refund:'refunds'}
    const params=new URLSearchParams()
    if(operation==='hold'){
      params.set('payment_method',reference)
      params.set('payment_method_types[]','card')
      params.set('currency',currency)
      params.set('capture_method','manual')
      params.set('confirm','true')
      params.set('error_on_requires_action','true')
    }
    if(operation==='refund')params.set('payment_intent',reference)
    if(operation==='capture')params.set('amount_to_capture',String(amount))
    if(operation==='hold'||operation==='refund')params.set('amount',String(amount))
    const response=await this.#transport('https://api.stripe.com/v1/'+paths[operation],{
      method:'POST',body:params,headers:{Authorization:'Bearer '+this.#key,'Idempotency-Key':idempotencyKey},
      redirect:'error',signal:AbortSignal.timeout(10000)})
    if(!response.ok)throw Error('Test gateway request failed. Reconcile before retry.')
    const data=await response.json() as Record<string,unknown>
    const expected={hold:'requires_capture',capture:'succeeded',void:'canceled',refund:'succeeded'}
    const state={hold:'held',capture:'captured',void:'voided',refund:'refunded'} as const
    if(data.livemode!==false||data.status!==expected[operation]||data.amount!==amount||data.currency!==currency||
      typeof data.id!=='string'||!(operation==='refund'?/^re_[A-Za-z0-9_]+$/:/^pi_[A-Za-z0-9_]+$/).test(data.id)||
      (operation==='refund'&&data.payment_intent!==reference)||
      (operation==='capture'||operation==='void')&&data.id!==reference)
      throw Error('Unexpected test payment outcome. Reconcile before retry.')
    return {reference:data.id,state:state[operation]}
  }
}

// One local ledger per database. Bind this adapter to a trusted delegated
// principal. The hold reference identifies the order, later calls use the receipt.
export class SandboxGateway implements PaymentGateway {
  #db:DatabaseSync
  #ledger:SandboxPayments
  #actor:Principal
  constructor(db:DatabaseSync,actor:Principal,limit=10000000){
    owner(actor)
    this.#actor=structuredClone(actor)
    this.#db=db
    this.#ledger=new SandboxPayments(db,limit)
    db.exec(`CREATE TABLE IF NOT EXISTS gateway_calls(
      actor TEXT,key TEXT,request TEXT,receipt TEXT,currency TEXT,state TEXT,PRIMARY KEY(actor,key))`)
  }
  async execute({operation,amount,currency,reference,idempotencyKey}:GatewayRequest){
    if(!['hold','capture','void','refund'].includes(operation)||!Number.isSafeInteger(amount)||amount<1||
       !/^[a-z]{3}$/.test(currency)||!/^[a-zA-Z0-9_-]{8,128}$/.test(idempotencyKey)||
       !/^[a-zA-Z0-9_-]{1,128}$/.test(reference))throw Error('Invalid sandbox payment')
    const actor=owner(this.#actor),request=JSON.stringify([operation,amount,currency,reference])
    const state=({hold:'held',capture:'captured',void:'voided',refund:'refunded'} as const)[operation]
    const db=this.#db
    db.exec('SAVEPOINT sandbox_payment')
    try{
      const prior=db.prepare('SELECT request,receipt FROM gateway_calls WHERE actor=? AND key=?').get(actor,idempotencyKey)
      let receipt=reference
      if(prior){
        if(prior.request!==request)throw Error('Idempotency conflict')
        receipt=String(prior.receipt)
      }else{
        if(operation==='hold')receipt=this.#ledger.hold(this.#actor,JSON.stringify([actor,reference]),amount)
        else{
          const hold=db.prepare("SELECT currency FROM gateway_calls WHERE actor=? AND receipt=? AND state='held'").get(actor,receipt)
          if(hold?.currency!==currency||this.#ledger.get(this.#actor,receipt)?.amount!==amount||
            !this.#ledger[operation](this.#actor,receipt))throw Error('Invalid sandbox transition')
        }
        db.prepare('INSERT INTO gateway_calls VALUES(?,?,?,?,?,?)').run(actor,idempotencyKey,request,receipt,currency,state)
      }
      db.exec('RELEASE sandbox_payment')
      return {reference:receipt,state}
    }catch(e){db.exec('ROLLBACK TO sandbox_payment; RELEASE sandbox_payment');throw e}
  }
}
