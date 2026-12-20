import {serveLocalMcp} from '../src/protocols/http.ts';
import {fixture} from './booking.ts';
const demo=fixture();
const s=await serveLocalMcp(demo.runtime,'reader',process.env.ANF_GATEWAY_TOKEN??'');
console.log(s.url);
process.on('SIGTERM',async()=>{await s.close();process.exit()});
