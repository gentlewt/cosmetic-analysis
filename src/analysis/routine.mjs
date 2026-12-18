import {decide} from './decision.mjs'
const unique=a=>[...new Set(a)]
const diff=(a,b)=>a.filter(v=>!b.includes(v))
const valid=x=>typeof x==='string'&&!!x.trim()
const approved=x=>x.approved===true&&valid(x.evidence)
const types=['chemical','irritation','complement','overlap']
const statusOf=a=>a.includes('caution')?'caution':!a.length||a.includes('undetermined')?'undetermined':a.includes('fit')?'fit':'neutral'

// Trusted service supplies versioned product reviews, never browser approval flags.
export function analyze(input,now=new Date().toISOString()){
 const x=structuredClone(input), {items,profile,rules}=x
 if(![x.version,profile.version,rules.version].every(valid)||!items.length) throw Error('Missing version or routine')
 const goals=unique(profile.goals)
 if(!goals.every(valid)) throw Error('Invalid goals')
 const avoid=profile.avoid??[]
 const refs=new Set(),occ=[],effects=[],products=[],pending=[],pairs=[]
 const enabled=rules.approved===true
 for(const p of items){
  const ref=p.period+'/'+p.id
  if(!valid(p.id)||!['am','pm'].includes(p.period)||refs.has(ref))throw Error('Invalid or duplicate item')
  refs.add(ref)
  const ids=unique(p.ingredients.map(i=>i.id).filter(valid))
  const complete=p.ingredients.length>0&&p.ingredients.every(i=>valid(i.id))
  const source=p.sourceComplete===true&&p.ingredients.length>0
  const coverage=complete?'complete':valid(p.partialReviewId)?'partial_reviewed':'unknown'
  const conflict=ids.filter(id=>avoid.includes(id))
  const avoidance=conflict.length?'conflict':!avoid.length?'not_requested':complete&&source&&p.exclusionsChecked===true?'clear':'unknown'
  const usable=enabled&&p.approved===true
  const claims=(p.claims??[]).filter(c=>usable&&approved(c)&&ids.includes(c.id)&&
    p.ingredients.some(i=>i.id===c.id&&i.approved===true&&valid(i.version))&&
    (!c.skin||c.skin===profile.skin)&&(!c.period||c.period===p.period)&&
    (!c.sensitivity||c.sensitivity===profile.sensitivity))
  const matched=claims.filter(c=>c.applies===true)
  const cautions=matched.filter(c=>c.kind==='caution')
  for(const id of ids)occ.push({id,ref,product:p.id,period:p.period})
  for(const c of matched)if(c.kind==='function'&&valid(c.axis))effects.push({ref,product:p.id,id:c.id,axis:c.axis,evidence:c.evidence})
  const targets=(goals.length?goals:[null]).map(goal=>{
   const benefits=matched.filter(c=>c.kind==='benefit'&&c.axis===goal&&goal)
   const unknown=[]
   if(!usable)unknown.push('approval')
   if(!source)unknown.push('source')
   if(!complete)unknown.push('unlinked')
   if(avoidance==='unknown')unknown.push('avoidance')
   if(profile.ready!==true||!goal)unknown.push('profile')
   const reviewed=usable&&p.reviewed?.includes(goal)===true&&p.safetyReviewed===true
   if(!reviewed)unknown.push('review')
   const resolved=!claims.some(c=>c.applies!==true&&c.applies!==false&&(c.kind==='caution'||c.axis===goal))
   if(!resolved)unknown.push('conditions')
   return {goal,...decide({productApproved:p.approved,rulesApproved:enabled,profileReady:profile.ready===true&&!!goal,
    sourceComplete:source,coverage,avoidance,reviewComplete:reviewed,conditionsResolved:resolved,
    matchedBenefit:!!benefits.length,confirmedCaution:!!cautions.length,
    benefit_reasons:benefits,caution_reasons:[...conflict.map(id=>({id,kind:'avoid'})),...cautions],unknown_reasons:unknown})}
  })
  products.push({ref,id:p.id,period:p.period,targets,status:statusOf(targets.map(t=>t.status)),complete:complete&&source,
   order:p.order,frequency:p.frequency,ids,coverage})
 }
 const groups=(rows,key)=>unique(rows.map(r=>r[key])).map(value=>({value,rows:rows.filter(r=>r[key]===value)}))
 const duplicates=groups(occ,'id').filter(g=>unique(g.rows.map(r=>r.product)).length>1)
 const similar=groups(effects,'axis').filter(g=>g.rows.some(a=>g.rows.some(b=>a.id!==b.id&&a.product!==b.product)))
 if(!enabled||rules.loaded!==true)pending.push('rules')
 if(products.some(p=>!p.complete))pending.push('ingredients')
 if(items.some(p=>p.approved!==true||p.ingredients.some(i=>i.approved!==true||!valid(i.version))))pending.push('unverified')
 const seen=new Set()
 for(const r of rules.pairs??[]){
  if(!enabled||!approved(r)||!types.includes(r.kind)||!valid(r.id)||!valid(r.a)||!valid(r.b)||r.a===r.b){pending.push("rule_review");continue}
  const find=v=>items.filter(p=>p.approved===true&&p.ingredients.some(i=>valid(i.id)&&i.approved===true&&i.version===v))
  for(const a of find(r.a))for(const b of find(r.b)){
   if(a===b||r.scope==='same_period'&&a.period!==b.period)continue
   const refs=[a.period+'/'+a.id,b.period+'/'+b.id].sort()
   const key=JSON.stringify([r.id,refs])
   if(seen.has(key))continue
   seen.add(key)
   if(!['same_period','routine'].includes(r.scope)||!valid(r.reason)||!valid(r.advice)||typeof r.warning!=='boolean'){
    pending.push(key);continue
   }
   // Resolved per exposure pair, including frequency, concentration and formulation.
   const applicable=r.unconditional===true?true:r.matches?.[JSON.stringify(refs)]
   if(applicable===false)continue
   if(applicable!==true){pending.push(key);continue}
   pairs.push({id:r.id,kind:r.kind,ingredients:[r.a,r.b],refs,reason:r.reason,advice:r.advice,
    conditions:r.conditions,evidence:r.evidence,warning:r.warning})
  }
 }
 const warnings=pairs.filter(r=>r.warning)
 const summarize=ps=>{
  const related=warnings.filter(w=>ps.some(p=>w.refs.includes(p.ref)))
  return {refs:ps.map(p=>p.ref),status:!ps.length?'empty':related.length?'caution':
   statusOf([...ps.map(p=>p.status),...(pending.length?['undetermined']:[])])}
 }
 const areas=goals.map((goal,i)=>{
  const ts=products.flatMap(p=>p.targets.filter(t=>t.goal===goal))
  const supported=ts.some(t=>t.benefit_reasons.length)
  return {goal,rank:i<3?i+1:null,state:supported?'represented':
    ts.every(t=>t.status==='neutral')?'gap':'unknown'}
 })
 const suggestions=products.map(p=>({ref:p.ref,action:p.status==='caution'?'review_replacement':
   warnings.some(w=>w.refs.includes(p.ref))?'review_combination':
   p.status==='undetermined'||pending.length?'verify':'keep'}))
 const result={products,duplicates,similar,pairs,pending:unique(pending),areas,suggestions,
  gaps:areas.filter(a=>a.state==='gap').map(a=>a.goal),
  interactionMessage:warnings.length?'병용 주의 항목을 확인하세요':pending.length?'병용 주의 확인 불가':'확인된 주요 병용 주의 정보가 없습니다',
  overall:summarize(products),am:summarize(products.filter(p=>p.period==='am')),pm:summarize(products.filter(p=>p.period==='pm')),
  publicationEligible:enabled&&items.every(p=>p.approved===true)}
 return {routine_version_id:x.version,skin_profile_version_id:profile.version,analysis_rule_version:rules.version,
  input_snapshot:x,result_snapshot:result,completed_at:now}
}

