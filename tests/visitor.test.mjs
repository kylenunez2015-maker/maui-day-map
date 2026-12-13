// Kamaʻāina / Visitor choice and the visitor trip planner: dates, starred events, meals, sharing.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { startServer, launch, openPage, openPageIn, inPage, openGroup } from './helpers.mjs';

let srv, browser;
before(async()=>{ srv=await startServer(); browser=await launch(); });
after(async()=>{ await browser?.close(); srv?.server.close(); });

const VISITOR={'mdm-mode':'visitor'};
async function makeTrip(page, {name='Nunez Christmas', town='Wailea', start='2026-12-01', end='2026-12-04'}={}){
  await page.fill('#tname', name); await page.selectOption('#ttown', town);
  await page.fill('#tstart', start); await page.fill('#tend', end);
  await page.click('#tripf button[type=submit]');
  await page.waitForSelector('.tripbar');
}
// a weekly venue event (built into the page, so it doesn't depend on today's events.json)
const firstEventOn = (page, ds) => inPage(page, (m,d)=>m.S && window.__mdm.recurringEvents().find(e=>e.days.includes(d))?.id, ds);

describe('choosing Kamaʻāina or Visitor', ()=>{
  test('a first visit asks; Visitor opens the trip setup; the header button switches back', async()=>{
    const page=await openPage(browser, srv.url, {storage:{'mdm-mode':''}, openAll:false});
    assert.equal(await page.isVisible('#welcome'), true);
    await page.click('#welcome [data-mode="visitor"]');
    assert.equal(await page.isVisible('#welcome'), false);
    assert.equal(await page.textContent('#modeBtn'), 'Visitor');
    assert.ok(await page.isVisible('#tripf'));
    assert.equal(await page.isVisible('.lyr[data-l="aw"]'), false, 'no South Maui layer button for visitors');
    await page.click('#modeBtn'); await page.click('#welcome [data-mode="local"]');
    assert.equal(await page.textContent('#modeBtn'), 'Kamaʻāina');
    assert.ok(await page.locator('#pbody h3',{hasText:'South Maui Activities'}).count()===1);
    assert.deepEqual(page.errors, []);
    await page.context().close();
  });
});

