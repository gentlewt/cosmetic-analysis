import test from 'node:test'
import assert from 'node:assert/strict'
import {analyze,compare,replacements,saveAnalysis} from '../src/analysis/routine.mjs'
const product=id=>({id,period:'am',order:1,frequency:'daily',approved:true,sourceComplete:true,
 ingredients:[{id,version:id,approved:true}],reviewed:['hydration'],safetyReviewed:true,
 claims:['benefit','function'].map(kind=>({id,kind,applies:true,axis:'hydration',approved:true,evidence:'e',skin:'dry'}))})
const rule={id:'pair',kind:'irritation',warning:true,approved:true,evidence:'study',a:'a',b:'b',scope:'same_period',reason:'example',advice:'check'}
const fixture=()=>({version:'v',profile:{version:'p',skin:'dry',ready:true,goals:['hydration']},items:[product('a'),product('b')],rules:{version:'r',loaded:true,approved:true,pairs:[]}})
function check(name,fn){test(name,()=>{const x=fixture();fn(x,x.items[0],x.items[1],()=>analyze(x).result_snapshot)})}
check('function overlap only',(x,a,b,r)=>{assert.equal(r().similar.length,1);assert.equal(r().duplicates.length,0);assert.equal(r().pm.status,'empty')})
check('raw duplicate and repeated product',(x,a,b,r)=>{a.ingredients.push(...a.ingredients);assert.equal(r().duplicates.length,0);b.ingredients.push(...a.ingredients);assert.equal(r().duplicates[0].rows.length,2)})
check('same product am pm',(x,a,b,r)=>{x.items=[a,{...a,period:'pm'}];assert.equal(r().duplicates.length,0)})
check('warning and scope',(x,a,b,r)=>{x.rules.pairs=[{...rule,unconditional:true}];assert.equal(r().overall.status,'caution');b.period='pm';assert.equal(r().pairs.length,0)})
check('unresolved pair',(x,a,b,r)=>{x.rules.pairs=[rule];assert.equal(r().overall.status,'undetermined');assert.equal(r().pairs.length,0)})
check('complement',(x,a,b,r)=>{x.rules.pairs=[{...rule,kind:'complement',warning:false,unconditional:true}];assert.equal(r().overall.status,'fit')})
check('unlinked',(x,a,b,r)=>{a.ingredients.push({raw_name:'unmapped'});assert.equal(r().products[0].status,'undetermined');a.partialReviewId='review';assert.equal(r().products[0].status,'fit');assert.equal(r().products[0].targets[0].recommendationEligible,false)})
check('avoidance wins',(x,a,b,r)=>{x.profile.avoid=['a'];assert.equal(r().overall.status,'caution');assert.equal(r().products[1].status,'undetermined')})
check('no unsupported gaps',(x,a,b,r)=>{x.profile.skin='other';assert.deepEqual(r().gaps,['hydration']);a.reviewed=[];assert.equal(r().areas[0].state,'unknown')})
check('draft',(x,a,b,r)=>{a.approved=false;assert.equal(r().publicationEligible,false);assert.equal(r().products[0].status,'undetermined')})
check('failed lookup',(x,a,b,r)=>{x.rules.loaded=false;assert.equal(r().interactionMessage,'병용 주의 확인 불가')})
check('snapshot and comparison',(x,a,b,r)=>{const old=analyze(x);a.order=2;a.frequency='weekly';const d=compare(old,analyze(x));assert.equal(old.input_snapshot.items[0].order,1);assert.equal(d.changed.length,2);assert.deepEqual(d.products.added,[])})
check('replacement requires fresh check',(x,a,b,r)=>{x.rules.pairs=[{...rule,unconditional:true}];assert.equal(replacements(x,'am/a',[product('c')]).length,1);assert.equal(a.id,'a');x.rules.loaded=false;assert.deepEqual(replacements(x,'am/a',[product('c')]),[])})
check('unresolved conditions',(x,a,b,r)=>{a.claims[0].applies=null;assert.equal(r().products[0].status,'undetermined')})
test('owner guard and insert',async()=>{
 let saved,allow=false
 const db={from(){let id;return {select(){return this},eq(k,v){if(k==='id')id=v;return this},insert(v){saved=v;id='new';return this},single(){return {data:allow?{id}:null}}}}}
 await assert.rejects(saveAnalysis(db,'u',fixture()),/Unavailable/)
 assert.equal(saved,undefined);allow=true
 assert.equal(await saveAnalysis(db,'u',fixture()),'new');assert.equal(saved.user_id,'u')
})
