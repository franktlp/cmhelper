// Run with node --test test-seller.js. Simulated Cardmarket DOM and network.
const test=require('node:test');
const assert=require('node:assert/strict');
const elem=()=>({value:'',children:[],append(...items){this.children.push(...items)},replaceChildren(){this.children=[]},style:{},checkValidity:()=>true});
function row(user,price,lang='Spanish',condition='NM',finish=''){
  return {id:user+price,textContent:'Card',closest:()=>null,querySelectorAll:()=>[],
    getAttribute:key=>key==='title'?lang+' '+finish:'',
    querySelector(selector){
      if(selector.includes('price-container'))return {textContent:price+',00 €'};
      if(selector.includes('badge'))return {textContent:condition};
      return {textContent:'Card (SET 007)',getAttribute:()=>selector.includes('Users')?'/es/Pokemon/Users/'+user:'/es/Pokemon/Products/Singles/Test/Card'};
    }};
}
test('pagination, prices, CSV, exact offer revalidation and single cart submission',async()=>{
  const vm=require('node:vm'),fs=require('node:fs');
  const core=fs.readFileSync('cardmarket-helper.js','utf8');
  const posted=[],attempts=new Set();
  global.window={CMMasterData:{getSnapshot:async()=>({filename:'test.csv',entries:[
    {set:'Test',number:'7/100',variant:'normal',language:'es',quantity:2},
    {set:'Test',number:'7/100',variant:'reverse',language:'en',quantity:1}]})}};
  const cart={window,location:{origin:'https://www.cardmarket.com'},URL,
    hasMasterAttempt:key=>attempts.has(key),markMasterAttempt:key=>attempts.add(key),
    getCurrentCartToken:async()=> 'test',addArticleToCart:async(...args)=>posted.push(args)};
  vm.runInNewContext(core.slice(core.indexOf('function extractMasterArticleId'),core.indexOf('function sellerNameFromRow'))+
    core.slice(core.indexOf('let masterCartBusy=false'),core.indexOf('window.CMHelperSearchMasterOffers =')),cart);
  let current=[{...row('Me',9),id:'stockRow123'},row('Me',2,'Spanish','NM','Reverse Holo')];
  global.location={origin:'https://www.cardmarket.com',pathname:'/es/Pokemon/Users/Me'};
  global.document={querySelector:()=>null,createElement:elem};
  const fields={};
  const host={querySelector:key=>fields[key]??=elem()};
  require('./seller-deals.js');
  window.CMSellerDeals.mount(host);
  fields['#sd-view'].value='good';
  fields['#sd-margin'].value=5;
  let calls=0;
  global.fetch=async url=>{
    calls++;
    if(calls===1)fields['#sd-pause'].onclick();
    return {ok:true,text:async()=>url};
  };
  global.DOMParser=class {
    parseFromString(url){
      const market=url.includes('Products'), next=url.includes('page=2');
      return {querySelector:()=>next?null:{getAttribute:()=>'?page=2'},
        querySelectorAll:selector=>selector!=='.article-row'&&!selector.includes('stockRow')?[]:market?[row('ME',1),row('A',9),row('A',8),row('B',10),row('C',12),
          row('D',2,'English'),row('E',1,'Spanish','EX'),row('F',3,'Spanish','NM','Reverse Holo')]:
          next?[row('Me',14)]:current};
    }
  };
  await fields['#sd-run'].onclick();
  assert.match(fields.output.textContent,/Pausado/);
  await fields['#sd-run'].onclick();
  const list=fields['#sd-list'];
  assert.match(fields.output.textContent,/2 pág.*3 revisadas/);
  assert.equal(calls,3);
  assert.equal(list.children.length,1);
  const body=()=>list.children[0].children[1].children;
  assert.match(body()[2].textContent,/Mín. otros 8,00.*Ref. 10,00/);
  assert.match(body()[1].textContent,/En CSV.*×2/);
  const event={type:'click',isTrusted:true};
  const click=()=>list.children[0].children.at(-1).onclick(event);
  const original=current;
  for(const changed of [[],[{...row('Me',10),id:'stockRow123'}],[{...row('Me',9),id:'stockRow987'}],
      [{...row('Me',9,'English'),id:'stockRow123'}],[{...row('Me',9,'Spanish','NM','Reverse Holo'),id:'stockRow123'}]]){
    current=changed;
    await click();
    assert.match(fields['#sd-feedback'].textContent,/cambiada/);
    assert.equal(posted.length,0);
  }
  current=original;
  await Promise.all([click(),click()]);
  assert.deepEqual(posted,[['123','test',1,'https://www.cardmarket.com/es/Pokemon/Products/Singles/Test/Card']]);
  assert.equal(list.children[0].children.at(-1).disabled,true);
  fields['#sd-margin'].value=40;
  fields['#sd-margin'].oninput();
  assert.equal(list.children.length,2);
  fields['#sd-sort'].value='high';
  fields['#sd-sort'].oninput();
  assert.match(body()[2].textContent,/^14,00/);
  fields['#sd-view'].value='unknown';
  fields['#sd-view'].oninput();
  assert.equal(list.children.length,1);
  assert.match(body()[1].textContent,/Reverse.*Otra variante/);
  await click();
  assert.equal(posted.length,1);
});

