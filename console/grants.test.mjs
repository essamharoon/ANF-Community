import {test} from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {grantStore} from './grants.mjs'
import {randomBytes} from 'node:crypto'
test('grant persistence binds the origin and key, expires and rejects replay after removal',()=>{
  const db=new DatabaseSync(':memory:')
  const key=randomBytes(32).toString('hex')
  const open=()=>grantStore(db,key,'site')
  const pair={expires:Date.now()+60000,fan:{token:'private-example'}}
  open().save('one',pair)
  assert.equal(Buffer.from(db.prepare('SELECT sealed FROM oauth_grants').get().sealed).includes('private-example'),false)
  assert.deepEqual(open().load(),[['one',pair]])
  open().remove('one')
  assert.deepEqual(open().load(),[])
  open().save('two',pair)
  assert.deepEqual(grantStore(db,key,'elsewhere').load(),[])
  open().save('three',pair)
  assert.deepEqual(grantStore(db,randomBytes(32).toString('hex'),'site').load(),[])
  open().save('four',{expires:1})
  assert.deepEqual(open().load(),[])
  db.close()
})