export function compare(before,after){
 const a=before.result_snapshot,b=after.result_snapshot
 const changes=(left,right)=>({added:diff(right,left),removed:diff(left,right)})
 const keys=s=>s.products.map(p=>p.ref)
 const rows=s=>s.pairs.filter(p=>p.warning).map(p=>JSON.stringify([p.id,p.refs]))
 const previous=new Map(a.products.map(p=>[p.ref,p]))
 return {products:changes(keys(a),keys(b)),duplicates:changes(a.duplicates.map(d=>d.value),b.duplicates.map(d=>d.value)),
  warnings:changes(rows(a),rows(b)),overall:[a.overall.status,b.overall.status],
  changed:b.products.filter(p=>previous.has(p.ref)).flatMap(p=>['order','frequency','status'].filter(k=>p[k]!==previous.get(p.ref)[k]).map(k=>({ref:p.ref,key:k,from:previous.get(p.ref)[k],to:p[k]}))),
  contextChanged:before.skin_profile_version_id!==after.skin_profile_version_id||before.analysis_rule_version!==after.analysis_rule_version}
}

// Caller provides freshly reviewed candidates and rules including candidate pairs.
export function replacements(input,ref,candidates){
 const current=analyze(input).result_snapshot
 const old=current.products.find(p=>p.ref===ref)
 if(!old||!current.suggestions.some(s=>s.ref===ref&&s.action.startsWith('review')))return []
 const options=[]
 for(const c of candidates){
  if(input.items.some(p=>p.id===c.id&&p.period===old.period))continue
  const items=input.items.map(p=>p.period+'/'+p.id===ref?
   {...c,period:p.period,order:p.order,frequency:p.frequency}:p)
  const next=analyze({...input,items}).result_snapshot
  const candidate=next.products.find(p=>p.id===c.id&&p.period===old.period)
  if(next.publicationEligible&&!next.pending.length&&!next.pairs.some(w=>w.warning)&&
     candidate.targets.every(t=>t.recommendationEligible)&&
     current.areas.every((a,i)=>a.state!=='represented'||next.areas[i].state==='represented'))
    options.push({id:c.id,reasons:candidate.targets.flatMap(t=>t.benefit_reasons)})
 }
 return options
}

// Server only. userId must come from verified auth, input from trusted server records.
export async function saveAnalysis(db,userId,input){
 if(!valid(userId))throw Error('Authentication required')
 const row=analyze(input)
 if(!row.result_snapshot.publicationEligible)throw Error('Draft analysis')
 for(const [table,id] of [['routine_versions',row.routine_version_id],['skin_profile_versions',row.skin_profile_version_id]]){
  let query=db.from(table).select('id').eq('id',id).eq('user_id',userId)
  if(table==='routine_versions')query=query.eq('status','confirmed')
  const {data,error}=await query.single()
  if(error||data?.id!==id)throw Error('Unavailable version')
 }
 const {data,error}=await db.from('routine_analyses').insert({...row,user_id:userId}).select('id').single()
 if(error)throw error
 if(!data?.id)throw Error('Missing analysis id')
 return data.id
}
