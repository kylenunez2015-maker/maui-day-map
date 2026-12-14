// End-to-end checks of what you see and tap, in a headless browser with a fixed clock.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { startServer, launch, openPage, openPageIn, inPage, openGroup } from './helpers.mjs';

let srv, browser;
before(async()=>{ srv=await startServer(); browser=await launch(); });
after(async()=>{ await browser?.close(); srv?.server.close(); });
const headings = page => page.$$eval('#pbody > .sec .sech h3', els=>els.map(e=>e.textContent.trim()));
const section = (page,name) => page.locator('#pbody > .sec',{has:page.locator('h3',{hasText:name})});

describe('the brief', ()=>{
  test('sections are in the agreed order', async()=>{
    const page=await openPage(browser, srv.url);
    assert.deepEqual(await headings(page), ['South Maui Activities','Community events','Beaches','Surf','Snorkel','Weather','Night sky']);
    await page.context().close();
  });
  test('Kīhei leads the weather, with a 5-day strip and other towns below', async()=>{
    const page=await openPage(browser, srv.url); await page.waitForSelector('.wxhome');
    assert.match(await page.locator('.wxhome').innerText(), /Kīhei\s*76°/);
    assert.equal(await page.locator('.wx5 > div').count(), 5);
    assert.equal(await page.locator('.wxchip').count(), 13, '14 towns minus Kīhei');
    assert.match(await page.locator('button.plabel.town',{hasText:'Kīhei'}).innerText(), /76°/, 'temperature on the map label');
    await page.context().close();
  });
  test('weather failure shows a retry button, and retry recovers', async()=>{
    const page=await openPage(browser, srv.url, {weather:'fail'});
    await page.waitForSelector('[data-wx-retry]', {timeout:8000});
    assert.ok(page.requests.weather>=2, 'it retried once before giving up');
    await page.route('**/api.open-meteo.com/**', async r=>{ const { weatherFor }=await import('./helpers.mjs'); r.fulfill({contentType:'application/json', body:JSON.stringify(weatherFor(r.request().url()))}); });
    await page.click('[data-wx-retry]'); await page.waitForSelector('.wxhome');
    await page.context().close();
  });
  test('every section starts closed; opening one lasts for the visit, not across a reload', async()=>{
    const page=await openPage(browser, srv.url, {openAll:false});
    const classes=await page.$$eval('#pbody > .sec', els=>els.map(e=>e.className));
    assert.ok(classes.length>=7 && classes.every(c=>/collapsed/.test(c)), classes.join());
    await section(page,'Surf').locator('.sech').click();
    assert.equal(await section(page,'Surf').getAttribute('class'), 'sec');
    await inPage(page, m=>m.renderAll());
    assert.equal(await section(page,'Surf').getAttribute('class'), 'sec', 'stays open when the brief re-renders');
    await page.reload(); await page.waitForSelector('#pbody .sec');
    assert.match(await section(page,'Surf').getAttribute('class'), /collapsed/);
    await page.context().close();
  });
  test('Look Ahead shows five day buttons and switches the brief', async()=>{
    const page=await openPage(browser, srv.url);
    await page.click('#vAhead'); assert.equal(await page.locator('.day').count(), 5);
    await page.locator('.day').nth(4).click();
    assert.match(await page.locator('#ptitle').innerText(), /Friday · Dec 4/);
    await page.click('[data-evtab=recurring]');                                  // weekly venue schedules live under Recurring
    assert.match(await section(page,'Community events').innerText(), /Whalers Village activities/);
    await page.context().close();
  });
  test('Look Ahead shows estimated surf, marked ≈, past the NWS forecast', async()=>{
    const page=await openPage(browser, srv.url);
    await page.waitForFunction(()=>window.__mdm.S.swell);
    await inPage(page, m=>{ m.S.surf={issued:'x', days:{'2026-11-29':{north:{am:'6-8',pm:'6-8'},west:{am:'1-2',pm:'1-2'},south:{am:'2-4',pm:'2-4'},east:{am:'6-8',pm:'6-8'}}}}; m.renderAll(); });
    await page.click('#vAhead'); await page.locator('.day').nth(3).click();       // Thu Dec 3
    const surf=section(page,'Surf');
    assert.match(await surf.innerText(), /Model estimate/); assert.match(await surf.innerText(), /NWS doesn’t forecast this far out/);
    assert.match(await surf.locator('.row',{hasText:'The Cove'}).innerText(), /≈2-4′/);
    await surf.locator('.row',{hasText:'The Cove'}).click();
    assert.match(await page.locator('.big').innerText(), /≈2-4′[\s\S]*estimated from the swell model/);
    await page.context().close();
  });
  test('restaurant events sit under their own tab', async()=>{
    const page=await openPage(browser, srv.url);
    await inPage(page, m=>{ m.S.events={items:[
      {id:'r1',title:'Trivia night',place:'Test Brewery',town:'Kīhei',category:'restaurant',days:['2026-11-29'],sort:1900,lat:20.74,lng:-156.44},
      {id:'c1',title:'Craft fair',place:'Test Park',town:'Kīhei',days:['2026-11-29'],sort:900,lat:20.74,lng:-156.44}]}; m.renderAll(); });
    const ev=section(page,'Community events');
    assert.doesNotMatch(await ev.innerText(), /Trivia night/); assert.match(await ev.innerText(), /Craft fair/);
    await page.click('[data-evtab=restaurants]');
    assert.match(await ev.innerText(), /Trivia night/); assert.doesNotMatch(await ev.innerText(), /Craft fair/);
    await page.context().close();
  });
  test('markets and weekly events sit under Recurring, so Community shows one-time events', async()=>{
    const page=await openPage(browser, srv.url);
    await inPage(page, m=>{ m.S.events={items:[
      {id:'c1',title:'Iration concert',place:'MACC',town:'Kahului',days:['2026-11-29'],sort:1900,lat:20.88,lng:-156.46},
      {id:'m1',title:'Sunday farmers market',place:'Test Park',town:'Kīhei',days:['2026-11-29'],sort:800,lat:20.74,lng:-156.44}]}; m.renderAll(); });
    const ev=section(page,'Community events');
    const tabs=await ev.locator('[data-evtab]').allInnerTexts();
    assert.deepEqual(tabs.map(t=>t.replace(/\s+\d+$/,'')), ['Community','Recurring','Restaurants']);
    assert.match(await ev.innerText(), /Iration concert/); assert.doesNotMatch(await ev.innerText(), /farmers market/);
    await page.click('[data-evtab=recurring]');
    assert.match(await ev.innerText(), /Sunday farmers market/); assert.doesNotMatch(await ev.innerText(), /Iration/);
    await page.context().close();
  });
});

