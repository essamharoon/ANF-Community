import type { IdentityProvider, Principal, ApprovalProvider, AuditEvent, AuditSink } from './core.ts';
export class DemoIdentity implements IdentityProvider {
  readonly demoOnly=true;
  #tokens = new Map<string,Principal>();
  add(token:string,principal:Principal) {this.#tokens.set(token,structuredClone(principal))}
  async verify(token:string) {return structuredClone(this.#tokens.get(token)??null)}
}
export class DemoApprovals implements ApprovalProvider {
  readonly demoOnly=true;
  #tokens=new Map<string,{binding:string; expires:number}>();
  issue(token:string,binding:string,expires=Date.now()+60_000) {this.#tokens.set(token,{binding,expires})}
  async verifyAndConsume(token:string,binding:string) {
    const known=this.#tokens.get(token);
    if(!known||known.expires<Date.now()||known.binding!==binding)return false;
    this.#tokens.delete(token);return true;
  }
}
export class DemoAudit implements AuditSink {
  readonly demoOnly=true;
  events: AuditEvent[]=[]; fail=false;
  async append(event:AuditEvent){if(this.fail)throw Error('offline');this.events.push(structuredClone(event))}
}
