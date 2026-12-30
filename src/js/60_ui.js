/* ============================================================================
 * 60_ui.js — icons (inline SVG paths), i18n, HUD, panels, maps, dialogue.
 * All visuals are code-generated: no images, no icon fonts, no emoji.
 * ==========================================================================*/
'use strict';

// Each icon is a hand-written SVG path set on a 24x24 grid.
const ICON_PATHS = {
  sword: '<path d="M12 2 L14 5 L13.4 15 L12 18 L10.6 15 L10 5 Z"/><path d="M8 15 H16 M12 18 V22 M10 22 H14"/>',
  wave: '<path d="M2 15 C6 7 10 21 14 11 C16 6 18 9 22 5"/><path d="M2 19 C6 13 10 23 14 16 C17 11 19 13 22 10"/>',
  dash: '<path d="M3 18 L13 8 M9 6 H20 V17"/><path d="M2 21 H8 M4 3 H10 M2 8 H7"/>',
  palm: '<circle cx="12" cy="12" r="3"/><path d="M12 2 V6 M12 18 V22 M2 12 H6 M18 12 H22 M5 5 L8 8 M16 16 L19 19 M19 5 L16 8 M8 16 L5 19"/>',
  heal: '<path d="M12 21 C5 16 3 11 6 7 C9 3 12 6 12 8 C12 6 15 3 18 7 C21 11 19 16 12 21 Z"/><path d="M12 10 V16 M9 13 H15"/>',
  herb: '<path d="M12 21 V9"/><path d="M12 13 C6 13 4 9 5 5 C9 5 12 8 12 13 Z"/><path d="M12 11 C12 6 15 3 20 4 C20 9 17 11 12 11 Z"/>',
  pill: '<rect x="3" y="9" width="18" height="7" rx="3.5"/><path d="M12 9 V16 M12 9 H16.5 A3.5 3.5 0 0 1 16.5 16 H12"/>',
  coin: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="6"/><rect x="10" y="10" width="4" height="4"/>',
  scroll: '<path d="M6 3 H17 A2 2 0 0 1 19 5 V19 A2 2 0 0 1 17 21 H6 A2 2 0 0 1 4 19 V5 A2 2 0 0 1 6 3 Z"/><path d="M8 8 H15 M8 12 H15 M8 16 H13"/>',
  gem: '<path d="M7 3 H17 L22 9 L12 22 L2 9 Z"/><path d="M2 9 H22 M7 3 L9 9 L12 22 L15 9 L17 3"/>',
  bag: '<path d="M4 8 H20 L18 21 H6 Z"/><path d="M8 8 V5 A4 4 0 0 1 16 5 V8 M4 12 H20"/>',
  skills: '<path d="M12 2 L15 8 L22 9 L17 14 L18 21 L12 18 L6 21 L7 14 L2 9 L9 8 Z"/>',
  quest: '<path d="M5 3 H16 L20 7 V21 H5 Z"/><path d="M9 9 H16 M9 13 H16 M9 17 H13"/><path d="M16 3 V7 H20"/>',
  map: '<path d="M3 5 L9 3 L15 5 L21 3 V19 L15 21 L9 19 L3 21 Z"/><path d="M9 3 V19 M15 5 V21"/>',
  opts: '<circle cx="12" cy="12" r="3"/><path d="M12 2 V5 M12 19 V22 M2 12 H5 M19 12 H22 M5 5 L7 7 M17 17 L19 19 M19 5 L17 7 M7 17 L5 19"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9 A2.5 2.5 0 1 1 12 12 V14 M12 17 V17.5"/>',
  shop: '<path d="M3 8 H21 L19 21 H5 Z"/><path d="M3 8 L5 3 H19 L21 8 M9 12 V16 M15 12 V16"/>',
  close: '<path d="M5 5 L19 19 M19 5 L5 19"/>',
  pause: '<path d="M8 4 V20 M16 4 V20"/>',
  play: '<path d="M7 4 L20 12 L7 20 Z"/>',
  heart: '<path d="M12 21 C5 16 3 11 6 7 C9 3 12 6 12 8 C12 6 15 3 18 7 C21 11 19 16 12 21 Z"/>',
  qi: '<path d="M12 2 C16 7 19 10 19 14 A7 7 0 0 1 5 14 C5 10 8 7 12 2 Z"/><path d="M9 15 A3 3 0 0 0 12 18"/>',
  bolt: '<path d="M13 2 L5 13 H11 L9 22 L19 9 H13 Z"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2 V5 M12 19 V22 M2 12 H5 M19 12 H22 M5 5 L7 7 M17 17 L19 19 M19 5 L17 7 M7 17 L5 19"/>',
  moon: '<path d="M20 14 A8 8 0 0 1 10 4 A8 8 0 1 0 20 14 Z"/>',
  rain: '<path d="M6 14 A4 4 0 0 1 7 6 A6 6 0 0 1 18 8 A3.5 3.5 0 0 1 18 15 Z"/><path d="M8 18 L7 21 M12 18 L11 21 M16 18 L15 21"/>',
  snow: '<path d="M12 2 V22 M3 7 L21 17 M21 7 L3 17"/><path d="M9 5 L12 2 L15 5 M9 19 L12 22 L15 19"/>',
  marker: '<path d="M12 2 C7 2 4 6 4 10 C4 16 12 22 12 22 C12 22 20 16 20 10 C20 6 17 2 12 2 Z"/><circle cx="12" cy="10" r="3"/>',
  village: '<path d="M3 11 L12 4 L21 11 M5 10 V20 H19 V20 V10"/><path d="M10 20 V14 H14 V20"/>',
  camp: '<path d="M12 3 L21 20 H3 Z"/><path d="M12 3 V20 M7 14 H17"/>',
  shrine: '<path d="M3 9 H21 M5 9 V20 H19 V9 M12 3 L21 7 H3 Z"/><path d="M9 20 V13 H15 V20"/>',
  lake: '<path d="M2 14 C5 11 8 17 12 14 C16 11 19 17 22 14"/><path d="M2 19 C5 16 8 22 12 19 C16 16 19 22 22 19"/>',
  bamboo: '<path d="M8 22 V4 M16 22 V8"/><path d="M8 8 H5 M8 14 H4 M16 12 H20 M16 17 H13"/>',
  falls: '<path d="M4 3 H20 L18 12 H6 Z"/><path d="M8 12 V21 M12 12 V21 M16 12 V21"/>',
  chevron: '<path d="M8 5 L15 12 L8 19"/>',
  check: '<path d="M4 13 L9 18 L20 6"/>',
  lock: '<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10 V7 A4 4 0 0 1 16 7 V10"/>',
  arrow: '<path d="M4 12 H20 M14 6 L20 12 L14 18"/>',
  save: '<path d="M4 3 H17 L20 6 V21 H4 Z"/><path d="M8 3 V9 H16 V3 M8 21 V14 H16 V21"/>',
  load: '<path d="M4 3 H20 V21 H4 Z"/><path d="M12 7 V15 M8 12 L12 16 L16 12"/>',
};

