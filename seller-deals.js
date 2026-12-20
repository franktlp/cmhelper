// Read-only seller inventory and asking-price comparison.
(() => {
  'use strict';
  const languages = [
    ['EN', /english|inglés|ingles/i, 1], ['ES', /spanish|español|espanol|castellano/i, 4],
    ['FR', /french|français|francés/i, 2], ['DE', /german|deutsch|alemán/i, 3],
    ['IT', /italian/i, 5], ['JA', /japanese|日本語|japonés/i, 7],
    ['PT', /portuguese|português|portugués/i, 8], ['KO', /korean|coreano/i],
    ['ZH-T', /traditional chinese|chino tradicional/i], ['ZH-S', /simplified chinese|chino simplificado/i]
  ];
  const money = n => (n/100).toLocaleString('es-ES',{style:'currency',currency:'EUR'});
  function sellerName(value) {
    const raw = value.trim();
    const name = raw.includes('/') ? decodeURIComponent(raw.match(/\/Pokemon\/Users\/([^/?#]+)/i)?.[1] || '') : raw;
    return /^[\p{L}\p{N}_.-]+$/u.test(name) && !/^\.+$/.test(name) ? name : '';
  }
  function parse(row) {
    const price = row.querySelector('.price-container .fw-bold,.col-offer .fw-bold,.mobile-offer-container .fw-bold,.price-container')?.textContent.trim();
    const match = price?.match(/^(?:€\s*)?([\d. ]+),(\d\d)\s*(?:€|EUR)?$/);
    const cents = match ? Number(match[1].replace(/[. ]/g,''))*100 + Number(match[2]) : 0;
    const condition = row.querySelector('.article-condition .badge')?.textContent.trim().toUpperCase();
    const attrs = ['title','aria-label','data-bs-title','data-bs-original-title','data-original-title','alt','data-tooltip'];
    const elements = [row,...row.querySelectorAll('*')].filter(e=>!e.closest('[class*="comment" i],.article-description,.seller-info,.col-seller'));
    const labels = elements.flatMap(e=>attrs.map(k=>e.getAttribute(k))).filter(Boolean).join(' ');
    const langs = languages.filter(([,re])=>re.test(labels));
    const lang = langs.length===1 ? langs[0][0] : '';
    const flags = (labels+' '+elements.map(e=>e.getAttribute('class')+' '+(e.localName==='use'?e.getAttribute('href')||e.getAttribute('xlink:href'):'')).join(' ')).toLowerCase().replace(/[-_]/g,' ');
    const reverse = elements.some(e=>/^(y|1|true|yes)$/i.test(e.dataset?.isReverseHolo||e.dataset?.reverseHolo));
    const finish = /master\s*ball/.test(flags)?'Master Ball':/pok[eé]\s*ball/.test(flags)?'Poké Ball':
      /non reverse|no reverse|sin reverse/.test(flags)?'Sin marca reverse':
      reverse||/\breverse\b|reverseholo|holo invers[ao]/.test(flags)?'Reverse':'Sin marca reverse';
    const special = /cosmos|stamped|\bsello\b|first edition|1st edition|primera edición|graded|firmad[ao]|signed|altered|misprint|\bpsa\b|\bcgc\b|\bbgs\b/.test(flags+' '+row.textContent.toLowerCase());
    const valid = cents>0 && lang && /^(MT|NM|EX|GD|LP|PL|PO)$/.test(condition) && !special;
    return {cents,lang,condition,finish,key:valid?[lang,condition,finish].join('|'):''};
  }
  // Only collect images associated with this product, never other sellers' scans.
  function pictures(root,product=false){
    const urls=new Set();
    function add(raw,explicit=false){
      if(typeof raw!=='string'||!raw.trim())return;
      try{
        const value=raw.trim().replace(/&amp;/g,'&').replace(/\\\//g,'/');
        const url=new URL(value,location.origin);
        if(url.protocol!=='https:'||url.username||url.password||url.port)return;
        if(!/(^|\.)(cardmarket\.com|cardmarket-cdn\.com|cloudfront\.net|cmkt-image\.prd\.s3\.eu-central-1\.amazonaws\.com)$/i.test(url.hostname))return;
        if(/placeholder|no[-_]?image|cardback|default[-_]?image|\/flags?\/|\/icons?\/|logo|avatar|\.svg$/i.test(url.pathname))return;
        if(!explicit&&!/product[-_]?images|\/Products\/|\/images\/cards?\//i.test(url.href))return;
        if(!/\.(?:png|webp|jpe?g|avif)$/i.test(url.pathname)&&!url.hostname.startsWith('product-images.')&&!/\/products?\//i.test(url.pathname))return;
        urls.add(url.href);
      }catch{}
    }
    const media='img,source,[data-src],[data-image],[data-image-url],[data-bs-content],[data-content],[data-bs-original-title],[data-original-title],[data-bs-title],[data-preview],[data-echo],[data-lazy-src],[data-srcset],[data-bs-img],[data-zoom-image],[data-bs-image],[title*="img"]';
    for(const node of root.querySelectorAll(media)){
      if(product&&node.closest?.('.article-row,.table-body,footer,nav,.carousel-related,.related-products'))continue;
      const specific=product&&!!node.closest?.('.product-image,.card-image,.product-detail-image,#productImage,[itemprop="image"],.image-container,.image-wrapper');
      if(product&&!specific){
        const parent=node.closest?.('a[href*="/Products/Singles/"]');
        if(parent||!node.closest?.('.product-detail,#product,.page-content .page-title-container,main .gallery,main .image,main .col-image,main .product-info'))continue;
      }
      for(const key of ['data-src','data-lazy-src','data-echo','data-image','data-image-url','data-bs-image','data-zoom-image','data-preview','data-bs-img','src']){
        add(node.getAttribute(key),specific);
      }
      for(const key of ['data-srcset','srcset']){
        for(const entry of (node.getAttribute(key)||'').split(','))add(entry.trim().split(/\s+/)[0],specific);
      }
      for(const key of ['data-bs-content','data-content','data-bs-title','data-bs-original-title','data-original-title','title']){
        const html=(node.getAttribute(key)||'').replace(/&quot;|&#34;/g,'"').replace(/&#39;|&apos;/g,"'");
        for(const m of html.matchAll(/(?:src|data-src)\s*=\s*["']?([^\s"'<>]+)/gi))add(m[1],specific);
        if(/^https?:\/\//i.test(html))add(html);
      }
    }
    if(product){
      for(const el of root.querySelectorAll('meta[property="og:image"],meta[property="og:image:secure_url"],meta[name="twitter:image"],meta[itemprop="image"],link[rel="image_src"]'))
        add(el.getAttribute('content')||el.getAttribute('href'),true);
      for(const el of root.querySelectorAll('script[type="application/ld+json"]')){
        try{
          const data=JSON.parse(el.textContent);
          for(const record of [].concat(data?.['@graph']||data)){
            if(![].concat(record?.['@type']).includes('Product'))continue;
            for(const image of [].concat(record.image||[]))add(image.url||image.contentUrl||image,true);
          }
        }catch{}
      }
    }
    return [...urls];
  }
  function showPicture(o){
    if(o.preview)return o.preview;
    const frame=document.createElement('span');
    frame.className='sd-preview';
    const img=document.createElement('img');
    img.loading='lazy';img.alt=o.name;img.referrerPolicy='origin';
    const sources=[...new Set([...(o.rowImages||[]),...(o.images||[])])];
    let index=0;
    function next(){
      if(index<sources.length){img.src=sources[index++];return}
      img.onerror=null;
      frame.textContent='Sin foto';
      frame.title='No se encontró una imagen disponible en Cardmarket';
    }
    img.onerror=next;
    frame.append(img);
    next();
    o.preview=frame;
    return frame;
  }
  function inventory(doc) {
    return [...doc.querySelectorAll('.article-row,[id^="stockRow"]')].map(row=>{
      const a = row.querySelector('a[href*="/Pokemon/Products/Singles/"]');
      const url = new URL(a?.getAttribute('href')||'/',location.origin);
      const path = url.origin===location.origin && /^\/\w+\/Pokemon\/Products\/Singles\/[^/]+\/[^/]+/.test(url.pathname)?url.pathname:'';
      const name = a?.textContent.trim() || path.split('/').pop() || 'Carta sin identificar';
      return {...parse(row),path,name,rowImages:pictures(row),id:row.id,article:window.CMSellerCart?.articleId(row)||''};
    });
  }
  function reference(doc,item,seller,images) {
    const others = new Map();
    let alternative=null;
    for(const row of doc.querySelectorAll('.article-row')) {
      const name=sellerName(row.querySelector('a[href*="/Users/"]')?.getAttribute('href')||'');
      const who=name.toLowerCase();
      if(!who || who===seller.toLowerCase())continue;
      const offer=parse(row);
      if(!item.key||!offer.key)continue;
      if(offer.key!==item.key){
        if(offer.lang===item.lang&&offer.condition===item.condition&&(!alternative||offer.cents<alternative.cents))
          alternative={name,cents:offer.cents,finish:offer.finish,anchor:row.id||''};
        continue;
      }
      if(!others.has(who)||others.get(who).cents>offer.cents)
        others.set(who,{name,cents:offer.cents,anchor:row.id||''});
    }
    const comps=[...others.values()].sort((a,b)=>a.cents-b.cents);
    return {images,comps,alternative,min:comps[0]?.cents,count:comps.length,ref:comps.length>=3?comps[1].cents:null};
  }
  function comparison(o,seller){
    const box=document.createElement('details');
    box.open=!!o.expanded;
    box.ontoggle=()=>{o.expanded=box.open};
    const title=document.createElement('summary');
    title.textContent='Ver '+o.count+' ofertas comparables';
    title.style.cursor='pointer';
    const note=document.createElement('small');
    note.textContent=[o.lang,o.condition,o.finish].join(' · ')+' · Primera página sin '+seller+
      '. Una oferta por vendedor, sin portes. '+(o.ref?'La referencia es el precio central de las tres más baratas.':'Se necesitan tres vendedores para calcular la referencia.');
    box.append(title,note);
    if(o.finish==='Reverse'){
      const reverse=document.createElement('a');
      const url=new URL(o.marketUrl);
      url.searchParams.set('isReverseHolo','Y');
      reverse.href=url.href;
      reverse.target='_blank';reverse.rel='noopener';
      reverse.textContent='Comprobar Reverse en Cardmarket';
      box.append(reverse);
    }
    for(const [i,c] of o.comps.entries()){
      const row=document.createElement('div'),a=document.createElement('a');
      a.href=o.marketUrl+(c.anchor?'#'+encodeURIComponent(c.anchor):'');
      a.target='_blank';a.rel='noopener';
      a.textContent=c.name+' · '+money(c.cents);
      row.append(a,i===0?' · Mínimo observado':i===1&&o.ref?' · Referencia':i===2?' · Tercera oferta':'');
      box.append(row);
    }
    return box;
  }
  function accepts(o,filters){
    return (!filters.lang||o.lang===filters.lang)&&(!filters.cond||o.condition===filters.cond)&&o.cents>=filters.min;
  }
  async function read(url,signal) {
    const res = await fetch(url,{credentials:'same-origin',cache:'no-store',signal:AbortSignal.any([signal,AbortSignal.timeout(30000)])});
    if(!res.ok)throw Error('HTTP '+res.status);
    const html = await res.text();
    if(/just a moment|verify you are human|checking your browser|cf-chl-|<title>[^<]*captcha/i.test(html))throw Error('Verificación de Cardmarket');
    if(res.url && new URL(res.url).pathname.toLowerCase()!==new URL(url).pathname.toLowerCase())throw Error('Redirección inesperada');
    return new DOMParser().parseFromString(html,'text/html');
  }
  // Reload the exact seller page. Never substitute another stock row.
  async function verifyOffer(o,seller){
    const signal=new AbortController().signal;
    const url=new URL(o.page);
    if(url.origin!==location.origin||sellerName(url.pathname).toLowerCase()!==seller.toLowerCase())
      throw Error('Vendedor incorrecto.');
    const sellerDoc=await read(url.href,signal);
    const fresh=inventory(sellerDoc).filter(x=>x.path===o.path&&x.key===o.key&&x.cents===o.cents&&
      (!o.article||x.article===o.article));
    if(!o.key||fresh.length!==1)throw Error('Oferta cambiada, agotada o ambigua. Repite el análisis.');
    if(fresh[0].article)return fresh[0].article;
    // Some lists omit the article ID. Resolve only a unique exact match on the product page.
    const doc=await read(o.marketUrl,signal);
    const matches=[...doc.querySelectorAll('.article-row')].filter(row=>{
      const who=sellerName(row.querySelector('a[href*="/Users/"]')?.getAttribute('href')||'');
      const current=parse(row);
      return who.toLowerCase()===seller.toLowerCase()&&current.key===o.key&&current.cents===o.cents;
    });
    if(matches.length!==1)throw Error('No se pudo identificar una única oferta del vendedor.');
    return window.CMSellerCart.articleId(matches[0]);
  }
  const clean=x=>String(x||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]/g,'');
  const number=x=>String(x||'').split('/')[0].trim().toUpperCase().replace(/^([A-Z]*)0+(?=\d)/,'$1');
  function collectionIndex(entries){
    const sets=new Map();
    for(const entry of entries){
      if(!(entry.quantity>0))continue;
      const key=clean(entry.set);
      if(!sets.has(key))sets.set(key,new Map());
      const set=sets.get(key),n=number(entry.number);
      if(!set.has(n))set.set(n,[]);
      set.get(n).push(entry);
    }
    return sets;
  }
  function ownership(o,sets){
    if(!sets)return '';
    const slug=clean(o.path.split('/')[5]);
    const config=window.__cmMasterRegistry?.sets?.find(s=>s.cardmarketSlugs?.some(x=>clean(x)===slug));
    const set=sets.get(clean(config?.tcgcollectorExpansion))||sets.get(slug)||
      sets.get('scarletviolet'+slug)||sets.get('swordshield'+slug);
    const n=o.name.match(/\([a-z0-9-]+\s+([a-z]*\d+[a-z]?)(?:\/\d+)?\)/i)?.[1];
    if(!set||!n||!o.key)return 'CSV sin identificar';
    const rows=(set.get(number(n))||[]).filter(x=>x.language===o.lang.toLowerCase());
    const variants=o.finish==='Sin marca reverse'?['normal','holo']: [o.finish.toLowerCase()];
    const count=rows.filter(x=>variants.includes(x.variant)).reduce((a,x)=>a+Number(x.quantity),0);
    if(count)return (variants.length>1?'En CSV (normal/holo)':'En CSV')+' ×'+count;
    return rows.length?'Otra variante en CSV':'No figura en CSV en '+o.lang;
  }
  function mount(host) {
    host.innerHTML = `
      <style>
      #cm-seller-host {font-size:13px;color:#21324a}
      #cm-seller-host .controls {display:flex;flex-wrap:wrap;gap:8px;align-items:end;margin:10px 0}
      #cm-seller-host :is(input,select,button){padding:6px;border:1px solid #bbc6d4;border-radius:5px;font:inherit}
      #cm-seller-host button {background:#23304a;color:white;cursor:pointer}
      #cm-seller-host button:disabled {opacity:.5}
      #cm-seller-host article {padding:9px 0;border-bottom:1px solid #dde4ee}
      #cm-seller-host article{display:flex;align-items:center;gap:12px;flex-wrap:wrap}
      #cm-seller-host .sd-preview{display:grid;place-items:center;flex:0 0 53px;height:74px;font-size:11px;background:#eef2f6;border-radius:4px;color:#52637b;overflow:hidden}
      #cm-seller-host article img{width:53px;height:74px;object-fit:contain}
      #cm-seller-host article small{display:block;color:#546176}
      #cm-seller-host output {display:block;background:#edf3fa;padding:9px}
      </style>
      <div class="controls">
        <label>Vendedor o enlace<br><input id="sd-name" placeholder="Usuario de Cardmarket"></label>
        <label>Idioma<br><select id="sd-lang"><option value="">Todos</option>${languages.map(([code])=>'<option>'+code+'</option>').join('')}</select></label>
        <label>Estado<br><select id="sd-cond"><option value="">Todos</option><option>NM</option><option>EX</option><option>MT</option><option>GD</option><option>LP</option><option>PL</option><option>PO</option></select></label>
        <label>Desde €<br><input type="number" min="0" step=".01" value="0" style="width:76px" id="sd-min"></label>
        <button type="button" id="sd-run">Analizar</button><button type="button" id="sd-pause" disabled>Pausar</button>
      </div>
      <p>Comparamos ofertas de la primera página del mismo idioma, estado y acabado visible. Excluimos al vendedor analizado y los portes. La referencia usa precios anunciados, no ventas ni la tendencia de Cardmarket. Puede haber variantes sin marcar. Añadir al carrito comprueba la oferta y añade una unidad.</p>
      <output>Introduce un vendedor para empezar.</output>
      <div class="controls">
        <label>Margen +% <input id="sd-margin" type="number" min="0" max="100" value="5" style="width:65px"></label>
        <select id="sd-view" aria-label="Resultados"><option value="good">A precio o mejor</option><option value="all">Todas las valoradas</option><option value="unknown">Sin referencia</option></select>
        <select id="sd-sort" aria-label="Ordenar por"><option value="saving">Mayor ahorro €</option><option value="discount">Mayor descuento %</option><option value="low">Precio ascendente</option><option value="high">Precio descendente</option></select>
        <button type="button" id="sd-reset" hidden>Nuevo análisis</button>
      </div><small id="sd-csv"></small><div role="status" id="sd-feedback"></div><div id="sd-list"></div><button type="button" id="sd-more" hidden>Ver más</button>`;
    const get = id=>host.querySelector('#sd-'+id);
    get('name').value=sellerName(location.pathname);
    const preferences='cm_seller_filters_v1';
    try{
      const saved=JSON.parse(localStorage.getItem(preferences)||'{}');
      for(const id of ['lang','cond','min'])if(typeof saved[id]==='string')get(id).value=saved[id];
    }catch{}
    let job, controller, limit=40;
    let sets,adding=false;
    const data=window.CMMasterData;
    async function loadCollection(){
      const snap=await data?.getSnapshot?.();
      if(snap?.entries){
        sets=collectionIndex(snap.entries);
        get('csv').textContent='Colección · '+snap.filename+' · normal y holo agrupadas si no hay marca reverse';
        render();
      }else get('csv').textContent='Importa tu CSV en Master Sets para comparar con tu colección.';
    }
    loadCollection().catch(()=>{get('csv').textContent='CSV no disponible'});
    async function add(event,o){
      if(adding||o.added)return;
      adding=true;
      const status=get('feedback');
      get('reset').disabled=true;
      status.textContent='Comprobando '+o.name+' de '+job.seller+'…';
      o.busy=true;
      render();
      try{
        await window.CMSellerCart.add(event,o.path,()=>verifyOffer(o,job.seller));
        o.added=true;
        status.textContent='Añadida 1 × '+o.name+' · '+job.seller+' · '+money(o.cents);
      }catch(e){status.textContent=o.name+' · '+e.message}
      finally{
        o.feedback=status.textContent;
        o.busy=adding=false;
        get('reset').disabled=false;
        render();
      }
    }
    function render(message) {
      if(!job)return;
      if(message)job.message=message;
      const margin=Math.max(0,Math.min(100,Number(get('margin').value)));
      const good=o=>o.ref && o.cents*100<=o.ref*(100+margin);
      const mode=get('view').value;
      const rows=job.done.filter(o=>mode==='unknown'?!o.ref:mode==='all'?o.ref:good(o))
        .sort((a,b)=>{
          switch(get('sort').value){
            case 'low':return a.cents-b.cents;
            case 'high':return b.cents-a.cents;
            case 'discount':if(a.ref&&b.ref)return a.cents/a.ref-b.cents/b.ref;
          }
          return (b.ref-b.cents)-(a.ref-a.cents);
        });
      host.querySelector('output').textContent=job.message+' · Idioma '+(job.filters.lang||'Todos')+' · '+(job.filters.cond||'Todos los estados')+' · Desde '+money(job.filters.min)+' · '+job.pages+' pág. · '+job.total+' filas · '+job.done.length+' revisadas · '+job.skipped+' fuera de filtros · '+job.done.filter(good).length+' a precio o mejor · '+job.done.filter(o=>!o.ref).length+' sin referencia';
      const list=get('list');
      list.replaceChildren();
      for(const o of rows.slice(0,limit)){
        const line=document.createElement('article');
        const link=document.createElement(o.path?'a':'span');
        if(o.path){link.href=o.marketUrl||o.path;link.target='_blank';link.rel='noopener';}
        link.textContent=o.name;
        const diff=o.ref-o.cents;
        const detail=document.createElement('div');
        const price=o.cents?money(o.cents):'Precio desconocido';
        const min=o.min?' · Mín. otros '+money(o.min):'';
        const pct=o.ref?(o.cents/o.ref-1)*100:0;
        const label=!diff?'A precio de referencia':money(Math.abs(diff))+(diff>0?' por debajo':' por encima')+' ('+pct.toFixed(1)+' %)';
        detail.textContent=price+min+' · '+(o.ref?'Ref. '+money(o.ref)+' · '+label+' · '+o.count+' vendedores':
          o.reason||(o.count===1?'1 vendedor comparable':o.count+' vendedores comparables'));
        if(o.ref)detail.style.color=o.cents*100<=90*o.ref?'#006341':diff>=0?'#14618b':good(o)?'#955300':'#a02c27';
        line.append(showPicture(o));
        const body=document.createElement('div');
        body.style.flex='1 1 270px';
        const meta=document.createElement('small');
        meta.textContent=[o.lang,o.condition,o.finish,ownership(o,sets)].filter(Boolean).join(' · ');
        body.append(link,meta,detail);
        if(o.alternative&&o.alternative.cents<Math.max(o.min||0,o.cents)){
          const alt=o.alternative;
          const warning=document.createElement('div');
          warning.style.color='#955300';
          warning.textContent='Otro acabado · '+alt.finish+' desde '+money(alt.cents)+' · '+alt.name+' ('+o.lang+' '+o.condition+'). Excluido de la referencia.';
          body.append(warning);
        }
        if(o.count)body.append(comparison(o,job.seller));
        if(o.feedback){
          const note=document.createElement('small');
          note.textContent=o.feedback;
          body.append(note);
        }
        line.append(body);
        if(o.path&&o.key&&window.CMSellerCart){
          const button=document.createElement('button');
          button.type='button';
          button.disabled=adding||!!o.added;
          button.textContent=o.added?'✓ Añadida':o.busy?'Comprobando…':'Añadir al carrito';
          button.title='1 × '+o.name+' de '+job.seller+' por '+price;
          button.onclick=event=>add(event,o);
          line.append(button);
        }
        const source=document.createElement('a');
        source.href=o.page+(o.id?'#'+encodeURIComponent(o.id):'');
        source.target='_blank';source.rel='noopener';source.textContent=o.id?'Ver oferta':'Página del vendedor';
        body.append(source);
        list.append(line);
      }
      get('more').hidden=rows.length<=limit;
    }
    get('more').onclick=()=>{limit+=40;render()};
    for(const id of ['margin','view','sort'])get(id).oninput=()=>{limit=40;render()};
    get('pause').onclick=()=>controller?.abort();
    get('reset').onclick=()=>{
      const values=['lang','cond','min'].map(id=>[id,get(id).value]);
      host.replaceChildren();mount(host);
      for(const [id,value] of values)get(id).value=value;
    };
    get('run').onclick=async()=>{
      if(controller)return;
      if(!job){
        const seller=sellerName(get('name').value);
        if(!seller||!get('min').checkValidity()){host.querySelector('output').textContent='Revisa el vendedor y el precio mínimo.';return}
        const url=new URL('/es/Pokemon/Users/'+encodeURIComponent(seller)+'/Offers/Singles',location.origin);
        url.searchParams.set('sortBy','name_asc');
        const filters={lang:get('lang').value,cond:get('cond').value,min:Math.round(Number(get('min').value)*100)};
        try{localStorage.setItem(preferences,JSON.stringify({...filters,min:get('min').value}))}catch{}
        job={seller,filters,url:url.href,path:url.pathname,seen:new Set(),pages:0,total:0,skipped:0,queue:[],done:[],cache:new Map(),last:0};
        for(const id of ['name','lang','cond','min'])get(id).disabled=true;
      }
      controller=new AbortController();
      const signal=controller.signal;
      get('run').disabled=get('reset').hidden=true;
      get('pause').disabled=false;
      async function request(url){
        signal.throwIfAborted();
        const delay=Math.max(1800,Number(document.querySelector('#cm-page-delay')?.value)||2800);
        const wait=job.last+delay-Date.now();
        if(wait>0)await new Promise(resolve=>setTimeout(resolve,wait));
        signal.throwIfAborted();
        job.last=Date.now();
        return read(url,signal);
      }
      try{
        while(job.url||job.queue.length){
          signal.throwIfAborted();
          if(!job.queue.length){
            render('Leyendo página '+(job.pages+1));
            const doc=await request(job.url);
            const items=inventory(doc);
            if(!items.length)throw Error('Inventario vacío o formato desconocido');
            const fingerprint=JSON.stringify(items.map(o=>[o.id,o.path,o.key,o.cents]));
            if(job.seen.has(fingerprint))throw Error('Página repetida');
            const next=doc.querySelector('a[rel="next"][href],a[aria-label="Siguiente página"][href],a[aria-label="Next page"][href],.pagination .next:not(.disabled) a[href]')?.getAttribute('href');
            const url=next?new URL(next,job.url):null;
            if(url&&(url.origin!==location.origin||url.pathname.toLowerCase()!==job.path.toLowerCase()))throw Error('Enlace de paginación inesperado');
            job.seen.add(fingerprint);
            job.pages++;
            job.total+=items.length;
            for(const item of items)item.page=job.url;
            job.url=url?.href;
            job.queue=items.filter(o=>accepts(o,job.filters));
            job.skipped+=items.length-job.queue.length;
          }
          while(job.queue.length){
            const item=job.queue[0];
            if(!item.path||!item.key)item.reason='Datos incompletos o edición especial';
            else{
              const url=new URL(item.path,location.origin);
              const id=languages.find(([code])=>code===item.lang)?.[2];
              if(id)url.searchParams.set('language',id);
              item.marketUrl=url.href;
              const key=url.href+'|'+item.key;
              if(!job.cache.has(key)){
                render('Valorando '+item.name);
                const doc=await request(url.href);
                const images=pictures(doc,true);
                for(const other of new Map(job.queue.filter(o=>o.path===item.path&&o.lang===item.lang&&o.key).map(o=>[o.key,o])).values())
                  job.cache.set(url.href+'|'+other.key,reference(doc,other,job.seller,images));
              }
              Object.assign(item,job.cache.get(key));
            }
            job.done.push(job.queue.shift());
          }
        }
        job.complete=true;
        render('Fin del listado visible');
      }catch(e){render(signal.aborted?'Pausado':'Interrumpido · '+e.message)}
      finally{
        controller=null;
        get('pause').disabled=true;
        get('run').disabled=!!job.complete;
        get('run').textContent=job.complete?'Finalizado':'Continuar';
        get('reset').hidden=false;
      }
    };
  }
  window.CMSellerDeals={mount};
})();
