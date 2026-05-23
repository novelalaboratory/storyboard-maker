// === 絵コンテメーカー: メインJS ===
// データはブラウザのlocalStorageに保存される（Web版）

(function() {
  'use strict';

  const STORAGE_PREFIX = 'storyboard_app_v3:';
  const PROJECTS_KEY = 'storyboard_app_v3_projects';
  const A4 = { w: 210, h: 297 };

  // プレビュー縮尺は画面幅に応じて動的に変える
  function getPreviewScale() {
    const container = document.querySelector('.sb-preview-container');
    if (!container) return 1.2;
    const cw = container.clientWidth - 24;
    const isLandscape = els.orientation && els.orientation.value === 'landscape';
    const baseW = isLandscape ? A4.h : A4.w;
    return Math.min(1.4, Math.max(0.8, cw / baseW));
  }

  // === Presets ===
  const PRESETS = {
    anime_tv: {
      orientation: 'portrait', cutsPerPage: '4', ratio: '16:9', timeFormat: 'sec_frame', fps: '30',
      opt: { scene: true, action: true, dialogue: true, camera: false, time: true, total: true, tvsafe: false, grid: false, pagenum: true }
    },
    anime_movie: {
      orientation: 'portrait', cutsPerPage: '4', ratio: '2.39:1', timeFormat: 'sec_frame', fps: '24',
      opt: { scene: true, action: true, dialogue: true, camera: false, time: true, total: true, tvsafe: false, grid: false, pagenum: true }
    },
    live_cm: {
      orientation: 'landscape', cutsPerPage: '4', ratio: '16:9', timeFormat: 'sec', fps: '30',
      opt: { scene: false, action: true, dialogue: true, camera: true, time: true, total: false, tvsafe: false, grid: false, pagenum: true }
    },
    vlog: {
      orientation: 'portrait', cutsPerPage: '4', ratio: '9:16', timeFormat: 'sec', fps: '30',
      opt: { scene: false, action: true, dialogue: true, camera: false, time: true, total: true, tvsafe: false, grid: false, pagenum: true }
    },
    manga: {
      orientation: 'portrait', cutsPerPage: '6', ratio: '3:4', timeFormat: 'sec', fps: '30',
      opt: { scene: false, action: true, dialogue: true, camera: false, time: false, total: false, tvsafe: false, grid: false, pagenum: true }
    },
  };

  // === State ===
  let state = {
    mode: 'digital',
    currentProject: null,
    projects: [],
  };
  let proj = null;
  let currentPreviewPage = 0;

  function newProject(name) {
    return {
      id: 'p_' + Date.now() + '_' + Math.floor(Math.random() * 1000),
      name: name || '新しい絵コンテ',
      created_at: new Date().toISOString(),
      settings: {
        preset: 'anime_tv',
        title: name || '絵コンテ',
        subtitle: '',
        orientation: 'portrait',
        cutsPerPage: '4',
        ratio: '16:9',
        timeFormat: 'sec_frame',
        fps: '30',
        opt: { scene: true, action: true, dialogue: true, camera: false, time: true, total: true, tvsafe: false, grid: false, pagenum: true },
        staff: '',
        footer: '',
      },
      cuts: [makeCut(1)],
    };
  }

  function makeCut(no) {
    return {
      id: 'c_' + Date.now() + '_' + Math.floor(Math.random() * 1000),
      scene: '',
      cutNo: no,
      image: null,
      action: '',
      dialogue: '',
      camera: '',
      seconds: 3,
      frames: 0,
      notes: '',
    };
  }

  // === DOM ===
  const els = {};
  ['preset', 'title', 'subtitle', 'orientation', 'cutsPerPage', 'ratio', 'timeFormat', 'fps',
   'staff', 'footer', 'exportPdf', 'exportXlsx', 'exportJson', 'addCut', 'preview', 'status',
   'pageInfo', 'prevPage', 'nextPage', 'projectSelect', 'newProject', 'delProject',
   'cutsList', 'printModeMsg', 'autosaveStatus'].forEach(k => {
    const id = k.replace(/([A-Z])/g, '-$1').toLowerCase();
    els[k] = document.getElementById(id);
  });
  ['Scene', 'Action', 'Dialogue', 'Camera', 'Time', 'Total', 'Tvsafe', 'Grid', 'Pagenum'].forEach(k => {
    els['opt' + k] = document.getElementById('opt-' + k.toLowerCase());
  });
  els.modeTabs = document.querySelectorAll('.sb-mode-tab');

  // === Storage（localStorage版・Web用） ===
  function loadProjects() {
    try {
      const raw = localStorage.getItem(PROJECTS_KEY);
      if (raw) state.projects = JSON.parse(raw);
    } catch (e) { console.warn('loadProjects', e); }
  }
  function saveProjects() {
    try { localStorage.setItem(PROJECTS_KEY, JSON.stringify(state.projects)); }
    catch (e) { setStatus('保存失敗: ' + e.message, 'error'); }
  }
  function loadProject(id) {
    try {
      const raw = localStorage.getItem(STORAGE_PREFIX + id);
      if (raw) { proj = JSON.parse(raw); return true; }
    } catch (e) { console.warn('loadProject', e); }
    return false;
  }

  let saveTimer = null;
  function scheduleSave() {
    if (saveTimer) clearTimeout(saveTimer);
    showAutosave('保存中...');
    saveTimer = setTimeout(() => {
      if (!proj) return;
      try {
        localStorage.setItem(STORAGE_PREFIX + proj.id, JSON.stringify(proj));
        showAutosave('自動保存済み');
      } catch (e) {
        if (e.name === 'QuotaExceededError') {
          setStatus('容量不足: 画像を減らすか、古いプロジェクトを削除してください', 'error');
        } else {
          setStatus('保存失敗: ' + e.message, 'error');
        }
        showAutosave('保存失敗', true);
      }
    }, 500);
  }

  function showAutosave(text, isError) {
    if (!els.autosaveStatus) return;
    els.autosaveStatus.textContent = text;
    els.autosaveStatus.style.color = isError ? '#c92a2a' : '#999';
  }

  function setStatus(msg, type) {
    els.status.textContent = msg;
    els.status.className = 'sb-status' + (type ? ' ' + type : '');
    if (msg && type !== 'error') {
      setTimeout(() => { if (els.status.textContent === msg) { els.status.textContent = ''; els.status.className = 'sb-status'; } }, 3000);
    }
  }

  // === Project management ===
  function renderProjectSelect() {
    els.projectSelect.innerHTML = '';
    state.projects.forEach(p => {
      const opt = document.createElement('option');
      opt.value = p.id;
      opt.textContent = p.name;
      els.projectSelect.appendChild(opt);
    });
    if (proj) els.projectSelect.value = proj.id;
  }

  function createNewProject() {
    const name = prompt('新しいプロジェクト名を入力してください:', '絵コンテ ' + new Date().toLocaleDateString('ja-JP'));
    if (!name) return;
    const np = newProject(name);
    state.projects.push({ id: np.id, name: np.name });
    proj = np;
    state.currentProject = np.id;
    saveProjects();
    scheduleSave();
    renderProjectSelect();
    syncSettingsToUI();
    render();
  }

  function deleteCurrentProject() {
    if (!proj || state.projects.length <= 1) {
      setStatus('最低1つは必要です', 'error');
      return;
    }
    if (!confirm('「' + proj.name + '」を削除しますか？\nこの操作は取り消せません。')) return;
    state.projects = state.projects.filter(p => p.id !== proj.id);
    try { localStorage.removeItem(STORAGE_PREFIX + proj.id); } catch (e) {}
    saveProjects();
    state.currentProject = state.projects[0].id;
    loadProject(state.currentProject);
    renderProjectSelect();
    syncSettingsToUI();
    render();
  }

  function switchProject(id) {
    if (!loadProject(id)) return;
    state.currentProject = id;
    currentPreviewPage = 0;
    syncSettingsToUI();
    render();
  }

  // === Settings sync ===
  function syncSettingsToUI() {
    if (!proj) return;
    const s = proj.settings;
    els.preset.value = s.preset;
    els.title.value = s.title || '';
    els.subtitle.value = s.subtitle || '';
    els.orientation.value = s.orientation;
    els.cutsPerPage.value = s.cutsPerPage;
    els.ratio.value = s.ratio;
    els.timeFormat.value = s.timeFormat;
    els.fps.value = s.fps;
    els.staff.value = s.staff || '';
    els.footer.value = s.footer || '';
    Object.keys(s.opt).forEach(k => {
      const cb = els['opt' + k.charAt(0).toUpperCase() + k.slice(1)];
      if (cb) cb.checked = s.opt[k];
    });
  }

  function syncUIToSettings() {
    if (!proj) return;
    const s = proj.settings;
    s.preset = els.preset.value;
    s.title = els.title.value;
    s.subtitle = els.subtitle.value;
    s.orientation = els.orientation.value;
    s.cutsPerPage = els.cutsPerPage.value;
    s.ratio = els.ratio.value;
    s.timeFormat = els.timeFormat.value;
    s.fps = els.fps.value;
    s.staff = els.staff.value;
    s.footer = els.footer.value;
    ['scene','action','dialogue','camera','time','total','tvsafe','grid','pagenum'].forEach(k => {
      const cb = els['opt' + k.charAt(0).toUpperCase() + k.slice(1)];
      if (cb) s.opt[k] = cb.checked;
    });
    if (s.title && proj.name !== s.title) {
      proj.name = s.title;
      const ent = state.projects.find(p => p.id === proj.id);
      if (ent) { ent.name = s.title; saveProjects(); renderProjectSelect(); }
    }
  }

  function applyPreset(name) {
    if (name === 'custom' || !PRESETS[name]) return;
    const p = PRESETS[name];
    els.orientation.value = p.orientation;
    els.cutsPerPage.value = p.cutsPerPage;
    els.ratio.value = p.ratio;
    els.timeFormat.value = p.timeFormat;
    els.fps.value = p.fps;
    Object.keys(p.opt).forEach(k => {
      const cb = els['opt' + k.charAt(0).toUpperCase() + k.slice(1)];
      if (cb) cb.checked = p.opt[k];
    });
  }

  // === Helpers ===
  function esc(s) {
    if (s === null || s === undefined) return '';
    return String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  }
  function parseRatio(s) {
    const [a, b] = s.split(':').map(Number);
    return { w: a, h: b, val: a / b };
  }
  function renumberCuts() { proj.cuts.forEach((c, i) => c.cutNo = i + 1); }
  function safeFilename(s) {
    return (s || 'storyboard').replace(/[^\w\u3040-\u309F\u30A0-\u30FF\u4E00-\u9FAF-]/g, '_');
  }
  function formatTime(totalSec, fps, format) {
    const sec = Math.floor(totalSec);
    const frames = Math.round((totalSec - sec) * fps);
    if (format === 'sec_frame') return `${sec}+${String(frames).padStart(2, '0')}`;
    return `${Math.round(totalSec * 10) / 10}秒`;
  }

  // === Cuts editor ===
  function renderCutsList() {
    els.cutsList.innerHTML = '';
    proj.cuts.forEach((cut) => {
      const card = document.createElement('div');
      card.className = 'sb-cut-card';

      // 画像
      const imgBox = document.createElement('div');
      imgBox.className = 'sb-img-box';
      const ratio = parseRatio(proj.settings.ratio);
      imgBox.style.aspectRatio = ratio.w + '/' + ratio.h;
      if (cut.image) {
        const img = document.createElement('img');
        img.src = cut.image;
        img.alt = '';
        imgBox.appendChild(img);
      } else {
        imgBox.innerHTML = '<div class="sb-img-placeholder"><i class="ti ti-photo" aria-hidden="true"></i><span>クリックで画像</span></div>';
      }
      const noLabel = document.createElement('div');
      noLabel.className = 'sb-img-no';
      noLabel.textContent = (cut.scene ? 'S' + cut.scene + '/' : '') + 'C' + cut.cutNo;
      imgBox.appendChild(noLabel);
      imgBox.addEventListener('click', () => pickImage(cut.id));
      card.appendChild(imgBox);

      // フィールド
      const fields = document.createElement('div');
      fields.className = 'sb-fields';
      const s = proj.settings;
      let html = '';
      if (s.opt.scene) {
        html += `<div class="sb-field"><label>シーン</label><input type="text" data-f="scene" value="${esc(cut.scene)}" placeholder="例: 1"></div>`;
        html += `<div class="sb-field"><label>カット</label><input type="number" data-f="cutNo" value="${cut.cutNo}" min="1"></div>`;
      }
      if (s.opt.action) html += `<div class="sb-field sb-field-full"><label>内容（ト書き）</label><input type="text" data-f="action" value="${esc(cut.action)}" placeholder="例: 主人公が振り向く"></div>`;
      if (s.opt.dialogue) html += `<div class="sb-field sb-field-full"><label>セリフ・SE</label><input type="text" data-f="dialogue" value="${esc(cut.dialogue)}" placeholder="例: 「行こうか」"></div>`;
      if (s.opt.camera) html += `<div class="sb-field sb-field-full"><label>カメラワーク</label><input type="text" data-f="camera" value="${esc(cut.camera)}" placeholder="例: ズームイン"></div>`;
      if (s.opt.time) {
        if (s.timeFormat === 'sec_frame') {
          html += `<div class="sb-field"><label>秒</label><input type="number" data-f="seconds" min="0" value="${cut.seconds}"></div>`;
          html += `<div class="sb-field"><label>F (0-${parseInt(s.fps) - 1})</label><input type="number" data-f="frames" min="0" max="${parseInt(s.fps) - 1}" value="${cut.frames}"></div>`;
        } else {
          html += `<div class="sb-field sb-field-full"><label>秒数</label><input type="number" data-f="seconds" min="0" value="${cut.seconds}"></div>`;
        }
      }
      fields.innerHTML = html;
      fields.querySelectorAll('input').forEach(inp => {
        inp.addEventListener('input', (e) => {
          const f = e.target.dataset.f;
          if (f === 'seconds' || f === 'frames' || f === 'cutNo') {
            cut[f] = parseInt(e.target.value) || 0;
          } else {
            cut[f] = e.target.value;
          }
          scheduleSave();
          renderPreview();
        });
      });
      card.appendChild(fields);

      // 操作
      const ops = document.createElement('div');
      ops.className = 'sb-cut-ops';
      ops.innerHTML = `
        <button data-act="up" title="上へ"><i class="ti ti-arrow-up" aria-hidden="true"></i></button>
        <button data-act="down" title="下へ"><i class="ti ti-arrow-down" aria-hidden="true"></i></button>
        <button data-act="dup" title="複製"><i class="ti ti-copy" aria-hidden="true"></i></button>
        <button data-act="del" title="削除" class="danger"><i class="ti ti-trash" aria-hidden="true"></i></button>
      `;
      ops.querySelectorAll('button').forEach(b => b.addEventListener('click', () => handleOp(cut.id, b.dataset.act)));
      card.appendChild(ops);

      els.cutsList.appendChild(card);
    });
  }

  function pickImage(id) {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    input.onchange = (e) => {
      const file = e.target.files[0];
      if (!file) return;
      // 画像サイズが大きすぎる場合は警告
      if (file.size > 5 * 1024 * 1024) {
        if (!confirm('この画像は5MB以上です。ブラウザ保存の容量を消費します。続行しますか？')) return;
      }
      const reader = new FileReader();
      reader.onload = (ev) => {
        const cut = proj.cuts.find(c => c.id === id);
        if (cut) {
          // リサイズして保存（最大1280px幅）
          resizeImage(ev.target.result, 1280, (resized) => {
            cut.image = resized;
            render();
            scheduleSave();
          });
        }
      };
      reader.readAsDataURL(file);
    };
    input.click();
  }

  function resizeImage(dataUrl, maxWidth, callback) {
    const img = new Image();
    img.onload = () => {
      if (img.width <= maxWidth) { callback(dataUrl); return; }
      const ratio = maxWidth / img.width;
      const canvas = document.createElement('canvas');
      canvas.width = maxWidth;
      canvas.height = Math.round(img.height * ratio);
      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      callback(canvas.toDataURL('image/jpeg', 0.85));
    };
    img.onerror = () => callback(dataUrl);
    img.src = dataUrl;
  }

  function handleOp(id, act) {
    const idx = proj.cuts.findIndex(c => c.id === id);
    if (idx === -1) return;
    if (act === 'up' && idx > 0) {
      [proj.cuts[idx-1], proj.cuts[idx]] = [proj.cuts[idx], proj.cuts[idx-1]];
    } else if (act === 'down' && idx < proj.cuts.length - 1) {
      [proj.cuts[idx], proj.cuts[idx+1]] = [proj.cuts[idx+1], proj.cuts[idx]];
    } else if (act === 'dup') {
      const copy = JSON.parse(JSON.stringify(proj.cuts[idx]));
      copy.id = 'c_' + Date.now() + '_' + Math.floor(Math.random() * 1000);
      proj.cuts.splice(idx + 1, 0, copy);
    } else if (act === 'del') {
      if (proj.cuts.length <= 1) { setStatus('最低1コマは必要です', 'error'); return; }
      proj.cuts.splice(idx, 1);
    }
    renumberCuts();
    render();
    scheduleSave();
  }

  // === Layout ===
  function computeLayout() {
    const s = proj.settings;
    const isLandscape = s.orientation === 'landscape';
    const pageW = isLandscape ? A4.h : A4.w;
    const pageH = isLandscape ? A4.w : A4.h;
    const margin = 10;
    const headerH = 14;
    const totalH = s.opt.total ? 8 : 0;
    const footerH = 6;
    const cutsPerPage = parseInt(s.cutsPerPage);
    const ratio = parseRatio(s.ratio);
    const contentW = pageW - margin * 2;
    const contentH = pageH - margin * 2 - headerH - footerH - totalH;
    const cutGap = 2;
    const cutH = (contentH - cutGap * (cutsPerPage - 1)) / cutsPerPage;

    const cNoW = s.opt.scene ? 14 : 10;
    const imgH = cutH - 2;
    let imgW = imgH * ratio.val;
    const maxImgW = contentW * 0.42;
    if (imgW > maxImgW) imgW = maxImgW;
    const tW = s.opt.time ? 18 : 0;
    const cameraW = s.opt.camera ? 24 : 0;
    const remaining = contentW - cNoW - imgW - tW - cameraW;
    const hasA = s.opt.action;
    const hasD = s.opt.dialogue;
    let aW = 0, dW = 0;
    if (hasA && hasD) { aW = remaining * 0.5; dW = remaining - aW; }
    else if (hasA) { aW = remaining; }
    else if (hasD) { dW = remaining; }

    return {
      pageW, pageH, margin, headerH, footerH, totalH,
      contentW, contentH, cutGap, cutH, cutsPerPage, isLandscape,
      ratio: ratio.val,
      cols: { cNoW, imgW, imgH, aW, dW, tW, cameraW, hasScene: s.opt.scene, hasA, hasD, hasTime: s.opt.time, hasCamera: s.opt.camera }
    };
  }

  function getTotalPages() {
    const L = computeLayout();
    return Math.max(1, Math.ceil(proj.cuts.length / L.cutsPerPage));
  }

  // === Preview ===
  function renderPreview() {
    const L = computeLayout();
    const totalPages = state.mode === 'digital' ? getTotalPages() : 1;
    if (currentPreviewPage >= totalPages) currentPreviewPage = totalPages - 1;
    if (currentPreviewPage < 0) currentPreviewPage = 0;
    els.pageInfo.textContent = `${currentPreviewPage + 1} / ${totalPages}`;

    const scale = getPreviewScale();
    els.preview.innerHTML = '';
    els.preview.style.width = (L.pageW * scale) + 'px';
    els.preview.style.height = (L.pageH * scale) + 'px';

    const mm = (v) => (v * scale) + 'px';
    const s = proj.settings;

    // ヘッダー
    const header = document.createElement('div');
    header.style.cssText = `position:absolute;left:${mm(L.margin)};top:${mm(L.margin)};width:${mm(L.contentW)};height:${mm(L.headerH)};border:1px solid #000;box-sizing:border-box;padding:2px 4px;`;
    let headerHtml = `<div style="display:flex;justify-content:space-between;align-items:baseline;gap:8px;"><div style="font-size:12px;font-weight:500;color:#000;">${esc(s.title || '絵コンテ')}</div>${s.subtitle ? `<div style="font-size:9px;color:#555;">${esc(s.subtitle)}</div>` : ''}</div>`;
    if (s.staff) headerHtml += `<div style="font-size:8px;color:#777;margin-top:2px;">${esc(s.staff)}</div>`;
    header.innerHTML = headerHtml;
    els.preview.appendChild(header);

    // コマ
    const startY = L.margin + L.headerH + 1;
    const pageCuts = state.mode === 'digital'
      ? proj.cuts.slice(currentPreviewPage * L.cutsPerPage, (currentPreviewPage + 1) * L.cutsPerPage)
      : [];
    for (let i = 0; i < L.cutsPerPage; i++) {
      const cutY = startY + i * (L.cutH + L.cutGap);
      const cut = pageCuts[i] || null;
      const cutNum = currentPreviewPage * L.cutsPerPage + i + 1;
      renderCutBlock(els.preview, mm, L, cutY, cutNum, cut);
    }

    // Total
    if (s.opt.total) {
      const totalY = startY + L.cutsPerPage * (L.cutH + L.cutGap);
      const fps = parseInt(s.fps);
      const pageSec = state.mode === 'digital' ? pageCuts.reduce((sum, c) => sum + (c ? c.seconds + c.frames / fps : 0), 0) : 0;
      const allSec = state.mode === 'digital' ? proj.cuts.reduce((sum, c) => sum + c.seconds + c.frames / fps, 0) : 0;
      const total = document.createElement('div');
      total.style.cssText = `position:absolute;left:${mm(L.margin)};top:${mm(totalY)};width:${mm(L.contentW)};height:${mm(L.totalH)};border:1px solid #000;box-sizing:border-box;padding:0 6px;display:flex;align-items:center;gap:16px;font-size:9px;`;
      if (state.mode === 'digital') {
        total.innerHTML = `<span>ページ計：${formatTime(pageSec, fps, s.timeFormat)}</span><span>累計：${formatTime(allSec, fps, s.timeFormat)}</span>`;
      } else {
        total.innerHTML = `<span>ページ計：______</span><span>累計：______</span>`;
      }
      els.preview.appendChild(total);
    }

    // フッター
    if (s.footer || s.opt.pagenum) {
      const footer = document.createElement('div');
      footer.style.cssText = `position:absolute;left:${mm(L.margin)};bottom:${mm(L.margin / 2)};width:${mm(L.contentW)};display:flex;justify-content:space-between;font-size:8px;color:#888;`;
      footer.innerHTML = `<span>${esc(s.footer || '')}</span>${s.opt.pagenum ? `<span>${currentPreviewPage + 1} / ${totalPages}</span>` : ''}`;
      els.preview.appendChild(footer);
    }
  }

  function renderCutBlock(parent, mm, L, cutY, cutNum, cut) {
    const block = document.createElement('div');
    block.style.cssText = `position:absolute;left:${mm(L.margin)};top:${mm(cutY)};width:${mm(L.contentW)};height:${mm(L.cutH)};border:1px solid #000;box-sizing:border-box;`;

    const c = L.cols;
    let x = 0;

    // カット番号
    const cNo = document.createElement('div');
    cNo.style.cssText = `position:absolute;left:${mm(x)};top:0;width:${mm(c.cNoW)};height:100%;border-right:1px solid #000;display:flex;flex-direction:column;align-items:center;justify-content:center;color:#000;`;
    if (c.hasScene) {
      const sceneVal = cut?.scene || '__';
      cNo.innerHTML = `<div style="font-size:8px;color:#666;">S</div><div style="font-size:9px;font-weight:500;">${esc(sceneVal)}</div><div style="font-size:8px;color:#666;margin-top:3px;">C</div><div style="font-size:10px;font-weight:500;">${cutNum}</div>`;
    } else {
      cNo.innerHTML = `<div style="font-size:8px;color:#666;">C</div><div style="font-size:11px;font-weight:500;">${cutNum}</div>`;
    }
    block.appendChild(cNo);
    x += c.cNoW;

    // 画面
    const imgCol = document.createElement('div');
    imgCol.style.cssText = `position:absolute;left:${mm(x)};top:0;width:${mm(c.imgW)};height:100%;border-right:1px solid #000;display:flex;align-items:center;justify-content:center;padding:1px;box-sizing:border-box;`;
    const imgBox = document.createElement('div');
    imgBox.style.cssText = `width:${mm(c.imgW - 2)};height:${mm(c.imgH - 1)};border:0.5px solid #aaa;position:relative;background:#fafafa;overflow:hidden;`;

    if (state.mode === 'digital' && cut && cut.image) {
      const img = document.createElement('img');
      img.src = cut.image;
      img.alt = '';
      img.style.cssText = 'width:100%;height:100%;object-fit:cover;display:block;';
      imgBox.appendChild(img);
    }

    if (proj.settings.opt.tvsafe) {
      const safe = document.createElement('div');
      safe.style.cssText = 'position:absolute;left:10%;top:10%;width:80%;height:80%;border:0.5px dashed #ccc;pointer-events:none;';
      imgBox.appendChild(safe);
    }
    if (proj.settings.opt.grid) {
      for (let g = 1; g < 4; g++) {
        const lv = document.createElement('div');
        lv.style.cssText = `position:absolute;left:${g*25}%;top:0;width:0.5px;height:100%;background:#e8e8e8;`;
        imgBox.appendChild(lv);
        const lh = document.createElement('div');
        lh.style.cssText = `position:absolute;left:0;top:${g*25}%;width:100%;height:0.5px;background:#e8e8e8;`;
        imgBox.appendChild(lh);
      }
    }
    imgCol.appendChild(imgBox);
    block.appendChild(imgCol);
    x += c.imgW;

    // 内容
    if (c.hasA) {
      const act = document.createElement('div');
      act.style.cssText = `position:absolute;left:${mm(x)};top:0;width:${mm(c.aW)};height:100%;border-right:1px solid #000;padding:2px 3px;box-sizing:border-box;overflow:hidden;`;
      act.innerHTML = `<div style="color:#666;font-size:7px;border-bottom:0.5px solid #ddd;padding-bottom:1px;margin-bottom:2px;">内容</div>`;
      if (state.mode === 'digital' && cut?.action) {
        const txt = document.createElement('div');
        txt.style.cssText = 'font-size:9px;color:#000;white-space:pre-wrap;word-break:break-word;';
        txt.textContent = cut.action;
        act.appendChild(txt);
      } else {
        const lines = Math.floor((L.cutH - 6) / 3.5);
        for (let l = 0; l < lines; l++) {
          const ln = document.createElement('div');
          ln.style.cssText = `border-bottom:0.3px dashed #ddd;height:${mm(3.5)};`;
          act.appendChild(ln);
        }
      }
      block.appendChild(act);
      x += c.aW;
    }

    // セリフ
    if (c.hasD) {
      const dia = document.createElement('div');
      dia.style.cssText = `position:absolute;left:${mm(x)};top:0;width:${mm(c.dW)};height:100%;border-right:${c.hasCamera || c.hasTime ? '1px solid #000' : 'none'};padding:2px 3px;box-sizing:border-box;overflow:hidden;`;
      dia.innerHTML = `<div style="color:#666;font-size:7px;border-bottom:0.5px solid #ddd;padding-bottom:1px;margin-bottom:2px;">セリフ・SE</div>`;
      if (state.mode === 'digital' && cut?.dialogue) {
        const txt = document.createElement('div');
        txt.style.cssText = 'font-size:9px;color:#000;white-space:pre-wrap;word-break:break-word;';
        txt.textContent = cut.dialogue;
        dia.appendChild(txt);
      } else {
        const lines = Math.floor((L.cutH - 6) / 3.5);
        for (let l = 0; l < lines; l++) {
          const ln = document.createElement('div');
          ln.style.cssText = `border-bottom:0.3px dashed #ddd;height:${mm(3.5)};`;
          dia.appendChild(ln);
        }
      }
      block.appendChild(dia);
      x += c.dW;
    }

    // カメラ
    if (c.hasCamera) {
      const cam = document.createElement('div');
      cam.style.cssText = `position:absolute;left:${mm(x)};top:0;width:${mm(c.cameraW)};height:100%;border-right:${c.hasTime ? '1px solid #000' : 'none'};padding:2px 3px;box-sizing:border-box;overflow:hidden;`;
      cam.innerHTML = `<div style="color:#666;font-size:7px;border-bottom:0.5px solid #ddd;padding-bottom:1px;margin-bottom:2px;">カメラ</div>`;
      if (state.mode === 'digital' && cut?.camera) {
        const txt = document.createElement('div');
        txt.style.cssText = 'font-size:9px;color:#000;word-break:break-word;';
        txt.textContent = cut.camera;
        cam.appendChild(txt);
      }
      block.appendChild(cam);
      x += c.cameraW;
    }

    // 時間
    if (c.hasTime) {
      const tm = document.createElement('div');
      tm.style.cssText = `position:absolute;left:${mm(x)};top:0;width:${mm(c.tW)};height:100%;padding:2px;box-sizing:border-box;text-align:center;`;
      const label = proj.settings.timeFormat === 'sec_frame' ? '秒+F' : '秒';
      tm.innerHTML = `<div style="color:#666;font-size:7px;border-bottom:0.5px solid #ddd;padding-bottom:1px;margin-bottom:2px;">${label}</div>`;
      if (state.mode === 'digital' && cut) {
        const val = proj.settings.timeFormat === 'sec_frame'
          ? `${cut.seconds}+${String(cut.frames).padStart(2,'0')}`
          : `${cut.seconds}秒`;
        tm.innerHTML += `<div style="font-size:10px;color:#000;margin-top:6px;font-weight:500;">${val}</div>`;
      }
      block.appendChild(tm);
    }

    parent.appendChild(block);
  }

  function render() {
    if (state.mode === 'digital') {
      els.cutsList.style.display = '';
      els.printModeMsg.classList.remove('show');
    } else {
      els.cutsList.style.display = 'none';
      els.printModeMsg.classList.add('show');
    }
    if (state.mode === 'digital') renderCutsList();
    renderPreview();
  }

  // === PDF Export ===
  function exportPDF() {
    setStatus('PDF生成中...');
    try {
      const L = computeLayout();
      const totalPages = state.mode === 'digital' ? getTotalPages() : 1;
      const { jsPDF } = window.jspdf;
      const doc = new jsPDF({
        orientation: L.isLandscape ? 'landscape' : 'portrait',
        unit: 'mm', format: 'a4'
      });

      for (let p = 0; p < totalPages; p++) {
        if (p > 0) doc.addPage();
        drawPagePDF(doc, L, p, totalPages);
      }

      const filename = (safeFilename(proj.settings.title) + (state.mode === 'print' ? '_blank' : '')) + '.pdf';
      doc.save(filename);
      setStatus('✓ PDFをダウンロードしました', 'success');
    } catch (e) {
      console.error(e);
      setStatus('PDF出力失敗: ' + e.message, 'error');
    }
  }

  function drawPagePDF(doc, L, pageIdx, totalPages) {
    const M = L.margin;
    const s = proj.settings;

    // ヘッダー
    doc.setDrawColor(0);
    doc.setLineWidth(0.4);
    doc.rect(M, M, L.contentW, L.headerH);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.setTextColor(0);
    doc.text(s.title || 'Storyboard', M + 2, M + 5);
    if (s.subtitle) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9);
      doc.setTextColor(60);
      doc.text(s.subtitle, M + L.contentW - 2, M + 5, { align: 'right' });
    }
    if (s.staff) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(110);
      doc.text(s.staff, M + 2, M + L.headerH - 2);
    }

    const startY = M + L.headerH + 1;
    const pageCuts = state.mode === 'digital'
      ? proj.cuts.slice(pageIdx * L.cutsPerPage, (pageIdx + 1) * L.cutsPerPage)
      : [];

    for (let i = 0; i < L.cutsPerPage; i++) {
      const cutY = startY + i * (L.cutH + L.cutGap);
      const cut = pageCuts[i] || null;
      const cutNum = pageIdx * L.cutsPerPage + i + 1;
      drawCutPDF(doc, L, cutY, cutNum, cut);
    }

    if (s.opt.total) {
      const totalY = startY + L.cutsPerPage * (L.cutH + L.cutGap);
      doc.setDrawColor(0);
      doc.setLineWidth(0.4);
      doc.rect(M, totalY, L.contentW, L.totalH);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9);
      doc.setTextColor(0);
      if (state.mode === 'digital') {
        const fps = parseInt(s.fps);
        const pageSec = pageCuts.reduce((sum, c) => sum + (c ? c.seconds + c.frames / fps : 0), 0);
        const allSec = proj.cuts.reduce((sum, c) => sum + c.seconds + c.frames / fps, 0);
        doc.text('Page total: ' + formatTime(pageSec, fps, s.timeFormat), M + 3, totalY + 5);
        doc.text('Cumulative: ' + formatTime(allSec, fps, s.timeFormat), M + 70, totalY + 5);
      } else {
        doc.text('Page total: ______', M + 3, totalY + 5);
        doc.text('Cumulative: ______', M + 70, totalY + 5);
      }
    }

    if (s.footer || s.opt.pagenum) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(130);
      if (s.footer) doc.text(s.footer, M, L.pageH - M / 2);
      if (s.opt.pagenum) doc.text(`${pageIdx + 1} / ${totalPages}`, M + L.contentW, L.pageH - M / 2, { align: 'right' });
    }
  }

  function drawCutPDF(doc, L, cutY, cutNum, cut) {
    const M = L.margin;
    const s = proj.settings;
    const c = L.cols;

    doc.setDrawColor(0);
    doc.setLineWidth(0.4);
    doc.rect(M, cutY, L.contentW, L.cutH);

    let x = M;

    // カット番号列
    doc.line(x + c.cNoW, cutY, x + c.cNoW, cutY + L.cutH);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(110);
    if (c.hasScene) {
      doc.text('S', x + c.cNoW / 2, cutY + L.cutH / 2 - 7, { align: 'center' });
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9);
      doc.setTextColor(0);
      const sceneVal = state.mode === 'digital' && cut ? String(cut.scene || '__') : '__';
      doc.text(sceneVal, x + c.cNoW / 2, cutY + L.cutH / 2 - 3, { align: 'center' });
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7);
      doc.setTextColor(110);
      doc.text('C', x + c.cNoW / 2, cutY + L.cutH / 2 + 2, { align: 'center' });
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10);
      doc.setTextColor(0);
      doc.text(String(cutNum), x + c.cNoW / 2, cutY + L.cutH / 2 + 6, { align: 'center' });
    } else {
      doc.text('C', x + c.cNoW / 2, cutY + L.cutH / 2 - 3, { align: 'center' });
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(11);
      doc.setTextColor(0);
      doc.text(String(cutNum), x + c.cNoW / 2, cutY + L.cutH / 2 + 3, { align: 'center' });
    }
    x += c.cNoW;

    // 画面
    doc.line(x + c.imgW, cutY, x + c.imgW, cutY + L.cutH);
    const ix = x + 1;
    const iy = cutY + (L.cutH - c.imgH) / 2 + 0.5;
    const iw = c.imgW - 2;
    const ih = c.imgH - 1;

    if (state.mode === 'digital' && cut && cut.image) {
      try {
        const fmt = cut.image.indexOf('image/png') >= 0 ? 'PNG' : 'JPEG';
        doc.addImage(cut.image, fmt, ix, iy, iw, ih);
      } catch (e) { console.error('addImage failed', e); }
    }

    doc.setDrawColor(150);
    doc.setLineWidth(0.2);
    doc.rect(ix, iy, iw, ih);

    if (s.opt.tvsafe) {
      doc.setDrawColor(200);
      doc.setLineDashPattern([0.5, 0.5], 0);
      doc.rect(ix + iw * 0.1, iy + ih * 0.1, iw * 0.8, ih * 0.8);
      doc.setLineDashPattern([], 0);
    }
    if (s.opt.grid) {
      doc.setDrawColor(230);
      doc.setLineWidth(0.1);
      for (let g = 1; g < 4; g++) {
        doc.line(ix + iw * g / 4, iy, ix + iw * g / 4, iy + ih);
        doc.line(ix, iy + ih * g / 4, ix + iw, iy + ih * g / 4);
      }
    }
    doc.setDrawColor(0);
    doc.setLineWidth(0.4);
    x += c.imgW;

    // 内容
    if (c.hasA) {
      doc.line(x + c.aW, cutY, x + c.aW, cutY + L.cutH);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7);
      doc.setTextColor(100);
      doc.text('Action', x + 1.5, cutY + 3);
      if (state.mode === 'digital' && cut?.action) {
        doc.setFontSize(8);
        doc.setTextColor(0);
        const wrapped = doc.splitTextToSize(cut.action, c.aW - 3);
        doc.text(wrapped, x + 1.5, cutY + 6);
      } else {
        doc.setDrawColor(220);
        doc.setLineWidth(0.15);
        doc.setLineDashPattern([0.3, 0.3], 0);
        const lines = Math.floor((L.cutH - 5) / 4);
        for (let l = 1; l < lines; l++) {
          const ly = cutY + 5 + l * 4;
          if (ly < cutY + L.cutH - 1) doc.line(x + 1, ly, x + c.aW - 1, ly);
        }
        doc.setLineDashPattern([], 0);
        doc.setDrawColor(0);
        doc.setLineWidth(0.4);
      }
      x += c.aW;
    }

    // セリフ
    if (c.hasD) {
      if (c.hasCamera || c.hasTime) doc.line(x + c.dW, cutY, x + c.dW, cutY + L.cutH);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7);
      doc.setTextColor(100);
      doc.text('Dialogue/SE', x + 1.5, cutY + 3);
      if (state.mode === 'digital' && cut?.dialogue) {
        doc.setFontSize(8);
        doc.setTextColor(0);
        const wrapped = doc.splitTextToSize(cut.dialogue, c.dW - 3);
        doc.text(wrapped, x + 1.5, cutY + 6);
      } else {
        doc.setDrawColor(220);
        doc.setLineWidth(0.15);
        doc.setLineDashPattern([0.3, 0.3], 0);
        const lines = Math.floor((L.cutH - 5) / 4);
        for (let l = 1; l < lines; l++) {
          const ly = cutY + 5 + l * 4;
          if (ly < cutY + L.cutH - 1) doc.line(x + 1, ly, x + c.dW - 1, ly);
        }
        doc.setLineDashPattern([], 0);
        doc.setDrawColor(0);
        doc.setLineWidth(0.4);
      }
      x += c.dW;
    }

    // カメラ
    if (c.hasCamera) {
      if (c.hasTime) doc.line(x + c.cameraW, cutY, x + c.cameraW, cutY + L.cutH);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7);
      doc.setTextColor(100);
      doc.text('Camera', x + 1.5, cutY + 3);
      if (state.mode === 'digital' && cut?.camera) {
        doc.setFontSize(8);
        doc.setTextColor(0);
        const wrapped = doc.splitTextToSize(cut.camera, c.cameraW - 3);
        doc.text(wrapped, x + 1.5, cutY + 6);
      }
      x += c.cameraW;
    }

    // 時間
    if (c.hasTime) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7);
      doc.setTextColor(100);
      const label = s.timeFormat === 'sec_frame' ? 'Sec+F' : 'Sec';
      doc.text(label, x + c.tW / 2, cutY + 3, { align: 'center' });
      if (state.mode === 'digital' && cut) {
        doc.setFontSize(10);
        doc.setTextColor(0);
        const val = s.timeFormat === 'sec_frame' ? `${cut.seconds}+${String(cut.frames).padStart(2, '0')}` : `${cut.seconds}s`;
        doc.text(val, x + c.tW / 2, cutY + L.cutH / 2 + 2, { align: 'center' });
      } else {
        doc.setFontSize(9);
        doc.setTextColor(180);
        doc.text(s.timeFormat === 'sec_frame' ? '__+__' : '__s', x + c.tW / 2, cutY + L.cutH / 2 + 2, { align: 'center' });
      }
    }
  }

  // === Excel Export ===
  async function exportXLSX() {
    if (state.mode === 'print') {
      setStatus('Excelはデジタルモード用です。モードを切り替えてください', 'error');
      return;
    }
    setStatus('Excel生成中...');
    try {
      const wb = new ExcelJS.Workbook();
      const ws = wb.addWorksheet('絵コンテ');
      const s = proj.settings;
      const fps = parseInt(s.fps);

      ws.getColumn(1).width = 10;
      ws.getColumn(2).width = 22;
      ws.getColumn(3).width = 30;
      ws.getColumn(4).width = 26;
      ws.getColumn(5).width = 10;
      ws.getColumn(6).width = 20;

      ws.mergeCells('A1:F1');
      ws.getCell('A1').value = s.title || '絵コンテ';
      ws.getCell('A1').font = { bold: true, size: 16 };
      ws.getCell('A1').alignment = { horizontal: 'center' };
      ws.getRow(1).height = 26;

      if (s.subtitle || s.staff) {
        ws.mergeCells('A2:F2');
        ws.getCell('A2').value = [s.subtitle, s.staff].filter(Boolean).join(' / ');
        ws.getCell('A2').font = { italic: true, size: 10, color: { argb: 'FF666666' } };
        ws.getCell('A2').alignment = { horizontal: 'center' };
      }

      const headers = ['No.', '画像', '内容', 'セリフ・SE', '時間', 'カメラ/備考'];
      const hr = ws.addRow(headers);
      hr.eachCell(cell => {
        cell.font = { bold: true, color: { argb: 'FFFFFFFF' }, name: 'Yu Gothic' };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1F4E78' } };
        cell.alignment = { horizontal: 'center', vertical: 'middle' };
        cell.border = { top: {style:'thin'}, bottom: {style:'thin'}, left: {style:'thin'}, right: {style:'thin'} };
      });

      for (let i = 0; i < proj.cuts.length; i++) {
        const cut = proj.cuts[i];
        const noLabel = s.opt.scene && cut.scene ? `S${cut.scene}/C${cut.cutNo}` : `C${cut.cutNo}`;
        const timeLabel = s.timeFormat === 'sec_frame' ? `${cut.seconds}+${String(cut.frames).padStart(2,'0')}` : `${cut.seconds}秒`;
        const row = ws.addRow([noLabel, '', cut.action, cut.dialogue, timeLabel, cut.camera || cut.notes || '']);
        row.height = 80;
        row.eachCell(cell => {
          cell.font = { name: 'Yu Gothic' };
          cell.alignment = { vertical: 'middle', wrapText: true };
          cell.border = { top: {style:'thin', color:{argb:'FFCCCCCC'}}, bottom: {style:'thin', color:{argb:'FFCCCCCC'}}, left: {style:'thin', color:{argb:'FFCCCCCC'}}, right: {style:'thin', color:{argb:'FFCCCCCC'}} };
        });
        row.getCell(1).alignment = { horizontal: 'center', vertical: 'middle' };
        row.getCell(5).alignment = { horizontal: 'center', vertical: 'middle' };

        if (cut.image) {
          try {
            const base64 = cut.image.split(',')[1];
            const ext = cut.image.indexOf('image/png') >= 0 ? 'png' : 'jpeg';
            const imageId = wb.addImage({ base64: base64, extension: ext });
            ws.addImage(imageId, { tl: { col: 1.05, row: row.number - 1 + 0.05 }, ext: { width: 144, height: 81 } });
          } catch (e) { console.error('img embed', e); }
        }
      }

      const totalSec = proj.cuts.reduce((sum, c) => sum + c.seconds + c.frames / fps, 0);
      const tRow = ws.addRow(['', '', '', '合計', formatTime(totalSec, fps, s.timeFormat), '']);
      tRow.getCell(4).font = { bold: true, name: 'Yu Gothic' };
      tRow.getCell(4).alignment = { horizontal: 'right' };
      tRow.getCell(5).font = { bold: true, name: 'Yu Gothic' };
      tRow.getCell(5).alignment = { horizontal: 'center' };

      const buf = await wb.xlsx.writeBuffer();
      const blob = new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
      saveAs(blob, safeFilename(s.title) + '.xlsx');
      setStatus('✓ Excelをダウンロードしました', 'success');
    } catch (e) {
      console.error(e);
      setStatus('Excel失敗: ' + e.message, 'error');
    }
  }

  // === JSON Export ===
  function exportJSON() {
    const s = proj.settings;
    const fps = parseInt(s.fps);
    const data = {
      project: s.title,
      subtitle: s.subtitle,
      preset: s.preset,
      aspect_ratio: s.ratio,
      fps: fps,
      created_at: new Date().toISOString(),
      total_duration_sec: proj.cuts.reduce((sum, c) => sum + c.seconds + c.frames / fps, 0),
      cuts: proj.cuts.map(c => ({
        scene: c.scene || null,
        cut_no: c.cutNo,
        seconds: c.seconds,
        frames: c.frames,
        action: c.action,
        dialogue: c.dialogue,
        camera: c.camera,
        notes: c.notes,
        has_image: !!c.image
      }))
    };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    saveAs(blob, safeFilename(s.title) + '.json');
    setStatus('✓ JSONをダウンロードしました', 'success');
  }

  // === Events ===
  els.exportPdf.addEventListener('click', exportPDF);
  els.exportXlsx.addEventListener('click', exportXLSX);
  els.exportJson.addEventListener('click', exportJSON);

  els.addCut.addEventListener('click', () => {
    proj.cuts.push(makeCut(proj.cuts.length + 1));
    renumberCuts();
    render();
    scheduleSave();
  });

  els.preset.addEventListener('change', () => {
    applyPreset(els.preset.value);
    syncUIToSettings();
    scheduleSave();
    render();
  });

  ['title','subtitle','orientation','cutsPerPage','ratio','timeFormat','fps','staff','footer'].forEach(k => {
    ['input','change'].forEach(evt => {
      els[k].addEventListener(evt, () => {
        if (!['title','subtitle','staff','footer'].includes(k)) els.preset.value = 'custom';
        syncUIToSettings();
        scheduleSave();
        render();
      });
    });
  });

  ['Scene','Action','Dialogue','Camera','Time','Total','Tvsafe','Grid','Pagenum'].forEach(k => {
    els['opt' + k].addEventListener('change', () => {
      els.preset.value = 'custom';
      syncUIToSettings();
      scheduleSave();
      render();
    });
  });

  els.modeTabs.forEach(tab => {
    tab.addEventListener('click', () => {
      state.mode = tab.dataset.mode;
      els.modeTabs.forEach(t => t.classList.toggle('active', t.dataset.mode === state.mode));
      currentPreviewPage = 0;
      render();
    });
  });

  els.prevPage.addEventListener('click', () => {
    if (currentPreviewPage > 0) { currentPreviewPage--; renderPreview(); }
  });
  els.nextPage.addEventListener('click', () => {
    if (currentPreviewPage < getTotalPages() - 1) { currentPreviewPage++; renderPreview(); }
  });

  els.newProject.addEventListener('click', createNewProject);
  els.delProject.addEventListener('click', deleteCurrentProject);
  els.projectSelect.addEventListener('change', () => switchProject(els.projectSelect.value));

  window.addEventListener('resize', () => renderPreview());

  // === Init ===
  function init() {
    loadProjects();
    if (state.projects.length === 0) {
      const np = newProject('絵コンテ ' + new Date().toLocaleDateString('ja-JP'));
      state.projects.push({ id: np.id, name: np.name });
      proj = np;
      state.currentProject = np.id;
      saveProjects();
      scheduleSave();
    } else {
      state.currentProject = state.projects[0].id;
      loadProject(state.currentProject);
      if (!proj) {
        const np = newProject('絵コンテ');
        proj = np;
        state.projects = [{ id: np.id, name: np.name }];
        state.currentProject = np.id;
        saveProjects();
        scheduleSave();
      }
    }
    renderProjectSelect();
    syncSettingsToUI();
    render();
  }

  init();
})();
