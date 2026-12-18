import {collectIngredientGroups,compileProductQuery,ingredientIdentityKey,ingredientMatches,knownIngredient,resolveIngredient} from './lib/ingredient-identities.js';
import { blankProfile, skinTypes, skinConcerns } from './skin-profile.js';
import {assessSurvey,rankedConcerns,surveySections,surveyProfileVersion} from './skin-survey-v2.js';
import './skin-survey-v2.css';
import './style.css';
import './restored-ui.css';
import './skinbalance-ui.css';
import './product-search-ui.css';
import './dashboard-05.css';
import {quickCategories,quickCategoryMatches,selectedConcernTags,matchingConcernTags,searchCardRoutineFacts,rememberProduct} from './lib/search-card-context.js';
import skinBalanceLogo from './design-assets/skinbalance-logo-1b-2.svg?inline';
import analysisReference from './design-assets/analysis-reference.png?inline';
import { readCatalogPage } from './lib/catalog.js';
import { createMemberRoutines } from './lib/member-routines.js';
import { createMemberPanel } from './lib/member-panel.js';
import { ingredientOverlap } from './ingredient-overlap.js';
import { ingredientFunction, functionPalette } from './lib/ingredient-functions.js';
import { ingredientForms as normalize, ingredientTerms as terms } from './lib/search-ingredients.js';
import { createSupabaseConnection } from './lib/supabase.js';
import { mountConnectionPanel } from './lib/connection-panel.js';
const connection = createSupabaseConnection(import.meta.env);
let unmountConnectionPanel;
import { products, searchProducts, catalogPresentation, catalogGroupId } from './data.js';
import { FREQUENCIES, PERIODS, emptyRoutine, clone, planImmediateAddition, moveItem, confirmVersion, readGuest, writeGuest, toggleComparison } from './routines.js';

const nav = [['home','홈'],['analysis','루틴 분석'],['products','제품 검색·비교'],['ingredients','성분별 상세설명'],['concerns','피부 고민별 추천'],['journal','피부 변화 기록'],['mypage','마이페이지'],['support','설정/고객센터']];
const app = document.querySelector('#app');
const siteIcon = document.querySelector('link[rel=icon]') ?? document.head.appendChild(document.createElement('link'));
siteIcon.rel = 'icon';
siteIcon.type = 'image/svg+xml';
siteIcon.href = skinBalanceLogo;
const esc = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const productById=new Map(products.map(p=>[p.id,p]));
const product = id => productById.get(id) || liveCatalog.items.find(p => p.id === id);
const productVersion = item => {const p=productById.get(item.productId);return p?.versionId===item.productVersionId?p:undefined;};
let guest = { versions: [], favorites: [] }, storageNotice = '';
try { guest = readGuest(localStorage, products.map(p => p.id)); writeGuest(localStorage, guest); }
catch { storageNotice = '브라우저 데이터를 읽거나 갱신하지 못했습니다. 기존 데이터를 덮어쓰지 않으며 저장 시 다시 확인합니다.'; }
const saved = () => guest.versions.at(-1)?.items || emptyRoutine();
let draft = clone(saved()), compared = [], query = '', message = '', currentPage = '', analyzedVersionId = null, catalogKind = 'reference', resultLimit = 20;
let gallerySelection = {},
    comparedResult = '', categoryFilter = '', brandFilter = '', excludeFilter = '', ingredientFilter = '', recentSearches = [], recentProducts = [];
const recentProductsKey='skinbalance-recent-products-v1';
try {const rows=JSON.parse(localStorage.getItem(recentProductsKey)??'[]');if(Array.isArray(rows))recentProducts=[...new Set(rows.filter(id=>typeof id==='string'&&productById.has(id)))].slice(0,4);}catch{/* history is optional */}
let quickCategory='', searchOrder='accuracy', filtersOpen=false, browseAll=false;
const browseRequested=()=>Boolean(browseAll||query.trim()||quickCategory||categoryFilter||brandFilter||ingredientFilter.trim()||excludeFilter.trim()||catalogKind!=='reference');
let ingredientQuery = '';
let liveCatalog = { status:'idle', items:[], offset:0, hasMore:false };
let memberApi=null, memberRouteNote='';
try {memberApi=createMemberRoutines(import.meta.env,{storage:sessionStorage});}catch{/* offline or storage denied */}
const memberPanel=createMemberPanel(memberApi,{
  latest:()=>guest.versions.at(-1),
  label:i=>productVersion(i)?.name??'이 버전의 제품 정보 없음',
  openDraft:items=>{
    if(dirty())return '이 브라우저에 편집 중인 루틴이 있어요. 먼저 해당 편집을 확정하거나 취소해 주세요.';
    if(Object.values(items).flat().some(i=>!productVersion(i)))return '현재 목록에 없는 제품 버전이 있어 이 루틴을 가져오지 않았어요.';
    draft=clone(items);memberRouteNote='서버 저장본을 편집 초안으로 불러왔어요. 기존 확정 루틴은 그대로예요.';
    location.hash='analysis';
  }
});
const dirty = () => JSON.stringify(draft) !== JSON.stringify(saved());
function persist(next) { try { if (storageNotice) readGuest(localStorage, products.map(p => p.id)); writeGuest(localStorage, next); guest = next; storageNotice = ''; return true; } catch { storageNotice = '저장하지 못했습니다. 브라우저 저장 공간과 접근 권한을 확인하세요. 수정 내용은 화면에 유지됩니다.'; return false; } }
const heading = (k,t,d) => `<div class="page-heading"><span class="eyebrow">${k}</span><h1>${t}</h1><p>${d}</p></div>`;
function image(p) {
  if(!p.image)return '<div class="product-art placeholder"><span>이미지 준비중</span></div>';
  const caption=[p.imageVolume?`${p.imageVolume} 대표 이미지`:'',p.imageKind==='set'?'기획 구성 사진':''].filter(Boolean).join(' · ');
  return `<div class="product-art"><img src="${esc(p.image)}" alt="${esc(p.displayName??p.name)}${caption?' ('+esc(caption)+')':''}" decoding="async">${caption?`<small class="product-set-caption">${esc(caption)}</small>`:''}</div>`;
}
function photoCredit(p){
  const c=p.imageCredit;if(!p.image||!c)return '';
  return `<p class="photo-credit">사진: <a href="${esc(c.source)}" target="_blank" rel="noopener noreferrer">${esc(c.author)} / ${esc(c.provider)}</a> · <a href="${esc(c.licenseUrl)}" target="_blank" rel="noopener noreferrer">${esc(c.license)}</a> · <a href="${esc(c.original)}" target="_blank" rel="noopener noreferrer">원본</a></p>`;
}
const displayName=p=>p.displayName??p.name;
const volumeNote=p=>p.catalogSizes?`<span class="catalog-volumes">용량 ${p.catalogSizes.map(esc).join(' · ')}</span>`:'';