describe('beaches', ()=>{
  test('each beach shows its tides: from Mākena, Kahului or Hāna by coast, in the list and on its card', async()=>{
    const page=await openPage(browser, srv.url, {openAll:false, now:'2026-12-13T20:00:00Z'});   // Sun Dec 13, 10 AM HST (inside data/tides.json)
    const sec=section(page,'Beaches'); await sec.locator('.sech').click();
    const zone=z=>sec.locator(`details.bzone[data-keep="zone:${z}"]`);
    await zone('south').locator('> summary').click();
    const k3=zone('south').locator('details.beach[data-keep="all:kam3"]'); await k3.locator('summary .nm').click();
    const tide=await k3.locator('.btide').innerText();
    assert.match(tide, /Tides today[\s\S]*(Rising|Falling) now/); assert.match(tide, /(Low|High) \d{1,2}(:\d\d)?[ap] · -?\d\.\d ft/); assert.match(tide, /NOAA · Mākena/);
    // the same times as Mākena's predictions for the day
    const mk=await inPage(page, m=>{ const P=m.preds('makena'), s0=m.dayStart('2026-12-13'); return P.filter(p=>p.t>=s0&&p.t<s0+864e5).length; });
    assert.equal(await k3.locator('.btide .tchip').count(), mk);
    // north uses Kahului, west the nearest (Mākena, flagged), east Hāna straight from NOAA
    await zone('north').locator('> summary').click(); await zone('north').locator('details.beach[data-keep="all:kanaha"] summary .nm').click();
    assert.match(await zone('north').locator('details.beach[data-keep="all:kanaha"] .btide').innerText(), /NOAA · Kahului/);
    await zone('west').locator('> summary').click(); const wb=zone('west').locator('details.beach').first(); await wb.locator('summary .nm').click();
    assert.match(await wb.locator('.btide').innerText(), /NOAA · Mākena \(nearest station\)/);
    await page.waitForFunction(()=>window.__mdm.S.hanaTides?.predictions?.length>0);
    assert.equal(page.requests.noaa, 1);
    await zone('east').locator('> summary').click(); const eb=zone('east').locator('details.beach[data-keep="all:waianapanapa"]'); await eb.locator('summary .nm').click();
    assert.match(await eb.locator('.btide').innerText(), /NOAA · Hāna/);
    const [hana,kah]=await inPage(page, m=>[m.preds('hana')[0].t, m.preds('kahului')[0].t]); assert.equal(hana-kah, 30*6e4, 'Hāna’s own predictions');
    // the card from the map: chart, highs and lows, the next days, and the source
    await zone('south').locator('details.beach[data-keep="all:wailea"] summary .nm').click();
    await zone('south').locator('details.beach[data-keep="all:wailea"] [data-go="beach:wailea"]').click();
    assert.equal(await page.locator('#pbody svg.tchart').count(), 1);
    const card=await page.textContent('#pbody');
    assert.match(card, /🌊 Tides[\s\S]*(Low|High)[\s\S]*Mon Dec 14/); assert.match(card, /NOAA tide predictions, Mākena \(station 1615202\)/);
    assert.deepEqual(page.errors, []);
    await page.context().close();
    // every beach's card has tides, in Kamaʻāina and on a visitor's map, with a one-line summary at the top for the phone preview
    for(const storage of [{}, {'mdm-mode':'visitor'}]){
      const p=await openPage(browser, srv.url, {openAll:false, now:'2026-12-13T20:00:00Z', storage});
      await p.waitForFunction(()=>window.__mdm.S.tides && window.__mdm.S.hanaTides);
      const missing=await inPage(p, async m=>{ const out=[]; for(const b of m.BEACHES){ m.select({type:'beach',id:b.id}); await new Promise(r=>setTimeout(r,10));
        const pb=document.getElementById('pbody'); if(!pb.querySelector('svg.tchart') || !/^🌊 (Rising|Falling) · -?\d\.\d ft · next (Low|High) /.test(pb.querySelector('.btline')?.textContent||'')) out.push(b.id); } return out; });
      assert.deepEqual(missing, [], JSON.stringify(storage)+': beach cards without tides');
      await p.context().close();
    }
    // if NOAA can't be reached, East Maui beaches fall back to Kahului (Hāna's reference station)
    const p2=await openPage(browser, srv.url, {openAll:false, now:'2026-12-13T20:00:00Z', tides:'fail'});
    await p2.waitForFunction(()=>window.__mdm.S.tides);
    assert.match(await inPage(p2, m=>m.beachTides(m.BEACHES.find(b=>b.id==='waianapanapa'), '2026-12-13')), /Kahului/);
    await p2.context().close();
  });

  test('Beaches: South Maui zone, amenities per beach, favorites, and tides inside the section', async()=>{
    const page=await openPage(browser, srv.url, {openAll:false});
    const sec=section(page,'Beaches');
    await sec.locator('.sech').click();
    assert.equal(await page.getAttribute('.lyr[data-l="beach"]','aria-pressed'), 'true', 'opening Beaches shows them on the map');
    assert.ok(await sec.locator('.subh',{hasText:'Tides'}).isVisible(), 'tides live under Beaches now');
    assert.deepEqual(await sec.locator('.subh ~ .row .nm').evaluateAll(e=>e.map(x=>x.firstChild.textContent.trim())), ['Nakalele Blowhole'], 'only Nakalele under Tides');
    assert.equal(await page.locator('#pbody > .sec h3',{hasText:/^Tides$/}).count(), 0, 'no separate Tides section');
    const zone=sec.locator('details.bzone[data-keep="zone:south"]');
    assert.equal(await zone.getAttribute('open'), null, 'zones start closed');
    await zone.locator('> summary').click();
    assert.equal(await zone.locator('details.beach[data-keep^="all:"]').count(), 18);
    assert.match(await zone.innerText(), /Low tide today[\s\S]*(South Maui low tide|No daytime low tide)/i, 'the South Maui tide schedule sits in the South zone');
    const k3=zone.locator('details.beach[data-keep="all:kam3"]');
    await k3.locator('summary .nm').click();
    const facts=await k3.locator('.bfacts').innerText();
    assert.match(facts, /Lifeguard: On duty/); assert.match(facts, /82 spaces/); assert.match(facts, /Three outdoor showers/);
    assert.match(await zone.locator('details.beach[data-keep="all:bigbeach"] .bfacts').textContent(), /\$10 per car/);
    const k1=await zone.locator('details.beach[data-keep="all:kam1"]').textContent();
    assert.match(k1, /Paid for visitors/); assert.match(k1, /Park Maui[\s\S]*residents only before 10 AM/); assert.match(k1, /Parking rules/);
    assert.match(await zone.locator('details.beach[data-keep="all:kam2"]').textContent(), /Free parking/, 'Kamaʻole II stays free');
    const counts=await sec.locator('details.bzone').evaluateAll(z=>z.map(x=>x.dataset.keep+'='+x.querySelectorAll('details.beach[data-keep^="all:"]').length));
    assert.deepEqual(counts, ['zone:south=18','zone:west=11','zone:north=5','zone:east=4']);
    assert.match(await sec.locator('details.beach[data-keep="all:kanaha"] .bfacts').textContent(), /Lifeguard: Lifeguard station staffed 8 AM – 5 PM/);
    assert.match(await sec.locator('details.beach[data-keep="all:waianapanapa"] .bfacts').textContent(), /Reservations required/);
    // favorite it: the star doesn't open or close the row, and it shows up under Favorites and on the map
    await k3.locator('[data-fav]').click();
    assert.deepEqual(await page.evaluate(()=>JSON.parse(localStorage.getItem('mdm-favbeach'))), ['kam3']);
    assert.match(await zone.locator('.bfav').innerText(), /Kamaʻole Beach Park III/);
    assert.equal(await page.locator('details.beach[data-keep="all:kam3"]').getAttribute('open'), '', 'still open after the redraw');
    assert.ok(await page.evaluate(()=>window.__mdm.S.loaded ? document.querySelectorAll('.mk.fav').length===1 : true));
    // the card from the map, with Add to favorites
    await page.locator('details.beach[data-keep="all:wailea"] summary .nm').click();
    await page.locator('details.beach[data-keep="all:wailea"] [data-go="beach:wailea"]').click();
    assert.match(await page.textContent('#ptitle'), /Wailea Beach/);
    assert.match(await page.textContent('#pbody'), /Restrooms: Yes/);
    await page.click('#pbody [data-fav="wailea"]');
    assert.deepEqual(await page.evaluate(()=>JSON.parse(localStorage.getItem('mdm-favbeach'))), ['kam3','wailea']);
    assert.deepEqual(page.errors, []);
    await page.context().close();
  });
  test('the Beaches map button asks which zone, then zooms there; Hide beaches turns them off', async()=>{
    const page=await openPage(browser, srv.url, {openAll:false});
    await page.waitForFunction(()=>window.__mdm.S.loaded, null, {timeout:15000}).catch(()=>{});
    await page.evaluate(()=>{ window.__fit=[]; const m=window.__mdm.map; if(!m) return; const f=m.fitBounds.bind(m); m.fitBounds=(b,o)=>{ window.__fit.push(b); return f(b,o); }; });
    await page.click('.lyr[data-l="beach"]');
    assert.deepEqual(await page.locator('#beachMenu [data-bzone]').evaluateAll(e=>e.map(x=>x.querySelector('b').textContent)), ['South','West','North','East']);
    assert.equal(await page.getAttribute('.lyr[data-l="beach"]','aria-pressed'), 'false', 'just opening the menu changes nothing');
    await page.click('#beachMenu [data-bzone="west"]');
    assert.equal(await page.locator('#beachMenu').count(), 0);
    assert.equal(await page.getAttribute('.lyr[data-l="beach"]','aria-pressed'), 'true');
    if(await page.evaluate(()=>!!window.__mdm.map)) assert.deepEqual(await page.evaluate(()=>window.__fit[0]), await page.evaluate(()=>window.__mdm.BEACH_ZONES.west.bounds), 'zooms to the West Side');
    await page.click('.lyr[data-l="beach"]'); await page.click('#beachMenu [data-bzone="south"]');
    assert.equal(await page.getAttribute('details.bzone[data-keep="zone:south"]','open'), '', 'the sidebar opens to that zone');
    // only that zone: on the map and in the sidebar, with a way back to all zones
    assert.deepEqual(await page.evaluate(()=>[...document.querySelectorAll('.mk[aria-label$="(beach)"]')].filter(e=>!e.classList.contains('hide')).length), await page.evaluate(()=>window.__mdm.S.loaded ? window.__mdm.BEACHES.filter(b=>b.zone==='south').length : 0));
    assert.equal(await page.locator('details.bzone').count(), 1);
    await page.click('[data-bzone-all]');
    assert.equal(await page.locator('details.bzone').count(), 4);
    await page.click('.lyr[data-l="beach"]'); await page.click('#beachMenu [data-bzone="south"]');
    await page.click('.lyr[data-l="beach"]');
    assert.equal(await page.getAttribute('#beachMenu [data-bzone="south"]','aria-current'), 'true');
    await page.click('#beachMenu [data-bzone="off"]');
    assert.equal(await page.getAttribute('.lyr[data-l="beach"]','aria-pressed'), 'false');
    // tapping elsewhere closes the menu
    await page.click('.lyr[data-l="beach"]'); await page.click('#pbody', {position:{x:10,y:10}});
    assert.equal(await page.locator('#beachMenu').count(), 0);
    assert.deepEqual(page.errors, []);
    await page.context().close();
  });
});