test('card photos from inventory popovers, lazy images, metadata and fallback after a failed image',()=>{
  const vm=require('node:vm'),fs=require('node:fs');
  const src=fs.readFileSync('seller-deals.js','utf8');
  const ctx={URL,location:{origin:'https://www.cardmarket.com'},document:{createElement:elem}};
  vm.runInNewContext(src.slice(src.indexOf('function pictures('),src.indexOf('function inventory(')),ctx);
  const el=(attrs,scope=false)=>({getAttribute:k=>attrs[k]||null,closest:q=>scope&&q.startsWith('.product-image')});
  const base='https://product-images.s3.cardmarket.com/51/';
  const row=ctx.pictures({querySelectorAll:()=>[
    el({'data-bs-content':'<img src=&quot;'+base+'abc/1.jpg&quot;>'}),
    el({'data-src':'//product-images.s3.cardmarket.com/51/abc/1.jpg'}),
    el({src:'https://example.net/Products/1.jpg'}),el({src:'/flags/es.jpg'})
  ]});
  assert.deepEqual([...row],[base+'abc/1.jpg']);
  const product=ctx.pictures({querySelectorAll:q=>q.startsWith('meta')?[el({content:base+'3.png'})]:
    q.startsWith('script')?[{textContent:JSON.stringify({'@type':'Product',image:base+'4.webp'})}]:
    [el({'data-src':'/Products/2.jpg',src:'/placeholder.jpg'},true)]},true);
  assert.deepEqual([...product],[ctx.location.origin+'/Products/2.jpg',base+'3.png',base+'4.webp']);
  const offer={rowImages:row,images:product};
  const frame=ctx.showPicture(offer),img=frame.children[0];
  assert.equal(img.src,row[0]);
  for(const image of product){img.onerror();assert.equal(img.src,image)}
  assert.equal(ctx.showPicture(offer),frame);
  img.onerror();assert.equal(frame.textContent,'Sin foto');
});

test('Pikachu JA reverse: EN excludes it and advertised prices exclude regular copies and the target',()=>{
  const vm=require('node:vm'),fs=require('node:fs');
  const src=fs.readFileSync('seller-deals.js','utf8');
  const ctx={URL,window:{},document:{createElement:elem}};
  vm.runInNewContext(src.replace('window.CMSellerDeals={mount}', 'window.CMSellerDeals={parse,accepts,reference,comparison}'),ctx);
  const api=ctx.window.CMSellerDeals;
  function ja(name,cents,finish='Reverse Holo'){
    const r=row(name,1,'Japanese','NM',finish),select=r.querySelector;
    r.querySelector=q=>q.includes('price-container')?{textContent:(cents/100).toFixed(2).replace('.',',')+' €'}:select(q);
    return r;
  }
  const offer=api.parse(ja('kosei69',1000));
  assert.equal(offer.lang,'JA');
  assert.equal(offer.finish,'Reverse');
  assert.equal(api.accepts(offer,{lang:'EN',cond:'NM',min:200}),false);
  assert.equal(api.accepts(offer,{lang:'',cond:'NM',min:200}),true);
  const doc={querySelectorAll:()=>[ja('A',450,''),ja('Kosei69',1000),ja('B',1450),ja('C',1499),ja('C',1580),ja('D',1600),ja('E',1700)]};
  const result=api.reference(doc,offer,'kosei69',[]);
  assert.equal(result.count,4);
  assert.equal(result.min,1450);
  assert.equal(result.ref,1499);
  assert.equal(result.alternative.cents,450);
  assert.equal(result.alternative.finish,'Sin marca reverse');
  const details=api.comparison({...offer,...result,marketUrl:'https://www.cardmarket.com/'},'kosei69');
  assert.match(details.children[2].href,/isReverseHolo=Y/);
  assert.match(details.children[4].children[0].textContent,/C · 14,99/);
});
