/* ============================================================================
 * editor-ui.js — UI ของเอดิเตอร์ (ใช้ใน editor.html ที่สร้างโดย build-editor.mjs)
 * ภาษาไทยอย่างเดียว · ไม่มีลิงก์ภายนอก · วาด viewport ด้วย canvas 2D
 * ==========================================================================*/
'use strict';
(function () {
  const doc = new SceneDocument({ name: 'แคนยอนชั่วโมงทอง' });
  const bus = new AudioBus({ seed: 4242 });
  const phys = new PhysicsWorld({ terrain: () => 0, gravity: -20 });
  let audioCtx = null, out = null;
  const $ = (id) => document.getElementById(id);
  const view = $('view'), ctx = view.getContext('2d');
  const SCALE = 6;                       // พิกเซลต่อ 1 หน่วยโลก
  let drag = null, status = 'พร้อมทำงาน';

  const seed = () => {
    doc.create('หน้าผา', { x: -14, z: -8, sx: 5, sy: 7, sz: 4, color: '#a8643a', kind: 'cliff' });
    doc.create('โดรน', { x: 9, z: -5, sx: 1.4, sy: 1, sz: 1.4, color: '#c94b3a', kind: 'drone' });
    doc.create('ปืนไรเฟิล', { x: 2, z: 10, sx: 2, sy: 0.6, sz: 0.7, color: '#8a8f96', kind: 'rifle' });
    doc.create('แผ่นหิน', { x: -3, z: 3, sx: 2, sy: 0.4, sz: 2, color: '#b9a482', kind: 'sett' });
    doc.undoStack.length = 0; doc.redoStack.length = 0;
  };
  seed();

  const toScreen = (x, z) => [view.width / 2 + x * SCALE, view.height / 2 + z * SCALE];
  const toWorld = (px, py) => [(px - view.width / 2) / SCALE, (py - view.height / 2) / SCALE];

  function drawView() {
    ctx.fillStyle = '#171b1a'; ctx.fillRect(0, 0, view.width, view.height);
    ctx.strokeStyle = 'rgba(226,204,152,0.10)'; ctx.lineWidth = 1;
    for (let i = -70; i <= 70; i += 5) {
      const [gx] = toScreen(i, 0), [, gy] = toScreen(0, i);
      ctx.beginPath(); ctx.moveTo(gx, 0); ctx.lineTo(gx, view.height); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, gy); ctx.lineTo(view.width, gy); ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(226,204,152,0.35)';
    ctx.beginPath(); ctx.moveTo(view.width / 2, 0); ctx.lineTo(view.width / 2, view.height);
    ctx.moveTo(0, view.height / 2); ctx.lineTo(view.width, view.height / 2); ctx.stroke();
    for (const e of doc.entities.values()) {
      const [sx, sy] = toScreen(e.x, e.z);
      const w = Math.max(6, Math.abs(e.sx) * SCALE), h = Math.max(6, Math.abs(e.sz) * SCALE);
      ctx.fillStyle = e.color; ctx.globalAlpha = doc.selection.includes(e.id) ? 0.95 : 0.72;
      ctx.fillRect(sx - w / 2, sy - h / 2, w, h);
      ctx.globalAlpha = 1;
      ctx.strokeStyle = doc.selection.includes(e.id) ? '#ffe4a6' : 'rgba(240,225,190,0.35)';
      ctx.lineWidth = doc.selection.includes(e.id) ? 3 : 1;
      ctx.strokeRect(sx - w / 2, sy - h / 2, w, h);
      ctx.fillStyle = '#f3e7ca'; ctx.font = '13px serif'; ctx.textAlign = 'center';
      ctx.fillText(e.name, sx, sy - h / 2 - 6);
    }
    ctx.fillStyle = '#e4c07a'; ctx.font = '14px serif'; ctx.textAlign = 'left';
    ctx.fillText('มุมมองบนลงล่าง · คลิกเลือก · ลากเพื่อย้าย', 14, 24);
  }

  function renderList() {
    const box = $('list'); box.innerHTML = '';
    for (const e of doc.entities.values()) {
      const b = document.createElement('button');
      b.className = 'item' + (doc.selection.includes(e.id) ? ' on' : '');
      b.textContent = e.name + ' · ' + e.id;
      b.onclick = () => { doc.select([e.id]); renderAll(); play('pickup'); };
      box.appendChild(b);
    }
    for (const k of ['x', 'y', 'z', 'sx', 'sy', 'sz']) {
      const el = $('f' + k), ent = doc.entities.get(doc.selection[0]);
      el.value = ent ? ent[k] : 0; el.disabled = !ent;
    }
    $('status').textContent = status + ' · วัตถุ ' + doc.entities.size +
      ' · ย้อนกลับได้ ' + doc.undoStack.length + ' · ทำซ้ำได้ ' + doc.redoStack.length +
      ' · ฟิสิกส์ ' + phys.bodies.size + ' วัตถุ · เอนจิน v1.1.0';
    $('json').value = JSON.stringify(doc.toJSON(), null, 1);
    drawView();
  }
  const renderAll = () => renderList();

  function play(name) {
    try {
      if (!audioCtx && (window.AudioContext || window.webkitAudioContext))
        audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      if (!out) out = new WebAudioOutput(bus, audioCtx);
      out.play(name);
    } catch (e) { bus.play(name); }
    status = 'เล่นเสียง: ' + name;
  }

  $('add').onclick = () => { doc.create('วัตถุใหม่', { x: 0, z: 0, sx: 2, sy: 2, sz: 2 }); play('sword'); renderAll(); };
  $('dup').onclick = () => { const id = doc.selection[0]; if (id) { doc.duplicate(id); play('pickup'); } renderAll(); };
  $('del').onclick = () => { const id = doc.selection[0]; if (id) { doc.remove(id); play('hit'); } renderAll(); };
  $('undo').onclick = () => { doc.undo(); status = 'ย้อนกลับ'; renderAll(); };
  $('redo').onclick = () => { doc.redo(); status = 'ทำซ้ำ'; renderAll(); };
  $('sfx').onclick = () => { play('skill'); renderAll(); };
  $('phys').onclick = () => {
    for (const e of doc.entities.values()) phys.add({ x: e.x * 0.4, y: 6 + e.y, z: e.z * 0.4, r: 0.6 });
    for (let i = 0; i < 120; i++) phys.step(1 / 60);
    status = 'จำลองฟิสิกส์ 120 เฟรม · การชน ' + phys.contacts;
    renderAll();
  };
  $('export').onclick = () => { $('json').value = JSON.stringify(doc.toJSON(), null, 1); status = 'ส่งออกฉากแล้ว'; renderAll(); };
  $('import').onclick = () => {
    try {
      const j = JSON.parse($('json').value);
      const d = SceneDocument.fromJSON(j);
      doc.entities = d.entities; doc.nextId = d.nextId; doc.name = d.name;
      doc.selection = []; doc.undoStack.length = 0; doc.redoStack.length = 0;
      status = 'นำเข้าฉากสำเร็จ';
    } catch (e) { status = 'นำเข้าไม่สำเร็จ: รูปแบบไม่ถูกต้อง'; }
    renderAll();
  };
  for (const k of ['x', 'y', 'z', 'sx', 'sy', 'sz']) {
    $('f' + k).onchange = (ev) => {
      const id = doc.selection[0]; if (!id) return;
      doc.setTransform(id, { [k]: Number(ev.target.value) || 0 });
      status = 'แก้' + k; renderAll();
    };
  }
  view.addEventListener('pointerdown', (ev) => {
    const r = view.getBoundingClientRect();
    const px = (ev.clientX - r.left) * (view.width / r.width), py = (ev.clientY - r.top) * (view.height / r.height);
    const [wx, wz] = toWorld(px, py);
    const hit = doc.pick(wx, 60, wz, 0, -1, 0, 200);
    if (hit) { doc.select([hit.id]); drag = { id: hit.id, x: wx, z: wz, ox: hit.x, oz: hit.z, patch: {} }; play('step'); }
    else { doc.select([]); drag = null; }
    renderAll();
  });
  view.addEventListener('pointermove', (ev) => {
    if (!drag) return;
    const r = view.getBoundingClientRect();
    const px = (ev.clientX - r.left) * (view.width / r.width), py = (ev.clientY - r.top) * (view.height / r.height);
    const [wx, wz] = toWorld(px, py), e = doc.entities.get(drag.id);
    if (!e) return;
    drag.patch = { x: Math.round((wx - drag.x + drag.ox) * 10) / 10, z: Math.round((wz - drag.z + drag.oz) * 10) / 10 };
    e.x = drag.patch.x; e.z = drag.patch.z;   // พรีวิวชั่วคราว
    drawView();
  });
  view.addEventListener('pointerup', () => {
    if (drag && Object.keys(drag.patch).length) {
      const e = doc.entities.get(drag.id), p = drag.patch;
      e.x = drag.ox; e.z = drag.oz;   // คืนค่าก่อน แล้วใส่เป็นคำสั่งเดียวใน undo stack
      doc.setTransform(drag.id, p);
      status = 'ย้ายวัตถุ';
    }
    drag = null; renderAll();
  });
  doc.onChange(() => { /* renderList ถูกเรียกจากทุกปุ่มแล้ว */ });
  renderAll();
})();
