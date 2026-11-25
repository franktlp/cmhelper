const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { JSDOM } = require('jsdom');
const { IDBFactory } = require('fake-indexeddb');

const listPath = '/es/Pokemon/Products/Singles/30th-Celebration';
const listUrl = 'https://www.cardmarket.com' + listPath;
const offers = ['Pikachu', 'Raichu', 'Pichu'].map((name, i) => ({
  name, number: '00' + (i + 1) + '/128', set: '30th Celebration', tier: 'master',
  variant: 'holo', key: (i + 1) + ':holo', seller: 'SellerA', language: 'Spanish',
  condition: 'NM', price: 0.02, price_eur: 0.02, article_id: String(100 + i),
  url: listUrl + '/' + name + '-30C00' + (i + 1)
}));

function browser(t) {
  const dom = new JSDOM('<body><input name="__cmtkn" value="fixture"></body>', {
    url: listUrl, runScripts: 'outside-only', pretendToBeVisual: true
  });
  const w = dom.window;
  t.after(() => w.close());
  w.indexedDB = new IDBFactory();
  w.ResizeObserver = class { observe() {} disconnect() {} };
  w.CSS = { escape: s => s };
  w.structuredClone = structuredClone;
  w.confirm = () => true;
  // Preserve timer ordering while shortening both the cart pauses and slow-response notice.
  const later = w.setTimeout.bind(w);
  w.setTimeout = (fn, ms, ...args) => later(fn, ms / 100, ...args);
  return w;
}

function load(w, file) {
  return w.eval(fs.readFileSync(path.join(__dirname, '..', file), 'utf8'));
}

async function until(check) {
  for (let i = 0; i < 300; i++) {
    if (check()) return;
    await new Promise(resolve => setTimeout(resolve, 10));
  }
  assert.fail('Timed out waiting for the cart UI');
}

const ok = html => ({ ok: true, status: 200, text: async () => html });
const accepted = () => ok('<result><updatedRows>1</updatedRows></result>');

test('Wants shows the active card before the cart answers and preserves the batch summary', async t => {
  const w = browser(t);
  w.localStorage.setItem('cm_helper_smart_plan_v5', JSON.stringify({ best: { selected: offers } }));
  await load(w, 'cardmarket-helper.js');
  const button = w.document.querySelector('#cm-add-cart-pack');
  const status = w.document.querySelector('#cm-cart-pack-status');
  const seen = [];
  let release;
  w.fetch = async (url, options) => {
    assert.equal(options.method, 'POST');
    seen.push(status.textContent);
    if (seen.length === 1) await new Promise(resolve => { release = resolve });
    return accepted();
  };
  w.document.querySelector('#cm-cart-batch').value = '2';
  const done = button.onclick();
  await until(() => status.textContent.includes('más de 10 s'));
  assert.match(status.textContent, /Añadiendo Pikachu.*Carta 1\/2.*Añadidas: 0.*Pendientes: 2/);
  assert.equal(seen.length, 1);
  release();
  await done;
  assert.match(seen[1], /Añadiendo Raichu.*Carta 2\/2.*Añadidas: 1.*Pendientes: 1/);
  assert.match(status.textContent, /terminada.*Añadidas: 2.*Pendientes: 0/);
  await button.onclick();
  assert.match(seen[2], /Añadiendo Pichu.*Carta 1\/1/);
  assert.equal(seen.length, 3);
});

