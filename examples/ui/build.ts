import {readFileSync,writeFileSync} from 'node:fs';
import {preview} from './host.ts';
import {z} from 'zod';
import {presentation} from '../../src/presentation.ts';
import {manifest} from '../../src/registry.ts';
const files=process.argv.slice(2);
writeFileSync('ANF-UI.html',preview(files.length?files.map(path=>JSON.parse(readFileSync(path,'utf8'))):undefined));
for(const [name,schema] of [['presentation',presentation],['service-manifest',manifest]] as const)
  writeFileSync('docs/'+name+'.schema.json',JSON.stringify(z.toJSONSchema(schema),null,2));
