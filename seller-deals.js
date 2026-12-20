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
  function inventory(doc) {
    return [...doc.querySelectorAll('.article-row,[id^="stockRow"]')].map(row=>{
      const a = row.querySelector('a[href*="/Pokemon/Products/Singles/"]');
      const url = new URL(a?.getAttribute('href')||'/',location.origin);
      const path = url.origin===location.origin && /^\/\w+\/Pokemon\/Products\/Singles\/[^/]+\/[^/]+/.test(url.pathname)?url.pathname:'';
      const name = a?.textContent.trim() || path.split('/').pop() || 'Carta sin identificar';
      return {...parse(row),path,name,id:row.id};
    });
  }
  function reference(doc,item,seller) {
    const others = new Map();
    for(const row of doc.querySelectorAll('.article-row')) {
      const who = sellerName(row.querySelector('a[href*="/Users/"]')?.getAttribute('href')||'').toLowerCase();
      if(!who || who===seller.toLowerCase())continue;
      const offer = parse(row);
      if(!item.key || offer.key!==item.key)continue;
      others.set(who,Math.min(others.get(who)??Infinity,offer.cents));
    }
    const prices = [...others.values()].sort((a,b)=>a-b);
    return {count:prices.length,ref:prices.length>=3?prices[1]:null};
  }
  async function read(url,signal) {
    const res = await fetch(url,{credentials:'same-origin',signal:AbortSignal.any([signal,AbortSignal.timeout(30000)])});
    if(!res.ok)throw Error('HTTP '+res.status);
    const html = await res.text();
    if(/just a moment|verify you are human|checking your browser|cf-chl-|<title>[^<]*captcha/i.test(html))throw Error('Verificación de Cardmarket');
    if(res.url && new URL(res.url).pathname.toLowerCase()!==new URL(url).pathname.toLowerCase())throw Error('Redirección inesperada');
    return new DOMParser().parseFromString(html,'text/html');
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
      #cm-seller-host output {display:block;background:#edf3fa;padding:9px}
      </style>
      <div class="controls">
        <label>Vendedor o enlace<br><input id="sd-name" placeholder="Usuario de Cardmarket"></label>
        <label>Idioma<br><select id="sd-lang"><option value="">Todos</option>${languages.map(([code])=>'<option>'+code+'</option>').join('')}</select></label>
        <label>Estado<br><select id="sd-cond"><option value="">Todos</option><option>NM</option><option>EX</option><option>MT</option><option>GD</option><option>LP</option><option>PL</option><option>PO</option></select></label>
        <label>Desde €<br><input type="number" min="0" step=".01" value="0" style="width:76px" id="sd-min"></label>
        <button type="button" id="sd-run">Analizar</button><button type="button" id="sd-pause" disabled>Pausar</button>
      </div>
      <p>Referencia sin portes · mediana de los tres vendedores más baratos de la primera página, excluido el tuyo. Misma ficha, idioma, estado y acabado visible. Puede haber variantes sin marcar. Cada ficha e idioma puede requerir una consulta. Puedes pausar y continuar mientras mantengas abierta la página.</p>
      <output>Introduce un vendedor para empezar.</output>
      <div class="controls">
        <label>Margen +% <input id="sd-margin" type="number" min="0" max="100" value="5" style="width:65px"></label>
        <select id="sd-view" aria-label="Resultados"><option value="good">A precio o mejor</option><option value="all">Todas las valoradas</option><option value="unknown">Sin referencia</option></select>
        <button type="button" id="sd-reset" hidden>Nuevo análisis</button>
      </div><div id="sd-list"></div><button type="button" id="sd-more" hidden>Ver más</button>`;
    const get = id=>host.querySelector('#sd-'+id);
    get('name').value=sellerName(location.pathname);
    let job, controller, limit=40;
    function render(message) {
      if(!job)return;
      if(message)job.message=message;
      const margin=Math.max(0,Math.min(100,Number(get('margin').value)));
      const good=o=>o.ref && o.cents*100<=o.ref*(100+margin);
      const mode=get('view').value;
      const rows=job.done.filter(o=>mode==='unknown'?!o.ref:mode==='all'?o.ref:good(o))
        .sort((a,b)=>(b.ref-b.cents)-(a.ref-a.cents));
      host.querySelector('output').textContent=job.message+' · '+job.pages+' pág. · '+job.total+' filas · '+job.done.length+' revisadas · '+job.skipped+' fuera de filtros · '+job.done.filter(good).length+' a precio o mejor · '+job.done.filter(o=>!o.ref).length+' sin referencia';
      const list=get('list');
      list.replaceChildren();
      for(const o of rows.slice(0,limit)){
        const line=document.createElement('article');
        const link=document.createElement(o.path?'a':'span');
        if(o.path){link.href=o.path;link.target='_blank';link.rel='noopener';}
        link.textContent=o.name;
        const diff=o.ref-o.cents;
        const detail=document.createElement('div');
        detail.textContent=(o.cents?money(o.cents):'Precio desconocido')+' · '+(o.ref?
          'Ref. '+money(o.ref)+' · '+money(Math.abs(diff))+(diff>=0?' por debajo':' por encima')+' ('+((o.cents/o.ref-1)*100).toFixed(1)+' %) · '+o.count+' vendedores':
          o.reason||(o.count===1?'1 vendedor comparable':o.count+' vendedores comparables'));
        if(o.ref)detail.style.color=good(o)?'#076849':'#a03e25';
        line.append(link,' · '+[o.lang,o.condition,o.finish].filter(Boolean).join(' · '),detail);
        list.append(line);
      }
      get('more').hidden=rows.length<=limit;
    }
    get('more').onclick=()=>{limit+=40;render()};
    for(const id of ['margin','view'])get(id).oninput=()=>{limit=40;render()};
    get('pause').onclick=()=>controller?.abort();
    get('reset').onclick=()=>{host.replaceChildren();mount(host)};
    get('run').onclick=async()=>{
      if(controller)return;
      if(!job){
        const seller=sellerName(get('name').value);
        if(!seller||!get('min').checkValidity()){host.querySelector('output').textContent='Revisa el vendedor y el precio mínimo.';return}
        const url=new URL('/es/Pokemon/Users/'+encodeURIComponent(seller)+'/Offers/Singles',location.origin);
        url.searchParams.set('sortBy','name_asc');
        job={seller,url:url.href,path:url.pathname,seen:new Set(),pages:0,total:0,skipped:0,queue:[],done:[],cache:new Map(),last:0};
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
            job.url=url?.href;
            job.queue=items.filter(o=>(!get('lang').value||o.lang===get('lang').value)&&(!get('cond').value||o.condition===get('cond').value)&&o.cents>=Math.round(Number(get('min').value)*100));
            job.skipped+=items.length-job.queue.length;
          }
          while(job.queue.length){
            const item=job.queue[0];
            if(!item.path||!item.key)item.reason='Datos incompletos o edición especial';
            else{
              const url=new URL(item.path,location.origin);
              const id=languages.find(([code])=>code===item.lang)?.[2];
              if(id)url.searchParams.set('language',id);
              const key=url.href+'|'+item.key;
              if(!job.cache.has(key)){
                render('Valorando '+item.name);
                const doc=await request(url.href);
                for(const other of new Map(job.queue.filter(o=>o.path===item.path&&o.lang===item.lang&&o.key).map(o=>[o.key,o])).values())
                  job.cache.set(url.href+'|'+other.key,reference(doc,other,job.seller));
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
