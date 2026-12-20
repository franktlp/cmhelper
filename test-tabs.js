// Test the real tab switcher without loading Cardmarket or the master catalog.
const test=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
test('lazy seller load, failed download, retry and isolation',async()=>{
  const ids={};
  function element(){
    const children=[];
    return {
      get childElementCount(){return children.length},
      set id(v){ids[v]=this;this.name=v},get id(){return this.name},
      set style(v){this.styles={}},get style(){return this.styles},
      append(...nodes){for(const node of nodes){node.parentElement=this;children.push(node)}},
      replaceChildren(){children.length=0},setAttribute(){},querySelector(){return null}
    };
  }
  ids['cm-window-body']=element();
  const document={createElement:element,getElementById:id=>ids[id]};
  let attempts=0,mounts=0;
  const window={};
  const loadSellerModule=async()=>{
    if(++attempts===1)throw Error('offline');
    window.CMSellerDeals={mount:host=>host.append(element())};
  };
  const src=fs.readFileSync('master-set-ui.js','utf8');
  const tabs=src.slice(src.indexOf('function installTabs()'),src.indexOf('function activateMaster()'));
  vm.runInNewContext('let showMode;'+tabs+';installTabs()',{
    window,loadSellerModule,document,console:{warn(){}},state:{},el:(tag,props)=>Object.assign(element(),props),
    save(){},mount(){mounts++}
  });
  const click=async name=>{ids['cm-'+name+'-tab'].onclick();await new Promise(setImmediate)};
  assert.equal(attempts,0);
  await click('master');
  assert.equal(mounts,1);
  assert.equal(ids['cm-apply-budget'].hidden,false);
  assert.equal(attempts,0);
  await click('seller');
  assert.match(ids['cm-seller-host'].textContent,/reintentar/);
  await click('wants');
  assert.equal(ids['cm-wants-panel'].hidden,false);
  await click('seller');
  assert.equal(ids['cm-seller-host'].childElementCount,1);
  await click('master');
  assert.equal(ids['cm-master-host'].hidden,false);
  assert.equal(ids['cm-seller-host'].hidden,true);
  await click('seller');
  assert.equal(attempts,2);
});
test('stable installer with isolated Tampermonkey and page globals',async()=>{
  const files=[],ids={},page={},sandbox={};
  function element(){
    const children=[];
    return {
      get childElementCount(){return children.length},
      set id(v){ids[v]=this;this.name=v},get id(){return this.name},
      set style(v){this.styles={}},get style(){return this.styles},
      append(...nodes){for(const node of nodes){node.parentElement=this;children.push(node)}},
      replaceChildren(){children.length=0},setAttribute(){},querySelector(){return null}
    };
  }
  ids['cm-window-body']=element();
  const document={createElement:element,getElementById:id=>ids[id]};
  const fields={};
  const create=()=>Object.assign(element(),{querySelector:key=>key.startsWith('#sd-')?(fields[key]??=element()):null});
  document.createElement=create;
  const pageContext=vm.createContext({window:page,document,location:{pathname:'/es/Pokemon/Users/Me'},console,localStorage:{getItem(){},setItem(){}}});
  const loader=fs.readFileSync('cardmarket-helper.user.js','utf8');
  const release=loader.match(/const RELEASE='(\w+)'/)[1];
  const context={window:sandbox,unsafeWindow:page,eval:source=>vm.runInContext(source,pageContext),console,GM_xmlhttpRequest({url,onload}){
    const path=new URL(url).pathname;
    assert.ok(path.startsWith('/franktlp/cmhelper/'+release+'/'));
    const name=path.split('/').pop();
    files.push(name);
    onload({status:200,responseText:name.endsWith('.json')?'{"sets":[]}':
      ['master-set-ui.js','seller-deals.js'].includes(name)?fs.readFileSync(name,'utf8'):''});
  }};
  await vm.runInNewContext(loader,context);
  await vm.runInNewContext(loader,context);
  assert.equal(files.length,7);
  assert.equal(files.at(-1),'master-set-ui.js');
  assert.equal(page.CMSellerDeals,undefined);
  assert.equal(ids['cm-seller-tab'].parentElement,ids['cm-helper-tabs']);
  ids['cm-seller-tab'].onclick();
  await new Promise(setImmediate);
  assert.equal(files.at(-1),'seller-deals.js');
  assert.equal(typeof page.CMSellerDeals.mount,'function');
  assert.equal(ids['cm-seller-host'].hidden,false);
  assert.equal(fields['#sd-name'].value,'Me');
  assert.equal(typeof fields['#sd-run'].onclick,'function');
});
