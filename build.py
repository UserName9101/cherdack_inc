#!/usr/bin/env python3
"""Сборка Cherdak Inc в один самодостаточный HTML."""
import json, io, os

world = open('data/world.json', encoding='utf-8').read()
css   = open('scr/style.css', encoding='utf-8').read()
data  = open('scr/data.js', encoding='utf-8').read()
eng   = open('scr/engine.js', encoding='utf-8').read()
ui    = open('scr/ui.js', encoding='utf-8').read()

# убрать node-экспорт из браузерной сборки
eng = eng.replace("if(typeof module!=='undefined' && module.exports) module.exports={E:E,PERKS:PERKS,GENMODS:GENMODS,DIFFS:DIFFS,setWorld:function(w){WORLD=w;}};", "")

# убрать повторное объявление var WORLD из engine.js — иначе оно затирает вшитые данные мира
eng = eng.replace("var WORLD = null; /* подставляется сборкой */", "/* WORLD подставлен сборкой выше */")

HTML = r"""<!DOCTYPE html>
<html lang="ru">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no">
<title>Cherdak Inc — Фембойство · 2026</title>
<style>__CSS__</style>
</head>
<body>

<div id="app">
  <header id="topbar">
    <div class="logo"><div class="mark">🧦</div><div><b>CHERDAK INC</b><small id="disName">ФЕМБОЙСТВО · 2026</small></div></div>
    <div class="stat dna"><div class="k">ДНК</div><div class="v num" id="dnaVal">0</div></div>
    <div class="stat inf"><div class="k">Заражено</div><div class="v num" id="infVal">0%</div></div>
    <div class="stat com"><div class="k">Необратимо</div><div class="v num" id="comVal">0%</div></div>
    <div class="stat"><div class="k">День</div><div class="v num" id="dayVal">0</div></div>
    <div id="cureWrap">
      <div class="lbl"><span id="cureLbl">ИССЛЕДОВАНИЯ НЕ НАЧАТЫ</span><b id="curePct">0%</b></div>
      <div class="bar" id="cureBar"><i></i></div>
    </div>
    <div class="speeds" id="speeds">
      <button data-s="0" title="Пауза (пробел)">❚❚</button>
      <button data-s="1" class="on" title="Обычная скорость (1)">▶</button>
      <button data-s="2" title="Быстро (2)">▶▶</button>
      <button data-s="3" title="Очень быстро (3)">▶▶▶</button>
    </div>
    <button class="tbtn primary" id="btnTree">🧬 <span class="lbl">Дерево</span> <span class="badge" id="treeBadge">0</span></button>
    <button class="tbtn" id="btnWorld">🌍 <span class="lbl">Мир</span></button>
    <button class="tbtn" id="btnNews">📰 <span class="lbl">Новости</span></button>
    <button class="tbtn" id="btnSound">🔊</button>
    <button class="tbtn" id="btnMenu">☰</button>
  </header>

  <main id="stage">
    <svg id="map" preserveAspectRatio="xMidYMid meet"><g id="gmap"><g id="grat"></g><g id="countries"></g></g></svg>
    <div id="bubbleLayer"></div>
    <div id="tooltip"></div>

    <div id="statstrip">
      <div class="chip" id="cInf"><div class="k">Заразность</div><div class="v num">0</div><div class="mini"><i></i></div></div>
      <div class="chip" id="cSev"><div class="k">Заметность</div><div class="v num">0</div><div class="mini"><i></i></div></div>
      <div class="chip" id="cCom"><div class="k">Преображение</div><div class="v num">0</div><div class="mini"><i></i></div></div>
      <div class="chip" id="cDet"><div class="k">Обнаружение</div><div class="v num">0</div><div class="mini"><i></i></div></div>
      <div class="chip" id="cRes"><div class="k">Стойкость к вакцине</div><div class="v num">0</div><div class="mini"><i></i></div></div>
      <div class="chip" id="pauseChip" style="display:none"><div class="k">Статус</div><div class="v" style="color:#ffc857">ПАУЗА</div></div>
    </div>

    <div id="setupBanner">Выберите стартовую страну — кликните по карте</div>

    <div id="legend">
      <div class="lr"><span>Здоровы</span><span>Заражены</span><span>Необратимы</span></div>
      <div class="scale"></div>
      <div class="lr"><span style="color:#ffb347">▨ пунктир = границы закрыты</span></div>
    </div>

    <div id="mapctl">
      <button id="zin" title="Приблизить">+</button>
      <button id="zout" title="Отдалить">−</button>
      <button id="zreset" title="Сбросить вид">⌂</button>
    </div>

    <div id="abbar">
      <button class="ab locked" id="ab_flashmob" title="Вирусный флешмоб: резкий всплеск заражения в выбранной стране">📣<span class="cd" style="display:none"></span><span class="nm">ФЛЕШМОБ</span></button>
      <button class="ab locked" id="ab_con" title="Фембой-кон: много ДНК и снижение осведомлённости">🎪<span class="cd" style="display:none"></span><span class="nm">КОН</span></button>
      <button class="ab locked" id="ab_shield" title="Кринж-щит: почти останавливает разработку вакцины">🛡️<span class="cd" style="display:none"></span><span class="nm">ЩИТ</span></button>
    </div>

    <aside id="cpanel">
      <div class="cp-head"><h3 id="cpName">—</h3><div class="sub" id="cpSub"></div><button class="cp-close" id="cpClose">✕</button></div>
      <div class="cp-body" id="cpBody"></div>
      <div class="cp-actions" id="cpActions"></div>
    </aside>
  </main>

  <footer id="ticker">
    <span class="tag2">ЛЕНТА</span>
    <div id="tickerText">Мир пока ничего не подозревает.</div>
    <div class="date" id="tickerDate">15 янв 2026</div>
  </footer>
</div>

<!-- ДЕРЕВО -->
<div class="ov" id="treeOv">
  <div class="ov-head">
    <h2>🧬 ДЕРЕВО ЭВОЛЮЦИИ</h2>
    <div class="tabs" id="treeTabs">
      <button data-b="all" class="on">Обзор</button>
      <button data-b="t">Передача</button>
      <button data-b="s">Симптомы</button>
      <button data-b="a">Способности</button>
    </div>
    <div class="sp"></div>
    <div class="stat dna"><div class="k">ДНК доступно</div><div class="v num" id="treeDna">0</div></div>
    <button class="ov-close">✕</button>
  </div>
  <div id="treeBody">
    <div id="treeView">
      <div id="treeCanvas"><svg id="treeEdges"></svg></div>
      <div class="treehint">Перетаскивайте мышью · колесо — масштаб · клик по узлу — описание</div>
      <div class="treezoom"><button id="tzout">−</button><button id="tzin">+</button><button id="tzfit">⤢</button></div>
    </div>
    <div id="treeSide">
      <div class="ts-body" id="tsBody"><div class="ts-empty">Выберите узел дерева,<br>чтобы увидеть подробное описание<br>и стоимость эволюции.</div></div>
      <div class="ts-foot" id="tsFoot"></div>
    </div>
  </div>
</div>

<!-- МИР -->
<div class="ov" id="worldOv">
  <div class="ov-head"><h2>🌍 СОСТОЯНИЕ МИРА</h2><div class="sp"></div><button class="ov-close">✕</button></div>
  <div id="worldBody"></div>
</div>

<!-- НОВОСТИ -->
<div class="ov" id="newsOv">
  <div class="ov-head"><h2>📰 ЛЕНТА НОВОСТЕЙ</h2><div class="sp"></div><button class="ov-close">✕</button></div>
  <div id="newsBody"></div>
</div>

<!-- МЕНЮ -->
<div class="ov" id="menuOv">
  <div class="ov-head"><h2>☰ МЕНЮ</h2><div class="sp"></div><button class="ov-close">✕</button></div>
  <div id="menuBody">
    <div class="mrow"><span>Звук</span><button class="sw on" id="mSound"></button></div>
    <div class="mrow"><span>Автосохранение каждые 20 дней</span><button class="sw on" id="mAutosave"></button></div>
    <div class="mrow"><span>Сохранить партию</span><button class="tbtn" id="mSave">Сохранить</button></div>
    <div class="mrow"><span>Загрузить партию</span><button class="tbtn" id="mLoad">Загрузить</button></div>
    <div class="mrow"><span>Начать заново</span><button class="tbtn" id="mRestart">Новая партия</button></div>
    <div class="helpbox">
      <b>Как играть.</b> Вы — «Фембойство», милота, которая распространяется как эпидемия.
      Заражайте страны, собирайте <b>ДНК</b> (розовые пузырьки над странами и пассивный доход) и тратьте её в дереве эволюции.<br><br>
      <b>Победа:</b> необратимо преобразить <b>99.5% населения планеты</b>. Просто заразить всех недостаточно —
      вакцина нормальности откатывает заражённых назад, а необратимых не берёт.<br><br>
      <b>Поражение:</b> вакцина готова и эпидемия погашена. Синие пузырьки сбивают прогресс вакцины.<br><br>
      <b>Думайте:</b> холод и жара режут заражение, богатые страны лечатся, традиционные общества сопротивляются.
      Заметность (симптомы) ускоряет обнаружение — но без симптомов нет преображения.
      Случайные мутации дают бесплатные узлы и могут раскрыть вас раньше времени.<br><br>
      <b>Клавиши:</b> <kbd>пробел</kbd> пауза · <kbd>1</kbd><kbd>2</kbd><kbd>3</kbd> скорость ·
      <kbd>T</kbd> дерево · <kbd>W</kbd> мир · <kbd>N</kbd> новости · <kbd>Esc</kbd> закрыть.
    </div>
  </div>
</div>

<!-- ВАЖНАЯ НОВОСТЬ -->
<div id="bigpop">
  <div class="bp-k">Срочное сообщение</div>
  <h3 id="bpTitle"></h3>
  <p id="bpText"></p>
  <div class="bp-sub" id="bpSub"></div>
  <button class="bp-btn" id="bpBtn">Понятно</button>
  <div class="bp-timer"></div>
</div>

<!-- ВЫБОР -->
<div id="choiceModal"><div class="chbox">
  <div class="k">Решение штаба</div>
  <h3 id="chTitle"></h3><p id="chText"></p>
  <div class="chopts" id="chOpts"></div>
</div></div>

<!-- СТАРТ -->
<div id="startScreen">
  <div class="ss-title"><h1>CHERDAK INC</h1><p>Симулятор пандемии милоты · 2026</p></div>
  <div class="ss-lead">Мир — 206 стран, 8.2 миллиарда человек. У каждой свой климат, богатство, медицина и
    степень традиционности. Ваша задача — провести «Фембойство» от одного человека в гольфах до
    необратимого преображения всей планеты. Мешать будут морозы, жара, закрытые границы, файрволы
    и ВОТЦ — Всемирная организация традиционных ценностей, которая разрабатывает вакцину нормальности.</div>

  <div class="ss-sec"><h3>Название штамма</h3>
    <input class="ss-name" id="ssName" maxlength="28" value="Фембойство" placeholder="Фембойство"></div>

  <div class="ss-sec"><h3>Сложность</h3><div class="dcards" id="diffCards"></div></div>

  <div class="ss-sec"><h3>Генетические моды — выберите 2 <span id="modCount" style="color:#5fd8ff">0 / 2</span></h3>
    <div class="mcards" id="modCards"></div></div>

  <div class="ss-row">
    <button class="ss-go" id="ssGo">ВЫБРАТЬ СТРАНУ →</button>
    <button class="ss-load" id="ssLoad">Загрузить сохранение</button>
  </div>
  <div class="ss-note">Сатирическая игра 16+. Все совпадения с реальными организациями случайны,
    все гольфы — добровольны. Никаких внешних запросов: игра целиком работает офлайн.</div>
</div>

<!-- ФИНАЛ -->
<div id="endScreen"><div class="endbox" id="endBox">
  <div class="rank" id="endRank">A</div>
  <h2 id="endTitle"></h2>
  <p id="endText"></p>
  <div class="egrid" id="endGrid"></div>
  <div class="ss-row">
    <button class="ss-go" id="endAgain">НОВАЯ ПАРТИЯ</button>
    <button class="ss-load" id="endMap">Посмотреть карту</button>
  </div>
</div></div>

<div id="toast"></div>

<script>
var WORLD = __WORLD__;
__DATA__
__ENGINE__
__UI__
UI.init(); UI.initStart();
</script>
</body>
</html>
"""

out = (HTML.replace('__CSS__', css)
           .replace('__WORLD__', world)
           .replace('__DATA__', data)
           .replace('__ENGINE__', eng)
           .replace('__UI__', ui))
open('cherdak-inc.html', 'w', encoding='utf-8').write(out)
print('cherdak-inc.html', len(out.encode('utf-8')), 'bytes')