test('Master Sets shows verification, confirmed additions, skipped offers and the card that stopped the lot', async t => {
  const w = browser(t);
  await load(w, 'master-set-data-adapter.js');
  await load(w, 'cardmarket-helper.js');
  const data = w.CMMasterData;
  const set = offers[0].set;
  const entries = offers.map(({ set, number, name, tier, variant }) => ({ set, number, name, tier, variant, language: 'all' }));
  const scan = {
    mappingVersion: 4, createdAt: Date.now(), listPath, language: 'es', missing: entries, catalog: entries, offers,
    byNumber: offers.map((o, i) => [String(i + 1), [o.url]]), issues: [], checked: 3, shipping: { sellera: 0 }
  };
  await data.storeVerifiedCatalog(set, entries, {source: 'fixture'});
  await data.importCollectionFile({name: 'fixture.csv', text: async () =>
    'Expansion,Card number,Card variant,Card language,Quantity\nOther,1,Normal,Spanish,1'});
  const response = await w.CMHelperSearchMasterOffers({...scan, restore: scan});
  await data.saveSearch(set, 'es', JSON.parse(JSON.stringify({
    scan, analysis: await response.analyze(), inventoryUpdatedAt: (await data.getSnapshot()).updatedAt,
    catalogUpdatedAt: (await data.getCatalog(set)).updatedAt
  })));
  w.__cmMasterRegistry = {sets: [{id: set, cardmarketSlugs: ['30th-Celebration'], source: {url: 'fixture'}}]};
  await load(w, 'master-set-ui.js');
  w.CMMasterUI.mount();
  const cart = () => [...w.document.querySelectorAll('#cm-master-ui button')].find(b => b.textContent === 'Añadir lote al carrito');
  await until(cart);
  const status = w.document.querySelector('#cm-master-ui [role="status"]');
  const updates = [];
  let reads = 0;
  w.fetch = async (url, options) => {
    updates.push(status.textContent);
    if (options.method === 'POST') return updates.length === 2 ? accepted() : {ok: false, status: 503};
    const card = offers[reads++];
    assert.equal(new URL(url).pathname, new URL(card.url).pathname);
    if (card.name === 'Raichu') return ok('<body></body>');
    return ok('<div class="article-row" data-article-id="' + card.article_id + '"><a href="/es/Users/SellerA">SellerA</a>' +
      '<i title="Español"></i><div class="article-condition"><span class="badge">NM</span></div>' +
      '<div class="price-container"><b class="fw-bold">0,02 €</b></div></div>');
  };
  await cart().onclick();
  assert.equal(updates.length, 5);
  assert.match(updates[0], /Comprobando Pikachu.*Carta 1\/3/);
  assert.match(updates[1], /Añadiendo Pikachu.*Añadidas: 0/);
  assert.match(updates[2], /Comprobando Raichu.*Carta 2\/3.*Añadidas: 1/);
  assert.match(updates[3], /Comprobando Pichu.*Carta 3\/3.*Omitidas: 1.*Pendientes: 1/);
  assert.match(updates[4], /Añadiendo Pichu/);
  assert.match(status.textContent, /Añadidas: 1 · Omitidas: 1 · Pendientes: 1.*detenido en Pichu.*503/);
  assert.ok(JSON.parse(w.localStorage.getItem('cm_master_cart_attempts_v1'))['30th Celebration|Spanish|3:holo']);
  assert.equal(cart().disabled, false);
});

test('a seller refusal releases only the rejected cart attempt and stops the batch', async t => {
  const w = browser(t);
  await load(w, 'master-set-data-adapter.js');
  await load(w, 'cardmarket-helper.js');
  const entries = offers.map(o => ({...o, language: 'all'}));
  const scan = {listPath, language: 'es', missing: entries, catalog: entries, offers,
    byNumber: offers.map((o, i) => [String(i + 1), [o.url]]), shipping: {sellera: 0}};
  const response = await w.CMHelperSearchMasterOffers({...scan, restore: scan});
  const plan = await response.analyze();
  let posts = 0;
  w.fetch = async (url, options) => {
    if (options.method === 'POST') {
      if (++posts === 1) return accepted();
      const message = 'Ha ocurrido un error. La acción deseada no se ha podido ejecutar.Raichu => No puedes comprar de este vendedor';
      return ok('<result><resultType>'+w.btoa('error')+'</resultType><systemMessage>'+
        Buffer.from(message).toString('base64')+'</systemMessage></result>');
    }
    const offer = offers.find(o => o.url === url);
    return ok('<div class="article-row" data-article-id="'+offer.article_id+'"><a href="/es/Users/SellerA">SellerA</a>'+
      '<i title="Español"></i><div class="article-condition"><span class="badge">NM</span></div>'+
      '<div class="price-container"><b class="fw-bold">0,02 €</b></div></div>');
  };
  const result = await response.addPack(Object.values(plan.best.selected));
  assert.equal(result.added, 1);
  assert.equal(result.remaining, 2);
  assert.match(result.stopped, /No puedes comprar de este vendedor/);
  assert.equal(posts, 2);
  assert.deepEqual(Object.keys(JSON.parse(w.localStorage.getItem('cm_master_cart_attempts_v1'))),
    ['30th Celebration|Spanish|1:holo']);
});

