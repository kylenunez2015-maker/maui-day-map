// Unit tests for the page's own logic, run inside the real page with a fixed clock.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { startServer, launch, openPage, inPage } from './helpers.mjs';

let srv, browser, page;
before(async()=>{ srv=await startServer(); browser=await launch(); page=await openPage(browser, srv.url); });
after(async()=>{ await browser?.close(); srv?.server.close(); });

describe('dates in Hawaiʻi time', ()=>{
  test('today is the Hawaiʻi date, not the UTC date', async()=>{
    // 02:00 UTC on Nov 30 is still Nov 29 in Hawaiʻi
    assert.equal(await inPage(page, m=>m.todayStr()), '2026-11-29');
  });
  test('Look Ahead covers the next 5 days, starting tomorrow', async()=>{
    assert.deepEqual(await inPage(page, m=>m.aheadDays()), ['2026-11-30','2026-12-01','2026-12-02','2026-12-03','2026-12-04']);
  });
  test('day labels', async()=>{
    assert.deepEqual(await inPage(page, m=>m.dlab('2026-12-13')), {dow:'Sun', md:'Dec 13', long:'Sunday'});
    assert.equal(await inPage(page, m=>m.dayDiff('2026-11-29','2026-12-13')), 14);
  });
});

describe('tides', ()=>{
  test('interpolated height passes through each prediction and stays between neighbors', async()=>{
    const r = await inPage(page, m=>{
      const P=[{t:0,v:0.2,type:'L'},{t:6*36e5,v:2.0,type:'H'},{t:12*36e5,v:0.4,type:'L'}];
      return { atLow:m.heightAt(0,P), atHigh:m.heightAt(6*36e5,P), mid:m.heightAt(3*36e5,P), outside:m.heightAt(-1,P) };
    });
    assert.ok(Math.abs(r.atLow-0.2)<1e-9); assert.ok(Math.abs(r.atHigh-2.0)<1e-9);
    assert.ok(Math.abs(r.mid-1.1)<1e-9, 'halfway between low and high is the average');
    assert.equal(r.outside, null);
  });
  test('daytime low-tide windows are found around a midday low', async()=>{
    const w = await inPage(page, m=>{
      const s=m.dayStart('2026-12-01'), P=[{t:s-3*36e5,v:1.8,type:'H'},{t:s+12*36e5,v:0.0,type:'L'},{t:s+24*36e5,v:1.9,type:'H'}];
      return m.tideWindows('2026-12-01',P,'L').map(x=>({a:(x.a-s)/36e5, b:(x.b-s)/36e5}));
    });
    assert.equal(w.length, 1); assert.ok(w[0].a<12 && w[0].b>12, 'window brackets the low'); assert.ok(w[0].b-w[0].a>=0.5);
  });
});

