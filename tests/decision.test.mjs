import {decide} from '../src/analysis/decision.mjs'
import assert from 'node:assert/strict'
const base={productApproved:true,rulesApproved:true,profileReady:true,sourceComplete:true,coverage:'complete',avoidance:'clear',conditionsResolved:true,reviewComplete:true,confirmedCaution:false,matchedBenefit:true}
assert.equal(decide().status,'undetermined')
const cases=[
 [{},'fit',true],[{coverage:'partial_reviewed'},'fit'],
 [{coverage:'partial_unknown'},'undetermined'],[{avoidance:'unknown'},'undetermined'],
 [{avoidance:'conflict',profileReady:false},'caution'],[{confirmedCaution:true,conditionsResolved:false},'caution'],
 [{conditionsResolved:false},'undetermined'],[{matchedBenefit:false},'neutral'],
 [{reviewComplete:false,matchedBenefit:false},'undetermined'],[{sourceComplete:false},'undetermined'],
 [{profileReady:false},'undetermined'],[{productApproved:false},'fit'],[{rulesApproved:false},'fit'],
 [{coverage:'partial_reviewed',avoidance:'unknown'},'undetermined'],
 [{coverage:'partial_reviewed',matchedBenefit:false},'undetermined']]
for(const [change,status,rec=false] of cases){
 const x={...base,...change},r=decide(x)
 assert.equal(r.status,status)
 assert.equal(r.recommendationEligible,rec)
 assert.equal(r.publication_eligible,x.productApproved&&x.rulesApproved)
 assert.equal(r.ui,status==='neutral'?'undetermined':status)
}
console.log(cases.length+1,'passed')
