import test from 'node:test'
import assert from 'node:assert/strict'
import {catalog,box,recent,evaluate,recommend,compareProducts} from '../src/catalog/catalog.mjs'
const goals=['g1','g2']
function product(id,axes=goals){
 return {id,product_name:'크림 '+id,brand_name:'브랜드',category:'크림',period:'am',approved:true,sourceComplete:true,
  ingredients:[{id,version:id,approved:true,raw_name:id}],reviewed:goals,safetyReviewed:true,
  claims:axes.map(axis=>({id,axis,kind:'benefit',approved:true,evidence:'e',applies:true}))}
}
function input(...items){return {version:'v',profile:{version:'p',ready:true,goals},rules:{version:'r',approved:true,loaded:true,pairs:[]},items}}
const rows=Array.from({length:45},(_,i)=>product(String(i)))
const idx=catalog(rows,[{approved:true,id:'1',standard_name_ko:'보습제',aliases:['Moisture']}])
const assessments=new Map(rows.map(p=>[p.id,evaluate(input(p),p.id)]))
test('paging and accuracy',()=>{
 const s=idx.search({query:'브랜드 크림 1'})
 assert.equal(s.results[0].id,'1')
 assert.deepEqual([1,2,3].map(page=>idx.search({page}).results.length),[20,20,5])
 assert.equal(new Set([1,2,3].flatMap(page=>idx.search({page}).results.map(p=>p.id))).size,45)
})
test('alias and exclusion',()=>{
 assert.equal(idx.search({query:'moisTure'}).results[0].id,'1')
 assert.equal(idx.search({exclude:['1','2']}).total,43)
 assert.equal(idx.search({include:['2'],categories:['토너']}).total,0)
})
test('unresolved ingredients',()=>{
 const i=catalog([{...product('a'),ingredients:[{id:null}]}])
 assert.equal(i.search({exclude:['1']}).unknownCount,1)
 assert.equal(i.search({exclude:['1']}).total,0)
})
test('visibility',()=>{
 const i=catalog([{...product('a'),approved:false},{...product('b'),approved:false,temporary:true}])
 assert.equal(i.search().total,1);assert.ok(i.search().results[0].label)
})
test('box and recent',()=>{
 const ids=['1','2','3','4']
 assert.equal(box(ids,'1').state,'duplicate');assert.equal(box(ids,'5').state,'full')
 assert.deepEqual(box(box(ids,'1',true).ids,'5').ids,['2','3','4','5'])
 assert.deepEqual(recent(ids,'2'),['2','1','3','4'])
})
test('compare ties and missing data',()=>{
 assert.equal(compareProducts(idx,['1','2'],assessments,goals).state,'tie')
 assert.equal(compareProducts(idx,['1','2'],new Map(),goals).state,'insufficient')
 assert.throws(()=>compareProducts(idx,['1','1'],assessments,goals))
})
test('sole eligible and routine warning',()=>{
 const x=input(product('1'),product('2'))
 x.rules.pairs=[{id:'w',a:'1',b:'2',kind:'irritation',reason:'example',advice:'review',scope:'same_period',warning:true,approved:true,unconditional:true,evidence:'study'}]
 const m=new Map(assessments);m.set('2',evaluate(x,'2'))
 assert.equal(m.get('2').status,'caution')
 assert.equal(compareProducts(idx,['1','2'],m,goals).top,'1')
})
const pair=input(product('10',['g1']),product('11',['g2']))
test('three vs four singles',()=>{
 const run=n=>recommend(idx,new Map([...assessments].slice(0,n)),goals,['2'],[pair,pair])
 assert.equal(run(3).singles[0],'2')
 assert.equal(run(3).combinations.length,1);assert.equal(run(4).combinations.length,0)
 assert.equal(run(0).combinations.length,1)
})
test('missing combination evidence',()=>{
 const x=structuredClone(pair);x.rules.loaded=false
 assert.equal(recommend(idx,new Map(),goals,[],[x]).combinations.length,0)
})
test('never recommend an avoided ingredient',()=>{
 const x=input(product('1'));x.profile.avoid=['1']
 assert.equal(recommend(idx,new Map([['1',evaluate(x,'1')]]),goals).singles.length,0)
})
test('ambiguous alias',()=>{
 const i=catalog(rows,['1','2'].map(id=>({id,approved:true,aliases:['alias']})))
 assert.equal(i.search({query:'alias'}).ambiguous.length,2)
 assert.equal(i.search({query:'alias'}).total,0)
})
test('sort and tag limits',()=>{
 const i=catalog([product('1'),{...product('2'),popularity:5,ingredients:rows.slice(0,7).map(p=>({...p.ingredients[0],key:true}))}])
 assert.equal(i.search({sort:'popularity'}).results[0].more,2)
 assert.equal(i.search({sort:'fit',assessments:new Map([['2',assessments.get('2')]])}).results[0].id,'2')
})
import {fromTables} from '../src/catalog/catalog.mjs'
test('database adapter excludes drafts and preserves order',()=>{
 const t={products:[{id:'p',product_name:'test'}],versions:[{id:'v',product_id:'p',verification_status:'draft',approved_at:'x'}],
 lines:[2,1].map(n=>({product_version_id:'v',ingredient_order:n,ingredient_id:String(n),raw_name:String(n)})),
 ingredients:[{id:'1'}],ingredientVersions:[{id:'i',ingredient_id:'1',approved_at:'x'}],aliases:[{ingredient_version_id:'i',alias_name:'one'}]}
 const policy={approvedProducts:['v'],approvedIngredients:['i']}
 assert.equal(fromTables(t,policy).search().total,0)
 t.versions[0].verification_status='approved'
 const i=fromTables(t,policy)
 assert.equal(i.search({query:'one'}).total,1)
 assert.equal(i.get('v').ingredients[0].id,'1')
})