describe('surf', ()=>{
  test('parses NWS height ranges', async()=>{
    assert.deepEqual(await inPage(page, m=>[m.rangeNums('2-4'), m.rangeNums('10 – 15'), m.rangeNums('flat')]), [[2,4],[10,15],null]);
  });
  test('rates The Cove by its own fun range and picks AM/PM', async()=>{
    const r = await inPage(page, m=>{
      const cove=m.SURF.find(s=>s.id==='cove'), keep=m.S.surf, out={};
      const day=(am,pm)=>({days:{'2026-11-29':{south:{am,pm}}}});
      m.S.surf=day('0-1','0-1');  out.small=m.surfFor(cove,'2026-11-29').status.t;
      m.S.surf=day('1-3','2-3');  out.good=m.surfFor(cove,'2026-11-29').status.k; out.slot=m.surfFor(cove,'2026-11-29').slot;
      m.S.surf=day('8-12','8-12'); out.big=m.surfFor(cove,'2026-11-29').status.k;
      m.S.surf=keep; return out;
    });
    assert.equal(r.small,'Small'); assert.equal(r.good,'good'); assert.equal(r.slot,'pm', '4 PM uses the afternoon number'); assert.equal(r.big,'poor');
  });
  test('surf estimate from swell (Komar–Gaughan) matches hand-worked cases', async()=>{
    const r = await inPage(page, m=>[m.surfEstimate({h:1.7,p:12}), m.surfEstimate({h:6.4,p:8}), m.surfEstimate({h:0.2,p:6}), m.surfEstimate(null), m.surfEstimate({h:2,p:null})]);
    assert.deepEqual(r, ['2-4','6-10','0-1',null,null]);
  });
  test('days NWS covers use NWS; later days fall back to the model estimate', async()=>{
    const r = await inPage(page, m=>{
      const cove=m.SURF.find(s=>s.id==='cove'), keep=m.S.surf;
      m.S.surf={days:{'2026-11-29':{south:{am:'1-2',pm:'1-2'}}}};
      const nws=m.surfFor(cove,'2026-11-29'), est=m.surfFor(cove,'2026-12-03'), none=m.surfFor(cove,'2026-12-20');
      m.S.surf=keep; return {nws:[nws.range,nws.est], est:[est.range,est.est,est.status.k], none};
    });
    assert.deepEqual(r.nws, ['1-2',false]); assert.deepEqual(r.est, ['2-4',true,'good']); assert.equal(r.none, null, 'beyond the model: nothing');
  });
  test('live swell model text, and the compass', async()=>{
    const r = await inPage(page, m=>({ now:m.liveSwell('south','2026-11-29'), later:m.liveSwell('north','2026-12-01'), pill:m.swellPill('south','2026-12-02'), c:[m.compass(0),m.compass(22.5),m.compass(200),m.compass(359)] }));
    assert.equal(r.now, 'S 1.7 ft @ 12s (model, now)');
    assert.equal(r.later, 'NNE 6.4 ft @ 8s (model, 7 AM)');
    assert.equal(r.pill, 'Swell 1.7 ft');
    assert.deepEqual(r.c, ['N','NNE','SSW','N']);
  });
});

describe('buoys → Maui shores', ()=>{
  test('direction arcs wrap through north', async()=>{
    assert.deepEqual(await inPage(page, m=>[m.inArc(10,[290,60]), m.inArc(300,[290,60]), m.inArc(180,[290,60]), m.inArc(200,[135,250])]), [true,true,false,true]);
  });
  test('a NW swell at Waimea reaches Maui’s north shore a few hours later (deep-water group speed)', async()=>{
    const lag=await inPage(page, m=>m.swellLag({d:330,p:14,lat:21.67,lng:-158.1177}, m.SHORES.north.target));
    assert.ok(lag>3 && lag<5.5, `got ${lag}`);   // 161 km at 39 km/h ≈ 4.1 h
  });
  test('shore picks: Maui buoy first, Oʻahu stand-in otherwise, shadow factor for the west', async()=>{
    const r=await inPage(page, m=>{ const keep=m.S.buoys, now=Date.now();
      const b=(id,d,h,p)=>({id,t:now,h,p,d,lat:21.6,lng:-158.1});
      m.S.buoys={byId:{'187':{id:'187',offline:true}, '239':{id:'239',offline:true}, '106':b('106',315,8,14), '098':b('098',30,6,9), '233':b('233',190,2,15), '188':b('188',60,5,9)}};
      const north=m.shoreFromBuoys('north'), west=m.shoreFromBuoys('west'), south=m.shoreFromBuoys('south'), east=m.shoreFromBuoys('east');
      m.S.buoys.byId['187']={id:'187',t:now,h:5,p:12,d:340,lat:21.02,lng:-156.42};
      const northMaui=m.shoreFromBuoys('north'); m.S.buoys=keep;
      return {north:north.src.id, west:[west.src.id, west.shadowed, west.est], westFull:m.surfEstimate({h:8,p:14}), south:south.src.id, east:east.src.id, northMaui:[northMaui.src.id, northMaui.lag]};
    });
    assert.equal(r.north,'106'); assert.equal(r.south,'233'); assert.equal(r.east,'188');
    assert.equal(r.west[0],'106'); assert.equal(r.west[1],true); assert.notEqual(r.west[2], r.westFull, 'west is reduced for the Molokaʻi/Lānaʻi shadow');
    assert.deepEqual(r.northMaui, ['187',0], 'Pauwela takes over when it reports');
  });
});