describe('wind and town highlights', ()=>{
  test('wind report under Surf: per shore, with offshore / onshore and gusts', async()=>{
    const page=await openPage(browser, srv.url);
    const t=(await section(page,'Surf').innerText()).split('💨 Wind')[1].split('🛟 Buoys')[0];
    // fixture: 12 mph from the NE (45°), gusts 18, at every town
    assert.match(t, /South shore\s*Kīhei · Wailea · 12 mph from the NE, gusts 18\s*Offshore/);
    assert.match(t, /North shore\s*Pāʻia · Hoʻokipa · 12 mph from the NE, gusts 18\s*Onshore/);
    assert.match(t, /East side\s*Hāna · 12 mph from the NE, gusts 18\s*Onshore/);
    assert.deepEqual(await inPage(page, m=>[m.windRel(60,255), m.windRel(250,255), m.windRel(160,255), m.windRate(5,'onshore').t, m.windRate(30,'offshore').t, m.windRate(12,'cross-shore').t]),
      ['offshore','onshore','cross-shore','Light','Very windy','Cross-shore']);
    await page.click('#vAhead'); await page.locator('.day').nth(1).click();
    assert.match(await section(page,'Surf').innerText(), /💨 Wind\s*forecast peak[\s\S]*South shore/);
    await page.context().close();
  });
  test('town cards list highlights (no Road to Hāna stops yet)', async()=>{
    const page=await openPage(browser, srv.url);
    await inPage(page, m=>window.__mdm.S && true);
    await page.evaluate(()=>{ document.querySelector('[data-go="town:Kula"]')?.click(); });
    await page.waitForFunction(()=>/Kula/.test(document.getElementById('ptitle').textContent));
    const body=await page.textContent('#pbody');
    assert.match(body, /Town highlights[\s\S]*Aliʻi Kula Lavender[\s\S]*Kula Country Farms/);
    const href=await page.getAttribute('a.row.hl','href'); assert.match(href, /^https:\/\/www\.google\.com\/maps\/search\/\?api=1&query=Ali/);
    assert.deepEqual(await inPage(page, m=>['Hāna','Keʻanae','Kaupō'].filter(t=>m.TOWN_HL[t])), []);
    await page.context().close();
  });
});