test('restores one legacy rejected card, redistributes a 43-card lot, persists omissions and supports undo with an empty plan', async t => {
  const w = browser(t);
  await load(w, 'master-set-data-adapter.js');
  await load(w, 'cardmarket-helper.js');
  const data = w.CMMasterData;
  const set = '30th Celebration';
  const entries = Array.from({length: 44}, (_, i) => ({
    set, number: String(i + 1).padStart(3, '0')+'/086', name: i === 3 ? 'Carnivine' : 'Card '+(i+1),
    variant: 'normal', language: 'all', tier: 'master'
  }));
  const byNumber = entries.map((o,i) => [String(i+1), [listUrl+'/Card-'+(i+1)]]);
  // 43 variants with SellerToOmit, alternatives for 42, one additional card already in the cart.
  const savedOffers = entries.flatMap((o,i) => {
    const sellers = i === 43 ? ['PriorSeller'] : ['SellerToOmit'];
    if (i < 42) sellers.push(i % 2 ? 'SellerB' : 'SellerC');
    return sellers.map((seller,j) => ({...o, seller, key:(i+1)+':normal', url:byNumber[i][1][0],
      article_id:String(1000+i*2+j), language:'Spanish', condition:'NM', price:.02+j*.01, price_eur:.02+j*.01}));
  });
  let requests=0;
  w.fetch = () => { requests++; throw Error('Replanning should only read the saved scan') };
  const scan = {mappingVersion:4, createdAt:Date.now(), listPath, language:'es', missing:entries, catalog:entries,
    offers:savedOffers, byNumber, issues:[], checked:44, shipping:{sellertoomit:0,sellerb:1,sellerc:2,priorseller:0}};
  const attempts='cm_master_cart_attempts_v1';
  const confirmed=set+'|Spanish|44:normal', rejected=set+'|Spanish|4:normal';
  w.localStorage.setItem(attempts,JSON.stringify({[confirmed]:Date.now()}));
  const response=await w.CMHelperSearchMasterOffers({...scan,restore:scan});
  const analysis=await response.analyze();
  assert.equal(analysis.best.sellerUse.SellerToOmit.count,43);
  delete analysis.excludedSellers; // A plan saved by 1.6.2.
  await data.storeVerifiedCatalog(set,entries,{source:'fixture'});
  await data.importCollectionFile({name:'fixture.csv',text:async()=>'Expansion,Card number,Card variant,Card language,Quantity\nOther,1,Normal,Spanish,1'});
  const feedback={seller:'SellerToOmit',added:0,skipped:0,remaining:43,stopped:'Lote detenido en Carnivine · 004/086 · normal · No puedes comprar de este vendedor'};
  await data.saveSearch(set,'es',JSON.parse(JSON.stringify({scan,analysis,feedback,
    inventoryUpdatedAt:(await data.getSnapshot()).updatedAt,catalogUpdatedAt:(await data.getCatalog(set)).updatedAt})));
  w.localStorage.setItem(attempts,JSON.stringify({[confirmed]:Date.now(),[rejected]:Date.now()}));
  w.__cmMasterRegistry={sets:[{id:set,cardmarketSlugs:['30th-Celebration'],source:{url:'fixture'}}]};
  await load(w,'master-set-ui.js');
  w.CMMasterUI.mount();
  const button = label => [...w.document.querySelectorAll('#cm-master-ui button')].find(b=>b.textContent===label);
  const omit = name => button('Omitir a '+name+' y recalcular');
  const include = name => button('Volver a incluir a '+name);
  await until(()=>omit('SellerToOmit'));
  assert.equal(w.document.querySelector('[aria-label="Variante para recuperar"]').value,rejected);
  await button('Recuperar solo esta variante').onclick();
  assert.deepEqual(Object.keys(JSON.parse(w.localStorage.getItem(attempts))),[confirmed]);
  assert.match(w.document.querySelector('#cm-master-ui').textContent,/43 variantes recomendadas/);
  await omit('SellerToOmit').onclick();
  const saved=await data.getSearch(set,'es');
  assert.deepEqual(Array.from(saved.scan.excludedSellers),['sellertoomit']);
  assert.equal(saved.analysis.best.coverage,42);
  assert.equal(saved.analysis.best.selected['4:normal'].seller,'SellerB');
  assert.equal(saved.analysis.best.selected['44:normal'],undefined);
  assert.equal(saved.analysis.best.shipCost,3);
  assert.match(w.document.querySelector('#cm-master-ui').textContent,/reasignadas a otros vendedores: 42 de 43/);
  const restored=await w.CMHelperSearchMasterOffers({...scan,restore:saved.scan});
  assert.equal(restored.restoreAnalysis(analysis),null);
  assert.equal(restored.restoreAnalysis(saved.analysis).best.coverage,42);
  await assert.rejects(restored.addPack(Object.values(analysis.best.selected)),/omitido/);
  for(let i=0;i<2;i++){
    const seller=w.document.querySelector('[aria-label="Vendedor del plan"]').value;
    await omit(seller).onclick();
  }
  assert.equal(w.document.querySelector('[aria-label="Vendedor del plan"]'),null);
  await include('SellerToOmit').onclick();
  assert.match(w.document.querySelector('#cm-master-ui').textContent,/43 variantes recomendadas/);
  assert.equal(requests,0);
});