describe('weather', ()=>{
  test('loads every town, with Kīhei first in the brief', async()=>{
    const r = await inPage(page, m=>({ towns:Object.keys(m.S.wx.towns).length, n:m.TOWNS.length, kihei:m.S.wx.towns['Kīhei'].now.t, days:m.S.wx.towns['Kīhei'].days.length, state:m.S.wxState }));
    assert.equal(r.towns, r.n); assert.equal(r.kihei, 76, 'Kīhei is the 2nd town → 75+1'); assert.equal(r.days, 6); assert.equal(r.state,'ok');
  });
  test('weather codes map to icons and words', async()=>{
    const r = await inPage(page, m=>[m.wxInfo(0,1),m.wxInfo(0,0),m.wxInfo(2),m.wxInfo(63),m.wxInfo(81),m.wxInfo(95),m.deg(78.6),m.deg(null)]);
    assert.deepEqual(r, [['☀️','Clear'],['🌙','Clear'],['⛅','Partly cloudy'],['🌧️','Rain'],['🌦️','Showers'],['⛈️','Thunderstorms'],'79°','—']);
  });
});

describe('Snorkel Store report parsing', ()=>{
  test('reads the date, three ratings, sentence notes and the summary', async()=>{
    const r = await inPage(page, m=>m.parseSnorkel(`
      <p>Monday, November 30 2026</p><h3>THE SKINNY</h3><p>Summary one. Summary two.</p>
      <p><strong>Northwest: 3.5</strong></p><p>First note. Second note! Third note?</p>
      <p><strong>Ka’anapali: 7.0</strong></p><p>Only note.</p>
      <p><strong>South Shore: 8.5</strong> Inline one. Inline two.</p>`));
    assert.equal(r.date,'2026-11-30');
    assert.deepEqual(r.regions.northwest, {rating:3.5, notes:['First note.','Second note!','Third note?']});
    assert.deepEqual(r.regions.kaanapali, {rating:7, notes:['Only note.']});
    assert.deepEqual(r.regions.south, {rating:8.5, notes:['Inline one.','Inline two.']});
    assert.equal(r.skinny,'Summary one. Summary two.');
  });
  test('refuses a page without a date, a missing zone, or an out-of-range rating', async()=>{
    const r = await inPage(page, m=>[
      m.parseSnorkel('<p>Northwest: 3</p><p>a.</p><p>Kaanapali: 4</p><p>b.</p><p>South Shore: 5</p><p>c.</p>'),
      m.parseSnorkel('<p>Monday, November 30 2026</p><p>Northwest: 3</p><p>a.</p><p>South Shore: 5</p><p>c.</p>'),
      m.parseSnorkel('<p>Monday, November 30 2026</p><p>Northwest: 30</p><p>a.</p><p>Kaanapali: 4</p><p>b.</p><p>South Shore: 5</p><p>c.</p>') ]);
    assert.deepEqual(r,[null,null,null]);
  });
});

describe('permanent venue events', ()=>{
  const forDay = ds => inPage(page, (m,d)=>m.recurringEvents().filter(e=>e.days[0]===d).map(e=>({id:e.id.replace(/-\d{4}-\d\d-\d\d$/,''), time:e.time, lines:e.lines})), ds);
  test('Monday: Shops at Wailea, Kīhei and Honokōwai markets; no Saturday markets', async()=>{
    const ids=(await forDay('2026-11-30')).map(e=>e.id).sort();
    assert.deepEqual(ids, ['honokowai-market','kihei-market','shops-wailea']);
  });
  test('Shops at Wailea time spans the day’s activities', async()=>{
    const tue=(await forDay('2026-12-01')).find(e=>e.id==='shops-wailea');
    assert.equal(tue.time,'2:30 PM–7 PM', 'wood carving runs until 7 PM'); assert.equal(tue.lines.length,3);
  });
  test('Whalers Village Friday movie night is timed after sunset', async()=>{
    const fri=(await forDay('2026-12-04')).find(e=>e.id==='whalers');
    const movie=fri.lines.find(l=>/Movie night/.test(l));
    assert.match(movie, /^about 6:\d\d PM/); assert.equal(fri.time,'10:30 AM onward');
  });
  test('QKC monthly events land on the right week', async()=>{
    const dec = await openPage(browser, srv.url, {now:'2026-12-16T02:00:00Z'});      // Tue Dec 15: events run to ~Dec 29
    const day = ds => inPage(dec, (m,d)=>m.recurringEvents().find(e=>e.id==='qkc-'+d)?.lines||null, ds);
    const thirdFri=await day('2026-12-18'), fourthFri=await day('2026-12-25'), fourthSun=await day('2026-12-27');
    await dec.context().close();
    assert.ok(thirdFri.some(l=>/Bingo/.test(l)));     assert.ok(!fourthFri.some(l=>/Bingo/.test(l)), 'Bingo is third Friday only');
    assert.ok(fourthSun.some(l=>/hula show/.test(l)));
    assert.equal(await inPage(page, m=>m.recurringEvents().find(e=>e.id==='qkc-2026-11-29')||null), null, 'Nov 29 is a 5th Sunday: nothing at QKC');
  });
  test('Saturday has the Upcountry market and Swap Meet, single-activity events have no sub-list', async()=>{
    const sat=await forDay('2026-12-05'), up=sat.find(e=>e.id==='upcountry-market');
    assert.ok(sat.some(e=>e.id==='swap-meet')); assert.equal(up.time,'7–11 AM'); assert.deepEqual(up.lines,[]);
  });
});

