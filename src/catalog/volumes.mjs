// Revalidate against the currently visible labels before sharing a photo.
// Only use photos cleared for the current audience.
const clean=s=>String(s??'').toLowerCase().replace(/\s+/gu,'')
const size=/[0-9]+(?:\.[0-9]+)?\s*(?:ml|g)\s*$/iu
export function volumes(rows,groups){
 const byId=new Map(rows.map(p=>[p.id,p])),families=new Map()
 const products=new Map()
 for(const group of groups){
  const versions=group.ids.map(id=>byId.get(id)).filter(Boolean)
  const buckets=new Map()
  for(const p of versions){
   const items=p.ingredients??[]
   if(!size.test(p.product_name)||!p.brand_name||!items.length||!p.sourceComplete||
    !items.every(i=>clean(i.raw_name)))continue
   const signature=JSON.stringify([clean(p.brand_name),clean(p.product_name.replace(size,'')),
    items.map(i=>clean(i.raw_name)),p.approved===true])
   if(!buckets.has(signature))buckets.set(signature,[])
   buckets.get(signature).push(p)
  }
  for(const members of buckets.values()){
   if(new Set(members.map(p=>clean(p.product_name.match(size)[0]))).size<2)continue
   const donor=members.find(p=>p.image)
   for(const p of members){
    families.set(p.id,members[0].id)
    products.set(p.id,{...p,image:p.image||donor?.image||null,
     imageSourceVersion:p.image?p.id:donor?.id??null})
   }
  }
 }
 return {rows:rows.map(p=>products.get(p.id)??p),family:id=>families.get(id)??id}
}
export function collapse(list,family){
 const seen=new Map()
 for(const entry of list){
  const c=entry.card,key=family(c.id)
  if(!seen.has(key))seen.set(key,entry)
  else{
   const first=seen.get(key).card
   first.versions??=[{id:first.id,name:first.name}]
   first.versions.push({id:c.id,name:c.name})
   first.name=first.name.replace(size,'').trim()
   first.volume=null
  }
 }
 return [...seen.values()]
}

// Server only. The caller supplies a private asset map keyed by SHA-256.
// No remote loads and no promotion of a draft to a public image.
export function privatePhotos(records,assets){
 const images=new Map()
 for(const row of records){
  if(row.state!=='matched'||!row.version||!/^([a-f0-9]{64})$/.test(row.sha256))continue
  const local=assets.get(row.sha256)
  if(local)images.set(row.version,local)
 }
 return images
}
