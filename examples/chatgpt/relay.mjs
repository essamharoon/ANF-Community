import {readFileSync} from 'node:fs'
import {sandbox} from './rooms.mjs'

try {
  const source=process.argv[2]==='-'?0:new URL('./call.json',import.meta.url)
  const result=await sandbox()(JSON.parse(readFileSync(source,'utf8')))
  console.log(JSON.stringify(result))
  if(!result.ok)process.exitCode=1
} catch {
  console.error('Invalid or unavailable call. Check the JSON and the local configuration.')
  process.exitCode=1
}