describe('spot surf forecast', ()=>{
  test('spot forecast is the headline number, with NWS as a cross-check, a 7-day outlook and “How was it?”', async()=>{
    const page=await openPage(browser, srv.url, {spots:'ok'});
    await page.waitForFunction(()=>window.__mdm.S.spots);
    await inPage(page, m=>{ m.S.surf={...(m.S.surf||{}), days:{...(m.S.surf?.days||{}), '2026-11-29':{south:{am:'1-3',pm:'1-3'}}}}; m.renderAll(); });
    const surf=section(page,'Surf');
    assert.match(await surf.locator('.row',{hasText:'The Cove'}).innerText(), /1-2′/);
    await surf.locator('.row',{hasText:'The Cove'}).click();
    const body=()=>page.textContent('#pbody');
    assert.match(await body(), /1-2′\s*this afternoon · spot forecast, face height/);
    assert.match(await body(), /S 1\.2 ft @ 12s \(main swell reaching this break\)/);
    assert.match(await body(), /NWS shore-wide\s*1-3 \/ 1-3 ft/);
    assert.match(await body(), /7-day spot forecast/);
    await page.click('[data-cal="cove"][data-f="1.15"]'); await page.click('[data-cal="cove"][data-f="1.15"]');
    assert.equal(await inPage(page, m=>JSON.parse(localStorage.getItem('mdm-surfcal-v1')).cove.n), 2);
    assert.match(await body(), /Adjusted 2 times on this device \(×1\.32\)/);
    await page.click('[data-cal-reset="cove"]');
    assert.match(await body(), /Your reports stay on this device/);
    assert.deepEqual(page.errors, []);
    await page.context().close();
  });
  test('without the spot model, the NWS numbers show as before', async()=>{
    const page=await openPage(browser, srv.url);
    await section(page,'Surf').locator('.row',{hasText:'The Cove'}).click();
    assert.doesNotMatch(await page.textContent('#pbody'), /spot forecast/);
    await page.context().close();
  });
});

describe('robustness', ()=>{
  test('the brief appears even when the map can’t finish loading (e.g. a background tab)', async()=>{
    const ctx=await browser.newContext(); await ctx.route('**/geo.json', ()=>{});   // never answers, so the map never loads
    const { openPageIn }=await import('./helpers.mjs'); const page=await openPageIn(ctx, srv.url);
    assert.equal(await page.evaluate(()=>window.__mdm.S.loaded), false);
    assert.deepEqual((await headings(page)).slice(0,4), ['South Maui Activities','Community events','Beaches','Surf']);
    await ctx.close();
  });
});

