// Single target. Inputs come from the trusted evidence review layer.
export function decide(x={}) {
 const publication_eligible=x.productApproved===true && x.rulesApproved===true
 const complete=x.coverage==='complete'
 const ready=x.profileReady===true && x.sourceComplete===true &&
   (complete || x.coverage==='partial_reviewed') &&
   ['clear','not_requested'].includes(x.avoidance) &&
   x.conditionsResolved===true && x.reviewComplete===true
 const warning=x.avoidance==='conflict'||x.confirmedCaution===true
 const status=warning?'caution':!ready||x.confirmedCaution!==false?'undetermined':
   x.matchedBenefit===true?'fit':x.matchedBenefit===false&&complete?'neutral':'undetermined'
 return {status,ui:status==='neutral'?'undetermined':status,publication_eligible,
   recommendationEligible:publication_eligible&&complete&&status==='fit',
   benefit_reasons:x.benefit_reasons??[],caution_reasons:x.caution_reasons??[],
   unknown_reasons:x.unknown_reasons??[]}
}
