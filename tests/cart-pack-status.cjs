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
  assert.equal(cart().disabled, false);
});
