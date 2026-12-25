(function () {
  'use strict';

  const catalog = window.FilmCameraCatalog;
  const byId = function (id) { return document.getElementById(id); };
  const mini = document.body.getAttribute('data-container') === 'minitool' || Boolean(window.xhs && window.xhs.miniTool);
  const status = byId('status');
  if (!catalog) {
    byId('feature-announcement').textContent = '馆藏档案未能打开，请重新载入页面。';
    return;
  }
  const entries = new Map(catalog.cameras.concat(catalog.films).map(function (entry) { return [entry.id, entry]; }));
  const pageSize = 28;
  const formats = ['135', '120', '即时'];
  const graphicViews = ['home', 'browse', 'exhibit', 'compare'];
  const sections = [
    ['光学系统', [['胶片规格', 'formats'], ['画幅', 'frame'], ['机身类型', 'type'], ['镜头与卡口', 'lens'], ['对焦', 'focus']]],
    ['曝光与快门', [['曝光模式', 'exposure'], ['测光', 'metering'], ['快门', 'shutter'], ['闪光与同步', 'flash'], ['感光度设定', 'iso']]],
    ['过片与机身', [['发布年份', 'year'], ['数据适用版本', 'edition'], ['过片与回卷', 'advance'], ['供电', 'power'], ['尺寸', 'dimensions'], ['重量', 'weight']]]
  ];
  const states = {
    cameras: { query: '', format: '', brand: '', type: '', sort: '', limit: pageSize, scroll: 0 },
    films: { query: '', format: '', brand: '', type: '', sort: '', limit: pageSize, scroll: 0 }
  };
  const comparison = [];
  const grid = byId('grid');
  let hall = 'cameras';
  let view = '';
  let returnRoute = '#cameras';
  let compareReturn = '#cameras';
  let lastBrowseLink = '';
  let lastHash = '';
  let searchTimer = 0;
  let compareMessageTimer = 0;
  const feature = byId('feature');
  let featureImage = byId('feature-image');
  const featureVisual = byId('feature-visual');
  const featurePlay = byId('feature-play');
  const featureStrip = byId('feature-strip');
  const reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let featureEntries = [];
  let featureIndex = 0;
  let featureTimer = 0;
  let featurePlaying = !reduceMotion;
  let featureHovered = false;
  let touchStart = null;

  function el(tag, cssClass, label) {
    const item = document.createElement(tag);
    if (cssClass) item.className = cssClass;
    if (label !== undefined) item.textContent = label;
    return item;
  }

  function normalized(value) {
    return value.normalize('NFKD').toLowerCase().replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9\u3400-\u9fff]/g, '');
  }

  function getValue(entry, key) {
    if (key === 'formats') return entry.formats.join(' / ');
    return (entry.specs && entry.specs[key]) || entry[key] || '';
  }

  const indexed = new Map();
  entries.forEach(function (entry) {
    const terms = [entry.name, entry.brand, entry.keywords, entry.type, entry.lens || '', entry.iso || '', entry.process || '',
      entry.formats.join(' '), entry.frame || '', (entry.functions || []).join(' ')];
    if (entry.specs) Object.keys(entry.specs).forEach(function (key) { terms.push(entry.specs[key]); });
    indexed.set(entry.id, normalized(terms.join(' ')));
  });

  function artFor(entry, filter) {
    if (entry.kind === 'film' && filter === '120') return entry.art['120 卷轴'] || entry.art['120 标签卡'] || entry.image;
    return entry.image;
  }

  function writeImage(image, asset, name, lazy) {
    if (window.FilmCameraArtwork && asset.x !== undefined) return window.FilmCameraArtwork(image, asset, name);
    if (image.localName !== 'img') {
      const replacement = el('img');
      if (image.id) replacement.id = image.id;
      image.replaceWith(replacement);
      image = replacement;
    }
    image.width = asset.width;
    image.height = asset.height;
    image.alt = name || '';
    if (lazy) image.setAttribute('loading', 'lazy');
    image.src = asset.path;
    return image;
  }

  function compareButton(id, cssClass, compact, button) {
    const action = button || el('button', cssClass);
    action.type = 'button';
    action.hidden = false;
    action.setAttribute('data-compare-id', id);
    if (compact) action.setAttribute('data-compact', '');
    action.addEventListener('click', function () { toggleCompare(id); });
    paintCompareButton(action);
    return action;
  }

  function paintCompareButton(button) {
    const id = button.getAttribute('data-compare-id');
    const added = comparison.indexOf(id) >= 0;
    const action = added ? '移出对比' : '加入对比';
    if (!button.hasAttribute('data-compact')) button.textContent = action;
    button.title = action;
    button.setAttribute('aria-label', action + ' · ' + entries.get(id).name);
    button.setAttribute('aria-pressed', String(added));
  }

  function makeCard(entry, selectedFormat, compareEnabled) {
    const card = byId('card-template').content.firstElementChild.cloneNode(true);
    const link = card.querySelector('.card-link');
    link.href = '#exhibit/' + entry.id;
    card.setAttribute('data-kind', entry.kind);
    card.setAttribute('data-id', entry.id);
    card.querySelector('h3').textContent = entry.name;
    card.querySelector('.card-spec').textContent = entry.kind === 'camera' ? entry.frame : 'ISO ' + entry.iso;
    const details = entry.kind === 'camera' ? [entry.type, getValue(entry, 'year')] : [entry.type, entry.formats.join(' / ')];
    card.querySelector('.card-type').textContent = details.filter(Boolean).join(' / ');
    writeImage(card.querySelector('img'), artFor(entry, selectedFormat), '', true);
    const compare = card.querySelector('.card-compare');
    if (entry.kind === 'camera' && compareEnabled !== false) compareButton(entry.id, '', true, compare);
    else compare.remove();
    return card;
  }

  function fillSelect(select, label, items, chosen) {
    select.textContent = '';
    [[label, '']].concat(items).forEach(function (item) {
      const option = el('option', '', item[0]);
      option.value = item[1];
      select.appendChild(option);
    });
    select.value = chosen;
  }

  function paintFormats() {
    const row = byId('format-chips');
    const current = states[hall].format;
    row.querySelectorAll('button').forEach(function (button) {
      button.setAttribute('aria-pressed', String(button.value === current));
    });
  }

  function fillFilters() {
    const state = states[hall];
    const list = catalog[hall];
    const labels = function (key) {
      return Array.from(new Set(list.map(function (entry) { return entry[key]; }))).sort().map(function (value) { return [value, value]; });
    };
    byId('query').value = state.query;
    byId('query').placeholder = hall === 'films' ? '搜索胶卷、ISO 或冲洗工艺' : '搜索型号、镜头或快门参数';
    fillSelect(byId('brand'), '全部品牌', labels('brand'), state.brand);
    fillSelect(byId('type'), '全部类型', labels('type'), state.type);
    const orders = [['型号 A–Z', 'name']];
    if (hall === 'cameras') orders.push(['最新发布', 'year']);
    fillSelect(byId('sort'), '馆藏顺序', orders, state.sort);
    const present = formats.filter(function (value) {
      return list.some(function (item) { return item.formats.indexOf(value) >= 0; });
    });
    const row = byId('format-chips');
    row.textContent = '';
    [''].concat(present).forEach(function (value) {
      const button = el('button', 'format-chip', value || '全部');
      button.type = 'button';
      button.value = value;
      button.addEventListener('click', function () {
        state.format = value;
        state.limit = pageSize;
        paintFormats();
        renderGrid(false);
      });
      row.appendChild(button);
    });
    paintFormats();
  }

  function matchResults(state) {
    const query = state.query.replace(/1\s*\/\s*(\d+)/g, '1/$1');
    const speeds = query.match(/\b1\/\d+\b/g) || [];
    const tokens = query.replace(/\b1\/\d+\b/g, '').trim().split(/\s+/).map(normalized).filter(Boolean);
    const merged = tokens.join('');
    const results = catalog[hall].filter(function (entry) {
      if (state.format && entry.formats.indexOf(state.format) < 0) return false;
      if (state.brand && state.brand !== entry.brand) return false;
      if (state.type && state.type !== entry.type) return false;
      if (speeds.length) {
        const shutterAndFlash = [getValue(entry, 'shutter'), getValue(entry, 'flash')].join(' ');
        const available = (shutterAndFlash.match(/\b1\s*\/\s*\d+\b/g) || []).map(function (speed) {
          return speed.replace(/\s/g, '');
        });
        if (!speeds.every(function (speed) { return available.indexOf(speed) >= 0; })) return false;
      }
      const text = indexed.get(entry.id);
      return !merged || text.indexOf(merged) >= 0 || tokens.every(function (part) { return text.indexOf(part) >= 0; });
    });
    if (state.sort === 'name') results.sort(function (a, b) { return a.name.localeCompare(b.name); });
    if (state.sort === 'year') results.sort(function (a, b) {
      return Number(getValue(b, 'year')) - Number(getValue(a, 'year')) || a.name.localeCompare(b.name);
    });
    return results;
  }

  function renderGrid(append) {
    const state = states[hall];
    const results = matchResults(state);
    const start = append ? grid.childElementCount : 0;
    if (!append) grid.textContent = '';
    const fragment = document.createDocumentFragment();
    results.slice(start, state.limit).forEach(function (entry) { fragment.appendChild(makeCard(entry, state.format)); });
    if (!results.length) fragment.appendChild(el('p', 'empty', '没有匹配的展品。可以缩短搜索词或清除筛选。'));
    grid.appendChild(fragment);
    status.textContent = results.length === catalog[hall].length ? '' : results.length + (hall === 'cameras' ? ' 台相机' : ' 款胶卷');
    byId('reset').hidden = !state.query && !state.format && !state.brand && !state.type && !state.sort;
    byId('results-bar').hidden = !status.textContent && byId('reset').hidden;
    const more = byId('more');
    more.hidden = results.length <= state.limit;
    if (!more.hidden) more.textContent = '继续浏览（还有 ' + (results.length - state.limit) + '）';
    if (append && more.hidden && grid.children[start]) grid.children[start].querySelector('a').focus();
  }

  function addSpec(container, label, value) {
    const row = el('div', 'spec-row');
    row.appendChild(el('dt', '', label));
    row.appendChild(el('dd', value ? '' : 'spec-unknown', value || '待补资料'));
    container.appendChild(row);
  }

  function backLink(to, label) {
    const link = el('a', 'exhibit-back', '‹ ' + label);
    link.href = to;
    return link;
  }

  function addReading(entry, target) {
    const head = el('nav', 'detail-jumps');
    head.setAttribute('aria-label', '档案目录');
    const info = [
      ['参数', 'technical', '技术参数'],
      ['功能', 'functions', '功能与实拍'],
      ['资料', 'references', '参考资料']
    ];
    const parameters = el('section', 'detail-block');
    parameters.id = 'detail-technical';
    parameters.appendChild(el('h2', '', '技术参数'));
    const groups = el('div', 'spec-groups');
    sections.forEach(function (group) {
      const panel = el('div', 'spec-panel');
      panel.appendChild(el('h3', '', group[0]));
      const list = el('dl', 'exhibit-specs');
      group[1].filter(function (pair) { return pair[1] !== 'edition' || getValue(entry, 'edition'); }).forEach(function (pair) {
        addSpec(list, pair[0], getValue(entry, pair[1]));
      });
      panel.appendChild(list);
      groups.appendChild(panel);
    });
    parameters.appendChild(groups);
    const functions = el('section', 'detail-block');
    functions.id = 'detail-functions';
    functions.appendChild(el('h2', '', '功能与实拍'));
    const list = el('ul', 'function-list');
    (entry.functions || []).forEach(function (label) { list.appendChild(el('li', '', label)); });
    functions.appendChild(list);
    functions.appendChild(el('p', 'field-notes', entry.notes));
    const references = sourceBlock(entry);
    references.id = 'detail-references';
    const blocks = [parameters, functions, references];
    info.forEach(function (tab, index) {
      const button = el('button', 'jump-button', tab[0]);
      button.type = 'button';
      button.setAttribute('aria-controls', 'detail-' + tab[1]);
      button.addEventListener('click', function () {
        head.querySelectorAll('button').forEach(function (item) { item.classList.toggle('active', item === button); });
        blocks[index].scrollIntoView();
        blocks[index].querySelector('h2').focus({ preventScroll: true });
      });
      if (!index) button.classList.add('active');
      head.appendChild(button);
      blocks[index].querySelector('h2').tabIndex = -1;
    });
    target.appendChild(head);
    blocks.forEach(function (block) { target.appendChild(block); });
  }

  function sourceBlock(entry) {
    const section = el('section', 'detail-block sources');
    section.appendChild(el('h2', '', '参考资料'));
    if (entry.kind === 'camera') section.appendChild(el('p', '', '相机图为参考实机制作的正面插图。'));
    if (entry.sources.length) {
      const links = el('ul');
      entry.sources.forEach(function (source) {
        const item = el('li');
        if (!mini && /^https:\/\//.test(source[1])) {
          const link = el('a', '', source[0]);
          link.href = source[1];
          link.target = '_blank';
          link.rel = 'noopener noreferrer';
          item.appendChild(link);
        } else {
          item.textContent = source[0];
        }
        links.appendChild(item);
      });
      section.appendChild(links);
    } else if (entry.kind === 'film') {
      section.appendChild(el('p', '', '规格按馆藏胶卷标签登记。'));
    }
    return section;
  }

  function showExhibit(entry) {
    const detail = byId('exhibit');
    detail.textContent = '';
    const backText = returnRoute === '#home' ? '返回首页' : returnRoute === '#compare' ? '返回对比' : '返回馆藏';
    detail.appendChild(backLink(returnRoute, backText));
    if (!entry) {
      const missing = el('h1', '', '未找到展品');
      missing.id = 'exhibit-title';
      detail.appendChild(missing);
      return;
    }
    const layout = el('div', 'exhibit-hero');
    const plate = el('div', 'exhibit-photo');
    plate.setAttribute('data-kind', entry.kind);
    const figure = el('figure');
    const asset = artFor(entry, states[hall].format);
    let img = writeImage(el('img'), asset, entry.name + ' 正面', false);
    figure.appendChild(img);
    plate.appendChild(figure);
    if (entry.art) {
      const options = el('div', 'art-controls');
      options.setAttribute('aria-label', '胶卷外观');
      options.setAttribute('role', 'group');
      Object.keys(entry.art).forEach(function (label) {
        const action = el('button', '', label);
        action.type = 'button';
        action.setAttribute('aria-pressed', String(entry.art[label] === asset));
        action.addEventListener('click', function () {
          img = writeImage(img, entry.art[label], entry.name + ' ' + label, false);
          options.querySelectorAll('button').forEach(function (button) { button.setAttribute('aria-pressed', String(button === action)); });
        });
        options.appendChild(action);
      });
      plate.appendChild(options);
    }
    const copy = el('div', 'exhibit-main');
    const title = el('h1', '', entry.name);
    title.id = 'exhibit-title';
    title.tabIndex = -1;
    copy.appendChild(el('p', 'exhibit-brand', entry.brand));
    copy.appendChild(title);
    copy.appendChild(el('p', 'exhibit-intro', entry.intro));
    const specs = el('dl', 'hero-specs');
    if (entry.kind === 'camera') {
      addSpec(specs, '画幅', entry.frame);
      if (getValue(entry, 'year')) addSpec(specs, '发布', getValue(entry, 'year'));
      addSpec(specs, '镜头或卡口', entry.lens);
      copy.appendChild(specs);
      copy.appendChild(compareButton(entry.id, 'secondary-button detail-compare', false));
    } else {
      addSpec(specs, '胶片规格', entry.formats.join(' / '));
      addSpec(specs, '类型', entry.type);
      addSpec(specs, '感光度', entry.iso);
      addSpec(specs, '冲洗工艺', entry.process);
      copy.appendChild(specs);
    }
    layout.appendChild(plate);
    layout.appendChild(copy);
    detail.appendChild(layout);
    if (entry.kind === 'camera') addReading(entry, detail);
    else {
      const field = el('section', 'detail-block');
      field.appendChild(el('h2', '', '曝光与冲洗'));
      field.appendChild(el('p', 'field-notes', entry.notes));
      detail.appendChild(field);
      detail.appendChild(sourceBlock(entry));
    }
    const related = (entry.kind === 'camera' ? catalog.cameras : catalog.films).filter(function (item) {
      return item.id !== entry.id && item.brand === entry.brand;
    });
    if (related.length) {
      const section = el('section', 'detail-block related');
      section.appendChild(el('h2', '', '同品牌展品'));
      const relatedGrid = el('div', 'grid');
      related.slice(0,4).forEach(function (item) { relatedGrid.appendChild(makeCard(item, states[hall].format)); });
      section.appendChild(relatedGrid);
      detail.appendChild(section);
    }
    window.scrollTo(0, 0);
    title.focus({ preventScroll: true });
  }

  function paintCompareDock(message) {
    const link = byId('header-compare');
    const count = byId('compare-count');
    const dock = byId('compare-dock');
    const empty = comparison.length === 0;
    link.classList.toggle('compare-empty', empty);
    link.setAttribute('aria-label', empty ? '对比' : '对比，已选 ' + comparison.length + ' 台');
    count.textContent = comparison.length;
    count.hidden = empty;
    dock.hidden = empty || view === 'compare' || view === 'home';
    dock.classList.toggle('compare-feedback', Boolean(message));
    byId('compare-dock-count').textContent = message || '已选 ' + comparison.length + ' / 3 台';
    document.querySelectorAll('[data-compare-id]').forEach(paintCompareButton);
  }

  function toggleCompare(id) {
    const present = comparison.indexOf(id);
    window.clearTimeout(compareMessageTimer);
    if (present >= 0) comparison.splice(present, 1);
    else if (comparison.length < 3) comparison.push(id);
    else {
      paintCompareDock('已选满 3 台，可先移出一台');
      compareMessageTimer = window.setTimeout(paintCompareDock, 2600);
      return;
    }
    if (view === 'compare') showCompare();
    paintCompareDock();
  }

  function showCompare() {
    const panel = byId('compare');
    const models = comparison.map(function (id) { return entries.get(id); });
    panel.textContent = '';
    panel.appendChild(backLink(compareReturn, '返回'));
    const heading = el('h1', '', '机型对比');
    heading.id = 'compare-title';
    panel.appendChild(heading);
    if (!models.length) {
      panel.appendChild(el('p', 'empty', '从馆藏中加入最多三台相机，查看它们的规格差异。'));
      return;
    }
    const scroller = el('div', 'compare-scroll');
    scroller.tabIndex = 0;
    scroller.setAttribute('aria-label', '相机技术参数对比，可横向滚动');
    const table = el('table', 'compare-table');
    const top = el('tr');
    top.appendChild(el('th', '', '项目'));
    models.forEach(function (item) {
      const th = el('th');
      th.scope = 'col';
      const link = el('a', '', item.name);
      link.href = '#exhibit/' + item.id;
      const photo = writeImage(el('img'), item.image, '', true);
      link.insertBefore(photo, link.firstChild);
      th.appendChild(link);
      th.appendChild(compareButton(item.id, 'line-button', false));
      top.appendChild(th);
    });
    const header = el('thead');
    header.appendChild(top);
    table.appendChild(header);
    sections.forEach(function (group) {
      const body = el('tbody');
      const divider = el('tr', 'compare-divider');
      const label = el('th', '', group[0]);
      label.colSpan = models.length + 1;
      divider.appendChild(label);
      body.appendChild(divider);
      group[1].forEach(function (pair) {
        const row = el('tr');
        const titleCell = el('th', '', pair[0]);
        titleCell.scope = 'row';
        row.appendChild(titleCell);
        const values = models.map(function (item) { return getValue(item, pair[1]); });
        if (values.every(function (value) { return !value; })) return;
        if (new Set(values.filter(Boolean)).size > 1) row.className = 'compare-difference';
        values.forEach(function (value) { row.appendChild(el('td', value ? '' : 'spec-unknown', value || '待补资料')); });
        body.appendChild(row);
      });
      table.appendChild(body);
    });
    scroller.appendChild(table);
    panel.appendChild(scroller);
  }

  function sampleFeature(items, count) {
    const choices = items.slice();
    for (let i = 0; i < Math.min(choices.length, count); i += 1) {
      const other = i + Math.floor(Math.random() * (choices.length - i));
      const first = choices[i];
      choices[i] = choices[other];
      choices[other] = first;
    }
    return choices.slice(0, count);
  }

  function queueFeature() {
    window.clearTimeout(featureTimer);
    if (view !== 'home' || featureEntries.length < 2 || !featurePlaying || featureHovered || document.hidden) return;
    if (document.activeElement === featureVisual || document.activeElement === byId('feature-link')) return;
    featureTimer = window.setTimeout(function () { moveFeature(1, false); }, 7000);
  }

  function paintFeaturePlay() {
    const action = featurePlaying ? '暂停轮播' : '播放轮播';
    featurePlay.classList.toggle('is-playing', featurePlaying);
    featurePlay.title = action;
    featurePlay.setAttribute('aria-label', action);
    queueFeature();
  }

  function moveFeature(offset, announce) {
    featureIndex = (featureIndex + offset + featureEntries.length) % featureEntries.length;
    const item = featureEntries[featureIndex];
    const target = '#exhibit/' + item.id;
    const fields = item.kind === 'camera'
      ? [item.formats[0], item.frame, getValue(item, 'year')]
      : [item.formats.join(' / '), 'ISO ' + item.iso, item.process];
    byId('feature-title').textContent = item.name;
    byId('feature-spec').textContent = fields.filter(Boolean).join('  /  ');
    byId('feature-link').href = target;
    featureVisual.href = target;
    featureVisual.setAttribute('aria-label', '查看 ' + item.name + ' 档案');
    feature.setAttribute('data-kind', item.kind);
    featureImage = writeImage(featureImage, item.image, '', false);
    byId('feature-index').textContent = (featureIndex + 1) + ' / ' + featureEntries.length;
    Array.from(featureStrip.children).forEach(function (button, index) {
      button.setAttribute('aria-pressed', String(index === featureIndex));
    });
    if (announce) byId('feature-announcement').textContent = item.name;
    queueFeature();
  }

  function showHome() {
    window.scrollTo(0, 0);
    if (featureEntries.length) {
      queueFeature();
      return;
    }
    featureEntries = sampleFeature(sampleFeature(catalog.cameras, 4).concat(sampleFeature(catalog.films, 2)), 6);
    byId('home-camera-count').textContent = catalog.cameras.length + ' 台';
    byId('home-film-count').textContent = catalog.films.length + ' 款';
    ['camera-leica-m3', 'camera-nikon-f3', 'camera-hasselblad-500cm', 'camera-pentax-17'].forEach(function (id) {
      const item = entries.get(id);
      if (item) byId('classics-grid').appendChild(makeCard(item, '', false));
    });
    byId('home-classics').hidden = byId('classics-grid').childElementCount === 0;
    if (!featureEntries.length) return;
    featureEntries.forEach(function (item, index) {
      const action = el('button', 'feature-thumb');
      action.type = 'button';
      action.title = item.name;
      action.setAttribute('aria-label', '展示 ' + item.name);
      action.setAttribute('data-kind', item.kind);
      const image = writeImage(el('img'), item.image, '', true);
      action.appendChild(image);
      action.addEventListener('click', function () { moveFeature(index - featureIndex, true); });
      featureStrip.appendChild(action);
    });
    moveFeature(0, false);
    byId('feature-controls').hidden = featureEntries.length < 2;
    paintFeaturePlay();
  }

  featureImage.addEventListener('load', function () {
    if (typeof featureImage.animate === 'function' && !reduceMotion && view === 'home') {
      featureImage.animate([{opacity: .55, transform: 'translateY(5px)'}, {opacity: 1, transform: 'translateY(0)'}], 190);
    }
  });
  byId('feature-prev').addEventListener('click', function () { moveFeature(-1, true); });
  byId('feature-next').addEventListener('click', function () { moveFeature(1, true); });
  featurePlay.addEventListener('click', function () {
    featurePlaying = !featurePlaying;
    paintFeaturePlay();
  });
  featureVisual.addEventListener('pointerenter', function (event) {
    if (event.pointerType === 'mouse') {
      featureHovered = true;
      queueFeature();
    }
  });
  featureVisual.addEventListener('pointerleave', function () {
    featureHovered = false;
    queueFeature();
  });
  feature.addEventListener('focusin', queueFeature);
  feature.addEventListener('focusout', function () { window.setTimeout(queueFeature, 0); });
  document.addEventListener('visibilitychange', queueFeature);
  featureVisual.addEventListener('touchstart', function (event) {
    const touch = event.changedTouches[0];
    touchStart = {x: touch.clientX, y: touch.clientY};
  }, {passive: true});
  featureVisual.addEventListener('touchend', function (event) {
    if (!touchStart || featureEntries.length < 2) return;
    const touch = event.changedTouches[0];
    const dx = touch.clientX - touchStart.x;
    const dy = touch.clientY - touchStart.y;
    touchStart = null;
    if (Math.abs(dx) >= 45 && Math.abs(dx) > Math.abs(dy)) {
      event.preventDefault();
      moveFeature(dx < 0 ? 1 : -1, true);
    }
  });
  featureVisual.addEventListener('touchcancel', function () { touchStart = null; });

  function route(initial) {
    window.clearTimeout(searchTimer);
    const routeHash = window.location.hash;
    const hash = routeHash === '#tour' ? '#cameras' : routeHash || '#home';
    const previous = view;
    const oldHall = hall;
    const exhibitId = hash.indexOf('#exhibit/') === 0 ? hash.slice(9) : '';
    const entry = entries.get(exhibitId);
    if (view === 'browse' && !initial) {
      states[hall].scroll = window.pageYOffset;
      lastBrowseLink = exhibitId;
    }
    if (exhibitId) {
      if (view !== 'exhibit') returnRoute = lastHash || (entry && entry.kind === 'film' ? '#films' : '#cameras');
      if (entry) hall = entry.kind === 'film' ? 'films' : 'cameras';
      view = 'exhibit';
    } else if (hash === '#home') {
      view = 'home';
    } else if (hash === '#compare') {
      if (previous !== 'compare' && (previous !== 'exhibit' || returnRoute !== '#compare')) compareReturn = lastHash || '#cameras';
      view = 'compare';
    } else {
      hall = hash === '#films' ? 'films' : 'cameras';
      view = 'browse';
    }
    if (previous === 'home' && view !== 'home') {
      window.clearTimeout(featureTimer);
      featureHovered = false;
    }
    lastHash = hash;
    graphicViews.forEach(function (name) { byId(name).hidden = view !== name; });

    const compareActive = view === 'compare' || (view === 'exhibit' && returnRoute === '#compare');
    document.querySelectorAll('[data-hall]').forEach(function (link) {
      const active = !compareActive && (view === 'browse' || view === 'exhibit') && link.getAttribute('data-hall') === hall;
      if (active) link.setAttribute('aria-current', 'true');
      else link.removeAttribute('aria-current');
    });

    if (view === 'home') byId('home-nav').setAttribute('aria-current', 'true');
    else byId('home-nav').removeAttribute('aria-current');
    if (compareActive) byId('header-compare').setAttribute('aria-current', 'true');
    else byId('header-compare').removeAttribute('aria-current');

    if (view === 'home') showHome();
    else if (view === 'exhibit') showExhibit(entry);
    else if (view === 'compare') {
      showCompare();
      window.scrollTo(0, 0);
    } else {
      byId('collection-title').textContent = hall === 'cameras' ? '胶片相机' : '胶卷';
      byId('collection-totals').textContent = hall === 'cameras' ? catalog.cameras.length + ' 台相机' : catalog.films.length + ' 款胶卷';
      fillFilters();
      renderGrid(false);
      if (previous === 'exhibit' && oldHall === hall && hash !== '#home' && hash) {
        const card = Array.from(grid.children).find(function (item) { return item.getAttribute('data-id') === lastBrowseLink; });
        if (card) card.querySelector('a').focus({ preventScroll: true });
        window.scrollTo(0, states[hall].scroll);
      } else window.scrollTo(0, 0);
    }
    paintCompareDock();
  }

  byId('query').addEventListener('input', function (event) {
    states[hall].query = event.currentTarget.value;
    window.clearTimeout(searchTimer);
    searchTimer = window.setTimeout(function () { states[hall].limit = pageSize; renderGrid(false); }, 75);
  });
  ['brand', 'type', 'sort'].forEach(function (id) {
    byId(id).addEventListener('change', function (event) {
      window.clearTimeout(searchTimer);
      states[hall][id] = event.currentTarget.value;
      states[hall].limit = pageSize;
      renderGrid(false);
    });
  });
  byId('reset').addEventListener('click', function () {
    states[hall] = { query: '', format: '', brand: '', type: '', sort: '', limit: pageSize, scroll: 0 };
    fillFilters();
    renderGrid(false);
    byId('query').focus();
  });
  byId('more').addEventListener('click', function () { states[hall].limit += pageSize; renderGrid(true); });
  window.addEventListener('hashchange', function () { route(false); });
  document.querySelectorAll('.top-nav a').forEach(function (link) {
    link.addEventListener('click', function (event) {
      if (link.hash !== (window.location.hash || '#home')) return;
      event.preventDefault();
      window.scrollTo(0, 0);
    });
  });
  document.addEventListener('keydown', function (event) {
    if (event.key === 'Escape' && view === 'exhibit') window.location.hash = returnRoute;
  });

  const miniTool = window.xhs && window.xhs.miniTool;
  if (miniTool && typeof miniTool.getWindowInfo === 'function') {
    Promise.resolve().then(function () { return miniTool.getWindowInfo(); }).then(function (info) {
      const buttons = info.menuButtons || {};
      const visible = function (rect) { return rect && rect.width > 0 && rect.height > 0; };
      const overlays = visible(buttons.capsule) ? [buttons.capsule] : [buttons.back, buttons.me, buttons.share].filter(visible);
      const safe = info.safeArea && Number(info.safeArea.top) || 0;
      const top = overlays.reduce(function (value, item) { return Math.max(value, Number(item.bottom) || 0); }, safe);
      if (top > 0) document.documentElement.style.setProperty('--content-top', (top + 8) + 'px');
      const safeBottom = info.safeArea && Number(info.safeArea.bottom);
      const bottom = Number(info.windowHeight) - safeBottom;
      if (safeBottom > safe && bottom > 0) document.documentElement.style.setProperty('--container-safe-bottom', bottom + 'px');
    }).catch(function () { /* CSS uses the available safe-area values. */ });
  }

  const themeToggle = byId('theme-toggle');
  const themeRoot = document.documentElement;
  const themeColor = document.querySelector('meta[name="theme-color"]');
  themeToggle.addEventListener('click', function () {
    const dark = themeRoot.getAttribute('data-theme') !== 'dark';
    const label = dark ? '切换浅色主题' : '切换深色主题';
    if (dark) themeRoot.setAttribute('data-theme', 'dark');
    else themeRoot.removeAttribute('data-theme');
    themeToggle.title = label;
    themeToggle.setAttribute('aria-label', label);
    themeColor.content = window.getComputedStyle(themeRoot).getPropertyValue('--base').trim();
  });
  themeToggle.hidden = false;

  byId('filters').hidden = false;
  route(true);
}());