describe('buoys', ()=>{
  test('Today shows each shore’s translation and every buoy, with Maui’s offline buoys greyed out', async()=>{
    const page=await openPage(browser, srv.url); await page.waitForFunction(()=>window.__mdm.S.buoys?.byId);
    const t=(await section(page,'Surf').innerText()).split('🛟 Buoys')[1]||'';   // buoys sit at the bottom of the Surf section
    assert.match(t, /North shore[\s\S]*NNE 8\.4 ft @ 11s at Waimea Bay[\s\S]*≈8-14′/);
    assert.match(t, /South shore[\s\S]*SSE 2\.4 ft @ 14s at Pearl Harbor[\s\S]*≈3-6′/);
    assert.match(t, /West shore\s*No swell aimed this way/);
    assert.match(t, /Pauwela, Maui\s*Offline since Oct 13/); assert.match(t, /Lānaʻi Southwest\s*Offline since Jul 12/);
    assert.match(t, /Waimea Bay, Oʻahu\s*45 min ago/);
    assert.match(t, /Buoy readings\s*Pauwela[\s\S]*Lānaʻi Southwest[\s\S]*Waimea Bay[\s\S]*Mokapu Point[\s\S]*Pearl Harbor[\s\S]*Hilo/i, 'Maui buoys listed first');
    await page.click('#vAhead');
    assert.doesNotMatch(await section(page,'Surf').innerText(), /🛟 Buoys/, 'buoys are live readings, so only on Today');
    await page.context().close();
  });
  test('if the buoy server is down the brief says so instead of breaking', async()=>{
    const page=await openPage(browser, srv.url, {buoys:'fail'}); await page.waitForFunction(()=>window.__mdm.S.buoys?.failed);
    assert.match(await section(page,'Surf').innerText(), /Buoy readings didn’t load/);
    await page.context().close();
  });
});

describe('Snorkel Store report', ()=>{
  test('before the day’s report: “Updates daily at 8 AM” with a link to the store', async()=>{
    const page=await openPage(browser, srv.url, {snorkel:'fail'});
    const sn=section(page,'Snorkel');
    assert.match(await sn.innerText(), /Updates daily at 8 AM at The Snorkel Store/);
    assert.equal(await sn.locator('a',{hasText:'The Snorkel Store'}).getAttribute('href'), 'https://thesnorkelstore.com/maui-snorkeling-conditions-reports/');
    await page.context().close();
  });
  test('fetches today’s report once, then reuses it on reload', async()=>{
    const page=await openPage(browser, srv.url, {now:'2026-11-30T19:00:00Z'});   // Mon 9 AM
    const sn=section(page,'Snorkel'); await page.waitForFunction(()=>/8\.5/.test(document.querySelector('#pbody').innerText));
    assert.match(await sn.innerText(), /Test summary sentence one/);
    assert.equal(page.requests.snorkel, 1);
    await page.reload(); await page.waitForSelector('#pbody .sec'); await page.waitForTimeout(1500);
    assert.equal(page.requests.snorkel, 1, 'no second fetch once today’s report is saved');
    await section(page,'Snorkel').locator('.sech').click();
    assert.match(await section(page,'Snorkel').innerText(), /8\.5/);
    await page.context().close();
  });
});

describe('cards', ()=>{
  test('tapping a town opens its weather card with a 5-day forecast', async()=>{
    const page=await openPage(browser, srv.url); await page.waitForSelector('.wxhome');
    await page.locator('button.plabel.town',{hasText:'Kula'}).evaluate(e=>e.click());
    assert.equal(await page.locator('#ptitle').innerText(), 'Kula');
    assert.equal(await page.locator('.wxd').count(), 5);
    await page.context().close();
  });
  test('Stargazing opens with Haleakalā summit weather: now, tonight and tomorrow night', async()=>{
    const page=await openPage(browser, srv.url); await page.waitForFunction(()=>window.__mdm.S.summit);
    await page.locator('.row[data-go="sky:x"]').click();
    const first=page.locator('#pbody > .sec').first(), t=await first.innerText();
    assert.match(t, /Summit weather/i); assert.match(t, /Right now\s*45°[\s\S]*feels like 37°[\s\S]*gusts 25/);
    assert.match(t, /Tonight\s*Low 38°[\s\S]*Clear · 10%/);
    assert.match(t, /Monday night[\s\S]*Cloudy · 70%/);
    await page.context().close();
  });
  test('summit weather failure offers a retry', async()=>{
    const page=await openPage(browser, srv.url, {summit:'fail'}); await page.waitForFunction(()=>window.__mdm.S.summitState==='failed', null, {timeout:8000});
    await page.locator('.row[data-go="sky:x"]').click();
    assert.equal(await page.locator('[data-summit-retry]').count(), 1);
    await page.context().close();
  });
  test('Stargazing: Milky Way and meteor tabs at the bottom', async()=>{
    const page=await openPage(browser, srv.url);
    await page.locator('.row[data-go="sky:x"]').click();
    const last=page.locator('#pbody > .sec').last();
    assert.match(await last.innerText(), /Milky Way season begins Jan/);
    await page.click('[data-skytab=meteors]');
    assert.match(await page.locator('#pbody > .sec').last().innerText(), /Geminids[\s\S]*up to 150\/hr/);
    await page.context().close();
  });
});

