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
  const window={CMHelperLoadSeller:async()=>{
    if(++attempts===1)throw Error('offline');
    window.CMSellerDeals={mount:host=>host.append(element())};
  }};
  const src=fs.readFileSync('master-set-ui.js','utf8');
  const tabs=src.slice(src.indexOf('function installTabs()'),src.indexOf('function activateMaster()'));
  vm.runInNewContext('let showMode;'+tabs+';installTabs()',{
    window,document,console:{warn(){}},state:{},el:(tag,props)=>Object.assign(element(),props),
    save(){},mount(){mounts++}
  });
  const click=async name=>{ids['cm-'+name+'-tab'].onclick();await new Promise(setImmediate)};
  assert.equal(attempts,0);
  await click('master');
  assert.equal(mounts,1);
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