function svgIcon(name, size = 20, cls = '') {
  const p = ICON_PATHS[name] || ICON_PATHS.help;
  return `<svg class="ic ${cls}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
}

const I18N = {
  zh: {
    title: '侠', subtitle: '开放世界 · 武侠', start: '踏入江湖', continue: '继续旅程',
    hp: '气血', qi: '真气', sta: '气力', level: '境界', coin: '银两',
    interact: '交谈 / 开启', attack: '攻击', dodge: '闪身', jump: '轻跃', sprint: '疾行',
    inventory: '行囊', skills: '武学', quests: '任务', map: '山河图', opts: '设置', help: '指引', shop: '商行',
    resume: '继续', save: '存档', load: '读档', title2: '返回标题', quit: '关闭',
    death: '气绝', respawn: '重生', dialogueHint: '空格 / 点击继续',
    quality: '画质', volume: '音量', music: '乐曲', lang: '语言',
    time: '时辰', weather: '天候', clear: '晴', rain: '雨', snow: '雪',
    hint: 'WASD 移动 · 鼠标视角 · 左键出招 · 空格轻跃 · Shift 疾行 · Ctrl 闪身 · E 交互 · 1-4 武学 · Tab 行囊',
    questTracker: '当前任务', noQuest: '暂无任务', ready: '可复命',
    buy: '购买', use: '使用', equip: '装备', equipped: '已装备',
    camp: '黑风寨', village: '青溪村', shrine: '云顶寺',
  },
  en: {
    title: 'WUXIA', subtitle: 'An Open-World Martial Odyssey', start: 'Enter the Jianghu', continue: 'Continue',
    hp: 'Health', qi: 'Qi', sta: 'Stamina', level: 'Realm', coin: 'Silver',
    interact: 'Talk / Open', attack: 'Attack', dodge: 'Dodge', jump: 'Jump', sprint: 'Sprint',
    inventory: 'Inventory', skills: 'Skills', quests: 'Quests', map: 'Map', opts: 'Settings', help: 'Guide', shop: 'Shop',
    resume: 'Resume', save: 'Save', load: 'Load', title2: 'Title', quit: 'Close',
    death: 'Fallen', respawn: 'Respawn', dialogueHint: 'Space / click to continue',
    quality: 'Quality', volume: 'Volume', music: 'Music', lang: 'Language',
    time: 'Hour', weather: 'Weather', clear: 'Clear', rain: 'Rain', snow: 'Snow',
    hint: 'WASD move · Mouse look · LMB attack · Space jump · Shift sprint · Ctrl dodge · E interact · 1-4 skills · Tab inventory',
    questTracker: 'Active Quests', noQuest: 'No active quests', ready: 'Turn in',
    buy: 'Buy', use: 'Use', equip: 'Equip', equipped: 'Equipped',
    camp: 'Blackwind Camp', village: 'Qingxi', shrine: 'Cloudtop',
  },
  th: {
    title: '侠', subtitle: 'โลกเปิด · กำลังภายใน', start: 'เข้าสู่ยุทธภพ', continue: 'เดินทางต่อ',
    hp: 'พลังชีวิต', qi: 'ชี่', sta: 'กำลัง', level: 'ขั้น', coin: 'เงิน',
    interact: 'คุย / เปิด', attack: 'โจมตี', dodge: 'หลบ', jump: 'กระโดด', sprint: 'วิ่ง',
    inventory: 'ถุงผ้า', skills: 'วิชา', quests: 'ภารกิจ', map: 'แผนที่', opts: 'ตั้งค่า', help: 'คู่มือ', shop: 'ร้านค้า',
    resume: 'เล่นต่อ', save: 'บันทึก', load: 'โหลด', title2: 'หน้าหลัก', quit: 'ปิด',
    death: 'สิ้นลม', respawn: 'ฟื้นคืน', dialogueHint: 'Space / คลิกเพื่อต่อ',
    quality: 'คุณภาพ', volume: 'เสียง', music: 'ดนตรี', lang: 'ภาษา',
    time: 'เวลา', weather: 'อากาศ', clear: 'แจ่มใส', rain: 'ฝน', snow: 'หิมะ',
    hint: 'WASD เคลื่อนที่ · เมาส์มอง · คลิกซ้ายฟัน · Space กระโดด · Shift วิ่ง · Ctrl หลบ · E คุย · 1-4 วิชา · Tab ถุงผ้า',
    questTracker: 'ภารกิจปัจจุบัน', noQuest: 'ไม่มีภารกิจ', ready: 'ส่งภารกิจ',
    buy: 'ซื้อ', use: 'ใช้', equip: 'สวม', equipped: 'สวมอยู่',
    camp: 'ค่ายลมดำ', village: 'หมู่บ้านชิงซี', shrine: 'วัดยอดเมฆ',
  },
};

const PANELS = [
  { id: 'inv', icon: 'bag', label: 'inventory', key: 'Tab' },
  { id: 'skills', icon: 'skills', label: 'skills', key: 'K' },
  { id: 'quests', icon: 'quest', label: 'quests', key: 'J' },
  { id: 'map', icon: 'map', label: 'map', key: 'M' },
  { id: 'shop', icon: 'shop', label: 'shop', key: 'O' },
  { id: 'opts', icon: 'opts', label: 'opts', key: '' },
  { id: 'help', icon: 'help', label: 'help', key: '' },
];

function el(tag, cls, html) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html !== undefined) e.innerHTML = html;
  return e;
}
function pct(v) { return (clamp01(v) * 100).toFixed(1) + '%'; }

class UI {
  constructor(game) {
    this.g = game; game.ui = this;
    this.root = document.getElementById('ui');
    this.root.innerHTML = '';
    this.curPanel = null;
    this.t = 0;
    this.mmT = 0;
    this.lang = game.state.lang || 'zh';
    this.build();
    this.updateAll();
  }
  T(k) { return (I18N[this.lang] || I18N.zh)[k] || k; }

  /* ------------------------------------------------------------ build -- */
  build() {
    const R = this.root;
    // HUD
    const hud = el('div', 'hud');
    hud.innerHTML = `
      <div class="hud-left">
        <div class="portrait"><span class="portrait-seal">侠</span></div>
        <div class="vitals">
          <div class="vital-name"><span class="pv-name">无名侠客</span><span class="pv-level">境界 1</span></div>
          <div class="bar bar-hp"><i class="fill-hp"></i><span class="bar-txt">气血</span></div>
          <div class="bar bar-qi"><i class="fill-qi"></i><span class="bar-txt">真气</span></div>
          <div class="bar bar-sta"><i class="fill-sta"></i><span class="bar-txt">气力</span></div>
        </div>
      </div>
      <div class="hud-right">
        <div class="minimap-wrap">
          <canvas class="minimap" width="220" height="220"></canvas>
          <div class="minimap-ring"></div>
          <div class="mm-n">北</div>
        </div>
        <div class="place-line"><span class="place-name">青溪村</span><span class="place-time">辰时 · 晴</span></div>
      </div>
      <div class="hud-tracker"><div class="tracker-head">当前任务</div><div class="tracker-body"></div></div>
      <div class="hud-skills"></div>
      <div class="hud-hint"></div>
      <div class="hud-prompt"></div>
      <div class="hud-coin">${svgIcon('coin', 16)}<span class="coin-n">80</span></div>
      <div class="crosshair"></div>
      <div class="toast-stack"></div>
      <div class="dmg-layer"></div>`;
    R.appendChild(hud);
    this.hud = hud;
    this.q = (s) => hud.querySelector(s);
    this.mmCanvas = this.q('.minimap');
    this.mmCtx = this.mmCanvas.getContext ? this.mmCanvas.getContext('2d') : null;

    // Skill bar
    const sb = this.q('.hud-skills');
    const keys = ['1', '2', '3', '4'];
    const sk = Object.keys(SKILLS);
    sb.innerHTML = sk.map((k, i) => `
      <div class="slot" data-skill="${k}">
        <div class="slot-ico">${svgIcon(SKILLS[k].icon, 26)}</div>
        <div class="slot-key">${keys[i]}</div>
        <div class="slot-cd"></div>
        <div class="slot-name">${SKILLS[k].name}</div>
      </div>`).join('') + `
      <div class="slot slot-atk" data-skill="attack">
        <div class="slot-ico">${svgIcon('sword', 26)}</div><div class="slot-key">LMB</div><div class="slot-name">${this.T('attack')}</div>
      </div>`;
    sb.addEventListener('click', (e) => {
      const s = e.target.closest('.slot');
      if (!s) return;
      const k = s.dataset.skill;
      if (k && k !== 'attack') this.g.useSkill(k);
    });

    // Dialogue (rice paper)
    const dia = el('div', 'dialogue');
    dia.innerHTML = `
      <div class="dia-paper">
        <div class="dia-name"></div>
        <div class="dia-text"></div>
        <div class="dia-foot"><span class="dia-hint"></span><span class="dia-dots"></span></div>
      </div>`;
    R.appendChild(dia); this.dia = dia;
    dia.addEventListener('click', () => this.g.advanceDialogue());

    // Panels
    const panel = el('div', 'panel-wrap');
    panel.innerHTML = `<div class="panel">
      <div class="panel-head"><div class="panel-title"></div><div class="panel-close">${svgIcon('close', 20)}</div></div>
      <div class="panel-tabs"></div>
      <div class="panel-body"></div>
      <div class="panel-foot"></div>
    </div>`;
    R.appendChild(panel); this.panel = panel;
    this.panelTabs = panel.querySelector('.panel-tabs');
    this.panelBody = panel.querySelector('.panel-body');
    this.panelTitle = panel.querySelector('.panel-title');
    this.panelFoot = panel.querySelector('.panel-foot');
    this.panelTabs.innerHTML = PANELS.map((p) => `<div class="ptab" data-panel="${p.id}" title="${this.T(p.label)}">${svgIcon(p.icon, 19)}<span>${this.T(p.label)}</span></div>`).join('');
    panel.querySelector('.panel-close').addEventListener('click', () => this.closePanels());
    this.panelTabs.addEventListener('click', (e) => {
      const t = e.target.closest('.ptab'); if (t) this.openPanel(t.dataset.panel);
    });
    panel.addEventListener('click', (e) => {
      if (e.target === panel) this.closePanels();
    });

    // Title / pause / death
    const title = el('div', 'screen title-screen');
    title.innerHTML = `<div class="title-inner">
      <div class="title-seal">侠</div>
      <div class="title-main">侠 · WUXIA</div>
      <div class="title-sub">开放世界武侠 · 一剑入江湖</div>
      <div class="title-menu">
        <button class="btn btn-primary" data-act="start">${this.T('start')}</button>
        <button class="btn" data-act="continue">${this.T('continue')}</button>
        <button class="btn btn-ghost" data-act="help">${this.T('help')}</button>
      </div>
      <div class="title-hint">${this.T('hint')}</div>
      <div class="title-credit">纯代码生成的山川 · 无外部素材</div>
    </div>`;
    R.appendChild(title); this.title = title;
    title.addEventListener('click', (e) => {
      const b = e.target.closest('[data-act]'); if (!b) return;
      const a = b.dataset.act;
      if (a === 'start') this.startGame(false);
      else if (a === 'continue') this.startGame(true);
      else if (a === 'help') this.openPanel('help');
    });

    const pause = el('div', 'screen pause-screen');
    pause.innerHTML = `<div class="pause-inner">
      <div class="pause-title">歇 · 息</div>
      <button class="btn btn-primary" data-act="resume">${this.T('resume')}</button>
      <button class="btn" data-act="save">${this.T('save')}</button>
      <button class="btn" data-act="load">${this.T('load')}</button>
      <button class="btn" data-act="opts">${this.T('opts')}</button>
      <button class="btn btn-ghost" data-act="title">${this.T('title2')}</button>
    </div>`;
    R.appendChild(pause); this.pause = pause;
    pause.addEventListener('click', (e) => {
      const b = e.target.closest('[data-act]'); if (!b) return;
      const a = b.dataset.act;
      if (a === 'resume') this.togglePause();
      else if (a === 'save') this.g.save();
      else if (a === 'load') { this.g.load(); this.togglePause(); }
      else if (a === 'opts') this.openPanel('opts');
      else if (a === 'title') { this.g.state.started = false; this.title.classList.add('on'); this.pause.classList.remove('on'); }
    });

    const death = el('div', 'screen death-screen');
    death.innerHTML = `<div class="death-inner"><div class="death-title">气 绝</div>
      <div class="death-sub">山河依旧，侠路未终</div>
      <button class="btn btn-primary" data-act="respawn">${this.T('respawn')}</button></div>`;
    R.appendChild(death); this.death = death;
    death.addEventListener('click', (e) => { if (e.target.closest('[data-act="respawn"]')) this.g.respawn(); });
  }

  /* ----------------------------------------------------- screen states - */
  startGame(load) {
    this.title.classList.remove('on');
    this.g.state.started = true;
    this.g.state.paused = false;
    this.g.state.dead = false;
    if (load) this.g.load();
    this.toast(load ? this.T('load') : '踏入江湖 · 青溪村', 'good');
    if (this.g.audio && this.g.audio.resume) this.g.audio.resume();
  }
  togglePause() {
    const s = this.g.state;
    if (this.curPanel) { this.closePanels(); return; }
    s.paused = !s.paused;
    this.pause.classList.toggle('on', s.paused && !this.curPanel);
    if (this.g.input && this.g.input.exitLock) { if (s.paused) this.g.input.exitLock(); }
  }
  openPanel(name) {
    const s = this.g.state;
    this.curPanel = name;
    s.curPanel = name;
    s.paused = true;
    this.pause.classList.remove('on');
    this.panel.classList.add('on');
    for (const t of this.panelTabs.children) t.classList.toggle('sel', t.dataset.panel === name);
    const p = PANELS.find((x) => x.id === name);
    this.panelTitle.textContent = p ? this.T(p.label) : name;
    this.renderPanel(name);
    if (this.g.input && this.g.input.exitLock) this.g.input.exitLock();
  }
  closePanels() {
    this.curPanel = null;
    this.g.state.curPanel = null;
    this.g.state.paused = false;
    this.panel.classList.remove('on');
    this.pause.classList.remove('on');
  }
  togglePanel(name) { if (this.curPanel === name) this.closePanels(); else this.openPanel(name); }
  showDeath() { this.death.classList.add('on'); }
  hideDeath() { this.death.classList.remove('on'); }
  showDialogue(d) {
    this.dia.classList.add('on');
    this.dia.querySelector('.dia-name').textContent = d.npc.name;
    this.dia.querySelector('.dia-text').textContent = d.lines[d.idx];
    this.dia.querySelector('.dia-hint').textContent = this.T('dialogueHint');
    this.dia.querySelector('.dia-dots').innerHTML = d.lines.map((_, i) => `<i class="${i === d.idx ? 'on' : ''}"></i>`).join('');
    this.g.state.paused = true;
  }
  hideDialogue() {
    this.dia.classList.remove('on');
    if (!this.curPanel) this.g.state.paused = false;
  }
  toast(text, kind = 'info') {
    const stack = this.q('.toast-stack');
    const t = el('div', 'toast t-' + kind, `<span class="toast-mark">${svgIcon(kind === 'good' ? 'check' : (kind === 'bad' ? 'close' : (kind === 'quest' ? 'quest' : 'chevron')), 15)}</span><span>${text}</span>`);
    stack.appendChild(t);
    setTimeout(() => { t.classList.add('out'); setTimeout(() => t.remove(), 500); }, 2900);
    while (stack.children.length > 5) stack.firstChild.remove();
  }
  updateWeather(w) { this.updateClock(); }
  updateAll() {
    this.updateTracker(); this.updateInventory(); this.updateShop(); this.updateClock();
    this.q('.pv-level').textContent = `${this.T('level')} ${this.g.player.level}`;
    this.q('.coin-n').textContent = this.g.player.coin;
  }

  /* ----------------------------------------------------------- panels -- */
  renderPanel(name) {
    const b = this.panelBody;
    b.innerHTML = '';
    this.panelFoot.innerHTML = '';
    if (name === 'inv') this.renderInv(b);
    else if (name === 'skills') this.renderSkills(b);
    else if (name === 'quests') this.renderQuests(b);
    else if (name === 'map') this.renderBigMap(b);
    else if (name === 'shop') this.renderShop(b);
    else if (name === 'opts') this.renderOpts(b);
    else if (name === 'help') this.renderHelp(b);
  }
  renderInv(b) {
    const inv = this.g.player.inventory;
    const ids = Object.keys(inv).filter((k) => inv[k] > 0);
    if (!ids.length) b.innerHTML = `<div class="empty">行囊空空如也</div>`;
    else b.innerHTML = `<div class="item-grid">` + ids.map((id) => {
      const it = ITEMS[id] || WEAPONS[id] || { name: id, desc: '', icon: 'gem' };
      return `<div class="item" data-item="${id}">
        <div class="item-ico">${svgIcon(it.icon || 'gem', 28)}</div>
        <div class="item-n">${it.name}</div><div class="item-c">×${inv[id]}</div>
        <div class="item-d">${it.desc || ('伤害 ' + (it.dmg || ''))}</div></div>`;
    }).join('') + `</div>`;
    b.onclick = (e) => {
      const it = e.target.closest('.item'); if (!it) return;
      this.g.useItem(it.dataset.item);
      this.renderInv(b); this.updateHUD();
    };
    this.panelFoot.innerHTML = `<span>${this.T('coin')} ${this.g.player.coin}</span><span>${this.g.weapon().name}</span>`;
  }
  renderSkills(b) {
    const p = this.g.player;
    b.innerHTML = `<div class="skill-grid">` + Object.entries(SKILLS).map(([k, s]) => `
      <div class="skill-card">
        <div class="skill-ico">${svgIcon(s.icon, 32)}</div>
        <div class="skill-n">${s.name}</div>
        <div class="skill-d">${s.desc}</div>
        <div class="skill-meta">真气 ${s.qi} · ${s.cd}s</div>
        <div class="skill-level">已习得</div>
      </div>`).join('') + `</div>
      <div class="section-title">兵器</div>
      <div class="weapon-row">` + Object.entries(WEAPONS).map(([k, w]) => `
        <div class="weapon ${p.weapon === k ? 'on' : ''}" data-weapon="${k}">${svgIcon('sword', 22)}<span>${w.name}</span><small>${w.dmg}</small></div>`).join('') + `</div>`;
  }
  renderQuests(b) {
    b.innerHTML = `<div class="quest-list">` + QUESTS.map((q) => {
      const st = this.g.quests[q.id];
      const cls = st.done ? 'done' : (st.active ? (st.ready ? 'ready' : 'active') : 'locked');
      return `<div class="quest-card ${cls}">
        <div class="q-ico">${svgIcon(st.done ? 'check' : 'quest', 22)}</div>
        <div class="q-main"><div class="q-name">${q.name}<small>${q.en}</small></div>
        <div class="q-desc">${q.desc}</div>
        <div class="q-prog"><i style="width:${pct(st.progress / q.target)}"></i></div>
        <div class="q-meta">${st.done ? '已完成' : (st.ready ? this.T('ready') : `${st.progress} / ${q.target}`)} · ${q.reward.coin || 0} 银 · ${q.reward.xp || 0} 修为</div>
        </div></div>`;
    }).join('') + `</div>`;
  }
  renderBigMap(b) {
    b.innerHTML = `<div class="bigmap-wrap"><canvas class="bigmap" width="720" height="720"></canvas>
      <div class="map-legend">${PLACES.map((p) => `<span>${svgIcon(p.icon, 14)} ${p.name}</span>`).join('')}</div></div>`;
    const c = b.querySelector('.bigmap');
    if (c && c.getContext) this.drawBigMap(c);
  }
  renderShop(b) {
    const ids = ['herb', 'qi_pill', 'elixir', 'jade_sword', 'wind_saber'];
    b.innerHTML = `<div class="shop-head">行商 · 赵三 <span>银两 ${this.g.player.coin}</span></div><div class="item-grid">` +
      ids.map((id) => {
        const it = ITEMS[id] || WEAPONS[id];
        return `<div class="item shop-item" data-buy="${id}">
          <div class="item-ico">${svgIcon(it.icon || 'sword', 28)}</div>
          <div class="item-n">${it.name}</div><div class="item-d">${it.desc || ('伤害 ' + it.dmg)}</div>
          <div class="item-price">${svgIcon('coin', 14)} ${it.price}</div></div>`;
      }).join('') + `</div>`;
    b.onclick = (e) => {
      const it = e.target.closest('[data-buy]'); if (!it) return;
      if (this.g.buy(it.dataset.buy)) this.renderShop(b);
    };
    this.panelFoot.innerHTML = `<span>${this.T('buy')}</span>`;
  }
  renderOpts(b) {
    const s = this.g.state;
    b.innerHTML = `
      <div class="opt-row"><label>${this.T('lang')}</label><div class="seg" data-opt="lang">
        ${['zh','en','th'].map((l) => `<button data-v="${l}" class="${s.lang === l ? 'on' : ''}">${l.toUpperCase()}</button>`).join('')}</div></div>
      <div class="opt-row"><label>${this.T('quality')}</label><div class="seg" data-opt="quality">
        ${[0,1,2].map((q) => `<button data-v="${q}" class="${s.quality === q ? 'on' : ''}">${['低','中','高'][q]}</button>`).join('')}</div></div>
      <div class="opt-row"><label>${this.T('volume')}</label><input type="range" class="rng" data-opt="volume" min="0" max="1" step="0.05" value="${s.volume}"></div>
      <div class="opt-row"><label>${this.T('music')}</label><button class="sw ${s.music ? 'on' : ''}" data-opt="music"><i></i></button></div>
      <div class="opt-row"><label>${this.T('save')}</label><button class="btn small" data-act="save">${svgIcon('save', 16)} ${this.T('save')}</button></div>
      <div class="opt-row"><label>${this.T('load')}</label><button class="btn small" data-act="load">${svgIcon('load', 16)} ${this.T('load')}</button></div>`;
    b.onclick = (e) => {
      const seg = e.target.closest('.seg button');
      if (seg) {
        const opt = seg.parentElement.dataset.opt;
        let v = seg.dataset.v;
        if (opt === 'quality') v = +v;
        s[opt] = v;
        if (opt === 'lang') { this.lang = v; this.rebuildLabels(); }
        if (opt === 'quality' && this.g.input && this.g.input.onQuality) this.g.input.onQuality(v);
        for (const x of seg.parentElement.children) x.classList.toggle('on', x === seg);
        return;
      }
      const sw = e.target.closest('.sw');
      if (sw) { s.music = !s.music; sw.classList.toggle('on', s.music); if (this.g.audio) this.g.audio.setMusic(s.music); return; }
      const btn = e.target.closest('[data-act]');
      if (btn) { if (btn.dataset.act === 'save') this.g.save(); else { this.g.load(); this.closePanels(); } }
    };
    b.oninput = (e) => {
      if (e.target.dataset.opt === 'volume') { s.volume = +e.target.value; if (this.g.audio) this.g.audio.setVolume(s.volume); }
    };
  }
  renderHelp(b) {
    const rows = [
      ['W A S D', '移动 / 行走'], ['鼠标', '环视 / 视角'], ['左键 / F', '出招（三连击）'],
      ['右键', '重击'], ['空格', '轻跃（可二段）'], ['Shift', '疾行'], ['Ctrl / Alt', '闪身'],
      ['E', '交谈 / 开启宝箱'], ['1 2 3 4', '剑气 / 踏风 / 推山掌 / 吐纳'],
      ['Tab', '行囊'], ['K', '武学'], ['J', '任务'], ['M', '山河图'], ['O', '商行'],
      ['Esc', '暂停 / 关闭'], ['H', '隐藏界面'],
    ];
    b.innerHTML = `<div class="help-grid">${rows.map(([k, v]) => `<div class="help-k">${k}</div><div class="help-v">${v}</div>`).join('')}</div>
      <div class="help-note">天地山川、屋宇人物、草木云雾皆由代码即时生成，未使用任何外部图片或字体。</div>`;
  }
  rebuildLabels() {
    this.panelTabs.innerHTML = PANELS.map((p) => `<div class="ptab" data-panel="${p.id}" title="${this.T(p.label)}">${svgIcon(p.icon, 19)}<span>${this.T(p.label)}</span></div>`).join('');
    for (const t of this.panelTabs.children) t.classList.toggle('sel', t.dataset.panel === this.curPanel);
    const p = PANELS.find((x) => x.id === this.curPanel);
    if (p) this.panelTitle.textContent = this.T(p.label);
    this.q('.tracker-head').textContent = this.T('questTracker');
    this.q('.hud-hint').textContent = this.T('hint');
  }

  /* ------------------------------------------------------------ HUD ---- */
  updateHUD() {
    const p = this.g.player, s = this.g.state;
    this.q('.fill-hp').style.width = pct(p.hp / p.maxHp);
    this.q('.fill-qi').style.width = pct(p.qi / p.maxQi);
    this.q('.fill-sta').style.width = pct(p.stamina / p.maxStamina);
    this.q('.pv-level').textContent = `${this.T('level')} ${p.level}`;
    this.q('.coin-n').textContent = p.coin;
    const slots = this.q('.hud-skills').children;
    for (const sl of slots) {
      const k = sl.dataset.skill;
      if (!k || k === 'attack') continue;
      const cd = p.skillCD[k] || 0, max = SKILLS[k].cd;
      sl.classList.toggle('cooling', cd > 0);
      sl.classList.toggle('noqi', p.qi < SKILLS[k].qi);
      const cdel = sl.querySelector('.slot-cd');
      if (cdel) cdel.style.height = pct(cd / max);
    }
    // Prompt
    const pr = this.q('.hud-prompt');
    if (this.g.dialogue) pr.innerHTML = '';
    else if (this.g.nearby) {
      const n = this.g.nearby;
      const txt = n.type === 'npc' ? `E · ${n.obj.name}` : 'E · 开启宝箱';
      pr.innerHTML = `<span class="key">E</span> ${txt.replace('E · ', '')}`;
      pr.classList.add('on');
    } else { pr.innerHTML = ''; pr.classList.remove('on'); }
    this.q('.hud-hint').textContent = s.showHints ? this.T('hint') : '';
    this.updateClock();
    this.updateDamage();
    if (this.t - (this.mmLast || -1) > 0.085) { this.mmLast = this.t; this.drawMinimap(); }
  }
  updateClock() {
    const s = this.g.state;
    const h = Math.floor(s.time), m = Math.floor((s.time - h) * 60);
    const zodiac = ['子','丑','寅','卯','辰','巳','午','未','申','酉','戌','亥'][Math.floor(((h + 1) % 24) / 2)];
    const w = this.T(s.weather);
    const ico = s.weather === 'rain' ? 'rain' : (s.weather === 'snow' ? 'snow' : (s.night > 0.6 ? 'moon' : 'sun'));
    this.q('.place-time').innerHTML = `${svgIcon(ico, 14)} ${zodiac}时 ${String(h).padStart(2,'0')}:${String(m).padStart(2,'0')} · ${w}`;
    let place = '山野';
    let bd = 1e9;
    for (const pl of PLACES) {
      const d = Math.hypot(pl.x - this.g.player.pos.x, pl.z - this.g.player.pos.z);
      if (d < pl.r * 1.6 && d < bd) { bd = d; place = pl.name; }
    }
    this.q('.place-name').textContent = place;
  }
  updateTracker() {
    const b = this.q('.tracker-body');
    const list = this.g.activeQuests();
    if (!list.length) { b.innerHTML = `<div class="tracker-empty">${this.T('noQuest')}</div>`; return; }
    b.innerHTML = list.slice(0, 4).map((q) => {
      const st = this.g.quests[q.id];
      return `<div class="tr ${st.ready ? 'ready' : ''}"><div class="tr-n">${q.name}</div>
        <div class="tr-o">${q.desc} <b>${st.progress}/${q.target}</b></div>
        ${st.ready ? `<div class="tr-ready">${this.T('ready')}</div>` : ''}</div>`;
    }).join('');
    this.q('.tracker-head').textContent = this.T('questTracker');
  }
  updateInventory() { if (this.curPanel === 'inv') this.renderPanel('inv'); }
  updateShop() { if (this.curPanel === 'shop') this.renderPanel('shop'); }
  updateDamage() {
    const layer = this.q('.dmg-layer');
    const nums = this.g.damageNumbers;
    if (!nums.length) { if (layer.childNodes.length) layer.innerHTML = ''; return; }
    const cam = this.g.camera, R = this.g.R;
    let html = '';
    for (const d of nums) {
      const dx = d.x - cam.pos.x, dy = d.y - cam.pos.y, dz = d.z - cam.pos.z;
      const vp = cam.vp;
      const cw = vp[3] * dx + vp[7] * dy + vp[11] * dz + vp[15];
      if (cw <= 0) continue;
      const cx = (vp[0] * dx + vp[4] * dy + vp[8] * dz + vp[12]) / cw;
      const cy = (vp[1] * dx + vp[5] * dy + vp[9] * dz + vp[13]) / cw;
      const px = (cx * 0.5 + 0.5) * 100, py = (-cy * 0.5 + 0.5) * 100;
      if (px < -10 || px > 110 || py < -10 || py > 110) continue;
      const a = clamp01(1 - d.t / d.life);
      html += `<div class="dnum ${d.crit ? 'crit' : ''}" style="left:${px.toFixed(2)}%;top:${py.toFixed(2)}%;opacity:${a.toFixed(2)}">${d.n}${d.crit ? '<small>暴击</small>' : ''}</div>`;
    }
    layer.innerHTML = html;
  }
  update(dt) {
    this.t += dt;
    this.updateHUD();
    if (this.curPanel === 'map' && this.t % 0.4 < dt) {
      const c = this.panelBody.querySelector('.bigmap');
      if (c) this.drawBigMap(c);
    }
  }

  /* ------------------------------------------------------------ maps --- */
  // Terrain-coloured top-down minimap drawn with canvas arcs/pixels (no images).
  drawMinimap() {
    const c = this.mmCtx;
    if (!c) return;
    const W = this.mmCanvas.width, H = this.mmCanvas.height;
    const p = this.g.player.pos;
    const scale = 1.05;   // world units per pixel
    c.clearRect(0, 0, W, H);
    c.save();
    c.beginPath(); c.arc(W / 2, H / 2, W / 2 - 2, 0, TAU); c.clip();
    c.fillStyle = '#101a1c'; c.fillRect(0, 0, W, H);
    const step = 5;
    for (let y = 0; y < H; y += step) for (let x = 0; x < W; x += step) {
      const wx = p.x + (x - W / 2) * scale, wz = p.z + (y - H / 2) * scale;
      const h = terrainY(wx, wz);
      const col = biomeColor(wx, wz, h, biomeAt(wx, wz, h));
      c.fillStyle = rgb2css(shadeColor(col, 0.72), 1);
      c.fillRect(x, y, step, step);
    }
    // Roads
    c.strokeStyle = 'rgba(214,190,140,0.45)'; c.lineWidth = 2;
    for (const path of PATHS) {
      c.beginPath();
      for (let i = 0; i < path.length; i++) {
        const x = W / 2 + (path[i][0] - p.x) / scale, y = H / 2 + (path[i][1] - p.z) / scale;
        if (i === 0) c.moveTo(x, y); else c.lineTo(x, y);
      }
      c.stroke();
    }
    // Landmark dots
    for (const pl of PLACES) {
      const x = W / 2 + (pl.x - p.x) / scale, y = H / 2 + (pl.z - p.z) / scale;
      c.fillStyle = 'rgba(230,196,120,0.9)';
      c.beginPath(); c.arc(x, y, 3, 0, TAU); c.fill();
    }
    for (const e of this.g.enemies) {
      if (e.dead) continue;
      const d = Math.hypot(e.pos.x - p.x, e.pos.z - p.z) / scale;
      if (d > W / 2) continue;
      const x = W / 2 + (e.pos.x - p.x) / scale, y = H / 2 + (e.pos.z - p.z) / scale;
      c.fillStyle = e.elite ? '#e8a040' : '#d4553e';
      c.beginPath(); c.arc(x, y, e.elite ? 4 : 2.6, 0, TAU); c.fill();
    }
    for (const n of this.g.npcs) {
      const x = W / 2 + (n.pos.x - p.x) / scale, y = H / 2 + (n.pos.z - p.z) / scale;
      if (Math.hypot(x - W / 2, y - H / 2) > W / 2) continue;
      c.fillStyle = '#8fd0b0';
      c.beginPath(); c.arc(x, y, 2.4, 0, TAU); c.fill();
    }
    // Player arrow
    c.save(); c.translate(W / 2, H / 2); c.rotate(-this.g.player.yaw);
    c.fillStyle = '#f4ecd6';
    c.beginPath(); c.moveTo(0, -8); c.lineTo(5.5, 6); c.lineTo(0, 3); c.lineTo(-5.5, 6); c.closePath(); c.fill();
    c.restore();
    c.restore();
  }
  drawBigMap(c) {
    const ctx = c.getContext ? c.getContext('2d') : null;
    if (!ctx) return;
    const W = c.width, H = c.height;
    const R = TERRAIN_R;
    const S = W / (R * 2);
    ctx.fillStyle = '#0e1618'; ctx.fillRect(0, 0, W, H);
    const img = ctx.createImageData ? ctx.createImageData(W, H) : null;
    if (img) {
      for (let y = 0; y < H; y += 2) for (let x = 0; x < W; x += 2) {
        const wx = (x / S) - R, wz = (y / S) - R;
        const h = terrainY(wx, wz);
        const col = biomeColor(wx, wz, h, biomeAt(wx, wz, h));
        const c2 = shadeColor(col, 0.75 + 0.35 * clamp01(h / 80));
        const r = Math.round(clamp01(c2[0]) * 255), g = Math.round(clamp01(c2[1]) * 255), b = Math.round(clamp01(c2[2]) * 255);
        for (let dy = 0; dy < 2; dy++) for (let dx = 0; dx < 2; dx++) {
          const k = ((y + dy) * W + (x + dx)) * 4;
          if (k + 3 < img.data.length) { img.data[k] = r; img.data[k + 1] = g; img.data[k + 2] = b; img.data[k + 3] = 255; }
        }
      }
      ctx.putImageData(img, 0, 0);
    }
    const P = (x, z) => [W / 2 + x * S, H / 2 + z * S];
    ctx.strokeStyle = 'rgba(226,204,152,0.55)'; ctx.lineWidth = 2;
    for (const path of PATHS) {
      ctx.beginPath();
      for (let i = 0; i < path.length; i++) { const [x, y] = P(path[i][0], path[i][1]); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }
      ctx.stroke();
    }
    ctx.font = '13px serif';
    for (const pl of PLACES) {
      const [x, y] = P(pl.x, pl.z);
      ctx.fillStyle = 'rgba(20,24,24,0.82)';
      ctx.beginPath(); ctx.arc(x, y, 11, 0, TAU); ctx.fill();
      ctx.strokeStyle = '#e4c07a'; ctx.lineWidth = 1.5; ctx.stroke();
      ctx.fillStyle = '#f2e6c8'; ctx.textAlign = 'center';
      ctx.fillText(pl.name, x, y - 18);
    }
    const p = this.g.player.pos;
    const [px, py] = P(p.x, p.z);
    ctx.save(); ctx.translate(px, py); ctx.rotate(-p.yaw);
    ctx.fillStyle = '#fff4d6'; ctx.strokeStyle = '#20282a'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(0, -11); ctx.lineTo(7, 8); ctx.lineTo(0, 4); ctx.lineTo(-7, 8); ctx.closePath();
    ctx.fill(); ctx.stroke(); ctx.restore();
    // Chests
    ctx.fillStyle = '#d8b060';
    for (const ch of this.g.chests) { if (ch.opened) continue; const [x, y] = P(ch.x, ch.z); ctx.fillRect(x - 2, y - 2, 4, 4); }
  }
}