describe('after work and Ask', ()=>{
  test('After work is first, with off-work time on a workday', async()=>{
    const page=await openPage(browser, srv.url, {now:'2026-11-30T19:00:00Z'});   // Mon 9 AM
    const aw=section(page,'South Maui Activities');
    assert.match(await aw.locator('.sech').innerText(), /Off 4:30p · sunset 5:4\dp/);
    assert.equal(await aw.locator('.row').count(), 8);
    await aw.locator('.row',{hasText:'Mana Kai'}).click();
    assert.match(await page.locator('#ptitle').innerText(), /Mana Kai field/);
    assert.match(await page.locator('#pbody').innerText(), /Sunset[\s\S]*5:4\d PM/);
    await page.context().close();
  });
  test('after sunset, only the lit range stays a suggestion', async()=>{
    const page=await openPage(browser, srv.url, {now:'2026-12-01T05:00:00Z'});   // Mon 7 PM
    const rows=await section(page,'South Maui Activities').locator('.row').allInnerTexts();
    assert.match(rows[0], /Maui Nui[\s\S]*Lights on/);
    assert.ok(rows.slice(1).every(r=>/After dark|Sun’s down/.test(r)), rows.join(' | '));
    await page.context().close();
  });
  test('Sunday says free evening', async()=>{
    const page=await openPage(browser, srv.url);
    assert.match(await section(page,'South Maui Activities').locator('.sech').innerText(), /Free evening/);
    await page.context().close();
  });
  test('map layers start off; opening a section turns its layer on, closing turns it off', async()=>{
    const page=await openPage(browser, srv.url, {openAll:false});
    await page.waitForFunction(()=>window.__mdm.S.loaded, null, {timeout:20000});
    assert.deepEqual(await page.$$eval('.lyr[data-l]', b=>b.map(x=>x.getAttribute('aria-pressed'))), ['false','false','false','false','false','false']);
    assert.equal(await page.locator('.mk:not(.hide)').count(), 0, 'no markers showing at start');
    await page.waitForTimeout(400);
    assert.ok(await page.$$eval('.mk.hide', els=>els.every(e=>getComputedStyle(e).opacity==='0')), 'hidden markers are really invisible');
    await section(page,'Surf').locator('.sech').click();
    assert.equal(await page.getAttribute('.lyr[data-l="surf"]','aria-pressed'), 'true');
    assert.ok(await page.locator('.mk:not(.hide) .board').count()>=5);
    await section(page,'Surf').locator('.sech').click();
    assert.equal(await page.getAttribute('.lyr[data-l="surf"]','aria-pressed'), 'false');
    await page.locator('[data-ask]',{hasText:'sunset'}).click();
    await page.locator('.askout .row').first().click();
    assert.equal(await page.getAttribute('.lyr[data-l="aw"]','aria-pressed'), 'true', 'opening a card shows its layer');
    assert.deepEqual(page.errors, []);
    await page.context().close();
  });
  test('ask box: a chip answers, a typed question answers, rows open cards, Clear resets', async()=>{
    const page=await openPage(browser, srv.url, {openAll:false});
    await page.locator('[data-ask]',{hasText:'close to home'}).click();
    assert.equal(await page.locator('.askout .row').count(), 3);
    await page.fill('#askq','I want to hit some golf balls'); await page.press('#askq','Enter');
    const first=page.locator('.askout .row').first();
    assert.match(await first.innerText(), /Maui Nui/);
    await first.click();
    assert.match(await page.locator('#ptitle').innerText(), /Maui Nui Golf Club range/);
    await page.click('#back');
    assert.equal(await page.inputValue('#askq'), 'I want to hit some golf balls', 'the answer is still there after going back');
    await page.click('[data-ask-clear]');
    assert.equal(await page.locator('.askout').count(), 0); assert.ok(await page.locator('[data-ask]').count()>=3);
    assert.deepEqual(page.errors, []);
    await page.context().close();
  });
});

