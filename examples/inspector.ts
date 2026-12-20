import {writeFileSync} from 'node:fs';
import {stock} from './warehouse.ts';
import {onboardingPlan,renderDashboard} from '../src/index.ts';
const {config}=onboardingPlan(stock);
config.service='warehouse';
for(const [i,op] of config.operations.entries()){
 if(i<3){op.enabled=true;op.scopes=['inventory:'+op.effect]}
}
writeFileSync('ANF-Inspector.html',await renderDashboard(stock,config));
