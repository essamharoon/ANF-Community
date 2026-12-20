// Mount a reviewed, operator-owned module at an absolute path. No network configuration imports.
import {pathToFileURL} from 'node:url';
import {isAbsolute} from 'node:path';
import {createHybrid} from '../dist/index.js';
const {ANF_HOST_MODULE:file,ANF_APPROVED_DIGEST:pin,PORT='8080',ANF_BIND='127.0.0.1'}=process.env;
if(!file||!isAbsolute(file)||!pin||!/^[a-f0-9]{64}$/.test(pin))throw Error('Configure reviewed host module and policy pin');
if(!['127.0.0.1','0.0.0.0'].includes(ANF_BIND)||!/^\d+$/.test(PORT)||+PORT<1||+PORT>65535)throw Error('Invalid listener');
const {options,close}=await import(pathToFileURL(file).href);
const {app}=createHybrid({...options,approvedDigest:pin});
const server=app.listen(+PORT,ANF_BIND);
server.maxRequestsPerSocket=250;
server.maxConnections=512;
server.setTimeout(45000,socket=>socket.destroy());
server.headersTimeout=10000;
server.requestTimeout=20000;
server.keepAliveTimeout=5000;
let stopping=false;
function shutdown(){
  if(stopping)return;
  stopping=true;
  setTimeout(()=>process.exit(1),30000).unref();
  server.close(async err=>{await close?.();process.exitCode=err?1:0});
}
process.on('SIGTERM',shutdown);
process.on('SIGINT',shutdown);
