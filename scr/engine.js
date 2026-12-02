/* ================= ЯДРО СИМУЛЯЦИИ ================= */
var WORLD = null; /* подставляется сборкой */

var E = {};
(function(){
'use strict';
var R = Math.random;
function clamp(v,a,b){return v<a?a:(v>b?b:v);}
function ri(n){return Math.floor(R()*n);}
function pick(a){return a[ri(a.length)];}

var PERK_BY = {}; PERKS.forEach(function(p){PERK_BY[p.id]=p;});
E.PERK_BY = PERK_BY;

/* ---------- состояние ---------- */
E.newGame = function(diffId, modIds, name){
  var diff = DIFFS.filter(function(d){return d.id===diffId;})[0] || DIFFS[1];
  var G = {
    phase:'setup', name: name||'Фембойство', diff:diff, mods:modIds||[],
    day:0, dna:diff.start, dnaTotal:diff.start, speed:1, running:false,
    owned:{}, mutated:{}, cs:{}, fx:[], news:[], out:[], bubbles:[], bubbleSeq:1,
    cure:0, cureStarted:false, cureDoneDay:-1, deploy:0, research:0,
    worldAware:0, totI:0, totC:0, totR:0, totS:0, pop:0,
    abilities:{flashmob:{cd:0,un:false},con:{cd:0,un:false},shield:{cd:0,un:false,active:0}},
    nextEvent: 22+ri(14), nextChoice: 55+ri(25), nextNews: 2,
    stats:{}, contDone:{}, closedCount:0, peakInf:0, start:null, seed:Date.now(),
    counters:{mutations:0, popped:0, dnaBubbles:0, events:0},
    sound:true, ended:null
  };
  var W = WORLD.c;
  for(var k in W){
    var c=W[k];
    G.pop += c.pop;
    G.cs[k]={s:c.pop, i:0, c:0, r:0, a:0, infDay:-1, burst:0,
      m:{border:0,air:0,sea:0,lock:0,dress:0,wall:0}, closedAt:-1, done:false, acc:0};
  }
  G.totS=G.pop;
  G.owned={t0:true,s0:true,a0:true};
  E.stats(G);
  return G;
};

/* ---------- статы болезни ---------- */
E.stats = function(G){
  var s={inf:0,sev:0,com:0,mut:0,det:0,cold:0,heat:0,humid:0,arid:0,rich:0,trad:0,
    urban:0,rural:0,air:0,sea:0,land:0,net:0,cure:0,dna:0};
  function add(fx){ for(var k in fx){ if(k in s) s[k]+=fx[k]; } }
  for(var id in G.owned) if(PERK_BY[id]) add(PERK_BY[id].fx);
  G.mods.forEach(function(m){ var g=GENMODS.filter(function(x){return x.id===m;})[0]; if(g) add(g.fx); });
  G.fx.forEach(function(f){ if(f.key in s) s[f.key]+=f.val; });
  s.cold=clamp(s.cold,0,1); s.heat=clamp(s.heat,0,1); s.humid=clamp(s.humid,0,1); s.arid=clamp(s.arid,0,1);
  s.rich=clamp(s.rich,0,1); s.trad=clamp(s.trad,0,1);
  s.det = clamp(1+s.det, .12, 2.5);
  s.inf = Math.max(.05, s.inf); s.sev=Math.max(0,s.sev); s.com=Math.max(0,s.com);
  s.cure = Math.max(0, s.cure); s.dna = 1 + s.dna;
  s.mut = Math.max(0, s.mut);
  G.stats=s;
  /* активки */
  for(var id2 in G.owned){ var p=PERK_BY[id2]; if(p&&p.fx.ability) G.abilities[p.fx.ability].un=true; }
  return s;
};

function fxVal(G,key){ var v=0; G.fx.forEach(function(f){ if(f.key===key) v+=f.val; }); return v; }
E.fxVal = fxVal;

/* ---------- старт ---------- */
E.startAt = function(G,k){
  G.start=k; G.phase='play'; G.running=true;
  var c=WORLD.c[k], cs=G.cs[k];
  var seed = Math.max(1, Math.round(c.pop*0.00002));
  cs.i=seed; cs.s-=seed; cs.infDay=0;
  G.dna += 0;
  E.recalc(G);
  G.out.push({t:'big', title:'ЭПИДЕМИЯ НАЧАЛАСЬ', kind:'good',
    text:'Нулевой пациент зафиксирован: '+c.name+'. '+fmtPop(seed)+' человек уже примеряют гольфы. Мир пока ничего не подозревает.',
    sub:c.name});
  E.news(G,'Первый случай «'+G.name+'» зарегистрирован: '+c.name,'good',false);
};

/* ---------- пересчёт агрегатов ---------- */
E.recalc = function(G){
  var ti=0,tc=0,tr=0,wa=0;
  for(var k in G.cs){ var s=G.cs[k]; ti+=s.i; tc+=s.c; tr+=s.r; wa+=s.a*WORLD.c[k].pop; }
  G.totI=ti; G.totC=tc; G.totR=tr; G.totS=G.pop-ti-tc-tr;
  G.worldAware=wa/G.pop;
  G.infShare=(ti+tc)/G.pop;
  if(ti+tc>G.peakInf) G.peakInf=ti+tc;
};

/* ---------- климат страны с учётом сезона ---------- */
function seasonTemp(G,c){
  var m = Math.floor((G.day%365)/30.4);
  var seas = -Math.cos(2*Math.PI*(m/12))*0.22;
  var w = Math.min(1, Math.abs(c.lat)/38);
  return clamp(c.temp + seas*(c.lat>=0?1:-1)*w, -1.35, 1.35);
}
E.seasonTemp = seasonTemp;

/* ---------- модификатор страны ---------- */
E.countryMods = function(G,k){
  var c=WORLD.c[k], s=G.cs[k], st=G.stats;
  var T=seasonTemp(G,c);
  var cold = Math.max(0,-T), heat=Math.max(0,T);
  var coldPen = 1 + fxVal(G,'coldPen'), heatPen = 1 + fxVal(G,'heatPen');
  var m = 1;
  m *= 1 - cold*(1-st.cold)*0.62*coldPen;
  m *= 1 - heat*(1-st.heat)*0.55*heatPen;
  var wet=Math.max(0,c.humid-.55)/.45, dry=Math.max(0,.45-c.humid)/.45;
  m *= 1 - wet*(1-st.humid)*0.45;
  m *= 1 - dry*(1-st.arid)*0.45;
  m *= 1 - c.wealth*(1-st.rich)*0.45;
  m *= 1 - c.trad*(1-st.trad)*0.62*G.diff.mods;
  m *= 0.72 + c.urban*0.5 + st.urban*c.urban*0.45 + st.rural*(1-c.urban)*0.55;
  m *= 1 + c.inf;
  if(s.m.lock) m*=0.4;
  if(s.m.dress) m*=0.88;
  if(s.burst>0) m*=2.6;
  return Math.max(0.004, m);
};

/* ---------- покупка / деволюция ---------- */
E.canBuy = function(G,id){
  var p=PERK_BY[id]; if(!p||G.owned[id]) return false;
  for(var i=0;i<p.req.length;i++) if(!G.owned[p.req[i]]) return false;
  return G.dna>=p.cost;
};
E.available = function(G,id){
  var p=PERK_BY[id]; if(!p) return false;
  for(var i=0;i<p.req.length;i++) if(!G.owned[p.req[i]]) return false;
  return true;
};
E.buy = function(G,id){
  if(!E.canBuy(G,id)) return false;
  var p=PERK_BY[id];
  G.dna-=p.cost; G.owned[id]=true;
  if(p.fx.shuffle){ G.cure=Math.max(0,G.cure-p.fx.shuffle*100);
    G.out.push({t:'news',text:'Перетасовка генома: исследования вакцины отброшены назад',kind:'good'}); }
  E.stats(G);
  return true;
};
E.devolve = function(G,id){
  var p=PERK_BY[id];
  if(!p||!G.owned[id]||p.br!=='s'||p.cost===0) return false;
  delete G.owned[id];
  /* удалить зависимые */
  var changed=true;
  while(changed){ changed=false;
    for(var oid in G.owned){ var q=PERK_BY[oid];
      for(var i=0;i<q.req.length;i++) if(!G.owned[q.req[i]] && !G.mutated[oid]){ delete G.owned[oid]; changed=true; break; }
    }
  }
  var back = Math.round(p.cost*(G.mutated[id]?0.35:0.6));
  delete G.mutated[id];
  G.dna+=back; E.stats(G);
  return back;
};

/* ---------- активные способности ---------- */
E.useAbility = function(G,id,target){
  var a=G.abilities[id]; if(!a||!a.un||a.cd>0) return false;
  if(id==='flashmob'){
    if(!target||!G.cs[target]) return false;
    G.cs[target].burst=18; G.cs[target].a=clamp(G.cs[target].a+6,0,100);
    a.cd=55;
    E.news(G,'Вирусный флешмоб в '+WORLD.c[target].name+': заразность резко выросла','good',false);
    G.out.push({t:'ability',id:id,k:target});
  } else if(id==='con'){
    var gain=Math.round(clamp(25+G.day/8,25,95)*G.stats.dna);
    G.dna+=gain; G.dnaTotal+=gain;
    for(var k in G.cs) G.cs[k].a=Math.max(0,G.cs[k].a*0.88);
    a.cd=80;
    E.news(G,'Фембой-кон собрал '+gain+' ДНК и усыпил бдительность общества','good',false);
    G.out.push({t:'ability',id:id,gain:gain});
  } else if(id==='shield'){
    a.active=25; a.cd=110;
    E.news(G,'Кринж-щит активирован: разработка вакцины почти остановлена','good',false);
    G.out.push({t:'ability',id:id});
  }
  return true;
};

/* ---------- новости ---------- */
E.news = function(G,text,kind,big,title){
  var n={d:G.day, text:text, kind:kind||'info', big:!!big, title:title||''};
  G.news.push(n); if(G.news.length>260) G.news.shift();
  G.out.push({t:'news', text:text, kind:n.kind});
  if(big) G.out.push({t:'big', title:title||'СРОЧНЫЕ НОВОСТИ', text:text, kind:kind});
  return n;
};

function fmtPop(n){
  if(n>=1e9) return (n/1e9).toFixed(2)+' млрд';
  if(n>=1e6) return (n/1e6).toFixed(n>=1e7?0:1)+' млн';
  if(n>=1e3) return Math.round(n/1e3)+' тыс.';
  return Math.round(n)+'';
}
E.fmtPop=fmtPop;

/* ---------- пузырьки ---------- */
function spawnBubble(G,type){
  if(G.bubbles.length>=13) return;
  var keys=[], wts=[], tot=0;
  for(var k in G.cs){ var s=G.cs[k]; var v=s.i+s.c;
    if(v>0){ var w=Math.sqrt(v); keys.push(k); wts.push(w); tot+=w; } }
  if(!keys.length) return;
  var r=R()*tot, k2=keys[0];
  for(var i=0;i<keys.length;i++){ r-=wts[i]; if(r<=0){k2=keys[i];break;} }
  var c=WORLD.c[k2], sh=(G.cs[k2].i+G.cs[k2].c)/c.pop;
  var val = type==='cure' ? (2+ri(4)) : Math.round((2+ri(2)+Math.floor(sh*4))*G.stats.dna*G.diff.dna);
  G.bubbles.push({id:G.bubbleSeq++, k:k2, type:type, val:val, age:0,
    ox:(R()-.5)*26, oy:(R()-.5)*18});
}
E.popBubble = function(G,id){
  for(var i=0;i<G.bubbles.length;i++){ var b=G.bubbles[i];
    if(b.id===id){
      G.bubbles.splice(i,1);
      if(b.type==='cure'){ G.cure=Math.max(0,G.cure-b.val); }
      else { G.dna+=b.val; G.dnaTotal+=b.val; G.counters.dnaBubbles++; }
      G.counters.popped++;
      return b;
    } }
  return null;
};

/* ---------- мутации ---------- */
function mutate(G){
  var pool=[];
  for(var i=0;i<PERKS.length;i++){ var p=PERKS[i];
    if(p.br!=='s'||p.cost===0||G.owned[p.id]) continue;
    if(p.r>4) continue;
    var ok=true; for(var j=0;j<p.req.length;j++) if(!G.owned[p.req[j]]) ok=false;
    if(ok) pool.push(p);
  }
  if(!pool.length) return null;
  var p=pick(pool);
  G.owned[p.id]=true; G.mutated[p.id]=true; G.counters.mutations++;
  E.stats(G);
  E.news(G,'Спонтанная мутация: «'+p.n+'». Заметность выросла — мир может узнать раньше времени.','warn',true,'СПОНТАННАЯ МУТАЦИЯ');
  return p;
}
E.mutate=mutate;

/* ---------- события ---------- */
function fireEvent(G){
  var ev=pick(EVENTS); G.counters.events++;
  applyEventFx(G,ev.fx,ev.n);
  E.news(G,ev.txt, ev.fx.cureSpeed>0||ev.fx.aware>0||ev.fx.borderWave?'bad':'info', !!ev.big, ev.n.toUpperCase());
}
function applyEventFx(G,fx,src){
  for(var k in fx){
    if(k==='days'||k==='cureRollback'||k==='borderWave'||k==='forceMut'||k==='dna') continue;
    G.fx.push({key:k,val:fx[k],days:fx.days||30,src:src});
  }
  if(fx.cureRollback) G.cure=Math.max(0,G.cure-fx.cureRollback*100);
  if(fx.dna){ G.dna=Math.max(0,G.dna+fx.dna); if(fx.dna>0) G.dnaTotal+=fx.dna; }
  if(fx.borderWave){ var n=0; for(var k2 in G.cs){ var c=WORLD.c[k2];
      if(!G.cs[k2].m.border && R()<0.35+c.close*0.3){ G.cs[k2].m.border=1; G.cs[k2].m.air=1; n++; } }
    G.closedCount+=n; }
  if(fx.forceMut) mutate(G);
  if(fx.aware) for(var k3 in G.cs) G.cs[k3].a=clamp(G.cs[k3].a+fx.aware*40,0,100);
  if(fx.det) {} /* через fx */
  E.stats(G);
}
E.applyEventFx=applyEventFx;

function fireChoice(G){
  var ch=pick(CHOICES);
  G.pendingChoice=ch; G.running=false;
  G.out.push({t:'choice', ch:ch});
}
E.resolveChoice = function(G,which){
  var ch=G.pendingChoice; if(!ch) return;
  var opt = which==='a'?ch.a:ch.b;
  applyEventFx(G,opt.fx,ch.n);
  E.news(G,ch.n+': выбрано «'+opt.t+'»','info',false);
  G.pendingChoice=null; G.running=true;
};

/* ---------- главный тик ---------- */
E.tick = function(G){
  if(G.phase!=='play') return;
  G.day++;
  var W=WORLD.c, st=G.stats, diff=G.diff;

  /* временные эффекты */
  for(var i=G.fx.length-1;i>=0;i--){ if(--G.fx[i].days<=0) G.fx.splice(i,1); }
  for(var aid in G.abilities){ var a=G.abilities[aid]; if(a.cd>0)a.cd--; if(a.active>0)a.active--; }
  E.stats(G);

  /* пулы передачи */
  var airPool=0, seaPool=0, netPool=0, n=0;
  for(var k in G.cs){ var c=W[k], s=G.cs[k];
    var sh=(s.i+s.c)/c.pop;
    if(sh>0){ airPool+=sh*c.air*(s.m.air?0.08:1); seaPool+=sh*c.sea*(s.m.sea?0.08:1);
      netPool+=sh*c.net*(s.m.wall?0.3:1); }
    n++;
  }
  airPool/=n; seaPool/=n; netPool/=n;
  var airF=(0.35+st.air)*(1+fxVal(G,'air')), seaF=(0.3+st.sea)*(1+fxVal(G,'sea')),
      netF=(0.3+st.net)*(1+fxVal(G,'net')), landF=(0.25+st.land);
  var infBoost = 1+fxVal(G,'inf');

  var research=0, newInfCountries=[], closedNow=[];
  var cureSpeedMul = (G.abilities.shield.active>0?0.35:1) * (1+fxVal(G,'cureSpeed')) * diff.cure;

  for(var k2 in G.cs){
    var c2=W[k2], s2=G.cs[k2];
    var pop=c2.pop, inf=(s2.i+s2.c), sh2=inf/pop;
    var mods=E.countryMods(G,k2);

    /* внешний занос */
    var imp=0;
    if(!s2.m.air) imp += airPool*c2.air*airF*0.9; else imp += airPool*c2.air*airF*0.07;
    if(!s2.m.sea) imp += seaPool*c2.sea*seaF*0.8; else imp += seaPool*c2.sea*seaF*0.07;
    imp += netPool*c2.net*netF*0.85*(s2.m.wall?0.3:1);
    if(!s2.m.border){
      var nbsum=0;
      for(var q=0;q<c2.nb.length;q++){ var nk=c2.nb[q]; if(!G.cs[nk]) continue;
        var ns=G.cs[nk]; if(ns.m.border) continue;
        nbsum += (ns.i+ns.c)/W[nk].pop; }
      imp += nbsum*landF*0.05;
    }
    imp *= mods*infBoost;

    /* занос извне: копим «прибывших», заносим целыми людьми */
    s2.acc += imp*Math.sqrt(pop)*1.2;
    if(s2.acc>=1){
      var seed=Math.min(Math.floor(s2.acc), s2.s);
      s2.acc-=seed; s2.s-=seed; s2.i+=seed;
      if(s2.infDay<0){ s2.infDay=G.day; newInfCountries.push(k2); }
    }
    /* внутренний рост (насыщающийся) */
    var eff = 0.25 + 1.6*(1-Math.exp(-st.inf/1.1));
    var r = 0.12*eff*mods*infBoost;
    var growth = s2.s*sh2*r;
    if(growth>0){
      growth=Math.min(growth, s2.s);
      s2.s-=growth; s2.i+=growth;
    }
    /* преображение */
    var cr = st.com*0.035;
    var conv = s2.i*cr;
    s2.i-=conv; s2.c+=conv;

    /* осведомлённость */
    var localSev = st.sev*(s2.m.dress?0.6:1);
    var glob = G.cureStarted ? (0.09 + G.worldAware*0.010)*(0.5+0.5*st.det) : 0;
    var dA = (localSev*Math.pow(sh2,0.62)*7.5*st.det + glob) * c2.aware * diff.aware;
    if(inf>0 || G.cureStarted) s2.a = clamp(s2.a + dA - 0.02, 0, 100);

    /* меры */
    var thr = 66 - c2.close*34;
    if(!s2.m.border && s2.a>thr){ s2.m.border=1; s2.closedAt=G.day; closedNow.push(k2); }
    if(!s2.m.air && s2.a>thr+11) s2.m.air=1;
    if(!s2.m.sea && s2.a>thr+7) s2.m.sea=1;
    if(!s2.m.wall && s2.a>thr+16 && c2.trad>0.55) s2.m.wall=1;
    if(!s2.m.dress && s2.a>58) s2.m.dress=1;
    if(!s2.m.lock && s2.a>80 && sh2>0.18) s2.m.lock=1;

    /* исследования */
    if(G.cureStarted && G.cure<100){
      research += c2.lab*(0.25+c2.wealth*0.75)*Math.pow(s2.a/100,1.6)*(0.25+0.75*Math.min(pop/3e8,1));
    }
    /* вакцинация */
    if(G.cure>=100){
      var vr=(0.014+c2.health*0.05)*(0.25+s2.a/100*0.75)*G.deploy;
      var v1=s2.i*vr, v2=s2.s*vr*0.55;
      s2.i-=v1; s2.s-=v2; s2.r+=v1+v2;
    }
    if(s2.burst>0) s2.burst--;
    if(s2.i<0.5 && s2.c<0.5 && s2.infDay>=0 && !s2.done && G.cure>=100){ s2.i=0; }
  }

  E.recalc(G);

  /* ДНК */
  var inc = (0.2 + Math.pow((G.totI+G.totC)/1e9,0.6)*1.2) * st.dna * diff.dna;
  G.dna += inc; G.dnaTotal += inc;
  newInfCountries.forEach(function(kk){
    var bonus = 1 + Math.min(2, Math.round(W[kk].pop/1.5e8));
    G.dna+=bonus; G.dnaTotal+=bonus;
    var cont=CONT_RU[W[kk].cont]||W[kk].cont;
    if(!G.contSeen) G.contSeen={};
    if(!G.contSeen[cont]){ G.contSeen[cont]=true; G.dna+=6; G.dnaTotal+=6;
      E.news(G,'Новый континент охвачен: '+cont+' (+6 ДНК)','good',false); }
  });

  /* пузырьки */
  var infCountries=0; for(var k3 in G.cs) if(G.cs[k3].i+G.cs[k3].c>0) infCountries++;
  var br = (0.32 + infCountries*0.022) * (diff.id==='mega'?0.55:1);
  if(R()<Math.min(1.15,br)) spawnBubble(G,'dna');
  if(G.cureStarted && G.cure>2 && G.cure<100 && R()<0.3) spawnBubble(G,'cure');
  for(var bi=G.bubbles.length-1;bi>=0;bi--){ if(++G.bubbles[bi].age>14) G.bubbles.splice(bi,1); }

  /* старт исследований */
  if(!G.cureStarted){
    var maxA=0; for(var k4 in G.cs) maxA=Math.max(maxA,G.cs[k4].a);
    if(maxA>=45 || G.infShare>0.02){
      G.cureStarted=true;
      E.news(G,'ВОТЦ официально начинает разработку вакцины нормальности. Гонка началась.','bad',true,'ВАКЦИНА В РАЗРАБОТКЕ');
    }
  }
  if(G.cureStarted && G.cure<100){
    G.research=research;
    var before=G.cure;
    G.cure = clamp(G.cure + research*0.07*cureSpeedMul/(1+st.cure), 0, 100);
    [25,50,75].forEach(function(m){ if(before<m && G.cure>=m)
      E.news(G,'Вакцина нормальности готова на '+m+'%. Лаборатории ускоряются.','bad',true,'ВАКЦИНА: '+m+'%'); });
    if(G.cure>=100){ G.cureDoneDay=G.day;
      E.news(G,'ВАКЦИНА НОРМАЛЬНОСТИ ГОТОВА. Начинается глобальная вакцинация. Необратимых носителей она не берёт.','bad',true,'ВАКЦИНА ГОТОВА'); }
  }
  if(G.cure>=100) G.deploy=Math.min(1,G.deploy+0.02);

  /* мутации */
  var mc=(0.0035+st.mut*0.02)*(diff.id==='mega'?1.8:1)*(1+fxVal(G,'mut'));
  if(R()<mc) mutate(G);

  /* новости и события */
  if(--G.nextNews<=0){ G.nextNews=2+ri(3); genNews(G,newInfCountries,closedNow); }
  else {
    if(newInfCountries.length){ var kk=pick(newInfCountries);
      E.news(G,'Первые случаи «'+G.name+'» в стране '+W[kk].name,'info',false); }
    if(closedNow.length){ G.closedCount+=closedNow.length;
      if(closedNow.length<=2) closedNow.forEach(function(kk2){
        E.news(G,W[kk2].name+' закрывает границы для прибывающих','bad', G.closedCount<=2,'ГРАНИЦЫ ЗАКРЫТЫ'); });
      else E.news(G,closedNow.length+' стран закрыли границы за сутки','bad',false);
    }
  }
  if(--G.nextEvent<=0){ G.nextEvent=26+ri(22); fireEvent(G); }
  if(--G.nextChoice<=0 && !G.pendingChoice){ G.nextChoice=70+ri(45); fireChoice(G); }

  /* страны полностью охвачены */
  for(var k5 in G.cs){ var s5=G.cs[k5];
    if(!s5.done && (s5.i+s5.c)/W[k5].pop>0.995){ s5.done=true;
      E.news(G,W[k5].name+': преображение охватило всё население','good',false); } }

  /* концовки: победа = необратимое преображение всего мира */
  var alive=G.totI+G.totC, cShare=G.totC/G.pop;
  if(cShare>=0.995){ endGame(G,'total'); }
  else if(G.cure>=100 && G.deploy>=1 && G.totI<G.pop*0.002){
    endGame(G, cShare>0.5?'split':'lose');
  } else if(alive<1 && G.day>5){ endGame(G,'lose'); }
  else if(G.day>1500){ endGame(G, cShare>0.5?'split':'lose'); }
};

function genNews(G,newInf,closed){
  var W=WORLD.c;
  if(closed.length){ G.closedCount+=closed.length;
    var kk=pick(closed);
    E.news(G,W[kk].name+' закрывает границы и вводит досмотр','bad', G.closedCount<=3,'ГРАНИЦЫ ЗАКРЫТЫ');
    return; }
  if(R()<0.42){ E.news(G,pick(GLOBAL_FLAVOR),'info',false); return; }
  var pool=[]; for(var k in G.cs){ if(G.cs[k].i+G.cs[k].c>0) pool.push(k); }
  if(!pool.length){ E.news(G,pick(GLOBAL_FLAVOR),'info',false); return; }
  var k2=pick(pool);
  E.news(G,pick(FLAVOR).replace('{C}',W[k2].name),'info',false);
}

function endGame(G,kind){
  G.phase='end'; G.running=false;
  var cShare=G.totC/G.pop, iShare=(G.totI+G.totC)/G.pop;
  var score=Math.round((cShare*6000 + iShare*2500 + Math.max(0,600-G.day)*2) *
    (G.diff.id==='easy'?0.7:G.diff.id==='normal'?1:G.diff.id==='brutal'?1.4:1.9));
  var titles={total:'МИР ПЕРЕОБУТ', split:'РАСКОЛОТЫЙ МИР', lose:'НОРМАЛЬНОСТЬ ВОССТАНОВЛЕНА'};
  var texts={
    total:'Планета полностью охвачена преображением. '+fmtPop(G.totC)+' человек прошли точку невозврата. Гольфы признаны базовой потребностью.',
    split:'Вакцина нормальности остановила эпидемию, но '+fmtPop(G.totC)+' человек остались необратимыми. Мир разделён надвое — и обе половины уверены, что победили.',
    lose:'Вакцина нормальности сработала. Эпидемия милоты подавлена, гольфы возвращены в магазины, чокеры — в подростковые воспоминания.'};
  G.ended={kind:kind,title:titles[kind],text:texts[kind],score:score,
    rank: score>9000?'S':score>6500?'A':score>4200?'B':score>2200?'C':'D',
    cShare:cShare,iShare:iShare,day:G.day};
  G.out.push({t:'end'});
}

/* ---------- дата ---------- */
E.dateStr = function(G){
  var d=new Date(2026,0,15); d.setDate(d.getDate()+G.day);
  var M=['янв','фев','мар','апр','мая','июн','июл','авг','сен','окт','ноя','дек'];
  return d.getDate()+' '+M[d.getMonth()]+' '+d.getFullYear();
};

})();

if(typeof module!=='undefined' && module.exports) module.exports={E:E,PERKS:PERKS,GENMODS:GENMODS,DIFFS:DIFFS,setWorld:function(w){WORLD=w;}};
