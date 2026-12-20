import { createLocalJWKSet,jwtVerify,type JSONWebKeySet } from 'jose';
import type { IdentityProvider,Principal } from './core.ts';

/** Verify access tokens from an explicitly configured issuer with pinned public
 * keys. No dynamic discovery or key refresh, token minting or login flow. */
export class JwtIdentity implements IdentityProvider {
  #keys:ReturnType<typeof createLocalJWKSet>;
  #issuer:string;#audience:string;
  constructor(config:{issuer:string;audience:string;jwks:JSONWebKeySet}){
    if(!config.issuer||!config.audience||!config.jwks.keys.length)throw Error('Issuer, audience and public keys required');
    if(config.jwks.keys.some(k=>k.kty!=='EC'||k.crv!=='P-256'||'d' in k))throw Error('Only public ES256 keys supported');
    this.#keys=createLocalJWKSet(structuredClone(config.jwks));
    this.#issuer=config.issuer;this.#audience=config.audience;
  }
  replaceKeys(jwks:JSONWebKeySet){
    const next=new JwtIdentity({issuer:this.#issuer,audience:this.#audience,jwks});
    this.#keys=next.#keys;
  }
  async verify(credential:string):Promise<Principal|null>{
    if(typeof credential!=='string'||credential.length>8192)return null;
    try{
      const {payload}=await jwtVerify(credential,this.#keys,{issuer:this.#issuer,audience:this.#audience,algorithms:['ES256'],typ:'at+jwt',requiredClaims:['iss','aud','sub','iat','exp','tenant_id','scope'],maxTokenAge:'15m'});
      if(typeof payload.sub!=='string'||!payload.sub||typeof payload.tenant_id!=='string'||!payload.tenant_id||typeof payload.scope!=='string')return null;
      // User delegation intentionally not mapped until independently reviewed.
      return {agentId:payload.sub,tenantId:payload.tenant_id,scopes:payload.scope.split(/\s+/).filter(Boolean)};
    }catch{return null}
  }
}
