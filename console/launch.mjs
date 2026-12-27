// A snapshot of local evidence, separate from the load balancer probe.
// Do not include settings, credentials, destinations or request bodies.
export function launchReport({traffic,health,session,protectedOwner,ready,restricted,blocked,uncertain,pending,
  origin,environment,remote,notifications,issuer,delegationRequired,https,demo,revision}){
  const checks={
    mfa:session.mfa,bootstrap:session.rotated,enforcement:protectedOwner,
    backup:!!health.backup,audit:health.auditOK,unchecked:!!health.checked,runtime:ready,
    offsite:remote?.state==='verified'&&!!health.backup?.sha256&&remote.last?.sha256===health.backup.sha256&&
      remote.last.checked<=Date.now()&&Date.now()-remote.last.checked<7*3600000,
    alerts:notifications?.tested===true,
    destinations:restricted&&!blocked,reconcile:!uncertain&&!pending,
    issuer:issuer||!delegationRequired,errors:!traffic.errors,https,demo:!demo
  }
  const blockers=Object.keys(checks).filter(k=>!checks[k])
  return {schema:2,origin,environment:environment==='production'?'production':'test',at:new Date().toISOString(),revision:/^[a-f0-9]{7,64}$/i.test(revision||'')?revision:null,
    blockers,automatedChecksPassed:blockers.length===0,delegation:issuer?'configured':delegationRequired?'required':'disabled',
    externalReview:['Off-host restore and key escrow','Incident alerts and rollback rehearsal','Independent security and privacy review',
      'Provider acceptance and representative peak load'],auditCheckedAt:health.checked||null,backupVerifiedAt:health.backup?.verified||null,
    traffic,uncertain,pending}
}