describe('trip planner (saved on this device)', ()=>{
  test('make a trip, star an event, plan meals, and it is all there after a reload', async()=>{
    const page=await openPage(browser, srv.url, {storage:VISITOR, openAll:false});
    await makeTrip(page);
    assert.match(await page.textContent('.tripbar'), /Tue Dec 1 – Fri Dec 4 · 4 days · staying in Wailea/);
    assert.match(await page.textContent('.tripbar'), /Saved on this device/);
    assert.equal(await inPage(page, m=>m.HOME), 'Wailea');
    assert.equal(await page.locator('.cal button').count(), 4);
    assert.match(page.url(), /#trip=[A-Za-z0-9]{20}$/);

    const id=await firstEventOn(page,'2026-12-02'); assert.ok(id, 'a weekly event on Dec 2');
    await page.click('[data-tripday="2026-12-02"]');
    assert.match(await page.textContent('#ptitle'), /Events · Wed Dec 2/);
    await page.click(`.star[data-star="${id}"]`);
    assert.equal(await page.getAttribute(`.star[data-star="${id}"]`,'aria-pressed'), 'true');
    await page.click('#back');
    const day=page.locator('#tday-2026-12-02');
    assert.equal(await day.locator('.titem').count(), 1);
    // it goes straight into the day's schedule with a ★, in time order with the activities; no "Nothing starred" filler
    assert.equal(await day.locator('.acts .titem.starred .evstar').count(), 1);
    assert.doesNotMatch(await page.textContent('#pbody'), /Nothing starred/);
    await day.locator('.actadd input').fill('Early swim'); await day.locator('.actadd button').click(); await day.locator('[data-act-time="time"]').fill('06:00'); await day.locator('[data-tpick-done]').click();
    await day.locator('.actadd input').fill('Late dinner'); await day.locator('.actadd button').click(); await day.locator('[data-act-time="time"]').fill('22:30'); await day.locator('[data-tpick-done]').click();
    const order=await day.locator('.acts .titem').evaluateAll(els=>els.map(e=>e.classList.contains('starred')?'★':e.querySelector('.actitle').value));
    assert.deepEqual([order[0], order[2]], ['Early swim','Late dinner'], 'the starred event sits between them by time: '+order.join(' / '));
    while(await day.locator('[data-act-del]').count()) await day.locator('[data-act-del]').first().click();
    assert.equal(await day.locator('.titem').count(), 1);
    assert.match(await page.locator('.cal button').nth(1).innerText(), /★/);

    await day.locator('summary').click();
    await day.locator('[data-meal="d"]').fill('Tacos at home'); await day.locator('[data-meal="d"]').press('Enter');
    // Comments (in place of Notes): post one on the day; the group sees it in the Group tab too
    assert.equal(await day.locator('[data-note]').count(), 0, 'no Notes box any more');
    await inPage(page, m=>{ m.setMyName('Kyle'); m.renderAll(); });
    await day.locator('[data-dcform] input').fill('Who can pick up Grandma at 2?'); await day.locator('[data-dcform] input').press('Enter');
    assert.match(await day.locator('.daycmts').innerText(), /Comments\s*1[\s\S]*Kyle[\s\S]*Who can pick up Grandma at 2\?/i);
    assert.equal(await day.locator('[data-dcform] input').inputValue(), '', 'ready for the next one');
    const t=await inPage(page, m=>m.trip.days['2026-12-02']);
    assert.equal(t.meals.d, 'Tacos at home'); assert.ok(t.ev[id]);
    assert.deepEqual(await inPage(page, m=>Object.values(m.trip.comments).map(c=>[c.day,c.text])), [['2026-12-02','Who can pick up Grandma at 2?']]);
    assert.equal(await page.locator('[data-cmt-open]').count(), 0, 'no 💬 button on the day cards');
    // an old note is kept at the top of the thread, and can be removed
    await inPage(page, m=>{ m.tripWrite(['days','2026-12-02','note'],'Rental car pickup 10 AM'); m.renderAll(); });
    assert.match(await day.locator('.daycmts .note0').innerText(), /Note[\s\S]*Rental car pickup 10 AM/);
    await day.locator('[data-note-clear]').click(); assert.equal(await day.locator('.daycmts .note0').count(), 0);

    assert.match(await day.locator('summary').innerText(), /Dinner: Tacos at home/, 'the closed dropdown shows what’s planned');
    await page.reload(); await page.waitForSelector('.tripbar');
    assert.equal(await page.locator('#tday-2026-12-02 .meals').getAttribute('open'), null, 'meals start folded');
    assert.equal(await page.inputValue('#tday-2026-12-02 [data-meal="d"]'), 'Tacos at home');
    assert.equal(await page.locator('#tday-2026-12-02 .titem').count(), 1);
    // remove it again
    await page.click(`#tday-2026-12-02 .x[data-star="${id}"]`);
    assert.equal(await page.locator('#tday-2026-12-02 .titem').count(), 0);
    assert.deepEqual(page.errors, []);
    await page.context().close();
  });

  test('activities: times of day (several at once), custom times, rename, remove', async()=>{
    const page=await openPage(browser, srv.url, {storage:VISITOR, openAll:false});
    await makeTrip(page);
    const day=page.locator('#tday-2026-12-02');
    const add=async(text)=>{ await day.locator('.actadd input').fill(text); await day.locator('.actadd button').click(); };
    const pick=day.locator('.tpick');
    await add('Snorkel at Turtle Town');
    assert.equal(await pick.count(), 1, 'the time picker opens for a new activity');
    assert.equal(await page.evaluate(()=>document.activeElement?.closest('.actadd')?.dataset.actAdd), '2026-12-02', 'focus stays in the add box for the next one');
    await pick.locator('[data-slot-tog="am"]').click(); await pick.locator('[data-slot-tog="pm"]').click();
    assert.equal(await pick.locator('[data-slot-tog="pm"]').getAttribute('aria-pressed'), 'true');
    await pick.locator('[data-tpick-done]').click();
    await add('Beach day'); await pick.locator('[data-slot-tog="am"]').click(); await pick.locator('[data-slot-tog="all"]').click(); await pick.locator('[data-tpick-done]').click();
    await add('Old Lāhaina Lūʻau'); await pick.locator('[data-act-time="time"]').fill('17:15'); await pick.locator('[data-act-time="end"]').fill('20:30');
    await pick.locator('[data-slot-tog="eve"]').click(); await pick.locator('[data-tpick-done]').click();
    await add('Pick up leis'); await pick.locator('[data-tpick-done]').click();
    await add('Coffee at Kīhei Caffe'); await pick.locator('[data-act-time="time"]').fill('07:30'); await pick.locator('[data-tpick-done]').click();
    const rows=async()=>(await day.locator('.acts .titem').evaluateAll(els=>els.map(e=>e.querySelector('.actchip').textContent+' | '+e.querySelector('.actitle').value)));
    assert.deepEqual(await rows(), ['All day | Beach day','7:30 AM | Coffee at Kīhei Caffe','Morning + Afternoon | Snorkel at Turtle Town','Evening · 5:15–8:30 PM | Old Lāhaina Lūʻau','🕘 Time | Pick up leis']);
    // a phone's time wheel fires change each time it stops: nothing is saved or redrawn until you leave the box
    await add('Sunset paddle');
    const st=pick.locator('[data-act-time="time"]'); await st.focus();
    const chipHtml=await day.locator('.titem', {hasText:'Sunset paddle'}).locator('.actchip').innerHTML();
    await st.evaluate(e=>{ e.dataset.same='1'; for(const v of ['16:00','17:00','17:45']){ e.value=v; e.dispatchEvent(new Event('input',{bubbles:true})); e.dispatchEvent(new Event('change',{bubbles:true})); } });
    await inPage(page, m=>m.renderAll());
    assert.equal(await pick.locator('[data-act-time="time"][data-same]').count(), 1, 'the same time box, still open');
    assert.equal(await day.locator('.titem', {hasText:'Sunset paddle'}).locator('.actchip').innerHTML(), chipHtml, 'nothing on the page moves while picking');
    assert.equal(await inPage(page, m=>Object.values(m.trip.days['2026-12-02'].acts).find(a=>a.title==='Sunset paddle').time), undefined, 'not saved yet');
    await st.blur();
    assert.equal(await inPage(page, m=>Object.values(m.trip.days['2026-12-02'].acts).find(a=>a.title==='Sunset paddle').time), '17:45', 'saved on tapping off it');
    assert.equal(await day.locator('.actchip', {hasText:'5:45 PM'}).count(), 1);
    await pick.locator('[data-tpick-done]').click();
    await day.locator('.titem', {hasText:'Sunset paddle'}).locator('.actitle').evaluate(e=>e.closest('.titem').querySelector('.x')?.click());
    await inPage(page, m=>{ const acts=m.trip.days['2026-12-02'].acts; const id=Object.keys(acts).find(k=>acts[k].title==='Sunset paddle'); if(id) m.tripWrite(['days','2026-12-02','acts',id],undefined); m.renderAll(); });
    // an end before the start is dropped; Clear removes the time
    await day.locator('.actchip').nth(1).click(); await pick.locator('[data-act-time="end"]').fill('06:00'); await pick.locator('[data-act-time="end"]').blur();
    assert.equal(await inPage(page, m=>Object.values(m.trip.days['2026-12-02'].acts).find(a=>a.title.startsWith('Coffee')).end), undefined);
    await pick.locator('[data-tpick-clear]').click(); await pick.locator('[data-tpick-done]').click();
    assert.equal((await rows())[4], '🕘 Time | Coffee at Kīhei Caffe');
    const lu=day.locator('.actitle').nth(2);
    await lu.fill('Feast at Lele lūʻau'); await lu.press('Enter');
    assert.equal(await inPage(page, m=>Object.values(m.trip.days['2026-12-02'].acts).find(a=>a.time==='17:15').title), 'Feast at Lele lūʻau', 'renamed after saving');
    await day.locator('.actitle').nth(2).fill(''); await day.locator('.actitle').nth(2).press('Enter');
    assert.equal(await day.locator('.actitle').nth(2).inputValue(), 'Feast at Lele lūʻau', 'emptying a name keeps the old one');
    await day.locator('.acts .titem').first().locator('.x').click();
    assert.equal((await rows()).length, 4);
    await day.locator('.actadd input').fill('   '); await day.locator('.actadd button').click();
    assert.equal((await rows()).length, 4, 'a blank activity is not added');
    const ics=await inPage(page, m=>m.icsText(m.trip));
    assert.match(ics, /SUMMARY:Morning \+ Afternoon: Snorkel at Turtle Town/); assert.match(ics, /SUMMARY:Evening · 5:15–8:30 PM: Feast at Lele lūʻau/);
    assert.equal(await inPage(page, m=>m.timeLabel({slot:'pm'})), 'Afternoon', 'activities saved before this change still show their time');
    await page.reload(); await page.waitForSelector('.tripbar');
    assert.equal(await page.locator('#tday-2026-12-02 .acts .titem').count(), 4);
    assert.deepEqual(page.errors, []);
    await page.context().close();
  });

  test('multi-day activities show on each day they cover', async()=>{
    const page=await openPage(browser, srv.url, {storage:VISITOR, openAll:false});
    await makeTrip(page);   // Dec 1–4
    const d2=page.locator('#tday-2026-12-02');
    await d2.locator('.actadd input').fill('Camping at Hosmer Grove'); await d2.locator('.actadd button').click();
    await d2.locator('[data-slot-tog="all"]').click();
    assert.deepEqual(await d2.locator('[data-act-until] option').allInnerTexts(), ['Just this day','through Thu Dec 3','through Fri Dec 4']);
    await d2.locator('[data-act-until]').selectOption('2026-12-04'); await d2.locator('[data-tpick-done]').click();
    assert.equal(await d2.locator('.actchip').first().innerText(), 'All day · 3 days');
    for(const [d,n] of [['2026-12-03','Day 2 of 3'],['2026-12-04','Day 3 of 3']]){
      const row=page.locator(`#tday-${d} .titem.cont`);
      assert.match(await row.innerText(), new RegExp(n+'[\\s\\S]*Camping at Hosmer Grove[\\s\\S]*started Wed Dec 2'));
    }
    assert.equal(await page.locator('#tday-2026-12-01 .titem.cont').count(), 0);
    const ics=await inPage(page, m=>m.icsText(m.trip));
    assert.match(ics, /DTSTART;VALUE=DATE:20261202\r\nDTEND;VALUE=DATE:20261205\r\nSUMMARY:All day · 3 days: Camping at Hosmer Grove/);
    await d2.locator('.actchip').first().click(); await d2.locator('[data-act-until]').selectOption('');
    assert.equal(await page.locator('#tday-2026-12-03 .titem.cont').count(), 0, 'back to one day');
    assert.deepEqual(page.errors, []);
    await page.context().close();
  });

  test('print itinerary: four days per page in the agenda layout, filled in, plus a grocery list', async()=>{
    const page=await openPage(browser, srv.url, {storage:VISITOR, openAll:false});
    await makeTrip(page, {name:'Christmas 2026', start:'2026-12-20', end:'2026-12-27'});   // 8 days → 2 day pages
    await inPage(page, m=>{ m.tripWrite(['days','2026-12-24','acts','a1'],{title:'Santa by outrigger',slots:['am'],time:'09:00',at:1});
      m.tripWrite(['days','2026-12-24','meals','d'],'Kalua pig at home'); m.tripWrite(['days','2026-12-21','note'],'Pick up leis'); m.renderAll(); });
    await page.evaluate(()=>{ window.__printed=0; window.print=()=>{ window.__printed++; }; });
    assert.ok(await page.isVisible('[data-trip-print]'), 'print button at the bottom of the plan');
    await page.click('[data-trip-print]');
    await page.waitForFunction(()=>window.__printed===1);
    const r=await page.evaluate(()=>{ const P=[...document.querySelectorAll('#printout .ppage')];
      return { pages:P.length, titles:P.map(p=>p.querySelector('h1').textContent.replace(/\s+/g,' ').trim()), heads:[...P[0].querySelectorAll('.phd')].map(h=>h.textContent+(h.classList.contains('hol')?'*':'')),
        labels:[...P[0].querySelectorAll('.pcell .plab')].slice(0,5).map(l=>l.textContent), text:P.map(p=>p.innerText).join('\n'), shown:getComputedStyle(document.getElementById('printout')).display }; });
    assert.equal(r.pages, 3);
    assert.deepEqual(r.titles, ['Christmas 2026 · Dec 20–23','Christmas 2026 · Dec 24–27','Grocery & Store List']);
    assert.deepEqual(r.heads, ['Sun Dec 20','Mon Dec 21','Tue Dec 22','Wed Dec 23']);
    assert.match(r.text, /Morning · 9 AM\s*Santa by outrigger/); assert.match(r.text, /Kalua pig at home/); assert.match(r.text, /Pick up leis/);
    assert.doesNotMatch(r.text, /Produce|Meat|Misc/, 'no section titles on the grocery page');
    assert.deepEqual(await page.evaluate(()=>{ const g=[...document.querySelectorAll('#printout .ppage')].pop(); return {cols:g.querySelectorAll('.ggrid > div').length, lines:g.querySelectorAll('.gl').length, boxes:g.querySelectorAll('.gl i').length}; }), {cols:3, lines:69, boxes:0});
    assert.equal(r.shown, 'none', 'hidden on screen, only shows when printing');
    // Christmas Eve and Day stand out in the plan too: name under the date, candy-cane outline
    for(const [d,name] of [['2026-12-24','Christmas Eve'],['2026-12-25','Christmas Day']]){
      assert.ok(await page.locator(`#tday-${d}.xmas`).count(), d+' is dressed up');
      assert.match(await page.textContent(`#tday-${d} .holsub`), new RegExp(name)); }
    assert.equal(await page.locator('#tday-2026-12-23.xmas, #tday-2026-12-23 .holsub').count(), 0);
    assert.equal(await page.locator('.cal button.xmas').count(), 2);
    // sunrise, sunset and daylight under each date
    const sun=await page.textContent('#tday-2026-12-21 .sunline');
    assert.match(sun.replace(/\s+/g,' '), /^6:5\da ?5:[45]\dp$/);
    assert.match(await page.getAttribute('#tday-2026-12-21 .sunline','aria-label'), /^Sunrise 6:5\d AM, sunset 5:[45]\d PM$/);
    // the arch: a sun on the curve, at midday for days ahead; today's sun is where it really is, with the part of the day so far drawn solid
    assert.equal(await page.locator('#tday-2026-12-21 h4 .sunarc svg circle.sun').count(), 1, 'small, under the date');
    const arcs=await inPage(page, m=>({ ahead:m.sunArc('2026-12-21','Kīhei'), today:m.sunArc('2026-11-29','Kīhei') }));   // test clock: Sun Nov 29, 4 PM
    assert.match(arcs.ahead, /<circle cx="24" cy="4"/); assert.doesNotMatch(arcs.ahead, /arcdone/);
    assert.match(arcs.today, /arcdone/); assert.doesNotMatch(arcs.today, /sun down/);
    const sx=+arcs.today.match(/<circle cx="([\d.]+)"/)[1]; assert.ok(sx>36 && sx<44, '4 PM: low in the west, '+sx);
    assert.equal(await page.locator('.tripday .sunline').count(), await page.locator('.tripday').count());
    assert.deepEqual(await inPage(page, m=>['2026-11-26','2027-11-25','2026-11-19','2026-12-31'].map(m.holidayName)), ['Thanksgiving','Thanksgiving','','New Year’s Eve']);
    await page.emulateMedia({media:'print'});
    assert.equal(await page.evaluate(()=>getComputedStyle(document.getElementById('printout')).display), 'block');
    assert.equal(await page.evaluate(()=>getComputedStyle(document.getElementById('map')).display), 'none', 'the map and panel are left off the printout');
    await page.context().close();
  });

  test('link surf, snorkel and dark-sky spots into the plan, and open them from it', async()=>{
    const page=await openPage(browser, srv.url, {storage:VISITOR, openAll:false});
    await makeTrip(page);   // Dec 1–4
    // from a spot's card
    await inPage(page, m=>{ m.S.sel=null; }); await page.click('[data-vtab="explore"]');
    await page.evaluate(()=>window.__mdm && document.querySelector('#pbody')); 
    await page.locator('#pbody .sech',{hasText:'Surf'}).click(); await page.locator('#pbody .row',{hasText:'The Cove'}).first().click();
    assert.ok(await page.isVisible('.planlink'));
    await page.selectOption('#plday','2026-12-03'); await page.click('[data-plan-add]');
    assert.match(await page.textContent('.planlink'), /Already on: Thu Dec 3/);
    // the plan shows it with a 📍 that opens the spot again
    await page.click('#back'); await page.click('[data-vtab="plan"]');
    const d3=page.locator('#tday-2026-12-03');
    assert.equal(await d3.locator('.actitle').first().inputValue(), 'Surf The Cove');
    await d3.locator('.x.pin').click();
    assert.match(await page.textContent('#ptitle'), /The Cove/);
    await page.click('#back');
    // "Add a spot": a short list of kinds, then an optional "Where?"
    const d2=page.locator('#tday-2026-12-02');
    assert.deepEqual(await d2.locator('[data-spot-add] option').evaluateAll(o=>o.slice(1).map(x=>x.textContent.replace(/^\S+\s/,''))), ['Surf','Snorkel','Beach','Tide pools','Stargazing','South Maui']);
    const pick=async(kind, where)=>{ await d2.locator('[data-spot-add]').selectOption(kind); const f=d2.locator('[data-spot-form]'); assert.ok(await f.locator('input').evaluate(e=>e===document.activeElement), 'the Where? box is ready to type in');
      if(where) await f.locator('input').fill(where); await f.locator('button[type=submit]').click(); };
    const titles=()=>d2.locator('.actitle').evaluateAll(e=>e.map(x=>x.value));
    await pick('sky');                                   // left blank: just the night
    assert.deepEqual(await titles(), ['Stargazing']);
    assert.match(await d2.locator('.actchip').first().innerText(), /Evening/);
    await d2.locator('[data-tpick-done]').click();
    await pick('surf','cove');                           // a break the map knows: linked to it
    assert.ok((await titles()).includes('Surf: The Cove'));
    await d2.locator('[data-tpick-done]').click();
    await d2.locator('[data-go="surf:cove"]').click(); assert.match(await page.textContent('#ptitle'), /The Cove/); await page.click('#back');
    await pick('surf','Big Beach shorebreak');           // somewhere the map doesn't list: kept as typed
    assert.ok((await titles()).includes('Surf: Big Beach shorebreak'));
    await d2.locator('[data-tpick-done]').click();
    await pick('beach','');                              // blank is fine
    assert.ok((await titles()).includes('Beach'));
    await d2.locator('[data-tpick-done]').click();
    await d2.locator('[data-spot-add]').selectOption('zone'); await d2.locator('[data-spot-cancel]').click();
    assert.equal(await d2.locator('[data-spot-form]').count(), 0, 'Cancel puts the list back');
    // its 🌌 opens that night's sky timeline instead of flying to the summit
    await page.evaluate(()=>{ window.__fly=0; const m=window.__mdm.map; if(m){ const f=m.flyTo.bind(m); m.flyTo=(o)=>{ window.__fly++; return f(o); }; } });
    await d2.locator('[data-sky-night]').click();
    assert.match(await page.textContent('#ptitle'), /Stargazing/);
    assert.equal(await page.getAttribute('.skyrow[data-sky="2026-12-02"]','aria-expanded'), 'true');
    assert.equal(await page.evaluate(()=>window.__fly), 0, 'no flying off to the summit');
    assert.deepEqual(page.errors, []);
    await page.context().close();
  });

  test('meals can be assigned to someone: a trip member, or someone else by name', async()=>{
    const page=await openPage(browser, srv.url, {storage:{...VISITOR,'mdm-me':JSON.stringify({id:'u1',name:'Kyle'})}, openAll:false});
    await makeTrip(page);
    const day=page.locator('#tday-2026-12-02'); await day.locator('details.meals summary').click();
    const dinner=day.locator('.meal', {has:page.locator('[data-meal="d"]')});
    assert.equal(await dinner.locator('select.mealwho').isVisible(), false, 'shows up once you start typing');
    await dinner.locator('[data-meal="d"]').fill('Tacos at home');
    assert.ok(await dinner.locator('select.mealwho').isVisible());
    await dinner.locator('[data-meal="d"]').press('Tab');
    await day.locator('select[data-meal-who="d"]').selectOption('u1');
    assert.equal(await inPage(page, m=>m.trip.days['2026-12-02'].mealWho.d), 'u1');
    assert.match(await day.locator('details.meals summary small').innerText(), /Dinner: Tacos at home \(Kyle\)/);
    // someone who isn't on the app
    await day.locator('[data-meal="b"]').fill('Banana pancakes'); await day.locator('[data-meal="b"]').press('Tab');
    await day.locator('select[data-meal-who="b"]').selectOption('__new');
    await day.locator('[data-meal-whonew="b"]').fill('Emmy'); await day.locator('[data-meal-whonew="b"]').press('Enter');
    assert.equal(await inPage(page, m=>m.trip.days['2026-12-02'].mealWho.b), 'n:Emmy');
    assert.ok((await day.locator('select[data-meal-who="d"] option').allInnerTexts()).includes('👤 Emmy'), 'Emmy is offered for other meals now');
    // it shows on the grocery list's Planned meals and the printout
    await page.click('[data-vtab="group"]'); await page.click('[data-grocery-open]');
    assert.match(await page.locator('details.pmeals').innerText(), /Breakfast\s*Banana pancakes 👤 Emmy[\s\S]*Dinner\s*Tacos at home 👤 Kyle/);
    await page.click('#back'); await page.evaluate(()=>{ window.print=()=>{}; }); await page.click('[data-trip-print]');
    assert.match(await page.textContent('#printout'), /Tacos at home \(Kyle\)/);
    assert.deepEqual(page.errors, []);
    await page.context().close();
  });

  test('pull down on the planner to refresh: the arrow slides down, flips, spins while everything re-syncs', async()=>{
    const ctx=await browser.newContext({viewport:{width:390,height:844}, hasTouch:true, isMobile:true});
    const page=await openPageIn(ctx, srv.url, {storage:VISITOR, openAll:false});
    await makeTrip(page);
    let got=[]; page.on('request', r=>{ const u=r.url(); if(/data\/(surf|events)\.json|open-meteo/.test(u)) got.push(u); });
    const touch=(type,y)=>page.$eval('#pbody',(pb,[type,y])=>{ const t=new Touch({identifier:1,target:pb,clientX:200,clientY:y});
      return pb.dispatchEvent(new TouchEvent(type,{touches:type==='touchend'?[]:[t],changedTouches:[t],cancelable:true,bubbles:true})); },[type,y]);
    // a short pull springs back without refreshing
    await touch('touchstart',300); await touch('touchmove',340); await touch('touchend',340);
    await page.waitForTimeout(400); assert.equal(got.filter(u=>/surf\.json/.test(u)).length, 0, 'no refresh');   // (weather may still be arriving from the page load)
    // a long pull: the arrow comes down and flips, the page follows the finger, and letting go refreshes
    await touch('touchstart',300); assert.equal(await touch('touchmove',380), false, 'the pull is ours, not a scroll');
    await touch('touchmove',460);
    assert.equal(await page.$eval('#ptr', e=>e.classList.contains('ready')), true, 'arrow flips once it’s far enough');
    assert.match(await page.$eval('#pbody', e=>e.style.transform), /translateY\(80px\)/);
    await touch('touchend',460);
    assert.equal(await page.$eval('#ptr', e=>e.classList.contains('spin')), true, 'spins while syncing');
    await page.waitForFunction(()=>!document.getElementById('ptr').classList.contains('spin'), null, {timeout:12000});
    assert.ok(got.some(u=>/data\/surf\.json/.test(u)) && got.some(u=>/open-meteo/.test(u)), 'conditions and weather re-fetched');
    assert.match(await page.textContent('#toast'), /Up to date/);
    await page.waitForTimeout(350); assert.equal(await page.$eval('#pbody', e=>e.style.transform), '', 'back in place');
    // scrolled down, a downward swipe is just a scroll
    await page.$eval('#pbody', e=>e.scrollTo(0,600)); got=[];
    await touch('touchstart',300); assert.equal(await touch('touchmove',460), true); await touch('touchend',460);
    await page.waitForTimeout(300); assert.equal(got.filter(u=>/surf\.json/.test(u)).length, 0);
    assert.deepEqual(page.errors, []);
    await ctx.close();
  });

  test('during the trip, past days fold into “Past days” so the plan looks ahead', async()=>{
    const page=await openPage(browser, srv.url, {storage:VISITOR, openAll:false});
    await makeTrip(page);   // Dec 1–4, then jump ahead to Thu Dec 3, 10 AM HST
    await page.clock.setFixedTime(new Date('2026-12-03T20:00:00Z')); await inPage(page, m=>m.renderAll());
    const top=await page.$$eval('#pbody > * .tdays:not(.pastdays .tdays) > .tripday, .tdays:not(.pastdays .tdays) > .tripday', els=>[...new Set(els.map(e=>e.id))]);
    assert.deepEqual(top, ['tday-2026-12-03','tday-2026-12-04'], 'today first, then what’s ahead');
    const arc=page.locator('details.pastdays');
    assert.equal(await arc.getAttribute('open'), null, 'past days are folded away');
    assert.match(await arc.locator('> summary').innerText(), /Past days[\s\S]*2 days · Tue Dec 1 – Wed Dec 2/);
    assert.equal(await page.isVisible('#tday-2026-12-01'), false);
    assert.deepEqual(await page.$$eval('.cal button.past', els=>els.map(e=>e.dataset.jump)), ['2026-12-01','2026-12-02']);
    assert.equal(await page.$eval('.cal button.today', e=>e.dataset.jump), '2026-12-03');
    // tapping a past date opens the archive and goes to it
    await page.click('.cal [data-jump="2026-12-01"]');
    await page.waitForFunction(()=>{ const r=document.getElementById('tday-2026-12-01').getBoundingClientRect(); return r.height>0; });
    assert.equal(await arc.getAttribute('open'), '');
    assert.deepEqual(page.errors, []);
    await page.context().close();
    // after the trip, every day shows again
    const p2=await openPage(browser, srv.url, {storage:VISITOR, openAll:false});
    await makeTrip(p2); await p2.clock.setFixedTime(new Date('2026-12-10T20:00:00Z')); await inPage(p2, m=>m.renderAll());
    assert.equal(await p2.locator('details.pastdays').count(), 0); assert.equal(await p2.isVisible('#tday-2026-12-01'), true);
    await p2.context().close();
  });

  test('back to top: appears once you scroll down the agenda, and takes you back up', async()=>{
    for(const viewport of [{width:1280,height:900},{width:390,height:844}]){
      const page=await openPage(browser, srv.url, {storage:VISITOR, openAll:false, viewport});
      await makeTrip(page, {start:'2026-12-13', end:'2026-12-27'});
      const tt=page.locator('#totop');
      assert.equal(await tt.evaluate(e=>e.classList.contains('show')), false, 'hidden at the top');
      await page.$eval('#pbody', e=>e.scrollTo(0,1500));
      await page.waitForFunction(()=>document.getElementById('totop').classList.contains('show'));
      if(viewport.width<500){ const [b,m]=await Promise.all([tt.boundingBox(), page.locator('#mview').boundingBox()]); assert.ok(b.y+b.height<=m.y, 'sits above the Map | Planner switch'); }
      await tt.click();
      await page.waitForFunction(()=>document.getElementById('pbody').scrollTop===0, null, {timeout:3000});
      await page.waitForFunction(()=>!document.getElementById('totop').classList.contains('show'));
      assert.deepEqual(page.errors, []);
      await page.context().close();
    }
  });

  test('Logistics tab: packing picked from the plan, grocery summary, printout; the group folds away', async()=>{
    const page=await openPage(browser, srv.url, {storage:{...VISITOR,'mdm-me':JSON.stringify({id:'u1',name:'Kyle'})}, openAll:false});
    await makeTrip(page);
    const day=page.locator('#tday-2026-12-02');
    await day.locator('.actadd input').fill('Snorkel Turtle Town'); await day.locator('.actadd button').click(); await day.locator('[data-tpick-done]').click();
    await page.locator('#tday-2026-12-03 .actadd input').fill('Haleakalā sunrise'); await page.locator('#tday-2026-12-03 .actadd button').click();
    await inPage(page, m=>{ m.tripWrite(['party'],{adults:2,kids:1}); m.groceryAdd('Poke for 6','Foodland'); m.renderAll(); });
    assert.equal(await page.textContent('[data-vtab="group"]'), '🧳 Logistics');
    await page.click('[data-vtab="group"]');
    const pack=page.locator('details[data-keep="pack"]');
    assert.equal(await pack.getAttribute('open'), null, 'everything folded, so all three are in view');
    assert.match(await pack.locator('summary').innerText(), /\d+ items picked for your dates and plans/);
    await pack.locator('summary').click();
    const txt=await pack.innerText();
    assert.match(txt, /Mineral sunscreen[\s\S]*Maui County only allows mineral sunscreens/);
    assert.match(txt, /Mask & snorkel[\s\S]*\(Wed Dec 2\)/, 'snorkel gear, tied to the day it’s for');
    assert.match(txt, /Warm jacket, beanie & gloves[\s\S]*Haleakalā sunrise reservation/);
    assert.match(txt, /Car or booster seats/, 'kids on the trip'); assert.match(txt, /Binoculars[\s\S]*whale season/, 'December');
    assert.doesNotMatch(txt, /Road to Hāna|Aloha wear/, 'nothing for plans you don’t have');
    // check one off and add your own; both stay on this device after a reload
    await page.check('[data-pack="sun"]'); await page.fill('#packitem','Ukulele'); await page.click('#packf button');
    await page.check('.pk:has-text("Ukulele") input');
    await page.reload(); await page.waitForSelector('.tripbar'); await page.click('[data-vtab="group"]'); await page.click('details[data-keep="pack"] > summary');
    assert.equal(await page.isChecked('[data-pack="sun"]'), true);
    assert.match(await page.locator('details[data-keep="pack"] summary').innerText(), /2 of \d+ packed/);
    await page.locator('.pk:has-text("Ukulele") [data-pack-del]').click();
    assert.equal(await page.locator('.pk:has-text("Ukulele")').count(), 0);
    // grocery & printout cards
    assert.match(await page.locator('.lcard').first().innerText(), /Grocery List[\s\S]*1 to get[\s\S]*Poke for 6/);
    assert.equal(await page.locator('.logi [data-trip-print]').count(), 1);
    await page.click('.logi [data-grocery-open]'); await page.waitForSelector('#gform'); await page.click('#back');
    // the old Group content is folded at the bottom
    assert.equal(await page.locator('details[data-keep="group"]').getAttribute('open'), null);
    assert.equal(await page.isVisible('.members'), false);
    await page.click('details[data-keep="group"] > summary'); assert.equal(await page.isVisible('.members'), true);
    assert.deepEqual(page.errors, []);
    await page.context().close();
  });

  test('shared grocery list: add with notes, comment, check off, remove, and it prints', async()=>{
    const page=await openPage(browser, srv.url, {storage:{...VISITOR,'mdm-me':JSON.stringify({id:'u1',name:'Kyle'})}, openAll:false});
    await makeTrip(page);
    assert.equal(await page.locator('.printbar [data-trip-print]').count(), 1, 'Print itinerary stays at the bottom of the plan');
    assert.equal(await page.locator('.printbar [data-grocery-open]').count(), 0, 'the grocery list lives on the Logistics tab');
    await page.click('[data-vtab="group"]');
    const open=page.locator('.logi [data-grocery-open]');
    assert.match(await open.innerText(), /Open Grocery List/);
    await inPage(page, m=>{ m.tripWrite(['days','2026-12-02','meals','d'],'Tacos at home'); m.tripWrite(['days','2026-12-03','meals','b'],'Banana pancakes'); m.tripWrite(['days','2026-12-03','meals','l'],'Poke bowls'); m.renderAll(); });
    await open.click();
    assert.match(await page.textContent('#ptitle'), /Grocery List/);
    // Planned meals at the top, from the trip plan, and who it's for
    const pm=page.locator('details.pmeals');
    assert.equal(await pm.getAttribute('open'), '', 'open to start');
    assert.match((await pm.innerText()).replace(/\s+/g,' '), /How many are eating\?.*Wed Dec 2 Dinner Tacos at home Thu Dec 3 Breakfast Banana pancakes Lunch Poke bowls/);
    for(let i=0;i<4;i++) await page.click('[data-party="adults"][data-delta="1"]');
    for(let i=0;i<2;i++) await page.click('[data-party="kids"][data-delta="1"]');
    await page.click('[data-party="adults"][data-delta="-1"]');
    assert.match(await pm.locator('.party').innerText(), /Cooking for 3 adults and 2 kids/);
    assert.deepEqual(await inPage(page, m=>m.trip.party), {adults:3, kids:2});
    assert.equal(await pm.locator('.pmday').count(), 2);
    await page.fill('#gitem','Poke for 6'); await page.fill('#gnote','Foodland, ahi shoyu'); await page.click('#gform button');
    await page.fill('#gitem','Sunscreen'); await page.press('#gitem','Enter');
    assert.equal(await page.inputValue('#gitem'), '', 'ready for the next item');
    const items=()=>page.locator('.gitem .gtext>b').allInnerTexts();
    assert.deepEqual(await items(), ['Poke for 6','Sunscreen']);
    assert.match(await page.locator('.gitem').first().innerText(), /Foodland, ahi shoyu[\s\S]*Kyle/);
    // a comment on an item
    await page.locator('.gitem').first().locator('[data-g-cmt]').click();
    await page.locator('[data-g-cform] input').fill('Costco has a big tray'); await page.locator('[data-g-cform] button').click();
    assert.match(await page.locator('.gitem').first().innerText(), /1 comment[\s\S]*Kyle Costco has a big tray/);
    // check one off: it moves to "Got it"
    await page.locator('.gitem', {hasText:'Sunscreen'}).locator('[data-g-done]').check();
    assert.match(await page.locator('details.gdone summary').innerText(), /Got it \(1\)/);
    assert.equal(await page.locator('.sec .gitem').count(), 1);
    const t=await inPage(page, m=>Object.values(m.trip.grocery));
    assert.equal(t.length, 2); assert.ok(t.find(g=>g.item==='Sunscreen').done); assert.equal(Object.keys(t.find(g=>g.item==='Poke for 6').comments).length, 1);
    // the button shows what's left; the printout's grocery page lists it
    await page.click('#back');
    assert.match(await page.locator('.logi .lcard').first().innerText(), /1 to get/);
    await page.evaluate(()=>{ window.print=()=>{}; }); await page.click('[data-trip-print]');
    const g=await page.evaluate(()=>[...document.querySelectorAll('#printout .ppage')].pop().innerText);
    assert.match(g, /Poke for 6 \(Foodland, ahi shoyu\)/);
    assert.match(g, /Grocery & Store List · for 3 adults and 2 kids/); assert.doesNotMatch(g, /Sunscreen/, 'only what’s still to get');
    // remove
    await page.click('[data-grocery-open]'); await page.locator('.gitem', {hasText:'Poke'}).locator('[data-g-del]').click();
    assert.equal(await page.locator('.sec .gitem').count(), 0);
    assert.deepEqual(page.errors, []);
    await page.context().close();
  });

  test('where you’re staying: found on the map with a 🏠, directions, distances from there; or tap the map to place it', async()=>{
    const page=await openPage(browser, srv.url, {storage:{...VISITOR,'mdm-me':JSON.stringify({id:'u1',name:'Kyle'})}, openAll:false});
    await page.waitForFunction(()=>window.__mdm.S.loaded, null, {timeout:15000}).catch(()=>{});
    await page.fill('#tname','Mom’s visit'); await page.fill('#tstay','Grand Wailea'); await page.selectOption('#ttown','Wailea');
    await page.fill('#tstart','2026-12-01'); await page.fill('#tend','2026-12-04'); await page.click('#tripf button[type=submit]'); await page.waitForSelector('.tripbar');
    await page.waitForFunction(()=>window.__mdm.trip?.stay?.lat, null, {timeout:5000});
    assert.deepEqual(await inPage(page, m=>({name:m.trip.stay.name, lat:m.trip.stay.lat, lng:m.trip.stay.lng})), {name:'Grand Wailea', lat:20.6869, lng:-156.4413});
    const bar=page.locator('.staybar');
    assert.match(await bar.innerText(), /🏠 Grand Wailea Show on map · Directions/);
    assert.equal(await bar.locator('a').getAttribute('href'), 'https://www.google.com/maps/dir/?api=1&destination=Grand%20Wailea%2C%20Maui%2C%20HI');
    if(await page.evaluate(()=>window.__mdm.S.loaded)){
      assert.equal(await page.locator('.mk.staymk').count(), 1, 'a 🏠 on the map');
      await page.locator('.mk.staymk').click();
      assert.match(await page.textContent('#ptitle'), /🏠 Grand Wailea/);
      assert.match(await page.textContent('#pbody'), /Wailea Alanui Drive/);
      await page.click('#back');
    }
    // distances are from where you're staying now
    await inPage(page, m=>m.select({type:'beach',id:'polo'},false));
    assert.match(await page.textContent('#pbody'), /under a mile from where you’re staying/, 'Polo is next door to the Grand Wailea');
    await page.click('#back');
    // somewhere the lookup can't find: Set on map, then tap the map
    await page.click('[data-trip-edit]'); await page.fill('#tstay','Aunty’s house in Kula'); await page.click('#tripf button[type=submit]');
    await page.waitForSelector('.staybar [data-stay-pick]');
    assert.equal(await inPage(page, m=>m.trip.stay.lat ?? null), null);
    if(await page.evaluate(()=>window.__mdm.S.loaded)){
      await page.click('.staybar [data-stay-pick]');
      const box=await page.locator('#map').boundingBox(); await page.mouse.click(box.x+box.width*0.55, box.y+box.height*0.5);
      await page.waitForFunction(()=>window.__mdm.trip?.stay?.lat, null, {timeout:3000});
      assert.match(await page.textContent('#ptitle'), /Aunty’s house in Kula/);
    }
    assert.ok(page.geocodes.some(q=>/Aunty/.test(q)));
    assert.deepEqual(page.errors, []);
    await page.context().close();
  });

  test('during the trip, Today and Look Ahead show that day’s schedule and light up its map buttons', async()=>{
    const page=await openPage(browser, srv.url, {storage:{...VISITOR,'mdm-me':JSON.stringify({id:'u1',name:'Kyle'})}, openAll:false});
    await page.fill('#tname','Mom’s visit'); await page.fill('#tstart','2026-11-29'); await page.fill('#tend','2026-12-03'); await page.click('#tripf button[type=submit]'); await page.waitForSelector('.tripbar');
    // nothing planned today yet: the block says so; no map buttons lit
    assert.match(await page.locator('.daysched').innerText(), /📅 Today[\s\S]*Nothing planned yet/);
    assert.equal(await page.locator('.lyr.onplan').count(), 0);
    await inPage(page, m=>{ m.addSpotPick('surf','cove','2026-11-29'); m.addSpotPick('sky','','2026-11-29'); m.addSpotPick('beach','Maluaka','2026-12-01');
      m.tripWrite(['days','2026-11-29','meals','d'],'Poke at home'); m.renderAll(); });
    const ev=await inPage(page, m=>{ const e=m.allEvents().find(x=>(x.days||[]).includes('2026-11-29') && +x.sort); m.toggleStar(e.id,'2026-11-29'); return e.title; });
    const today=await page.locator('.daysched').innerText();
    assert.match(today, /Surf: The Cove/); assert.match(today, /Stargazing/); assert.ok(today.includes(ev)); assert.match(today, /Dinner\s*Poke at home/);
    assert.doesNotMatch(today, /Maluaka/, 'only today');
    assert.deepEqual(await page.locator('.lyr.onplan').evaluateAll(b=>b.map(x=>x.dataset.l).sort()), ['event','sky','surf']);
    assert.equal(await page.getAttribute('.lyr[data-l="surf"]','aria-description'), 'On today’s plan');
    // Look Ahead: pick Tue Dec 1
    await page.click('#vAhead'); await page.click('#days .day[data-d="2026-12-01"]');
    const tue=await page.locator('.daysched').innerText();
    assert.match(tue, /📅 Tue Dec 1/); assert.match(tue, /Beach: Maluaka/); assert.doesNotMatch(tue, /Cove/);
    assert.deepEqual(await page.locator('.lyr.onplan').evaluateAll(b=>b.map(x=>x.dataset.l)), ['beach']);
    // Open this day in the plan
    await page.click('.daysched [data-jump-plan]');
    assert.equal(await page.getAttribute('[data-vtab="plan"]','aria-selected'), 'true');
    assert.deepEqual(page.errors, []);
    await page.context().close();
  });

  test('before the trip starts, nothing changes', async()=>{
    const page=await openPage(browser, srv.url, {storage:VISITOR, openAll:false});
    await makeTrip(page);   // Dec 1–4, after the test's "today"
    assert.equal(await page.locator('.daysched').count(), 0);
    await inPage(page, m=>{ m.addSpotPick('surf','cove','2026-12-01'); m.renderAll(); });
    assert.equal(await page.locator('.lyr.onplan').count(), 0);
    await page.click('#vAhead'); await page.click('#days .day[data-d="2026-12-01"]');
    assert.equal(await page.locator('.daysched').count(), 0, 'Look Ahead too');
    assert.equal(await page.locator('.lyr.onplan').count(), 0);
    await page.context().close();
  });

  test('full-screen planner on a computer: days side by side, Esc goes back; phones don’t show the button', async()=>{
    const page=await openPage(browser, srv.url, {viewport:{width:1440,height:900}, storage:VISITOR, openAll:false});
    await makeTrip(page);
    assert.ok(await page.isVisible('#planFull'));
    await page.click('#planFull');
    assert.ok(await page.evaluate(()=>document.body.classList.contains('planfull')));
    const w=await page.evaluate(()=>document.getElementById('panel').getBoundingClientRect().width); assert.equal(Math.round(w), 1440, 'fills the screen');
    for(const sel of ['.rail','.hdr','#mapctl']) assert.equal(await page.isVisible(sel), false, sel+' hidden');
    const tops=await page.locator('.tdays .tripday').evaluateAll(e=>e.slice(0,3).map(x=>Math.round(x.getBoundingClientRect().top)));
    assert.equal(new Set(tops).size, 1, 'the first three days sit side by side');
    assert.equal(await page.getAttribute('#planFull','aria-label'), 'Back to the map');
    await page.keyboard.press('Escape');
    assert.equal(await page.evaluate(()=>document.body.classList.contains('planfull')), false);
    assert.ok(await page.isVisible('.rail'));
    await page.context().close();
    const phone=await openPage(browser, srv.url, {viewport:{width:390,height:844}, storage:VISITOR, openAll:false});
    assert.equal(await phone.isVisible('#planFull'), false);
    await phone.context().close();
  });

  test('event cards have Google Maps directions', async()=>{
    const page=await openPage(browser, srv.url, {storage:VISITOR, openAll:false});
    const e=await inPage(page, m=>{ const x=m.allEvents().find(e=>e.place); m.select({type:'event',id:x.id},false); return {place:x.place, town:x.town}; });
    const a=page.locator('#pbody a', {hasText:'Directions in Google Maps'});
    const href=await a.getAttribute('href');
    assert.ok(href.startsWith('https://www.google.com/maps/dir/?api=1&destination='));
    assert.equal(decodeURIComponent(href.split('destination=')[1]), [e.place, e.town, /\b(HI|Hawai)/i.test(e.place)?'':'Maui, HI'].filter(Boolean).join(', '));
    assert.equal(await a.getAttribute('target'), '_blank');
    await page.context().close();
  });

  test('beach favorites on a trip are shared with the group and logged', async()=>{
    const page=await openPage(browser, srv.url, {storage:{...VISITOR,'mdm-me':JSON.stringify({id:'u1',name:'Kyle'})}, openAll:false});
    await makeTrip(page);
    await inPage(page, m=>m.toggleFav('maluaka'));
    assert.deepEqual(await inPage(page, m=>Object.keys(m.trip.favBeaches||{})), ['maluaka']);
    assert.equal(await page.evaluate(()=>localStorage.getItem('mdm-favbeach')), null, 'not a device favorite');
    await openGroup(page); await page.click('#logbox summary');
    assert.match((await page.locator('.logline').allInnerTexts()).join(' | '), /added Maluaka to favorite beaches/);
    // it can go on a day like any map spot
    await page.click('[data-vtab="plan"]');
    await page.locator('#tday-2026-12-02 [data-spot-add]').selectOption('beach'); await page.fill('#tday-2026-12-02 [data-spot-form] input','Maluaka'); await page.click('#tday-2026-12-02 [data-spot-form] button[type=submit]');
    assert.ok((await page.locator('#tday-2026-12-02 .actitle').evaluateAll(e=>e.map(x=>x.value))).includes('Beach: Maluaka'));
    await page.locator('#tday-2026-12-02 [data-go="beach:maluaka"]').click();
    assert.match(await page.textContent('#ptitle'), /Maluaka/);
    assert.deepEqual(page.errors, []);
    await page.context().close();
  });

  test('Explore tab: no South Maui section for visitors, and stars only on trip days', async()=>{
    const page=await openPage(browser, srv.url, {storage:VISITOR, openAll:false});
    await makeTrip(page);
    await page.click('[data-vtab="explore"]');
    assert.ok(await page.isVisible('#askq'));
    assert.equal(await page.locator('#pbody h3',{hasText:'South Maui Activities'}).count(), 0);
    await page.locator('#pbody .sech',{hasText:'Community events'}).click();
    assert.equal(await page.locator('#pbody .star').count(), 0, 'today (Nov 29) is before the trip');
    await page.click('#vAhead'); await page.click('.day[data-d="2026-12-02"]'); await page.click('[data-evtab=recurring]');
    assert.ok(await page.locator('#pbody .star').count()>0, 'Dec 2 is a trip day');
    await page.context().close();
  });

  test('calendar file and the share message without Firebase', async()=>{
    const page=await openPage(browser, srv.url, {storage:VISITOR, openAll:false});
    await makeTrip(page, {name:'Nunez, Christmas'});
    const id=await firstEventOn(page,'2026-12-01');
    await inPage(page, (m,id)=>{ m.toggleStar(id,'2026-12-01'); m.tripWrite(['days','2026-12-01','meals','d'],'Monkeypod Kitchen'); }, id);
    const ics=await inPage(page, m=>m.icsText(m.trip));
    assert.match(ics, /BEGIN:VCALENDAR[\s\S]*X-WR-CALNAME:Nunez\\, Christmas[\s\S]*DTSTART;VALUE=DATE:20261201[\s\S]*SUMMARY:Meals: Monkeypod Kitchen[\s\S]*END:VCALENDAR$/);
    assert.equal((ics.match(/BEGIN:VEVENT/g)||[]).length, 2);
    await page.click('[data-trip-share]');
    assert.match(await page.textContent('.tripbar'), /Sharing works once your free Firebase project is connected/);
    await page.context().close();
  });

  test('new weather or swell arriving doesn’t wipe what’s typed in the trip form', async()=>{
    const page=await openPage(browser, srv.url, {storage:VISITOR, openAll:false});
    await page.fill('#tname','Half typed'); await page.fill('#tstart','2026-12-01');
    await inPage(page, m=>m.renderAll());
    assert.equal(await page.inputValue('#tname'), 'Half typed'); assert.equal(await page.inputValue('#tstart'), '2026-12-01');
    await page.context().close();
  });

  test('dates are checked', async()=>{
    const page=await openPage(browser, srv.url, {storage:VISITOR, openAll:false});
    await page.fill('#tname','X'); await page.fill('#tstart','2026-12-10'); await page.fill('#tend','2026-12-05');
    await page.click('#tripf button[type=submit]');
    assert.equal(await page.locator('.tripbar').count(), 0);
    await page.context().close();
  });
});

describe('trip members, comments and the change log', ()=>{
  test('name, comment on a day, see who changed what', async()=>{
    const page=await openPage(browser, srv.url, {storage:{...VISITOR, 'mdm-me':''}, openAll:false});
    await page.fill('#tme','Kyle'); await makeTrip(page);
    assert.equal(await page.locator('#namef').count(), 0, 'no name prompt once the creator gave a name');
    const day=page.locator('#tday-2026-12-02');
    await day.locator('.actadd input').fill('Snorkel Turtle Town'); await day.locator('.actadd button').click(); await day.locator('[data-slot-tog="am"]').click(); await day.locator('[data-tpick-done]').click();
    await day.locator('summary').click(); await day.locator('[data-meal="d"]').fill('Tacos at home'); await day.locator('[data-meal="d"]').press('Enter');
    // a comment posted on the day shows in the Group section too
    await day.locator('[data-dcform] input').fill('Can we go early before the wind?'); await day.locator('[data-dcform] button').click();
    assert.match(await day.locator('.dcmt').innerText(), /Kyle\s+just now[\s\S]*Can we go early before the wind\?/);
    await openGroup(page);
    assert.match(await page.textContent('.members'), /Kyle \(you\)/);
    await page.selectOption('#cmtfilter',''); assert.match(await page.textContent('.cmt'), /Can we go early[\s\S]*|about Wed Dec 2/);
    assert.match(await page.textContent('.cmt'), /about Wed Dec 2/);
    assert.match(await page.textContent('[data-vtab="group"]'), /Logistics/);
    await page.click('#logbox summary');
    const log=await page.locator('.logline').allInnerTexts();
    assert.match(log[0], /^Kyle commented on Wed Dec 2/);
    log.shift();
    assert.match(log[0], /^Kyle set dinner for Wed Dec 2: “Tacos at home”/);
    assert.match(log[1], /^Kyle set the time for “Snorkel Turtle Town” on Wed Dec 2: Morning/);
    assert.match(log[2], /^Kyle added “Snorkel Turtle Town” on Wed Dec 2/);
    await page.click('[data-cmt-del]'); assert.equal(await page.locator('.cmt').count(), 0);
    assert.deepEqual(page.errors, []);
    await page.context().close();
  });
  test('polls: create with several options, vote, change, undo; polls fold closed', async()=>{
    const page=await openPage(browser, srv.url, {storage:{...VISITOR, 'mdm-me':JSON.stringify({id:'ukyle',name:'Kyle'})}, openAll:false});
    await makeTrip(page); await openGroup(page);
    await page.click('[data-poll-new]');
    await page.fill('#pollq','Which luau?'); await page.fill('[data-poll-opt="0"]','Old Lāhaina Lūʻau'); await page.fill('[data-poll-opt="1"]','Feast at Lele');
    await page.click('[data-poll-optadd]'); await page.fill('[data-poll-opt="2"]','Te Au Moana');
    await page.click('[data-poll-optadd]'); await page.click('[data-poll-optdel="3"]');      // add and remove a blank option
    await page.click('#pollf button[type=submit]');
    const poll=page.locator('.poll').first();
    assert.equal(await poll.getAttribute('open'), '', 'the new poll opens for its creator');
    assert.deepEqual(await poll.locator('.pollbar .pt').allInnerTexts(), ['Old Lāhaina Lūʻau','Feast at Lele','Te Au Moana']);
    await poll.locator('[data-vote="o1"]').click();
    assert.match(await poll.locator('summary').innerText(), /1 vote · Leading: Feast at Lele/);
    assert.match(await poll.locator('[data-vote="o1"]').innerText(), /✓ Feast at Lele\s*1\s*Kyle/);
    await poll.locator('[data-vote="o2"]').click();
    assert.equal(await inPage(page, m=>Object.values(m.trip.polls)[0].votes.ukyle), 'o2', 'changing a vote moves it');
    await poll.locator('[data-vote="o2"]').click();
    assert.match(await poll.locator('summary').innerText(), /0 votes · No votes yet/, 'tapping your vote again undoes it');
    await poll.locator('summary').click(); assert.equal(await poll.getAttribute('open'), null);
    await page.reload(); await page.waitForSelector('.tripbar'); await openGroup(page);
    assert.equal(await page.locator('.poll').first().getAttribute('open'), null, 'polls start folded');
    await page.click('[data-poll-new]'); await page.fill('#pollq','Too few'); await page.fill('[data-poll-opt="0"]','Only one'); await page.click('#pollf button[type=submit]');
    assert.equal(await page.locator('.poll').count(), 1, 'a poll needs two options');
    await page.click('[data-poll-cancel]');
    await page.locator('.poll summary').click(); await page.click('[data-poll-del]');
    assert.equal(await page.locator('.poll').count(), 0);
    assert.deepEqual(page.errors, []);
    await page.context().close();
  });

  test('someone without a name is asked for one before commenting', async()=>{
    const page=await openPage(browser, srv.url, {storage:{...VISITOR, 'mdm-me':''}, openAll:false});
    await makeTrip(page);
    assert.ok(await page.isVisible('#namef'));
    await openGroup(page);
    assert.equal(await page.isDisabled('#cmttext'), true);
    await page.fill('#myname','Grandma Sue'); await page.click('#namef button');
    assert.equal(await page.locator('#namef').count(), 0);
    assert.equal(await page.isDisabled('#cmttext'), false);
    assert.match(await page.textContent('.members'), /Grandma Sue \(you\)/);
    await page.context().close();
  });

  test('a second device can be the same person (tap your name, or type it)', async()=>{
    const page=await openPage(browser, srv.url, {storage:{...VISITOR, 'mdm-me':JSON.stringify({id:'ukyle',name:'Kyle'})}, openAll:false});
    await makeTrip(page);
    // Now "the phone": a new device id with no name yet
    await page.evaluate(()=>localStorage.setItem('mdm-me', JSON.stringify({id:'uphone', name:''})));
    await page.click('[data-vtab="explore"]'); await page.click('[data-vtab="plan"]'); await page.waitForSelector('#namef');
    assert.match(await page.textContent('#namef'), /Already on this trip/);
    await page.click('[data-iam="ukyle"]');
    assert.equal(await page.locator('#namef').count(), 0);
    assert.deepEqual(JSON.parse(await page.evaluate(()=>localStorage.getItem('mdm-me'))), {id:'ukyle', name:'Kyle'});
    await openGroup(page);
    assert.match(await page.textContent('.members'), /Kyle \(you\)/);
    assert.equal(await page.locator('.members .who').count(), 1, 'no duplicate Kyle');
    // "Change my name" by mistake: your own name is listed (this device) and Cancel puts it back
    await page.click('[data-rename]');
    assert.match(await page.textContent('[data-iam="ukyle"]'), /Kyle \(this device\)/);
    await page.click('[data-name-cancel]');
    assert.equal(await page.locator('#namef').count(), 0); assert.equal(JSON.parse(await page.evaluate(()=>localStorage.getItem('mdm-me'))).name, 'Kyle');
    await page.click('[data-rename]'); await page.click('[data-iam="ukyle"]');
    assert.equal(JSON.parse(await page.evaluate(()=>localStorage.getItem('mdm-me'))).name, 'Kyle', 'tapping your own name works too');
    // Switch device again and just type the name: lowercase still matches, and the phone's stray entry is dropped
    await page.click('[data-rename]');
    await page.evaluate(()=>localStorage.setItem('mdm-me', JSON.stringify({id:'uphone2', name:''})));
    await page.fill('#myname','kyle'); await page.click('#namef button');
    assert.equal(JSON.parse(await page.evaluate(()=>localStorage.getItem('mdm-me'))).id, 'ukyle');
    assert.equal(await page.locator('.members .who').count(), 1);
    assert.deepEqual(page.errors, []);
    await page.context().close();
  });
});

describe('shared trips (Firebase)', ()=>{
  test('Add to Home Screen opens the trip: the address carries ?trip=, and an empty start screen can paste a link', async()=>{
    const ctx=await browser.newContext({viewport:{width:390,height:844}});
    const a=await openPageIn(ctx, srv.url, {storage:VISITOR, firebase:true, openAll:false});
    await makeTrip(a, {name:'Mom’s visit'}); await a.waitForSelector('.sync.live');
    const id=await inPage(a, m=>m.trip.id);
    // what a home-screen app would open: just ?trip= (no hash), in fresh storage
    const fresh={'mdm-mode':'', 'mdm-trip-cur':'null', 'mdm-trips-v1':'{}'};   // no remembered trip (the stand-in database is shared within this browser profile)
    const b=await openPageIn(ctx, srv.url, {storage:fresh, query:'trip='+id, firebase:true, openAll:false});
    await b.waitForSelector('.tripbar'); assert.equal(await inPage(b, m=>m.trip.name), 'Mom’s visit');
    // a home-screen app that opened empty: paste the link
    const c=await openPageIn(ctx, srv.url, {storage:{...fresh, 'mdm-mode':'visitor'}, firebase:true, openAll:false});
    await c.waitForSelector('#joinf');
    await c.fill('#joinlink','nope'); await c.click('#joinf button'); assert.ok(await c.isVisible('#joinf'), 'not a link: stays put');
    await c.fill('#joinlink','https://kylenunez2015-maker.github.io/maui-day-map/#trip='+id); await c.click('#joinf button');
    await c.waitForSelector('.tripbar'); assert.equal(await inPage(c, m=>m.trip.name), 'Mom’s visit');
    assert.ok(c.url().includes('trip='+id));
    assert.deepEqual([...a.errors, ...b.errors, ...c.errors], []);
    await ctx.close();
  });

  test('a new private link: the trip moves to a fresh link and the old one stops working for everyone', async()=>{
    const ctx=await browser.newContext({viewport:{width:1280,height:900}});
    const a=await openPageIn(ctx, srv.url, {storage:VISITOR, firebase:true, openAll:false});
    await a.evaluate(()=>localStorage.setItem('mdm-me', JSON.stringify({id:'ukyle', name:'Kyle'})));
    await makeTrip(a, {name:'Family Christmas'}); await a.waitForSelector('.sync.live');
    await inPage(a, m=>{ m.addSpotPick('surf','cove','2026-12-02'); m.groceryAdd('Poke','Foodland'); });
    const oldUrl=a.url(), oldHash=oldUrl.slice(oldUrl.indexOf('#')), oldId=oldHash.slice(6);
    const b=await openPageIn(ctx, srv.url, {storage:{'mdm-mode':'local'}, firebase:true, openAll:false, hash:oldHash});
    await b.waitForSelector('.sync.live'); assert.match(await b.textContent('.tripbar'), /Dec 1/);
    // make it: asks first
    await a.click('[data-rekey]');
    assert.match(await a.locator('.rekeyask').innerText(), /stops working for everyone/);
    await a.click('[data-rekey-no]'); assert.equal(await a.locator('.rekeyask').count(), 0, 'Cancel leaves it alone');
    await a.click('[data-rekey]'); await a.click('[data-rekey-go]');
    await a.waitForSelector('.newlink');
    const fresh=await a.inputValue('.newlink input'), newId=fresh.split('#trip=')[1];
    assert.match(newId, /^[A-Za-z0-9]{20}$/); assert.notEqual(newId, oldId);
    assert.ok(a.url().endsWith('#trip='+newId), 'the address bar has the new link');
    await a.waitForSelector('.sync.live');
    assert.equal(await inPage(a, m=>m.trip.name), 'Family Christmas');
    assert.ok(await inPage(a, m=>Object.values(m.trip.days['2026-12-02'].acts).some(x=>x.title==='Surf: The Cove')), 'the plan came along');
    assert.ok(await inPage(a, m=>Object.values(m.trip.grocery).some(g=>g.item==='Poke')), 'the grocery list came along');
    // the other page, still on the old link, is shut out and its copy is gone
    await b.waitForFunction(()=>/new private link/.test(document.getElementById('pbody').textContent), null, {timeout:5000});
    assert.equal(await b.evaluate(id=>!!JSON.parse(localStorage.getItem('mdm-trips-v1')||'{}')[id], oldId), false);
    // the new link opens the trip
    const c=await openPageIn(ctx, srv.url, {storage:{'mdm-mode':'local'}, firebase:true, openAll:false, hash:'#trip='+newId});
    await c.waitForSelector('.sync.live'); assert.equal(await inPage(c, m=>m.trip.name), 'Family Christmas');
    await openGroup(c); await c.click('#logbox summary');
    assert.match((await c.locator('.logline').allInnerTexts()).join(' | '), /Kyle made a new private link/);
    assert.deepEqual([...a.errors, ...b.errors, ...c.errors], []);
    await ctx.close();
  });

  test('two family members on the same link see each other’s changes', async()=>{
    const ctx=await browser.newContext({viewport:{width:1280,height:900}});
    const a=await openPageIn(ctx, srv.url, {storage:VISITOR, firebase:true, openAll:false});
    await a.evaluate(()=>localStorage.setItem('mdm-me', JSON.stringify({id:'ukyle', name:'Kyle'})));
    await makeTrip(a, {name:'Family Christmas'});
    await a.waitForSelector('.sync.live');
    const link=a.url(), hash=link.slice(link.indexOf('#'));
    assert.equal(await inPage(a, m=>m.tripLink(m.trip.id)), link.replace(/\?[^#]*/,''));
    assert.match(link, /\?mdmtest&trip=[A-Za-z0-9]{20}#trip=/, 'the address carries the trip (for Add to Home Screen), alongside the hash');

    const b=await openPageIn(ctx, srv.url, {storage:{'mdm-mode':'local','mdm-trip-cur':''}, firebase:true, openAll:false, hash});
    // both pages share one browser profile here, so give B its own identity
    await b.evaluate(()=>localStorage.setItem('mdm-me', JSON.stringify({id:'uallison', name:''})));
    await b.waitForSelector('.sync.live');
    assert.equal(await b.textContent('#modeBtn'), 'Visitor', 'a trip link opens the visitor planner');
    assert.equal(await b.textContent('#ptitle'), 'Family Christmas');

    await b.locator('#tday-2026-12-03 summary').click();
    await b.locator('#tday-2026-12-03 [data-meal="l"]').fill('Poke from Foodland'); await b.locator('#tday-2026-12-03 [data-meal="l"]').press('Enter');
    await a.waitForFunction(()=>document.querySelector('#tday-2026-12-03 [data-meal="l"]')?.value==='Poke from Foodland', null, {timeout:5000});
    const id=await firstEventOn(a,'2026-12-03');
    await inPage(a, (m,id)=>m.toggleStar(id,'2026-12-03'), id);
    await b.waitForFunction(()=>document.querySelectorAll('#tday-2026-12-03 .acts .titem.starred').length===1, null, {timeout:5000});
    await b.locator('#tday-2026-12-04 .actadd input').fill('Haleakalā sunrise'); await b.locator('#tday-2026-12-04 .actadd button').click(); await b.locator('#tday-2026-12-04 [data-act-time="time"]').fill('05:30');
    await a.waitForFunction(()=>[...document.querySelectorAll('#tday-2026-12-04 .actitle')].some(i=>i.value==='Haleakalā sunrise'), null, {timeout:5000});
    // the grocery list is shared too
    await inPage(a, m=>m.groceryAdd('Shave ice syrup','Lilikoi'));
    await b.click('[data-vtab="group"]'); await b.click('[data-grocery-open]');
    await b.waitForFunction(()=>[...document.querySelectorAll('.gitem .gtext>b')].some(x=>x.textContent==='Shave ice syrup'), null, {timeout:5000});
    await b.click('#back');

    await b.fill('#myname','Allison'); await b.click('#namef button');
    await openGroup(b); await b.fill('#cmttext','Love this plan!'); await b.click('#cmtf button[type=submit]');
    await openGroup(a);
    await a.waitForFunction(()=>/Allison[\s\S]*Love this plan!/.test(document.querySelector('.cmts')?.textContent||''), null, {timeout:5000});
    assert.match(await a.textContent('.members'), /Kyle[\s\S]*Allison/);   // (both pages share one device here, so “you” isn't checked)
    await a.click('[data-poll-new]'); await a.fill('#pollq','Beach or pool?'); await a.fill('[data-poll-opt="0"]','Beach'); await a.fill('[data-poll-opt="1"]','Pool'); await a.click('#pollf button[type=submit]');
    await b.waitForFunction(()=>/Beach or pool\?/.test(document.querySelector('.polls')?.textContent||''), null, {timeout:5000});
    await b.locator('.poll summary').click(); await b.locator('[data-vote="o0"]').click();
    await a.waitForFunction(()=>/1 vote · Leading: Beach/.test(document.querySelector('.poll summary')?.textContent||''), null, {timeout:5000});
    await a.click('#logbox summary');
    assert.match((await a.locator('.logline').allInnerTexts()).join(' | '), /set the time for “Haleakalā sunrise” on Fri Dec 4: 5:30 AM/);
    await a.click('[data-vtab="plan"]');
    await a.click('[data-trip-share]');
    assert.doesNotMatch(await a.textContent('.tripbar'), /Firebase project is connected/);
    assert.deepEqual([...a.errors, ...b.errors], []);
    await ctx.close();
  });
});