const functionBadge = key => `<small class="function-tag" data-function="${key}">${esc(functionPalette[key])}</small>`;
function functionTags(name) {
  const tags=ingredientFunction(name)?.tags??[];
  return tags.length?`<span class="function-tags">${tags.map(functionBadge).join('')}</span>`:'';
}
function ingredientEntry(name) {
  return `<span class="ingredient-entry"><button type="button" class="ingredient-link" data-ingredient="${esc(name)}">${esc(name)}</button>${functionTags(name)}</span>`;
}
function functionLegend() {
  return `<div class="function-legend"><strong>기능 색상 안내</strong><div>${Object.keys(functionPalette).map(functionBadge).join('')}</div><p>기능이 확인되지 않은 성분에는 태그를 붙이지 않아요. 태그는 성분 참고 정보이며, 이 제품의 효능이나 피부 적합성을 뜻하지 않아요.</p></div>`;
}
const functionIngredients=p=>p.ingredients.filter(name=>ingredientFunction(name));
function ingredientSource(p) {
  return p.source?`<p><a href="${esc(p.source)}" target="_blank" rel="noopener noreferrer">${esc(p.sourceLabel || '제조사 출처')}</a>${p.sourceCheckedAt?` · 확인일 ${esc(p.sourceCheckedAt)}`:''}${p.labelVerified?' · 표시된 전성분 기준':p.status!=='approved'?'. 포장·리뉴얼 버전 확인 전입니다.':'.'}</p>`:'';
}
function ingredientList(p) {
  return `<ol class="full-ingredient-list">${p.ingredients.map(name=>`<li>${ingredientEntry(name)}</li>`).join('')}</ol>${functionLegend()}`;
}
function ingredientDetails(p) {
  return `<details class="product-full-ingredients"><summary>전성분 펼쳐보기</summary>${ingredientList(p)}${ingredientSource(p)}</details>`;
}
function ingredientPreview(p, limit=Infinity) {
  const known=functionIngredients(p);
  if(!known.length)return '<small class="no-function-tags">확인된 기능 태그 없음</small>';
  return `<div class="function-ingredient-preview">${known.slice(0,limit).map(ingredientEntry).join('')}${known.length>limit?`<a href="${detailHref(p)}" aria-label="다른 주요 기능성분 더 보기">+${known.length-limit}</a>`:''}</div>`;
}
const detailHref = p => '#product/'+encodeURIComponent(p.id);
function productActions(p, withCompare=true) {
  const f=guest.favorites.some(x=>x.productId===p.id), c=compared.some(id=>catalogGroupId(product(id))===catalogGroupId(p));
  return `<div class="product-actions">${p.db ? '<button class="small-button" disabled>내 루틴에 추가</button><button class="small-button" disabled>관심제품에 추가</button>' : `<button class="small-button" data-routine-choice="${esc(p.id)}">내 루틴에 추가</button><button class="small-button" data-favorite="${esc(p.id)}" aria-pressed="${f}">${f?'관심제품에 추가됨':'관심제품에 추가'}</button>`}${withCompare?`<button class="small-button compare-action" data-compare="${esc(p.id)}" ${c || compared.length>=4?'disabled':''}><span aria-hidden="true" class="stack-icon"></span>${c?'비교 목록에 추가됨':'비교하기 박스에 추가'}</button>`:''}</div>`;
}
function retailerPhotoTile(p, detail=false) {
  if(p.image)return '';
  const link=p.retailerPhotoLink||(detail&&p.photoLink?{...p.photoLink,retailer:'oliveyoung',name:p.photoLinkName??p.name}:null);
  if(!link)return '';
  const label=link.retailer==='naver'?'네이버에서 제품 사진 보기':'올리브영에서 제품 사진 보기';
  const option=link.option?`<small class="retailer-photo-option">${detail?esc(link.name)+' 옵션 확인':'상품 옵션 확인'}</small>`:'';
  return `<a class="product-art retailer-photo-tile" href="${esc(link.url)}" target="_blank" rel="noopener noreferrer"><span class="retailer-photo-note">저작권법에 따라<small>사용 허락이 필요한 사진은 표시하지 않습니다</small></span><span class="retailer-photo-action">${label} <span aria-hidden="true">↗</span></span>${option}</a>`;
}
function searchContext() {
  const profile=guest.skinProfile??blankProfile();
  return {profile,targets:selectedConcernTags(profile),routine:Object.values(saved()).flat().map(productVersion).filter(Boolean)};
}
function resultFacts(p,ctx){
  const tags=matchingConcernTags(p,ctx.targets);
  const routine=searchCardRoutineFacts(p,ctx.routine,catalogGroupId);
  const overlap=routine.same?'현재 루틴에 있는 제품이에요.':routine.count?`현재 루틴과 전성분 ${routine.count}개가 겹쳐요.`:'';
  return `<aside class="fit-note search-card-facts" aria-label="제품 참고 정보">${tags.length?`<strong class="search-fit-badge" data-state="match">내 고민 관련 성분 있음</strong><p>${tags.map(k=>esc(functionPalette[k])).join(' · ')}</p>`:`<strong class="search-fit-badge" data-state="neutral">피부 적합도 미평가</strong>`}${overlap?`<p class="search-routine-fact">${esc(overlap)}</p>`:''}<a class="small-button search-detail-link" href="${detailHref(p)}">상세보기 <span aria-hidden="true">›</span></a></aside>`;
}
function card(p,ctx=searchContext()) {
  p=catalogPresentation(p);
  const externalTile=retailerPhotoTile(p);
  const picture=externalTile?`<div class="result-photo">${externalTile}</div>`:`<a class="result-photo" href="${detailHref(p)}" aria-label="${esc(displayName(p))} 상세보기">${image(p)}</a>`;
  return `<article class="product-card result-card">${picture}<div class="product-info"><small>${esc(p.brand)} · ${esc(p.type)}${p.volume&&!p.catalogSizes?' · '+esc(p.volume):''}</small><h3><a href="${detailHref(p)}">${esc(displayName(p))}</a></h3>${volumeNote(p)}${p.labelVerified ? '<span class="pending">출처 확인 · 비공개</span>' : ''}${photoCredit(p)}${ingredientPreview(p,5)}</div>${resultFacts(p,ctx)}${productActions(p)}</article>`;
}
function productDetail(p) {
  if(!p)return heading('','제품을 찾을 수 없어요','')+'<a href="#products">제품 검색으로 돌아가기</a>';
  p=catalogPresentation(p);
  const photos=[...new Set([p.image,...(p.images||[])].filter(Boolean))];
  const activePhoto=photos[gallerySelection[p.id]??0]||photos[0];
  return `<a class="back-link" href="#products">← 제품 검색·비교</a><section class="panel product-detail"><div class="detail-copy"><small>${esc(p.brand)} · ${esc(p.type)}${p.volume&&!p.catalogSizes?' · '+esc(p.volume):''}</small><h1>${esc(displayName(p))}</h1>${volumeNote(p)}${ingredientDetails(p)}<p class="detail-skin-fit">피부 적합도 보류 · 검증된 평가가 없어요.</p>${productActions(p)}</div><div class="detail-picture">${retailerPhotoTile(p,true)||image({...p,image:activePhoto})}${photoCredit(p)}${photos.length>1?`<div class="photo-strip" aria-label="제품 사진">${photos.map((photo,i)=>`<button type="button" data-product-photo="${i}" aria-label="제품 사진 ${i+1}" aria-pressed="${activePhoto===photo}">${image({...p,image:photo})}</button>`).join('')}</div>`:''}</div></section><section class="panel"><h2>주요 기능성분</h2>${ingredientPreview(p)}</section>`;
}
function routineList(items, label) {
  return items.length ? `<ol class="saved-list">${items.map(i => `<li><strong>${esc(product(i.productId).name)}</strong><span>${esc(i.frequency)}</span></li>`).join('')}</ol>` : `<p class="empty">아직 확정한 ${label} 루틴이 없어요.</p>`;
}
function overlapResults(items) {
  const distinct = [...new Map(items.filter(Boolean).map(p => [p.id, p])).values()];
  if (distinct.length < 2) return '<p>성분 목록을 확인할 수 있는 제품이 두 개 이상 필요해요.</p>';
  const overlaps = ingredientOverlap(distinct);
  if (!overlaps.length) return '<p>정제수를 제외하면 겹치는 성분이 없어요.</p>';
  return '<ul class="saved-list">' + overlaps.map(({name, products}) =>
    `<li>${ingredientEntry(name)}<span>${products.map(esc).join(' · ')}</span></li>`).join('') + '</ul>';
}
const overlapNotice = '<p>정제수는 중복 목록에서 제외했어요. 확인된 별칭은 같은 성분으로 비교합니다. 가상 제품은 일부 예시 성분만 있습니다. 성분이 겹쳐도 과다 사용, 자극 또는 적합성을 뜻하지 않아요.</p>';
const iconPaths = {
  check:'M5 12l4 4L19 6', drop:'M12 2C10 6 4 12 4 16a8 8 0 0 0 16 0c0-4-6-10-8-14zM8 16a4 4 0 0 0 4 4',
  home:'M3 10.5L12 3l9 7.5V21h-6v-6H9v6H3z', analysis:'M5 20V13h3v7zm6 0V4h3v16zm6 0V9h3v11z',
  search:'M21 21l-5-5M18 11a7 7 0 1 1-14 0 7 7 0 0 1 14 0z', ingredients:'M8 3h8m-6 0v7l-5 8a2 2 0 0 0 2 3h10a2 2 0 0 0 2-3l-5-8V3M8 15h8',
  heart:'M20.8 5.6a5.5 5.5 0 0 0-7.8 0l-1 1-1-1a5.5 5.5 0 0 0-7.8 7.8L12 22l8.8-8.6a5.5 5.5 0 0 0 0-7.8z',
  diary:'M5 5h14a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2zm2-2v4m10-4v4M3 10h18m-13 5h2m4 0h2m-8 3h2',
  gear:'M10 2h4l.7 3 2 .9 2.7-1.5 2 3.5-2.2 2v2.2l2.2 2-2 3.5-2.7-1.5-2 .9-.7 3h-4l-.7-3-2-.9-2.7 1.5-2-3.5 2.2-2V10l-2.2-2 2-3.5L7.3 6l2-.9zM15 11a3 3 0 1 1-6 0 3 3 0 0 1 6 0z',
  bell:'M6 9a6 6 0 0 1 12 0v5l2 3H4l2-3zm4 11a2 2 0 0 0 4 0',
  user:'M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0zM4 21a8 8 0 0 1 16 0',
  leaf:'M12 21C5 18 2 12 2 4c7 0 10 4 10 10 0-6 4-10 10-10 0 8-3 14-10 17zm0 0v-7M4 7l6 7m10-7-6 7',
  sun:'M12 3v2m0 14v2M3 12h2m14 0h2M5.5 5.5 7 7m10 10 1.5 1.5m0-13L17 7M7 17l-1.5 1.5M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0z',
  moon:'M19 15A8 8 0 0 1 9 5a9 9 0 1 0 10 10z', spark:'M12 2l2.4 7.6L22 12l-7.6 2.4L12 22l-2.4-7.6L2 12l7.6-2.4z'
};
const glyph=(k)=>`<svg class="sb-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${iconPaths[k]??iconPaths.spark}"/></svg>`;
const artwork=()=>`<svg class="sb-art sb-art-analysis" viewBox="990 0 546 215" preserveAspectRatio="xMaxYMin meet" aria-hidden="true" focusable="false"><image href="${analysisReference}" width="1536" height="1024"/></svg>`;
const routineTitle=(num,label)=>`<span class="card-num" aria-hidden="true">${num}</span> ${label}`;
function routineCard(title, v, controls='', analysis=false) {
  const edit=analysis;
  return `<section class="panel overview ${edit?'overview-edit':''}" id="routine-overview"><div class="split-card-title"><h2>${analysis?routineTitle(1,title):glyph('spark')+' '+title}</h2>${analysis?'':'<a class="small-button" href="#analysis">전체 보기 →</a>'}</div>${v?`<p class="version-label">확정 버전 ${v.version}</p>`:''}${dirty()&&!edit?'<p class="draft-note">수정 중인 내용은 확정한 뒤 여기에 표시됩니다.</p>':''}<div class="routine-halves">${Object.entries(PERIODS).map(([key,label])=>{
    const items=edit?draft[key]:saved()[key];
    return `<section class="routine-half ${key}"><h3>${glyph(key==='morning'?'sun':'moon')} ${label} 루틴 <small>${items.length}개 제품</small></h3>${items.length?`<ol class="routine-thumbs" data-columns="${items.length<=5?items.length:4}" style="--columns:${items.length<=5?items.length:4}">${items.map((i,n)=>{
      const p=productVersion(i)??product(i.productId);
      return `<li ${edit?`class="inline-item" data-inline-period="${key}" data-inline-index="${n}" draggable="true"`:''}>${edit?`<button class="inline-handle" aria-label="${esc(p.name)} 순서 옮기기">⠿</button><button class="inline-product" data-inline-info="${key}:${n}">${image(p)}<span class="routine-name">${esc(p.name)}</span></button><button class="inline-remove" data-inline-remove="${key}:${n}" aria-label="${esc(p.name)} 삭제">×</button><div class="inline-moves"><button class="small-button" data-inline-move="${key}:${n}:-1" aria-label="${esc(p.name)} 앞 순서로" ${n===0?'disabled':''}>←</button><button class="small-button" data-inline-move="${key}:${n}:1" aria-label="${esc(p.name)} 뒤 순서로" ${n===items.length-1?'disabled':''}>→</button></div>`:`<a href="${detailHref(p)}" title="${esc(p.name)}">${image(p)}<span class="routine-order">${n+1}</span><span class="routine-name">${esc(p.name)}</span></a>`}</li>`;
    }).join('')}</ol>`:`<p class="routine-empty">아직 ${edit?'추가한':'확정한'} ${label} 루틴이 없어요.</p>`}${edit?`<label class="sr-only" for="inline-add-${key}">${label} 루틴에 제품 선택</label><div class="add-product"><select id="inline-add-${key}"><option value="">제품 선택</option>${products.filter(p=>!items.some(i=>i.productId===p.id)).map(p=>`<option value="${esc(p.id)}">${esc(p.name)}</option>`).join('')}</select><button class="small-button" data-inline-add="${key}">추가</button></div>`:''}</section>`;
  }).join('')}</div>${controls}</section>`;
}
function shortcut(href,icon,label,desc) {
 return `<a class="panel shortcut" href="#${href}">${glyph(icon)}<div><h3>${label}</h3><p>${desc}</p></div><span aria-hidden="true">›</span></a>`;
}
function home() { return routineAnalysis(true); }
const currentProfileRecord=()=>guest.skinProfileHistory?.at(-1);
function routineAnalysis(onHome=false) {
  const v=guest.versions.at(-1), analyzed=Boolean(v&&analyzedVersionId===v.id), p=guest.skinProfile;
  const profileAssessment=currentProfileRecord()?.result;
  const pending=dirty(), hasRoutine=Boolean(Object.values(saved()).flat().length);
  const controls=`<div class="analysis-actions"><button class="small-button" id="load-favorites">관심제품 불러오기</button><button class="button" id="analyze-routine" ${pending||!v||!hasRoutine?'disabled':''}>분석하기</button></div>
  ${pending?`<div class="inline-save"><p>순서·빈도·삭제 변경을 저장한 뒤 분석할 수 있어요.</p><button id="discard-inline" class="small-button">수정 취소</button><button id="confirm-inline" class="button">변경 저장</button></div>`:''}`;
  const evaluationStatus=pending?'저장 전':analyzed?'중복 확인 완료':'분석 전';
  const evaluationTitle=pending?'변경 사항을 저장해 주세요':analyzed?'겹치는 성분을 확인했어요':'아침·저녁 루틴을 확인해 보세요';
  const evaluationCopy=pending?'저장하면 수정한 루틴으로 분석할 수 있어요.':analyzed?'제품별 피부 적합성이나 사용량을 판정한 결과는 아니에요.':'분석하기를 누르면 현재 루틴에서 겹치는 성분을 볼 수 있어요.';
  return `<div class="dashboard-05" data-design="05">
  <div class="dashboard-05-top">${artwork()}
    <div class="page-heading dashboard-05-heading"><h1>나의 루틴 분석</h1><p>내 피부 프로필과 현재 사용하는 화장품의 조합을 확인해요.</p></div>
    <section class="panel profile-strip"><div><h2>나의 피부 프로필</h2>${p?`<div class="profile-badges"><span>${esc(profileAssessment?profileAssessment.type??'판단 보류':p.type)}</span>${profileAssessment?.hydration?`<span>수분 ${esc(profileAssessment.hydration)}</span>`:''}<span>${profileAssessment?esc(profileAssessment.sensitivity?'민감도 '+profileAssessment.sensitivity:'민감도 판단 보류'):p.sensitive?'민감성':'민감성 미선택'}</span></div><p>주요 피부 고민: ${p.concerns.length?p.concerns.map(esc).join(' · '):'미설정'}</p>`:'<p>아직 피부 프로필을 등록하지 않았어요.</p>'}</div><a class="small-button" href="#mypage">피부 프로필 ${p?'편집':'설정'}</a></section>
  </div>
  ${routineCard('현재 루틴',v,controls,true)}
  <div class="analysis-grid"><section class="panel analysis-card"><div class="dash-card-heading"><h2>${routineTitle(2,'현재 루틴 종합 평가')}</h2><span class="dash-state" data-state="${analyzed&&!pending?'checked':'pending'}">${evaluationStatus}</span></div>
  <div class="analysis-surface"><span class="dash-symbol">${glyph(analyzed&&!pending?'check':'analysis')}</span><div><h3>${evaluationTitle}</h3><p>${evaluationCopy}</p></div></div>
  <dl class="assessment-grid"><div><dt>제품별 적합성</dt><dd>판단 보류</dd></div><div><dt>루틴 구성</dt><dd>판단 보류</dd></div><div><dt>성분 중복</dt><dd>${evaluationStatus}</dd></div></dl>${analyzed&&!pending?`<details open><summary>겹치는 성분 보기</summary>${overlapNotice}${Object.entries(PERIODS).map(([key,label])=>`<h3>${label} 루틴</h3>${overlapResults(saved()[key].map(productVersion))}`).join('')}</details>`:''}</section>
  <section class="panel analysis-card"><div class="dash-card-heading"><h2>${routineTitle(3,'부족한 관리 영역')}</h2><span class="dash-state">판단 보류</span></div><div class="analysis-surface cool"><span class="dash-symbol">${glyph('drop')}</span><div><h3>관리 영역을 판단하기엔 정보가 부족해요</h3><p>검증된 평가 자료가 연결되면 보완할 관리 영역을 보여드려요.</p></div></div><div class="dash-note">${p?.concerns.length?'선택한 피부 고민: '+p.concerns.map(esc).join(' · '):'피부 프로필에서 나의 피부 고민을 선택할 수 있어요.'}</div></section>
  <section class="panel analysis-card wide"><div class="dash-card-heading"><h2>${routineTitle(4,'개선된 루틴 제안')}</h2><span class="dash-state">제안 없음</span></div><div class="dash-suggestion"><div class="analysis-surface"><span class="dash-symbol">${glyph('spark')}</span><div><h3>현재 제안할 수 있는 검증된 루틴이 없어요</h3><p>새 제품을 추가하기 전에 지금 쓰는 제품의 전성분을 비교해 보세요.</p></div></div><a class="button" href="#products">제품 검색·비교 <span aria-hidden="true">›</span></a></div></section></div>
  ${routineHistory()}
  ${onHome?`<div class="mobile-shortcuts">${shortcut('ingredients','ingredients','성분별 상세설명','궁금한 성분을 알아보세요')}${shortcut('journal','diary','피부 변화 기록','피부 변화를 확인해요')}</div>`:''}</div>`;
}
function routineHistory() {
  return `<details class="panel routine-history"><summary>루틴 저장 기록 (${guest.versions.length})</summary>${guest.versions.slice().reverse().map(v => `<section><h3>버전 ${v.version} · ${esc(new Date(v.confirmedAt).toLocaleString('ko-KR'))}</h3>${Object.entries(PERIODS).map(([key,label]) => `<h4>${label}</h4>${routineList(v.items[key],label)}`).join('')}</section>`).join('') || '<p>저장된 루틴이 없어요.</p>'}</details>`;
}
function options(items, chosen) {
  return '<option value="">전체</option>'+items.map(x=>`<option ${x===chosen?'selected':''}>${esc(x)}</option>`).join('');
}
function compareBox() {
  return `<section class="compare-tray" aria-label="비교하기 박스"><div class="tray-heading"><h2><span aria-hidden="true" class="stack-icon"></span> 비교하기</h2><small>${compared.length}/4 제품</small></div><div class="tray-body"><div class="tray-slots">${Array.from({length:4},(_,i)=>{const id=compared[i], p=id&&product(id);return p?`<article class="tray-slot filled"><a href="${detailHref(p)}">${image(p)}<span title="${esc(p.name)}">${esc(p.name)}</span></a><button class="tray-remove" data-compare-remove="${esc(id)}" aria-label="${esc(p.name)} 비교에서 제외">×</button></article>`:'<div class="tray-slot" aria-label="빈 비교 슬롯" aria-hidden="true"></div>';}).join('')}</div><button class="button blue" id="run-compare" ${!compared.length?'disabled':''}>비교하기</button></div></section>`;
}
function compareTable() {
 const ps=compared.map(product).map(catalogPresentation);
 return `<section class="panel comparison-result" id="comparison-result" tabindex="-1"><h2>제품 비교 분석</h2><p>추천 제품 없음 · 검증된 피부 적합성 자료가 아직 없어요.</p><div class="table-scroll" tabindex="0" aria-label="제품 비교표"><table><thead><tr><th scope="col">항목</th>${ps.map(p=>`<th scope="col"><a href="${detailHref(p)}">${image(p)}<span>${esc(displayName(p))}</span></a>${volumeNote(p)}</th>`).join('')}</tr></thead><tbody><tr><th scope="row">브랜드 · 분류</th>${ps.map(p=>`<td>${esc(p.brand)} · ${esc(p.type)}</td>`).join('')}</tr><tr><th scope="row">피부 적합도</th>${ps.map(()=>'<td>보류</td>').join('')}</tr><tr><th scope="row">주요 기능성분</th>${ps.map(p=>`<td>${ingredientPreview(p)}</td>`).join('')}</tr><tr><th scope="row">주의할 점</th>${ps.map(()=>'<td>검증된 주의 정보 없음 · 안전 판정 아님</td>').join('')}</tr><tr><th scope="row">전성분</th>${ps.map(p=>`<td><button type="button" class="small-button" data-compare-ingredients="${esc(p.id)}">전성분 보기</button>${ingredientSource(p)}</td>`).join('')}</tr><tr><th scope="row">제품 추가</th>${ps.map(p=>`<td>${productActions(p,false)}</td>`).join('')}</tr></tbody></table></div><h3>겹치는 성분</h3>${overlapNotice}${overlapResults(ps)}</section>`;
}
function profileSearchBanner(ctx) {
 const {profile,targets}=ctx;
 const selected=profile.type!=='잘 모르겠음'||profile.concerns.length>0||profile.sensitive;
 return `<section class="search-profile-banner"><span class="banner-sparkle" aria-hidden="true">✦</span><div><strong>${selected?'내 피부 프로필로 살펴보기':'내 피부 고민에 맞춰 살펴보기'}</strong><p>${selected?esc([profile.type!=='잘 모르겠음'?profile.type:'',profile.sensitive?'민감성':'',...profile.concerns].filter(Boolean).join(' · ')):'프로필에 고른 고민과 관련된 전성분을 검색 결과에 표시해요.'}</p>${targets.size?'<small>관련 성분은 참고 정보이며, 제품 적합도나 효과를 뜻하지 않아요.</small>':''}</div><a href="#mypage">${selected?'프로필 수정':'프로필 설정'} <span aria-hidden="true">›</span></a></section>`;
}
function productPage() {
 const choices=catalogKind==='remote'?liveCatalog.items:products.filter(p=>catalogKind==='reference'?p.source:!p.source);
 const ko=(a,b)=>a.localeCompare(b,'ko');
 const types=[...new Set(choices.map(p=>p.type))].sort(ko), brands=[...new Set(choices.map(p=>p.brand))].sort(ko);
 const ctx=searchContext();
 const quick=`<div class="search-quick-controls"><div class="search-quick-tabs" role="group" aria-label="빠른 제품 분류">${quickCategories.map(([key,label])=>`<button type="button" data-quick-category="${key}" aria-pressed="${key===quickCategory&&!categoryFilter}">${label}</button>`).join('')}</div><button type="button" id="search-filter-toggle" aria-controls="catalog-filters" aria-expanded="${filtersOpen}" class="small-button">필터</button></div>`;
 return heading('','제품 검색·비교','')+
 `<section class="panel search-panel search-panel-reference"><form id="product-search-form"><label class="product-search-label" for="search">제품 검색</label><div class="product-search-bar"><div class="search-input-shell"><span aria-hidden="true">${glyph('search')}</span><input id="search" class="search" value="${esc(query)}" placeholder="제품명, 브랜드, 성분을 검색하세요"><button id="search-clear" type="button" aria-label="검색어 지우기" ${query?'':'hidden'}>×</button></div><button class="button blue" type="submit">검색</button></div></form>${quick}<div id="catalog-filters" class="catalog-filters" ${filtersOpen?'':'hidden'}><label>분류<select id="filter-type">${options(types,categoryFilter)}</select></label><label>브랜드<select id="filter-brand">${options(brands,brandFilter)}</select></label><label>고민 관련 성분<input id="filter-ingredient" value="${esc(ingredientFilter)}" placeholder="예: 판테놀"></label><label>제외 성분<input id="filter-exclude" value="${esc(excludeFilter)}" placeholder="쉼표로 구분"></label></div>${recentSearches.length?`<div class="recent-line">최근 검색어 ${recentSearches.map(x=>`<button class="small-button" data-recent-search="${esc(x)}">${esc(x)}</button>`).join('')}</div>`:''}</section>
 <div class="product-comparison-layout">${compareBox()}<div class="product-comparison-main">${profileSearchBanner(ctx)}<div class="results-heading search-results-heading"><h2 id="search-result-title">${browseRequested()?'검색 결과':'최근 본 제품'}</h2><div id="search-result-controls" ${browseRequested()?'':'hidden'}><label for="catalog-kind" class="sr-only">제품 목록</label><select id="catalog-kind">${Object.entries({reference:"출처 확인 제품",sample:"가상 체험 제품",remote:"DB 등록 제품"}).map(([key,label])=>`<option value="${key}" ${catalogKind===key?"selected":""}>${label}</option>`).join("")}</select><label for="search-order" class="sr-only">정렬</label><select id="search-order"><option value="accuracy" ${searchOrder==='accuracy'?'selected':''}>정확도순</option><option value="concern" ${ctx.targets.size?'':'disabled'} ${searchOrder==='concern'?'selected':''}>내 고민 관련 성분순</option></select></div></div><div id="results" class="product-grid search-product-grid">${productResults(ctx)}</div></div></div>${compared.length>=2&&comparedResult===compared.join('|')?compareTable():''}`;
}
function filterProducts(items,ctx) {
 const keep=terms(ingredientFilter), skip=terms(excludeFilter);
 const ranked=p=>{
  const input=normalize(query);if(!input)return 0;
  const name=normalize(p.name),brand=normalize(p.brand);
  return name===input?4:name.startsWith(input)?3:name.includes(input)?2:brand.includes(input)?1:0;
 };
 const score=new Map();
 const relevance=p=>{if(!score.has(p.id))score.set(p.id,matchingConcernTags(p,ctx.targets).length);return score.get(p.id);};
 return items.filter(p=>quickCategoryMatches(p,quickCategory)&&(!categoryFilter||p.type===categoryFilter)&&(!brandFilter||p.brand===brandFilter)
 &&keep.every(t=>p.ingredients.some(x=>ingredientMatches(x,t,true)))
 &&skip.every(t=>!p.ingredients.some(x=>ingredientMatches(x,t)))).sort((a,b)=>(searchOrder==='concern'?relevance(b)-relevance(a):0)||ranked(b)-ranked(a));
}
function productResults(ctx=searchContext()) {
  if(!browseRequested()) {
    const recent=recentProducts.map(product).filter(Boolean);
    return (recent.length?recent.map(p=>card(p,ctx)).join(''):'<p class="search-empty-recent">아직 최근 본 제품이 없어요. 검색한 제품을 열면 여기에 다시 나타나요.</p>')+'<button id="browse-all-products" class="small-button search-browse-all" type="button">전체 제품 보기</button>';
  }
  if (catalogKind === 'remote') {
    if (liveCatalog.status === 'unconfigured') return '<p>현재 작업본에는 DB 접속 설정이 없습니다.</p>';
    const results=liveCatalog.items.filter(compileProductQuery(query));
    const cards=filterProducts(results,ctx).map(p=>card(p,ctx)).join('');
    const note=liveCatalog.status === 'loading' ? '<p role="status">DB의 제품을 확인하고 있어요.</p>' :
      liveCatalog.status === 'error' ? '<p role="alert">DB 목록을 불러오지 못했어요.</p><button id="catalog-remote" class="button">다시 시도</button>' :
      liveCatalog.status === 'idle' ? '<button id="catalog-remote" class="button">DB 제품 불러오기</button>' :
      liveCatalog.hasMore ? '<button id="catalog-remote" class="button">DB 제품 20개 더 불러오기</button>' : '';
    return cards + (!cards && liveCatalog.status==='ready' ? '<p>현재 표시할 수 있는 DB 제품이 없어요. 미공개 초안은 제외됩니다.</p>' : '') + note;
  }
  const results = filterProducts(searchProducts(query,catalogKind),ctx);
  return (results.length?`<p class="catalog-result-count" aria-live="polite">${query.trim()?'<span>‘'+esc(query.trim())+'’ 검색 결과 · </span>':''}${results.length.toLocaleString('ko-KR')}개 제품</p>`:'') + results.slice(0,resultLimit).map(p=>card(p,ctx)).join('') +
    (results.length > resultLimit ? '<button id="catalog-more" class="button">20개 더 보기</button>' : '') ||
    '<p class="empty">검색 결과가 없어요.</p>';
}
function bindCatalogResults() {
  const browse=app.querySelector('#browse-all-products');
  if(browse)browse.onclick=()=>{browseAll=true;resultLimit=20;updateCatalogResults();app.querySelector('#search')?.focus();};

  const remote=app.querySelector('#catalog-remote');
  if(remote) remote.onclick=async()=>{
    liveCatalog.status='loading'; updateCatalogResults();
    try {
      const page=await readCatalogPage(import.meta.env,{offset:liveCatalog.offset,signal:AbortSignal.timeout(8000)});
      const byId=new Map(liveCatalog.items.map(p=>[p.id,p]));
      for(const p of page.items) if(!byId.has(p.id)) byId.set(p.id,p);
      liveCatalog={...page,items:[...byId.values()],offset:liveCatalog.offset+20};
    } catch { liveCatalog.status='error'; }
    if(currentPage==='products' && catalogKind==='remote') updateCatalogResults();
  };
  const more = app.querySelector('#catalog-more');
  if(more) more.onclick=()=>{ resultLimit+=20; updateCatalogResults(); };
}
function updateCatalogResults() {
  const target=app.querySelector('#results');if(!target)return;
  target.innerHTML=productResults();
  app.querySelector('#search-result-title').textContent=browseRequested()?'검색 결과':'최근 본 제품';
  app.querySelector('#search-result-controls').hidden=!browseRequested();
  app.querySelector('#search-clear').hidden=!query;
  app.querySelectorAll('[data-quick-category]').forEach(b=>b.setAttribute('aria-pressed',String(!categoryFilter&&quickCategory===b.dataset.quickCategory)));
  bindCards(); bindCatalogResults();
}
function skinProfilePanel() {
 const p=guest.skinProfile??blankProfile(), last=currentProfileRecord();
 return `<section class="panel skin-profile-panel"><h2>피부 프로필</h2><p>직접 선택하거나 14문항 상세 설문을 다시 할 수 있어요. 의료 진단이 아니며 이 브라우저에만 저장됩니다.</p>
 ${last?.result?`<h3>최근 상세 설문 결과</h3>${surveySummary(last.result,last.profile.concerns)}`:''}
 <a class="button" id="start-skin-survey" href="#survey">${last?.result?'상세 설문 다시 하기':'상세 설문 시작'}</a>
 <details class="profile-quick" ${last?.result?'':'open'}><summary>피부 타입 직접 선택</summary>
 <form id="skin-profile"><label for="skin-type">피부 타입</label><select id="skin-type" name="skinType">${skinTypes.map(x=>`<option ${p.type===x?'selected':''}>${esc(x)}</option>`).join('')}</select>
 <label><input type="checkbox" name="sensitive" ${p.sensitive?'checked':''}> 민감성도 함께 선택</label>
 <fieldset><legend>관심 있는 피부 고민</legend>${skinConcerns.map(x=>`<label><input type="checkbox" name="concern" value="${esc(x)}" ${p.concerns.includes(x)?'checked':''}> ${esc(x)}</label>`).join('')}</fieldset>
 <button class="button" type="submit">직접 선택 저장</button></form></details>
 ${guest.skinProfileHistory?.length?`<details class="profile-quick"><summary>피부 프로필 저장 기록 (${guest.skinProfileHistory.length})</summary><ol>${guest.skinProfileHistory.slice().reverse().map(r=>`<li>${esc(new Date(r.completedAt).toLocaleString('ko-KR'))} · ${r.mode==='survey'?'상세 설문':'직접 선택'} · ${esc(r.result?r.result.type??'판단 보류':r.profile.type)}</li>`).join('')}</ol></details>`:''}</section>`;
}
const newSurveyDraft=()=>({step:0,answers:{},concerns:[]});
let surveyDraft=newSurveyDraft();
function surveySummary(result,concerns) {
 return `<dl class="survey-result">
 <div><dt>피부 타입</dt><dd>${esc(result.type??'판단 보류')}</dd></div>
 <div><dt>기본 타입</dt><dd>${esc(result.baseType??'판단 보류')}</dd></div>
 <div><dt>수분 상태</dt><dd>${esc(result.hydration??'판단 보류')}${Number.isInteger(result.hydrationScore)?` <small>(${result.hydrationScore}/10)</small>`:''}</dd></div>
 <div><dt>민감도</dt><dd>${esc(result.sensitivity??'판단 보류')}${Number.isInteger(result.sensitivityScore)?` <small>(${result.sensitivityScore}/8)</small>`:''}</dd></div>
 <div><dt>향료 반응</dt><dd>${esc(result.fragrance??'미응답')}</dd></div></dl>
 <p>피부 고민: ${rankedConcerns(concerns).map(({name,rank})=>esc(name+(rank?` (${rank}순위)`:''))).join(' · ')||'미선택'}</p>`;
}
function surveyPage() {
 const {step,answers,concerns}=surveyDraft;
 const group=surveySections[step];
 const body=group?`<p>${esc(group.intro??'가장 가까운 답 하나를 골라 주세요. 답하지 않은 문항은 0점으로 계산하지 않아요.')}</p>${group.questions.map(([id,prompt,rows])=>`<fieldset class="survey-question"><legend>${esc(prompt)}</legend>
 ${rows.map(({id:answer,label})=>`<label><input type="radio" name="${id}" value="${answer}" ${answers[id]===answer?'checked':''}> ${esc(label)}</label>`).join('')}
 ${answers[id]?`<button type="button" class="survey-unanswer" data-unanswer="${id}">응답 지우기</button>`:''}</fieldset>`).join('')}`:step===3?`
 <p class="survey-instructions">가장 신경 쓰이는 피부 고민부터 순서대로 선택해 주세요. 나중에 변경할 수 있어요.</p>
 <div class="survey-concerns">${skinConcerns.map(c=>`<button class="small-button" type="button" data-concern-toggle="${esc(c)}" aria-pressed="${concerns.includes(c)}">${esc(c)}</button>`).join('')}</div>
 <h3>선택한 피부 고민 우선순위</h3>
 ${concerns.length?`<ol class="survey-rank">${rankedConcerns(concerns).map(({name,rank},i)=>`<li><span>${rank?rank+'순위 · ':'순위 없음 · '}${esc(name)}</span><button class="small-button" type="button" data-rank="${i}:-1" aria-label="${esc(name)} 위로" ${i===0?'disabled':''}>↑</button><button class="small-button" type="button" data-rank="${i}:1" aria-label="${esc(name)} 아래로" ${i===concerns.length-1?'disabled':''}>↓</button></li>`).join('')}</ol>`:'<p>아직 고른 고민이 없어요.</p>'}`:surveySummary(assessSurvey(answers),concerns)+'<p>이 결과는 자가 응답에 따른 피부 관리 참고용이며 알레르기나 피부질환 진단이 아니에요. 저장하면 이 브라우저에 새 프로필 버전으로 남습니다.</p>';
 return heading('','피부 프로필 상세 설문','유분 4문항, 수분 5문항, 민감도·향료 반응 5문항에 답한 뒤 피부 고민을 고르세요.')+`<section class="panel survey-panel"><div class="survey-top"><h2 id="survey-step" tabindex="-1">${step<4?`${step+1}/4 · ${group?.title??'피부 고민'}`:'설문 결과 확인'}</h2><a href="#mypage" class="small-button">프로필로 돌아가기</a></div>
 <form id="survey-form">${body}<div class="survey-actions">${step>0?'<button type="button" id="survey-back" class="small-button">이전</button>':''}<button class="button" type="submit">${step===4?'이 결과 저장':step===3?'결과 확인':'다음'}</button></div></form></section>`;
}
function storeProfileVersion(payload) {
 const revision=surveyProfileVersion({...payload,id:crypto.randomUUID(),completedAt:new Date().toISOString()});
 if(!persist({...guest,skinProfile:revision.profile,skinProfileHistory:[...(guest.skinProfileHistory??[]),revision]}))return false;
 analyzedVersionId=null; // A changed profile must not inherit the current analysis indicator.
 return true;
}
function bindSurvey() {
 const start=app.querySelector('#start-skin-survey');if(start)start.onclick=()=>{surveyDraft=newSurveyDraft();};
 const f=app.querySelector('#survey-form');if(!f)return;
 const repaint=(selector='#survey-step')=>{const top=window.scrollY;render();window.scrollTo(0,top);app.querySelector(selector)?.focus({preventScroll:true});};
 f.onchange=e=>{const t=e.target;if(t.type==='radio'){surveyDraft.answers[t.name]=t.value;repaint(`input[name="${t.name}"][value="${t.value}"]`);}};
 f.querySelectorAll('[data-unanswer]').forEach(btn=>btn.onclick=()=>{delete surveyDraft.answers[btn.dataset.unanswer];repaint(`input[name="${btn.dataset.unanswer}"]`);});
 f.querySelectorAll('[data-concern-toggle]').forEach(btn=>btn.onclick=()=>{
  const x=btn.dataset.concernToggle,c=surveyDraft.concerns;
  surveyDraft.concerns=c.includes(x)?c.filter(v=>v!==x):[...c,x];
  repaint(`[data-concern-toggle="${CSS.escape(x)}"]`);
 });
 f.querySelectorAll('[data-rank]').forEach(btn=>btn.onclick=()=>{
  const [i,d]=btn.dataset.rank.split(':').map(Number), to=i+d,c=surveyDraft.concerns;
  if(to<0||to>=c.length)return;
  [c[i],c[to]]=[c[to],c[i]];repaint(`[data-rank="${to}:${d}"]:not(:disabled)`);
 });
 const back=f.querySelector('#survey-back');if(back)back.onclick=()=>{surveyDraft.step--;repaint();scrollTo(0,0);};
 f.onsubmit=e=>{e.preventDefault();
   if(surveyDraft.step<4){surveyDraft.step++;repaint();scrollTo(0,0);return;}
   if(!Object.keys(surveyDraft.answers).length&&!surveyDraft.concerns.length){message='응답이나 피부 고민을 하나 이상 선택해 주세요.';repaint();scrollTo(0,0);return;}
   if(storeProfileVersion({mode:'survey',answers:surveyDraft.answers,concerns:surveyDraft.concerns})){surveyDraft=newSurveyDraft();location.hash='mypage';}
   else repaint();
 };
}
let indexedIngredientGroups;
function ingredientResults() {
  const q=ingredientIdentityKey(ingredientQuery);
  if(!q&&products.length>500)return '<p>성분 이름을 입력하면 기능과 연구 근거를 볼 수 있어요. 확인된 한글명과 영문명은 같은 성분으로 검색됩니다.</p>';
  const exact=knownIngredient(ingredientQuery);
  indexedIngredientGroups??=collectIngredientGroups(products);
  const hits=indexedIngredientGroups.filter(g=>exact?g.canonical.id===exact.id:g.search.some(n=>n.includes(q)))
    .sort((a,b)=>(b.canonical.verified-a.canonical.verified)||a.name.localeCompare(b.name,'ko')).slice(0,80);
  if(!hits.length&&exact)hits.push({canonical:exact,name:exact.name,variants:new Map(),products:new Map()});
  return hits.map(({canonical,name})=>{
    const aliasNames=canonical.aliases.length?`<p class="ingredient-aliases">같은 성분 이름: ${canonical.aliases.map(esc).join(' · ')}</p>`:'';
    return `<details class="ingredient" data-ingredient-id="${esc(canonical.id)}" ${exact?'open':''}><summary>${esc(name)}${!canonical.verified?'<small class="ingredient-review">별칭 미확인</small>':''}</summary><div class="ingredient-function-detail"><h2 class="sr-only">${esc(name)}</h2>${aliasNames}${ingredientReference(name,true)}</div></details>`;
  }).join('')||'<p>검색한 이름과 일치하는 성분이 없어요.</p><button class="small-button" disabled>성분 등록 요청 · 준비 중</button>';
}
function favoritesPage() {
  return heading('MY SKINCARE SPACE','마이페이지 · 관심제품','관심제품을 추가하거나 지워도 확정 루틴과 편집 중인 루틴은 바뀌지 않습니다.') + `<section class="panel" id="member-panel" aria-label="내 계정과 루틴 저장"></section><div class="notice">관심제품과 피부 프로필은 이 브라우저에만 저장됩니다.</div>${skinProfilePanel()}<h2>관심제품 (${guest.favorites.length})</h2>${guest.favorites.map(f => `<section class="panel">${card(product(f.productId))}<form data-memo="${f.productId}"><label for="memo-${f.productId}">개인 메모</label><textarea id="memo-${f.productId}" name="memo" maxlength="500">${esc(f.memo)}</textarea><button class="small-button">메모 저장</button></form></section>`).join('') || '<p class="empty">제품 검색에서 관심제품을 추가해 보세요.</p>'}<a class="button" href="#routine">루틴 편집하기</a>`;
}
function readEntries() { try { const data=JSON.parse(localStorage.getItem('skin-diary') || '[]'); return Array.isArray(data) ? data.filter(e=>e&&typeof e.date==='string'&&typeof e.condition==='string'&&typeof e.memo==='string') : []; } catch { return []; } }
function entries() { return readEntries().map((e,i) => `<article class="entry"><div><small>${esc(e.date)}</small><h3>${esc(e.condition)}</h3><p>${esc(e.memo)}</p>${e.concern?`<p>관련 고민: ${esc(e.concern)}</p>`:''}</div><button class="small-button" data-delete="${i}">삭제</button></article>`).join('') || '<p class="empty">아직 기록이 없어요.</p>'; }
function journal() { return heading('SKIN DIARY','피부 변화 기록','기존 기록은 그대로 유지됩니다. 사진과 계정 동기화는 아직 제공하지 않습니다.') + `<form id="diary" class="panel"><label for="date">기록 날짜</label><input id="date" name="date" type="date" required value="${new Date().toLocaleDateString('en-CA')}"><label for="condition">피부 변화 상태</label><select id="condition" name="condition"><option>좋아짐</option><option>비슷함</option><option>나빠짐</option></select><label for="record-concern">관련 피부 고민</label><input id="record-concern" name="concern" maxlength="100"><label for="memo">오늘의 메모</label><textarea id="memo" name="memo" maxlength="500"></textarea><button class="button" type="submit">기록 저장하기</button></form><div id="entries">${entries()}</div>`; }
function content(page) {
  switch(page) {
    case 'home': return home(); case 'analysis': return routineAnalysis(); case 'survey': return surveyPage();
    case 'product': return productDetail(product(activeProduct));
    case 'notices': return heading('','공지사항','현재 게시된 공지사항이 없어요.');
    case 'support': return heading('','설정/고객센터','이 미리보기에서는 회원 설정과 1:1 문의를 아직 사용할 수 없어요.')+'<a href="#mypage">피부 프로필과 관심제품 보기</a>'; case 'products': return productPage(); case 'mypage': return favoritesPage(); case 'journal': return journal();
    case 'ingredients': return heading('','성분별 상세설명','성분 이름을 검색해 어떤 기능으로 쓰이는지와 연구 근거를 확인할 수 있어요.') + `<label for="ingredient-search">성분 이름</label><input id="ingredient-search" class="search" value="${esc(ingredientQuery)}"><section id="ingredient-results" aria-live="polite">${ingredientResults()}</section>`;
    case 'concerns': {
      const concerns=guest.skinProfile?.concerns??[];
      return heading('CARE FOR YOUR SKIN','피부 고민별 추천','선택한 고민과 근거가 검증된 제품을 연결하는 화면입니다.') + `<section class="panel"><h2>내 피부 고민</h2><p>${concerns.length? concerns.map(esc).join(' · '):'아직 선택한 고민이 없어요.'}</p><a href="#mypage">피부 프로필 편집</a><h3>현재 추천할 수 있는 검증 제품이 없어요</h3><p>제조사 성분 표시는 제품의 피부 적합성을 뜻하지 않으며, 확인되지 않은 효능이나 제품 조합은 추천하지 않습니다.</p></section>`;
    }
    default: return heading('PAGE NOT FOUND','페이지를 찾을 수 없어요','메뉴에서 화면을 선택해 주세요.');
  }
}
let activeProduct='';
const navIcons = ['home','analysis','search','ingredients','heart','diary','user','gear'];
function render() {
  const [route,pid]=location.hash.slice(1).split('/');
  currentPage=route==='routine'?'analysis':route||'home';
  if(route==='routine')history.replaceState(history.state,'','#analysis');
  activeProduct=pid?pid:'';try{activeProduct=decodeURIComponent(activeProduct);}catch{}
  if(currentPage==='product'&&product(activeProduct)) {
    recentProducts=rememberProduct(recentProducts,activeProduct);
    if(productById.has(activeProduct))try{localStorage.setItem(recentProductsKey,JSON.stringify(recentProducts.filter(id=>productById.has(id))));}catch{/* history is optional */}
  }
  const active=currentPage==='product'?'products':currentPage==='survey'?'mypage':currentPage;
  const shortcuts=[['home','홈','home'],['analysis','분석','analysis'],['products','검색','search'],['concerns','추천','heart'],['support','설정','gear']];
  const brand=`<a class="sb-brand" href="#home"><img class="sb-brand-mark" data-logo-variant="1B-2" src="${skinBalanceLogo}" alt="" width="38" height="38"><strong>스킨밸런스</strong><small>내게 맞는 화장품 조합 찾기</small></a>`;
  const toolbar=`<div class="sb-toolbar"><div class="mobile-brand">${brand}</div><div class="top-links"><a href="#notices" aria-label="공지사항" title="공지사항">${glyph('bell')}<span>공지사항</span></a><a href="#mypage" aria-label="마이페이지" title="마이페이지">${glyph('user')}<span>마이페이지</span></a></div></div>`;
  app.innerHTML=`<div class="site-shell skinbalance-shell ${['home','analysis'].includes(active)?'dashboard-shell-05':''}"><aside class="sb-sidebar">${brand}<nav class="site-nav" aria-label="주 메뉴">${nav.map(([id,label],i)=>`<a href="#${id}" ${active===id?'aria-current="page"':''}>${glyph(navIcons[i])}${label}${id==='journal'?'<small>(선택)</small>':''}</a>`).join('')}</nav><div class="sidebar-tip">${glyph('leaf')}<p>나에게 맞는 스킨케어,<br>오늘의 루틴부터.</p><a class="button" href="#analysis">루틴 분석하기 ›</a></div></aside><main id="main" data-page="${esc(active)}">${toolbar}<p id="status" role="status">${esc(message)}</p>${storageNotice?`<p class="notice" role="alert">${esc(storageNotice)}</p>`:''}${content(currentPage)}<dialog id="quick-dialog" aria-labelledby="quick-title"></dialog><footer><a class="footer-brand" href="#home">스킨밸런스</a><p>비공개 미리보기 · 확인되지 않은 효능이나 피부 적합성을 표시하지 않습니다.</p><details class="connection-fold"><summary>데이터 연결 상태</summary><aside id="connection-panel" aria-label="데이터 연결 상태"></aside></details></footer></main></div><nav class="mobile-dock" aria-label="하단 메뉴">${shortcuts.map(([id,label,k])=>`<a href="#${id}" ${active===id?'aria-current="page"':''}>${glyph(k)}<span>${label}</span></a>`).join('')}</nav>`;
  unmountConnectionPanel?.();
  unmountConnectionPanel = mountConnectionPanel(app.querySelector('#connection-panel'), connection);
  memberPanel.mount(app.querySelector('#member-panel'));
  bind();
}
function dialog(body, note="") {
 const box=app.querySelector('#quick-dialog');
 const footer='<form method="dialog"><button class="small-button" aria-label="팝업 닫기">닫기</button></form>';
 box.innerHTML=body+(note?`<div class="ingredient-popup-footer">${footer}<p class="ingredient-popup-note">${esc(note)}</p></div>`:footer);
 if(!box.open)box.showModal();
 box.querySelector('form button')?.focus({preventScroll:true});
}
function bind() {
  bindInlineRoutine();
  app.querySelectorAll('[data-product-photo]').forEach(b=>b.onclick=()=>{gallerySelection[activeProduct]=Number(b.dataset.productPhoto);render();app.querySelector(`[data-product-photo="${b.dataset.productPhoto}"]`)?.focus();});

  const ing=app.querySelector('#ingredient-search'); if(ing) ing.oninput=()=>{ingredientQuery=ing.value;app.querySelector('#ingredient-results').innerHTML=ingredientResults();};
  bindSurvey();
  const pf=app.querySelector('#skin-profile'); if(pf)pf.onsubmit=e=>{
    e.preventDefault();const f=new FormData(pf);
    const selected=f.getAll('concern'),prior=guest.skinProfile?.concerns??[];
    const concerns=[...prior.filter(c=>selected.includes(c)),...selected.filter(c=>!prior.includes(c))];
    if(storeProfileVersion({mode:'selection',selection:{type:f.get('skinType'),sensitive:f.has('sensitive'),concerns}}))message='피부 프로필을 저장했어요.';
    render();
  };

  const analyze=app.querySelector('#analyze-routine'); if(analyze) analyze.onclick=()=>{const target=guest.versions.at(-1)?.id;analyze.disabled=true;analyze.setAttribute('aria-busy','true');analyze.innerHTML='<span class="spinner" aria-hidden="true"></span> 분석 중';requestAnimationFrame(()=>requestAnimationFrame(()=>{if(['home','analysis'].includes(currentPage)&&target===guest.versions.at(-1)?.id){analyzedVersionId=target;render();app.querySelector('#analyze-routine')?.focus();}}));};
  const input=app.querySelector('#search'); if(input) input.oninput=()=>{query=input.value;browseAll=false;resultLimit=20;updateCatalogResults();};
  const formSearch=app.querySelector('#product-search-form');if(formSearch)formSearch.onsubmit=e=>{e.preventDefault();if(query.trim())recentSearches=[query.trim(),...recentSearches.filter(x=>x!==query.trim())].slice(0,4);render();app.querySelector('#search')?.focus();};
  const clear=app.querySelector('#search-clear');if(clear)clear.onclick=()=>{query='';browseAll=false;resultLimit=20;input.value='';updateCatalogResults();input.focus();};
  const filterToggle=app.querySelector('#search-filter-toggle');if(filterToggle)filterToggle.onclick=()=>{filtersOpen=!filtersOpen;filterToggle.setAttribute('aria-expanded',String(filtersOpen));app.querySelector('#catalog-filters').hidden=!filtersOpen;};
  const order=app.querySelector('#search-order');if(order)order.onchange=()=>{searchOrder=order.value;resultLimit=20;updateCatalogResults();};
  app.querySelectorAll('[data-quick-category]').forEach(b=>b.onclick=()=>{quickCategory=b.dataset.quickCategory;categoryFilter='';app.querySelector('#filter-type').value='';resultLimit=20;updateCatalogResults();});
  const kind=app.querySelector('#catalog-kind'); if(kind) kind.onchange=()=>{catalogKind=kind.value;browseAll=true;resultLimit=20;quickCategory='';categoryFilter='';brandFilter='';render();app.querySelector('#catalog-kind')?.focus();};
  for(const [id,update] of [['filter-type',v=>{categoryFilter=v;quickCategory='';}],['filter-brand',v=>brandFilter=v],['filter-ingredient',v=>ingredientFilter=v],['filter-exclude',v=>excludeFilter=v]]){const el=app.querySelector('#'+id);if(el) el.oninput=()=>{update(el.value);resultLimit=20;updateCatalogResults();};}
  app.querySelectorAll('[data-recent-search]').forEach(b=>b.onclick=()=>{query=b.dataset.recentSearch;resultLimit=20;render();app.querySelector('#search')?.focus();});
  const run=app.querySelector('#run-compare');if(run)run.onclick=()=>{if(compared.length<2){dialog('<h2 id="quick-title">제품을 하나 더 골라주세요</h2><p>두 제품 이상부터 비교할 수 있어요.</p>');return;}comparedResult=compared.join('|');render();app.querySelector('#comparison-result')?.focus();};
  app.querySelectorAll('[data-compare-remove]').forEach(b=>b.onclick=()=>{compared=toggleComparison(compared,b.dataset.compareRemove);comparedResult='';message='비교 박스에서 제거했어요.';render();app.querySelector('#run-compare')?.focus();});
  bindCatalogResults();
  bindCards();
  app.querySelectorAll('[data-memo]').forEach(f=>f.onsubmit=e=>{e.preventDefault();const memo=new FormData(f).get('memo');if(persist({...guest,favorites:guest.favorites.map(x=>x.productId===f.dataset.memo?{...x,memo}:x)}))message='관심제품 메모를 저장했습니다.';render();});
  const form=app.querySelector('#diary');if(form)form.onsubmit=e=>{e.preventDefault();try{localStorage.setItem('skin-diary',JSON.stringify([Object.fromEntries(new FormData(form)),...readEntries()]));message='기록을 저장했습니다.';}catch{message='기록을 저장하지 못했습니다.';}render();};
  app.querySelectorAll('[data-delete]').forEach(b=>b.onclick=()=>{try{const data=readEntries();data.splice(Number(b.dataset.delete),1);localStorage.setItem('skin-diary',JSON.stringify(data));message='기록을 삭제했습니다.';}catch{message='기록을 삭제하지 못했습니다.';}render();});
}
function addToSavedRoutine(p,target) {
  if(!p||p.db||!Object.hasOwn(PERIODS,target))return false;
  const plan=planImmediateAddition(guest.versions,draft,target,p.id,p.versionId);
  if(!plan){message='이미 해당 시간대 루틴에 있어요.';return false;}
  if(!persist({...guest,versions:plan.versions})){
    message='루틴에 추가하지 못했어요. 이 브라우저의 저장 설정을 확인해 주세요.';return false;
  }
  draft=plan.draft;
  message=`${PERIODS[target]} 루틴에 바로 저장했어요.${dirty()?' 다른 편집 내용은 아직 저장하지 않았어요.':''}`;
  return true;
}
function ingredientReference(name, detailed=false, popup=false) {
  const info=ingredientFunction(name);
  if(!info)return '<p>이 성분의 기능 설명은 검증 자료를 확인한 뒤 제공할 예정이에요.</p>';
  return `${functionTags(name)}<p${popup?' class="ingredient-popup-explanation"':''}>${esc(info.note)}</p>${popup?'':'<p>성분 수준의 참고 정보이며 제품 효능을 입증하지 않아요.</p>'}${detailed?`<ul class="ingredient-references">${info.references.map(id=>`<li><a href="https://pubmed.ncbi.nlm.nih.gov/${id}/" target="_blank" rel="noopener noreferrer">연구 자료 (PubMed ${id})</a></li>`).join('')}</ul>`:''}`;
}
function showComparisonIngredients(p, first=null) {
  if(!p)return;
  dialog(`<div class="full-ingredients-heading"><h2 id="quick-title">${esc(p.name)} 전성분</h2><form method="dialog"><button class="full-ingredients-close" type="submit" aria-label="전성분 창 닫기"><span aria-hidden="true">×</span></button></form></div>${ingredientList(p)}${ingredientSource(p)}`);
  bindIngredientControls(app.querySelector('#quick-dialog'),p);
  if(first)[...app.querySelectorAll('#quick-dialog [data-ingredient]')].find(b=>b.dataset.ingredient===first)?.focus();
}
function bindIngredientControls(scope, compareProduct=null) {
  scope.querySelectorAll('[data-ingredient]').forEach(b=>b.onclick=()=>{
    const raw=b.dataset.ingredient;
    const selected=resolveIngredient(raw).name;
    ingredientQuery=selected;
    dialog(`<h2 id="quick-title">${esc(selected)}</h2>${raw!==selected?`<p>제품 원문: ${esc(raw)}</p>`:''}${ingredientReference(selected,false,true)}<a class="back-link" href="#ingredients">성분 상세페이지에서 자세히 볼 수 있습니다 →</a>${compareProduct?'<button type="button" class="small-button" id="back-to-full-ingredients">전성분으로 돌아가기</button>':''}`,ingredientFunction(selected)?'성분 수준의 참고 정보이며 제품 효능을 입증하지 않아요.':'');
    const back=app.querySelector('#back-to-full-ingredients');
    if(back)back.onclick=()=>showComparisonIngredients(compareProduct,selected);
  });
}
function bindCards() {
  bindIngredientControls(app);
  app.querySelectorAll('[data-compare-ingredients]').forEach(b=>b.onclick=()=>showComparisonIngredients(product(b.dataset.compareIngredients)));
  app.querySelectorAll('[data-routine-choice]').forEach(b=>b.onclick=()=>{
    const p=product(b.dataset.routineChoice);if(!p||p.db)return;
    dialog(`<h2 id="quick-title">내 루틴에 추가</h2><p>${esc(p.name)}</p><div class="dialog-options">${Object.entries(PERIODS).map(([key,label])=>`<button class="button" data-into-routine="${esc(p.id)}" data-routine-period="${key}" ${saved()[key].some(x=>x.productId===p.id)?'disabled':''}>${label}에 추가</button>`).join('')}</div>`);bindCards();
  });
  app.querySelectorAll('[data-into-routine]').forEach(b=>b.onclick=()=>{
    const p=product(b.dataset.intoRoutine), target=b.dataset.routinePeriod;
    if(!p||!Object.hasOwn(PERIODS,target))return;
    addToSavedRoutine(p,target);
    const y=window.scrollY;
    render();window.scrollTo(0,y);
    const returnTo=[...app.querySelectorAll('[data-routine-choice]')].find(x=>x.dataset.routineChoice===p.id)
      ?? app.querySelector('#load-favorites');
    returnTo?.focus({preventScroll:true});
  });

  app.querySelectorAll('[data-compare]').forEach(b=>b.onclick=()=>{if(compared.some(id=>catalogGroupId(product(id))===catalogGroupId(product(b.dataset.compare)))||compared.length>=4)return;compared=toggleComparison(compared,b.dataset.compare);comparedResult='';message='비교하기 박스에 추가했어요.';const y=window.scrollY;render();window.scrollTo(0,y);});
  app.querySelectorAll('[data-favorite]').forEach(b=>b.onclick=()=>{const id=b.dataset.favorite,exists=guest.favorites.some(f=>f.productId===id);if(persist({...guest,favorites:exists?guest.favorites.filter(f=>f.productId!==id):[...guest.favorites,{productId:id,memo:'',createdAt:new Date().toISOString()}]}))message=exists?'관심제품에서 제거했습니다. 루틴은 유지됩니다.':'관심제품에 추가했습니다. 루틴은 유지됩니다.';render();});
}
function bindInlineRoutine() {
  const focus = q => app.querySelector(q)?.focus({preventScroll:true});
  const refresh = q => {const y=window.scrollY;render();window.scrollTo(0,y);if(q)focus(q);};
  const save=app.querySelector('#confirm-inline');
  if(save)save.onclick=()=>{
    if(!dirty())return;
    if(persist({...guest,versions:confirmVersion(guest.versions,draft)})){
      draft=clone(saved());
      message=`아침·저녁 루틴을 버전 ${guest.versions.at(-1).version}으로 확정했어요.`;
    }
    refresh(dirty()?'#confirm-inline':'#analyze-routine');
  };
  const discard=app.querySelector('#discard-inline');
  if(discard)discard.onclick=()=>{draft=clone(saved());message='마지막으로 확정한 루틴으로 돌아왔어요.';refresh('#inline-add-morning');};
  const parse=x=>x.split(':');
  const reorder=(k,from,to)=>{
    if(from===to)return;
    draft=moveItem(draft,k,from,to);
    message='순서를 변경했어요. 변경 저장을 눌러 반영하세요.';
    refresh(`[data-inline-info="${k}:${to}"]`);
  };
  app.querySelectorAll('[data-inline-move]').forEach(b=>b.onclick=()=>{const [k,n,d]=parse(b.dataset.inlineMove);reorder(k,Number(n),Number(n)+Number(d));});
  app.querySelectorAll('[data-inline-remove]').forEach(b=>b.onclick=()=>{const [k,n]=parse(b.dataset.inlineRemove);draft[k].splice(Number(n),1);message='목록에서 제거했어요. 변경을 저장하면 반영됩니다.';refresh('#inline-add-'+k);});
  app.querySelectorAll('[data-inline-add]').forEach(b=>b.onclick=()=>{
    const k=b.dataset.inlineAdd,id=app.querySelector('#inline-add-'+k).value,p=product(id);
    if(!p||p.db)return;addToSavedRoutine(p,k);refresh('#inline-add-'+k);
  });
  app.querySelectorAll('[data-inline-info]').forEach(b=>b.onclick=()=>{
    const [k,n]=parse(b.dataset.inlineInfo),i=draft[k][Number(n)],p=product(i.productId);
    dialog(`<h2 id="quick-title">${esc(p.name)}</h2><p>${esc(p.brand)} · ${esc(p.type)}</p><label class="frequency-label">사용 빈도<select id="inline-frequency">${FREQUENCIES.map(f=>`<option ${f===i.frequency?'selected':''}>${f}</option>`).join('')}</select></label><p><a class="back-link" href="${detailHref(p)}">제품 상세보기</a></p>`);
    app.querySelector('#inline-frequency').onchange=e=>{i.frequency=e.target.value;message='사용 빈도를 변경했어요.';refresh(`[data-inline-info="${k}:${n}"]`);};
  });
  const favorites=app.querySelector('#load-favorites');
  if(favorites)favorites.onclick=()=>{
    const list=guest.favorites.map(f=>product(f.productId)).filter(Boolean);
    dialog('<h2 id="quick-title">관심제품 불러오기</h2>'+(list.length?list.map(p=>`<div class="favorites-quick"><strong>${esc(p.name)}</strong><button class="small-button" data-into-routine="${esc(p.id)}" data-routine-period="morning">아침에 추가</button><button class="small-button" data-into-routine="${esc(p.id)}" data-routine-period="evening">저녁에 추가</button></div>`).join(''):'<p>아직 저장한 관심제품이 없어요.</p><a class="back-link" href="#products">제품 검색·비교</a>'));bindCards();
  };
  let source=null;
  const clean=()=>app.querySelectorAll('.inline-item').forEach(x=>x.classList.remove('dragging','drop-target'));
  app.querySelectorAll('[data-inline-index]').forEach(el=>{
    const k=el.dataset.inlinePeriod,n=Number(el.dataset.inlineIndex);
    el.ondragstart=e=>{source={k,n};e.dataTransfer.setData('text/plain',k+':'+n);e.dataTransfer.effectAllowed='move';};
    el.ondragover=e=>{if(source?.k===k){e.preventDefault();clean();el.classList.add('drop-target');}};
    el.ondragend=()=>{source=null;clean();};
    el.ondrop=e=>{e.preventDefault();if(source?.k===k)reorder(k,source.n,n);source=null;clean();};
    const h=el.querySelector('.inline-handle');
    h.onclick=()=>{if(draft[k].length>1)reorder(k,n,n===0?1:n-1);};
    h.onpointerdown=e=>{
      if(e.button!==0)return; e.preventDefault();h.setPointerCapture(e.pointerId);
      let target=n,moved=false;const origin=[e.clientX,e.clientY];el.classList.add('dragging');
      h.onpointermove=ev=>{
        moved ||= Math.hypot(ev.clientX-origin[0],ev.clientY-origin[1])>7;
        const over=document.elementFromPoint(ev.clientX,ev.clientY)?.closest('[data-inline-index]');
        if(over?.dataset.inlinePeriod===k){target=Number(over.dataset.inlineIndex);clean();el.classList.add('dragging');over.classList.add('drop-target');}
      };
      const end=commit=>{h.onpointermove=null;h.onpointerup=null;h.onpointercancel=null;clean();
        if(commit&&moved){h.onclick=ev=>{ev.preventDefault();};reorder(k,n,target);}};
      h.onpointerup=()=>end(true);h.onpointercancel=()=>end(false);
    };
  });
}
window.addEventListener('hashchange',()=>{message=location.hash==='#analysis'?memberRouteNote:'';memberRouteNote='';render();window.scrollTo(0,0);});
render();
