(function () {
  'use strict';

  const INTERNAL_TARGET_URL = 'https://localhost/target-web';
  const INTERNAL_TARGET_ALIASES = [
    'https://localhost/target-web',
    'http://localhost/target-web',
    'https://checklist.internal.local/tpm'
  ];
  const NEWTAB_URL = 'chrome://newtab';

  const INITIAL_VUE_ROWS = [
    {
      taskId: '1537_morning_shift',
      tag: 'B-02-U-GA201A',
      badges: [{ label: 'Morning Shift', cls: 'badge-shift' }],
      title: 'Oil cup',
      subtitle: '• Cek level oli pada sight glass',
      execId: 'is_executed_1537',
      maintId: 'need_maintenance_1537',
      execState: 'UNSET',
      needMaintenance: false
    },
    {
      taskId: '1538_morning_shift',
      tag: 'B-02-U-GA201A',
      badges: [{ label: 'Morning Shift', cls: 'badge-shift' }],
      title: 'Putar poros',
      subtitle: '• Putar poros pompa secara manual saat standby',
      execId: 'is_executed_1538',
      maintId: 'need_maintenance_1538',
      execState: 'UNSET',
      needMaintenance: false
    },
    {
      taskId: '1539_night_shift',
      tag: 'B-02-U-GA201B',
      badges: [{ label: 'Night Shift', cls: 'badge-shift' }],
      title: 'Kelainan suara',
      subtitle: '• Dengarkan vibrasi dan kelainan suara bearing',
      execId: 'is_executed_1539',
      maintId: 'need_maintenance_1539',
      execState: 'UNSET',
      needMaintenance: true
    },
    {
      taskId: '1540_weekly',
      tag: 'B-02-U-GA102A',
      badges: [{ label: 'Weekly', cls: 'badge-weekly' }],
      title: 'Periksa kebocoran mechanical seal',
      subtitle: '• Pastikan tidak ada rembesan fluida',
      execId: 'is_executed_1540',
      maintId: 'need_maintenance_1540',
      execState: 'EXECUTED',
      needMaintenance: false
    },
    {
      taskId: '1541_daily',
      tag: 'B-02-U-GA101A',
      badges: [{ label: 'Daily', cls: 'badge-every' }],
      title: 'Periksa tekanan discharge normal',
      subtitle: '• Catat pressure gauge keluar pompa',
      execId: 'is_executed_1541',
      maintId: 'need_maintenance_1541',
      execState: 'UNSET',
      needMaintenance: false
    },
    {
      taskId: '1542_afternoon_shift',
      tag: 'B-02-U-GA202A',
      badges: [{ label: 'Afternoon Shift', cls: 'badge-shift' }],
      title: 'Cek temperatur motor & coupling',
      subtitle: '• Pastikan tidak ada panas berlebih',
      execId: 'is_executed_1542',
      maintId: 'need_maintenance_1542',
      execState: 'UNSET',
      needMaintenance: false
    },
    {
      taskId: '2101_daily',
      tag: 'B-02-U-GA204A',
      badges: [{ label: 'Daily', cls: 'badge-every' }],
      title: 'Check bearing temp',
      subtitle: '• Ukur temperatur rumah bearing DE/NDE (Op 2)',
      execId: 'is_executed_2101',
      maintId: 'need_maintenance_2101',
      execState: 'UNSET',
      needMaintenance: false
    },
    {
      taskId: '2102_afternoon_shift',
      tag: 'B-02-U-GA401B',
      badges: [{ label: 'Afternoon Shift', cls: 'badge-shift' }],
      title: 'Putar poros',
      subtitle: '• Putar poros pompa secara manual saat standby (Op 2)',
      execId: 'is_executed_2102',
      maintId: 'need_maintenance_2102',
      execState: 'UNSET',
      needMaintenance: false
    },
    {
      taskId: '3201_daily',
      tag: 'B-02-U-FD304',
      badges: [{ label: 'Daily', cls: 'badge-every' }],
      title: 'Inspect fan belt & vibration',
      subtitle: '• Periksa tegangan belt dan suara abnormal (Op 3)',
      execId: 'is_executed_3201',
      maintId: 'need_maintenance_3201',
      execState: 'UNSET',
      needMaintenance: false
    },
    {
      taskId: '3202_optional',
      tag: 'B-02-U-GA301A',
      badges: [{ label: 'Optional', cls: 'badge-optional' }],
      title: 'Kelainan suara',
      subtitle: '• Pengecekan opsional kebisingan casing (Op 3)',
      execId: 'is_executed_3202',
      maintId: 'need_maintenance_3202',
      execState: 'UNSET',
      needMaintenance: false
    }
  ];

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function getExtensionId(folder) {
    return 'mockext' + String(folder || 'ext').toLowerCase().replace(/[^a-z0-9]/g, '');
  }

  function resolveExtAssetUrl(rawUrl, cleanFolder, baseHref, rootHref) {
    const val = String(rawUrl || '').trim();
    if (!val || /^(?:[a-z][a-z0-9+.-]*:|\/\/|#)/i.test(val)) {
      return rawUrl;
    }
    if (cleanFolder && (val.startsWith('/' + cleanFolder + '/') || val.startsWith('./' + cleanFolder + '/'))) {
      const relRoot = val.replace(/^\.?\//, '');
      try { return new URL(relRoot, rootHref).href; } catch (e) { return rawUrl; }
    }
    if (val.startsWith('/')) {
      try { return new URL(val.replace(/^\/+/, ''), baseHref).href; } catch (e) { return rawUrl; }
    }
    try { return new URL(val, baseHref).href; } catch (e) { return rawUrl; }
  }

  function rewriteTagAttrs(attrs, attrPattern, cleanFolder, baseHref, rootHref) {
    return attrs.replace(attrPattern, function (full, lead, attrName, dq, sq, uq) {
      const origVal = dq !== undefined ? dq : (sq !== undefined ? sq : uq);
      const resolved = resolveExtAssetUrl(origVal, cleanFolder, baseHref, rootHref);
      if (resolved === origVal) return full;
      const quote = dq !== undefined ? '"' : (sq !== undefined ? "'" : '"');
      return lead + attrName + '=' + quote + resolved + quote;
    });
  }

  function rewriteStyleCssUrls(cssText, cleanFolder, baseHref, rootHref) {
    return cssText.replace(/url\(\s*(['"]?)([^'")]+)\1\s*\)/gi, function (full, quote, rawUrl) {
      const resolved = resolveExtAssetUrl(rawUrl, cleanFolder, baseHref, rootHref);
      if (resolved === rawUrl) return full;
      return 'url(' + (quote || '"') + resolved + (quote || '"') + ')';
    });
  }

  function rewriteNonScriptHtml(htmlChunk, cleanFolder, baseHref, rootHref) {
    let out = htmlChunk.replace(/(<style\b[^>]*>)([\s\S]*?)(<\/style>)/gi, function (_, openTag, cssBody, closeTag) {
      return openTag + rewriteStyleCssUrls(cssBody, cleanFolder, baseHref, rootHref) + closeTag;
    });
    out = out.replace(/<(link|img|source|video|audio|embed)\b([^>]*)>/gi, function (_, tagName, attrs) {
      const nextAttrs = rewriteTagAttrs(
        attrs,
        /(^|\s)(src|href)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/gi,
        cleanFolder,
        baseHref,
        rootHref
      );
      return '<' + tagName + nextAttrs + '>';
    });
    return out;
  }

  function rewriteExtensionAssetHtml(htmlSource, cleanFolder, baseHref, rootHref) {
    const src = String(htmlSource || '');
    let result = '';
    let lastIdx = 0;
    const scriptRe = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi;
    let match;
    while ((match = scriptRe.exec(src)) !== null) {
      result += rewriteNonScriptHtml(src.slice(lastIdx, match.index), cleanFolder, baseHref, rootHref);
      const rewrittenScriptAttrs = rewriteTagAttrs(
        match[1],
        /(^|\s)(src)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/gi,
        cleanFolder,
        baseHref,
        rootHref
      );
      result += '<script' + rewrittenScriptAttrs + '>' + match[2] + '<\/script>';
      lastIdx = match.index + match[0].length;
    }
    result += rewriteNonScriptHtml(src.slice(lastIdx), cleanFolder, baseHref, rootHref);
    return result;
  }

  /* ==================== BUILT-IN INTERNAL PAGE BUILDERS ==================== */
  function buildNewTabHtml(folder, manifest) {
    const extId = getExtensionId(folder);
    const optionsUrl = 'chrome-extension://' + extId + '/' + ((manifest && manifest.options_page) || 'options.html');
    return (
      '<!doctype html><html lang="id"><head><meta charset="UTF-8" />' +
      '<style>' +
      '*{box-sizing:border-box}body{margin:0;min-height:100vh;background:#0e131d;color:#f1f5f9;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",system-ui,sans-serif;display:flex;align-items:center;justify-content:center;padding:24px}' +
      '.wrap{width:100%;max-width:560px;display:flex;flex-direction:column;gap:18px;text-align:center}' +
      '.logo{font-size:22px;font-weight:700;letter-spacing:-0.02em;color:#f8fafc;margin:0}' +
      '.sub{margin:4px 0 0;font-size:13px;color:#94a3b8}' +
      '.search-box{display:flex;gap:8px;background:#161e2e;border:1px solid rgba(255,255,255,.14);border-radius:999px;padding:6px 8px 6px 16px}' +
      '.search-box input{flex:1;background:transparent;border:none;color:#f8fafc;font-size:13.5px;outline:none}' +
      '.search-box button{height:32px;padding:0 16px;border-radius:999px;border:none;background:#3b82f6;color:#fff;font-weight:600;cursor:pointer}' +
      '.search-box button:hover{background:#2563eb}' +
      '.shortcuts{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px}' +
      '.sc-card{display:flex;flex-direction:column;align-items:center;gap:8px;padding:14px 10px;border-radius:10px;border:1px solid rgba(255,255,255,.1);background:#161e2e;color:#e2e8f0;cursor:pointer;font-size:12px;font-weight:600}' +
      '.sc-card:hover{border-color:#3b82f6;background:#1c263b}' +
      '.sc-icon{width:34px;height:34px;border-radius:9px;background:rgba(59,130,246,.16);color:#60a5fa;display:flex;align-items:center;justify-content:center}' +
      '</style></head><body><div class="wrap">' +
      '<div><h1 class="logo">Tab Baru</h1><p class="sub">Masukkan URL atau pilih pintasan cepat untuk menguji ekstensi</p></div>' +
      '<form id="nt-form" class="search-box"><input id="nt-input" type="text" placeholder="Ketik URL (mis. https://localhost/target-web)..." autocomplete="off" /><button type="submit">Buka</button></form>' +
      '<div class="shortcuts">' +
      '<button type="button" class="sc-card" data-nav="' + escapeHtml(INTERNAL_TARGET_URL) + '"><span class="sc-icon"><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect width="18" height="18" x="3" y="3" rx="2"/><path d="M3 9h18"/><path d="M9 21V9"/></svg></span><span>Target Web Simulator</span></button>' +
      '<button type="button" class="sc-card" data-nav="' + escapeHtml(optionsUrl) + '"><span class="sc-icon" style="background:rgba(16,185,129,.16);color:#34d399;"><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="3"/><path d="M12 2v2m0 16v2m10-10h-2M4 12H2"/></svg></span><span>Halaman Options</span></button>' +
      '<button type="button" class="sc-card" data-nav="https://example.com"><span class="sc-icon" style="background:rgba(245,158,11,.16);color:#fbbf24;"><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><path d="M2 12h20"/></svg></span><span>URL Eksternal</span></button>' +
      '</div></div>' +
      '<script>' +
      'document.getElementById("nt-form").addEventListener("submit",function(e){e.preventDefault();var v=document.getElementById("nt-input").value.trim();if(v && window.parent && window.parent.__CHROME_WORKBENCH__){window.parent.__CHROME_WORKBENCH__.navigateActiveTab(v);}});' +
      'document.querySelectorAll("[data-nav]").forEach(function(btn){btn.addEventListener("click",function(){if(window.parent && window.parent.__CHROME_WORKBENCH__){window.parent.__CHROME_WORKBENCH__.navigateActiveTab(btn.getAttribute("data-nav"));}});});' +
      'document.addEventListener("pointerdown",function(){if(window.parent && window.parent.__CHROME_WORKBENCH__ && window.parent.__CHROME_WORKBENCH__.notifyOutsidePopupInteraction){window.parent.__CHROME_WORKBENCH__.notifyOutsidePopupInteraction();}},true);' +
      '<\/script></body></html>'
    );
  }

  function buildTargetWebHtml() {
    const rowsJson = JSON.stringify(INITIAL_VUE_ROWS);
    return (
      '<!doctype html><html lang="id"><head><meta charset="UTF-8" />' +
      '<style>' +
      '*{box-sizing:border-box}body{margin:0;padding:18px 20px 32px;background:#0b0f17;color:#f1f5f9;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",system-ui,sans-serif;font-size:13px;line-height:1.45}' +
      '.card{background:#121826;border:1px solid rgba(255,255,255,.1);border-radius:10px;padding:16px;margin-bottom:16px}' +
      '.card-header{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;margin-bottom:12px}' +
      '.card-header h4{margin:0;font-size:15px;font-weight:700;color:#f8fafc}' +
      '.controls{display:flex;align-items:center;gap:8px;flex-wrap:wrap}' +
      '.ctrl{height:30px;padding:0 9px;border-radius:6px;border:1px solid rgba(255,255,255,.16);background:#0d121c;color:#f1f5f9;font-size:12px}' +
      '.btn{height:30px;padding:0 12px;border-radius:6px;border:1px solid rgba(255,255,255,.16);background:#1b2438;color:#f8fafc;font-size:12px;font-weight:600;cursor:pointer}' +
      '.btn:hover{background:#25314a}' +
      '.btn-save{background:#059669;border-color:#059669;color:#fff}' +
      '.btn-save:hover{background:#047857}' +
      '.table-wrap{border:1px solid rgba(255,255,255,.09);border-radius:8px;overflow:auto;max-height:310px;background:#0d121c}' +
      'table{width:100%;border-collapse:collapse;text-align:left;font-size:12.5px}' +
      'th{position:sticky;top:0;background:#182032;color:#94a3b8;font-size:11.5px;padding:8px 10px;border-bottom:1px solid rgba(255,255,255,.09);z-index:2}' +
      'td{padding:8px 10px;border-bottom:1px solid rgba(255,255,255,.06);vertical-align:middle}' +
      'tr:hover td{background:rgba(255,255,255,.025)}' +
      '.vue-badge{display:inline-block;margin-left:6px;padding:2px 6px;border-radius:4px;font-size:10.5px;font-weight:600}' +
      '.badge-shift{background:rgba(59,130,246,.16);color:#93c5fd}' +
      '.badge-every{background:rgba(16,185,129,.16);color:#6ee7b7}' +
      '.badge-weekly{background:rgba(168,85,247,.18);color:#d8b4fe}' +
      '.badge-optional{background:rgba(245,158,11,.18);color:#fcd34d}' +
      '.fw-bold{font-weight:600;color:#f8fafc}.small.text-muted{font-size:11.5px;color:#94a3b8;margin-top:2px}' +
      '.form-check.form-switch{display:inline-flex;align-items:center;gap:8px}' +
      '.form-check-input{appearance:none;-webkit-appearance:none;width:34px;height:18px;border-radius:999px;border:1px solid rgba(255,255,255,.22);position:relative;cursor:pointer;margin:0}' +
      '.form-check-input::before{content:"";position:absolute;top:2px;left:2px;width:12px;height:12px;border-radius:50%;background:#f8fafc;transition:transform 120ms ease}' +
      '.bg-dark{background:#334155}.bg-success{background:#16a34a}.bg-success::before{transform:translateX(16px)}' +
      '.bg-danger{background:#dc2626}.bg-danger::before{transform:translateX(8px)}' +
      '.form-check-label{font-size:11.5px;font-weight:600;cursor:pointer;white-space:nowrap}' +
      '.vue-switch{appearance:none;-webkit-appearance:none;width:30px;height:16px;border-radius:999px;background:#334155;border:1px solid #475569;position:relative;cursor:pointer}' +
      '.vue-switch::before{content:"";position:absolute;top:1px;left:2px;width:12px;height:12px;border-radius:50%;background:#f8fafc;transition:transform 120ms ease}' +
      '.vue-switch:checked{background:#f59e0b}.vue-switch:checked::before{transform:translateX(13px)}' +
      '.two-col{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px}' +
      'fieldset{border:1px solid rgba(255,255,255,.12);border-radius:8px;padding:10px 12px;margin:0 0 10px}' +
      'legend{font-size:11.5px;font-weight:600;color:#93c5fd;padding:0 6px}' +
      '.form-row{display:flex;gap:8px;margin-bottom:8px;flex-wrap:wrap}' +
      '.save-toast{margin-top:8px;font-size:12px;color:#6ee7b7;min-height:18px}' +
      '@media(max-width:740px){.two-col{grid-template-columns:1fr}}' +
      '</style></head><body>' +
      '<section class="card">' +
      '  <div class="card-header">' +
      '    <h4 id="tpm-header">TPM Execution - LAPANGAN 1 (GROUND)</h4>' +
      '    <div class="controls">' +
      '      <select id="area-select" class="ctrl" aria-label="Area Operator">' +
      '        <option value="TPM Execution - LAPANGAN 1 (GROUND)" selected>LAPANGAN 1 (Op 1)</option>' +
      '        <option value="TPM Execution - LAPANGAN 2">LAPANGAN 2 (Op 2)</option>' +
      '        <option value="TPM Execution - LAPANGAN 3">LAPANGAN 3 (Op 3)</option>' +
      '        <option value="TPM Execution Overview">Di Luar Operator</option>' +
      '      </select>' +
      '      <input id="date-input" type="date" value="2026-12-13" class="ctrl" aria-label="Tanggal Aktif" />' +
      '      <select id="entries-select" name="tpm_table_length" class="ctrl" aria-label="Jumlah Baris">' +
      '        <option value="10" selected>10</option>' +
      '        <option value="50">50</option>' +
      '        <option value="300">300</option>' +
      '      </select>' +
      '      <button id="reset-rows-btn" type="button" class="btn">Reset Tabel</button>' +
      '      <button id="save-tpm-btn" type="button" class="btn btn-save">Save Checklist</button>' +
      '    </div>' +
      '  </div>' +
      '  <div class="table-wrap">' +
      '    <table><thead><tr><th>Equipment &amp; Jadwal</th><th>Task / Deskripsi Pekerjaan</th><th>Executed</th><th>Maint.</th></tr></thead>' +
      '    <tbody id="tpm-tbody"></tbody></table>' +
      '  </div>' +
      '  <div id="tpm-save-msg" class="save-toast"></div>' +
      '</section>' +
      '<div class="two-col">' +
      '  <section class="card">' +
      '    <div class="card-header"><h4>Nested Form Testbed</h4></div>' +
      '    <form id="nested-parent-form">' +
      '      <fieldset><legend>Identitas Unit</legend>' +
      '        <div class="form-row">' +
      '          <input type="text" name="unitTag" placeholder="Tag Equipment" value="B-02-U-GA201A" class="ctrl" style="flex:1;" />' +
      '          <select name="shift" class="ctrl"><option value="morning">Morning</option><option value="afternoon">Afternoon</option><option value="night">Night</option></select>' +
      '        </div>' +
      '        <fieldset style="margin-bottom:0;"><legend>Catatan Nested</legend>' +
      '          <div class="form-row" style="margin-bottom:0;">' +
      '            <input type="text" name="nestedNote" placeholder="Catatan inspeksi..." class="ctrl" style="flex:1;" />' +
      '            <label style="display:inline-flex;align-items:center;gap:5px;"><input type="checkbox" name="verified" /> Terverifikasi</label>' +
      '          </div>' +
      '        </fieldset>' +
      '      </fieldset>' +
      '      <button type="submit" class="btn">Submit Nested Form</button>' +
      '      <div id="nested-result" class="save-toast"></div>' +
      '    </form>' +
      '  </section>' +
      '  <section class="card">' +
      '    <div class="card-header"><h4>Open Shadow DOM Widget</h4></div>' +
      '    <div id="shadow-dom-host"></div>' +
      '  </section>' +
      '</div>' +
      '<script>' +
      'var INITIAL=' + rowsJson + ';' +
      'var rows=INITIAL.map(function(r){return Object.assign({},r);});' +
      'var META={UNSET:{cls:"bg-dark",lbl:"Unset",chk:false,next:"EXECUTED"},EXECUTED:{cls:"bg-success",lbl:"Executed",chk:true,next:"NOT_EXECUTED"},NOT_EXECUTED:{cls:"bg-danger",lbl:"Not Executed",chk:false,next:"UNSET"}};' +
      'var tbody=document.getElementById("tpm-tbody");' +
      'var selEntries=document.getElementById("entries-select");' +
      'function esc(s){return String(s).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;");}' +
      'function render(){' +
      '  var v=selEntries.value;var slice=v==="10"?rows.slice(0,4):v==="50"?rows.slice(0,7):rows;' +
      '  tbody.innerHTML=slice.map(function(r){' +
      '    var m=META[r.execState]||META.UNSET;' +
      '    var b=r.badges.map(function(x){return "<span class=\\"vue-badge "+esc(x.cls)+"\\">"+esc(x.label)+"</span>";}).join("");' +
      '    return "<tr data-task-id=\\""+esc(r.taskId)+"\\"><td>"+esc(r.tag)+b+"</td><td class=\\"task-column\\"><div class=\\"fw-bold\\">"+esc(r.title)+"</div><div class=\\"small text-muted\\">"+esc(r.subtitle)+"</div></td>" +' +
      '      "<td><div class=\\"form-check form-switch\\"><input type=\\"checkbox\\" role=\\"switch\\" class=\\"form-check-input "+m.cls+"\\" id=\\""+esc(r.execId)+"\\""+(m.chk?" checked":"")+" /><label class=\\"form-check-label\\" for=\\""+esc(r.execId)+"\\"><span>"+m.lbl+"</span></label></div></td>" +' +
      '      "<td><input type=\\"checkbox\\" class=\\"vue-switch\\" id=\\""+esc(r.maintId)+"\\""+(r.needMaintenance?" checked":"")+" /></td></tr>";' +
      '  }).join("");' +
      '}' +
      'tbody.addEventListener("click",function(e){' +
      '  var inp=e.target.closest?e.target.closest("input[id^=\\"is_executed_\\"]"):null;if(!inp)return;' +
      '  var r=rows.find(function(x){return x.execId===inp.id;});if(!r)return;' +
      '  var cur=META[r.execState]||META.UNSET;r.execState=cur.next;var nxt=META[r.execState];' +
      '  inp.classList.remove("bg-dark","bg-success","bg-danger");inp.classList.add(nxt.cls);inp.checked=nxt.chk;' +
      '  var sp=inp.parentElement&&inp.parentElement.querySelector("label span");if(sp)sp.textContent=nxt.lbl;' +
      '});' +
      'tbody.addEventListener("change",function(e){var inp=e.target;var r=rows.find(function(x){return x.maintId===inp.id;});if(r)r.needMaintenance=inp.checked;});' +
      'selEntries.addEventListener("change",render);' +
      'document.getElementById("area-select").addEventListener("change",function(e){document.getElementById("tpm-header").textContent=e.target.value;});' +
      'document.getElementById("reset-rows-btn").addEventListener("click",function(){rows=INITIAL.map(function(r){return Object.assign({},r);});selEntries.value="10";render();document.getElementById("tpm-save-msg").textContent="Tabel dikembalikan ke kondisi awal.";});' +
      'document.getElementById("save-tpm-btn").addEventListener("click",function(){var ex=rows.filter(function(r){return r.execState==="EXECUTED";}).length;var ne=rows.filter(function(r){return r.execState==="NOT_EXECUTED";}).length;document.getElementById("tpm-save-msg").textContent="Checklist tersimpan di simulator ("+ex+" Executed, "+ne+" Not Executed).";});' +
      'document.getElementById("nested-parent-form").addEventListener("submit",function(e){e.preventDefault();var fd=new FormData(e.target);document.getElementById("nested-result").textContent="Terkirim: "+fd.get("unitTag")+" ("+fd.get("shift")+")";});' +
      'var shHost=document.getElementById("shadow-dom-host");var sr=shHost.attachShadow({mode:"open"});' +
      'sr.innerHTML="<style>.box{padding:12px;border-radius:8px;border:1px solid rgba(16,185,129,.35);background:#0d121c;color:#e2e8f0;font-size:12px}.row{display:flex;gap:8px;margin-top:8px}input{flex:1;height:28px;padding:0 8px;border-radius:6px;border:1px solid rgba(255,255,255,.16);background:#121826;color:#f8fafc}button{height:28px;padding:0 10px;border-radius:6px;border:none;background:#10b981;color:#022c22;font-weight:700;cursor:pointer}</style>"+' +
      '"<div class=\\"box\\"><div>Shadow Root (<code>mode: open</code>) aktif untuk uji traversal otomasi.</div><div class=\\"row\\"><input id=\\"sh-input\\" type=\\"text\\" value=\\"Shadow Value\\" /><button id=\\"sh-btn\\" type=\\"button\\">Uji Klik</button></div><div id=\\"sh-out\\" style=\\"margin-top:6px;color:#6ee7b7;\\"></div></div>";' +
      'sr.getElementById("sh-btn").addEventListener("click",function(){sr.getElementById("sh-out").textContent="Shadow DOM diklik: "+sr.getElementById("sh-input").value;});' +
      'document.addEventListener("pointerdown",function(){if(window.parent && window.parent.__CHROME_WORKBENCH__ && window.parent.__CHROME_WORKBENCH__.notifyOutsidePopupInteraction){window.parent.__CHROME_WORKBENCH__.notifyOutsidePopupInteraction();}},true);' +
      'render();' +
      '<\/script></body></html>'
    );
  }

  /* ==================== EXTENSION HTML SHIM INJECTION ==================== */
  function buildInjectedExtensionHtml(rawHtml, folder, contextType, tabId, loadGen, pagePathWithQuery) {
    const cleanFolder = String(folder || '').replace(/^\/+|\/+$/g, '');
    const baseHref = new URL('./' + cleanFolder + '/', window.location.href).href;
    const rootHref = new URL('./', window.location.href).href;
    const extOrigin = 'chrome-extension://' + getExtensionId(folder) + '/';
    const cleanPagePath = String(pagePathWithQuery || '').replace(/^\/+/, '');
    const rewrittenHtml = rewriteExtensionAssetHtml(rawHtml, cleanFolder, baseHref, rootHref);

    const shimCode =
      '(function(){' +
        'var folder=' + JSON.stringify(folder) + ';' +
        'var cleanFolder=' + JSON.stringify(cleanFolder) + ';' +
        'var ctx=' + JSON.stringify(contextType) + ';' +
        'var tabId=' + JSON.stringify(tabId) + ';' +
        'var loadGen=' + JSON.stringify(loadGen) + ';' +
        'var rootHref=' + JSON.stringify(rootHref) + ';' +
        'var baseHref=' + JSON.stringify(baseHref) + ';' +
        'var extOrigin=' + JSON.stringify(extOrigin) + ';' +
        'var pageRel=' + JSON.stringify(cleanPagePath) + ';' +
        'if(pageRel){try{window.history.replaceState(null,"",baseHref+pageRel);}catch(e){}}' +
        'if(window.parent && window.parent.__CHROME_WORKBENCH__){' +
          'window.chrome = window.parent.__CHROME_WORKBENCH__.createChromeApi(folder, ctx, window, tabId, loadGen);' +
        '}' +
        'var emitPopupDiag = function(kind, data){' +
          'if(ctx === "popup" && window.parent && window.parent.__CHROME_WORKBENCH__ && window.parent.__CHROME_WORKBENCH__.reportPopupDiag){' +
            'window.parent.__CHROME_WORKBENCH__.reportPopupDiag(kind, data);' +
          '}' +
        '};' +
        'var origOpen = window.open;' +
        'window.open = function(url, target, features){' +
          'if(window.parent && window.parent.__CHROME_WORKBENCH__){' +
            'return window.parent.__CHROME_WORKBENCH__.handleWindowOpen(url, folder);' +
          '}' +
          'return typeof origOpen==="function" ? origOpen.apply(this, arguments) : null;' +
        '};' +
        'var origFetch = window.fetch;' +
        'if(typeof origFetch === "function"){' +
          'var wrappedFetch = function(input, init){' +
            'if(typeof input === "string"){' +
              'var trimmedIn = input.trim();' +
              'if(trimmedIn.indexOf(extOrigin) === 0){' +
                'try{ input = new URL(trimmedIn.slice(extOrigin.length).replace(/^\\/+/, ""), baseHref).href; }catch(e){}' +
              '} else if(cleanFolder && (trimmedIn.indexOf("./" + cleanFolder + "/") === 0 || trimmedIn.indexOf("/" + cleanFolder + "/") === 0)){' +
                'try{ input = new URL(trimmedIn.replace(/^\\.?\\//, ""), rootHref).href; }catch(e){}' +
              '} else if(trimmedIn.charAt(0) === "/" && trimmedIn.indexOf("//") !== 0){' +
                'try{ input = new URL(trimmedIn.replace(/^\\/+/, ""), baseHref).href; }catch(e){}' +
              '} else if(trimmedIn && !/^(?:[a-z][a-z0-9+.-]*:|\\/\\/|#)/i.test(trimmedIn)){' +
                'try{ input = new URL(trimmedIn, baseHref).href; }catch(e){}' +
              '}' +
            '}' +
            'var reqUrl = typeof input === "string" ? input : (input && (input.url || input.href) ? String(input.url || input.href) : "");' +
            'var reqMethod = init && init.method ? String(init.method).toUpperCase() : "GET";' +
            'if(ctx === "popup" && reqMethod === "GET" && reqUrl.indexOf("https://firestore.googleapis.com/") === 0){' +
              'var t0 = Date.now();' +
              'var limitMs = 750;' +
              'var shortUrl = reqUrl.replace(/^https:\\/\\/firestore\\.googleapis\\.com\\/v1\\/projects\\/[^/]+\\/databases\\/\\(default\\)\\/documents\\//, "");' +
              'emitPopupDiag("fetch.start", { url: shortUrl, timeoutMs: limitMs });' +
              'var fastAc = typeof AbortController === "function" ? new AbortController() : null;' +
              'var callerSig = init && init.signal;' +
              'var nextInit = init ? Object.assign({}, init) : {};' +
              'if(fastAc){' +
                'if(callerSig){' +
                  'if(callerSig.aborted){ fastAc.abort(); }' +
                  'else{ callerSig.addEventListener("abort", function(){ fastAc.abort(); }, { once: true }); }' +
                '}' +
                'nextInit.signal = fastAc.signal;' +
              '}' +
              'var makeTimeoutErr = function(phase){' +
                'var te = new Error("Firestore popup auto-pull timeout (" + limitMs + "ms, phase=" + phase + ")");' +
                'te.name = "AbortError";' +
                'return te;' +
              '};' +
              'var raceWithDeadline = function(p, phase){' +
                'var rem = Math.max(20, limitMs - (Date.now() - t0));' +
                'var tid = null;' +
                'var timeoutPromise = new Promise(function(_, reject){' +
                  'tid = setTimeout(function(){' +
                    'if(fastAc){ try{ fastAc.abort(); }catch(e){} }' +
                    'emitPopupDiag("fetch.timeout", { url: shortUrl, phase: phase, ms: Date.now() - t0 });' +
                    'reject(makeTimeoutErr(phase));' +
                  '}, rem);' +
                '});' +
                'return Promise.race([' +
                  'Promise.resolve(p).then(function(val){' +
                    'clearTimeout(tid);' +
                    'return val;' +
                  '}, function(err){' +
                    'clearTimeout(tid);' +
                    'throw err;' +
                  '}),' +
                  'timeoutPromise' +
                ']);' +
              '};' +
              'var fetchPromise;' +
              'try{' +
                'fetchPromise = origFetch.call(window, input, nextInit);' +
              '}catch(syncErr){' +
                'emitPopupDiag("fetch.error", { url: shortUrl, message: syncErr && syncErr.message ? syncErr.message : String(syncErr), ms: Date.now() - t0 });' +
                'return Promise.reject(syncErr);' +
              '}' +
              'return raceWithDeadline(fetchPromise, "headers").then(function(res){' +
                'emitPopupDiag("fetch.headers", { url: shortUrl, status: res.status, ok: res.ok, ms: Date.now() - t0 });' +
                'if(res && typeof res.json === "function"){' +
                  'var origJson = res.json.bind(res);' +
                  'res.json = function(){' +
                    'return raceWithDeadline(origJson(), "body").then(function(data){' +
                      'emitPopupDiag("fetch.done", { url: shortUrl, status: res.status, ms: Date.now() - t0 });' +
                      'return data;' +
                    '});' +
                  '};' +
                '}' +
                'if(res && typeof res.text === "function"){' +
                  'var origText = res.text.bind(res);' +
                  'res.text = function(){' +
                    'return raceWithDeadline(origText(), "body");' +
                  '};' +
                '}' +
                'return res;' +
              '}, function(err){' +
                'if(!err || err.name !== "AbortError"){' +
                  'emitPopupDiag("fetch.error", { url: shortUrl, message: err && err.message ? err.message : String(err), ms: Date.now() - t0 });' +
                '}' +
                'throw err;' +
              '});' +
            '}' +
            'if(ctx === "popup"){' +
              'emitPopupDiag("fetch.other", { method: reqMethod, url: reqUrl.slice(0, 140) });' +
            '}' +
            'return origFetch.call(window, input, init);' +
          '};' +
          'window.fetch = wrappedFetch;' +
          'if(typeof globalThis !== "undefined"){ try{ globalThis.fetch = wrappedFetch; }catch(e){} }' +
        '}' +
        'window.addEventListener("error", function(ev){' +
          'var tgt = ev && ev.target;' +
          'if(tgt && (tgt.tagName === "SCRIPT" || tgt.tagName === "LINK")){' +
            'var assetUrl = tgt.src || tgt.href || "";' +
            'if(window.parent && window.parent.__CHROME_WORKBENCH__ && window.parent.__CHROME_WORKBENCH__.reportError){' +
              'window.parent.__CHROME_WORKBENCH__.reportError(ctx, "Gagal memuat aset " + tgt.tagName.toLowerCase() + ": " + assetUrl, assetUrl);' +
            '}' +
            'return;' +
          '}' +
          'if(window.parent && window.parent.__CHROME_WORKBENCH__ && window.parent.__CHROME_WORKBENCH__.reportError){' +
            'window.parent.__CHROME_WORKBENCH__.reportError(ctx, ev && ev.message ? ev.message : "Script error", ev && ev.filename ? ev.filename : "");' +
          '}' +
        '}, true);' +
        'window.addEventListener("unhandledrejection", function(ev){' +
          'if(window.parent && window.parent.__CHROME_WORKBENCH__ && window.parent.__CHROME_WORKBENCH__.reportError){' +
            'var r = ev && ev.reason;' +
            'var msg = r && r.message ? r.message : String(r || "Unhandled rejection");' +
            'window.parent.__CHROME_WORKBENCH__.reportError(ctx, msg, "");' +
          '}' +
        '});' +
        'var isFilePickerTarget = function(target){' +
          'if(!target || !target.closest) return false;' +
          'if(target.closest("input[type=\\"file\\"]")) return true;' +
          'var lbl = target.closest("label");' +
          'if(lbl){' +
            'if(lbl.querySelector("input[type=\\"file\\"]")) return true;' +
            'var fid = lbl.getAttribute("for");' +
            'if(fid){ var fel = document.getElementById(fid); if(fel && fel.type === "file") return true; }' +
          '}' +
          'return false;' +
        '};' +
        'if(typeof HTMLInputElement !== "undefined" && HTMLInputElement.prototype && typeof HTMLInputElement.prototype.click === "function"){' +
          'var origInputClick = HTMLInputElement.prototype.click;' +
          'HTMLInputElement.prototype.click = function(){' +
            'if(this && this.type === "file" && window.parent && window.parent.__CHROME_WORKBENCH__ && window.parent.__CHROME_WORKBENCH__.notifyFilePickerStart){' +
              'window.parent.__CHROME_WORKBENCH__.notifyFilePickerStart();' +
            '}' +
            'return origInputClick.apply(this, arguments);' +
          '};' +
        '}' +
        'document.addEventListener("pointerdown", function(e){' +
          'if(isFilePickerTarget(e.target) && window.parent && window.parent.__CHROME_WORKBENCH__ && window.parent.__CHROME_WORKBENCH__.notifyFilePickerStart){' +
            'window.parent.__CHROME_WORKBENCH__.notifyFilePickerStart();' +
          '}' +
          'if(ctx !== "popup" && window.parent && window.parent.__CHROME_WORKBENCH__ && window.parent.__CHROME_WORKBENCH__.notifyOutsidePopupInteraction){' +
            'window.parent.__CHROME_WORKBENCH__.notifyOutsidePopupInteraction();' +
          '}' +
        '}, true);' +
        'document.addEventListener("click", function(e){' +
          'if(isFilePickerTarget(e.target) && window.parent && window.parent.__CHROME_WORKBENCH__ && window.parent.__CHROME_WORKBENCH__.notifyFilePickerStart){' +
            'window.parent.__CHROME_WORKBENCH__.notifyFilePickerStart();' +
          '}' +
          'var a = e.target && e.target.closest ? e.target.closest("a[href]") : null;' +
          'if(!a) return;' +
          'if(a.hasAttribute("download")) return;' +
          'var href = a.getAttribute("href") || "";' +
          'if(window.parent && window.parent.__CHROME_WORKBENCH__ && window.parent.__CHROME_WORKBENCH__.handleExtensionLinkClick(href, a.getAttribute("target"))){' +
            'e.preventDefault();' +
          '}' +
        '}, true);' +
        'if(ctx === "popup"){' +
          'var boundClickButtons = typeof WeakSet === "function" ? new WeakSet() : null;' +
          'var delegatedClickTargets = typeof Set === "function" ? new Set() : null;' +
          'var replayingButtons = typeof WeakSet === "function" ? new WeakSet() : null;' +
          'var queuedEarlyButtons = typeof Set === "function" ? new Set() : null;' +
          'var trackedBindIds = {"theme-toggle-btn":1,"open-options-btn":1,"dry-run-btn":1,"execute-btn":1};' +
          'var origAddEventListener = typeof EventTarget !== "undefined" && EventTarget.prototype && EventTarget.prototype.addEventListener;' +
          'var nativeBtnClick = (typeof HTMLElement !== "undefined" && HTMLElement.prototype && typeof HTMLElement.prototype.click === "function") ? HTMLElement.prototype.click : null;' +
          'var shimOn = function(target, ev, fn, opts){' +
            'if(typeof origAddEventListener === "function") return origAddEventListener.call(target, ev, fn, opts);' +
            'if(target && typeof target.addEventListener === "function") return target.addEventListener(ev, fn, opts);' +
          '};' +
          'var isButtonClickBound = function(btn){' +
            'if(!btn) return false;' +
            'if(typeof btn.onclick === "function") return true;' +
            'if(boundClickButtons && boundClickButtons.has(btn)) return true;' +
            'if(delegatedClickTargets && delegatedClickTargets.size > 0){' +
              'for(var it = delegatedClickTargets.values(), step = it.next(); !step.done; step = it.next()){' +
                'var node = step.value;' +
                'if(node === window || node === document || node === document.documentElement || node === document.body) return true;' +
                'if(node && typeof node.contains === "function" && node.contains(btn)) return true;' +
              '}' +
            '}' +
            'return false;' +
          '};' +
          'var safeReplayButton = function(targetBtn, sourceMode){' +
            'if(!targetBtn || !targetBtn.isConnected || targetBtn.disabled) return;' +
            'if(replayingButtons && replayingButtons.has(targetBtn)) return;' +
            'if(queuedEarlyButtons) queuedEarlyButtons.delete(targetBtn);' +
            'if(replayingButtons) replayingButtons.add(targetBtn);' +
            'emitPopupDiag("button.replayed", { id: targetBtn.id || "(tanpa-id)", source: sourceMode || "direct", readyState: document.readyState });' +
            'try{' +
              'if(nativeBtnClick){ nativeBtnClick.call(targetBtn); }' +
              'else if(typeof targetBtn.click === "function"){ targetBtn.click(); }' +
            '}finally{' +
              'if(replayingButtons) replayingButtons.delete(targetBtn);' +
            '}' +
          '};' +
          'if(typeof origAddEventListener === "function" && boundClickButtons){' +
            'EventTarget.prototype.addEventListener = function(type, listener, options){' +
              'var res = origAddEventListener.call(this, type, listener, options);' +
              'if(type === "click" && typeof listener === "function"){' +
                'if(this && this.tagName === "BUTTON"){' +
                  'boundClickButtons.add(this);' +
                  'if(this.id && trackedBindIds[this.id]){' +
                    'emitPopupDiag("listeners.bound", { id: this.id, mode: "direct", disabled: Boolean(this.disabled), readyState: document.readyState });' +
                  '}' +
                  'if(queuedEarlyButtons && queuedEarlyButtons.has(this)){' +
                    'queuedEarlyButtons.delete(this);' +
                    '(function(b){ setTimeout(function(){ safeReplayButton(b, "direct"); }, 0); })(this);' +
                  '}' +
                '} else if(this === window || this === document || (this && typeof this.querySelectorAll === "function")){' +
                  'if(delegatedClickTargets) delegatedClickTargets.add(this);' +
                  'var scopeId = this === window ? "window" : this === document ? "document" : (this.id || this.tagName || "container");' +
                  'emitPopupDiag("listeners.bound", { id: scopeId, mode: "delegation", readyState: document.readyState });' +
                  'if(queuedEarlyButtons && queuedEarlyButtons.size > 0){' +
                    'var scopeNode = this;' +
                    'Array.from(queuedEarlyButtons).forEach(function(qBtn){' +
                      'if(scopeNode === window || scopeNode === document || (typeof scopeNode.contains === "function" && scopeNode.contains(qBtn))){' +
                        'queuedEarlyButtons.delete(qBtn);' +
                        'setTimeout(function(){ safeReplayButton(qBtn, "delegation"); }, 0);' +
                      '}' +
                    '});' +
                  '}' +
                '}' +
              '}' +
              'return res;' +
            '};' +
          '}' +
          'emitPopupDiag("readyState", { phase: "shim_init", readyState: document.readyState });' +
          'shimOn(document, "DOMContentLoaded", function(){' +
            'emitPopupDiag("readyState", { phase: "DOMContentLoaded", readyState: document.readyState, buttonCount: document.querySelectorAll("button").length });' +
          '});' +
          'shimOn(window, "load", function(){' +
            'var disabledIds = Array.from(document.querySelectorAll("button")).filter(function(b){ return b.disabled; }).map(function(b){ return b.id || (b.textContent || "").trim(); });' +
            'emitPopupDiag("readyState", { phase: "load", readyState: document.readyState, disabledButtons: disabledIds });' +
            'if(queuedEarlyButtons && queuedEarlyButtons.size > 0){' +
              'Array.from(queuedEarlyButtons).forEach(function(qBtn){' +
                'if(isButtonClickBound(qBtn)){' +
                  'queuedEarlyButtons.delete(qBtn);' +
                  'setTimeout(function(){ safeReplayButton(qBtn, "onclick-load"); }, 0);' +
                '}' +
              '});' +
            '}' +
          '});' +
          'shimOn(window, "keydown", function(e){' +
            'if(e && e.key === "Escape" && window.parent && window.parent.__CHROME_WORKBENCH__ && window.parent.__CHROME_WORKBENCH__.closePopupOnEscape){' +
              'window.parent.__CHROME_WORKBENCH__.closePopupOnEscape();' +
            '}' +
          '});' +
          '["pointerdown", "click"].forEach(function(evName){' +
            'shimOn(document, evName, function(e){' +
              'var btn = e.target && e.target.closest ? e.target.closest("button") : null;' +
              'if(!btn) return;' +
              'var isReplaying = Boolean(replayingButtons && replayingButtons.has(btn));' +
              'var isBound = isButtonClickBound(btn);' +
              'emitPopupDiag("button." + evName, {' +
                'id: btn.id || "(tanpa-id)",' +
                'text: (btn.textContent || "").trim().slice(0, 32),' +
                'disabled: Boolean(btn.disabled),' +
                'listenerBound: isBound,' +
                'replayed: isReplaying,' +
                'readyState: document.readyState' +
              '});' +
              'if(evName === "click" && !btn.disabled && !isBound && !isReplaying){' +
                'if(queuedEarlyButtons && !queuedEarlyButtons.has(btn)){' +
                  'queuedEarlyButtons.add(btn);' +
                  'emitPopupDiag("button.queued", {' +
                    'id: btn.id || "(tanpa-id)",' +
                    'readyState: document.readyState,' +
                    'note: "Listener klik masih menunggu inisialisasi; akan dijalankan otomatis."' +
                  '});' +
                '}' +
              '}' +
            '}, { capture: true, passive: true });' +
          '});' +
        '}' +
      '})();';

    const injectionTags =
      '<base href="' + baseHref.replace(/"/g, '&quot;') + '">' +
      '<script>' + shimCode + '<\/script>';

    if (/<head[^>]*>/i.test(rewrittenHtml)) {
      return rewrittenHtml.replace(/<head([^>]*)>/i, '<head$1>' + injectionTags);
    }
    if (/<html[^>]*>/i.test(rewrittenHtml)) {
      return rewrittenHtml.replace(/<html([^>]*)>/i, '<html$1><head>' + injectionTags + '</head>');
    }
    return '<!doctype html><html><head>' + injectionTags + '</head><body>' + rewrittenHtml + '</body></html>';
  }

  window.__WORKBENCH_SIMS__ = {
    INTERNAL_TARGET_URL: INTERNAL_TARGET_URL,
    INTERNAL_TARGET_ALIASES: INTERNAL_TARGET_ALIASES,
    NEWTAB_URL: NEWTAB_URL,
    INITIAL_VUE_ROWS: INITIAL_VUE_ROWS,
    escapeHtml: escapeHtml,
    getExtensionId: getExtensionId,
    resolveExtAssetUrl: resolveExtAssetUrl,
    rewriteExtensionAssetHtml: rewriteExtensionAssetHtml,
    buildNewTabHtml: buildNewTabHtml,
    buildTargetWebHtml: buildTargetWebHtml,
    buildInjectedExtensionHtml: buildInjectedExtensionHtml
  };
})();