describe('events list', ()=>{
  test('drops duplicates of built-in classes, keeps one-off events, and splits restaurants out', async()=>{
    const r = await inPage(page, m=>{
      const keep=m.S.events;
      m.S.events={items:[
        {id:'dup', title:'Ukulele lessons', place:'The Shops at Wailea', days:['2026-11-30'], lat:20.69, lng:-156.44},
        {id:'art', title:'Art Night', place:'The Shops at Wailea', days:['2026-11-30'], lat:20.69, lng:-156.44},
        {id:'mkt', title:'Upcountry Farmers Market', place:'Kulamalu', days:['2026-11-30'], lat:20.83, lng:-156.34},
        {id:'mbc', title:'Live music', place:'Maui Brewing Co.', category:'restaurant', days:['2026-11-30'], lat:20.74, lng:-156.44} ]};
      const ids=m.allEvents().filter(e=>!e.recurring).map(e=>e.id), rest=m.allEvents().filter(m.isRestaurant).map(e=>e.id);
      m.S.events=keep; return {ids, rest};
    });
    assert.deepEqual(r.ids.sort(), ['art','mbc']); assert.deepEqual(r.rest, ['mbc']);
  });
});

describe('night sky', ()=>{
  test('galactic center altitude from Kīhei peaks near 40° on a June midnight', async()=>{
    const a=await inPage(page, m=>m.altGC(Date.UTC(2027,5,15,10,0)));
    assert.ok(a>38 && a<41, `got ${a}`);
  });
  test('Milky Way season: off tonight, next season Jan–Nov 2027', async()=>{
    const r=await inPage(page, m=>({ st:m.mwStatus('2026-11-29'), tonight:m.coreWindow('2026-11-29'), s27:m.mwSeason(2027), may:!!m.coreWindow('2027-05-01',true) }));
    assert.equal(r.st.on,false); assert.equal(r.tonight,null);
    assert.match(r.s27.first, /^2027-0[12]-/); assert.match(r.s27.last, /^2027-1[01]-/); assert.equal(r.st.start, r.s27.first);
    assert.ok(r.may, 'core is up in full dark on May 1');
  });
  test('meteor list is well formed and peaks are found', async()=>{
    const r=await inPage(page, m=>({ bad:m.METEORS.filter(x=>!(x.start<=x.peak && x.peak<=x.end) || !(x.zhr>0)).map(x=>x.name),
      gem:m.peakOn('2026-12-13')?.name, soon:m.meteorNote('2026-12-10'), tonight:m.meteorNote('2026-12-13'), quiet:m.meteorNote('2027-03-01') }));
    assert.deepEqual(r.bad, []); assert.equal(r.gem,'Geminids');
    assert.match(r.soon, /Geminids peak in 3 nights/); assert.match(r.tonight, /Geminids peak tonight/); assert.equal(r.quiet,'');
  });
  test('summit sky label: clear, showers possible, and fog overriding a clear upper sky', async()=>{
    const r=await inPage(page, m=>[m.skyWord({cloud:6,rain:10,fog:0}), m.skyWord({cloud:6,rain:47,fog:0}), m.skyWord({cloud:6,rain:47,fog:0.5}), m.skyWord({cloud:35,rain:0,fog:0}), m.skyWord({cloud:70,rain:60,fog:0.1})]);
    assert.deepEqual(r, [['Clear','p-good'],['Clear, showers possible','p-fair'],['Fog or showers','p-poor'],['Partly cloudy','p-fair'],['Cloudy','p-poor']]);
  });
  test('summit night summary covers only the dark hours', async()=>{
    const sn=await inPage(page, m=>m.summitNight('2026-11-29'));
    assert.equal(sn.low, 38); assert.equal(sn.cloud, 10); assert.equal(sn.fog, 0);
  });
  test('moon phase name for tonight', async()=>{
    const n=await inPage(page, m=>m.night('2026-11-29'));
    assert.equal(n.name,'Waning gibbous'); assert.ok(n.frac>0.5 && n.frac<0.8);
  });
});

