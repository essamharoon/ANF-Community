import {recoverRemote} from '../console/offsite.mjs'
process.umask(0o077)
const [keypath,destination,sha,fingerprint]=process.argv.slice(2)
try{
  if(!keypath||!destination||!sha||!fingerprint||!process.env.ADMIN_DIGEST)throw Error()
  await recoverRemote(process.env,keypath,destination,process.env.ADMIN_DIGEST,sha,fingerprint)
  console.log('Restored offline. Review access and reconcile external actions before restart.')
}catch{
  console.error('Restore failed. Check S3 settings, key file, new destination, fresh ADMIN_DIGEST, checksum and audit fingerprint.')
  process.exitCode=1
}