describe('phone layout', ()=>{
  test('phone map: double-tap zoom on, zoom/where-am-I/full-screen buttons, and full screen hides everything but the map', async()=>{
    const page=await openPage(browser, srv.url, {viewport:{width:390,height:844}, openAll:false});
    await page.waitForFunction(()=>window.__mdm.S.loaded, null, {timeout:15000}).catch(()=>{});
    assert.equal(await page.evaluate(()=>getComputedStyle(document.body).touchAction), 'manipulation', 'the page never grabs a double-tap');
    if(await page.evaluate(()=>!!window.__mdm.map)) assert.ok(await page.evaluate(()=>window.__mdm.map.doubleClickZoom.isEnabled() && window.__mdm.map.touchZoomRotate.isEnabled()));
    assert.deepEqual(await page.locator('#mapctl button').evaluateAll(b=>b.map(x=>x.getAttribute('aria-label'))), ['Zoom in','Zoom out','Show where I am','Full screen map']);
    await page.click('#mapctl [data-mz="fs"]');
    assert.ok(await page.evaluate(()=>document.body.classList.contains('fs')));
    for(const sel of ['.hdr','.rail','#mview']) assert.equal(await page.isVisible(sel), false, sel+' hidden in full screen');
    assert.ok(await page.isVisible('#mapctl'));
    await page.click('#mapctl [data-mz="fs"]');
    assert.ok(await page.isVisible('.hdr')); assert.ok(await page.isVisible('#mview'));
    // in the planner the map tools step aside
    await page.click('#mview [data-mv="plan"]'); assert.equal(await page.isVisible('#mapctl'), false);
    assert.deepEqual(page.errors, []);
    await page.context().close();
  });
  test('add to home screen: manifest with the Maui icons, apple touch icon, standalone', async()=>{
    const page=await openPage(browser, srv.url, {openAll:false});
    const m=await page.evaluate(async()=>{ const href=document.querySelector('link[rel=manifest]').href; const j=await (await fetch(href)).json();
      const ok=await Promise.all(j.icons.map(async i=>(await fetch(new URL(i.src, href))).ok)); const at=await fetch(document.querySelector('link[rel=apple-touch-icon]').href);
      return {name:j.name, short:j.short_name, display:j.display, start:j.start_url, id:j.id, icons:j.icons.map(i=>i.sizes+' '+i.purpose), ok, apple:at.ok && at.headers.get('content-type')}; });
    assert.deepEqual(m, {name:'Maui Day Map', short:'Maui Map', display:'standalone', start:undefined, id:'./', icons:['192x192 any','512x512 any','512x512 maskable'], ok:[true,true,true], apple:'image/png'});
    await page.context().close();
  });
  test('phones get a Map | Planner switch: each fills the screen, a pin shows a preview, Show on map goes back to the map', async()=>{
    const page=await openPage(browser, srv.url, {viewport:{width:390,height:844}, openAll:false});
    assert.ok(await page.isVisible('#mview'));
    assert.equal(await page.getAttribute('#mview [data-mv="map"]','aria-pressed'), 'true', 'locals start on the map');
    const panelTop=()=>page.evaluate(()=>Math.round(document.getElementById('panel').getBoundingClientRect().top));
    assert.ok(await panelTop() >= 844, 'map view: the planner is out of the way');
    assert.ok(await page.isVisible('.hdr'), 'the header shows on the map');
    await page.click('#mview [data-mv="plan"]');
    await page.waitForFunction(()=>document.getElementById('panel').getBoundingClientRect().top < 300);
    assert.equal(await page.isVisible('.rail'), false, 'no layer buttons over the planner');
    assert.equal(await page.isVisible('.hdr'), false, 'the Maui Day Map header stays with the map');
    await page.waitForFunction(()=>document.getElementById('panel').getBoundingClientRect().top < 60, null, {timeout:3000});   // the planner uses the whole screen
    assert.equal(await page.evaluate(()=>localStorage.getItem('mdm-mview')), '"plan"', 'remembered');
    // a beach's Show on map switches to the map with a preview of the card
    const sec=page.locator('#pbody > .sec',{has:page.locator('h3',{hasText:'Beaches'})});
    await sec.locator('.sech').click(); await sec.locator('details.bzone[data-keep="zone:south"] > summary').click();
    await sec.locator('details.beach[data-keep="all:kam3"] summary .nm').click();
    await sec.locator('details.beach[data-keep="all:kam3"] [data-map]').click();
    assert.equal(await page.getAttribute('#mview [data-mv="map"]','aria-pressed'), 'true');
    await page.waitForFunction(()=>{ const t=document.getElementById('panel').getBoundingClientRect().top; return t>600 && t<844; });
    assert.match(await page.textContent('#ptitle'), /Kamaʻole III/);
    await page.click('#ptitle');   // tap the preview to open it
    assert.equal(await page.getAttribute('#mview [data-mv="plan"]','aria-pressed'), 'true');
    assert.deepEqual(page.errors, []);
    await page.context().close();
  });
  test('visitors start in the planner on a phone; computers never show the switch', async()=>{
    const page=await openPage(browser, srv.url, {viewport:{width:390,height:844}, storage:{'mdm-mode':'visitor'}, openAll:false});
    assert.equal(await page.getAttribute('#mview [data-mv="plan"]','aria-pressed'), 'true');
    assert.ok(await page.isVisible('#tname'));
    await page.context().close();
    const desk=await openPage(browser, srv.url, {openAll:false});
    assert.equal(await desk.isVisible('#mview'), false);
    await desk.context().close();
  });
  test('long activity names wrap instead of being cut off', async()=>{
    const page=await openPage(browser, srv.url, {viewport:{width:375,height:812}, storage:{'mdm-mode':'visitor','mdm-me':JSON.stringify({id:'u1',name:'Kyle'})}, openAll:false});
    await page.fill('#tname','T'); await page.fill('#tstart','2026-12-01'); await page.fill('#tend','2026-12-02'); await page.click('#tripf button[type=submit]'); await page.waitForSelector('.tripbar');
    const d=page.locator('#tday-2026-12-01'), long='Drive up to Haleakalā for sunrise, then breakfast at Kula Lodge and lavender farm';
    await d.locator('.actadd input').fill(long); await d.locator('.actadd button').click(); await d.locator('[data-tpick-done]').click();
    const t=d.locator('.actitle').first();
    assert.equal(await t.inputValue(), long);
    const r=await t.evaluate(el=>({h:el.clientHeight, sh:el.scrollHeight, lines:Math.round(el.clientHeight/parseFloat(getComputedStyle(el).lineHeight))}));
    assert.ok(r.lines>=2 && r.sh<=r.h+2, 'the whole name is visible over several lines: '+JSON.stringify(r));
    await t.click(); await t.evaluate(el=>el.setSelectionRange(el.value.length,el.value.length)); await t.type(' and pie'); await t.press('Enter');
    assert.equal(await inPage(page, m=>Object.values(m.trip.days['2026-12-01'].acts)[0].title), long+' and pie', 'Enter saves instead of adding a new line');
    assert.equal(await page.evaluate(()=>document.getElementById('pbody').scrollWidth<=document.getElementById('pbody').clientWidth), true);
    await page.context().close();
  });
  test('trip form fits a phone: date boxes stay inside the panel and don’t overlap', async()=>{
    const page=await openPage(browser, srv.url, {viewport:{width:375,height:812}, storage:{'mdm-mode':'visitor'}, openAll:false});
    const fits=async()=>page.evaluate(()=>{ const pb=document.getElementById('pbody').getBoundingClientRect(), a=document.getElementById('tstart').getBoundingClientRect(), b=document.getElementById('tend').getBoundingClientRect();
      const inside=r=>r.left>=pb.left-0.5 && r.right<=pb.right+0.5; const overlap=!(a.right<=b.left||b.right<=a.left||a.bottom<=b.top||b.bottom<=a.top);
      return {inside:inside(a)&&inside(b), overlap, sideways: document.getElementById('pbody').scrollWidth>document.getElementById('pbody').clientWidth}; });
    assert.deepEqual(await fits(), {inside:true, overlap:false, sideways:false}, 'new trip form');
    await page.fill('#tname','T'); await page.fill('#tstart','2026-12-13'); await page.fill('#tend','2026-12-27'); await page.click('#tripf button[type=submit]'); await page.waitForSelector('.tripbar');
    await page.click('[data-trip-edit]');
    assert.deepEqual(await fits(), {inside:true, overlap:false, sideways:false}, 'edit trip form');
    await page.context().close();
  });
  test('text boxes are at least 16px on phones (so iPhone Safari doesn’t zoom the page wider than the screen)', async()=>{
    const page=await openPage(browser, srv.url, {viewport:{width:390,height:844}, storage:{'mdm-mode':'visitor','mdm-me':JSON.stringify({id:'u1',name:'Kyle'})}, openAll:false});
    await page.fill('#tname','Trip'); await page.fill('#tstart','2026-12-01'); await page.fill('#tend','2026-12-03'); await page.click('#tripf button[type=submit]'); await page.waitForSelector('.tripbar');
    const d=page.locator('#tday-2026-12-01'); await d.locator('.actadd input').fill('Beach'); await d.locator('.actadd button').click(); await d.locator('summary').click();   // the new activity's time picker is open too
    const small=async()=>page.$$eval('#pbody input, #pbody select, #pbody textarea', els=>els.filter(e=>e.offsetParent && parseFloat(getComputedStyle(e).fontSize)<16).map(e=>e.id||e.className||e.tagName));
    assert.deepEqual(await small(), []);
    await openGroup(page); assert.deepEqual(await small(), []);
    await page.click('[data-vtab="explore"]'); assert.deepEqual(await small(), []);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth && document.getElementById('pbody').scrollWidth<=document.getElementById('pbody').clientWidth), true);
    await page.context().close();
  });
  test('no horizontal overflow and day buttons fit at 390px wide', async()=>{
    const page=await openPage(browser, srv.url, {viewport:{width:390,height:844}});
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth), true);
    await page.click('#vAhead');
    const fits=await page.$$eval('.day', b=>b.every(x=>x.scrollWidth<=x.clientWidth+1));
    assert.ok(fits, 'a day button’s label is cut off');
    await page.context().close();
  });

  test('opening screen: a seasonal greeting with the trip’s ʻohana, then it zooms away once the page is ready', async()=>{
    const id='abcdefghijkLMNOPQRst', trip={id, name:'Nunez Maui Kalikimaka', town:'Kihei', start:'2026-12-13', end:'2026-12-27', days:{}, members:{}, comments:{}, log:{}};
    const page=await openPage(browser, srv.url, {now:'2026-12-11T08:00:00Z', query:'mdmsplash', viewport:{width:390,height:844},
      storage:{'mdm-trip-cur':JSON.stringify(id), 'mdm-trips-v1':JSON.stringify({[id]:trip})}, openAll:false});
    // openPage waits for the page to load; the splash may still be up or already leaving
    const seen=await page.evaluate(()=>{ const e=document.getElementById('splash'); return e ? {hi:e.querySelector('h1').textContent, sub:e.querySelector('p').textContent, xmas:e.classList.contains('xmas')} : null; });
    assert.ok(seen, 'the opening screen is up while the page settles');
    assert.deepEqual(seen, {hi:'Mele Kalikimaka', sub:'Nunez ʻOhana', xmas:true});
    await page.waitForSelector('#splash', {state:'detached', timeout:8000});
    assert.deepEqual(page.errors, []);
    await page.context().close();
    const p2=await openPage(browser, srv.url, {openAll:false});   // November, no trip
    assert.equal(await p2.locator('#splash').count(), 0, 'tests skip it unless asked');
    await p2.context().close();
    const p3=await openPage(browser, srv.url, {query:'mdmsplash', openAll:false});
    assert.deepEqual(await p3.evaluate(()=>{ const e=document.getElementById('splash'); return e && [e.querySelector('h1').textContent, e.querySelector('p').textContent]; }), ['E komo mai','Maui Day Map']);
    await p3.click('#splash'); await p3.waitForSelector('#splash', {state:'detached', timeout:2000});   // a tap skips it
    await p3.context().close();
  });

  test('iPhone Home Screen app: titles sit below the blurred band iOS draws under the status bar', async()=>{
    const ctx=await browser.newContext({viewport:{width:390,height:844}});
    await ctx.addInitScript(()=>Object.defineProperty(navigator,'standalone',{get:()=>true}));
    const page=await openPageIn(ctx, srv.url, {openAll:false});
    assert.equal(await page.evaluate(()=>document.documentElement.classList.contains('ios-pwa')), true);
    const top=sel=>page.$eval(sel, e=>e.getBoundingClientRect().top);
    assert.ok(await top('.hdr') >= 56, 'the map header clears the band');
    await page.click('#mview [data-mv="plan"]');
    await page.waitForFunction(()=>document.querySelector('.panel').getBoundingClientRect().top===0, null, {timeout:3000});   // runs up under the status bar (after its slide)
    assert.ok(await page.$eval('.ptop', e=>parseFloat(getComputedStyle(e).paddingTop)) >= 50, 'with its title below the band');
    await ctx.close();
    const p2=await openPage(browser, srv.url, {openAll:false, viewport:{width:390,height:844}});   // in Safari, or not an iPhone: unchanged
    assert.equal(await p2.evaluate(()=>document.documentElement.classList.contains('ios-pwa')), false);
    assert.ok(await p2.$eval('.hdr', e=>e.getBoundingClientRect().top) < 20);
    await p2.context().close();
  });
});