describe('after work', ()=>{
  test('workdays end at 4:30 PM; Thursday and weekends are free', async()=>{
    const r=await inPage(page, m=>['2026-11-29','2026-11-30','2026-12-01','2026-12-02','2026-12-03','2026-12-04','2026-12-05'].map(d=>{ const o=m.offWork(d); return o==null?null:(o-m.dayStart(d))/36e5; }));
    assert.deepEqual(r, [null,16.5,16.5,16.5,null,16.5,null]);
  });
  test('a Monday lists all five favorites with sunset after 5:30 PM', async()=>{
    const a=await inPage(page, m=>{ const x=m.afterWork('2026-11-30'); return {ids:x.items.map(i=>i.id).sort(), ss:(x.ss-m.dayStart('2026-11-30'))/36e5, light:x.light, free:x.free}; });
    assert.deepEqual(a.ids, ['alohafield','beachpath','cove','kalama','kites','manakai','range','shelling']);
    assert.ok(a.ss>17.5 && a.ss<18, 'sunset '+a.ss); assert.ok(a.light>=60 && a.light<=90, 'light '+a.light); assert.equal(a.free,false);
  });
  test('kite wind: 8–20 mph is good, light or gusty is not', async()=>{
    const r=await inPage(page, m=>['2026-11-30','2026-12-02','2026-12-03'].map(d=>m.afterWork(d).items.find(i=>i.id==='kites').pill.t));
    assert.deepEqual(r, ['Kite wind','Too light','Too windy']);
  });
  test('distances from Kīhei', async()=>{
    const d=await inPage(page, m=>m.PLACES.map(p=>m.milesFrom(p.lat,p.lng)));
    assert.ok(d.every(x=>x<6), d.join());
  });
});

describe('Ask', ()=>{
  test('“activity close to home” picks three things near Kīhei', async()=>{
    const a=await inPage(page, m=>m.askAnswer('Give me an activity close to home I can go do?'));
    assert.equal(a.near,true); assert.equal(a.picks.length,3);
    assert.ok(a.picks.every(p=>p.mi<6), a.picks.map(p=>p.name+' '+p.mi).join());
  });
  test('topics, and “tomorrow” moves the day', async()=>{
    const a=await inPage(page, m=>m.askAnswer('where can I surf tomorrow'));
    assert.equal(a.ds,'2026-11-30'); assert.ok(a.picks.every(p=>p.go.startsWith('surf:')), a.picks.map(p=>p.go).join());
    assert.equal(await inPage(page, m=>m.askAnswer('driving range?').picks[0].go), 'place:range');
    assert.equal(await inPage(page, m=>m.askAnswer('best sunset spot').picks[0].go), 'place:manakai');
    assert.equal(await inPage(page, m=>m.askAnswer('shelling').picks[0].go), 'tide:shelling');
    assert.equal(await inPage(page, m=>m.askDay('anything thursday?')), '2026-12-03');
    assert.equal(await inPage(page, m=>m.askAnswer('fly a kite').picks[0].go), 'place:kites');
    assert.equal(await inPage(page, m=>m.askAnswer('a walk on the beach path').picks[0].go), 'place:beachpath');
  });
  test('a question it can’t match still gets an answer', async()=>{
    const a=await inPage(page, m=>m.askAnswer('hmm?'));
    assert.equal(a.picks.length,3);
    assert.equal(await inPage(page, m=>m.askAnswer('')), null);
  });
});

