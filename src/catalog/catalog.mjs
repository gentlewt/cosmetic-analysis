import {volumes,collapse} from './volumes.mjs'
import {analyze} from '../analysis/routine.mjs'
const norm=s=>String(s??'').normalize('NFKC').toLowerCase().replace(/\s+/gu,'')
const uniq=a=>[...new Set(a)]
const valid=s=>typeof s==='string'&&!!s.trim()
const publicRow=p=>p.approved===true||p.temporary===true
const title=p=>[p.brand_name,p.product_name].map(norm)
export function recent(values,value){
 return valid(value)?[value.trim(),...values.filter(v=>norm(v)!==norm(value))].slice(0,4):values
}
export function box(ids,id,remove=false){
 if(!valid(id))throw Error('Invalid version')
 if(remove)return {ids:ids.filter(v=>v!==id),state:'removed'}
 if(ids.includes(id))return {ids,state:'duplicate'}
 if(ids.length>=4)return {ids,state:'full'}
 return {ids:[...ids,id],state:'added'}
}

// Input is a server-side catalog projection, never raw admin notes.
export function catalog(rows,dictionary=[],groups=[]){
 const visible=volumes(rows.filter(publicRow),groups)
 const names=new Map(),byId=new Map()
 for(const d of dictionary.filter(d=>d.approved===true&&valid(d.id))){
  for(const n of [d.standard_name_ko,d.standard_name_en,d.inci_name,...(d.aliases??[])].map(norm).filter(Boolean)){
   if(!names.has(n))names.set(n,new Set())
   names.get(n).add(d.id)
  }
 }
 function resolve(name){return [...(names.get(norm(name))??[])]}
 for(const p of visible.rows){
  if(!valid(p.id)||byId.has(p.id))throw Error('Duplicate or missing product version')
  const ingredients=p.ingredients??[]
  const ids=new Set(ingredients.map(i=>i.id).filter(valid))
  const tags=p.approved===true?uniq(ingredients.filter(i=>i.approved===true&&i.key===true&&valid(i.id)).map(i=>i.id)):[]
  byId.set(p.id,{p,ids,tags,fields:title(p),complete:p.approved===true&&p.sourceComplete===true&&ingredients.length>0&&ingredients.every(i=>valid(i.id))})
 }
 function search({query='',brands=[],categories=[],include=[],exclude=[],goals=[],sort='accuracy',page=1,assessments=new Map()}={}){
  if(!Number.isSafeInteger(page)||page<1||!['accuracy','popularity','fit'].includes(sort))throw Error('Invalid search options')
  if(![...include,...exclude,...goals].every(valid))throw Error('Select an exact ID')
  const q=norm(query),aliases=resolve(q),hits=[],unknown=[]
  for(const {p,ids,tags,fields:[brand,name],complete} of byId.values()){
   if(brands.length&&!brands.includes(p.brand_name)||categories.length&&!categories.includes(p.category))continue
   if(!include.every(id=>ids.has(id))||exclude.some(id=>ids.has(id)))continue
   if(goals.length&&!(p.approved===true&&goals.every(g=>p.approvedGoals?.includes(g))))continue
   const score=!q?0:name===q||brand+name===q?4:brand===q||name.startsWith(q)?3:
    (brand+name).includes(q)?2:aliases.length===1&&ids.has(aliases[0])?1:0
   if(q&&!score)continue
   const a=assessments.get(p.id)
   const status=p.approved===true&&a?.id===p.id&&a.publicationEligible===true?a.status:'undetermined'
   const card={id:p.id,name:p.product_name,brand:p.brand_name,category:p.category,
    image:p.image||null,imageSourceVersion:p.imageSourceVersion??p.id,volume:p.volume??null,label:p.approved===true?'':'임시 등록 · 검증 필요',
    tags:tags.slice(0,5),more:Math.max(0,tags.length-5),status}
   const entry={card,score,pop:Number.isFinite(p.popularity)?p.popularity:-Infinity}
   if(exclude.length&&!complete)unknown.push(entry)
   else hits.push(entry)
  }
  const slice=list=>{
   list.sort((a,b)=>(sort==='popularity'?b.pop-a.pop:sort==='fit'?Number(b.card.status==='fit')-Number(a.card.status==='fit'):0)||
    b.score-a.score||a.card.id.localeCompare(b.card.id))
   const grouped=collapse(list,visible.family)
   return {count:grouped.length,cards:grouped.slice(20*(page-1),20*page).map(x=>x.card)}
  }
  const h=slice(hits),u=slice(unknown)
  return {results:h.cards,total:h.count,unconfirmed:u.cards,unknownCount:u.count,
   more:h.count>20*page,moreUnknown:u.count>20*page,ambiguous:aliases.length>1?aliases:[]}
 }
 return {resolve,search,family:visible.family,get:id=>byId.get(id)?.p}
}

// Rules and claims must be evaluated for this exact routine and exposure.
export function evaluate(input,id){
 const r=analyze(input).result_snapshot
 const uses=r.products.filter(p=>p.id===id)
 if(!uses.length||!r.publicationEligible)return {id,status:'undetermined',publicationEligible:false,goals:[],reasons:[]}
 const refs=uses.map(p=>p.ref)
 const warnings=r.pairs.filter(w=>w.warning&&w.refs.some(k=>refs.includes(k)))
 const duplicates=r.duplicates.filter(d=>d.rows.some(v=>v.product===id))
 const targets=uses.flatMap(p=>p.targets)
 const caution=warnings.length||targets.some(t=>t.status==='caution')
 const unknown=r.pending.length||targets.some(t=>t.status==='undetermined')
 const matches=targets.filter(t=>t.recommendationEligible&&t.benefit_reasons.length)
 const eligible=!caution&&!unknown&&matches.length>0
 return {id,publicationEligible:true,eligible:!!eligible,goals:uniq(matches.map(t=>t.goal)),
  status:caution?'caution':unknown?'undetermined':targets.some(t=>t.status==='fit')?'fit':'neutral',
  reasons:matches.flatMap(t=>t.benefit_reasons),warnings,duplicates,
  cautions:targets.flatMap(t=>t.caution_reasons),unknown:uniq([...r.pending,...targets.flatMap(t=>t.unknown_reasons)])}
}

