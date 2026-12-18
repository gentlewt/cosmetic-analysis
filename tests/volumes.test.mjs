import test from 'node:test'
import assert from 'node:assert/strict'
import {catalog,recommend} from '../src/catalog/catalog.mjs'
const row=(id,n)=>({id,product_name:'토너 '+n+'mL',brand_name:'테스트',sourceComplete:true,approved:true,ingredients:[{id:'x',raw_name:'정제수'},{id:'y',raw_name:'글리세린'}]})
const a=row('a',50),b={...row('b',100),image:'photo'}
const make=(v=b)=>catalog([a,v],[],[{ids:['a','b']}])
test('one result and size-specific history',()=>{
 const idx=make(),s=idx.search()
 assert.equal(s.total,1);assert.equal(s.results[0].name,'토너');assert.equal(s.results[0].versions.length,2)
 assert.equal(idx.get('a').image,'photo');assert.equal(idx.get('a').imageSourceVersion,'b')
 assert.equal(idx.search({query:'100ml'}).results[0].id,'b');assert.equal(a.image,undefined)
})
test('no cross formula or hidden photo',()=>{
 for(const v of [{...b,ingredients:[...b.ingredients].reverse()},{...b,brand_name:'다름'},{...b,sourceComplete:false},{...b,product_name:'토너 플러스 100ml'}]){
  assert.equal(make(v).search().total,2)
 }
 assert.ok(!make({...b,approved:false}).get('a').image)
})
test('sizes count once toward recommendation threshold',()=>{
 const reviews=new Map(['a','b'].map(id=>[id,{id,publicationEligible:true,eligible:true,status:'fit',goals:['g'],reasons:[{axis:'g',approved:true,evidence:'e'}]}]))
 assert.deepEqual(recommend(make(),reviews,['g'],['b']).singles,['b'])
})
import {privatePhotos} from '../src/catalog/volumes.mjs'
test('photo lookup requires matching file and verified listing',()=>{
 const sha256='a'.repeat(64)
 const rows=['matched','multiple','bundle','unverified'].map(state=>({state,version:state,sha256}))
 assert.deepEqual([...privatePhotos(rows,new Map([[sha256,'file']]))],[['matched','file']])
 assert.equal(privatePhotos(rows,new Map()).size,0)
})
