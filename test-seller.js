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
      return {textContent:'Card',getAttribute:()=>selector.includes('Users')?'/es/Pokemon/Users/'+user:'/es/Pokemon/Products/Singles/Test/Card'};
    }};
}
test('pagination, pause, seller deduplication, variants and live margin',async()=>{
  global.window={};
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
        querySelectorAll:()=>market?[row('ME',1),row('A',9),row('A',8),row('B',10),row('C',12),
          row('D',2,'English'),row('E',1,'Spanish','EX'),row('F',3,'Spanish','NM','Reverse Holo')]:
          next?[row('Me',14)]:[row('Me',9),row('Me',2,'Spanish','NM','Reverse Holo')]};
    }
  };
  await fields['#sd-run'].onclick();
  assert.match(fields.output.textContent,/Pausado/);
  await fields['#sd-run'].onclick();
  const list=fields['#sd-list'];
  assert.match(fields.output.textContent,/2 pág.*3 revisadas/);
  assert.equal(calls,3);
  assert.equal(list.children.length,1);
  assert.match(list.children[0].children.at(-1).textContent,/10,00/);
  fields['#sd-margin'].value=40;
  fields['#sd-margin'].oninput();
  assert.equal(list.children.length,2);
  fields['#sd-view'].value='unknown';
  fields['#sd-view'].oninput();
  assert.equal(list.children.length,1);
  assert.match(list.children[0].children[1],/Reverse/);
});