describe('event tabs', ()=>{
  test('one-time vs recurring vs restaurants', async()=>{
    const r=await inPage(page, m=>[
      {title:'Sunday farmers market'}, {title:'Maui Swap Meet'}, {title:'Mele Mondays'}, {title:'Bingo Bells', desc:'Free bingo; repeats Wednesdays through Dec 23.'},
      {title:'Iration concert'}, {title:'Makaliʻi Rising (theater)', desc:'Shadow-puppet play. Shows Thursdays and Fridays.'}, {title:'Lahaina Skate Jam'},
      {title:'Pop-up shop', recurring:true}, {title:'Trivia Night', category:'restaurant', desc:'Every Tuesday.'}, {title:'Kiwanis Weekly Market', recurring:false},
    ].map(e=>{ const s=m.evSplit([e]); return e.title+': '+Object.keys(s).find(k=>s[k].length); }));
    assert.deepEqual(r, ['Sunday farmers market: recurring','Maui Swap Meet: recurring','Mele Mondays: recurring','Bingo Bells: recurring',
      'Iration concert: community','Makaliʻi Rising (theater): community','Lahaina Skate Jam: community','Pop-up shop: recurring','Trivia Night: restaurants','Kiwanis Weekly Market: community']);
    const weekly=await inPage(page, m=>window.__mdm.recurringEvents().every(e=>m.isRecurring(e)));
    assert.equal(weekly, true, 'the page’s weekly venue schedules are all recurring');
  });
});

describe('special events (hand-checked resort events)', ()=>{
  test('merged into the event list, and skipped when the daily list already has them', async()=>{
    const r=await inPage(page, m=>{ const all=m.allEvents(); return { tree: all.filter(e=>/Tree Lighting/.test(e.title)).map(e=>e.days[0]+' '+e.time), santa: all.some(e=>/Santa arrives by outrigger/.test(e.title)) }; });
    assert.deepEqual(r.tree, ['2026-12-16 6 PM']); assert.equal(r.santa, true);
    const d=await inPage(page, m=>{ const keep=m.S.events, one=x=>{ m.S.events={...keep, items:[x]}; return m.allEvents().filter(e=>/tree lighting/i.test(e.title)).length; };
      const n=[ one({id:'other-id',title:'Grand Wailea tree lighting ceremony',days:['2026-12-16'],sort:1800,place:'Grand Wailea',town:'Wailea',lat:20.687,lng:-156.443}),
                one({id:'grand-wailea-tree-lighting-2026',title:'Holiday tree lighting',days:['2026-12-16'],sort:1800,place:'Grand Wailea',town:'Wailea',lat:20.687,lng:-156.443}) ];
      m.S.events=keep; return n; });
    assert.deepEqual(d, [1,1], 'no duplicate when the daily list has the same event (same title and day, or same id)');
  });
});

describe('per-spot surf model', ()=>{
  test('exposure windows, breaking height and face ranges', async()=>{
    const r=await inPage(page, m=>({
      exp:[m.exposure(m.SPOT_MODEL.cove.win,180), m.exposure(m.SPOT_MODEL.cove.win,315), m.exposure(m.SPOT_MODEL.honolua.win,350), m.exposure(m.SPOT_MODEL.honolua.win,10), m.exposure(m.SPOT_MODEL.hamoa.win,200)],
      hb:+m.breakingFt(1.2,12).toFixed(2), big:+m.breakingFt(6.8,12).toFixed(1),
      ranges:[m.faceRange([0.4,0.6]), m.faceRange([2,2]), m.faceRange([10,12])],
      cove:+m.spotFaceFt('cove',[{h:2.6,p:12,d:315},{h:1.2,p:12,d:180},{h:9.5,p:6,d:67}]).ft.toFixed(2),
    }));
    assert.deepEqual(r.exp, [1,0,1,0.8,0], 'Kīhei gets south swell but not north-west; Hāna is blind to south swell');
    assert.equal(r.hb, 2.44); assert.equal(r.big, 9.8);
    assert.deepEqual(r.ranges, ['0-1','1-2','9-13']);
    assert.equal(r.cove, 1.95, 'only the south swell reaches The Cove: 2.44 ft × gain 0.8');
  });
});

test('no script errors while loading', ()=>{ assert.deepEqual(page.errors, []); });
