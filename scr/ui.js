/* ================= ИНТЕРФЕЙС ================= */
var UI = (function(){
'use strict';
var $=function(s){return document.querySelector(s);};
var W=null, G=null, paths={}, nodes={}, edges=[], sel=null, treeSel=null;
var view={k:1,x:0,y:0}, tview={k:.62,x:0,y:0};
var MS={0:1e9,1:900,2:450,3:220};
var dirty=true, lastTick=0, acc=0, raf=0;
var bigQueue=[], bigTimer=0, setupPick=null, paused=false, soundOn=true;
var worldSort={key:'inf',dir:-1};

/* ---------- утилиты ---------- */
function pct(v,d){return (v*100).toFixed(d===undefined?1:d)+'%';}
function fp(n){return E.fmtPop(n);}
function mix(a,b,t){return [a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t,a[2]+(b[2]-a[2])*t];}
function rgb(c){return 'rgb('+(c[0]|0)+','+(c[1]|0)+','+(c[2]|0)+')';}
function el(tag,cls,html){var e=document.createElement(tag);if(cls)e.className=cls;if(html!==undefined)e.innerHTML=html;return e;}
function esc(s){return String(s).replace(/[&<>]/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;'}[c];});}

/* ---------- звук ---------- */
var AC=null;
function actx(){ if(!AC){ try{AC=new (window.AudioContext||window.webkitAudioContext)();}catch(e){} } return AC; }
function beep(freq,dur,type,vol,slide){
  if(!soundOn) return; var a=actx(); if(!a) return;
  var o=a.createOscillator(), g=a.createGain();
  o.type=type||'sine'; o.frequency.setValueAtTime(freq,a.currentTime);
  if(slide) o.frequency.exponentialRampToValueAtTime(Math.max(40,slide),a.currentTime+dur);
  g.gain.setValueAtTime(0,a.currentTime);
  g.gain.linearRampToValueAtTime(vol||.12,a.currentTime+.012);
  g.gain.exponentialRampToValueAtTime(.0001,a.currentTime+dur);
  o.connect(g); g.connect(a.destination); o.start(); o.stop(a.currentTime+dur+.02);
}
var SND={
  pop:function(){beep(720+Math.random()*180,.16,'sine',.16,240);beep(1400,.07,'triangle',.05,900);},
  cure:function(){beep(380,.2,'sine',.13,760);},
  buy:function(){beep(520,.1,'triangle',.12);setTimeout(function(){beep(780,.14,'triangle',.11);},70);},
  alert:function(){beep(200,.35,'sawtooth',.09,120);},
  good:function(){beep(600,.12,'sine',.1);setTimeout(function(){beep(900,.18,'sine',.09);},90);},
  err:function(){beep(150,.16,'square',.07);}
};

/* ---------- карта ---------- */
function buildMap(){
  W=WORLD; var svg=$('#map'), g=$('#countries');
  svg.setAttribute('viewBox','0 0 '+W.w+' '+W.h);
  var grat='';
  for(var lat=-60;lat<=80;lat+=30){ grat+='<path d="'+latLine(lat)+'"/>'; }
  $('#grat').innerHTML=grat;
  var frag=document.createDocumentFragment();
  for(var k in W.c){
    var p=document.createElementNS('http://www.w3.org/2000/svg','path');
    p.setAttribute('d',W.c[k].d); p.setAttribute('class','c'); p.setAttribute('data-k',k);
    p.setAttribute('fill','#2a2140');
    frag.appendChild(p); paths[k]=p;
  }
  g.appendChild(frag);
  g.parentNode.appendChild(g);
}
function latLine(lat){
  var s='';
  for(var lon=-180;lon<=180;lon+=10){
    var pt=proj(lon,lat); s+=(lon===-180?'M':'L')+pt[0].toFixed(1)+' '+pt[1].toFixed(1);
  }
  return s;
}
var RT=[[0,1.0000,0.0000],[5,0.9986,0.0620],[10,0.9954,0.1240],[15,0.9900,0.1860],
[20,0.9822,0.2480],[25,0.9730,0.3100],[30,0.9600,0.3720],[35,0.9427,0.4340],[40,0.9216,0.4958],
[45,0.8962,0.5571],[50,0.8679,0.6176],[55,0.8350,0.6769],[60,0.7986,0.7346],[65,0.7597,0.7903],
[70,0.7186,0.8435],[75,0.6732,0.8936],[80,0.6213,0.9394],[85,0.5722,0.9761],[90,0.5322,1.0000]];
var PSCALE=1000/(2*0.8487*Math.PI), PSHIFT=null;
function rawY(lat){
  var a=Math.min(90,Math.abs(lat)), i=Math.min(17,Math.floor(a/5)), f=(a-i*5)/5;
  var Y=RT[i][2]+(RT[i+1][2]-RT[i][2])*f;
  return 1.3523*Y*(lat>=0?1:-1);
}
function proj(lon,lat){
  if(PSHIFT===null){ var r=W.c.BRA||W.c[Object.keys(W.c)[0]]; PSHIFT=r.y+rawY(r.lat)*PSCALE; }
  var a=Math.min(90,Math.abs(lat)), i=Math.min(17,Math.floor(a/5)), f=(a-i*5)/5;
  var X=RT[i][1]+(RT[i+1][1]-RT[i][1])*f;
  return [500+0.8487*X*(lon*Math.PI/180)*PSCALE, PSHIFT-rawY(lat)*PSCALE];
}
function applyView(){
  $('#gmap').setAttribute('transform','translate('+view.x+','+view.y+') scale('+view.k+')');
  placeBubbles();
}
function clientToVB(cx,cy){
  var svg=$('#map'), p=svg.createSVGPoint(); p.x=cx; p.y=cy;
  var m=svg.getScreenCTM(); if(!m) return {x:0,y:0};
  return p.matrixTransform(m.inverse());
}
function zoomAt(cx,cy,factor){
  var vb=clientToVB(cx,cy), nk=Math.max(.8,Math.min(9,view.k*factor));
  view.x=vb.x-(vb.x-view.x)*(nk/view.k); view.y=vb.y-(vb.y-view.y)*(nk/view.k);
  view.k=nk; clampView(); applyView();
}
function clampView(){
  var maxX=W.w*0.35, minX=W.w-W.w*view.k-W.w*0.35;
  view.x=Math.max(Math.min(minX,0),Math.min(maxX,view.x));
  var maxY=W.h*0.35, minY=W.h-W.h*view.k-W.h*0.35;
  view.y=Math.max(Math.min(minY,0),Math.min(maxY,view.y));
}
function focusCountry(k,zoom){
  var c=W.c[k]; view.k=zoom||3.2;
  view.x=W.w/2-c.x*view.k; view.y=W.h/2-c.y*view.k;
  clampView(); applyView();
}
function countryColor(k){
  var s=G.cs[k], c=W.c[k], inf=(s.i+s.c)/c.pop;
  if(inf<=0.0000005) return s.r/c.pop>.02 ? rgb(mix([42,33,64],[46,86,170],Math.min(1,s.r/c.pop))) : '#2a2140';
  var t=Math.min(1,Math.pow(inf,.42));
  var col=mix([42,33,64],[255,45,120],t);
  var cr=s.c/Math.max(s.i+s.c,1);
  col=mix(col,[150,60,255],cr*.7);
  if(s.r/c.pop>.03) col=mix(col,[40,80,175],Math.min(.55,s.r/c.pop*.6));
  return rgb(col);
}
function paintMap(){
  for(var k in paths){
    var col=countryColor(k);
    if(paths[k]._col!==col){ paths[k].setAttribute('fill',col); paths[k]._col=col; }
    var cl=G.cs[k].m.border?'c closed':'c';
    if(sel===k) cl+=' sel';
    if(G.phase==='setup') cl+=' setup';
    if(paths[k]._cl!==cl){ paths[k].setAttribute('class',cl); paths[k]._cl=cl; }
  }
}

/* ---------- пузыри ---------- */
function placeBubbles(){
  var layer=$('#bubbleLayer'), rect=$('#stage').getBoundingClientRect();
  var m=$('#gmap').getScreenCTM(); if(!m) return;
  var svg=$('#map'), pt=svg.createSVGPoint();
  G.bubbles.forEach(function(b){
    var d=document.getElementById('bub'+b.id); if(!d) return;
    var c=W.c[b.k]; pt.x=c.x+b.ox; pt.y=c.y+b.oy;
    var p=pt.matrixTransform(m);
    d.style.left=(p.x-rect.left)+'px'; d.style.top=(p.y-rect.top)+'px';
  });
}
function syncBubbles(){
  var layer=$('#bubbleLayer'), have={};
  G.bubbles.forEach(function(b){
    have['bub'+b.id]=1;
    if(!document.getElementById('bub'+b.id)){
      var d=el('div','bubble '+b.type,'<span>'+(b.type==='cure'?'−'+b.val:'+'+b.val)+'</span>');
      d.id='bub'+b.id; d.style.animationDelay=(-Math.random()*3)+'s';
      d.onclick=function(ev){ ev.stopPropagation(); popBubble(b.id,d); };
      layer.appendChild(d);
    }
  });
  Array.prototype.slice.call(layer.children).forEach(function(d){
    if(d.classList.contains('bubble') && !have[d.id] && !d.classList.contains('pop')) d.remove();
  });
  placeBubbles();
}
function popBubble(id,d){
  var b=E.popBubble(G,id); if(!b) return;
  d.classList.add('pop');
  var x=parseFloat(d.style.left), y=parseFloat(d.style.top);
  var col=b.type==='cure'?'#5fd8ff':'#ff5fa2';
  for(var i=0;i<9;i++){
    var s=el('div','spark'); var a=Math.PI*2*i/9+Math.random()*.5, dist=26+Math.random()*24;
    s.style.left=(x-3)+'px'; s.style.top=(y-3)+'px'; s.style.background=col;
    s.style.setProperty('--dx',Math.cos(a)*dist+'px'); s.style.setProperty('--dy',Math.sin(a)*dist+'px');
    $('#bubbleLayer').appendChild(s); setTimeout(function(n){return function(){n.remove();};}(s),620);
  }
  var fv=el('div','floatval',(b.type==='cure'?'−'+b.val+'%':'+'+b.val+' ДНК'));
  fv.style.left=(x-24)+'px'; fv.style.top=(y-16)+'px'; fv.style.color=col;
  $('#bubbleLayer').appendChild(fv); setTimeout(function(){fv.remove();},920);
  setTimeout(function(){d.remove();},340);
  b.type==='cure'?SND.cure():SND.pop();
  dirty=true;
}

/* ---------- верхняя панель ---------- */
function renderTop(){
  $('#dnaVal').textContent=Math.floor(G.dna);
  $('#infVal').textContent=pct((G.totI+G.totC)/G.pop,1);
  $('#comVal').textContent=pct(G.totC/G.pop,1);
  $('#dayVal').textContent=G.day;
  $('#tickerDate').textContent=E.dateStr(G);
  $('#cureBar').firstElementChild.style.width=G.cure.toFixed(1)+'%';
  $('#curePct').textContent=G.cure<100?G.cure.toFixed(1)+'%':'ГОТОВА';
  $('#cureLbl').textContent=G.cure>=100?'ВАКЦИНАЦИЯ':(G.cureStarted?'ВАКЦИНА НОРМАЛЬНОСТИ':'ИССЛЕДОВАНИЯ НЕ НАЧАТЫ');
  var avail=0; PERKS.forEach(function(p){ if(!G.owned[p.id]&&E.available(G,p.id)&&G.dna>=p.cost) avail++; });
  var bd=$('#treeBadge'); bd.textContent=avail; bd.style.display=avail?'':'none';
  $('#btnTree').classList.toggle('pulse',avail>=3);
  var st=G.stats;
  setChip('cInf','Заразность',st.inf.toFixed(2),Math.min(1,st.inf/3),'#ff5fa2');
  setChip('cSev','Заметность',st.sev.toFixed(2),Math.min(1,st.sev/1.5),'#ffc857');
  setChip('cCom','Преображение',st.com.toFixed(2),Math.min(1,st.com/1.8),'#c04cff');
  setChip('cDet','Обнаружение',Math.round(st.det*100)+'%',Math.min(1,st.det/2),'#5fd8ff');
  setChip('cRes','Стойкость к вакцине','+'+Math.round(st.cure*100)+'%',Math.min(1,st.cure/3),'#5ce6a5');
  $('#pauseChip').style.display=(G.running&&!paused)?'none':'';
}
function setChip(id,k,v,f,col){
  var e=document.getElementById(id); if(!e) return;
  e.children[1].textContent=v; var i=e.children[2].firstElementChild;
  i.style.width=(f*100)+'%'; i.style.background=col;
}
function renderAbilities(){
  var defs=[['flashmob','📣','Флешмоб'],['con','🎪','Кон'],['shield','🛡️','Щит']];
  defs.forEach(function(d){
    var a=G.abilities[d[0]], e=document.getElementById('ab_'+d[0]);
    e.classList.toggle('locked',!a.un);
    e.classList.toggle('ready',a.un&&a.cd===0);
    var cd=e.querySelector('.cd');
    if(a.un&&a.cd>0){ cd.style.display=''; cd.textContent=a.cd; }
    else if(a.un&&a.active>0){ cd.style.display=''; cd.textContent=a.active; }
    else cd.style.display='none';
  });
}

/* ---------- панель страны ---------- */
function meter(label,val,txt,col){
  return '<div class="meter"><div class="ml"><span>'+label+'</span><b>'+txt+'</b></div>'+
    '<div class="mt"><i style="width:'+(val*100).toFixed(0)+'%;background:'+col+'"></i></div></div>';
}
function openCountry(k){
  sel=k; var c=W.c[k], s=G.cs[k];
  $('#cpName').textContent=c.name;
  $('#cpSub').textContent=(CONT_RU[c.cont]||c.cont)+' · '+fp(c.pop)+' чел. · '+
    (c.island?'остров':'сухопутные границы: '+c.nb.length);
  var tot=c.pop, i=s.i/tot, cm=s.c/tot, r=s.r/tot, h=Math.max(0,1-i-cm-r);
  var body='';
  body+='<div class="cp-sec"><h4>Население</h4><div class="popbar">'+
    '<i class="i" style="width:'+(i*100)+'%"></i><i class="c" style="width:'+(cm*100)+'%"></i>'+
    '<i class="r" style="width:'+(r*100)+'%"></i></div><div class="plegend">'+
    '<span><i class="dot" style="background:#ff2d78"></i>Заражено <b>'+fp(s.i)+'</b></span>'+
    '<span><i class="dot" style="background:#c04cff"></i>Необратимо <b>'+fp(s.c)+'</b></span>'+
    '<span><i class="dot" style="background:#3d7bff"></i>Привито <b>'+fp(s.r)+'</b></span>'+
    '<span><i class="dot" style="background:#3a2b57"></i>Здоровы <b>'+fp(Math.max(0,s.s))+'</b></span></div></div>';
  var T=E.seasonTemp(G,c);
  var tname=T<-.5?'экстремальный холод':T<-.15?'холодно':T<.25?'умеренно':T<.65?'тепло':'жара';
  var hname=c.humid<.35?'сухо':c.humid>.7?'влажно':'средне';
  body+='<div class="cp-sec"><h4>Климат и общество</h4>'+
    meter('Температура',(T+1.3)/2.6,tname+' ('+(T>0?'+':'')+T.toFixed(2)+')',T<0?'#5fd8ff':'#ff8c3c')+
    meter('Влажность',c.humid,hname,'#5ce6a5')+
    meter('Традиционность',c.trad,pct(c.trad,0),'#ffc857')+
    meter('Богатство',c.wealth,'$'+Math.round(c.gdppc).toLocaleString('ru')+'/чел','#5ce6a5')+
    meter('Медицина',c.health,pct(c.health,0),'#5fd8ff')+
    meter('Урбанизация',c.urban,pct(c.urban,0),'#c04cff')+
    meter('Интернет',c.net,pct(c.net,0),'#ff5fa2')+'</div>';
  body+='<div class="cp-sec"><h4>Каналы связи</h4>'+
    meter('Авиасообщение',c.air,pct(c.air,0),'#ff5fa2')+
    meter('Морские порты',c.sea,pct(c.sea,0),'#5fd8ff')+
    meter('Сухопутные связи',Math.min(1,c.nb.length/8),c.nb.length+' соседей','#ffc857')+'</div>';
  var mods=E.countryMods(G,k);
  body+='<div class="cp-sec"><h4>Текущая ситуация</h4>'+
    meter('Осведомлённость',s.a/100,s.a.toFixed(0)+' / 100','#ff5c5c')+
    meter('Эффективность заражения',Math.min(1,mods/1.5),'×'+mods.toFixed(2),mods<.3?'#ff5c5c':mods<.8?'#ffc857':'#5ce6a5')+
    '<div class="tags" style="margin-top:8px">'+
    (s.m.border?'<span class="tag warn">Границы закрыты</span>':'<span class="tag good">Границы открыты</span>')+
    (s.m.air?'<span class="tag warn">Аэропорты закрыты</span>':'')+
    (s.m.sea?'<span class="tag warn">Порты закрыты</span>':'')+
    (s.m.wall?'<span class="tag warn">Файрвол</span>':'')+
    (s.m.dress?'<span class="tag warn">Дресс-код</span>':'')+
    (s.m.lock?'<span class="tag warn">Локдаун</span>':'')+
    (s.burst>0?'<span class="tag good">Флешмоб '+s.burst+' дн.</span>':'')+
    (c.temp<-.4?'<span class="tag cold">Холод</span>':'')+
    (c.temp>.6?'<span class="tag hot">Жара</span>':'')+
    (c.humid<.35?'<span class="tag hot">Сухо</span>':'')+
    (c.humid>.7?'<span class="tag cold">Влажно</span>':'')+
    '</div></div>';
  if(c.qn) body+='<div class="cp-sec"><div class="quirk"><b>★ '+esc(c.qn)+'</b>'+esc(c.qt)+'</div></div>';
  var sc=$('#cpBody').scrollTop; $('#cpBody').innerHTML=body; $('#cpBody').scrollTop=sc;
  var act=$('#cpActions'); act.innerHTML='';
  if(G.phase==='setup'){
    var b=el('button','bigbtn','НАЧАТЬ ЗДЕСЬ'); b.onclick=function(){ doStart(k); }; act.appendChild(b);
    var b2=el('button','bigbtn ghost','Назад к настройке'); b2.onclick=function(){ $('#startScreen').classList.remove('hide'); closeCountry(); };
    act.appendChild(b2);
  } else {
    var a=G.abilities.flashmob;
    var b3=el('button','bigbtn','📣 Вирусный флешмоб здесь');
    b3.disabled=!a.un||a.cd>0;
    b3.onclick=function(){ if(E.useAbility(G,'flashmob',k)){ SND.good(); toast('Флешмоб запущен: '+W.c[k].name); dirty=true; openCountry(k);} else SND.err(); };
    act.appendChild(b3);
    var b4=el('button','bigbtn ghost','Показать в списке стран');
    b4.onclick=function(){ closeCountry(); openWorld(); };
    act.appendChild(b4);
  }
  $('#cpanel').classList.add('open');
  paintMap();
}
function closeCountry(){ sel=null; $('#cpanel').classList.remove('open'); paintMap(); }

/* ---------- дерево ---------- */
var BX={t:40,s:742,a:1286}, LANE=158, ROW=118, TOP=96, NW=142, NH=78;
var FXL={inf:'Заразность',sev:'Заметность',com:'Преображение',mut:'Шанс мутаций',det:'Обнаружение',
 cold:'Стойкость к холоду',heat:'Стойкость к жаре',humid:'Стойкость к влажности',arid:'Стойкость к сухости',
 rich:'Против богатой медицины',trad:'Против традиций',urban:'Городская передача',rural:'Сельская передача',
 air:'Воздушный канал',sea:'Морской канал',land:'Сухопутный канал',net:'Цифровой канал',
 cure:'Сопротивление вакцине',dna:'Доход ДНК',shuffle:'Откат вакцины',ability:'Открывает способность'};
var ABN={flashmob:'Вирусный флешмоб',con:'Фембой-кон',shield:'Кринж-щит'};
function buildTree(){
  var canv=$('#treeCanvas'), svg=$('#treeEdges');
  svg.setAttribute('viewBox','0 0 2000 960');
  var heads=[['t',40,4],['s',742,3],['a',1286,4]];
  heads.forEach(function(h){
    var b=BRANCHES[h[0]], d=el('div','bhead',b.name+'<small>'+b.desc+'</small>');
    d.style.left=h[1]+'px'; d.style.top='34px'; d.style.width=(h[2]*LANE-16)+'px'; d.style.color=b.color;
    canv.appendChild(d);
  });
  var ep='';
  PERKS.forEach(function(p){
    var x=BX[p.br]+p.c*LANE, y=TOP+p.r*ROW;
    p._x=x; p._y=y;
    p.req.forEach(function(r){
      var q=E.PERK_BY[r]; if(!q) return;
      var x1=BX[q.br]+q.c*LANE+NW/2, y1=TOP+q.r*ROW+NH, x2=x+NW/2, y2=y;
      var my=(y1+y2)/2;
      ep+='<path data-a="'+r+'" data-b="'+p.id+'" d="M'+x1+' '+y1+' C'+x1+' '+my+' '+x2+' '+my+' '+x2+' '+y2+
          '" fill="none" stroke="#3a2b57" stroke-width="2"/>';
    });
  });
  svg.innerHTML=ep;
  edges=Array.prototype.slice.call(svg.querySelectorAll('path'));
  PERKS.forEach(function(p){
    var d=el('div','node');
    d.style.left=p._x+'px'; d.style.top=p._y+'px';
    d.innerHTML='<div class="ni">'+p.i+'</div><div class="nn">'+esc(p.n)+'</div>'+
      (p.cost?'<div class="nc">'+p.cost+'</div>':'<div class="nc">СТАРТ</div>')+
      '<div class="mutbadge" style="display:none">МУТАЦИЯ</div>';
    d.onclick=function(ev){ ev.stopPropagation(); selectPerk(p.id); };
    canv.appendChild(d); nodes[p.id]=d;
  });
  applyTView();
}
function applyTView(){
  $('#treeCanvas').style.transform='translate('+tview.x+'px,'+tview.y+'px) scale('+tview.k+')';
}
function refreshTree(){
  PERKS.forEach(function(p){
    var d=nodes[p.id], owned=!!G.owned[p.id], av=E.available(G,p.id), can=E.canBuy(G,p.id);
    var cls='node '+(owned?'owned':av?'avail':'locked');
    if(av&&!owned&&!can) cls+=' cant';
    if(treeSel===p.id) cls+=' sel';
    if(G.mutated[p.id]) cls+=' mut';
    if(d.className!==cls) d.className=cls;
    d.style.color=BRANCHES[p.br].color;
    if(owned){ d.style.background='linear-gradient(160deg,'+BRANCHES[p.br].color+'33,rgba(24,17,40,.96))'; }
    else d.style.background='';
    d.querySelector('.mutbadge').style.display=G.mutated[p.id]?'':'none';
    var nc=d.querySelector('.nc');
    if(owned) nc.textContent=G.mutated[p.id]?'МУТ.':'✓';
  });
  edges.forEach(function(e){
    var b=e.getAttribute('data-b'), a=e.getAttribute('data-a');
    var on=G.owned[b]&&G.owned[a];
    e.setAttribute('stroke',on?BRANCHES[E.PERK_BY[b].br].color:'#3a2b57');
    e.setAttribute('stroke-width',on?2.6:1.6);
    e.setAttribute('opacity',G.owned[b]?1:(E.available(G,b)?.75:.35));
  });
  $('#treeDna').textContent=Math.floor(G.dna);
}
function selectPerk(id){
  treeSel=id; var p=E.PERK_BY[id], owned=!!G.owned[id], av=E.available(G,id);
  var b=BRANCHES[p.br];
  var h='<div class="ts-icon">'+p.i+'</div><div class="ts-name">'+esc(p.n)+'</div>'+
    '<div class="ts-br" style="color:'+b.color+'">'+b.name+' · уровень '+(p.r+1)+'</div>'+
    '<div class="ts-desc">'+esc(p.d)+'</div><div class="ts-fx">';
  for(var k in p.fx){
    var v=p.fx[k], txt, cls;
    if(k==='ability'){ txt=ABN[v]||v; cls='neu'; }
    else if(k==='det'){ txt=(v>0?'+':'')+Math.round(v*100)+'%'; cls=v<0?'up':'down'; }
    else if(k==='sev'||k==='mut'){ txt=(v>0?'+':'')+Math.round(v*100)+'%'; cls='neu'; }
    else if(k==='shuffle'){ txt='−'+Math.round(v*100)+'% прогресса'; cls='up'; }
    else { txt=(v>0?'+':'')+Math.round(v*100)+'%'; cls=v>0?'up':'down'; }
    h+='<div class="fxrow"><span>'+(FXL[k]||k)+'</span><b class="'+cls+'">'+txt+'</b></div>';
  }
  h+='</div>';
  if(p.req.length){
    var names=p.req.map(function(r){ var q=E.PERK_BY[r];
      return (G.owned[r]?'✓ ':'✗ ')+q.n; }).join('<br>');
    h+='<div class="ts-req">Требуется:<br><b>'+names+'</b></div>';
  }
  if(G.mutated[id]) h+='<div class="ts-req" style="color:#ffc857">Получено спонтанной мутацией. Деволюция вернёт 35% стоимости.</div>';
  $('#tsBody').innerHTML=h;
  var f=$('#tsFoot'); f.innerHTML='';
  if(owned){
    if(p.br==='s'&&p.cost>0){
      var bd=el('button','bigbtn ghost','Деволюция (+'+Math.round(p.cost*(G.mutated[id]?.35:.6))+' ДНК)');
      bd.onclick=function(){ var back=E.devolve(G,id); if(back!==false){ SND.buy(); toast('Деволюция: +'+back+' ДНК'); dirty=true; refreshTree(); selectPerk(id);} };
      f.appendChild(bd);
    } else {
      var s=el('div','',''); s.style.cssText='text-align:center;color:#5ce6a5;font-weight:700;font-size:13px';
      s.textContent='✓ ЭВОЛЮЦИОНИРОВАНО'; f.appendChild(s);
    }
  } else {
    var bb=el('button','bigbtn', av?('Эволюционировать · '+p.cost+' ДНК'):'Недоступно');
    bb.disabled=!av||G.dna<p.cost;
    bb.onclick=function(){ if(E.buy(G,id)){ SND.buy(); toast(p.n+' — эволюционировано'); dirty=true; refreshTree(); selectPerk(id);} else SND.err(); };
    f.appendChild(bb);
    if(av&&G.dna<p.cost){ var n=el('div','','Не хватает '+Math.ceil(p.cost-G.dna)+' ДНК');
      n.style.cssText='text-align:center;font-size:11px;color:#a294c4;margin-top:8px'; f.appendChild(n); }
  }
  refreshTree();
}
function treeFocus(br){
  var box=$('#treeView').getBoundingClientRect();
  if(br==='all'){
    var k=Math.min(box.width/2000,box.height/960)*.96;
    tview.k=Math.max(.3,k); tview.x=(box.width-2000*tview.k)/2; tview.y=(box.height-960*tview.k)/2;
  } else {
    var lanes=br==='s'?3:4, w=lanes*LANE+40;
    var k=Math.min(box.width/w,(box.height-20)/960);
    tview.k=Math.max(.5,Math.min(1.15,k));
    tview.x=(box.width-w*tview.k)/2-BX[br]*tview.k+10; tview.y=10;
  }
  applyTView();
}

/* ---------- мир ---------- */
function openWorld(){
  var b=$('#worldBody'), ti=G.totI, tc=G.totC, tr=G.totR;
  var closed=0; for(var k in G.cs) if(G.cs[k].m.border) closed++;
  var h='<div class="wgrid">'+
    card('Население мира',fp(G.pop),'206 стран и территорий')+
    card('Заражено',fp(ti+tc),pct((ti+tc)/G.pop)+' населения','#ffc857')+
    card('Необратимо преображено',fp(tc),pct(tc/G.pop)+' · вакцина не берёт','#c04cff')+
    card('Привито нормальностью',fp(tr),pct(tr/G.pop),'#5fd8ff')+
    card('Вакцина',G.cure.toFixed(1)+'%',G.cureStarted?(G.cure>=100?'развёртывается':'исследования идут'):'ещё не началась','#5fd8ff')+
    card('Средняя осведомлённость',G.worldAware.toFixed(1),'из 100','#ff5c5c')+
    card('Границы закрыты',closed+' стран','из 206','#ffc857')+
    card('Прошло дней',G.day,E.dateStr(G))+'</div>';
  /* континенты */
  var conts={};
  for(var k2 in W.c){ var c=W.c[k2], s=G.cs[k2], cn=CONT_RU[c.cont]||c.cont;
    if(!conts[cn]) conts[cn]={pop:0,i:0,c:0,r:0,n:0};
    conts[cn].pop+=c.pop; conts[cn].i+=s.i; conts[cn].c+=s.c; conts[cn].r+=s.r; conts[cn].n++; }
  h+='<div class="wcard"><h4>По континентам</h4><table class="wtable"><tr><th>Континент</th><th>Стран</th><th>Население</th><th>Заражено</th><th>Необратимо</th><th></th></tr>';
  Object.keys(conts).sort(function(a,b){return conts[b].pop-conts[a].pop;}).forEach(function(cn){
    var v=conts[cn], f=(v.i+v.c)/v.pop;
    h+='<tr><td>'+cn+'</td><td class="num">'+v.n+'</td><td class="num">'+fp(v.pop)+'</td>'+
      '<td class="num">'+pct(f)+'</td><td class="num">'+pct(v.c/v.pop)+'</td>'+
      '<td><span class="mini"><i style="width:'+(f*100)+'%"></i></span></td></tr>';
  });
  h+='</table></div>';
  /* страны */
  var rows=Object.keys(W.c).map(function(k3){ var c=W.c[k3], s=G.cs[k3];
    return {k:k3,n:c.name,pop:c.pop,inf:(s.i+s.c)/c.pop,com:s.c/c.pop,a:s.a,
      m:Object.keys(s.m).filter(function(x){return s.m[x];}).length, w:c.wealth, t:c.trad}; });
  var sk=worldSort.key, sd=worldSort.dir;
  rows.sort(function(a,b){ var x=a[sk],y=b[sk]; if(typeof x==='string') return sd*x.localeCompare(y); return sd*(x-y); });
  h+='<div class="wcard"><h4>Страны · нажмите на заголовок для сортировки, на строку — чтобы показать на карте</h4>'+
    '<table class="wtable"><tr>'+
    th('n','Страна')+th('pop','Население')+th('inf','Заражено')+th('com','Необратимо')+th('a','Осведомл.')+th('m','Меры')+th('t','Традиции')+'</tr>';
  rows.forEach(function(r){
    h+='<tr data-k="'+r.k+'"><td>'+esc(r.n)+'</td><td class="num">'+fp(r.pop)+'</td>'+
      '<td class="num">'+pct(r.inf)+'</td><td class="num">'+pct(r.com)+'</td>'+
      '<td class="num">'+r.a.toFixed(0)+'</td><td class="num">'+(r.m||'—')+'</td>'+
      '<td><span class="mini"><i style="width:'+(r.t*100)+'%"></i></span></td></tr>';
  });
  h+='</table></div>';
  b.innerHTML=h;
  b.querySelectorAll('th[data-s]').forEach(function(t){
    t.onclick=function(){ var k=t.getAttribute('data-s');
      if(worldSort.key===k) worldSort.dir*=-1; else {worldSort.key=k;worldSort.dir=-1;} openWorld(); };
  });
  b.querySelectorAll('tr[data-k]').forEach(function(t){
    t.onclick=function(){ var k=t.getAttribute('data-k'); closeOv(); focusCountry(k,3.4); openCountry(k); };
  });
}
function card(k,v,s,col){ return '<div class="wcard"><h4>'+k+'</h4><div class="big"'+(col?' style="color:'+col+'"':'')+'>'+v+'</div><div class="sm">'+s+'</div></div>'; }
function th(k,n){ return '<th data-s="'+k+'">'+n+(worldSort.key===k?(worldSort.dir<0?' ▾':' ▴'):'')+'</th>'; }

/* ---------- новости ---------- */
function openNews(){
  var b=$('#newsBody'), h='';
  G.news.slice().reverse().forEach(function(n){
    h+='<div class="nitem '+n.kind+(n.big?' big':'')+'"><div class="nd">День '+n.d+'</div><div>'+
      (n.big&&n.title?'<b>'+esc(n.title)+' · </b>':'')+esc(n.text)+'</div></div>';
  });
  b.innerHTML=h||'<div class="ts-empty">Пока тихо. Мир ничего не подозревает.</div>';
}

/* ---------- оверлеи ---------- */
function openOv(id){
  closeOv();
  $(id).classList.add('open'); paused=true; dirty=true;
  if(id==='#treeOv'){ refreshTree(); setTimeout(function(){treeFocus(curTab);},30); }
  if(id==='#worldOv') openWorld();
  if(id==='#newsOv') openNews();
}
function closeOv(){
  document.querySelectorAll('.ov').forEach(function(o){o.classList.remove('open');});
  paused=false; dirty=true;
}
var curTab='all';

/* -----------big news ---------- */
function pushBig(o){ bigQueue.push(o); if(!$('#bigpop').classList.contains('show')) nextBig(); }
function nextBig(){
  if(!bigQueue.length){ $('#bigpop').classList.remove('show'); return; }
  var o=bigQueue.shift(), p=$('#bigpop');
  p.className=''; p.classList.add('show',o.kind||'info');
  $('#bpTitle').textContent=o.title||'НОВОСТИ';
  $('#bpText').textContent=o.text;
  $('#bpSub').textContent=o.sub||('День '+G.day+' · '+E.dateStr(G));
  var t=p.querySelector('.bp-timer'); t.style.animation='none'; void t.offsetWidth; t.style.animation='';
  o.kind==='bad'?SND.alert():SND.good();
  clearTimeout(bigTimer); bigTimer=setTimeout(nextBig,7000);
}

/* ---------- выбор ---------- */
function showChoice(ch){
  $('#chTitle').textContent=ch.n; $('#chText').textContent=ch.txt;
  var o=$('#chOpts'); o.innerHTML='';
  ['a','b'].forEach(function(w){
    var opt=ch[w], b=el('button','chopt','<b>'+esc(opt.t)+'</b><span>'+esc(opt.d)+'</span>');
    b.onclick=function(){ E.resolveChoice(G,w); $('#choiceModal').classList.remove('show'); SND.buy(); dirty=true; drain(); };
    o.appendChild(b);
  });
  $('#choiceModal').classList.add('show'); SND.alert();
}

/* ---------- toast ---------- */
var toastT=0;
function toast(t){ var e=$('#toast'); e.textContent=t; e.classList.add('show');
  clearTimeout(toastT); toastT=setTimeout(function(){e.classList.remove('show');},1900); }

/* ---------- исходящие события ядра ---------- */
function drain(){
  var out=G.out; G.out=[];
  out.forEach(function(o){
    if(o.t==='news'){ $('#tickerText').innerHTML='<b>День '+G.day+'.</b> '+esc(o.text); }
    else if(o.t==='big'){ pushBig(o); }
    else if(o.t==='choice'){ showChoice(o.ch); }
    else if(o.t==='end'){ showEnd(); }
    else if(o.t==='ability'){ dirty=true; }
  });
}

/* ---------- финал ---------- */
function showEnd(){
  var e=G.ended, box=$('#endBox');
  box.className='endbox '+(e.kind==='total'?'win':e.kind==='split'?'split':'lose');
  $('#endRank').textContent=e.rank;
  $('#endTitle').textContent=e.title;
  $('#endText').textContent=e.text;
  $('#endGrid').innerHTML=
    ec('Дней',e.day)+ec('Преображено',pct(e.cShare))+ec('Охвачено',pct(e.iShare))+
    ec('Вакцина',G.cure.toFixed(0)+'%')+ec('ДНК собрано',Math.round(G.dnaTotal))+
    ec('Мутаций',G.counters.mutations)+ec('Пузырьков',G.counters.popped)+ec('Очки',e.score);
  $('#endScreen').classList.add('show');
  try{ localStorage.removeItem('cherdak_save'); }catch(x){}
}
function ec(k,v){ return '<div class="ecell"><div class="k">'+k+'</div><div class="v num">'+v+'</div></div>'; }

/* ---------- сохранение ---------- */
function save(){
  try{
    var c=JSON.parse(JSON.stringify(G)); c.out=[]; c.pendingChoice=null;
    localStorage.setItem('cherdak_save',JSON.stringify(c));
    return true;
  }catch(e){ return false; }
}
function load(){
  try{
    var s=localStorage.getItem('cherdak_save'); if(!s) return false;
    G=JSON.parse(s); G.out=[]; G.running=false; G.bubbles=G.bubbles||[];
    E.stats(G); E.recalc(G);
    $('#startScreen').classList.add('hide'); $('#endScreen').classList.remove('show');
    $('#bubbleLayer').innerHTML=''; sel=null; treeSel=null;
    dirty=true; toast('Партия загружена');
    return true;
  }catch(e){ return false; }
}

/* ---------- цикл ---------- */
function frame(t){
  raf=requestAnimationFrame(frame);
  var dt=Math.min(200,t-lastTick); lastTick=t;
  if(G && G.phase==='play' && G.running && !paused && !$('#choiceModal').classList.contains('show')){
    acc+=dt; var step=MS[G.speed]||900, guard=0;
    while(acc>=step && guard<6){ acc-=step; guard++; E.tick(G); drain(); dirty=true;
      if(G.phase!=='play') break; }
  }
  if(dirty && G){ dirty=false; renderTop(); paintMap(); syncBubbles(); renderAbilities();
    if($('#treeOv').classList.contains('open')) refreshTree();
    if($('#newsOv').classList.contains('open')) openNews();
    if(sel && G.phase==='play' && (G.day%3===0)) openCountry(sel);
  }
}

/* ---------- инициализация ---------- */
function init(){
  buildMap(); buildTree(); bind();
  requestAnimationFrame(function(t){lastTick=t;frame(t);});
}
function doStart(k){
  E.startAt(G,k); $('#setupBanner').style.display='none';
  drain(); focusCountry(k,2.6); closeCountry(); dirty=true; SND.good();
  setSpeed(1);
}
function setSpeed(s){
  G.speed=s; G.running=(s>0);
  document.querySelectorAll('#speeds button').forEach(function(b){
    b.classList.toggle('on',+b.getAttribute('data-s')===s); });
  dirty=true;
}
function newGame(diff,mods,name){
  G=E.newGame(diff,mods,name); W=WORLD;
  sel=null; treeSel=null; bigQueue=[]; $('#bigpop').classList.remove('show');
  $('#bubbleLayer').innerHTML=''; view={k:1,x:0,y:0}; applyView();
  $('#setupBanner').style.display='block';
  $('#tickerText').innerHTML='<b>Выберите стартовую страну.</b> Кликните по любой стране на карте.';
  dirty=true; paintMap();
}
function bind(){
  /* карта */
  var stage=$('#stage'), drag=null;
  stage.addEventListener('mousedown',function(e){
    if(e.target.closest('#cpanel')||e.target.closest('.bubble')||e.target.closest('#mapctl')) return;
    drag={x:e.clientX,y:e.clientY,moved:0}; stage.classList.add('drag');
  });
  window.addEventListener('mousemove',function(e){
    if(drag){
      var a=clientToVB(drag.x,drag.y), b=clientToVB(e.clientX,e.clientY);
      view.x+=b.x-a.x; view.y+=b.y-a.y; drag.moved+=Math.abs(e.clientX-drag.x)+Math.abs(e.clientY-drag.y);
      drag.x=e.clientX; drag.y=e.clientY; clampView(); applyView();
    }
  });
  window.addEventListener('mouseup',function(){ if(drag){ setTimeout(function(){drag=null;},0); stage.classList.remove('drag'); } });
  stage.addEventListener('wheel',function(e){ e.preventDefault(); zoomAt(e.clientX,e.clientY,e.deltaY<0?1.18:1/1.18); },{passive:false});
  $('#countries').addEventListener('click',function(e){
    var t=e.target.closest('path.c'); if(!t) return;
    if(drag&&drag.moved>6) return;
    openCountry(t.getAttribute('data-k'));
  });
  $('#countries').addEventListener('mousemove',function(e){
    var t=e.target.closest('path.c'), tip=$('#tooltip');
    if(!t){ tip.style.display='none'; return; }
    var k=t.getAttribute('data-k'), c=W.c[k], s=G.cs[k];
    tip.innerHTML='<b>'+esc(c.name)+'</b>'+
      '<div class="row"><span>Население</span><span>'+fp(c.pop)+'</span></div>'+
      '<div class="row"><span>Заражено</span><span>'+pct((s.i+s.c)/c.pop)+'</span></div>'+
      '<div class="row"><span>Необратимо</span><span>'+pct(s.c/c.pop)+'</span></div>'+
      '<div class="row"><span>Осведомлённость</span><span>'+s.a.toFixed(0)+'</span></div>'+
      (c.qn?'<div class="row"><span style="color:#ffc857">★ '+esc(c.qn)+'</span></div>':'');
    var r=$('#stage').getBoundingClientRect();
    var x=e.clientX-r.left+16, y=e.clientY-r.top+14;
    if(x>r.width-260) x-=280; if(y>r.height-150) y-=160;
    tip.style.left=x+'px'; tip.style.top=y+'px'; tip.style.display='block';
  });
  $('#countries').addEventListener('mouseleave',function(){ $('#tooltip').style.display='none'; });
  $('#zin').onclick=function(){ var r=$('#stage').getBoundingClientRect(); zoomAt(r.left+r.width/2,r.top+r.height/2,1.35); };
  $('#zout').onclick=function(){ var r=$('#stage').getBoundingClientRect(); zoomAt(r.left+r.width/2,r.top+r.height/2,1/1.35); };
  $('#zreset').onclick=function(){ view={k:1,x:0,y:0}; applyView(); };
  $('#cpClose').onclick=closeCountry;
  /* скорости */
  document.querySelectorAll('#speeds button').forEach(function(b){
    b.onclick=function(){ setSpeed(+b.getAttribute('data-s')); };
  });
  /* кнопки */
  $('#btnTree').onclick=function(){ openOv('#treeOv'); };
  $('#btnWorld').onclick=function(){ openOv('#worldOv'); };
  $('#btnNews').onclick=function(){ openOv('#newsOv'); };
  $('#btnMenu').onclick=function(){ openOv('#menuOv'); };
  $('#btnSound').onclick=function(){ soundOn=!soundOn; $('#btnSound').textContent=soundOn?'🔊':'🔇'; if(soundOn)SND.pop(); };
  document.querySelectorAll('.ov-close').forEach(function(b){ b.onclick=closeOv; });
  $('#bpBtn').onclick=function(){ clearTimeout(bigTimer); nextBig(); };
  /* дерево */
  document.querySelectorAll('#treeTabs button').forEach(function(b){
    b.onclick=function(){ curTab=b.getAttribute('data-b');
      document.querySelectorAll('#treeTabs button').forEach(function(x){x.classList.toggle('on',x===b);});
      treeFocus(curTab); };
  });
  var tv=$('#treeView'), tdrag=null;
  tv.addEventListener('mousedown',function(e){ if(e.target.closest('.node'))return; tdrag={x:e.clientX,y:e.clientY}; tv.classList.add('drag'); });
  window.addEventListener('mousemove',function(e){ if(tdrag){ tview.x+=e.clientX-tdrag.x; tview.y+=e.clientY-tdrag.y;
    tdrag.x=e.clientX; tdrag.y=e.clientY; applyTView(); } });
  window.addEventListener('mouseup',function(){ tdrag=null; tv.classList.remove('drag'); });
  tv.addEventListener('wheel',function(e){ e.preventDefault();
    var r=tv.getBoundingClientRect(), mx=e.clientX-r.left, my=e.clientY-r.top;
    var nk=Math.max(.3,Math.min(2.2,tview.k*(e.deltaY<0?1.15:1/1.15)));
    tview.x=mx-(mx-tview.x)*(nk/tview.k); tview.y=my-(my-tview.y)*(nk/tview.k); tview.k=nk; applyTView();
  },{passive:false});
  $('#tzin').onclick=function(){ tview.k=Math.min(2.2,tview.k*1.2); applyTView(); };
  $('#tzout').onclick=function(){ tview.k=Math.max(.3,tview.k/1.2); applyTView(); };
  $('#tzfit').onclick=function(){ treeFocus(curTab); };
  /* способности */
  [['flashmob','📣'],['con','🎪'],['shield','🛡️']].forEach(function(d){
    $('#ab_'+d[0]).onclick=function(){
      var a=G.abilities[d[0]];
      if(!a.un){ toast('Способность ещё не открыта в дереве'); SND.err(); return; }
      if(a.cd>0){ toast('Перезарядка: '+a.cd+' дн.'); SND.err(); return; }
      if(d[0]==='flashmob'){
        if(sel){ if(E.useAbility(G,'flashmob',sel)){SND.good();toast('Флешмоб: '+W.c[sel].name);dirty=true;openCountry(sel);} }
        else toast('Выберите страну на карте, затем нажмите флешмоб');
      } else { E.useAbility(G,d[0]); SND.good(); dirty=true; }
    };
  });
  /* меню */
  $('#endAgain').onclick=function(){ $('#endScreen').classList.remove('show'); $('#startScreen').classList.remove('hide'); };
  $('#endMap').onclick=function(){ $('#endScreen').classList.remove('show'); };
  $('#mSave').onclick=function(){ toast(save()?'Партия сохранена':'Не удалось сохранить'); };
  $('#mLoad').onclick=function(){ if(!load()) toast('Сохранение не найдено'); else closeOv(); };
  $('#mRestart').onclick=function(){ closeOv(); $('#endScreen').classList.remove('show'); $('#startScreen').classList.remove('hide'); };
  $('#mSound').onclick=function(){ soundOn=!soundOn; $('#mSound').classList.toggle('on',soundOn); $('#btnSound').textContent=soundOn?'🔊':'🔇'; };
  $('#mAutosave').onclick=function(){ autosave=!autosave; $('#mAutosave').classList.toggle('on',autosave); };
  /* клавиши */
  window.addEventListener('keydown',function(e){
    if(e.target.tagName==='INPUT') return;
    if(e.key==='Escape'){ if($('#choiceModal').classList.contains('show'))return; closeOv(); closeCountry(); }
    if(!G||G.phase==='setup') return;
    if(e.code==='Space'){ e.preventDefault(); setSpeed(G.running?0:(G.speed||1)); }
    if(e.key==='1')setSpeed(1); if(e.key==='2')setSpeed(2); if(e.key==='3')setSpeed(3);
    if(e.key.toLowerCase()==='t'||e.key.toLowerCase()==='е') openOv('#treeOv');
    if(e.key.toLowerCase()==='w'||e.key.toLowerCase()==='ц') openOv('#worldOv');
    if(e.key.toLowerCase()==='n'||e.key.toLowerCase()==='т') openOv('#newsOv');
  });
  window.addEventListener('resize',function(){ placeBubbles(); });
  setInterval(function(){ if(autosave&&G&&G.phase==='play'&&G.day>0&&G.day%20===0) save(); },4000);
}
var autosave=true;

/* ---------- стартовый экран ---------- */
function initStart(){
  var diff='normal', mods=[];
  var dc=$('#diffCards');
  DIFFS.forEach(function(d){
    var b=el('button','dcard'+(d.id===diff?' on':''),'<b>'+d.n+'</b><span>'+d.d+'</span>');
    b.onclick=function(){ diff=d.id; dc.querySelectorAll('.dcard').forEach(function(x){x.classList.toggle('on',x===b);}); };
    dc.appendChild(b);
  });
  var mc=$('#modCards');
  GENMODS.forEach(function(m){
    var b=el('button','mcard','<b><i>'+m.i+'</i>'+m.n+'</b><span>'+m.d+'</span>');
    b.onclick=function(){
      var i=mods.indexOf(m.id);
      if(i>=0) mods.splice(i,1);
      else { if(mods.length>=2){ toast('Можно выбрать только 2 генмода'); SND.err(); return; } mods.push(m.id); }
      mc.querySelectorAll('.mcard').forEach(function(x,j){ x.classList.toggle('on',mods.indexOf(GENMODS[j].id)>=0);
        x.classList.toggle('dis',mods.length>=2&&mods.indexOf(GENMODS[j].id)<0); });
      $('#modCount').textContent=mods.length+' / 2';
    };
    mc.appendChild(b);
  });
  $('#ssGo').onclick=function(){
    var name=$('#ssName').value.trim()||'Фембойство';
    if(mods.length<2){ toast('Выберите 2 генетических мода'); SND.err(); return; }
    $('#startScreen').classList.add('hide');
    newGame(diff,mods,name);
    $('#disName').textContent=name;
  };
  $('#ssLoad').onclick=function(){ if(!load()) toast('Сохранение не найдено'); };
  try{ if(!localStorage.getItem('cherdak_save')) $('#ssLoad').style.display='none'; }catch(e){}
}

return {init:init, initStart:initStart, get G(){return G;}, setG:function(g){G=g;}, toast:toast};
})();