export function compareProducts(index,ids,assessments,goals,{routine=[],favorites=[]}={}){
 if(ids.length<2||ids.length>4||uniq(ids).length!==ids.length)throw Error('Select 2–4 distinct versions')
 const columns=ids.map(id=>{
  const p=index.get(id)
  if(!p)throw Error('Unavailable version')
  const a=assessments.get(id)
  const review=p.approved===true&&a?.id===id&&a.publicationEligible===true?a:null
  return {id,name:p.product_name,brand:p.brand_name,image:p.image??null,inRoutine:routine.includes(id),
   favorite:favorites.includes(id),ingredients:(p.ingredients??[]).map(i=>({id:i.id,raw_name:i.raw_name,tags:p.approved===true&&i.approved===true?i.tags??[]:[]})),
   review}
 })
 const candidates=columns.filter(c=>qualifies(c.review,goals))
 const top=candidates.length===1?candidates[0]:null
 return {columns,top:top?.id??null,reasons:top?top.review.reasons.filter(r=>goals.includes(r.axis)).slice(0,3):[],
  state:top?'single':candidates.length?'tie':!goals.length||columns.some(c=>!c.review||c.review.status==='undetermined')?'insufficient':'no_match'}
}
function qualifies(a,goals){
 return a?.publicationEligible===true&&a.eligible===true&&a.status==='fit'&&goals.length>0&&
  goals.every(g=>a.goals.includes(g)&&a.reasons.some(r=>r.axis===g&&r.approved===true&&valid(r.evidence)))
}

// Only explicitly reviewed combinations. Never infer compatibility from individual results.
export function recommend(index,assessments,goals,routine=[],bundles=[]){
 const selected=uniq(goals)
 const first=(a,b)=>Number(routine.includes(b))-Number(routine.includes(a))
 const matches=[...assessments].filter(([id,a])=>index.get(id)?.approved===true&&id===a.id&&qualifies(a,selected)).map(([id])=>id).sort(first)
 const families=new Set()
 const singles=matches.filter(id=>{
  const key=index.family(id)
  if(families.has(key))return false
  families.add(key);return true
 })
 const combinations=[],seen=new Set()
 if(singles.length<4&&selected.length>1)for(const input of bundles){
  const ids=uniq(input.items.map(p=>p.id))
  if(!selected.every(g=>input.profile.goals.includes(g))||ids.length<2||ids.some(id=>index.get(id)?.approved!==true||families.has(index.family(id))))continue
  const keys=uniq(ids.map(index.family))
  if(keys.length!==ids.length)continue
  const key=JSON.stringify(keys.sort())
  if(seen.has(key))continue
  const results=ids.map(id=>evaluate(input,id))
  const covers=(a,g)=>qualifies(a,[g])
  if(!selected.every(g=>results.some(a=>covers(a,g))))continue
  if(!results.every(a=>selected.some(g=>covers(a,g)&&!results.some(b=>b!==a&&covers(b,g)))))continue
  seen.add(key)
  combinations.push(results.sort((a,b)=>first(a.id,b.id)).map(a=>({id:a.id,goals:selected.filter(g=>covers(a,g))})))
 }
 const count=c=>c.filter(p=>routine.includes(p.id)).length
 return {singles,combinations:combinations.sort((a,b)=>count(b)-count(a))}
}

// Approval lists are supplied by the server, never inferred from raw DB rows.
export function fromTables({products,versions,lines,ingredients,ingredientVersions,aliases},
 {approvedProducts=[],temporaryProducts=[],approvedIngredients=[],volumeGroups=[],images=new Map()}={}){
 const product=new Map(products.map(p=>[p.id,p]))
 const ingredient=new Map(ingredients.map(i=>[i.id,i]))
 const allowed=new Set(approvedIngredients),published=new Set(approvedProducts),temporary=new Set(temporaryProducts)
 const group=(rows,key)=>{
  const result=new Map()
  for(const row of rows){
   if(!result.has(row[key]))result.set(row[key],[])
   result.get(row[key]).push(row)
  }
  return result
 }
 const byVersion=group(lines,'product_version_id'),byIngredient=group(aliases,'ingredient_version_id')
 const dictionary=ingredientVersions.filter(v=>allowed.has(v.id)&&v.approved_at&&ingredient.has(v.ingredient_id))
  .map(v=>({...ingredient.get(v.ingredient_id),approved:true,aliases:(byIngredient.get(v.id)??[]).map(a=>a.alias_name)}))
 const rows=versions.filter(v=>product.has(v.product_id)&&v.verification_status!=='draft').map(v=>{
  const p=product.get(v.product_id)
  const list=(byVersion.get(v.id)??[]).slice().sort((a,b)=>a.ingredient_order-b.ingredient_order)
  return {id:v.id,image:images.get(v.id)??null,product_id:p.id,brand_name:p.brand_name,product_name:p.product_name,category:p.category,
   approved:published.has(v.id)&&!!v.approved_at,temporary:temporary.has(v.id),
   sourceComplete:v.sourceComplete===true&&valid(v.original_ingredient_text),
   ingredients:list.map(i=>({id:i.ingredient_id,raw_name:i.raw_name}))}
 })
 return catalog(rows,dictionary,volumeGroups)
}
