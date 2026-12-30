const KEY='property-search-navigation';
export const listingAddress = listing => listing.addressWithheld ? 'Address withheld by the listing source' : listing.UnparsedAddress || [listing.StreetNumber || listing.StreetNumberNumeric, listing.StreetDirPrefix, listing.StreetName, listing.StreetSuffix, listing.UnitNumber ? `#${listing.UnitNumber}` : ''].filter(Boolean).join(' ') || 'Address not provided';
const valid=key=>typeof key==='string'&&/^[A-Za-z0-9_-]+:[A-Za-z0-9_-]+$/.test(key)&&key.length<=160;
export function listingPath(listing) {
 const key=`${encodeURIComponent(listing.source)}/${encodeURIComponent(listing.id)}`;
 if(listing.addressWithheld||listing.InternetAddressDisplayYN===false)return '/listing/'+key;
 const street=listing.UnparsedAddress||[
  listing.StreetNumber||listing.StreetNumberNumeric,listing.StreetDirPrefix,listing.StreetName,
  listing.StreetSuffix,listing.StreetDirSuffix,listing.UnitNumber?`unit ${listing.UnitNumber}`:''
 ].filter(Boolean).join(' ');
 if(!street||!listing.UnparsedAddress&&!listing.StreetName)return '/listing/'+key;
 const slug=[street,listing.PostalCity||listing.City,listing.StateOrProvince,listing.PostalCode]
  .filter(Boolean).join(' ').normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase()
  .replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'').slice(0,120).replace(/-+$/,'');
 return slug?`/listing/${slug}/${key}`:'/listing/'+key;
}
export function parseListingPath(path) {
 if(typeof path!=='string')return null;
 const match=/^\/listing\/(?:[a-z0-9-]{1,120}\/)?([A-Za-z0-9_-]+)\/([A-Za-z0-9_-]+)\/?$/.exec(path);
 return match?{source:match[1],id:match[2]}:null;
}
export function connectListingURL(path,query='') {
 const params=new URLSearchParams(query);
 if(typeof document!=='undefined'&&(document.body?.dataset.connectNative==='true'||document.body?.dataset.connectAccount==='true')){
  params.delete('listing');params.delete('connect');params.delete('connectSave');
  return path+(params.size?'?'+params:'');
 }
 params.set('connect','1');params.set('listing',path);
 return '/embed?'+params;
}
export function connectResultsURL(query='') {
 const params=new URLSearchParams(query);
 for(const key of ['listing','from'])params.delete(key);
 if(typeof document!=='undefined'&&(document.body?.dataset.connectNative==='true'||document.body?.dataset.connectAccount==='true')){
  params.delete('connect');params.delete('connectSave');
  return (document.body.dataset.connectNative==='true'?'/connect/search?':'/?')+params;
 }
 params.set('connect','1');
 return '/embed?'+params;
}
export function cleanResultContext(value){if(!value||typeof value.query!=='string'||value.query.length>4000||!value.query.startsWith('?')||!Array.isArray(value.keys)||value.keys.length>96||value.keys.some(key=>!valid(key))||![12,24,48,96].includes(value.limit)||!Number.isSafeInteger(value.offset)||value.offset<0||!Number.isSafeInteger(value.total)||value.total<0)return null;return {query:value.query,keys:value.keys,limit:value.limit,offset:value.offset,total:value.total,...(Array.isArray(value.paths)&&value.paths.length===value.keys.length?{paths:value.paths.map(path=>parseListingPath(path)?path:null)}:{})};}
const navigationKey=connect=>connect?KEY+'-connect':KEY;
export function rememberResultContext(data,query,{connect=false}={}){try{sessionStorage.setItem(navigationKey(connect),JSON.stringify({query,keys:data.listings.map(l=>l.source+':'+l.id),paths:data.listings.map(listingPath),limit:data.limit,offset:data.offset,total:data.total}));}catch{/* Navigation remains available through listing links. */}}
export function attachListingNavigation(root,listing,{connect=false}={}){
 const back=document.querySelector('#back-results');
 const bar=back.parentElement;
 bar?.querySelector('.detail-navigation')?.remove();
 root.querySelector?.('[data-listing-navigation-feedback]')?.remove();
 let context;try{context=cleanResultContext(JSON.parse(sessionStorage.getItem(navigationKey(connect))||'null'));}catch{}
 const params=new URLSearchParams(location.search),key=listing.source+':'+listing.id;
 const resultPath=query=>connect?connectResultsURL(query):'/'+(typeof query==='string'?query:'?'+query);
 const mount=(nav=document.createElement('nav'))=>{
  nav.className='detail-navigation';nav.setAttribute('aria-label','Browse property details');
  const separate=document.createElement('a');separate.className='detail-new-tab';separate.href=listingPath(listing);
  separate.target='_blank';separate.rel='noopener';separate.title='Open property in a new tab';separate.setAttribute('aria-label',separate.title);separate.textContent='↗';
  nav.append(separate);bar.append(nav);
 };
 if(params.get('from')==='map'&&valid(key)){
  params.delete('from');params.set('mapProperty',key);
  if(!['map','split'].includes(params.get('layout')))params.set('layout','map');
  back.href=resultPath(params);back.textContent='← Back to map results';if(connect)mount();return;
 }
 if(params.get('from')!=='results'||!context||!context.keys.includes(key)){
  back.href=resultPath(connect?params:'?browse=1');back.textContent=connect?'← Results':'← Explore properties';if(connect)mount();return;
 }
 back.href=resultPath(context.query);back.textContent='← Results';
 const index=context.keys.indexOf(key),nav=document.createElement('nav'),status=document.createElement('span'),feedback=document.createElement('span');
 status.className='detail-position';status.textContent=`${context.offset+index+1} of ${context.total.toLocaleString()}`;
 status.setAttribute('aria-label','Property '+status.textContent+' in your results');
 feedback.className='sr-only';feedback.dataset.listingNavigationFeedback='true';feedback.setAttribute('role','status');
 const href=(path,query)=>{
  const next=new URLSearchParams(query);next.set('from','results');
  return connect?connectListingURL(path,next):path+'?'+next;
 };
 for(const [direction,label] of [[-1,'Previous property'],[1,'Next property']]){
  const target=index+direction,neighbor=context.keys[target];
  const control=document.createElement(neighbor?'a':'button');
  control.className='detail-step';control.title=label;control.setAttribute('aria-label',label);
  const arrow=document.createElement('span');arrow.className=direction<0?'detail-chevron previous':'detail-chevron';arrow.setAttribute('aria-hidden','true');
  control.append(arrow);
  if(neighbor){
   const [source,id]=neighbor.split(':'),path=context.paths?.[target],route=parseListingPath(path);
   control.href=href(route?.source===source&&route.id===id?path:listingPath({source,id}),context.query);
  }else{
   control.type='button';control.disabled=direction<0?context.offset===0:context.offset+context.keys.length>=context.total;
   control.addEventListener('click',async()=>{
    control.disabled=true;feedback.textContent='Loading more results…';
    try{
     const query=new URLSearchParams(context.query);query.set('offset',String(Math.max(0,context.offset+direction*context.limit)));
     if(query.get('savedOnly')==='1'){
      const prefs=JSON.parse(localStorage.getItem('prime-america-search-v1')||'{}');query.set('saved',(prefs.saved||[]).filter(valid).slice(0,100).join(','));
     }
     const response=await fetch('/api/search?'+query);if(!response.ok)throw Error();
     const data=await response.json();if(!data.listings.length)throw Error();
     query.delete('saved');query.set('offset',String(data.offset));rememberResultContext(data,'?'+query,{connect});
     location.href=href(listingPath(direction>0?data.listings[0]:data.listings.at(-1)),query);
    }catch{
     feedback.className='detail-navigation-feedback';feedback.textContent='Results changed. Return to refresh.';control.disabled=false;
    }
   });
  }
  if(direction>0)nav.append(status);
  nav.append(control);
 }
 mount(nav);root.prepend(feedback);
}
