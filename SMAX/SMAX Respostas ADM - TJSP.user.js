// ==UserScript==
// @name         SMAX Respostas ADM - TJSP
// @namespace    https://github.com/rsalvessap/SMAX-Respostas
// @version      1.41
// @description  [ADM] Módulo de respostas para o SMAX TJSP — versão de desenvolvimento
// @author       rsalvessap
// @match        https://suporte.tjsp.jus.br/saw/*
// @match        https://eproc1g.tjsp.jus.br/eproc/controlador.php*
// @run-at       document-start
// @grant        GM_addStyle
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_xmlhttpRequest
// @grant        unsafeWindow
// @connect      raw.githubusercontent.com
// @connect      api.github.com
// @connect      rlcbmrjkojopipiwpktf.supabase.co
// @noframes
// @downloadURL  https://github.com/rsalvessap/SMAX-Respostas/raw/refs/heads/master/SMAX/SMAX%20Respostas%20ADM%20-%20TJSP.user.js
// @updateURL    https://github.com/rsalvessap/SMAX-Respostas/raw/refs/heads/master/SMAX/SMAX%20Respostas%20ADM%20-%20TJSP.user.js
// @homepageURL  https://github.com/rsalvessap/SMAX-Respostas
// @supportURL   https://github.com/rsalvessap/SMAX-Respostas/issues
// ==/UserScript==

(() => {
  'use strict';

  if (window.top && window.top !== window.self) return;

  // Código SMAX roda apenas no domínio do SMAX
  if (window.location.hostname !== 'suporte.tjsp.jus.br') return;

  /* Supabase — Gerenciador de Chamados (chave pública exposta no bundle do app) */
  const SMAX_SB_URL = 'https://rlcbmrjkojopipiwpktf.supabase.co';
  const SMAX_SB_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InJsY2Jtcmprb2pvcGlwaXdwa3RmIiwicm9sZSI6ImFub24iLCJpYXQiOjE3Nzg3MzI0MTksImV4cCI6MjA5NDMwODQxOX0.Ha4xRbFvbgb2yO64ga3dV8KrNGRgbV7zWFXc5bYHdeQ';

  const SMAX_TOOLKIT_VERSION = '1.41';
  const SMAX_TENANT_ID = '213963628';
  console.log('%c[SMAX Respostas ADM] v' + SMAX_TOOLKIT_VERSION + ' carregado', 'color:#f59e0b;font-weight:bold;font-size:13px;');

  const pageWindow = typeof unsafeWindow !== 'undefined' ? unsafeWindow : window;
  const getPageCKEditor = () => (pageWindow && pageWindow.CKEDITOR ? pageWindow.CKEDITOR : null);

  /* =========================================================
   * Preferences
   * =======================================================*/
  const PrefStore = (() => {
    const defaults = {
      nameGroups: {},
      ausentes: [],
      enableRealWrites: true,
      defaultGlobalChangeId: '',
      myPersonId: '',
      myPersonName: '',
      sharedConfigUrl: 'https://raw.githubusercontent.com/rsalvessap/SMAX-TOOLS/master/shared-config.json',
      githubToken: '',
      forwardingButtonsRaw: JSON.stringify([
        { label: 'STI \u2013 Migra\u00e7\u00e3o', text: 'Encaminhado para STI \u2013 Migra\u00e7\u00e3o.' },
        { label: 'N3',            text: 'Encaminhado para N3.' },
        { label: 'SPI',           text: 'Encaminhado para SPI.' },
        { label: 'Devolu\u00e7\u00e3o SAJ', text: 'Devolvido ao SAJ.' },
      ]),
      teamsConfigRaw: JSON.stringify([
        {
          id: 'jec',
          name: 'JEC / JUIZADO',
          priority: 10,
          matchers: [

          ],
          workers: []
        },
        {
          id: 'geral',
          name: 'GERAL',
          priority: 1,
          isDefault: true,
          matchers: [],
          workers: []
        }
      ]),
      teamSignaturesRaw: '{}',
      ackMessageTemplate: 'Prezado(a) Solicitante,\nInformamos que a solicitação foi recebida e está sendo analisada com a devida prioridade.\nAs atualizações serão comunicadas por este canal.',
    };

    const state = JSON.parse(JSON.stringify(defaults));

    const load = () => {
      try {
        const saved = GM_getValue('smax_prefs');
        if (!saved) return;
        const parsed = JSON.parse(saved);
        Object.assign(state, defaults, parsed || {});
        // Migrar ackMessageTemplate de HTML para texto puro (versões ≤2.90)
        if (state.ackMessageTemplate && /<[^>]+>/.test(state.ackMessageTemplate)) {
          state.ackMessageTemplate = state.ackMessageTemplate
            .replace(/<br\s*\/?>/gi, '\n')
            .replace(/<\/p>\s*<p[^>]*>/gi, '\n')
            .replace(/<[^>]+>/g, '')
            .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
            .replace(/\{nome\}/gi, 'Solicitante')
            .trim();
        }
        console.log('[SMAX] Preferences loaded:', state);
      } catch (err) {
        console.warn('[SMAX] Failed to load preferences:', err);
      }
    };

    const save = () => {
      try {
        GM_setValue('smax_prefs', JSON.stringify(state));
        console.log('[SMAX] Preferences saved:', state);
      } catch (err) {
        console.error('[SMAX] Failed to save preferences:', err);
      }
    };

    load();
    return { state, save, defaults };
  })();

  const prefs = PrefStore.state;
  const savePrefs = PrefStore.save;

  /* =========================================================
   * PersonalStore — configurações pessoais (não compartilhadas)
   * Cada usuário tem seus próprios valores; não entra no export
   * de config da equipe (CONFIG_KEYS).
   * Inclui: cores por servidor, detratores, destaques (futuro).
   * =======================================================*/
  const PersonalStore = (() => {
    const STORAGE_KEY = 'smax_personal_prefs';
    const defaults = {
      myDestaque:  [],  // [{ id, name }] — usuários em destaque (pessoal)
      themeMode:   'dark', // 'dark' | 'light'
      personalSignatures: [],  // [{ name: string, html: string }]
    };

    const state = JSON.parse(JSON.stringify(defaults));

    const load = () => {
      try {
        const saved = GM_getValue(STORAGE_KEY);
        if (!saved) return;
        const parsed = JSON.parse(saved);
        // One-time migration from old key name
        if (Array.isArray(parsed.myDetratores) && !parsed.myDestaque) {
          parsed.myDestaque = parsed.myDetratores;
          delete parsed.myDetratores;
        }
        // Migration: string[] → [{id, name}]
        if (Array.isArray(parsed.myDestaque) && parsed.myDestaque.length > 0 && typeof parsed.myDestaque[0] === 'string') {
          parsed.myDestaque = parsed.myDestaque.map(name => ({ id: '', name }));
        }
        Object.assign(state, defaults, parsed || {});
      } catch (err) {
        console.warn('[SMAX] PersonalStore load error:', err);
      }
    };

    const save = () => {
      try { GM_setValue(STORAGE_KEY, JSON.stringify(state)); }
      catch (err) { console.error('[SMAX] PersonalStore save error:', err); }
    };

    load();
    return { state, save };
  })();

  const personal     = PersonalStore.state;
  const savePersonal = PersonalStore.save;

  /* =========================================================
   * SignatureManager — assinaturas configuráveis por equipe e pessoais
   * =======================================================*/
  const SignatureManager = {
    getTeamSignatures() {
      try { return JSON.parse(prefs.teamSignaturesRaw || '{}'); } catch { return {}; }
    },
    saveTeamSignatures(obj) {
      prefs.teamSignaturesRaw = JSON.stringify(obj || {});
      PrefStore.save();
    },
    getPersonalSignatures() {
      return Array.isArray(personal.personalSignatures) ? personal.personalSignatures : [];
    },
    savePersonalSignatures(arr) {
      personal.personalSignatures = arr;
      savePersonal();
    },
    buildSignatureList() {
      const list = [];
      const teamSigs = this.getTeamSignatures();
      // TeamsConfig pode não estar disponível ainda — guard
      const allTeams = (typeof TeamsConfig !== 'undefined' && TeamsConfig.getTeams) ? TeamsConfig.getTeams() : [];
      allTeams.forEach(t => {
        const html = teamSigs[t.id];
        if (html && html.trim()) list.push({ label: t.name || t.id, html, source: 'team' });
      });
      this.getPersonalSignatures().forEach(s => {
        if (s.html && s.html.trim()) list.push({ label: s.name || 'Assinatura pessoal', html: s.html, source: 'personal' });
      });
      return list;
    },
    _ensureBr(html) {
      if (!/<(p|br|div|li|ul|ol|h[1-6])\b/i.test(html)) return html.replace(/\n/g, '<br>');
      return html;
    },
    appendToContenteditable(editor, sigHtml) {
      if (!editor || !sigHtml) return;
      sigHtml = this._ensureBr(sigHtml);
      const sigText = sigHtml.replace(/<[^>]+>/g, '').trim().slice(0, 60);
      if (sigText && (editor.textContent || '').includes(sigText)) return;
      editor.focus();
      const sel = window.getSelection();
      const range = document.createRange();
      range.selectNodeContents(editor);
      range.collapse(false);
      sel.removeAllRanges();
      sel.addRange(range);
      document.execCommand('insertHTML', false, sigHtml);
    },
    appendToCKEditor(instance, sigHtml) {
      if (!instance || !sigHtml) return;
      sigHtml = this._ensureBr(sigHtml);
      const current = instance.getData() || '';
      const sigText = sigHtml.replace(/<[^>]+>/g, '').trim().slice(0, 60);
      if (sigText && current.includes(sigText)) return;
      instance.setData(current + sigHtml);
    }
  };

  /* =========================================================
   * ThemeManager — light / dark mode
   * =======================================================*/
  const ThemeManager = (() => {
    const MODES = ['dark', 'gray', 'light'];
    const ICONS  = { dark: '☀️', gray: '🌓', light: '🌙' };
    const TITLES = { dark: 'Mudar para modo cinza', gray: 'Mudar para modo claro', light: 'Mudar para modo escuro' };
    const apply = (mode) => {
      const m = MODES.includes(mode) ? mode : 'dark';
      document.documentElement.dataset.smaxTheme = m;
      document.body.dataset.smaxTheme = m;
      personal.themeMode = m;
      savePersonal();
      const btn = document.getElementById('smax-theme-toggle-btn');
      if (btn) {
        btn.textContent = ICONS[m];
        btn.title = TITLES[m];
      }
      document.querySelectorAll('#smax-theme-toggle-hud').forEach(b => {
        b.textContent = ICONS[m];
      });
    };
    const toggle = () => {
      const idx = MODES.indexOf(personal.themeMode);
      apply(MODES[(idx + 1) % MODES.length]);
    };
    const init = () => apply(MODES.includes(personal.themeMode) ? personal.themeMode : 'dark');
    return { apply, toggle, init };
  })();

  /* =========================================================
   * Activity Log (persistent workload tracking)
   * =======================================================*/
  const ActivityLog = (() => {
    const STORAGE_KEY = 'smax_activity_log';
    const MAX_ENTRIES = 5000;
    let entries = [];
    let syncFailCount = 0;

    const load = () => {
      try {
        const saved = GM_getValue(STORAGE_KEY);
        if (!saved) return;
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          entries = parsed;
          console.log('[SMAX] Activity log loaded:', entries.length, 'entries');
        }
      } catch (err) {
        console.warn('[SMAX] Failed to load activity log:', err);
      }
    };

    const save = () => {
      try {
        // Auto-prune oldest entries if over limit
        if (entries.length > MAX_ENTRIES) {
          entries = entries.slice(entries.length - MAX_ENTRIES);
        }
        GM_setValue(STORAGE_KEY, JSON.stringify(entries));
      } catch (err) {
        console.error('[SMAX] Failed to save activity log:', err);
      }
    };

    // ── Supabase sync ──────────────────────────────────────────
    const SB_WRITE_HEADERS = {
      apikey:          SMAX_SB_KEY,
      Authorization:   `Bearer ${SMAX_SB_KEY}`,
      'Content-Type':  'application/json',
      'Accept-Profile':'public',
      'Prefer':        'return=minimal,resolution=ignore-duplicates',
    };
    const SB_READ_HEADERS = {
      apikey:          SMAX_SB_KEY,
      Authorization:   `Bearer ${SMAX_SB_KEY}`,
      'Accept-Profile':'public',
    };

    let _sbHasTicketSubject = true; // assume coluna existe; desativa se 400
    const syncToSupabase = (entry) => {
      try {
        const equipeId = GM_getValue('smax_gerenciador_equipe_id', null);
        const row = {
          ts:               entry.ts,
          ticket_id:        entry.ticketId,
          relevant_work:    entry.relevantWork  || null,
          answered:         !!entry.answered,
          assigned:         !!entry.assigned,
          assigned_to:      entry.assignedTo    || null,
          global_assigned:  !!entry.globalAssigned,
          global_change_id: entry.globalChangeId || null,
          transferred:      !!entry.transferred,
          transferred_to:   entry.transferredTo  || null,
          used_script:      !!entry.usedScript,
          user_name:        entry.user           || null,
          equipe_id:        equipeId             || null,
          success:          entry.success !== false,
        };
        if (_sbHasTicketSubject) row.ticket_subject = entry.ticketSubject || null;
        const sbWriteCtrl = new AbortController();
        const sbWriteTimer = setTimeout(() => sbWriteCtrl.abort(), 8000);
        fetch(`${SMAX_SB_URL}/rest/v1/smax_activity_log`, {
          method:  'POST',
          headers: SB_WRITE_HEADERS,
          body:    JSON.stringify(row),
          signal:  sbWriteCtrl.signal,
        }).then(resp => {
          clearTimeout(sbWriteTimer);
          if (resp && !resp.ok && resp.status === 400 && _sbHasTicketSubject) {
            // Coluna ticket_subject provavelmente não existe — retentar sem ela
            _sbHasTicketSubject = false;
            delete row.ticket_subject;
            fetch(`${SMAX_SB_URL}/rest/v1/smax_activity_log`, {
              method: 'POST', headers: SB_WRITE_HEADERS,
              body: JSON.stringify(row)
            }).catch(() => { syncFailCount++; });
          }
        }).catch(e => { clearTimeout(sbWriteTimer); syncFailCount++; console.warn('[SMAX] ActivityLog Supabase sync failed:', e); });
      } catch (e) {
        syncFailCount++;
        console.warn('[SMAX] ActivityLog syncToSupabase error:', e);
      }
    };

    const fetchFromSupabase = async (fromTs, toTs) => {
      const equipeId = GM_getValue('smax_gerenciador_equipe_id', null);
      const eqFilter = equipeId ? `&equipe_id=eq.${encodeURIComponent(equipeId)}` : '';
      const url = `${SMAX_SB_URL}/rest/v1/smax_activity_log`
        + `?ts=gte.${fromTs}&ts=lte.${toTs}&order=ts.asc&limit=10000${eqFilter}`;
      const sbReadCtrl = new AbortController();
      const sbReadTimer = setTimeout(() => sbReadCtrl.abort(), 8000);
      const resp = await fetch(url, { headers: SB_READ_HEADERS, signal: sbReadCtrl.signal });
      clearTimeout(sbReadTimer);
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const data = await resp.json();
      return (data || []).map(r => ({
        ts:             r.ts,
        ticketId:       r.ticket_id,
        ticketSubject:  r.ticket_subject   || '',
        relevantWork:   r.relevant_work    || '',
        answered:       r.answered,
        assigned:       r.assigned,
        assignedTo:     r.assigned_to      || '',
        globalAssigned: r.global_assigned,
        globalChangeId: r.global_change_id || '',
        transferred:    r.transferred,
        transferredTo:  r.transferred_to   || '',
        usedScript:     r.used_script,
        user:           r.user_name        || '',
        success:        r.success,
      }));
    };
    // ──────────────────────────────────────────────────────────

    const deriveRelevantWork = (data) => {
      // Priority: RESPONDIDO > VINCULO_GLOBAL > TRANSFERIDO > DESIGNADO > STATUS > OUTRO
      if (data.answered) return 'RESPONDIDO';
      if (data.globalAssigned) return 'VINCULO_GLOBAL';
      if (data.transferred) return 'TRANSFERIDO';
      if (data.assigned) return 'DESIGNADO';
      if (data.statusSCCDChanged) return 'STATUS';
      return 'OUTRO';
    };

    const log = (data) => {
      if (!data || !data.ticketId) return;
      const entry = {
        ts: Date.now(),
        ticketId: String(data.ticketId || ''),
        ticketSubject: data.ticketSubject || DataRepository.triageCache.get(String(data.ticketId))?.subjectText || '',
        assigned: !!data.assigned,
        assignedTo: data.assignedTo || '',
        globalAssigned: !!data.globalAssigned,
        globalChangeId: data.globalChangeId || '',
        transferred: !!data.transferred,
        transferredTo: data.transferredTo || '',
        answered: !!data.answered,
        usedScript: !!data.usedScript,
        statusSCCDChanged: !!data.statusSCCDChanged,
        statusSCCDTo: data.statusSCCDTo || '',
        relevantWork: '',
        user: data.user || prefs.myPersonName || '',
        success: data.success !== false
      };
      entry.relevantWork = deriveRelevantWork(entry);
      entries.push(entry);
      save();
      syncToSupabase(entry);
      console.log('[SMAX] Activity logged:', entry);
    };

    const formatDateBrazilian = (ts) => {
      try {
        const d = new Date(ts);
        const pad = (n) => String(n).padStart(2, '0');
        return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
      } catch {
        return '';
      }
    };

    const escapeCSV = (value) => {
      if (value == null) return '';
      const str = String(value);
      if (str.includes('"') || str.includes(',') || str.includes('\n') || str.includes('\r')) {
        return '"' + str.replace(/"/g, '""') + '"';
      }
      return str;
    };

    const exportCsv = (filterDays = null) => {
      let toExport = entries.slice();
      if (filterDays && filterDays > 0) {
        const cutoff = Date.now() - (filterDays * 24 * 60 * 60 * 1000);
        toExport = toExport.filter((e) => e.ts >= cutoff);
      }
      if (!toExport.length) {
        alert('Nenhuma entrada para exportar.');
        return;
      }
      const headers = ['Data', 'Hora', 'Chamado', 'Assunto', 'Trabalho Relevante', 'Atribuído Para', 'Global', 'Transferido Para', 'Respondido', 'Script Utilizado', 'Usuário', 'Sucesso'];
      const rows = toExport.map((e) => {
        const fullDate = formatDateBrazilian(e.ts);
        const [datePart, timePart] = fullDate.split(' ');
        const subject = e.ticketSubject || DataRepository.triageCache.get(String(e.ticketId))?.subjectText || '';
        return [
          datePart || '',
          timePart || '',
          e.ticketId,
          subject,
          e.relevantWork,
          e.assignedTo,
          e.globalChangeId,
          e.transferredTo,
          e.answered ? 'Sim' : 'Não',
          e.usedScript ? 'Sim' : 'Não',
          e.user,
          e.success ? 'Sim' : 'Não'
        ].map(escapeCSV).join(',');
      });
      const csv = '\uFEFF' + headers.join(',') + '\n' + rows.join('\n');
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
      triggerDownload(blob, 'triagem_log_padrao');
    };

    const triggerDownload = (blob, slug) => {
      const url = URL.createObjectURL(blob);
      const now = new Date();
      const pad = (n) => String(n).padStart(2, '0');
      const filename = `${slug}_${pad(now.getDate())}-${pad(now.getMonth() + 1)}-${now.getFullYear()}_${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}.csv`;
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      setTimeout(() => URL.revokeObjectURL(url), 2000);
      console.log('[SMAX] Exported CSV:', filename);
    };

    const clear = () => {
      if (!confirm('Tem certeza que deseja limpar TODO o log de atividades? Esta ação não pode ser desfeita.')) return false;
      entries = [];
      save();
      console.log('[SMAX] Activity log cleared');
      return true;
    };

    const getCount = () => entries.length;
    const getEntries = () => entries.slice();

    // Retorna Map<ticketId, globalChangeId> com o vínculo global mais recente por chamado
    const getGlobalMap = () => {
      const map = new Map();
      for (const e of entries) {
        if (e.globalAssigned && e.globalChangeId && e.ticketId) {
          map.set(String(e.ticketId), String(e.globalChangeId));
        }
      }
      return map;
    };

    load();

    const getSyncFailCount = () => syncFailCount;
    const resetSyncFailCount = () => { syncFailCount = 0; };

    return { log, exportCsv, clear, getCount, getEntries, getGlobalMap, load, fetchFromSupabase, getSyncFailCount, resetSyncFailCount };
  })();

  /* =========================================================
   * Styles
   * =======================================================*/
  GM_addStyle(`
/* ============================================================
   SMAX Toolkit — REFINO VISUAL (proposta)
   Sistema coeso: paletas unificadas por TOKEN (sem cores
   hardcoded por modulo), headers solidos cientes do tema,
   botoes/inputs/urgencia padronizados.
   Todos os seletores sao identicos ao userscript original —
   so mudam VALORES. Pronto para substituir o bloco GM_addStyle.
   ============================================================ */

/* ---------- TOKENS: LIGHT (padrao) ---------- */
:root {
  --sp-bg:#dde8f4; --sp-surface:#eef4fb; --sp-surface-2:#e3edf7; --sp-elevated:#ffffff;
  --sp-text:#14273c; --sp-text-muted:#4d6075; --sp-text-dim:#73889c;
  --sp-border:#c2d2e2; --sp-border-strong:#a6bcd2;
  --sp-accent:#0a5cc0; --sp-accent-hover:#084a9e;
  --sp-primary:#0a5cc0; --sp-primary-bg:rgba(10,92,192,.08); --sp-primary-hover:rgba(10,92,192,.14);
  --sp-sidebar-bg:#d3e1f0; --sp-sidebar-text:#2a4763; --sp-sidebar-active-bg:rgba(10,92,192,.12); --sp-sidebar-active-text:#084a9e;
  --sp-input-bg:#ffffff; --sp-input-border:#c2d2e2; --sp-input-text:#14273c;
  --sp-shadow:0 10px 34px rgba(20,40,70,.16), 0 0 0 1px rgba(20,40,70,.05) inset;
  --sp-card-bg:#ffffff;
  --sp-danger:#c0392b; --sp-danger-bg:#fdecec; --sp-danger-text:#b23427; --sp-danger-border:#e8b4ae;
  --sp-success:#15803d; --sp-success-bg:rgba(21,128,61,.10); --sp-success-text:#15803d;
  /* novos tokens compartilhados */
  --sp-header-bg:#0a5cc0; --sp-header-fg:#ffffff; --sp-header-sub:rgba(255,255,255,.78);
  --sp-header-btn:rgba(255,255,255,.16); --sp-header-btn-hover:rgba(255,255,255,.30);
  --sp-send:#15803d; --sp-send-hover:#126a33;
  --sp-ring:rgba(10,92,192,.30);
  --sp-staged:#15803d; --sp-staged-bg:rgba(21,128,61,.12);
  --sp-pending:#b45309; --sp-pending-bg:rgba(180,83,9,.12);
  --sp-on-accent:#ffffff;
  --sp-r-lg:12px; --sp-r-md:8px; --sp-r-sm:6px;
}
/* ---------- TOKENS: DARK ---------- */
[data-smax-theme="dark"] {
  --sp-bg:#0f1623; --sp-surface:#161f2e; --sp-surface-2:#1d2839; --sp-elevated:#1a2536;
  --sp-text:#e4ecf6; --sp-text-muted:#9aa7b8; --sp-text-dim:#647285;
  --sp-border:#2b3850; --sp-border-strong:#3a4a66;
  --sp-accent:#5aa6e6; --sp-accent-hover:#7cbcf0;
  --sp-primary:#5aa6e6; --sp-primary-bg:rgba(90,166,230,.12); --sp-primary-hover:rgba(90,166,230,.20);
  --sp-sidebar-bg:#0c121d; --sp-sidebar-text:#9aa7b8; --sp-sidebar-active-bg:rgba(90,166,230,.14); --sp-sidebar-active-text:#7cbcf0;
  --sp-input-bg:#131c2b; --sp-input-border:#2b3850; --sp-input-text:#e4ecf6;
  --sp-shadow:0 16px 44px rgba(0,0,0,.5), 0 0 0 1px rgba(255,255,255,.05) inset;
  --sp-card-bg:#161f2e;
  --sp-danger:#f06b6b; --sp-danger-bg:#2a1616; --sp-danger-text:#f49a9a; --sp-danger-border:#6e2424;
  --sp-success:#46c96e; --sp-success-bg:rgba(70,201,110,.12); --sp-success-text:#74e09a;
  --sp-header-bg:#16243d; --sp-header-fg:#e9f1fb; --sp-header-sub:rgba(233,241,251,.62);
  --sp-header-btn:rgba(255,255,255,.10); --sp-header-btn-hover:rgba(255,255,255,.20);
  --sp-send:#1f9d57; --sp-send-hover:#25b364;
  --sp-ring:rgba(90,166,230,.35);
  --sp-staged:#46c96e; --sp-staged-bg:rgba(70,201,110,.14);
  --sp-pending:#e0a83c; --sp-pending-bg:rgba(224,168,60,.14);
  --sp-on-accent:#ffffff;
}
/* ---------- TOKENS: GRAY ---------- */
[data-smax-theme="gray"] {
  --sp-bg:#232323; --sp-surface:#2d2d2d; --sp-surface-2:#353535; --sp-elevated:#292929;
  --sp-text:#e9e7e4; --sp-text-muted:#9a9692; --sp-text-dim:#6f6b67;
  --sp-border:#434343; --sp-border-strong:#555555;
  --sp-accent:#d4a96a; --sp-accent-hover:#e2bc84;
  --sp-primary:#d4a96a; --sp-primary-bg:rgba(212,169,106,.12); --sp-primary-hover:rgba(212,169,106,.20);
  --sp-sidebar-bg:#1d1d1d; --sp-sidebar-text:#9a9692; --sp-sidebar-active-bg:rgba(212,169,106,.14); --sp-sidebar-active-text:#e2bc84;
  --sp-input-bg:#262626; --sp-input-border:#444444; --sp-input-text:#e9e7e4;
  --sp-shadow:0 16px 44px rgba(0,0,0,.45), 0 0 0 1px rgba(255,255,255,.05) inset;
  --sp-card-bg:#2d2d2d;
  --sp-danger:#f06b6b; --sp-danger-bg:#2a1818; --sp-danger-text:#f49a9a; --sp-danger-border:#6b1e1e;
  --sp-success:#5bbf7e; --sp-success-bg:rgba(91,191,126,.12); --sp-success-text:#84d6a0;
  --sp-header-bg:#211f1c; --sp-header-fg:#ede6da; --sp-header-sub:rgba(237,230,218,.6);
  --sp-header-btn:rgba(255,255,255,.08); --sp-header-btn-hover:rgba(255,255,255,.16);
  --sp-send:#4f9e6b; --sp-send-hover:#5bb079;
  --sp-ring:rgba(212,169,106,.35);
  --sp-staged:#5bbf7e; --sp-staged-bg:rgba(91,191,126,.14);
  --sp-pending:#d6a44e; --sp-pending-bg:rgba(214,164,78,.14);
  --sp-on-accent:#1c1a16;
}

/* Custom dropdowns (shared) */
.smax-custom-dropdown-wrapper { position:relative; }
.smax-custom-dropdown-menu { display:none; position:absolute; top:calc(100% + 4px); left:0; right:0; background:var(--sp-surface); border:1px solid var(--sp-border); border-radius:var(--sp-r-md); box-shadow:var(--sp-shadow); z-index:10; max-height:220px; overflow-y:auto; }
.smax-custom-dropdown-wrapper[data-open="true"] .smax-custom-dropdown-menu { display:block; }
.smax-custom-dropdown-options { display:flex; flex-direction:column; }
.smax-custom-dropdown-item { padding:7px 10px; font-size:12px; color:var(--sp-text); cursor:pointer; transition:background .1s; border-bottom:1px solid var(--sp-border); }
.smax-custom-dropdown-item:last-child { border-bottom:none; }
.smax-custom-dropdown-item:hover { background:var(--sp-primary-hover); color:var(--sp-accent); }
.smax-custom-dropdown-item[data-selected="true"] { background:var(--sp-primary-bg); color:var(--sp-accent); font-weight:600; }
.smax-custom-dropdown-display { width:100%; border-radius:var(--sp-r-md); border:1px solid var(--sp-input-border); background:var(--sp-input-bg); color:var(--sp-input-text); font-size:12px; min-height:32px; padding:6px 12px; text-align:left; cursor:pointer; display:flex; justify-content:space-between; align-items:center; gap:8px; transition:all .15s; }
.smax-custom-dropdown-display:hover { border-color:var(--sp-accent); }
.smax-custom-chevron { font-size:11px; color:var(--sp-text-muted); }
.smax-custom-dropdown-display[data-staged="true"] { border-color:var(--sp-staged) !important; background:var(--sp-staged-bg) !important; color:var(--sp-text) !important; box-shadow:inset 0 0 0 1px var(--sp-staged) !important; }
.smax-custom-dropdown-display[data-staged="false"] { border-color:var(--sp-pending) !important; background:var(--sp-pending-bg) !important; }

/* Discussoes (shared) */
.smax-discussions-placeholder { font-size:13px; color:var(--sp-text-muted); line-height:1.5; }
.smax-discussion-card { border:1px solid var(--sp-border); border-radius:var(--sp-r-md); padding:10px 12px; background:var(--sp-elevated); display:flex; flex-direction:column; gap:8px; transition:border-color .15s, box-shadow .15s; }
.smax-discussion-card:hover { border-color:var(--sp-accent); box-shadow:0 4px 12px rgba(0,0,0,.10); }
.smax-discussion-heading { display:flex; align-items:center; justify-content:space-between; gap:8px; font-size:12px; }
.smax-discussion-title { font-weight:600; color:var(--sp-text); }
.smax-discussion-privacy { font-size:11px; text-transform:uppercase; letter-spacing:.04em; padding:1px 8px; border-radius:999px; border:1px solid var(--sp-border); color:var(--sp-text); }
.smax-discussion-card[data-privacy="PUBLIC"] .smax-discussion-privacy { background:rgba(10,92,192,.10); border-color:rgba(10,92,192,.5); color:#0a5cc0; }
.smax-discussion-card[data-privacy="INTERNAL"] .smax-discussion-privacy { background:rgba(124,58,173,.10); border-color:rgba(124,58,173,.5); color:#7c3aad; }
.smax-discussion-card[data-privacy="EXTERNAL"] .smax-discussion-privacy { background:rgba(21,128,61,.10); border-color:rgba(21,128,61,.5); color:#15803d; }
[data-smax-theme="dark"] .smax-discussion-card[data-privacy="PUBLIC"] .smax-discussion-privacy,
[data-smax-theme="gray"] .smax-discussion-card[data-privacy="PUBLIC"] .smax-discussion-privacy { background:rgba(90,166,230,.14); border-color:rgba(90,166,230,.55); color:#7cbcf0; }
[data-smax-theme="dark"] .smax-discussion-card[data-privacy="INTERNAL"] .smax-discussion-privacy,
[data-smax-theme="gray"] .smax-discussion-card[data-privacy="INTERNAL"] .smax-discussion-privacy { background:rgba(167,139,250,.14); border-color:rgba(167,139,250,.55); color:#c4b5fd; }
[data-smax-theme="dark"] .smax-discussion-card[data-privacy="EXTERNAL"] .smax-discussion-privacy,
[data-smax-theme="gray"] .smax-discussion-card[data-privacy="EXTERNAL"] .smax-discussion-privacy { background:rgba(74,222,128,.14); border-color:rgba(74,222,128,.55); color:var(--sp-success-text); }
.smax-discussion-body { font-size:13px; color:var(--sp-text); line-height:1.45; max-height:150px; overflow:auto; }
.smax-discussion-body p { margin:0 0 6px; } .smax-discussion-body p:last-child { margin-bottom:0; }
.smax-discussion-meta { font-size:11px; color:var(--sp-text-muted); }

/* Attachments (shared) */
.smax-attachment-chip { border:1px solid var(--sp-accent); border-radius:999px; padding:3px 10px; background:var(--sp-primary-bg); color:var(--sp-accent); font-size:11px; cursor:pointer; transition:all .15s; max-width:180px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.smax-attachment-chip:hover { background:var(--sp-accent); color:#fff; }
#smax-attachment-modal { position:fixed; inset:0; z-index:9999999; background:rgba(0,0,0,.85); display:none; align-items:center; justify-content:center; flex-direction:column; gap:12px; }
#smax-attachment-modal[data-visible="true"] { display:flex; }
#smax-attachment-modal img { max-width:90vw; max-height:80vh; border-radius:8px; object-fit:contain; box-shadow:0 8px 32px rgba(0,0,0,.5); }
#smax-attachment-modal > button:first-of-type { position:absolute; top:16px; right:16px; border:none; width:40px; height:40px; border-radius:50%; background:var(--sp-surface); color:var(--sp-text); font-size:22px; cursor:pointer; z-index:1; }
.smax-attachment-nav { position:absolute; top:50%; transform:translateY(-50%); border:none; width:44px; height:44px; border-radius:50%; background:rgba(255,255,255,.15); color:#fff; font-size:28px; cursor:pointer; z-index:1; display:flex; align-items:center; justify-content:center; backdrop-filter:blur(4px); transition:background .15s; }
.smax-attachment-nav:hover { background:rgba(255,255,255,.3); }
.smax-attachment-nav-prev { left:16px; }
.smax-attachment-nav-next { right:16px; }
.smax-attachment-caption { color:#fff; font-size:13px; text-align:center; max-width:80vw; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }

/* ============================================================
   RESPONSE HUD
   ============================================================ */
#smax-resp-hud-backdrop { position:fixed; inset:0; background:rgba(0,0,0,.55); z-index:999997; display:none; align-items:stretch; justify-content:stretch; overflow:hidden; }
#smax-resp-hud { position:relative; width:100%; height:100%; max-width:none; max-height:none; border-radius:0; background:var(--sp-bg); color:var(--sp-text); box-shadow:var(--sp-shadow); font-family:'Metric-Regular','Helvetica Neue',Helvetica,Arial,sans-serif; font-size:14px; display:flex; overflow:hidden; }
#smax-resp-hud-list { width:270px; flex-shrink:0; display:flex; flex-direction:column; border-right:1px solid var(--sp-border); background:var(--sp-surface-2); overflow:hidden; }
#smax-resp-hud-main { flex:1; display:flex; flex-direction:column; min-width:0; overflow:hidden; background:var(--sp-bg); }
#smax-resp-hud-body { flex:1; display:flex; min-height:0; overflow:hidden; background:var(--sp-bg); }
#smax-resp-content-area { flex:1; display:flex; flex-direction:column; padding:14px 16px; gap:12px; overflow-y:auto; min-width:0; background:var(--sp-elevated); border:1px solid var(--sp-border); border-radius:var(--sp-r-md); }
#smax-resp-detail { display:flex; flex-direction:column; flex:1; min-height:0; gap:10px; color:var(--sp-text); }

/* Header unificado */
#smax-resp-hud-header { display:flex; align-items:center; justify-content:space-between; gap:10px; padding:10px 16px; background:var(--sp-header-bg); color:var(--sp-header-fg); border-bottom:2px solid var(--sp-accent); border-radius:0; flex-shrink:0; }
#smax-resp-global-id { background:var(--sp-header-btn); border:1px solid var(--sp-header-btn-hover); color:var(--sp-header-fg); border-radius:var(--sp-r-sm); padding:5px 9px; font-size:12px; width:90px; }
#smax-resp-global-id::placeholder { color:var(--sp-header-sub); }
#smax-resp-global-link-btn { padding:5px 10px; border:1px solid var(--sp-header-btn-hover); border-radius:var(--sp-r-sm); background:var(--sp-header-btn); color:var(--sp-header-fg); font-size:11px; cursor:pointer; white-space:nowrap; transition:background .12s; }
#smax-resp-global-link-btn:hover { background:var(--sp-header-btn-hover); }

/* Filtros / lista */
#smax-resp-filter-panel { border-bottom:1px solid var(--sp-border); flex-shrink:0; display:flex; flex-direction:column; background:var(--sp-surface); }
#smax-resp-filter-header { padding:8px 12px 6px; display:flex; align-items:center; justify-content:space-between; gap:6px; }
#smax-resp-filter-criteria { padding:0 12px 10px; overflow-y:auto; max-height:38vh; }
#smax-resp-preset-bar { background:var(--sp-surface-2) !important; border-bottom:1px solid var(--sp-border) !important; }
.smax-resp-preset-pill { background:var(--sp-surface) !important; border:1px solid var(--sp-border) !important; color:var(--sp-text) !important; }
#smax-resp-count-bar, #smax-resp-num-search-bar, #smax-resp-text-filter-bar, #smax-resp-sort-bar { background:var(--sp-surface) !important; border-bottom:1px solid var(--sp-border) !important; }
#smax-resp-ticket-count { color:var(--sp-primary) !important; }
#smax-resp-num-search-input, #smax-resp-text-filter { background:var(--sp-input-bg) !important; border-color:var(--sp-input-border) !important; color:var(--sp-input-text) !important; }
#smax-resp-ticket-list { flex:1; overflow-y:auto; background:var(--sp-surface); }
.smax-resp-ticket-item { display:flex; align-items:flex-start; gap:8px; padding:9px 10px; cursor:pointer; border-bottom:1px solid var(--sp-border); transition:background .12s, border-left .1s; border-left:3px solid transparent; color:var(--sp-text); }
.smax-resp-ticket-item:hover { background:var(--sp-primary-bg); }
.smax-resp-ticket-item.active { background:var(--sp-primary-bg); border-left:3px solid var(--sp-accent); }
.smax-resp-ticket-item.smax-destaque { border-left:3px solid #f97316; }
.smax-resp-ticket-item.smax-destaque .smax-resp-ticket-id::after { content:'⭐'; margin-left:5px; font-size:10px; }
.smax-resp-ticket-cb { margin-top:2px; flex-shrink:0; accent-color:var(--sp-accent); cursor:pointer; }
.smax-resp-ticket-info { flex:1; min-width:0; }
.smax-resp-ticket-id { font-size:14px; font-weight:700; color:var(--sp-accent); }
.smax-resp-ticket-subject { font-size:13px; color:var(--sp-text); margin-top:1px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.smax-resp-ticket-status { font-size:12px; color:var(--sp-text-muted); margin-top:3px; }
.smax-resp-list-desc { font-size:11px; color:var(--sp-text-muted); margin-top:3px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.smax-sort-btn { font-size:10px; padding:3px 8px; border-radius:var(--sp-r-sm); border:1px solid var(--sp-border); background:transparent; color:var(--sp-text-muted); cursor:pointer; transition:all .12s; white-space:nowrap; line-height:1.4; }
.smax-sort-btn:hover { color:var(--sp-text); border-color:var(--sp-accent); }
.smax-sort-btn.active { background:var(--sp-primary-bg); border-color:var(--sp-accent); color:var(--sp-accent); }

/* Meta chips */
#smax-resp-meta-bar { display:flex; align-items:center; gap:6px; flex-wrap:wrap; flex-shrink:0; }
.smax-resp-meta-chip { display:inline-flex; align-items:center; gap:5px; padding:5px 11px; border-radius:999px; border:1px solid var(--sp-border); background:var(--sp-surface-2); color:var(--sp-text); font-size:11px; font-family:inherit; cursor:pointer; transition:all .15s; white-space:nowrap; max-width:260px; overflow:hidden; text-overflow:ellipsis; }
.smax-resp-meta-chip:hover { border-color:var(--sp-accent); background:var(--sp-primary-hover); color:var(--sp-accent); }
.smax-resp-meta-chip.dirty { border-color:var(--sp-pending); background:var(--sp-pending-bg); color:var(--sp-pending); }
.smax-resp-meta-chip .chip-edit { font-size:9px; opacity:.5; margin-left:2px; }

/* Descricao + solucao */
#smax-resp-desc-panel { background:var(--sp-surface); border:1px solid var(--sp-border); border-radius:var(--sp-r-md); padding:10px 12px; flex-shrink:0; }
#smax-resp-desc-content { font-size:14px; color:var(--sp-text); overflow-y:auto; min-height:40px; max-height:28vh; line-height:1.6; }
#smax-resp-solution-panel { display:flex; flex-direction:column; gap:6px; flex-shrink:0; }
.smax-resp-tb-btn { background:transparent; border:1px solid transparent; border-radius:var(--sp-r-sm); color:var(--sp-text-muted); cursor:pointer; font-size:12px; line-height:1; padding:4px 8px; transition:background .12s, color .12s; }
.smax-resp-tb-btn:hover { background:var(--sp-primary-hover); color:var(--sp-text); }
#smax-resp-solution-toolbar { display:flex; gap:2px; padding:5px 8px; background:var(--sp-surface-2); border:1px solid var(--sp-border); border-bottom:none; border-radius:var(--sp-r-md) var(--sp-r-md) 0 0; flex-wrap:wrap; align-items:center; }
.smax-resp-tb-sep { width:1px; background:var(--sp-border); margin:3px 2px; align-self:stretch; }
.smax-resp-tb-color { width:22px; height:22px; padding:0; border:1px solid var(--sp-border); border-radius:var(--sp-r-sm); cursor:pointer; background:transparent; vertical-align:middle; }
.smax-resp-tb-select { background:var(--sp-surface-2); border:1px solid var(--sp-border); border-radius:var(--sp-r-sm); color:var(--sp-text-muted); font-size:11px; padding:2px 4px; cursor:pointer; height:24px; }
.smax-resp-tb-label { display:inline-flex; align-items:center; gap:2px; cursor:pointer; font-size:11px; color:var(--sp-text-muted); }
#smax-resp-solution-editor { min-height:110px; width:100%; box-sizing:border-box; background:var(--sp-input-bg); border:1px solid var(--sp-border); border-radius:0 0 var(--sp-r-md) var(--sp-r-md); padding:12px 14px; color:var(--sp-text); font-size:14px; line-height:1.65; outline:none; font-family:inherit; transition:border-color .15s; overflow-y:auto; max-height:40vh; }
#smax-resp-solution-editor:focus { border-color:var(--sp-accent); box-shadow:0 0 0 3px var(--sp-ring); }
#smax-resp-completion-bar { display:flex; align-items:center; gap:6px; padding:5px 0 3px; flex-wrap:wrap; flex-shrink:0; }
.smax-resp-completion-btn { font-size:11px; padding:4px 11px; border-radius:var(--sp-r-sm); border:1px solid var(--sp-border); background:var(--sp-surface-2); color:var(--sp-text-muted); cursor:pointer; transition:all .15s; white-space:nowrap; }
.smax-resp-completion-btn:hover { border-color:var(--sp-success); color:var(--sp-success-text); background:var(--sp-success-bg); }
.smax-resp-completion-btn.active { border-color:var(--sp-success); color:var(--sp-success-text); background:var(--sp-success-bg); font-weight:600; }
.smax-resp-action-btn { font-size:11px; padding:4px 12px; border:1px solid var(--sp-border); border-radius:var(--sp-r-sm); background:var(--sp-surface-2); color:var(--sp-text); cursor:pointer; transition:all .12s; white-space:nowrap; }
.smax-resp-action-btn:hover { background:var(--sp-primary-hover); border-color:var(--sp-accent); color:var(--sp-accent); }
#smax-resp-attachment-row { display:flex; align-items:center; gap:8px; padding:4px 0; min-height:22px; flex-shrink:0; }
#smax-resp-status-msg { color:var(--sp-text-muted); }
#smax-resp-no-ticket { color:var(--sp-text-muted); font-size:14px; text-align:center; }

/* Discussoes (direita) */
#smax-resp-hud-discussions { width:300px; flex-shrink:0; border-left:1px solid var(--sp-border); display:flex; flex-direction:column; overflow:hidden; background:var(--sp-surface-2); }
#smax-resp-discussions-list { flex:1; overflow-y:auto; padding:8px; display:flex; flex-direction:column; gap:8px; }
.smax-resp-discussion-item { border:1px solid var(--sp-border); border-radius:var(--sp-r-md); padding:8px 10px; background:var(--sp-elevated); font-size:12px; }
.smax-resp-disc-meta { display:flex; justify-content:space-between; align-items:center; gap:6px; margin-bottom:4px; font-size:12px; color:var(--sp-text-muted); }
.smax-resp-disc-author { color:var(--sp-text); font-weight:600; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; max-width:120px; }
.smax-resp-disc-body { color:var(--sp-text); line-height:1.45; font-size:13px; max-height:80px; overflow-y:auto; }
.smax-resp-disc-body p { margin:0 0 4px; }
.smax-resp-disc-recent { border-color:var(--sp-accent) !important; background:var(--sp-primary-bg) !important; }
.smax-resp-disc-footer { display:flex; justify-content:flex-end; margin-top:5px; padding-top:4px; border-top:1px solid var(--sp-border); }
.smax-resp-disc-replicate-btn, .smax-resp-disc-expand-btn { font-size:10px; padding:2px 8px; border-radius:var(--sp-r-sm); border:1px solid var(--sp-border); background:transparent; color:var(--sp-text-muted); cursor:pointer; transition:all .12s; }
.smax-resp-disc-replicate-btn:hover:not(:disabled), .smax-resp-disc-expand-btn:hover { border-color:var(--sp-accent); color:var(--sp-accent); background:var(--sp-primary-bg); }
.smax-resp-disc-replicate-btn:disabled { opacity:.5; cursor:default; }
#smax-resp-new-disc-panel { flex-shrink:0; border-top:1px solid var(--sp-border); padding:8px; display:flex; flex-direction:column; gap:5px; }
#smax-resp-new-disc-label { font-size:11px; font-weight:600; color:var(--sp-text); text-transform:uppercase; letter-spacing:.06em; }
#smax-resp-new-disc-editor { min-height:56px; max-height:110px; overflow-y:auto; background:var(--sp-input-bg); border:1px solid var(--sp-border); border-radius:var(--sp-r-sm); color:var(--sp-text); font-size:11px; padding:5px 8px; outline:none; line-height:1.5; font-family:inherit; }
#smax-resp-new-disc-editor:empty:before { content:attr(data-placeholder); color:var(--sp-text-muted); pointer-events:none; display:block; }
#smax-resp-new-disc-editor:focus { border-color:var(--sp-accent); box-shadow:0 0 0 3px var(--sp-ring); }
.smax-resp-new-disc-footer { display:flex; align-items:center; gap:6px; }
#smax-resp-new-disc-status { font-size:10px; color:var(--sp-text-muted); flex:1; min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
#smax-resp-new-disc-to, #smax-resp-new-disc-purpose, #smax-resp-new-disc-privacy { background:var(--sp-input-bg); border:1px solid var(--sp-input-border); border-radius:var(--sp-r-sm); color:var(--sp-text); font-size:10px; padding:3px 6px; outline:none; cursor:pointer; flex-shrink:0; appearance:none; -webkit-appearance:none; }
#smax-resp-new-disc-to option, #smax-resp-new-disc-purpose option { background:var(--sp-surface); color:var(--sp-text); }
#smax-resp-new-disc-send { flex-shrink:0; padding:5px 12px; border:none; border-radius:var(--sp-r-sm); background:var(--sp-accent); color:var(--sp-on-accent); font-size:11px; font-weight:600; cursor:pointer; transition:opacity .12s; }
#smax-resp-new-disc-send:disabled { opacity:.45; cursor:default; }

/* Footer */
#smax-resp-hud-footer { padding:10px 16px; border-top:1px solid var(--sp-border); display:flex; align-items:center; justify-content:space-between; gap:10px; flex-shrink:0; background:var(--sp-surface); }

/* Field pickers */
.smax-resp-field-picker { display:none; position:absolute; z-index:999999; background:var(--sp-surface); border:1px solid var(--sp-border); border-radius:var(--sp-r-md); box-shadow:var(--sp-shadow); overflow:hidden; width:380px; }
.smax-resp-field-picker-search { display:block; width:100%; box-sizing:border-box; background:var(--sp-input-bg); border:none; border-bottom:1px solid var(--sp-border); padding:9px 12px; color:var(--sp-text); font-size:12px; outline:none; font-family:inherit; }
.smax-resp-field-picker-list { max-height:230px; overflow-y:auto; }
.smax-resp-field-picker-item { padding:7px 12px; cursor:pointer; border-bottom:1px solid var(--sp-border); font-size:12px; color:var(--sp-text); transition:background .1s; display:flex; align-items:center; gap:7px; }
.smax-resp-field-picker-item:hover { background:var(--sp-primary-hover); color:var(--sp-accent); }
.smax-resp-field-picker-item.active { color:var(--sp-accent); background:var(--sp-primary-bg); font-weight:600; }
.smax-resp-field-picker-item .fpi-sub { font-size:10px; color:var(--sp-text-muted); margin-left:auto; white-space:nowrap; }
.smax-resp-field-picker-empty { padding:10px 12px; color:var(--sp-text-muted); font-size:11px; text-align:center; }
#smax-gse-fwd-editor { min-height:80px; max-height:220px; overflow-y:auto; border:1px solid var(--sp-border); border-radius:var(--sp-r-sm); padding:7px 9px; color:var(--sp-text); font-size:12px; line-height:1.5; background:var(--sp-input-bg); outline:none; cursor:text; }
#smax-gse-fwd-editor:empty:before { content:attr(data-placeholder); color:var(--sp-text-muted); pointer-events:none; }

/* Discussion modal */
#smax-disc-modal { display:none; position:absolute; inset:0; z-index:20; background:var(--sp-surface); border-radius:inherit; flex-direction:column; overflow:hidden; color:var(--sp-text); }
#smax-disc-modal-header { display:flex; align-items:flex-start; gap:10px; padding:12px 16px; border-bottom:1px solid var(--sp-border); flex-shrink:0; }
#smax-disc-modal-author { font-size:13px; font-weight:700; color:var(--sp-text); white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
#smax-disc-modal-date { font-size:10px; color:var(--sp-text-muted); margin-top:2px; }
#smax-disc-modal-badges { display:flex; gap:4px; margin-top:5px; flex-wrap:wrap; }
.smax-disc-modal-badge { font-size:9px; padding:1px 7px; border-radius:10px; border:1px solid var(--sp-border); color:var(--sp-text-muted); background:var(--sp-surface-2); }
#smax-disc-modal-nav { display:flex; gap:4px; flex-shrink:0; margin-top:2px; }
#smax-disc-modal-nav button { padding:3px 10px; border-radius:var(--sp-r-sm); border:1px solid var(--sp-border); background:var(--sp-surface-2); color:var(--sp-text); font-size:14px; cursor:pointer; line-height:1; }
#smax-disc-modal-nav button:disabled { opacity:.3; cursor:default; }
#smax-disc-modal-zoom { display:flex; gap:4px; flex-shrink:0; margin-top:2px; align-items:center; }
#smax-disc-modal-zoom button { padding:3px 8px; border-radius:var(--sp-r-sm); border:1px solid var(--sp-border); background:var(--sp-surface-2); color:var(--sp-text); font-size:12px; font-weight:700; cursor:pointer; line-height:1; min-width:26px; }
#smax-disc-modal-zoom button:hover { border-color:var(--sp-accent); color:var(--sp-accent); }
#smax-disc-modal-zoom-label { font-size:10px; color:var(--sp-text-muted); min-width:28px; text-align:center; }
#smax-disc-modal-close { flex-shrink:0; border:1px solid var(--sp-border); background:var(--sp-surface-2); color:var(--sp-text); font-size:14px; width:28px; height:28px; border-radius:var(--sp-r-sm); cursor:pointer; margin-top:1px; }
#smax-disc-modal-body { flex:1; overflow-y:auto; padding:16px 20px; color:var(--sp-text); line-height:1.65; font-size:13px; }
#smax-disc-modal-body p { margin:0 0 8px; }
#smax-disc-modal-footer { display:flex; align-items:center; justify-content:space-between; padding:10px 16px; border-top:1px solid var(--sp-border); flex-shrink:0; gap:8px; }
#smax-disc-modal-counter { font-size:11px; color:var(--sp-text-muted); }
#smax-disc-modal-replicate { font-size:11px; padding:4px 14px; border-radius:var(--sp-r-sm); border:1px solid var(--sp-border); background:var(--sp-surface-2); color:var(--sp-text); cursor:pointer; transition:all .12s; }

/* Script picker modal — design fiel ao modelo */
#smax-resp-script-box { background:var(--sp-surface); border-radius:16px; width:92vw; height:90vh; min-width:720px; min-height:520px; max-width:1600px; display:flex; flex-direction:column; box-shadow:0 32px 80px rgba(0,0,0,.35); overflow:hidden; font-family:inherit; color:var(--sp-text); }
#smax-resp-script-box-header { background:var(--sp-header-bg); padding:12px 20px; display:flex; align-items:center; justify-content:space-between; flex-shrink:0; border-bottom:2px solid var(--sp-accent); }
.smax-sp-header-left { display:flex; align-items:center; gap:9px; color:var(--sp-header-fg); font-size:15px; font-weight:600; letter-spacing:-.01em; }
.smax-sp-header-left h4 { margin:0; font-size:15px; font-weight:600; color:var(--sp-header-fg); }
.smax-sp-header-right { display:flex; align-items:center; gap:8px; }
.smax-sp-vtoggle { display:flex; background:rgba(255,255,255,.12); border-radius:8px; padding:3px; gap:2px; }
.smax-sp-vtoggle-btn { background:transparent; border:none; color:var(--sp-header-sub); padding:5px 8px; border-radius:6px; cursor:pointer; font-size:12px; font-family:inherit; transition:all .12s; }
.smax-sp-vtoggle-btn:hover { color:var(--sp-header-fg); }
.smax-sp-vtoggle-btn.on { background:rgba(255,255,255,.18); color:var(--sp-header-fg); }
#smax-resp-script-modal-close { border:none; background:rgba(255,255,255,.1); color:var(--sp-header-fg); font-size:16px; width:32px; height:32px; border-radius:8px; cursor:pointer; flex-shrink:0; transition:background .12s; }
#smax-resp-script-modal-close:hover { background:rgba(255,255,255,.2); }

/* Filter bar */
#smax-resp-script-filter-bar { padding:10px 20px; display:flex; align-items:center; gap:10px; border-bottom:1px solid var(--sp-border); flex-shrink:0; flex-wrap:wrap; }
#smax-resp-script-search-wrap { flex:1; min-width:200px; position:relative; }
#smax-resp-script-search-wrap svg { position:absolute; left:11px; top:50%; transform:translateY(-50%); color:var(--sp-text-muted); pointer-events:none; }
#smax-resp-script-search-inp { width:100%; box-sizing:border-box; padding:8px 12px 8px 34px; border:1.5px solid var(--sp-border); border-radius:8px; background:var(--sp-surface-2); color:var(--sp-text); font-size:13.5px; outline:none; font-family:inherit; }
#smax-resp-script-search-inp:focus { border-color:var(--sp-accent); box-shadow:0 0 0 3px var(--sp-ring); }
.smax-sp-team-chips { display:flex; gap:4px; flex-wrap:wrap; align-items:center; }
.smax-sp-chip { padding:5px 12px; border-radius:20px; border:1.5px solid var(--sp-border); background:var(--sp-surface-2); color:var(--sp-text-muted); font-size:12px; font-weight:500; cursor:pointer; white-space:nowrap; font-family:inherit; transition:all .12s; max-width:170px; overflow:hidden; text-overflow:ellipsis; }
.smax-sp-chip:hover { border-color:var(--sp-accent); color:var(--sp-accent); }
.smax-sp-chip.on { background:var(--sp-accent); color:#fff; border-color:var(--sp-accent); }
.smax-sp-subjects-wrap { position:relative; }
.smax-sp-subjects-btn { padding:5px 12px; border-radius:20px; border:1.5px solid var(--sp-border); background:var(--sp-surface-2); color:var(--sp-text-muted); font-size:12px; font-weight:500; cursor:pointer; display:flex; align-items:center; gap:5px; transition:all .12s; font-family:inherit; white-space:nowrap; }
.smax-sp-subjects-btn:hover { border-color:var(--sp-accent); color:var(--sp-accent); }
.smax-sp-subjects-btn.active { border-color:var(--sp-accent); color:var(--sp-accent); background:var(--sp-primary-bg); }
.smax-sp-subjects-btn-count { background:var(--sp-accent); color:#fff; font-size:10px; font-weight:700; padding:1px 5px; border-radius:10px; display:none; line-height:1.5; }
.smax-sp-subjects-btn-count.vis { display:inline; }
.smax-sp-subject-panel { position:absolute; top:calc(100% + 6px); right:0; background:var(--sp-surface); border:1.5px solid var(--sp-border); border-radius:10px; padding:6px; min-width:200px; max-height:280px; overflow-y:auto; box-shadow:0 4px 16px rgba(0,0,0,.12); z-index:200; display:none; }
.smax-sp-subject-panel.open { display:block; }
.smax-sp-subject-item { display:flex; align-items:center; gap:8px; padding:6px 8px; border-radius:6px; cursor:pointer; font-size:13px; color:var(--sp-text-muted); transition:background .1s; user-select:none; }
.smax-sp-subject-item:hover { background:var(--sp-primary-bg); }
.smax-sp-subject-item input { accent-color:var(--sp-accent); cursor:pointer; }
.smax-sp-count-pill { display:flex; align-items:baseline; gap:2px; padding:4px 11px; border:1px solid var(--sp-border); border-radius:20px; background:var(--sp-surface-2); flex-shrink:0; white-space:nowrap; }
.smax-sp-count-n { font-size:15px; font-weight:800; color:var(--sp-accent); font-variant-numeric:tabular-nums; }
.smax-sp-count-sep { font-size:11px; color:var(--sp-text-muted); margin:0 2px; }
.smax-sp-count-tot { font-size:11px; color:var(--sp-text-muted); font-variant-numeric:tabular-nums; }

/* Body: main list + preview panel */
#smax-resp-script-split { flex:1; display:flex; min-height:0; overflow:hidden; }
#smax-resp-script-list-col { flex:1; overflow-y:auto; background:var(--sp-surface); min-height:0; }
#smax-resp-script-preview-col { width:360px; flex-shrink:0; border-left:1.5px solid var(--sp-border); display:flex; flex-direction:column; background:var(--sp-surface); overflow-y:auto; }
#smax-resp-script-preview-empty { flex:1; display:flex; flex-direction:column; align-items:center; justify-content:center; color:var(--sp-text-muted); gap:10px; padding:24px; font-size:13px; font-style:italic; }
.smax-sp-pp-content { flex:1; overflow-y:auto; padding:20px; display:none; flex-direction:column; gap:14px; }
.smax-sp-pp-content.vis { display:flex; }
.smax-sp-pp-id { font-size:11.5px; font-weight:600; font-family:'SF Mono','Cascadia Code',Consolas,monospace; color:var(--sp-text-muted); }
.smax-sp-pp-team { font-size:10px; font-weight:700; padding:3px 8px; border-radius:10px; color:#fff; display:inline-block; }
.smax-sp-pp-title { font-size:15px; font-weight:700; color:var(--sp-text); line-height:1.4; }
.smax-sp-pp-label { font-size:9.5px; font-weight:700; text-transform:uppercase; letter-spacing:.1em; color:var(--sp-text-muted); }
.smax-sp-pp-subject { font-size:11px; padding:3px 8px; border-radius:4px; background:var(--sp-surface-2); border:1px solid var(--sp-border); color:var(--sp-text-muted); display:inline-block; }
.smax-sp-pp-solution { font-size:13px; color:var(--sp-text-muted); line-height:1.65; background:var(--sp-surface-2); border:1px solid var(--sp-border); border-radius:8px; padding:13px; white-space:pre-wrap; max-height:300px; overflow-y:auto; }

/* Grid view (default) */
#smax-resp-script-list-col.view-grid { display:grid !important; grid-template-columns:repeat(auto-fill,minmax(280px,1fr)) !important; gap:12px !important; padding:14px !important; align-content:start !important; overflow-y:auto !important; width:auto !important; flex-shrink:1 !important; border-right:none !important; flex-direction:unset !important; }
#smax-resp-script-list-col .smax-sp-script-card { background:var(--sp-surface-2,#1d2839) !important; border:1.5px solid var(--sp-border,#334155) !important; border-radius:10px !important; padding:14px 16px 14px 18px !important; cursor:pointer; transition:border-color .13s,background .13s,box-shadow .13s,transform .1s; position:relative !important; min-height:94px !important; display:flex !important; flex-direction:column !important; gap:5px !important; box-sizing:border-box !important; }
#smax-resp-script-list-col .smax-sp-script-card::before { content:''; position:absolute; left:0; top:0; bottom:0; width:4px; background:var(--smax-stripe,#94a3b8); border-radius:10px 0 0 10px; }
#smax-resp-script-list-col .smax-sp-script-card:hover { border-color:var(--smax-stripe,var(--sp-accent)) !important; background:var(--sp-primary-bg) !important; transform:translateY(-1px); box-shadow:0 3px 10px rgba(0,0,0,.08); }
#smax-resp-script-list-col .smax-sp-script-card.selected { border-color:var(--sp-accent) !important; background:var(--sp-primary-bg) !important; box-shadow:0 0 0 3px var(--sp-ring); }
#smax-resp-script-list-col .smax-sp-card-top { display:flex !important; align-items:center; justify-content:space-between; margin-bottom:3px; }
#smax-resp-script-list-col .smax-sp-card-badge { font-size:9.5px !important; font-weight:700; padding:2px 7px !important; border-radius:10px; color:#fff !important; white-space:nowrap; }
#smax-resp-script-list-col .smax-sp-card-title { font-size:13px !important; font-weight:600; color:var(--sp-text,#e4ecf6) !important; line-height:1.45; display:-webkit-box; -webkit-line-clamp:3; -webkit-box-orient:vertical; overflow:hidden; word-break:break-word; }
#smax-resp-script-list-col .smax-sp-card-preview { font-size:11.5px !important; color:var(--sp-text-muted,#9aa7b8) !important; line-height:1.4; display:-webkit-box; -webkit-line-clamp:2; -webkit-box-orient:vertical; overflow:hidden; margin-top:2px; }
.smax-sp-script-tags { display:flex; gap:3px; flex-wrap:wrap; margin-top:3px; }
.smax-sp-script-tag { font-size:10px; padding:2px 6px; border-radius:4px; background:var(--sp-border,#334155); color:var(--sp-text-muted,#9aa7b8); }

/* Rows view */
#smax-resp-script-list-col.view-rows { display:flex !important; flex-direction:column !important; padding:0 !important; overflow-y:auto !important; width:auto !important; flex-shrink:1 !important; border-right:none !important; }
#smax-resp-script-list-col .smax-sp-script-row { display:flex !important; align-items:flex-start !important; gap:12px !important; padding:12px 18px !important; border-bottom:1px solid var(--sp-border) !important; cursor:pointer; position:relative !important; transition:background .1s; box-sizing:border-box !important; min-height:60px !important; }
#smax-resp-script-list-col .smax-sp-script-row:hover { background:var(--sp-primary-bg) !important; }
#smax-resp-script-list-col .smax-sp-script-row::before { content:''; position:absolute; left:0; top:0; bottom:0; width:3px; border-radius:0 3px 3px 0; background:transparent; transition:background .1s; }
#smax-resp-script-list-col .smax-sp-script-row:hover::before { background:var(--smax-stripe,var(--sp-accent)); }
#smax-resp-script-list-col .smax-sp-script-row.selected { background:var(--sp-primary-bg) !important; }
#smax-resp-script-list-col .smax-sp-script-row.selected::before { background:var(--smax-stripe,var(--sp-accent)); }
#smax-resp-script-list-col .smax-sp-row-info { display:flex !important; flex-direction:column !important; gap:4px !important; min-width:0; flex:1; }
#smax-resp-script-list-col .smax-sp-row-team { font-size:10px !important; font-weight:700; padding:2px 8px !important; border-radius:10px; color:#fff !important; display:inline-block !important; align-self:flex-start; }
#smax-resp-script-list-col .smax-sp-row-title { font-size:13.5px !important; font-weight:600; color:var(--sp-text) !important; line-height:1.5; word-break:break-word; }
#smax-resp-script-list-col .smax-sp-row-preview { font-size:12px !important; color:var(--sp-text-muted) !important; line-height:1.4; display:-webkit-box; -webkit-line-clamp:2; -webkit-box-orient:vertical; overflow:hidden; }
#smax-resp-script-list-col .smax-sp-row-chevron { color:var(--sp-text-muted); opacity:0; transition:opacity .1s; flex-shrink:0; margin-top:4px; }
#smax-resp-script-list-col .smax-sp-script-row:hover .smax-sp-row-chevron { opacity:.5; }

/* Tiles view (mosaic) */
#smax-resp-script-list-col.view-tiles { display:grid !important; grid-template-columns:repeat(auto-fill,minmax(200px,1fr)) !important; gap:12px !important; padding:14px !important; align-content:start !important; overflow-y:auto !important; width:auto !important; flex-shrink:1 !important; border-right:none !important; flex-direction:unset !important; }
#smax-resp-script-list-col .smax-sp-tile { border-radius:10px !important; border:1.5px solid var(--sp-border) !important; display:flex !important; flex-direction:column !important; overflow:hidden; cursor:pointer; transition:border-color .13s,transform .1s,box-shadow .13s; min-height:80px !important; box-sizing:border-box !important; }
#smax-resp-script-list-col .smax-sp-tile:hover { border-color:var(--smax-stripe,var(--sp-accent)) !important; transform:translateY(-1px); box-shadow:0 3px 10px rgba(0,0,0,.08); }
#smax-resp-script-list-col .smax-sp-tile.selected { border-color:var(--sp-accent) !important; box-shadow:0 0 0 3px var(--sp-ring); }
#smax-resp-script-list-col .smax-sp-tile-cap { padding:10px 12px !important; position:relative; display:flex !important; flex-direction:column; gap:4px; }
#smax-resp-script-list-col .smax-sp-tile-cap-bg { position:absolute; inset:0; opacity:.1; }
#smax-resp-script-list-col .smax-sp-tile-badge { font-size:9.5px !important; font-weight:700; padding:2px 6px !important; border-radius:10px; color:#fff !important; display:inline-block !important; align-self:flex-start; position:relative; z-index:1; }
#smax-resp-script-list-col .smax-sp-tile-body { padding:9px 12px 11px !important; flex:1; background:var(--sp-surface); }
#smax-resp-script-list-col .smax-sp-tile-title { font-size:12px !important; font-weight:600; color:var(--sp-text) !important; display:-webkit-box; -webkit-line-clamp:3; -webkit-box-orient:vertical; overflow:hidden; }

/* Hover card */
.smax-sp-hover-card { position:fixed; width:300px; background:var(--sp-surface); border:1.5px solid var(--sp-border); border-radius:12px; padding:14px; box-shadow:0 12px 36px rgba(0,0,0,.18),0 2px 8px rgba(0,0,0,.08); z-index:999999; pointer-events:none; opacity:0; transform:translateY(4px); transition:opacity .15s,transform .15s; }
.smax-sp-hover-card.vis { opacity:1; transform:translateY(0); }
.smax-sp-hc-title { font-size:13px; font-weight:600; color:var(--sp-text); margin-bottom:6px; }
.smax-sp-hc-preview { font-size:11.5px; color:var(--sp-text-muted); line-height:1.45; display:-webkit-box; -webkit-line-clamp:4; -webkit-box-orient:vertical; overflow:hidden; margin-bottom:8px; }
.smax-sp-hc-hint { font-size:10px; color:var(--sp-text-muted); font-style:italic; }

/* Legacy disc picker row compat */
.smax-resp-script-row { padding:10px 12px; cursor:pointer; border-bottom:1px solid var(--sp-border); transition:background .1s; }
.smax-resp-script-row:hover { background:var(--sp-primary-hover); }
.smax-resp-script-row.selected { background:var(--sp-primary-bg); border-left:3px solid var(--sp-accent); }
.smax-resp-script-row-title { font-size:13px; font-weight:600; color:var(--sp-text); }
.smax-resp-script-row-preview { font-size:11px; color:var(--sp-text-muted); margin-top:2px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }

/* Footer */
#smax-resp-script-box-footer { border-top:1.5px solid var(--sp-border); padding:11px 20px; display:flex; justify-content:flex-end; flex-shrink:0; }
#smax-resp-script-count { font-size:12px; color:var(--sp-text-muted); display:none; }
#smax-resp-script-use-btn { padding:8px 24px; background:var(--sp-accent); color:#fff; border:none; border-radius:8px; font-size:13.5px; font-weight:600; cursor:pointer; transition:opacity .12s; font-family:inherit; }
#smax-resp-script-use-btn:disabled { opacity:.35; cursor:not-allowed; }

/* ============================================================
   BATCH CONFIRM
   ============================================================ */
#smax-batch-confirm-overlay { position:fixed; inset:0; z-index:9999999; background:rgba(0,0,0,.6); display:flex; align-items:center; justify-content:center; padding:16px; }
#smax-batch-confirm-box { background:var(--sp-surface); border:1px solid var(--sp-border); border-radius:var(--sp-r-lg); width:100%; max-width:720px; max-height:88vh; display:flex; flex-direction:column; box-shadow:var(--sp-shadow); font-family:"Segoe UI",system-ui,-apple-system,sans-serif; color:var(--sp-text); overflow:hidden; }
#smax-batch-confirm-header { padding:14px 18px; border-bottom:1px solid var(--sp-border); display:flex; align-items:center; justify-content:space-between; flex-shrink:0; background:var(--sp-surface-2); }
#smax-batch-confirm-body { flex:1; overflow-y:auto; padding:14px 18px; display:flex; flex-direction:column; gap:14px; }
.smax-bc-section-title { font-size:10px; font-weight:700; color:var(--sp-text-muted); text-transform:uppercase; letter-spacing:.07em; margin-bottom:6px; }
.smax-bc-changes { display:flex; flex-wrap:wrap; gap:6px; }
.smax-bc-change-pill { display:inline-flex; align-items:center; gap:5px; padding:4px 10px; border-radius:999px; font-size:11px; }
.smax-bc-change-pill.gse { background:var(--sp-primary-bg); border:1px solid var(--sp-accent); color:var(--sp-accent); }
.smax-bc-change-pill.assignee { background:rgba(124,58,173,.12); border:1px solid rgba(124,58,173,.45); color:#7c3aad; }
.smax-bc-change-pill.solution { background:var(--sp-success-bg); border:1px solid var(--sp-success); color:var(--sp-success-text); }
[data-smax-theme="dark"] .smax-bc-change-pill.assignee, [data-smax-theme="gray"] .smax-bc-change-pill.assignee { color:#c4b5fd; }
.smax-bc-ticket-table { border-collapse:collapse; width:100%; font-size:11px; }
.smax-bc-ticket-table th { text-align:left; padding:5px 8px; color:var(--sp-text-muted); font-size:10px; text-transform:uppercase; border-bottom:1px solid var(--sp-border); }
.smax-bc-ticket-table td { padding:5px 8px; border-bottom:1px solid var(--sp-border); vertical-align:middle; color:var(--sp-text); }
.smax-bc-ticket-table tr:hover td { background:var(--sp-primary-bg); }
.smax-bc-tag { display:inline-flex; align-items:center; padding:1px 8px; border-radius:999px; font-size:10px; font-weight:600; }
.smax-bc-tag.ok { background:var(--sp-success-bg); color:var(--sp-success-text); }
.smax-bc-tag.skip { background:var(--sp-surface-2); color:var(--sp-text-muted); }
.smax-bc-tag.partial { background:var(--sp-pending-bg); color:var(--sp-pending); }
#smax-batch-confirm-footer { padding:12px 18px; border-top:1px solid var(--sp-border); display:flex; align-items:center; justify-content:space-between; gap:10px; flex-shrink:0; background:var(--sp-surface-2); }
#smax-batch-confirm-summary { font-size:12px; color:var(--sp-text-muted); }

/* ============================================================
   SETTINGS PANEL
   ============================================================ */
#smax-settings { background:var(--sp-bg); color:var(--sp-text); line-height:1.6; -webkit-font-smoothing:antialiased; font-family:"Segoe UI",system-ui,-apple-system,sans-serif; letter-spacing:.01em; }
#smax-settings .smax-sp-card { background:var(--sp-surface); border:1px solid var(--sp-border); border-radius:var(--sp-r-md); padding:12px; }
#smax-settings .smax-sp-section-title { font-weight:600; font-size:13px; color:var(--sp-text); margin-bottom:8px; }
#smax-settings .smax-sp-muted { font-size:12px; color:var(--sp-text-muted); }
#smax-settings button { font-family:"Segoe UI",system-ui,sans-serif; }
#smax-settings input[type="text"], #smax-settings input[type="number"], #smax-settings textarea, #smax-settings select { background:var(--sp-input-bg); color:var(--sp-text); border:1px solid var(--sp-input-border); }
#smax-settings select { min-height:36px; padding:6px 8px; font-size:13px; line-height:1.4; }
#smax-settings input[type="text"]:focus, #smax-settings textarea:focus, #smax-settings select:focus { border-color:var(--sp-accent); box-shadow:0 0 0 3px var(--sp-ring); outline:none; }
#smax-settings select option { background:var(--sp-surface); color:var(--sp-text); }
#smax-settings-sidebar { border-right:1px solid var(--sp-border) !important; }
#smax-settings-sidebar .smax-sidebar-item { width:100%; text-align:left; padding:8px 10px; border-radius:var(--sp-r-sm); border:none; cursor:pointer; font-size:12px; background:transparent; color:var(--sp-sidebar-text); transition:all .15s ease; display:flex; align-items:center; gap:8px; }
#smax-settings-sidebar .smax-sidebar-item:hover { background:var(--sp-primary-hover); color:var(--sp-primary); }
#smax-settings-sidebar .smax-sidebar-item.active { background:var(--sp-sidebar-active-bg); color:var(--sp-sidebar-active-text); font-weight:600; }
#smax-settings-content { flex:1; overflow-y:auto; padding:16px 20px; min-width:0; }
.smax-module-group-label { font-size:10px; font-weight:700; text-transform:uppercase; letter-spacing:.09em; color:var(--sp-text-dim); padding:10px 2px 5px; }
.smax-module-row { display:flex; align-items:center; gap:10px; padding:8px 10px; border-radius:var(--sp-r-md); border:1px solid var(--sp-border); cursor:pointer; transition:background .15s, border-color .15s, opacity .15s; user-select:none; margin-bottom:4px; background:var(--sp-surface); }
.smax-module-row:hover { border-color:var(--sp-border-strong); }
.smax-module-row.smax-active { background:var(--sp-primary-bg); border-color:var(--sp-primary); }
.smax-module-row:not(.smax-active) { opacity:.55; }
.smax-module-row:not(.smax-active):hover { opacity:.9; }
.smax-module-icon { font-size:16px; flex-shrink:0; width:22px; text-align:center; }
.smax-module-info { flex:1; min-width:0; }
.smax-module-name { font-size:13px; font-weight:500; color:var(--sp-text); }
.smax-module-desc { font-size:12px; color:var(--sp-text-muted); margin-top:1px; }
.smax-toggle-sw { position:relative; width:38px; height:22px; flex-shrink:0; }
.smax-toggle-sw input { opacity:0; width:0; height:0; position:absolute; }
.smax-toggle-track { position:absolute; inset:0; border-radius:999px; background:var(--sp-border-strong); transition:background .2s; }
.smax-toggle-sw input:checked + .smax-toggle-track { background:var(--sp-primary); }
.smax-toggle-track::before { content:''; position:absolute; width:16px; height:16px; border-radius:50%; background:#fff; top:3px; left:3px; transition:transform .2s; box-shadow:0 1px 3px rgba(0,0,0,.3); }
.smax-toggle-sw input:checked + .smax-toggle-track::before { transform:translateX(16px); }
.smax-det-item { display:flex; align-items:center; gap:8px; background:var(--sp-danger-bg); border:1px solid var(--sp-danger-border); border-radius:var(--sp-r-sm); padding:6px 10px; }
.smax-det-item span { flex:1; font-size:12px; color:var(--sp-danger-text); }
.smax-det-item button { font-size:10px; padding:2px 8px; border-radius:var(--sp-r-sm); border:1px solid var(--sp-danger-border); background:transparent; color:var(--sp-danger-text); cursor:pointer; }
.smax-team-item { background:var(--sp-surface) !important; border-color:var(--sp-border) !important; }
.smax-team-item strong { color:var(--sp-text) !important; }
.smax-team-item .smax-team-prio-info { color:var(--sp-text-muted) !important; }
.smax-team-edit-btn { color:var(--sp-text) !important; background:var(--sp-surface-2) !important; border-color:var(--sp-border) !important; }
.smax-team-del-btn { color:var(--sp-danger-text) !important; background:var(--sp-danger-bg) !important; border-color:var(--sp-danger-border) !important; }
#smax-settings input[type="text"], #smax-settings input[type="number"], #smax-settings textarea { background:var(--sp-input-bg) !important; border-color:var(--sp-input-border) !important; color:var(--sp-input-text) !important; }

/* ============================================================
   TEMPLATES MODAL
   ============================================================ */
#smax-tpl-box { background:var(--sp-surface); border:1px solid var(--sp-border); border-radius:var(--sp-r-lg); width:100%; max-width:680px; max-height:85vh; display:flex; flex-direction:column; box-shadow:var(--sp-shadow); overflow:hidden; font-family:'Metric-Regular','Helvetica Neue',Helvetica,Arial,sans-serif; color:var(--sp-text); }
#smax-tpl-box h3 { margin:0; padding:14px 18px; font-size:15px; font-weight:600; color:var(--sp-header-fg); background:var(--sp-header-bg); border-bottom:2px solid var(--sp-accent); }
.smax-tpl-tabs { display:flex; border-bottom:1px solid var(--sp-border); background:var(--sp-surface-2); }
.smax-tpl-tab { flex:1; padding:9px; text-align:center; font-size:12px; font-weight:600; color:var(--sp-text-muted); cursor:pointer; transition:color .15s, background .15s; }
.smax-tpl-tab.active { color:var(--sp-accent); background:var(--sp-primary-bg); border-bottom:2px solid var(--sp-accent); }
.smax-tpl-list { flex:1; overflow-y:auto; padding:10px; background:var(--sp-surface); }
.smax-tpl-item { padding:10px 12px; border-radius:var(--sp-r-md); border:1px solid var(--sp-border); margin-bottom:7px; background:var(--sp-surface-2); cursor:pointer; transition:background .15s, border-color .15s; }
.smax-tpl-item:hover { background:var(--sp-primary-bg); border-color:var(--sp-accent); }
.smax-tpl-item-title { font-size:13px; font-weight:600; color:var(--sp-text); }
.smax-tpl-item-preview { font-size:11px; color:var(--sp-text-muted); margin-top:3px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.smax-tpl-item-actions { display:flex; gap:6px; margin-top:6px; }
.smax-tpl-item-actions button { font-size:10px; padding:3px 8px; border-radius:var(--sp-r-sm); border:none; cursor:pointer; }
.smax-tpl-edit-btn { background:var(--sp-primary-bg); color:var(--sp-accent); border:1px solid var(--sp-accent); }
.smax-tpl-del-btn { background:var(--sp-danger-bg); color:var(--sp-danger-text); border:1px solid var(--sp-danger-border); }
.smax-tpl-add-btn { display:block; width:100%; padding:8px; text-align:center; font-size:12px; color:var(--sp-accent); background:var(--sp-primary-bg); border:1px dashed var(--sp-accent); border-radius:var(--sp-r-sm); cursor:pointer; margin-top:4px; }
.smax-tpl-footer { display:flex; gap:8px; padding:10px 12px; border-top:1px solid var(--sp-border); justify-content:flex-end; background:var(--sp-surface-2); }
.smax-tpl-footer button { font-size:12px; padding:7px 16px; border-radius:var(--sp-r-sm); cursor:pointer; }
.smax-tpl-close-btn { background:var(--sp-surface-2); color:var(--sp-text-muted); border:1px solid var(--sp-border); }

/* misc */
.smax-absent-wrapper { display:inline-flex; align-items:center; gap:4px; cursor:pointer; font-size:12px; white-space:nowrap; }
.smax-absent-input { display:none; }
.smax-absent-box { width:14px; height:14px; border:1px solid var(--sp-border); border-radius:2px; background:var(--sp-input-bg); box-sizing:border-box; }
.smax-absent-input:checked + .smax-absent-box { background:var(--sp-danger); border-color:var(--sp-danger); }
#smax-settings-btn { width:50px; height:50px; border-radius:50%; border:1px solid var(--sp-border); background:var(--sp-surface); color:var(--sp-text); font-size:26px; display:flex; align-items:center; justify-content:center; box-shadow:0 6px 18px rgba(0,0,0,.2); cursor:pointer; transition:background .15s, border-color .15s; }
#smax-settings-btn:hover { background:var(--sp-primary-hover); border-color:var(--sp-accent); }

/* ============================================================
   REFINO v2 — ajustes de feedback (faz parte do entregavel)
   ============================================================ */
/* Campos editaveis MAIS CLAROS que o painel ao redor (dark/gray) */
:root            { --sp-field-bg:#ffffff; }
[data-smax-theme="dark"] { --sp-field-bg:#243044; }
[data-smax-theme="gray"] { --sp-field-bg:#3a3a3a; }
#smax-resp-desc-panel,
#smax-resp-solution-editor,
#smax-resp-new-disc-editor,
#smax-gse-fwd-editor { background:var(--sp-field-bg) !important; }
#smax-resp-desc-panel { border-color:var(--sp-border); }

/* Discussoes — padrao visual compacto */
.smax-discussion-card { border:1px solid var(--sp-border); border-radius:var(--sp-r-md); padding:8px 10px; background:var(--sp-elevated); display:flex; flex-direction:column; gap:5px; transition:border-color .15s, box-shadow .15s; }
.smax-discussion-card:hover { border-color:var(--sp-accent); box-shadow:none; }
.smax-discussion-heading { display:flex; align-items:center; justify-content:space-between; gap:6px; font-size:12px; }
.smax-discussion-title { font-weight:600; font-size:12px; color:var(--sp-text); }
.smax-discussion-privacy { font-size:9px; padding:1px 7px; letter-spacing:.03em; }
.smax-discussion-body { font-size:13px; color:var(--sp-text); line-height:1.45; max-height:120px; }
.smax-discussion-meta { font-size:11px; color:var(--sp-text-muted); }

/* Ticket item: selecao mais limpa (sem bloco quadrado), checkbox arredondado */
.smax-resp-ticket-item { border-left:3px solid transparent; }
.smax-resp-ticket-item.active { background:var(--sp-primary-bg); border-left-color:var(--sp-accent); box-shadow:inset 0 0 0 1px var(--sp-primary-bg); }
.smax-resp-ticket-cb { width:15px; height:15px; border-radius:4px; accent-color:var(--sp-accent); }

/* Toast e modal de anexo cientes do tema */
.smax-toast-refino { background:var(--sp-surface) !important; color:var(--sp-text) !important; border:1px solid var(--sp-border) !important; }



/* ============================================================
   PATCH — regras funcionais ausentes no refino
   ============================================================ */

/* Filtro colapsável (ResponseHUD) */
#smax-resp-filter-criteria.collapsed { display:none !important; }

/* Template modal — Triage HUD (body-level overlay) */
#smax-tpl-modal { position:fixed; inset:0; z-index:9999998; background:rgba(0,0,0,.55); display:none; align-items:center; justify-content:center; }
#smax-tpl-modal.open { display:flex; }

/* Template form (dentro de #smax-tpl-box) */
.smax-tpl-form { display:flex; flex-direction:column; gap:8px; padding:10px 12px; border-top:1px solid var(--sp-border); }
.smax-tpl-form-title { width:100%; box-sizing:border-box; padding:7px 10px; border:1px solid var(--sp-input-border); border-radius:var(--sp-r-sm); background:var(--sp-input-bg); color:var(--sp-input-text); font-size:13px; font-family:inherit; }
.smax-tpl-form-html { width:100%; box-sizing:border-box; min-height:100px; padding:7px 10px; border:1px solid var(--sp-input-border); border-radius:var(--sp-r-sm); background:var(--sp-input-bg); color:var(--sp-input-text); font-size:12px; font-family:inherit; resize:vertical; }
.smax-tpl-form-actions { display:flex; gap:6px; justify-content:flex-end; }
.smax-tpl-cancel-btn { font-size:12px; padding:6px 14px; border-radius:var(--sp-r-sm); border:1px solid var(--sp-border); background:var(--sp-surface-2); color:var(--sp-text-muted); cursor:pointer; }
.smax-tpl-save-btn { font-size:12px; padding:6px 14px; border-radius:var(--sp-r-sm); border:none; background:var(--sp-accent); color:var(--sp-on-accent); font-weight:600; cursor:pointer; }

/* Script picker modal — ResponseHUD (inside backdrop) */
#smax-resp-script-modal { display:none; position:absolute; inset:0; z-index:10; background:rgba(0,0,0,.5); align-items:center; justify-content:center; }
#smax-resp-script-modal[data-open="true"] { display:flex; }

`);


  /* ========================================================
   * Utilities
   * =======================================================*/
  const Utils = (() => {
    const debounce = (fn, wait = 120) => {
      let timer;
      return (...args) => {
        clearTimeout(timer);
        timer = setTimeout(() => fn(...args), wait);
      };
    };

    const getGridViewport = (root = document) => root.querySelector('.slick-viewport') || root;

    // Ticket detail URL: /saw/Request/<ID>/... — ID is alphanumeric, not just "Request"
    const isTicketDetailPage = () => /\/Request\/[A-Za-z0-9]{8,}/.test(window.location.href);
    const isListPage = () => !isTicketDetailPage();

    const parseSmaxDateTime = (str) => {
      if (!str) return null;
      const raw = String(str).trim();
      // Trata timestamps numéricos enviados como string (ex: FULL_LAYOUT pode retornar "1748794800000")
      if (/^\d{10,13}$/.test(raw)) return parseInt(raw, 10);
      const match = raw.match(/(\d{1,2})\/(\d{1,2})\/(\d{2,4})\s+(\d{1,2}):(\d{2})(?::(\d{2}))?/);
      if (!match) return null;
      let [, d, mo, y, h, mi, s] = match;
      d = parseInt(d, 10);
      mo = parseInt(mo, 10) - 1;
      let year = parseInt(y, 10);
      if (year < 100) year += 2000;
      h = parseInt(h, 10);
      mi = parseInt(mi, 10);
      s = s ? parseInt(s, 10) : 0;
      return new Date(year, mo, d, h, mi, s).getTime();
    };

    const parseDigitRanges = (input) => {
      const digits = [];
      const parts = (input || '').split(',').map((s) => s.trim()).filter(Boolean);
      for (const part of parts) {
        if (part.includes('-')) {
          const [start, end] = part.split('-').map((s) => parseInt(s.trim(), 10));
          if (!isNaN(start) && !isNaN(end) && start <= end) {
            for (let i = start; i <= end; i += 1) digits.push(i);
          }
        } else {
          const num = parseInt(part, 10);
          if (!isNaN(num)) digits.push(num);
        }
      }
      return [...new Set(digits)].sort((a, b) => a - b);
    };

    const digitsToRangeString = (digits) => {
      if (!digits || !digits.length) return '';
      const sorted = [...new Set(digits)].sort((a, b) => a - b);
      const ranges = [];
      let start = sorted[0];
      let end = sorted[0];

      for (let i = 1; i <= sorted.length; i += 1) {
        if (i < sorted.length && sorted[i] === end + 1) {
          end = sorted[i];
        } else {
          if (end - start >= 2) ranges.push(`${start}-${end}`);
          else if (end === start) ranges.push(`${start}`);
          else ranges.push(`${start},${end}`);
          start = sorted[i];
          end = sorted[i];
        }
      }

      return ranges.join(',');
    };

    const extractTrailingDigits = (text) => {
      const best = String(text || '').match(/(\d{2,})\b(?!.*\d)/);
      if (best) return best[1];
      const fallback = String(text || '').match(/(\d+)(?!.*\d)/);
      return fallback ? fallback[1] : '';
    };

    const normalizeRequestId = (value) => {
      const trimmed = String(value || '').trim();
      if (!trimmed) return '';
      const digits = trimmed.replace(/\D/g, '');
      return digits || trimmed;
    };

    const normalizeAttachmentId = (value) => {
      const trimmed = String(value || '').trim();
      if (!trimmed) return '';
      return trimmed.replace(/^Attachment:/i, '');
    };

    const locateSolutionEditor = () => {
      const ck = getPageCKEditor();
      if (!(ck && ck.instances)) return null;
      const instances = Object.values(ck.instances);
      // 1) Try specific field names first
      const specific = instances.find((inst) => {
        const el = inst.element && inst.element.$;
        if (!el) return false;
        const id = el.id || '';
        const name = el.getAttribute && el.getAttribute('name') || '';
        return /solution|solucao|plCkeditor|resposta|reply|answer|discussion/i.test(`${id} ${name}`);
      });
      if (specific) return specific;
      // 2) Fallback: any visible (non-detached) CKEditor instance
      return instances.find(inst => {
        try {
          const el = inst.element && inst.element.$;
          return el && document.body.contains(el) && el.offsetParent !== null;
        } catch { return false; }
      }) || null;
    };

    const focusSolutionEditor = () => {
      try {
        const hasCk = locateSolutionEditor();
        if (!hasCk) {
          const editIcon = document.querySelector('.icon-edit.pl-toolbar-item-icon');
          if (editIcon) editIcon.click();
        }
      } catch (err) {
        console.warn('[SMAX] Failed to toggle CKEditor:', err);
      }

      setTimeout(() => {
        try {
          const inst = locateSolutionEditor();
          if (inst && typeof inst.focus === 'function') {
            inst.focus();
            return;
          }
        } catch (err) {
          console.warn('[SMAX] Failed to focus CKEditor instance:', err);
        }

        const el = document.querySelector('[name="Solution"], #Solution, [id^="plCkeditor"], [data-aid="preview_Solution"]');
        if (el && typeof el.focus === 'function') {
          el.focus();
          el.scrollIntoView({ block: 'center', behavior: 'smooth' });
        }
      }, 200);
    };

    const pushSolutionHtml = (html, { append = false } = {}) => new Promise((resolve) => {
      if (!html) {
        resolve(false);
        return;
      }
      focusSolutionEditor();
      let tries = 0;
      const attempt = () => {
        const inst = locateSolutionEditor();
        if (inst && typeof inst.setData === 'function') {
          try {
            if (append) inst.setData((inst.getData() || '') + html);
            else inst.setData(html);
            if (typeof inst.focus === 'function') inst.focus();
            resolve(true);
          } catch (err) {
            console.warn('[SMAX] Failed to push HTML into solution editor:', err);
            resolve(false);
          }
          return;
        }
        if (tries >= 10) {
          resolve(false);
          return;
        }
        tries += 1;
        setTimeout(attempt, 250);
      };
      attempt();
    });

    const SAFE_TAGS = new Set([
      'a','abbr','address','article','aside','b','bdi','bdo','blockquote','br','caption',
      'cite','code','col','colgroup','dd','del','details','dfn','div','dl','dt','em',
      'figcaption','figure','footer','h1','h2','h3','h4','h5','h6','header','hgroup',
      'hr','i','img','ins','kbd','li','main','mark','nav','ol','p','pre','q','rp','rt',
      'ruby','s','samp','section','small','span','strong','sub','summary','sup','table',
      'tbody','td','tfoot','th','thead','time','tr','u','ul','var','wbr',
    ]);
    const sanitizeRichText = (html) => {
      if (!html) return '';
      const tmp = document.createElement('div');
      tmp.innerHTML = html;
      // Remove dangerous tags entirely
      tmp.querySelectorAll('script, style, iframe, object, embed, form, input, textarea, select, button, svg, math, template, link, meta, base, noscript').forEach(el => el.remove());
      tmp.querySelectorAll('*').forEach((node) => {
        // Remove tags not in whitelist (keep children)
        if (!SAFE_TAGS.has(node.tagName.toLowerCase())) {
          node.replaceWith(...node.childNodes);
          return;
        }
        Array.from(node.attributes || []).forEach((attr) => {
          const name = attr.name.toLowerCase();
          if (/^on/i.test(name)) { node.removeAttribute(attr.name); return; }
          if (name === 'style') { node.removeAttribute(attr.name); return; }
          // Block javascript: / vbscript: and dangerous data: URIs (allow data:image/*)
          if (['href', 'src', 'action', 'xlink:href', 'formaction'].includes(name)) {
            const val = (attr.value || '').replace(/[\s\u0000-\u001F]+/g, '').toLowerCase();
            if (/^(javascript|vbscript)\s*:/i.test(val)) { node.removeAttribute(attr.name); return; }
            if (/^data\s*:/i.test(val) && !/^data\s*:\s*image\//i.test(val)) { node.removeAttribute(attr.name); }
          }
        });
      });
      return tmp.innerHTML;
    };

    const toAbsoluteUrl = (value) => {
      if (!value) return '';
      try {
        return new URL(value, window.location.origin).href;
      } catch {
        return value;
      }
    };

    const escapeHtml = (value) => {
      if (value == null) return '';
      return String(value)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
    };

    const onDomReady = (fn) => {
      if (typeof fn !== 'function') return;
      if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', fn, { once: true });
      } else {
        fn();
      }
    };

    const normalizeText = (s) => (s || '').toString().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toUpperCase();

    const formatBrDate = (ts, fallbackText, options = { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }, fallbackDefault = 'Faltando na visão') => {
      if (typeof ts === 'number' && Number.isFinite(ts) && ts > 0) {
        try { return new Date(ts).toLocaleString('pt-BR', options); } catch { }
      }
      const parsed = parseSmaxDateTime(fallbackText || '');
      if (parsed) {
        try { return new Date(parsed).toLocaleString('pt-BR', options); } catch { }
      }
      return fallbackText || fallbackDefault;
    };

    const deepClone = (value) => {
      if (Array.isArray(value)) return value.map((item) => deepClone(item));
      if (value && typeof value === 'object') {
        return Object.entries(value).reduce((acc, [key, val]) => {
          acc[key] = deepClone(val);
          return acc;
        }, {});
      }
      return value;
    };

    const normalizeHtml = (html) => (html || '')
      .replace(/\r/g, '')
      .replace(/\u00a0/gi, ' ')
      .trim();

    // Normaliza HTML gerado por contenteditable para envio à API SMAX.
    // Problema: navegadores geram <div>, <span style="...">, markup Office (<o:p>, mso-*),
    // etc. O SMAX trunca campos rich-text grandes (converte para links server-side).
    // Esta função:
    //  1. Remove markup Office e estilos desnecessários
    //  2. Converte <div>/<p> em <br> para layout flat
    //  3. Preserva formatação inline (b, i, u, a) e imagens
    //  4. Aplica sanitizeRichText para remover tags perigosas
    const normalizeContentEditableHtml = (html) => {
      if (!html) return '';
      const tmp = document.createElement('div');
      tmp.innerHTML = html;
      // Remove tags Office-specific e elementos invisíveis
      tmp.querySelectorAll('o\\:p, xml, style, meta, link, title, head').forEach(el => el.remove());
      // Remove atributos class e style de TODOS os elementos, EXCETO <img> (preserva src/style de imagens)
      tmp.querySelectorAll('*').forEach(el => {
        el.removeAttribute('class');
        el.removeAttribute('data-mce-style');
        el.removeAttribute('data-mce-fragment');
        if (el.tagName.toLowerCase() !== 'img') {
          el.removeAttribute('style');
        }
      });
      // Converte <div> e <p> em conteúdo + <br> (layout flat, compatível com SMAX)
      const flattenBlocks = (container) => {
        const blocks = container.querySelectorAll('div, p');
        // Processa de dentro para fora (inner blocks primeiro)
        Array.from(blocks).reverse().forEach(block => {
          const br = document.createElement('br');
          // Insere <br> antes do bloco, depois move os filhos para fora
          block.parentNode.insertBefore(br, block);
          while (block.firstChild) block.parentNode.insertBefore(block.firstChild, block);
          block.remove();
        });
      };
      flattenBlocks(tmp);
      // Aplica formatação padrão em imagens (mesmo estilo do "Formatar Texto e Imagens")
      tmp.querySelectorAll('img').forEach(img => {
        img.style.border = '4px solid #004b8d';
        img.style.borderRadius = '4px';
        img.style.boxSizing = 'border-box';
        img.style.padding = '0';
        img.style.marginTop = '10px';
        img.style.marginBottom = '10px';
        img.style.maxWidth = '100%';
        img.style.height = 'auto';
        img.style.outline = 'none';
        img.style.boxShadow = 'none';
      });
      // Colapsa múltiplos <br> consecutivos em no máximo 2
      let result = tmp.innerHTML
        .replace(/&nbsp;/gi, ' ')
        .replace(/(<br\s*\/?\s*>){3,}/gi, '<br><br>')
        .replace(/^(<br\s*\/?\s*>)+/i, '')
        .replace(/(<br\s*\/?\s*>)+$/i, '')
        .trim();
      // Aplica sanitizeRichText para eliminar qualquer tag perigosa residual
      result = sanitizeRichText(result) || result;
      return result;
    };

    const triggerFileDownload = (objectUrl, filename) => {
      const link = document.createElement('a');
      link.href = objectUrl;
      link.download = filename || 'anexo';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      setTimeout(() => URL.revokeObjectURL(objectUrl), 2000);
    };

    // ── CNJ linkifier ────────────────────────────────────────
    // Detecta dois formatos:
    //   Formatado : NNNNNNN-DD.AAAA.J.TT.OOOO  (ex: 4000439-14.2026.8.26.0201)
    //   Bruto     : 20 dígitos seguidos          (ex: 40004391420268260201)
    //
    // Ao clicar, foca/abre a aba nomeada "eproc-consulta" (já logada) e envia o
    // número via postMessage para o bridge script executar a busca de dentro da sessão.
    const CNJ_REGEX = /\b(\d{7}-\d{2}\.\d{4}\.\d\.\d{2}\.\d{4}|\d{20})\b/g;

    const formatRawCNJ = (raw) =>
      `${raw.slice(0,7)}-${raw.slice(7,9)}.${raw.slice(9,13)}.${raw.slice(13,14)}.${raw.slice(14,16)}.${raw.slice(16,20)}`;

    const normalizeCNJ = (s) => (/^\d{20}$/.test(s.trim()) ? formatRawCNJ(s.trim()) : s.trim());

    const EPROC_ORIGIN = 'https://eproc1g.tjsp.jus.br';
    const EPROC_URL    = 'https://eproc1g.tjsp.jus.br/eproc/controlador.php';

    // Abre sempre em nova aba e despacha o número via postMessage para o bridge executar a consulta.
    const openEprocProcess = (processNumber) => {
      const eprocWin = window.open(EPROC_URL, '_blank');
      if (!eprocWin) {
        // Popup bloqueado pelo navegador — copia o número como fallback
        navigator.clipboard?.writeText(processNumber).catch(() => {});
        alert(`Popups bloqueados pelo navegador.\nNúmero copiado: ${processNumber}\n\nPermita popups para este site nas configurações do navegador.`);
        return;
      }
      const msg = { type: 'SMAX_CONSULTAR_PROCESSO', num: processNumber };
      // Envia em múltiplos intervalos: a nova aba precisa carregar antes de receber a mensagem
      [800, 2000, 4000].forEach(d => setTimeout(() => {
        try { eprocWin.postMessage(msg, EPROC_ORIGIN); } catch (_) {}
      }, d));
    };

    const linkifyCNJ = (html) => {
      if (!html) return html;
      const tmp = document.createElement('div');
      tmp.innerHTML = html;

      const makeLink = (match) => {
        const formatted = normalizeCNJ(match);
        const span = document.createElement('span');
        span.textContent = formatted;
        span.dataset.smaxProc = formatted;
        span.style.cssText = 'color:var(--sp-accent);font-family:monospace;font-weight:600;border-bottom:1px dotted var(--sp-accent);cursor:pointer;';
        span.title = `Consultar processo no eProc: ${formatted}`;
        return span;
      };

      const walk = (node) => {
        if (node.nodeType === Node.TEXT_NODE) {
          CNJ_REGEX.lastIndex = 0;
          const text = node.textContent;
          if (!CNJ_REGEX.test(text)) return;
          CNJ_REGEX.lastIndex = 0;
          const frag = document.createDocumentFragment();
          let last = 0;
          let m;
          while ((m = CNJ_REGEX.exec(text)) !== null) {
            if (m.index > last) frag.appendChild(document.createTextNode(text.slice(last, m.index)));
            frag.appendChild(makeLink(m[1]));
            last = m.index + m[0].length;
          }
          if (last < text.length) frag.appendChild(document.createTextNode(text.slice(last)));
          node.parentNode.replaceChild(frag, node);
        } else if (node.nodeType === Node.ELEMENT_NODE && node.tagName !== 'A' && node.tagName !== 'SCRIPT' && node.tagName !== 'STYLE') {
          Array.from(node.childNodes).forEach(walk);
        }
      };

      Array.from(tmp.childNodes).forEach(walk);
      return tmp.innerHTML;
    };
    // ────────────────────────────────────────────────────────

    const exportActivityCsv = (entries) => {
      if (!entries?.length) return;
      const pad2 = n => String(n).padStart(2, '0');
      const esc = v => { const s = String(v||''); return (s.includes(',')||s.includes('"')||s.includes('\n')) ? '"'+s.replace(/"/g,'""')+'"' : s; };
      const headers = ['Hora','Data','Chamado','Descrição','Ação','Atribuído Para','Global','Transferido Para','Status Op.','Respondido','Script','Usuário','Sucesso'];
      const rows = entries.map(e => {
        const desc = e.ticketSubject || DataRepository.triageCache.get(e.ticketId)?.subjectText || '';
        const d = new Date(e.ts);
        const hora = `${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`;
        const data = `${pad2(d.getDate())}/${pad2(d.getMonth()+1)}/${d.getFullYear()}`;
        return [
          hora, data, e.ticketId, desc, e.relevantWork, e.assignedTo||'', e.globalChangeId||'',
          e.transferredTo||'', e.statusSCCDTo||'', e.answered?'Sim':'Não', e.usedScript?'Sim':'Não', e.user||'', e.success?'Sim':'Não'
        ].map(esc).join(',');
      });
      const csv = '\uFEFF' + headers.join(',') + '\n' + rows.join('\n');
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
      const now = new Date();
      const fn = `smax_relatorio_${pad2(now.getDate())}-${pad2(now.getMonth()+1)}-${now.getFullYear()}.csv`;
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a'); a.href = url; a.download = fn;
      document.body.appendChild(a); a.click(); document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 2000);
    };

    return {
      debounce,
      getGridViewport,
      isTicketDetailPage,
      isListPage,
      parseDigitRanges,
      digitsToRangeString,
      parseSmaxDateTime,
      extractTrailingDigits,
      locateSolutionEditor,
      focusSolutionEditor,
      pushSolutionHtml,
      sanitizeRichText,
      escapeHtml,
      onDomReady,
      normalizeRequestId,
      normalizeAttachmentId,
      toAbsoluteUrl,
      normalizeText,
      formatBrDate,
      deepClone,
      normalizeHtml,
      normalizeContentEditableHtml,
      triggerFileDownload,
      linkifyCNJ,
      normalizeCNJ,
      openEprocProcess,
      exportActivityCsv
    };
  })();

  // Delegação global de cliques em spans CNJ (data-smax-proc)
  // Usa fase de captura para interceptar antes do router SPA do SMAX
  document.addEventListener('click', (e) => {
    const target = e.target.closest('[data-smax-proc]');
    if (!target) return;
    e.preventDefault();
    e.stopPropagation();
    Utils.openEprocProcess(target.dataset.smaxProc);
  }, true);

  /* =========================================================
   * API client (tenant + REST helpers)
   * =======================================================*/
  const ApiClient = (() => {
    let cachedTenantId = null;

    const readCookie = (key) => {
      if (!key) return null;
      const match = document.cookie.match(new RegExp(`${key}=([^;]+)`));
      return match ? decodeURIComponent(match[1]) : null;
    };

    const pickTenantFromUrl = () => {
      try {
        const search = new URLSearchParams(window.location.search || '');
        return search.get('tenantid') || search.get('TENANTID');
      } catch {
        return null;
      }
    };

    const pickTenantFromHash = () => {
      const hash = window.location.hash || '';
      const match = hash.match(/tenantid=(\d+)/i);
      return match ? match[1] : null;
    };

    const pickTenantFromStorage = () => {
      try {
        return sessionStorage.getItem('smaxTenantId') || localStorage.getItem('smaxTenantId');
      } catch {
        return null;
      }
    };

    const resolveTenantId = () => {
      if (cachedTenantId) return cachedTenantId;
      const explicit = window.SMAX_TENANT_ID || window.globalTenantId;
      cachedTenantId = (explicit || pickTenantFromUrl() || pickTenantFromHash() || readCookie('TENANTID') || pickTenantFromStorage() || '').trim();
      if (!cachedTenantId) cachedTenantId = '';
      return cachedTenantId || null;
    };

    const setTenantId = (value) => {
      cachedTenantId = value ? String(value).trim() : '';
    };

    const getTenantId = () => resolveTenantId();

    const restBase = () => {
      const tenantId = getTenantId();
      return tenantId ? `/rest/${tenantId}` : '/rest';
    };

    const normalizePath = (path = '') => {
      if (!path) return restBase();
      if (/^https?:\/\//i.test(path)) return path;
      if (path.startsWith('/rest/')) return path;
      const trimmed = path.replace(/^\/+/, '');
      return `${restBase()}/${trimmed}`.replace(/\/+$/, '');
    };

    const toSearchParams = (input) => {
      if (!input) return null;
      if (input instanceof URLSearchParams) return input;
      const pairs = Object.entries(input).reduce((acc, [key, value]) => {
        if (value === undefined || value === null || value === '') return acc;
        acc.push([key, String(value)]);
        return acc;
      }, []);
      return pairs.length ? new URLSearchParams(pairs) : null;
    };

    const buildUrl = (path, { searchParams, includeTenantParam } = {}) => {
      const url = new URL(normalizePath(path), window.location.origin);
      const params = toSearchParams(searchParams);
      if (params) params.forEach((value, key) => url.searchParams.set(key, value));
      if (includeTenantParam) {
        const tenantId = getTenantId();
        if (tenantId) url.searchParams.set('TENANTID', tenantId);
      }
      return url.toString().replace(/\+/g, '%20');
    };

    const getXsrfToken = () => readCookie('XSRF-TOKEN');

    const prepareBody = (body, headers) => {
      if (!body || typeof body !== 'object') return body;
      if (body instanceof FormData || body instanceof Blob || body instanceof ArrayBuffer) return body;
      if (!headers['Content-Type']) headers['Content-Type'] = 'application/json;charset=utf-8';
      return JSON.stringify(body);
    };

    const request = async (path, options = {}) => {
      const {
        method = 'GET',
        headers = {},
        body,
        searchParams,
        includeTenantParam = false,
        useXsrf = false,
        expectJson = true,
        timeout = 30000
      } = options;
      const finalHeaders = {
        Accept: 'application/json, text/plain, */*',
        'X-Requested-With': 'XMLHttpRequest',
        ...headers
      };
      if (useXsrf) {
        const token = getXsrfToken();
        if (token) finalHeaders['X-XSRF-TOKEN'] = token;
      }
      let abortTimer;
      const controller = timeout ? new AbortController() : null;
      if (controller && timeout) {
        abortTimer = setTimeout(() => controller.abort(), timeout);
      }
      const url = buildUrl(path, { searchParams, includeTenantParam });
      const response = await fetch(url, {
        method,
        headers: finalHeaders,
        body: prepareBody(body, finalHeaders),
        credentials: 'include',
        signal: controller ? controller.signal : undefined
      });
      if (abortTimer) clearTimeout(abortTimer);
      if (!response.ok) {
        let errBody = '';
        try { errBody = await response.text(); } catch {}
        if (errBody) console.warn(`[ApiClient] HTTP ${response.status} body:`, errBody.slice(0, 500));
        throw new Error(`[ApiClient] HTTP ${response.status}`);
      }
      if (!expectJson) return response.text();
      const text = await response.text();
      if (!text) return null;
      try { return JSON.parse(text); } catch { return text; }
    };

    const emsBulk = (payload, options = {}) => request('ems/bulk', {
      method: 'POST',
      body: payload,
      useXsrf: true,
      ...options
    });

    const collectionQuery = (entity, params = {}) => {
      const search = new URLSearchParams();
      ['filter', 'layout', 'view', 'orderBy', 'offset', 'size', 'fields'].forEach((key) => {
        if (params[key] !== undefined && params[key] !== null && params[key] !== '') {
          search.set(key, params[key]);
        }
      });
      return request(`ems/${entity}`, {
        method: 'GET',
        searchParams: search,
        includeTenantParam: true
      });
    };

    const authenticate = (login, password, { tenantId } = {}) => {
      const params = {};
      const resolvedTenant = tenantId || getTenantId();
      if (resolvedTenant) params.TENANTID = resolvedTenant;
      return request('/auth/authentication-endpoint/authenticate/token', {
        method: 'POST',
        body: { login, password },
        searchParams: params,
        expectJson: false
      });
    };

    return {
      getTenantId,
      setTenantId,
      request,
      restUrl: normalizePath,
      ems: {
        bulk: emsBulk,
        collection: collectionQuery
      },
      authenticate
    };
  })();

  /* =========================================================
   * Teams Config (Multi-team Logic)
   * =======================================================*/
  const TeamsConfig = (() => {
    let cachedTeams = null;
    let _sharedTeams = [];

    const getTeams = () => {
      if (cachedTeams) return cachedTeams;
      try {
        const raw = prefs.teamsConfigRaw;
        // If raw is empty or error, use defaults from PrefStore
        const parsed = JSON.parse(raw || '[]');
        cachedTeams = Array.isArray(parsed) && parsed.length > 0 ? parsed : JSON.parse(PrefStore.defaults.teamsConfigRaw);
        // Ensure regex strings are converted to RegExps if needed
        cachedTeams.forEach(t => {
          if (t.matchers) {
            t.matchers.forEach(m => {
              if (m.type === 'regex' && typeof m.pattern === 'string') {
                // simple conversion assuming flags 'i' if not specified
                // Security note: trusted input only
                m._regex = new RegExp(m.pattern, 'i');
              }
            });
          }
        });
        // Append shared teams whose id isn't already defined locally
        const localIds = new Set(cachedTeams.map(t => t.id));
        for (const st of _sharedTeams) {
          if (!localIds.has(st.id)) cachedTeams.push({ ...st, _shared: true });
        }
        // Sort by priority desc
        cachedTeams.sort((a, b) => (b.priority || 0) - (a.priority || 0));
      } catch (err) {
        console.warn('[SMAX] Failed to parse teams config:', err);
        cachedTeams = [];
      }
      return cachedTeams;
    };

    const setSharedTeams = (teams) => {
      _sharedTeams = Array.isArray(teams) ? teams : [];
      cachedTeams = null; // force rebuild on next getTeams()
    };

    const getTeamById = (id) => getTeams().find(t => t.id === id) || null;

    // Suggest a team based on ticket data
    // Suggest a team based on ticket data
    const suggestTeam = (ticket) => {
      const teams = getTeams();
      if (!ticket) return teams.find(t => t.isDefault) || teams[0];

      // Use GSE ID (ExpertGroup) for routing based on user requirement
      const gseId = ticket.assignmentGroupId || ticket.ExpertGroup || '';
      const gseName = (ticket.assignmentGroupName || '').toUpperCase();

      // Combine text for matching: GSE > Location > Description > Subject
      const matchText = [
        gseName,
        ticket.locationName || '',
        ticket.descriptionText || '',
        ticket.subjectText || '',
        ticket.descriptionHtml || '' // sometimes raw html helps if text is missing
      ].join(' ').toUpperCase();

      for (const team of teams) {
        if (team.isDefault) continue;

        // Check gseRules (list of {id, name})
        if (team.gseRules && Array.isArray(team.gseRules)) {
          // Check ID
          if (team.gseRules.some(r => r.id === gseId)) return team;
          // Check Name if ID didn't match (or wasn't present)
          if (gseName && team.gseRules.some(r => (r.name || r.id || '').toUpperCase() === gseName)) return team;
        }

        // Check legacy/simple gseIds
        if (team.gseIds && Array.isArray(team.gseIds)) {
          if (team.gseIds.includes(gseId)) return team;
        }

        // Check matchers — scope: 'location' = só Local de Registro; 'text' = assunto+descrição; outros = qualquer campo
        if (team.matchers && Array.isArray(team.matchers)) {
          for (const m of team.matchers) {
            if (m.type === 'regex' && m._regex) {
              const scope = m.scope || 'location';
              const testStr = scope === 'location'
                ? (ticket.locationName || '').toUpperCase()
                : scope === 'text'
                  ? [ticket.subjectText || '', ticket.descriptionText || ''].join(' ').toUpperCase()
                  : matchText;
              if (m._regex.test(testStr)) return team;
            }
          }
        }

        // Fallback: Check if Team ID or Name is contained in GSE Name (Loose match for "Work exclusively with GSE")
        if (gseName) {
          const idMatch = team.id && gseName.includes(team.id.toUpperCase());
          // Careful with Name match: "JEC / JUIZADO" might not match "VARA DO JEC".
          // But we can check parts or simpler logic? For now, ID match is safest fallback.
          if (idMatch) return team;
        }
      }

      return teams.find(t => t.isDefault) || teams[0];
    };

    const parseWorkers = (rawText) => {
      // Line-based parser: Name (Digits)
      // e.g. "Douglas (00-10)"
      return rawText.split('\n').map(l => l.trim()).filter(Boolean).map(line => {
        // simplified matcher
        const match = line.match(/^(.+?)\s*[\(\[]([\d,\-\s]+)[\)\]]$/);
        if (match) {
          return { name: match[1].trim(), digits: match[2].trim() };
        }
        return { name: line, digits: '' }; // fallback
      });
    };

    const suggestWorker = (team, ticketIdOrText) => {
      if (!team || !team.workers || !team.workers.length) return null;

      const digitBlock = Utils.extractTrailingDigits(ticketIdOrText) || '';
      if (digitBlock.length < 2) return null;

      // Sliding window loop: check last 2 digits, if owned by absent (or no one?), shift left.
      // Logic mirrors Distribution.ownerForDigits: checks i=length down to 2.
      // e.g. ...5555510 -> check 10. If absent, check 51. If absent, check 55.
      for (let i = digitBlock.length; i >= 2; i -= 1) {
        const pair = digitBlock.slice(i - 2, i);
        const digit = parseInt(pair, 10);
        if (isNaN(digit)) continue;

        for (const w of team.workers) {
          // Optimization: create ranges once per worker/team reload? For now, keep it simple/safe.
          const ranges = Utils.parseDigitRanges(w.digits);
          if (ranges.includes(digit)) {
            if (w.isAbsent) break; // Found owner but absent -> Break inner loop, continue outer (try next pair)
            return w; // Found owner and present -> Return
          }
        }
      }
      return null;
    };

    const getWorkersForTeam = (id) => {
      const t = getTeamById(id);
      return t ? (t.workers || []) : [];
    };

    const reload = () => { cachedTeams = null; };

    return { getTeams, getTeamById, getWorkersForTeam, suggestTeam, suggestWorker, reload, setSharedTeams };
  })();

  /* =========================================================
   * Data repository (requests + people caches)
   * =======================================================*/
  const DataRepository = (() => {
    const triageCache = new Map();
    let triageIds = [];
    const peopleCache = new Map();

    // Eviction: mantém os caches dentro de limites razoáveis para sessões longas
    const TRIAGE_CACHE_MAX  = 400;
    const TRIAGE_CACHE_TRIM = 150; // quantas entradas mais antigas remover quando excede o limite
    const PEOPLE_CACHE_MAX  = 600;
    const PEOPLE_CACHE_TRIM = 200;
    const trimMap = (map, max, trim) => {
      if (map.size <= max) return;
      let removed = 0;
      for (const key of map.keys()) {
        if (removed >= trim) break;
        map.delete(key);
        removed++;
      }
    };
    const supportGroupMap = new Map();
    let supportGroupTotal = null;
    const supportGroupListeners = new Set();
    let supportGroupsLoadPromise = null;
    let supportGroupsLoadedOnce = false;

    let peopleTotal = null;
    const queueListeners = new Set();
    const peopleListeners = new Set();
    const getSupportGroupsSnapshot = () => Array.from(supportGroupMap.values()).sort((a, b) => (a.name || '').localeCompare(b.name || ''));
    const notifySupportGroupListeners = () => {
      const snapshot = getSupportGroupsSnapshot();
      supportGroupListeners.forEach((fn) => {
        try { fn(snapshot); } catch (err) { console.warn('[SMAX] Support group listener failed:', err); }
      });
    };
    let peopleLoadPromise = null;
    let peopleLoadedOnce = false;
    const ingestSupportGroupPayload = (payload) => {
      try {
        if (!payload || typeof payload !== 'object') return;
        if (payload.meta && typeof payload.meta.total_count === 'number') supportGroupTotal = payload.meta.total_count;
        const entities = Array.isArray(payload.entities) ? payload.entities : [];
        entities.forEach((ent) => {
          if (!ent || ent.entity_type !== 'PersonGroup') return;
          const props = ent.properties || {};
          const id = props.Id != null ? String(props.Id) : '';
          const name = (props.Name || '').toString().trim();
          if (!id || !name) return;
          supportGroupMap.set(id, { id, name, isDeleted: !!props.IsDeleted });
        });
        notifySupportGroupListeners();
      } catch (err) {
        console.warn('[SMAX] Failed to ingest support group payload:', err);
      }
    };

    const notifyQueueListeners = () => {
      queueListeners.forEach((fn) => {
        try { fn(); } catch (err) { console.warn('[SMAX] Queue listener failed:', err); }
      });
    };

    const notifyPeopleListeners = () => {
      peopleListeners.forEach((fn) => {
        try { fn(peopleCache); } catch (err) { console.warn('[SMAX] People listener failed:', err); }
      });
    };

    const discussionPurposeLabels = {
      SolucaoContorno_c: 'Solução de Contorno',
      FollowUp: 'Acompanhamento',
      StatusUpdate: 'Atualização de status',
      Resolution: 'Resolução',
      Workaround: 'Solução temporária',
      CustomerResponse: 'Resposta do usuário',
      AgentResponse: 'Resposta do agente',
      Information: 'Informação adicional',
      CommunicationLog: 'Registro de comunicação',
      WorkLog: 'Registro de trabalho'
    };

    const mapPurposeLabel = (code) => {
      if (!code) return 'Discussão';
      if (discussionPurposeLabels[code]) return discussionPurposeLabels[code];
      const cleaned = String(code)
        .replace(/_c$/i, '')
        .replace(/([a-z])([A-Z])/g, '$1 $2')
        .replace(/_/g, ' ')
        .trim();
      if (!cleaned) return 'Discussão';
      return cleaned.charAt(0).toUpperCase() + cleaned.slice(1);
    };

    const mapPrivacyLabel = (privacy) => {
      if (!privacy) return { code: '', label: 'Interno' };
      const normalized = String(privacy).toUpperCase();
      if (normalized === 'PUBLIC') return { code: normalized, label: 'Público' };
      if (normalized === 'EXTERNAL') return { code: normalized, label: 'Externo' };
      return { code: normalized, label: 'Interno' };
    };
    const normalizeGroupIdValue = (value) => {
      if (!value) return '';
      if (typeof value === 'string') {
        const cleaned = value.replace(/PersonGroup:?/i, '').trim();
        const match = cleaned.match(/\d{3,}/g);
        if (match && match.length) return match[match.length - 1];
        return cleaned;
      }
      if (typeof value === 'object') {
        if (value.Id != null) return String(value.Id);
        if (value.id != null) return String(value.id);
        if (value.href) {
          const match = String(value.href).match(/PersonGroup\/([0-9]+)/i);
          if (match) return match[1];
        }
      }
      return '';
    };
    const pickAssignmentGroupMeta = (props = {}, rel = {}) => {
      const relGroup = rel && rel.AssignmentGroup ? rel.AssignmentGroup : null;
      const relExpertGroup = rel && rel.ExpertGroup ? rel.ExpertGroup : null;
      const relAssignedGroup = rel && rel.AssignedToGroup ? rel.AssignedToGroup : null;
      const idSources = [
        props.AssignmentGroup,
        relGroup,
        props.AssignmentGroupRef,
        props.AssignmentGroupId,
        props.AssignmentGroupId_c,
        props.ExpertGroup,
        relExpertGroup,
        relAssignedGroup,
        props.AssignedToGroup
      ];
      let assignmentGroupId = '';
      for (const src of idSources) {
        assignmentGroupId = normalizeGroupIdValue(src);
        if (assignmentGroupId) break;
      }
      const nameCandidates = [
        props.AssignmentGroupDisplayLabel,
        props.AssignmentGroupName,
        relGroup && (relGroup.DisplayLabel || relGroup.Name || relGroup.label),
        relExpertGroup && (relExpertGroup.DisplayLabel || relExpertGroup.Name || relExpertGroup.label),
        relAssignedGroup && (relAssignedGroup.DisplayLabel || relAssignedGroup.Name || relAssignedGroup.label)
      ];
      let assignmentGroupName = '';
      for (const candidate of nameCandidates) {
        if (!candidate) continue;
        const trimmed = String(candidate).trim();
        if (trimmed) {
          assignmentGroupName = trimmed;
          break;
        }
      }
      return { assignmentGroupId, assignmentGroupName };
    };

    const normalizeCommentEntry = (raw) => {
      if (!raw || typeof raw !== 'object') return null;
      const bodySource = raw.CommentBody || raw.Body || raw.body || '';
      let safeHtml = Utils.sanitizeRichText(bodySource);
      if (!safeHtml) {
        const fallback = bodySource ? Utils.escapeHtml(String(bodySource)) : '';
        safeHtml = fallback;
      }
      const tmp = document.createElement('div');
      tmp.innerHTML = safeHtml;
      const bodyText = (tmp.textContent || tmp.innerText || '').trim();
      const timeRaw = raw.CreateTime;
      let createdTs = 0;
      if (typeof timeRaw === 'number') createdTs = timeRaw;
      else if (timeRaw) createdTs = Utils.parseSmaxDateTime(String(timeRaw)) || 0;
      if (!safeHtml && !bodyText) return null;

      const purposeCode = raw.FunctionalPurpose || '';
      const privacyRaw  = raw.PrivacyType || '';
      const { code: privacyCode, label: privacyLabel } = mapPrivacyLabel(privacyRaw);
      const submitter = raw.Submitter || raw.SubmitterId || '';
      let submitterPersonId = '';
      if (submitter) {
        const match = submitter.match(/Person\/(\d+)/i);
        if (match) submitterPersonId = match[1];
      }
      const submitterDisplayCandidates = [raw.SubmitterDisplay, raw.CommentFrom, raw.CommentTo];
      let submitterDisplay = '';
      for (const candidate of submitterDisplayCandidates) {
        if (!candidate) continue;
        const trimmed = String(candidate).trim();
        if (trimmed) {
          submitterDisplay = trimmed;
          break;
        }
      }
      const actualInterface = (raw.ActualInterface || '').toUpperCase();
      const systemGenerated = actualInterface === 'SYSTEM';
      const idFallbackSeed = purposeCode || submitter || 'comment';
      const id = raw.CommentId || raw.id || raw.Id || `${idFallbackSeed}-${createdTs || Date.now()}`;

      return {
        id,
        purposeCode,
        purposeLabel: mapPurposeLabel(purposeCode),
        privacyCode,
        privacyRaw,
        privacyLabel,
        bodyRaw: bodySource,
        bodyHtml: safeHtml,
        bodyText,
        createdTs,
        createdRaw: timeRaw || '',
        systemGenerated,
        submitter,
        submitterPersonId,
        submitterDisplay
      };
    };

    const parseCommentsCollection = (value) => {
      if (!value) return [];
      let payload = value;
      if (typeof payload === 'string') {
        try {
          payload = JSON.parse(payload);
        } catch (err) {
          console.warn('[SMAX] Failed to parse comments payload:', err);
          return [];
        }
      }
      let list = [];
      if (Array.isArray(payload)) list = payload;
      else if (Array.isArray(payload.Comment)) list = payload.Comment;
      else if (Array.isArray(payload.comments)) list = payload.comments;
      else if (Array.isArray(payload.complexTypeProperties)) list = payload.complexTypeProperties.map((item) => item && item.properties).filter(Boolean);
      const normalized = [];
      list.forEach((entry) => {
        const parsed = normalizeCommentEntry(entry);
        if (parsed) normalized.push(parsed);
      });
      normalized.sort((a, b) => (a.createdTs || 0) - (b.createdTs || 0));
      return normalized;
    };

    const upsertTriageEntryFromProps = (props, rel) => {
      if (!props) return;

      if (rel && typeof rel === 'object') {
        Object.values(rel).forEach((val) => {
          if (val && typeof val === 'object' && val.Id && val.Name) {
            const pid = String(val.Id);
            if (!DataRepository.peopleCache.has(pid)) {
              let firstName = val.Name;
              let lastName = '';
              const parts = val.Name.split(' ');
              if (parts.length > 1) {
                firstName = parts[0];
                lastName = parts.slice(1).join(' ');
              }
              DataRepository.peopleCache.set(pid, {
                id: pid,
                name: val.Name,
                upn: val.Upn || '',
                firstName,
                lastName,
                fullName: val.Name,
                IsVIP: !!val.IsVIP
              });
            }
          }
        });
      }

      const id = props.Id != null ? String(props.Id) : '';
      if (!id) return;

      const createdRaw = props.CreateTime;
      let createdText = '';
      let createdTs = 0;
      if (typeof createdRaw === 'number') {
        createdTs = createdRaw;
        createdText = new Date(createdRaw).toLocaleString();
      } else if (createdRaw != null) {
        createdText = String(createdRaw);
        createdTs = Utils.parseSmaxDateTime(createdText) || 0;
      }

      const priority = props.Priority || '';
      const isVipPerson = !!(rel && rel.RequestedForPerson && rel.RequestedForPerson.IsVIP);
      const isVip = isVipPerson || /VIP/i.test(String(priority));

      const descHtml = props.Description || '';
      const tmpDiv = document.createElement('div');
      tmpDiv.innerHTML = String(descHtml);
      const fullText = (tmpDiv.textContent || tmpDiv.innerText || '').trim();
      const subjectText = fullText.split('\n')[0] || '';
      const hasInlineImage = /<img\b/i.test(String(descHtml));

      const solutionHtml = props.Solution || '';
      const solutionDiv = document.createElement('div');
      solutionDiv.innerHTML = String(solutionHtml);
      const solutionText = (solutionDiv.textContent || solutionDiv.innerText || '').trim();

      const idNum = parseInt(id.replace(/\D/g, ''), 10);
      const existing = triageCache.get(id) || {};
      let requestedForName = '';
      let requestedForPersonId = existing.requestedForPersonId || '';
      let requestedForTitle = existing.requestedForTitle || '';
      const requestedRel = rel && rel.RequestedForPerson ? rel.RequestedForPerson : null;
      const requestedProps = props && props.RequestedForPerson ? props.RequestedForPerson : null;
      if (requestedRel && requestedRel.Id) requestedForPersonId = String(requestedRel.Id);
      if (requestedRel && requestedRel.Title) requestedForTitle = String(requestedRel.Title).trim();
      const requestedCandidates = [
        requestedRel && requestedRel.DisplayLabel,
        requestedRel && requestedRel.Name,
        requestedRel && requestedRel.PrimaryDisplayValue,
        requestedRel && requestedRel.FullName,
        requestedProps && requestedProps.DisplayLabel,
        requestedProps && requestedProps.Name,
        requestedProps && requestedProps.FullName,
        props && props.RequestedForDisplayLabel,
        props && props.RequestedForName
      ];
      for (const candidate of requestedCandidates) {
        if (!candidate) continue;
        const trimmed = String(candidate).trim();
        if (trimmed) {
          requestedForName = trimmed;
          break;
        }
      }
      if (!requestedForName && existing.requestedForName) requestedForName = existing.requestedForName;

      let discussions = parseCommentsCollection(props.Comments || props.comments);
      if (!discussions.length && existing.discussions) discussions = existing.discussions;

      // Extract process number from UserOptions (NumerodoProcesso_c field)
      let processNumber = '';
      try {
        const userOpts = props.UserOptions;
        if (userOpts) {
          let parsed = userOpts;
          if (typeof userOpts === 'string') parsed = JSON.parse(userOpts);
          if (parsed && Array.isArray(parsed.complexTypeProperties) && parsed.complexTypeProperties.length) {
            const innerProps = parsed.complexTypeProperties[0]?.properties;
            if (innerProps && innerProps.NumerodoProcesso_c) {
              processNumber = String(innerProps.NumerodoProcesso_c).trim();
            }
          }
        }
      } catch (err) {
        console.warn('[SMAX] Failed to parse UserOptions for process number:', err);
      }
      if (!processNumber && existing.processNumber) processNumber = existing.processNumber;

      // Extract RegisteredForLocation (read-only display)
      let locationId = '';
      let locationName = '';
      const locationRel = rel && rel.RegisteredForLocation ? rel.RegisteredForLocation : null;
      if (locationRel) {
        locationId = locationRel.Id ? String(locationRel.Id) : '';
        const locationCandidates = [
          locationRel.DisplayLabel,
          locationRel.Name,
          locationRel.DisplayName,
          locationRel.FullName
        ];
        for (const candidate of locationCandidates) {
          if (!candidate) continue;
          const trimmed = String(candidate).trim();
          if (trimmed) {
            locationName = trimmed;
            break;
          }
        }
      }
      if (!locationId && existing.locationId) locationId = existing.locationId;
      if (!locationName && existing.locationName) locationName = existing.locationName;

      // Extract Status (e.g. "RequestStatusSuspended")
      let status = props.Status ? String(props.Status).trim() : '';
      if (!status && existing.status) status = existing.status;

      const { assignmentGroupId, assignmentGroupName } = pickAssignmentGroupMeta(props, rel);
      // ExpertAssignee pode vir como flat string em props (lista) ou como objeto em rel (FULL_LAYOUT)
      const expertAssigneeId = props.ExpertAssignee
        ? String(props.ExpertAssignee)
        : (rel.ExpertAssignee?.Id || rel.ExpertAssignee?.id)
          ? String(rel.ExpertAssignee.Id || rel.ExpertAssignee.id)
          : (existing.expertAssigneeId || '');

      // Extrai chamado global (pai) via rel.GlobalId_c ou props.GlobalId_c — campo customizado TJSP
      // Em consultas em lote, o valor vem em props como ID simples; em FULL_LAYOUT, vem em rel como objeto
      let globalChangeId = existing.globalChangeId || '';
      if (!globalChangeId && rel && rel.GlobalId_c) {
        const rawId = String(rel.GlobalId_c.Id || rel.GlobalId_c.id || '').trim();
        if (rawId && rawId !== id) globalChangeId = rawId;
      }
      if (!globalChangeId && props.GlobalId_c) {
        const rawId = String(props.GlobalId_c).replace(/^IMRfc:/i, '').trim();
        if (rawId && rawId !== id) globalChangeId = rawId;
      }

      // Armazena LastUpdateTime e array bruto de comentários para uso em postDiscussion
      const lastUpdateTime = props.LastUpdateTime || existing.lastUpdateTime || 0;
      let rawComments = existing.rawComments || [];
      if (props.Comments) {
        try {
          const parsed = typeof props.Comments === 'string' ? JSON.parse(props.Comments) : props.Comments;
          if (Array.isArray(parsed?.Comment)) rawComments = parsed.Comment;
        } catch (_) { /* mantém existing.rawComments */ }
      }

      triageCache.set(id, Object.assign({}, existing, {
        idText: id,
        idNum: Number.isNaN(idNum) ? null : idNum,
        createdText,
        createdTs,
        isVip,
        subjectText,
        descriptionHtml: String(descHtml),
        descriptionText: fullText,
        hasInlineImage,
        solutionHtml: String(solutionHtml),
        solutionText,
        requestedForName,
        requestedForPersonId,
        requestedForTitle,
        discussions,
        assignmentGroupId,
        assignmentGroupName,
        expertAssigneeId,
        processNumber,
        locationId,
        locationName,
        status,
        statusSCCD: props.StatusSCCDSMAX_c || existing.statusSCCD || '',
        globalChangeId,
        lastUpdateTime,
        rawComments
      }));
      trimMap(triageCache, TRIAGE_CACHE_MAX, TRIAGE_CACHE_TRIM);
    };

    const ingestRequestListPayload = (obj) => {
      try {
        if (!obj || typeof obj !== 'object') return;
        const entities = Array.isArray(obj.entities) ? obj.entities : [];
        const list = [];
        for (const ent of entities) {
          if (!ent || typeof ent !== 'object') continue;
          const props = ent.properties || {};
          const rel = ent.related_properties || {};
          upsertTriageEntryFromProps(props, rel);

          const id = props.Id != null ? String(props.Id) : '';
          if (!id) continue;

          const createdRaw = props.CreateTime;
          let createdTs = 0;
          if (typeof createdRaw === 'number') createdTs = createdRaw;

          const priority = props.Priority || '';
          const isVipPerson = !!(rel && rel.RequestedForPerson && rel.RequestedForPerson.IsVIP);
          const isVip = isVipPerson || /VIP/i.test(String(priority));

          const idNum = parseInt(id.replace(/\D/g, ''), 10);
          list.push({
            idText: id,
            idNum: Number.isNaN(idNum) ? null : idNum,
            createdTs,
            isVip,
            assignmentGroupId: props.ExpertGroup || '',
            assignmentGroupName: (rel.ExpertGroup && rel.ExpertGroup.Name) || ''
          });
        }

        if (list.length) {
          list.sort((a, b) => {
            if (a.isVip !== b.isVip) return a.isVip ? -1 : 1;
            if (a.createdTs !== b.createdTs) return a.createdTs - b.createdTs;
            if (a.idNum != null && b.idNum != null && a.idNum !== b.idNum) return a.idNum - b.idNum;
            return 0;
          });
          triageIds = list;
          notifyQueueListeners();
        }
      } catch (err) {
        console.warn('[SMAX] Failed to ingest request payload:', err);
      }
    };

    const ingestRequestDetailPayload = (obj) => {
      try {
        if (!obj || typeof obj !== 'object') return;
        const entities = Array.isArray(obj.entities) ? obj.entities : [];
        if (!entities.length) return;
        const ent = entities[0] || {};
        upsertTriageEntryFromProps(ent.properties || {}, ent.related_properties || {});
      } catch (err) {
        console.warn('[SMAX] Failed to ingest request detail payload:', err);
      }
    };

    const ingestPersonListPayload = (obj) => {
      try {
        if (!obj || typeof obj !== 'object') return;
        if (obj.meta && typeof obj.meta.total_count === 'number') {
          peopleTotal = obj.meta.total_count;
        }
        const entities = Array.isArray(obj.entities) ? obj.entities : [];
        for (const ent of entities) {
          if (!ent || typeof ent !== 'object') continue;
          if (ent.entity_type !== 'Person') continue;
          const props = ent.properties || {};
          const id = props.Id != null ? String(props.Id) : '';
          if (!id) continue;

          const payload = {
            id,
            name: (props.Name || '').toString().trim(),
            upn: (props.Upn || '').toString().trim(),
            email: (props.Email || '').toString().trim(),
            isVip: !!props.IsVIP,
            employeeNumber: props.EmployeeNumber || '',
            firstName: props.FirstName || '',
            lastName: props.LastName || '',
            location: props.Location || '',
            title: (props.Title || '').toString().trim()
          };
          if (!payload.email && !payload.upn) continue;
          peopleCache.set(id, payload);
        }
        trimMap(peopleCache, PEOPLE_CACHE_MAX, PEOPLE_CACHE_TRIM);
        notifyPeopleListeners();
      } catch (err) {
        console.warn('[SMAX] Failed to ingest person payload:', err);
      }
    };

    const buildPeopleFilter = () => {
      const ids = new Set();
      try {
        for (const t of TeamsConfig.getTeams()) {
          if (Array.isArray(t.gseRules)) t.gseRules.forEach(r => { if (r.id) ids.add(r.id); });
        }
      } catch (_) { /* ignore */ }
      if (!ids.size) return '(PersonToGroup[Id in (51642955)])';
      return `(PersonToGroup[Id in (${[...ids].join(',')})])`;
    };
    const basePeopleParams = {
      layout: 'Name,Avatar,Location,IsVIP,OrganizationalGroup,Upn,IsDeleted,FirstName,LastName,EmployeeNumber,Email,Title',
      meta: 'totalCount',
      order: 'Name asc',
      size: 50,
      skip: 0
    };
    const supportGroupBaseParams = {
      filter: "(Status = 'Active' or Status = null)",
      layout: 'Id,Name,IsDeleted',
      meta: 'totalCount',
      order: 'Name asc',
      size: 200,
      skip: 0
    };

    const toQueryParams = (base, overrides = {}) => {
      const merged = Object.assign({}, base, overrides);
      return Object.entries(merged).reduce((acc, [key, value]) => {
        if (value === undefined || value === null || value === '') return acc;
        acc[key] = value;
        return acc;
      }, {});
    };

    const fetchPeoplePage = async (skip = 0) => {
      const payload = await ApiClient.request('ems/Person', {
        method: 'GET',
        searchParams: toQueryParams(basePeopleParams, { skip, filter: buildPeopleFilter() }),
        includeTenantParam: true
      });
      ingestPersonListPayload(payload);
      return payload;
    };
    const fetchSupportGroupPage = async (skip = 0) => {
      const payload = await ApiClient.request('ems/PersonGroup', {
        method: 'GET',
        searchParams: toQueryParams(supportGroupBaseParams, { skip }),
        includeTenantParam: true
      });
      ingestSupportGroupPayload(payload);
      return payload;
    };

    const ensurePeopleLoaded = ({ force = false } = {}) => {
      if (peopleLoadedOnce && !force) return peopleLoadPromise || Promise.resolve();
      if (peopleLoadPromise) return peopleLoadPromise;
      peopleLoadPromise = fetchPeoplePage(0)
        .then((firstPage) => {
          const total = typeof peopleTotal === 'number'
            ? peopleTotal
            : ((firstPage && firstPage.meta && firstPage.meta.total_count) || peopleCache.size);
          const needed = typeof total === 'number' ? total : 0;
          if (!needed || needed <= peopleCache.size) {
            peopleLoadedOnce = true;
            return;
          }
          const tasks = [];
          for (let skip = basePeopleParams.size; skip < needed; skip += basePeopleParams.size) {
            tasks.push(fetchPeoplePage(skip));
          }
          return Promise.allSettled(tasks).then(() => {
            peopleLoadedOnce = true;
            console.log('[SMAX] People cache ready:', peopleCache.size, '/', needed);
          });
        })
        .catch((err) => {
          console.warn('[SMAX] Failed to load people via API:', err);
        })
        .finally(() => {
          peopleLoadPromise = null;
        });
      return peopleLoadPromise;
    };
    const ensureSupportGroups = ({ force = false } = {}) => {
      if (supportGroupsLoadedOnce && !force) return Promise.resolve(getSupportGroupsSnapshot());
      if (supportGroupsLoadPromise) return supportGroupsLoadPromise;
      supportGroupsLoadPromise = fetchSupportGroupPage(0)
        .then((firstPage) => {
          const total = typeof supportGroupTotal === 'number'
            ? supportGroupTotal
            : ((firstPage && firstPage.meta && firstPage.meta.total_count) || supportGroupMap.size);
          if (!total || total <= supportGroupMap.size) {
            supportGroupsLoadedOnce = true;
            return getSupportGroupsSnapshot();
          }
          const tasks = [];
          for (let skip = supportGroupBaseParams.size; skip < total; skip += supportGroupBaseParams.size) {
            tasks.push(fetchSupportGroupPage(skip));
          }
          return Promise.allSettled(tasks).then(() => getSupportGroupsSnapshot());
        })
        .catch((err) => {
          console.warn('[SMAX] Failed to load support groups via API:', err);
          return getSupportGroupsSnapshot();
        })
        .finally(() => {
          supportGroupsLoadPromise = null;
          supportGroupsLoadedOnce = true;
        });
      return supportGroupsLoadPromise;
    };

    const ensureRequestPayload = (id, { force = false, layout = 'FULL_LAYOUT,RELATION_LAYOUT.item' } = {}) => {
      const key = String(id || '').replace(/\D/g, '') || String(id || '');
      if (!key) return Promise.resolve(null);
      const cachedValue = () => triageCache.get(key) || null;
      if (!force && triageCache.has(key)) return Promise.resolve(cachedValue());

      return ApiClient.request(`ems/Request/${encodeURIComponent(key)}`, {
        method: 'GET',
        searchParams: layout ? { layout } : undefined,
        includeTenantParam: true
      })
        .then((payload) => {
          ingestRequestDetailPayload(payload);
          return cachedValue();
        })
        .catch((err) => {
          console.warn('[SMAX] Failed to ensure triage payload:', err);
          return cachedValue();
        });
    };

    const defaultQueueParams = {
      layout: [
        'Id',
        'Description',
        'CreateTime',
        'Priority',
        'Solution',
        'RequestedForPerson.item',
        'RequestedForDisplayLabel',
        'RequestedForName',
        'ExpertGroup.item'
      ].join(','),
      order: 'CreateTime desc',
      size: 50,
      skip: 0
    };

    const refreshQueueFromApi = (params = {}) => {
      const searchParams = toQueryParams(defaultQueueParams, params);
      return ApiClient.request('ems/Request', {
        method: 'GET',
        searchParams,
        includeTenantParam: true
      })
        .then((payload) => {
          ingestRequestListPayload(payload);
          return payload;
        })
        .catch((err) => {
          console.warn('[SMAX] Failed to refresh queue via API:', err);
          throw err;
        });
    };

    // Ingere resposta de RequestCausesRequest (interceptada do SMAX UI)
    // firstEndpoint = pai (global), secondEndpoint = filho
    const ingestParentRelationshipPayload = (payload) => {
      try {
        const entities = payload?.entities || [];
        for (const ent of entities) {
          const props = ent?.properties || {};
          const firstRaw = String(props.firstEndpoint || props.FirstEndpoint || '').replace(/^IMRfc:/i, '').replace(/^IMchg:/i, '').trim();
          const secondRaw = String(props.secondEndpoint || props.SecondEndpoint || '').replace(/^IMRfc:/i, '').replace(/^IMchg:/i, '').trim();
          if (!firstRaw || !secondRaw || firstRaw === secondRaw) continue;
          // firstEndpoint é o pai → o filho (secondEndpoint) aponta para ele
          const existing = triageCache.get(secondRaw) || {};
          if (!existing.globalChangeId) {
            triageCache.set(secondRaw, Object.assign({}, existing, { globalChangeId: firstRaw }));
            console.log('[SMAX] RequestCausesRequest interceptado → filho', secondRaw, 'pai', firstRaw);
          }
        }
      } catch (err) {
        console.warn('[SMAX] ingestParentRelationshipPayload falhou:', err);
      }
    };

    // Busca o chamado pai (global) via relacionamento RequestCausesRequest
    // secondEndpoint = filho, firstEndpoint = pai (global)
    const fetchParentRequest = async (id) => {
      const key = String(id || '').replace(/\D/g, '') || String(id || '');
      if (!key) return null;
      // Se já temos, não busca de novo
      const cached = triageCache.get(key);
      if (cached?.globalChangeId) return cached.globalChangeId;
      try {
        const payload = await ApiClient.request('ems/RequestCausesRequest', {
          method: 'GET',
          searchParams: {
            filter: `(secondEndpoint='${key}')`,
            layout: 'firstEndpoint,secondEndpoint',
            size: 1
          },
          includeTenantParam: true
        });
        const entities = payload?.entities || [];
        if (!entities.length) return null;
        const props = entities[0]?.properties || {};
        const parentRaw = props.firstEndpoint || props.FirstEndpoint || '';
        const parentId = String(parentRaw).replace(/^IMRfc:/, '').replace(/^IMchg:/, '').trim();
        if (!parentId || parentId === key) return null;
        // Persiste no triageCache
        const existing = triageCache.get(key) || {};
        triageCache.set(key, Object.assign({}, existing, { globalChangeId: parentId }));
        console.log('[SMAX] RequestCausesRequest → chamado', key, 'tem pai global:', parentId);
        return parentId;
      } catch (err) {
        console.warn('[SMAX] fetchParentRequest falhou para', key, err);
        return null;
      }
    };

    const updateCachedSolution = (id, html) => {
      const key = String(id || '');
      if (!key || !triageCache.has(key)) return;
      const current = triageCache.get(key) || {};
      const safeHtml = html != null ? String(html) : '';
      const tmp = document.createElement('div');
      tmp.innerHTML = safeHtml;
      const text = (tmp.textContent || tmp.innerText || '').trim();
      triageCache.set(key, Object.assign({}, current, {
        solutionHtml: safeHtml,
        solutionText: text
      }));
    };

    const searchPeopleRemote = async (term) => {
      const q = (term || '').trim().replace(/'/g, "''");
      if (!q || q.length < 3) return [];
      // SMAX não suporta LIKE com % para Person — usa busca por range (prefixo),
      // mesmo padrão usado em searchPeopleByPrefix.
      const upper = q.toUpperCase();
      const lastChar = upper.charAt(upper.length - 1);
      const upperBound = upper.slice(0, -1) + String.fromCharCode(lastChar.charCodeAt(0) + 1);
      try {
        const payload = await ApiClient.request('ems/Person', {
          method: 'GET',
          searchParams: {
            filter: `Name >= '${upper}' and Name < '${upperBound}'`,
            layout: 'Name,Upn,Email,FirstName,LastName,Title',
            size: '30',
            skip: '0',
            order: 'Name asc'
          },
          includeTenantParam: true
        });
        return (payload?.entities || [])
          .filter(e => e?.entity_type === 'Person')
          .map(e => { const p = e.properties || {}; return { id: p.Id != null ? String(p.Id) : '', name: (p.Name || '').toString().trim(), upn: (p.Upn || '').toString().trim() }; })
          .filter(p => p.id && p.name);
      } catch (err) { console.warn('[SMAX] Remote people search failed:', err); return []; }
    };

    return {
      triageCache,
      getTriageQueueSnapshot: () => triageIds.slice(),
      peopleCache,
      ingestRequestListPayload,
      ingestPersonListPayload,
      ensurePeopleLoaded,
      searchPeopleRemote,
      ensureSupportGroups,
      ensureRequestPayload,
      refreshQueueFromApi,
      upsertTriageEntryFromProps,
      ingestRequestDetailPayload,
      updateCachedSolution,
      fetchParentRequest,
      ingestParentRelationshipPayload,
      ingestSupportGroupPayload,
      getSupportGroupsSnapshot,
      onQueueUpdate: (fn) => {
        if (typeof fn === 'function') queueListeners.add(fn);
      },
      onPeopleUpdate: (fn) => {
        if (typeof fn !== 'function') return () => { };
        peopleListeners.add(fn);
        return () => peopleListeners.delete(fn);
      },
      onSupportGroupsUpdate: (fn) => {
        if (typeof fn !== 'function') return () => { };
        supportGroupListeners.add(fn);
        return () => supportGroupListeners.delete(fn);
      },
      resolveName: (personId) => {
        if (!personId) return '';
        const p = peopleCache.get(String(personId));
        return p?.name || p?.fullName || String(personId);
      },
      resolvePersonId: (name) => {
        const target = Utils.normalizeText(name);
        if (!target) return '';
        for (const person of peopleCache.values()) {
          if (!person) continue;
          const match = [
            person.name,
            [person.firstName, person.lastName].filter(Boolean).join(' '),
            person.DisplayLabel,
            person.FullName
          ].find((entry) => entry && Utils.normalizeText(entry) === target);
          if (match) return String(person.id);
        }
        return '';
      }
    };
  })();

  /* =========================================================
   * Network patch (intercept SMAX payloads)
   * =======================================================*/
  const Network = (() => {
    let patched = false;
    // Regex pré-compiladas (evita recriar em cada interceptação)
    const RE_DETAIL     = /\/rest\/\d+\/ems\/Request\/\d+/i;
    const RE_LIST       = /\/rest\/\d+\/ems\/Request(?:\?|$)/i;
    const RE_EMS_ENTITY = /\/rest\/\d+\/ems\/(Request|Person|PersonGroup)/i;
    const RE_RCR        = /\/rest\/\d+\/ems\/RequestCausesRequest/i;
    const RE_PERSON     = /\/rest\/\d+\/ems\/Person/i;
    const RE_PGROUP     = /\/rest\/\d+\/ems\/PersonGroup/i;
    const isRequestDetailUrl = (url = '') => RE_DETAIL.test(url);
    const isRequestListUrl = (url = '') => RE_LIST.test(url) && !isRequestDetailUrl(url);

    const patch = () => {
      if (patched) return;
      patched = true;
      try {
        const origOpen = XMLHttpRequest.prototype.open;
        const origSend = XMLHttpRequest.prototype.send;
        XMLHttpRequest.prototype.open = function patchedOpen(method, url, ...rest) {
          try { this.__smaxUrl = url; } catch { }
          return origOpen.call(this, method, url, ...rest);
        };
        XMLHttpRequest.prototype.send = function patchedSend(body) {
          this.addEventListener('load', function onLoad() {
            try {
              const url = this.__smaxUrl || this.responseURL || '';
              if (!RE_EMS_ENTITY.test(url)) return;
              if (!this.responseText) return;
              const json = JSON.parse(this.responseText);
              if (RE_RCR.test(url)) {
                DataRepository.ingestParentRelationshipPayload(json);
              } else if (isRequestListUrl(url)) {
                DataRepository.ingestRequestListPayload(json);
              } else if (isRequestDetailUrl(url)) {
                DataRepository.ingestRequestDetailPayload(json);
              } else if (RE_PERSON.test(url)) {
                DataRepository.ingestPersonListPayload(json);
              } else if (RE_PGROUP.test(url)) {
                DataRepository.ingestSupportGroupPayload(json);
              }
            } catch { }
          });
          return origSend.call(this, body);
        };

        if (window.fetch) {
          const origFetch = window.fetch;
          window.fetch = function patchedFetch(input, init) {
            return origFetch(input, init).then((resp) => {
              try {
                const url = resp.url || (typeof input === 'string' ? input : '');
                if (!RE_EMS_ENTITY.test(url)) return resp;
                const clone = resp.clone();
                clone.text().then((txt) => {
                  try {
                    if (!txt) return;
                    const json = JSON.parse(txt);
                    if (RE_RCR.test(url)) {
                      DataRepository.ingestParentRelationshipPayload(json);
                    } else if (isRequestListUrl(url)) {
                      DataRepository.ingestRequestListPayload(json);
                    } else if (isRequestDetailUrl(url)) {
                      DataRepository.ingestRequestDetailPayload(json);
                    } else if (RE_PERSON.test(url)) {
                      DataRepository.ingestPersonListPayload(json);
                    } else if (RE_PGROUP.test(url)) {
                      DataRepository.ingestSupportGroupPayload(json);
                    }
                  } catch { }
                });
              } catch { }
              return resp;
            });
          };
        }
      } catch (err) {
        console.warn('[SMAX] Failed to patch network:', err);
      }
    };

    return { patch };
  })();

  Network.patch();

  /* =========================================================
   * API helpers for real updates
   * =======================================================*/
  const Api = (() => {
    const postUpdateRequest = (props) => {
      if (!prefs.enableRealWrites) {
        console.warn('[SMAX] Real writes disabled.');
        return Promise.resolve({ skipped: true, reason: 'real-writes-disabled' });
      }
      if (!props || !props.Id) {
        console.warn('[SMAX] postUpdateRequest missing Id.');
        return Promise.resolve(null);
      }
      const body = {
        entities: [{ entity_type: 'Request', properties: { ...props } }],
        operation: 'UPDATE'
      };
      return ApiClient.ems.bulk(body)
        .catch((err) => {
          console.warn('[SMAX] postUpdateRequest failed:', err);
          return null;
        });
    };

    const postCreateRequestCausesRequest = (globalId, childId) => {
      if (!prefs.enableRealWrites) {
        console.warn('[SMAX] Real writes disabled.');
        return Promise.resolve({ skipped: true, reason: 'real-writes-disabled' });
      }
      const parent = String(globalId || '').trim();
      const child = String(childId || '').trim();
      if (!parent || !child) {
        console.warn('[SMAX] Missing ids for RequestCausesRequest.');
        return Promise.resolve(null);
      }
      const body = {
        relationships: [{
          name: 'RequestCausesRequest',
          firstEndpoint: { Request: parent },
          secondEndpoint: { Request: child }
        }],
        operation: 'CREATE'
      };
      return ApiClient.ems.bulk(body)
        .catch((err) => {
          console.warn('[SMAX] postCreateRequestCausesRequest failed:', err);
          return null;
        });
    };

    const extractBulkErrorMessages = (response) => {
      if (!response) return ['SMAX não retornou resposta.'];
      if (response.skipped) return [];
      const messages = [];
      const pushMessage = (value) => {
        if (value == null) return;
        const text = String(value).trim();
        if (text) messages.push(text);
      };
      const harvest = (source) => {
        if (!source) return;
        if (Array.isArray(source)) {
          source.forEach((entry) => harvest(entry));
          return;
        }
        if (typeof source === 'object') {
          pushMessage(source.message || source.detail || source.description || source.text || source.errorMessage || source.reason);
          return;
        }
        pushMessage(source);
      };
      const meta = response.meta || {};
      harvest(meta.errorDetailsList);
      harvest(meta.errorDetails);
      harvest(meta.errorDetailsMetaList);
      harvest(meta.error_details_list);
      harvest(meta.error_details);
      harvest(response.errorDetailsList);
      harvest(response.errorDetails);
      pushMessage(meta.errorMessage || meta.error_message || meta.error);
      pushMessage(response.message || response.error);
      // Extrair erros por entidade do entity_result_list (detalhe real que meta omite)
      const entityResults = response.entity_result_list || response.entityResultList || [];
      if (Array.isArray(entityResults)) {
        entityResults.forEach(er => {
          if (er && typeof er === 'object') {
            harvest(er.errorDetails);
            harvest(er.errorDetailsList);
            harvest(er.error_details);
            if (!messages.length && er.completion_status && er.completion_status !== 'OK') {
              pushMessage(`Entity ${er.entity?.Id || ''}: ${er.completion_status}`);
            }
          }
        });
      }
      if (!messages.length && meta.completion_status && meta.completion_status !== 'OK') {
        pushMessage(`Status: ${meta.completion_status}`);
      }
      return messages;
    };

    const summarizeBulkOutcome = (payload, index = 0) => {
      if (payload && payload.skipped) return { ok: true, messages: [] };
      const errors = extractBulkErrorMessages(payload);
      const statusRaw = payload && payload.meta ? (payload.meta.completion_status || payload.meta.completionStatus) : '';
      const normalizedStatus = typeof statusRaw === 'string' ? statusRaw.toUpperCase() : '';
      const ok = normalizedStatus === 'OK' || (!normalizedStatus && !errors.length && !!payload);
      if (ok) return { ok: true, messages: [] };
      if (errors.length) return { ok: false, messages: errors };
      if (!payload) return { ok: false, messages: ['SMAX não retornou resposta.'] };
      return { ok: false, messages: [`Operação ${index + 1} falhou sem detalhes (status: ${normalizedStatus || 'desconhecido'}).`] };
    };

    // Converte PrivacyType da forma curta (leitura) para prefixada (escrita)
    const toSmaxPrivacyType = (raw) => {
      if (!raw) return 'PrivacyTypeInternal';
      if (raw.startsWith('PrivacyType')) return raw;
      const u = raw.toUpperCase();
      if (u === 'PUBLIC')   return 'PrivacyTypePublic';
      if (u === 'EXTERNAL') return 'PrivacyTypeExternal';
      if (u === 'AGENT')    return 'PrivacyTypeAgent';
      return 'PrivacyTypeInternal';
    };

    // Comprime imagens base64 grandes dentro de HTML via Canvas.
    // Evita payloads enormes que o SMAX trunca silenciosamente cortando o texto.
    const compressBase64InHtml = async (html) => {
      if (!html) return html;
      const IMG_CHAR_THRESHOLD = 50000; // só comprime base64 > 50k chars (~37KB)
      const MAX_DIM = 1200;
      const QUALITY = 0.70;
      const b64Regex = /data:image\/[^;]+;base64,[A-Za-z0-9+\/=]{100,}/g;
      const matches = html.match(b64Regex);
      if (!matches || !matches.length) return html;
      const large = matches.filter(m => m.length > IMG_CHAR_THRESHOLD);
      if (!large.length) return html;
      console.info('[SMAX] compressBase64InHtml: comprimindo', large.length, 'imagem(ns) grande(s)');
      const compressOne = (dataUrl) => new Promise((resolve) => {
        const img = new Image();
        img.onload = () => {
          try {
            let { width, height } = img;
            if (width > MAX_DIM || height > MAX_DIM) {
              const scale = Math.min(MAX_DIM / width, MAX_DIM / height);
              width = Math.round(width * scale);
              height = Math.round(height * scale);
            }
            const canvas = document.createElement('canvas');
            canvas.width = width;
            canvas.height = height;
            const ctx = canvas.getContext('2d');
            ctx.drawImage(img, 0, 0, width, height);
            resolve(canvas.toDataURL('image/jpeg', QUALITY));
          } catch (_) { resolve(dataUrl); }
        };
        img.onerror = () => resolve(dataUrl);
        img.src = dataUrl;
      });
      let result = html;
      for (const src of large) {
        const compressed = await compressOne(src);
        if (compressed.length < src.length) {
          result = result.replace(src, compressed);
          console.info('[SMAX] compressBase64InHtml:', src.length, '→', compressed.length, 'chars');
        }
      }
      return result;
    };

    const postDiscussion = async (ticketId, { bodyHtml, purposeCode, privacyRaw, commentTo } = {}) => {
      if (!prefs.enableRealWrites) return { skipped: true };
      if (!ticketId || !bodyHtml) return null;

      // Comprimir imagens base64 grandes no novo comentário via Canvas
      bodyHtml = await compressBase64InHtml(bodyHtml);

      // Buscar dados frescos do servidor: LastUpdateTime + comentários existentes
      let lastUpdateTime = 0;
      let existingComments = [];
      try {
        await DataRepository.ensureRequestPayload(String(ticketId), { force: true });
        const cached = DataRepository.triageCache.get(String(ticketId)) || {};
        lastUpdateTime = cached.lastUpdateTime || 0;
        existingComments = Array.isArray(cached.rawComments) ? cached.rawComments : [];
      } catch (err) {
        console.warn('[SMAX] postDiscussion: falha ao buscar ticket:', err);
      }

      // Gera CommentId no mesmo formato hex de 36 chars usado pelo SMAX
      const commentId = Array.from({ length: 36 }, () => Math.floor(Math.random() * 16).toString(16)).join('');

      // Mapeia privacyRaw para o valor curto que o campo Comments aceita (PUBLIC/INTERNAL/etc.)
      const privacyShort = (() => {
        if (!privacyRaw) return 'INTERNAL';
        const u = privacyRaw.toUpperCase();
        if (u === 'PUBLIC')             return 'PUBLIC';
        if (u === 'EXTERNAL')           return 'EXTERNAL';
        if (u === 'AGENT')              return 'AGENT';
        if (u.startsWith('PRIVACYTYPE')) return u.replace('PRIVACYTYPE', '');
        return 'INTERNAL';
      })();

      const newComment = {
        CommentId: commentId,
        Submitter: prefs.myPersonId ? `Person/${prefs.myPersonId}` : '',
        CreateTime: Date.now(),
        UpdateTime: 0,
        IsSystem: false,
        ActualInterface: 'SAW',
        CommentMedia: 'UI',
        CommentFrom: 'Agent',
        FunctionalPurpose: purposeCode || 'StatusUpdate',
        PrivacyType: privacyShort,
        CommentTo: commentTo || 'Agent',
        CommentBody: bodyHtml,
        DeltaCreateTime: 1,
        AttachmentIds: ''
      };

      // Incluir TODOS os comentários existentes + o novo.
      // O SMAX faz REPLACE do campo Comments inteiro — se enviarmos apenas o novo,
      // os comentários de sistema seriam removidos e o servidor rejeita com
      // "Comentários do sistema não podem ser alterados" (systemCommentsValidation).
      const allComments = [...existingComments, newComment];
      let commentsJson = JSON.stringify({ Comment: allComments });

      // Se o payload exceder o limite seguro, reduzir tamanho substituindo base64 de imagens
      // de comentários antigos por um pixel transparente (o SMAX trunca campos Comments muito grandes).
      const COMMENTS_SAFE_LIMIT = 60000;
      const TINY_PX = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
      const b64ImgRe = /data:image\/[^;]+;base64,[A-Za-z0-9+\/=]{100,}/g;
      if (commentsJson.length > COMMENTS_SAFE_LIMIT) {
        console.warn('[SMAX] postDiscussion: payload grande (' + commentsJson.length + ' chars), compactando imagens de comentários antigos.');
        const slimExisting = existingComments.map(c => {
          const body = c.CommentBody || '';
          if (body.length < 500) return c;
          return { ...c, CommentBody: body.replace(b64ImgRe, TINY_PX) };
        });
        commentsJson = JSON.stringify({ Comment: [...slimExisting, newComment] });
        console.info('[SMAX] postDiscussion: payload compactado (antigos) →', commentsJson.length, 'chars');
        // Se AINDA estiver grande, compactar também as imagens do novo comentário
        if (commentsJson.length > COMMENTS_SAFE_LIMIT) {
          console.warn('[SMAX] postDiscussion: payload ainda grande, compactando imagens do novo comentário.');
          const slimNew = { ...newComment, CommentBody: newComment.CommentBody.replace(b64ImgRe, TINY_PX) };
          commentsJson = JSON.stringify({ Comment: [...slimExisting, slimNew] });
          console.info('[SMAX] postDiscussion: payload final →', commentsJson.length, 'chars');
        }
      }
      const discProps = { Id: String(ticketId), Comments: commentsJson };
      if (lastUpdateTime) discProps.LastUpdateTime = lastUpdateTime;

      // Diagnóstico: logar tamanhos para detectar payloads que o SMAX possa truncar
      console.info('[SMAX] postDiscussion payload →', ticketId,
        '| bodyHtml:', bodyHtml.length, 'chars',
        '| existingComments:', existingComments.length,
        '| commentsJson:', commentsJson.length, 'chars');

      const body = {
        entities: [{ entity_type: 'Request', properties: discProps }],
        operation: 'UPDATE'
      };

      return ApiClient.ems.bulk(body).then(res => {
        if (res && res.meta && res.meta.completion_status !== 'OK') {
          console.warn('[SMAX] postDiscussion resultado:', res.meta.completion_status,
            'entity_result_list:', JSON.stringify((res.entity_result_list || []).map(e => ({ status: e.completion_status, error: e.errorDetails }))));
        }
        return res;
      }).catch(err => {
        console.warn('[SMAX] postDiscussion failed:', err);
        return null;
      });
    };

    /** Adiciona um seguidor (Person) a um chamado (Request) via relationship FollowedByUsers.
     *  Nome descoberto via captura de tráfego da UI nativa do SMAX TJSP. */
    const postAddFollower = async (ticketId, personId) => {
      if (!prefs.enableRealWrites) {
        console.warn('[SMAX] Real writes disabled.');
        return { skipped: true, reason: 'real-writes-disabled' };
      }
      const ticket = String(ticketId || '').trim();
      const person = String(personId || '').trim();
      if (!ticket || !person) {
        console.warn('[SMAX] Missing ids for addFollower.');
        return null;
      }

      // Tenta ambas as ordens de endpoint (a relação FollowedByUsers pode ser
      // definida com Request como first ou Person como first, dependendo do modelo).
      const attempts = [
        { firstEndpoint: { Request: ticket }, secondEndpoint: { Person: person } },
        { firstEndpoint: { Person: person }, secondEndpoint: { Request: ticket } }
      ];

      for (const endpoints of attempts) {
        try {
          const body = {
            relationships: [{
              name: 'FollowedByUsers',
              ...endpoints
            }],
            operation: 'CREATE'
          };
          const res = await ApiClient.ems.bulk(body);
          const outcome = summarizeBulkOutcome(res);
          if (outcome?.ok) {
            console.info('[SMAX] postAddFollower OK via FollowedByUsers:', ticket, '→', person);
            return res;
          }
          const detail = res?.relationship_result_list?.[0]?.errorDetails?.message || '';
          console.warn('[SMAX] postAddFollower FollowedByUsers tentativa:', JSON.stringify(endpoints), '→', detail || JSON.stringify(res));
        } catch (err) {
          console.warn('[SMAX] postAddFollower HTTP error:', err.message);
        }
      }

      console.error('[SMAX] postAddFollower: falhou para ticket', ticket, 'pessoa', person);
      return null;
    };

    /** Remove um seguidor (Person) de um chamado (Request) via relationship FollowedByUsers. */
    const postRemoveFollower = async (ticketId, personId) => {
      if (!prefs.enableRealWrites) return { skipped: true, reason: 'real-writes-disabled' };
      const ticket = String(ticketId || '').trim();
      const person = String(personId || '').trim();
      if (!ticket || !person) return null;
      const attempts = [
        { firstEndpoint: { Request: ticket }, secondEndpoint: { Person: person } },
        { firstEndpoint: { Person: person }, secondEndpoint: { Request: ticket } }
      ];
      for (const endpoints of attempts) {
        try {
          const body = { relationships: [{ name: 'FollowedByUsers', ...endpoints }], operation: 'DELETE' };
          const res = await ApiClient.ems.bulk(body);
          const outcome = summarizeBulkOutcome(res);
          if (outcome?.ok) {
            console.info('[SMAX] postRemoveFollower OK:', ticket, '→', person);
            return res;
          }
        } catch (err) { console.warn('[SMAX] postRemoveFollower error:', err.message); }
      }
      console.error('[SMAX] postRemoveFollower: falhou para ticket', ticket, 'pessoa', person);
      return null;
    };

    return { postUpdateRequest, postCreateRequestCausesRequest, postDiscussion, postAddFollower, postRemoveFollower, extractBulkErrorMessages, summarizeBulkOutcome };
  })();

  /* =========================================================
   * Attachment fetcher + preview
   * =======================================================*/
  const AttachmentService = (() => {
    const cache = new Map();
    const inflight = new Map();

    const normalizeCacheKey = (value) => Utils.normalizeRequestId(value);

    const formatParentReference = (value) => {
      const normalized = normalizeCacheKey(value);
      if (!normalized) return '';
      return /^Request:/i.test(normalized) ? normalized : `Request:${normalized}`;
    };

    const uniqueList = (list) => [...new Set((list || []).filter(Boolean))];

    const isTruthyFlag = (value) => {
      if (typeof value === 'string') return value.toLowerCase() === 'true';
      return Boolean(value);
    };

    const pickAttachmentLabel = (entry) => {
      if (!entry) return '';
      const candidates = [
        entry.file_name,
        entry.FileName,
        entry.DownloadFileName,
        entry.name,
        entry.Name
      ];
      for (const candidate of candidates) {
        if (candidate == null) continue;
        const trimmed = String(candidate).trim();
        if (trimmed) return trimmed;
      }
      return '';
    };

    const shouldSkipAttachmentProps = (props) => {
      if (!props) return true;
      const hiddenFlag = props.IsHidden ?? props.isHidden;
      if (isTruthyFlag(hiddenFlag)) return true;
      const label = pickAttachmentLabel(props);
      if (!label) return true;
      if (/^text-editor-img/i.test(label)) return true;
      return false;
    };

    const buildFrsFileUrl = (attachmentId, { size, draftMode } = {}) => {
      const normalized = Utils.normalizeAttachmentId(attachmentId) || attachmentId;
      if (!normalized) return '';
      const params = new URLSearchParams();
      if (size != null && size !== '') params.set('s', size);
      if (draftMode) params.set('draftMode', 'true');
      const query = params.toString();
      return `/rest/${SMAX_TENANT_ID}/frs/file-list/${encodeURIComponent(normalized)}${query ? `?${query}` : ''}`;
    };

    const buildDownloadCandidates = (id, fileList = [], context = {}) => {
      const normalizedId = Utils.normalizeAttachmentId(id);
      if (!normalizedId) return [];
      const attachmentVariants = uniqueList([normalizedId, `Attachment:${normalizedId}`]);
      const parentId = normalizeCacheKey(context.parentId);
      const sizeHint = context.sizeHint != null ? context.sizeHint : context.sizeParam;
      const candidates = [];

      if (Array.isArray(fileList) && fileList.length) {
        fileList.forEach((entry) => {
          const direct = entry?.href || entry?.url || entry?.link;
          if (direct) candidates.push(Utils.toAbsoluteUrl(direct));
        });
      }

      const frsDirect = buildFrsFileUrl(normalizedId, { size: sizeHint });
      if (frsDirect) candidates.push(frsDirect);
      const frsDraft = buildFrsFileUrl(normalizedId, { size: sizeHint, draftMode: true });
      if (frsDraft) candidates.push(frsDraft);

      attachmentVariants.forEach((variant) => {
        if (parentId) {
          const params = new URLSearchParams({ attachmentId: variant });
          if (context.fileNameParam) params.append('fileName', context.fileNameParam);
          candidates.push(`/rest/${SMAX_TENANT_ID}/entity-page/attachment/Request/${encodeURIComponent(parentId)}?${params.toString()}`);
        }
        candidates.push(`/rest/${SMAX_TENANT_ID}/entity-page/attachment/Attachment/${encodeURIComponent(variant)}`);
        candidates.push(`/rest/${SMAX_TENANT_ID}/entity-page/attachment/Attachment/${encodeURIComponent(variant)}?attachmentId=${encodeURIComponent(variant)}`);
        candidates.push(`/rest/${SMAX_TENANT_ID}/ems/file-list/Attachment/${encodeURIComponent(variant)}`);
      });

      return uniqueList(candidates);
    };
    const buildDefaultHeaders = () => {
      const headers = { Accept: 'application/json, text/plain, */*', 'X-Requested-With': 'XMLHttpRequest' };
      const xsrfMatch = document.cookie.match(/XSRF-TOKEN=([^;]+)/);
      if (xsrfMatch) headers['X-XSRF-TOKEN'] = decodeURIComponent(xsrfMatch[1]);
      return headers;
    };

    const toAttachmentRecord = ({ id, name, mime, size, extension, fileList, context = {} }) => {
      const safeId = (id != null ? String(id) : '').trim();
      if (!safeId) return null;
      const label = (name || `Anexo ${safeId}`).toString();
      const lower = label.toLowerCase();
      const ext = (extension || (lower.includes('.') ? lower.split('.').pop() : '') || '').toLowerCase();
      const mimeType = (mime || '').toLowerCase();
      const downloadCandidates = buildDownloadCandidates(
        safeId,
        fileList,
        Object.assign({}, context, {
          fileNameParam: context.fileNameParam || label,
          sizeHint: context.sizeHint != null ? context.sizeHint : size
        })
      );
      if (!downloadCandidates.length) return null;
      const isPdf = mimeType.includes('pdf') || ext === 'pdf';
      const isImage = mimeType.startsWith('image/') || /^(png|jpe?g|gif|bmp|webp|svg)$/i.test(ext);
      return {
        id: safeId,
        name: label,
        mimeType,
        size: Number(size) || 0,
        extension: ext,
        downloadUrl: downloadCandidates[0],
        downloadCandidates,
        parentId: context.parentId ? normalizeCacheKey(context.parentId) : '',
        isPdf,
        isImage
      };
    };

    const parseAttachmentEntities = (payload, { parentId } = {}) => {
      const entities = Array.isArray(payload?.entities) ? payload.entities : [];
      const normalized = [];
      entities.forEach((entity) => {
        const props = entity?.properties || {};
        if (shouldSkipAttachmentProps(props)) return;
        const record = toAttachmentRecord({
          id: props.Id != null ? props.Id : (entity?.entity_id || null),
          name: pickAttachmentLabel(props),
          mime: props.MimeType || props.ContentType,
          size: props.FileSize || props.Size,
          extension: props.FileExtension,
          fileList: props.file_list || props.FileList || entity?.file_list || [],
          context: { parentId }
        });
        if (record) normalized.push(record);
      });
      return normalized;
    };

    const parseRequestAttachmentValue = (value, { requestId } = {}) => {
      if (!value) return [];
      let payload = value;
      if (typeof payload === 'string') {
        try {
          payload = JSON.parse(payload);
        } catch (err) {
          console.warn('[SMAX] Failed to parse RequestAttachments JSON:', err);
          return [];
        }
      }
      let list = [];
      if (Array.isArray(payload?.complexTypeProperties)) {
        list = payload.complexTypeProperties.map((item) => (item && item.properties) ? item.properties : item);
      } else if (Array.isArray(payload)) {
        list = payload;
      } else if (payload && typeof payload === 'object') {
        list = payload.properties ? [payload.properties] : [];
      }
      const normalized = [];
      list.forEach((entry) => {
        if (!entry) return;
        if (shouldSkipAttachmentProps(entry)) return;
        const record = toAttachmentRecord({
          id: entry.id || entry.Id,
          name: pickAttachmentLabel(entry),
          mime: entry.mime_type || entry.MimeType || entry.content_type,
          size: entry.size || entry.FileSize,
          extension: entry.file_extension || entry.FileExtension,
          fileList: entry.file_list || entry.FileList || [],
          context: { parentId: requestId }
        });
        if (record) normalized.push(record);
      });
      return normalized;
    };

    const fetchViaAttachmentEntity = (requestId) => {
      const parentRef = formatParentReference(requestId);
      const filter = encodeURIComponent(`ParentEntity.Id = "${parentRef}"`);
      const layout = encodeURIComponent('Id,Name,FileName,MimeType,FileSize,file_list');
      const url = `/rest/${SMAX_TENANT_ID}/ems/Attachment?filter=${filter}&layout=${layout}`;
      return fetch(url, { method: 'GET', credentials: 'include', headers: buildDefaultHeaders() })
        .then((r) => {
          if (!r.ok) throw new Error('HTTP ' + r.status);
          return r.text();
        })
        .then((txt) => {
          if (!txt) return [];
          try {
            return parseAttachmentEntities(JSON.parse(txt), { parentId: requestId });
          } catch (err) {
            console.warn('[SMAX] Failed to parse attachment payload:', err);
            return [];
          }
        })
        .catch((err) => {
          console.warn('[SMAX] Attachment entity lookup failed:', err);
          return [];
        });
    };

    const fetchViaEntityPage = (requestId) => {
      const normalizedId = normalizeCacheKey(requestId);
      if (!normalizedId) return Promise.resolve(null);
      const layoutParam = encodeURIComponent('FORM_LAYOUT.withoutResolution,FORM_LAYOUT.onlyResolution');
      const url = `/rest/${SMAX_TENANT_ID}/entity-page/initializationDataByLayout/Request/${encodeURIComponent(normalizedId)}?layout=${layoutParam}`;
      return fetch(url, { method: 'GET', credentials: 'include', headers: buildDefaultHeaders() })
        .then((r) => {
          if (!r.ok) throw new Error('HTTP ' + r.status);
          return r.text();
        })
        .then((txt) => {
          if (!txt) return [];
          try {
            const payload = JSON.parse(txt);
            const attachmentsRaw = payload?.EntityData?.properties?.RequestAttachments;
            return parseRequestAttachmentValue(attachmentsRaw, { requestId: normalizedId });
          } catch (err) {
            console.warn('[SMAX] Failed to parse initializationData attachments:', err);
            return [];
          }
        })
        .catch((err) => {
          console.warn('[SMAX] initializationData attachment lookup failed:', err);
          return null;
        });
    };

    const fetchList = (requestId) => {
      const cacheKey = normalizeCacheKey(requestId);
      if (!cacheKey) return Promise.resolve([]);
      if (cache.has(cacheKey)) return Promise.resolve(cache.get(cacheKey));
      if (inflight.has(cacheKey)) return inflight.get(cacheKey);

      const promise = fetchViaEntityPage(requestId)
        .then((list) => (list !== null ? list : fetchViaAttachmentEntity(requestId)))
        .then((list) => {
          const safeList = Array.isArray(list) ? list : [];
          cache.set(cacheKey, safeList);
          inflight.delete(cacheKey);
          return safeList;
        })
        .catch((err) => {
          inflight.delete(cacheKey);
          console.warn('[SMAX] Failed to load attachments for', requestId, err);
          cache.set(cacheKey, []);
          return [];
        });

      inflight.set(cacheKey, promise);
      return promise;
    };

    const fetchAttachmentMetadata = async (attachmentId) => {
      const normalizedId = Utils.normalizeAttachmentId(attachmentId);
      if (!normalizedId) return null;
      const variants = uniqueList([normalizedId, `Attachment:${normalizedId}`]);
      for (const variant of variants) {
        const url = `/rest/${SMAX_TENANT_ID}/ems/Attachment/${encodeURIComponent(variant)}?layout=Id,Name,FileName,file_list,FileList`;
        try {
          const resp = await fetch(url, { method: 'GET', credentials: 'include', headers: buildDefaultHeaders() });
          if (!resp.ok) continue;
          const txt = await resp.text();
          if (!txt) continue;
          const parsed = JSON.parse(txt);
          const entity = Array.isArray(parsed?.entities) ? parsed.entities[0] : null;
          if (!entity) continue;
          const props = entity.properties || {};
          const fileList = props.file_list || props.FileList || entity.file_list || entity.FileList;
          if (Array.isArray(fileList) && fileList.length) {
            return { fileList };
          }
        } catch (err) {
          console.warn('[SMAX] Failed to resolve attachment metadata for', variant, err);
        }
      }
      return null;
    };

    const ensureDownloadCandidates = async (attachment) => {
      if (!attachment) return [];
      const existing = Array.isArray(attachment.downloadCandidates) ? attachment.downloadCandidates.filter(Boolean) : [];
      if (existing.length) return existing;
      if (attachment._resolvingCandidates) return attachment._resolvingCandidates;

      attachment._resolvingCandidates = (async () => {
        const metadata = await fetchAttachmentMetadata(attachment.id);
        if (metadata && Array.isArray(metadata.fileList)) {
          const extra = buildDownloadCandidates(attachment.id, metadata.fileList, { parentId: attachment.parentId, fileNameParam: attachment.name });
          if (extra.length) {
            attachment.downloadCandidates = extra;
            attachment.downloadUrl = extra[0];
            return extra;
          }
        }
        return [];
      })()
        .catch((err) => {
          console.warn('[SMAX] Failed to fetch attachment download list:', err);
          return [];
        })
        .finally(() => {
          attachment._resolvingCandidates = null;
        });

      const resolved = await attachment._resolvingCandidates;
      return Array.isArray(resolved) ? resolved : [];
    };

    const AttachmentPreviewer = (() => {
      let modal, img, caption, closeBtn, prevBtn, nextBtn;
      let activeObjectUrl = '';
      let currentList = [];
      let currentIndex = -1;

      const ensureModal = () => {
        if (modal) return;
        modal = document.createElement('div');
        modal.id = 'smax-attachment-modal';
        img = document.createElement('img');
        caption = document.createElement('div');
        caption.className = 'smax-attachment-caption';
        closeBtn = document.createElement('button');
        closeBtn.type = 'button';
        closeBtn.textContent = '✖';
        closeBtn.addEventListener('click', hideModal);
        // Nav buttons
        prevBtn = document.createElement('button');
        prevBtn.type = 'button';
        prevBtn.className = 'smax-attachment-nav smax-attachment-nav-prev';
        prevBtn.textContent = '‹';
        prevBtn.addEventListener('click', (e) => { e.stopPropagation(); navigate(-1); });
        nextBtn = document.createElement('button');
        nextBtn.type = 'button';
        nextBtn.className = 'smax-attachment-nav smax-attachment-nav-next';
        nextBtn.textContent = '›';
        nextBtn.addEventListener('click', (e) => { e.stopPropagation(); navigate(1); });
        modal.appendChild(closeBtn);
        modal.appendChild(prevBtn);
        modal.appendChild(img);
        modal.appendChild(nextBtn);
        modal.appendChild(caption);
        modal.addEventListener('click', (evt) => {
          if (evt.target === modal) hideModal();
        });
        // Keyboard navigation
        document.addEventListener('keydown', (e) => {
          if (!modal || modal.dataset.visible !== 'true') return;
          if (e.key === 'ArrowLeft') navigate(-1);
          else if (e.key === 'ArrowRight') navigate(1);
          else if (e.key === 'Escape') hideModal();
        });
        document.body.appendChild(modal);
      };

      const updateNavState = () => {
        if (!prevBtn || !nextBtn) return;
        const hasNav = currentList.length > 1;
        prevBtn.style.display = hasNav ? '' : 'none';
        nextBtn.style.display = hasNav ? '' : 'none';
      };

      const hideModal = () => {
        if (!modal) return;
        modal.dataset.visible = 'false';
        if (activeObjectUrl) {
          URL.revokeObjectURL(activeObjectUrl);
          activeObjectUrl = '';
        }
        currentList = [];
        currentIndex = -1;
      };

      const showImage = (objectUrl, title) => {
        ensureModal();
        if (activeObjectUrl) URL.revokeObjectURL(activeObjectUrl);
        activeObjectUrl = objectUrl;
        img.src = objectUrl;
        const indexLabel = currentList.length > 1 ? `${currentIndex + 1}/${currentList.length} — ` : '';
        caption.textContent = indexLabel + (title || '');
        modal.dataset.visible = 'true';
        updateNavState();
      };

      const navigate = async (delta) => {
        if (currentList.length < 2) return;
        const newIdx = (currentIndex + delta + currentList.length) % currentList.length;
        currentIndex = newIdx;
        const att = currentList[newIdx];
        try {
          const { objectUrl } = await fetchBlobUrl(att);
          showImage(objectUrl, att.name);
        } catch (err) {
          caption.textContent = 'Erro ao carregar: ' + err.message;
        }
      };

      const openPdf = async (blobUrl) => {
        const win = window.open(blobUrl, '_blank');
        if (!win) {
          alert('Pop-up bloqueado ao abrir PDF. Permita pop-ups para esta página.');
          URL.revokeObjectURL(blobUrl);
          return;
        }
        setTimeout(() => URL.revokeObjectURL(blobUrl), 60000);
      };

      const fetchBlobUrl = async (attachment) => {
        const gatherCandidates = async () => {
          const initial = Array.isArray(attachment?.downloadCandidates) ? attachment.downloadCandidates.filter(Boolean) : [];
          if (initial.length) return initial;
          await ensureDownloadCandidates(attachment);
          return Array.isArray(attachment?.downloadCandidates) ? attachment.downloadCandidates.filter(Boolean) : [];
        };

        const resolved = await gatherCandidates();
        const candidates = resolved.length
          ? resolved
          : (attachment?.downloadUrl ? [attachment.downloadUrl] : []);

        if (!candidates.length) throw new Error('Não consegui localizar o arquivo deste anexo.');
        let lastError;
        for (const url of candidates) {
          try {
            const resp = await fetch(url, { credentials: 'include' });
            if (!resp.ok) throw new Error('HTTP ' + resp.status);
            const blob = await resp.blob();
            return { objectUrl: URL.createObjectURL(blob), sourceUrl: url };
          } catch (err) {
            lastError = err;
          }
        }
        throw lastError || new Error('Não consegui baixar este anexo.');
      };

      const open = async (attachment, list) => {
        if (!attachment || (!attachment.downloadUrl && !attachment.downloadCandidates)) {
          alert('Não consegui localizar o arquivo deste anexo.');
          return;
        }
        // Set up list navigation for images
        if (list && list.length > 0 && attachment.isImage) {
          currentList = list.filter(a => a.isImage);
          currentIndex = currentList.findIndex(a => a === attachment || a.name === attachment.name);
          if (currentIndex < 0) currentIndex = 0;
        } else {
          currentList = [];
          currentIndex = -1;
        }
        try {
          if (attachment.isImage) {
            const { objectUrl } = await fetchBlobUrl(attachment);
            showImage(objectUrl, attachment.name);
            return;
          }
          if (attachment.isPdf) {
            const { objectUrl } = await fetchBlobUrl(attachment);
            await openPdf(objectUrl);
            return;
          }
          const { objectUrl } = await fetchBlobUrl(attachment);
          Utils.triggerFileDownload(objectUrl, attachment.name);
        } catch (err) {
          alert('Erro ao abrir anexo: ' + err.message);
        }
      };

      return { open };
    })();

    const preview = (attachment, list) => AttachmentPreviewer.open(attachment, list);

    return { fetchList, preview };
  })();


  /* =========================================================
   * Settings panel
   * =======================================================*/
  const SettingsPanel = (() => {
    let container;
    let toggleBtn;
    let detachPeopleWatcher;
    let currentTeams = []; // Local state for editing
    let _openPanel = null; // populated in init()
    let editingTeamId = null; // ID of team currently being edited ('__NEW__' for new team)
    let activeSection = 'geral'; // current sidebar section

    const SECTIONS = [
      { id: 'geral',         icon: '⚙️',  label: 'Geral' },
      { id: 'equipes',       icon: '👥',  label: 'Equipes' },
      { id: 'especialistas', icon: '👤',  label: 'Especialistas' },
      { id: 'destaque',      icon: '⭐',  label: 'Destaque' },
      { id: 'templates',     icon: '📋',  label: 'Scripts' },
      { id: 'respostas',     icon: '📨',  label: 'Respostas' },
      { id: 'assinaturas',   icon: '✒️',  label: 'Assinaturas' },
    ];

    // Load fresh config from prefs — shared teams are excluded from editing
    const reloadConfig = () => {
      currentTeams = TeamsConfig.getTeams()
        .filter(t => !t._shared)
        .map(t => JSON.parse(JSON.stringify(t)));
    };

    const saveConfig = () => {
      // Never persist shared teams (_shared: true) into local storage
      prefs.teamsConfigRaw = JSON.stringify(currentTeams.filter(t => !t._shared), null, 2);
      savePrefs();
      TeamsConfig.reload();
    };

    const renderHeader = () => {
      const isDark = (personal.themeMode || 'dark') === 'dark';
      return `
      <div id="smax-settings-header" style="display:flex;align-items:center;justify-content:space-between;min-height:52px;padding:10px 18px;background:var(--sp-header-bg);border-radius:0;flex-shrink:0;gap:12px;">
        <div style="font-weight:700;font-size:16px;letter-spacing:.03em;color:var(--sp-header-fg);text-shadow:0 2px 8px rgba(0,0,0,.3);white-space:nowrap;">
          ⚙️ SMAX Respostas ADM
        </div>
        <div style="display:flex;align-items:center;gap:8px;">
          <button id="smax-theme-toggle-btn"
            title="${isDark ? 'Mudar para modo claro' : 'Mudar para modo escuro'}"
            style="border:none;background:var(--sp-header-btn);color:var(--sp-header-fg);font-size:17px;width:34px;height:34px;border-radius:8px;cursor:pointer;display:flex;align-items:center;justify-content:center;transition:background .15s ease;flex-shrink:0;">
            ${isDark ? '☀️' : '🌙'}
          </button>
          <button id="smax-settings-close-btn"
            title="Fechar"
            style="border:none;background:var(--sp-header-btn);color:var(--sp-header-fg);font-size:18px;width:34px;height:34px;border-radius:8px;cursor:pointer;display:flex;align-items:center;justify-content:center;transition:background .15s ease;flex-shrink:0;">
            ✕
          </button>
        </div>
      </div>`;
    };

    const renderSidebar = () => `
      <nav id="smax-settings-sidebar" style="width:190px;flex-shrink:0;background:var(--sp-sidebar-bg);border-right:1px solid var(--sp-border);padding:12px 8px;display:flex;flex-direction:column;gap:2px;overflow-y:auto;">
        <div style="font-size:10px;font-weight:600;color:var(--sp-text-dim);text-transform:uppercase;letter-spacing:.08em;padding:4px 8px 8px;">Navegação</div>
        ${SECTIONS.map(s => `
          <button class="smax-sidebar-item${s.id === activeSection ? ' active' : ''}" data-section="${s.id}">
            <span style="font-size:15px;flex-shrink:0;">${s.icon}</span>
            <span>${s.label}</span>
          </button>
        `).join('')}
      </nav>`;

    // --- Team Editor Methods ---

    const renderTeamsList = () => {
      if (editingTeamId) return renderTeamEditor(editingTeamId);

      const allTeams = [
        ...currentTeams,
        ...TeamsConfig.getTeams().filter(t => t._shared),
      ];
      const listHtml = allTeams.map(t => {
        const isDefault = !!t.isDefault;
        const isShared = !!t._shared;
        return `
          <div class="smax-team-item" style="border:1px solid ${isShared ? 'var(--sp-pending)' : 'var(--sp-border)'};border-radius:10px;padding:10px 12px;margin-bottom:8px;background:${isShared ? 'var(--sp-pending-bg)' : 'var(--sp-surface-2)'};transition:border-color .15s ease,box-shadow .15s ease;">
            <div style="display:flex;justify-content:space-between;align-items:center;">
              <div>
                <strong style="font-size:13px;color:var(--sp-text);">${Utils.escapeHtml(t.name || t.id || 'Sem nome')}</strong>
                ${isDefault ? '<span style="font-size:10px;background:var(--sp-primary-bg);color:var(--sp-accent);padding:2px 6px;border-radius:999px;margin-left:6px;border:1px solid var(--sp-accent);">Padrão</span>' : ''}
                ${isShared ? '<span style="font-size:10px;background:var(--sp-pending-bg);color:var(--sp-pending);padding:2px 6px;border-radius:999px;margin-left:6px;border:1px solid var(--sp-pending);" title="Carregada do Config. Compartilhada — somente leitura">☁️ Compartilhada</span>' : ''}
                <div class="smax-team-prio-info" style="font-size:11px;color:var(--sp-text-muted);margin-top:2px;">Membros: ${t.workers ? t.workers.length : 0}</div>
              </div>
              <div style="display:flex;gap:6px;">
                ${!isShared ? `<button class="smax-team-edit-btn" data-id="${t.id}" style="font-size:11px;padding:6px 12px;cursor:pointer;background:var(--sp-surface);color:var(--sp-text);border:1px solid var(--sp-border);border-radius:6px;transition:all .15s ease;">Editar</button>` : ''}
                ${!isDefault && !isShared ? `<button class="smax-team-del-btn" data-id="${t.id}" style="font-size:11px;padding:6px 12px;cursor:pointer;color:var(--sp-danger);background:var(--sp-danger-bg);border:1px solid var(--sp-danger-border);border-radius:6px;transition:all .15s ease;">Remover</button>` : ''}
                ${isShared ? '<span style="font-size:11px;color:var(--sp-text-muted);padding:6px 8px;">somente leitura</span>' : ''}
              </div>
            </div>
          </div>
        `;
      }).join('');

      return `
        <div style="margin-top:16px;border-top:1px solid var(--sp-border);padding-top:12px;">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
            <span style="font-weight:600;color:var(--sp-text);font-size:14px;">Equipes e Regras</span>
            <button id="smax-add-team-btn" style="font-size:12px;padding:6px 14px;cursor:pointer;background:var(--sp-accent);color:var(--sp-on-accent);border:none;border-radius:8px;">+ Nova Equipe</button>
          </div>
          <div id="smax-teams-list-container">${listHtml}</div>
        </div>
      `;
    };

    const renderTeamEditor = (teamId) => {
      const isNew = teamId === '__NEW__';
      const team = isNew ? { id: '', priority: 0, gseRules: [], workers: [] } : currentTeams.find(t => t.id === teamId);
      if (!team) return '<div>Equipe não encontrada. <button class="smax-cancel-edit">Voltar</button></div>';

      const isGeneralTeam = team.id === 'geral';
      const gseHtml = (team.gseRules || []).map((r, idx) => `
        <div style="display:flex;gap:6px;margin-bottom:6px;align-items:center;">
          <input type="hidden" class="smax-gse-id" value="${Utils.escapeHtml(r.id)}">
          <input type="text" class="smax-gse-name" value="${Utils.escapeHtml(r.name || r.id)}" disabled style="flex:1;font-size:11px;padding:6px;border:1px solid var(--sp-border);border-radius:6px;background:var(--sp-surface-2);color:var(--sp-text-muted);opacity:.8;">
          <button class="smax-gse-del-btn" style="color:var(--sp-danger-text);border:1px solid var(--sp-danger-border);background:var(--sp-danger-bg);padding:4px 8px;border-radius:4px;cursor:pointer;">✕</button>
        </div>
      `).join('');

      const matcherRowHtml = (m) => {
        const displayText = m._displayText || m.pattern || '';
        const scope = m.scope || 'location';
        return `
          <div style="display:flex;gap:6px;margin-bottom:6px;align-items:center;background:var(--sp-surface-2);border:1px solid var(--sp-border);padding:6px 8px;border-radius:8px;">
            <input type="hidden" class="smax-matcher-pattern" value="${Utils.escapeHtml(m.pattern || '')}">
            <input type="hidden" class="smax-matcher-scope" value="${Utils.escapeHtml(scope)}">
            <span style="flex:1;font-size:11px;color:var(--sp-text-muted);">contém: <strong style="color:var(--sp-text);">${Utils.escapeHtml(displayText)}</strong></span>
            <button class="smax-matcher-del-btn" style="color:var(--sp-danger-text);border:1px solid var(--sp-danger-border);background:var(--sp-danger-bg);padding:4px 8px;border-radius:4px;cursor:pointer;">✕</button>
          </div>`;
      };
      const locationMatchersHtml = (team.matchers || []).filter(m => m.type === 'regex' && (m.scope || 'location') === 'location').map(matcherRowHtml).join('');
      const textMatchersHtml    = (team.matchers || []).filter(m => m.type === 'regex' && m.scope === 'text').map(matcherRowHtml).join('');

      const workersHtml = (team.workers || []).map((w, idx) => {
        return `
        <div style="display:flex;gap:6px;margin-bottom:6px;align-items:center;background:var(--sp-surface-2);border:1px solid var(--sp-border);padding:8px;border-radius:8px;flex-wrap:wrap;">
          <input type="text" class="smax-worker-name" data-idx="${idx}" value="${Utils.escapeHtml(w.name || '')}" style="flex:1;min-width:120px;font-size:11px;padding:6px;border:1px solid var(--sp-border);border-radius:6px;background:var(--sp-input-bg);color:var(--sp-text);" placeholder="Nome do Responsável">
          <button class="smax-worker-del-btn" data-idx="${idx}" style="color:var(--sp-danger-text);border:1px solid var(--sp-danger-border);background:var(--sp-danger-bg);padding:4px 8px;border-radius:4px;cursor:pointer;">✕</button>
        </div>
      `; }).join('');

      return `
        <div style="margin-top:16px;border:1px solid var(--sp-border);padding:14px;border-radius:12px;background:var(--sp-surface);">
          <div style="font-weight:600;margin-bottom:12px;color:var(--sp-accent);font-size:15px;">${isNew ? '✨ Criar Nova Equipe' : '✏️ Editar Equipe ' + team.id}</div>

          <div style="display:grid;grid-template-columns:2fr 1fr;gap:10px;margin-bottom:12px;">
            <div>
              <label style="display:block;font-size:12px;font-weight:600;color:var(--sp-text-muted);margin-bottom:4px;">Qual o nome da equipe?</label>
              <input type="text" id="smax-edit-id" value="${Utils.escapeHtml(team.name || team.id || '')}" ${isGeneralTeam ? 'disabled' : ''} placeholder="Ex: JEC, Cível, Criminal..." style="width:100%;padding:8px 12px;border:1px solid var(--sp-border);border-radius:8px;background:var(--sp-input-bg);color:var(--sp-text);font-size:13px;box-sizing:border-box;${isGeneralTeam ? 'opacity:.6;cursor:not-allowed;' : ''}">
            </div>
          </div>

          <div style="margin-bottom:12px;">
            <div style="font-size:13px;font-weight:600;margin-bottom:4px;color:var(--sp-text);">Quais GSE a equipe atende?
              <span title="GSE = Grupo de Suporte Especializado (ExpertGroup no SMAX). Chamados atribuídos a esses grupos serão roteados automaticamente para esta equipe na triagem. Também são usados como filtro na janela de Consulta de Chamados." style="cursor:help;margin-left:4px;font-size:11px;color:var(--sp-text-dim);font-weight:400;">ℹ️</span>
            </div>
            ${isGeneralTeam ? '<div style="font-size:11px;color:var(--sp-text-muted);margin-bottom:8px;">⚠️ A equipe GERAL não permite edição de GSEs (aceita todos os grupos).</div>' : `
            <div style="margin-bottom:8px;border:1px solid var(--sp-border);background:var(--sp-surface-2);border-radius:8px;padding:8px;">
              <input type="text" id="smax-team-gse-search" placeholder="🔍 Buscar GSE para adicionar..."
                     style="width:100%;padding:6px 10px;border:1px solid var(--sp-border);border-radius:6px;font-size:12px;margin-bottom:4px;background:var(--sp-input-bg);color:var(--sp-text);box-sizing:border-box;">
              <div id="smax-team-gse-results" style="max-height:100px;overflow-y:auto;border-top:1px solid var(--sp-border);display:none;background:var(--sp-surface);"></div>
            </div>
            <div id="smax-gse-list">${gseHtml}</div>`}
          </div>

          <div style="margin-bottom:12px;">
            <div style="font-size:13px;font-weight:600;margin-bottom:4px;color:var(--sp-text);">Palavras-chave para roteamento
              <span title="Rota alternativa ao GSE: quando o chamado não bate com nenhum GSE configurado, o sistema verifica essas palavras-chave. Usado APENAS na triagem — não serve para o filtro de Consulta de Chamados." style="cursor:help;margin-left:4px;font-size:11px;color:var(--sp-text-dim);font-weight:400;">ℹ️</span>
            </div>
            ${isGeneralTeam ? '<div style="font-size:12px;color:var(--sp-text-muted);margin-bottom:8px;">⚠️ A equipe GERAL não utiliza palavras-chave (é o fallback para tudo que não bateu em nenhuma regra).</div>' : `
            <div style="font-size:11px;color:var(--sp-text-muted);margin-bottom:10px;">A equipe será sugerida quando o chamado contiver a palavra-chave no campo correspondente (insensível a maiúsculas/minúsculas).</div>
            <div style="margin-bottom:10px;border:1px solid var(--sp-border);border-radius:8px;padding:10px;background:var(--sp-surface-2);">
              <div style="font-size:11px;font-weight:600;color:var(--sp-accent);margin-bottom:6px;">📍 Local de Registro
                <span style="font-weight:400;color:var(--sp-text-dim);margin-left:4px;">(campo RegisteredForLocation do chamado)</span>
              </div>
              <div style="display:flex;gap:6px;margin-bottom:6px;">
                <input type="text" id="smax-team-location-input" placeholder="Ex: CAMPINAS, SANTOS, CAPITAL..."
                       style="flex:1;padding:6px 10px;border:1px solid var(--sp-border);border-radius:6px;font-size:12px;background:var(--sp-input-bg);color:var(--sp-text);box-sizing:border-box;">
                <button id="smax-add-location-matcher-btn" style="padding:6px 12px;background:var(--sp-primary-bg);color:var(--sp-accent);border:1px solid var(--sp-accent);border-radius:6px;cursor:pointer;font-size:11px;font-weight:600;white-space:nowrap;">+ Adicionar</button>
              </div>
              <div id="smax-matchers-list-location">${locationMatchersHtml}</div>
            </div>
            <div style="border:1px solid var(--sp-border);border-radius:8px;padding:10px;background:var(--sp-surface-2);">
              <div style="font-size:11px;font-weight:600;color:var(--sp-text-muted);margin-bottom:6px;">📝 Assunto / Descrição
                <span style="font-weight:400;color:var(--sp-text-dim);margin-left:4px;">(título e corpo do chamado)</span>
              </div>
              <div style="display:flex;gap:6px;margin-bottom:6px;">
                <input type="text" id="smax-team-text-input" placeholder="Ex: IMPRESSORA, VPN, SENHA..."
                       style="flex:1;padding:6px 10px;border:1px solid var(--sp-border);border-radius:6px;font-size:12px;background:var(--sp-input-bg);color:var(--sp-text);box-sizing:border-box;">
                <button id="smax-add-text-matcher-btn" style="padding:6px 12px;background:var(--sp-primary-bg);color:var(--sp-accent);border:1px solid var(--sp-accent);border-radius:6px;cursor:pointer;font-size:11px;font-weight:600;white-space:nowrap;">+ Adicionar</button>
              </div>
              <div id="smax-matchers-list-text">${textMatchersHtml}</div>
            </div>`}
          </div>

          <div style="margin-bottom:12px;">
            <div style="font-size:13px;font-weight:600;margin-bottom:4px;color:var(--sp-text);">Membros da equipe
              <span title="Pessoas que fazem parte desta equipe. Aparecem na seção Especialistas e são usados para assinaturas." style="cursor:help;margin-left:4px;font-size:11px;color:var(--sp-text-dim);font-weight:400;">ℹ️</span>
            </div>
            <div style="margin-bottom:8px;border:1px solid var(--sp-border);background:var(--sp-surface-2);border-radius:8px;padding:8px;">
              <input type="text" id="smax-team-person-search" placeholder="🔍 Buscar pessoa para adicionar..."
                     style="width:100%;padding:6px 10px;border:1px solid var(--sp-border);border-radius:6px;font-size:12px;margin-bottom:4px;background:var(--sp-input-bg);color:var(--sp-text);box-sizing:border-box;">
              <div id="smax-team-person-results" style="max-height:100px;overflow-y:auto;border-top:1px solid var(--sp-border);display:none;background:var(--sp-surface);"></div>
            </div>
            <div id="smax-workers-list">${workersHtml}</div>
          </div>

          <div style="margin-bottom:12px;">
            <div style="font-size:13px;font-weight:600;margin-bottom:4px;color:var(--sp-text);">Assinatura da equipe
              <span title="HTML da assinatura que aparece no seletor ✒️ do editor de solução para esta equipe." style="cursor:help;margin-left:4px;font-size:11px;color:var(--sp-text-dim);font-weight:400;">ℹ️</span>
            </div>
            <textarea id="smax-team-signature" placeholder="<p>Atenciosamente,<br>Equipe de Suporte</p>" rows="3"
              style="width:100%;padding:7px 10px;border:1px solid var(--sp-border);border-radius:8px;background:var(--sp-input-bg);color:var(--sp-text);font-size:11px;resize:vertical;box-sizing:border-box;font-family:monospace;outline:none;">${Utils.escapeHtml((SignatureManager.getTeamSignatures()[team.id]) || '')}</textarea>
          </div>

          <div style="display:flex;justify-content:flex-end;align-items:center;gap:8px;margin-top:14px;flex-wrap:wrap;">
            <button class="smax-cancel-edit" style="padding:8px 14px;cursor:pointer;background:var(--sp-surface-2);color:var(--sp-text);border:1px solid var(--sp-border);border-radius:8px;font-size:12px;">Cancelar</button>
            <button id="smax-save-team-btn" style="padding:8px 16px;cursor:pointer;background:var(--sp-accent);color:var(--sp-on-accent);border:none;border-radius:8px;font-size:12px;font-weight:600;">Salvar Equipe</button>
          </div>
        </div>
      `;
    };

    const wireTeamEvents = () => {
      // List View Events
      const addBtn = container.querySelector('#smax-add-team-btn');
      if (addBtn) addBtn.addEventListener('click', () => { editingTeamId = '__NEW__'; renderPanel(); });

      container.querySelectorAll('.smax-team-edit-btn').forEach(btn => {
        btn.addEventListener('click', () => { editingTeamId = btn.dataset.id; renderPanel(); });
      });

      container.querySelectorAll('.smax-team-del-btn').forEach(btn => {
        btn.addEventListener('click', () => {
          const id = btn.dataset.id;
          if (confirm(`Tem certeza que deseja remover a equipe "${id}"?`)) {
            currentTeams = currentTeams.filter(t => t.id !== id);
            saveConfig();
            renderPanel();
          }
        });
      });

      // Edit View Events
      if (editingTeamId) {
        const cancelBtn = container.querySelector('.smax-cancel-edit');
        if (cancelBtn) cancelBtn.addEventListener('click', () => { editingTeamId = null; renderPanel(); });

        const saveBtn = container.querySelector('#smax-save-team-btn');
        if (saveBtn) saveBtn.addEventListener('click', () => {
          const idInput = container.querySelector('#smax-edit-id');
          const newId = idInput.value.trim();
          const newPrio = 0;

          if (!newId) return alert('O ID da equipe é obrigatório.');
          if (editingTeamId === '__NEW__' && currentTeams.some(t => t.id === newId)) return alert('Já existe uma equipe com este ID.');

          // Collect GSEs
          const newGseRules = [];
          container.querySelectorAll('#smax-gse-list > div').forEach(div => {
            const idInput = div.querySelector('.smax-gse-id');
            const nameInput = div.querySelector('.smax-gse-name');
            if (idInput && nameInput) {
              newGseRules.push({ id: idInput.value, name: nameInput.value });
            }
          });

          // Collect workers
          const newWorkers = [];
          container.querySelectorAll('#smax-workers-list > div').forEach(div => {
            const nameInput = div.querySelector('.smax-worker-name');
            if (nameInput) {
              const name = nameInput.value.trim();
              if (name) newWorkers.push({ name });
            }
          });
          // Sort workers alphabetically by name for better UX
          newWorkers.sort((a, b) => (a.name || '').localeCompare(b.name || '', 'pt-BR', { sensitivity: 'base' }));

          // Collect matchers from both scope sections
          const newMatchers = [];
          const collectMatchers = (listId, scope) => {
            container.querySelectorAll(`#${listId} > div`).forEach(div => {
              const patternInput = div.querySelector('.smax-matcher-pattern');
              if (patternInput) {
                const pattern = patternInput.value.trim();
                if (pattern) newMatchers.push({ type: 'regex', pattern, scope, _displayText: pattern.replace(/\\/g, '') });
              }
            });
          };
          collectMatchers('smax-matchers-list-location', 'location');
          collectMatchers('smax-matchers-list-text', 'text');

          // Update state
          if (editingTeamId === '__NEW__') {
            const newTeam = { id: newId, name: newId, priority: newPrio, gseRules: newGseRules, workers: newWorkers, matchers: newMatchers };
            currentTeams.push(newTeam);
          } else {
            const idx = currentTeams.findIndex(t => t.id === editingTeamId);
            if (idx !== -1) {
              const existingTeam = currentTeams[idx];
              const isDefault = !!existingTeam.isDefault;
              const updatedName = isDefault ? existingTeam.name : newId;
              const updatedId = isDefault ? existingTeam.id : newId;
              currentTeams[idx] = { ...existingTeam, id: updatedId, name: updatedName, priority: newPrio, gseRules: newGseRules, workers: newWorkers, matchers: newMatchers };
            }
          }

          // Save team signature — use the actual persisted team ID
          const sigTextarea = container.querySelector('#smax-team-signature');
          if (sigTextarea) {
            const savedTeam = currentTeams.find(t => t.id === newId) || currentTeams.find(t => t.id === editingTeamId);
            const finalTeamId = savedTeam ? savedTeam.id : newId;
            const sigs = SignatureManager.getTeamSignatures();
            const sigVal = sigTextarea.value.trim();
            if (sigVal) sigs[finalTeamId] = sigVal;
            else delete sigs[finalTeamId];
            SignatureManager.saveTeamSignatures(sigs);
          }

          editingTeamId = null;
          saveConfig();
          renderPanel();
        });

        // --- GSE Search Logic ---
        const gseSearchInput = container.querySelector('#smax-team-gse-search');
        const gseResultsEl = container.querySelector('#smax-team-gse-results');

        const addGseResult = (id, name) => {
          const list = container.querySelector('#smax-gse-list');
          const tempDiv = document.createElement('div');
          tempDiv.style.display = 'flex';
          tempDiv.style.gap = '6px';
          tempDiv.style.marginBottom = '6px';
          tempDiv.style.alignItems = 'center';
          tempDiv.innerHTML = `
            <input type="hidden" class="smax-gse-id" value="${Utils.escapeHtml(id)}">
            <input type="text" class="smax-gse-name" value="${Utils.escapeHtml(name)}" disabled style="flex:1;font-size:11px;padding:6px;border:1px solid var(--sp-border);border-radius:6px;background:var(--sp-surface-2);color:var(--sp-text-muted);opacity:.8;">
            <button class="smax-gse-del-btn" style="color:var(--sp-danger-text);border:1px solid var(--sp-danger-border);background:var(--sp-danger-bg);padding:4px 8px;border-radius:4px;cursor:pointer;">✕</button>
          `;
          tempDiv.querySelector('.smax-gse-del-btn').addEventListener('click', (e) => e.target.closest('div').remove());
          if (list) list.appendChild(tempDiv);
          gseSearchInput.value = '';
          gseResultsEl.style.display = 'none';
        };

        if (gseSearchInput && gseResultsEl) {
          gseSearchInput.addEventListener('input', () => {
            const q = gseSearchInput.value.toUpperCase();
            gseResultsEl.style.display = q ? 'block' : 'none';
            if (!q) return;

            // Search supportGroupMap from DataRepository
            // Note: supportGroupMap keys are IDs. Values are objects? 
            // We need to access the map. DataRepository doesn't expose it directly but has 'getSupportGroupsSnapshot'
            // Actually currently 'DataRepository.getSupportGroupsSnapshot' returns array.
            // Let's check getSupportGroupsSnapshot signature.
            // It returns Array.from(supportGroupMap.values())

            const groups = DataRepository.getSupportGroupsSnapshot();
            if (!groups.length) {
              gseResultsEl.innerHTML = '<div style="padding:4px;color:var(--sp-text-muted);font-size:10px;">Carregando GSEs... (clique no HUD para forçar)</div>';
              DataRepository.ensureSupportGroups(); // Trigger load if needed
              return;
            }

            const matches = groups.filter(g => (g.name || '').toUpperCase().includes(q) || (g.id || '').includes(q)).slice(0, 15);

            if (!matches.length) {
              gseResultsEl.innerHTML = '<div style="padding:4px;color:var(--sp-text-muted);font-size:10px;">Nenhum resultado.</div>';
            } else {
              gseResultsEl.innerHTML = matches.map(g => `
                  <div class="smax-gse-pick" data-id="${g.id}" data-name="${Utils.escapeHtml(g.name)}" style="padding:5px 8px;cursor:pointer;font-size:11px;border-bottom:1px solid var(--sp-border);color:var(--sp-text);">
                    <div><strong>${Utils.escapeHtml(g.name)}</strong></div>
                    <div style="color:var(--sp-text-muted);font-size:10px;">ID: ${g.id}</div>
                  </div>
               `).join('');

              gseResultsEl.querySelectorAll('.smax-gse-pick').forEach(el => {
                el.addEventListener('click', () => {
                  addGseResult(el.dataset.id, el.dataset.name);
                });
              });
            }
          });
          gseSearchInput.addEventListener('blur', () => setTimeout(() => { gseResultsEl.style.display = 'none'; }, 200));
          gseSearchInput.addEventListener('focus', () => DataRepository.ensureSupportGroups());
        }

        // Existing deletes for initial render
        container.querySelectorAll('.smax-gse-del-btn').forEach(b => b.addEventListener('click', e => e.target.closest('div').remove()));

        // --- Matcher Logic (location + text scopes) ---
        const wireMatcherInput = (inputId, btnId, listId, scope) => {
          const input = container.querySelector(`#${inputId}`);
          const btn   = container.querySelector(`#${btnId}`);
          const list  = container.querySelector(`#${listId}`);
          if (!input || !btn || !list) return;

          const addRow = () => {
            const text = input.value.trim();
            if (!text) return;
            const escapedPattern = text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
            const row = document.createElement('div');
            row.style.cssText = 'display:flex;gap:6px;margin-bottom:6px;align-items:center;background:var(--sp-surface-2);border:1px solid var(--sp-border);padding:6px 8px;border-radius:8px;';
            row.innerHTML = `
              <input type="hidden" class="smax-matcher-pattern" value="${Utils.escapeHtml(escapedPattern)}">
              <input type="hidden" class="smax-matcher-scope" value="${Utils.escapeHtml(scope)}">
              <span style="flex:1;font-size:11px;color:var(--sp-text-muted);">contém: <strong style="color:var(--sp-text);">${Utils.escapeHtml(text)}</strong></span>
              <button class="smax-matcher-del-btn" style="color:var(--sp-danger-text);border:1px solid var(--sp-danger-border);background:var(--sp-danger-bg);padding:4px 8px;border-radius:4px;cursor:pointer;">✕</button>`;
            row.querySelector('.smax-matcher-del-btn').addEventListener('click', () => row.remove());
            list.appendChild(row);
            input.value = '';
          };

          btn.addEventListener('click', addRow);
          input.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); addRow(); } });
        };

        wireMatcherInput('smax-team-location-input', 'smax-add-location-matcher-btn', 'smax-matchers-list-location', 'location');
        wireMatcherInput('smax-team-text-input',     'smax-add-text-matcher-btn',     'smax-matchers-list-text',     'text');

        // Delete buttons for rows rendered on load
        container.querySelectorAll('.smax-matcher-del-btn').forEach(b => b.addEventListener('click', () => b.closest('div').remove()));

        // --- Person Search Logic (Existing) ---
        const searchInput = container.querySelector('#smax-team-person-search');
        const resultsEl = container.querySelector('#smax-team-person-results');

        const addWorkerResult = (name) => {
          const list = container.querySelector('#smax-workers-list');
          const tempDiv = document.createElement('div');
          tempDiv.innerHTML = `
            <div style="display:flex;gap:6px;margin-bottom:6px;align-items:center;background:var(--sp-surface-2);border:1px solid var(--sp-border);padding:8px;border-radius:8px;">
              <input type="text" class="smax-worker-name" value="${Utils.escapeHtml(name)}" style="flex:1;font-size:11px;padding:6px;border:1px solid var(--sp-border);border-radius:6px;background:var(--sp-input-bg);color:var(--sp-text);" placeholder="Nome do Responsável">
              <button class="smax-remove-temp-row" style="color:var(--sp-danger-text);border:1px solid var(--sp-danger-border);background:var(--sp-danger-bg);padding:4px 8px;border-radius:4px;cursor:pointer;">✕</button>
            </div>`;
          const row = tempDiv.firstElementChild;
          row.querySelector('.smax-remove-temp-row').addEventListener('click', () => row.remove());
          if (list) list.appendChild(tempDiv.firstElementChild);
          // Clear search
          searchInput.value = '';
          resultsEl.style.display = 'none';
        };

        if (searchInput && resultsEl) {
          const attachPickHandlers = () => {
            resultsEl.querySelectorAll('.smax-person-pick').forEach(el => {
              el.addEventListener('click', () => {
                const name = el.getAttribute('data-name');
                if (name) addWorkerResult(name);
              });
            });
          };

          let _remoteTimer = null;
          const renderSearchResults = (term) => {
            const raw = (term || '').trim();
            const q = raw.toUpperCase();
            clearTimeout(_remoteTimer);
            resultsEl.style.display = q ? 'block' : 'none';
            if (!q) return;

            // Busca local no cache (case-insensitive)
            const matches = [];
            if (DataRepository.peopleCache.size) {
              for (const p of DataRepository.peopleCache.values()) {
                const name = (p.name || '').toUpperCase();
                const upn = (p.upn || '').toUpperCase();
                if (name.includes(q) || upn.includes(q)) {
                  matches.push(p);
                  if (matches.length >= 20) break;
                }
              }
            }

            const personRow = (p) => `<div class="smax-person-pick" data-name="${Utils.escapeHtml(p.name)}" style="padding:5px 8px;cursor:pointer;font-size:11px;border-bottom:1px solid var(--sp-border);color:var(--sp-text);"><strong>${Utils.escapeHtml(p.name)}</strong> ${p.upn ? `<span style="color:var(--sp-text-muted);font-size:10px;">(${p.upn})</span>` : ''}</div>`;

            if (matches.length) {
              resultsEl.innerHTML = matches.map(personRow).join('');
              attachPickHandlers();
            } else if (q.length >= 3) {
              resultsEl.innerHTML = '<div style="padding:4px;color:var(--sp-text-muted);font-size:10px;">🔍 Buscando no SMAX...</div>';
              _remoteTimer = setTimeout(() => {
                DataRepository.searchPeopleRemote(raw).then(remote => {
                  if ((searchInput.value || '').trim().toUpperCase() !== q) return;
                  if (!remote.length) {
                    resultsEl.innerHTML = '<div style="padding:4px;color:var(--sp-text-muted);font-size:10px;">Nenhum resultado no cache nem no SMAX.</div>';
                  } else {
                    resultsEl.innerHTML = '<div style="padding:4px;font-size:9px;color:var(--sp-text-dim);border-bottom:1px solid var(--sp-border);">Resultados do SMAX (busca global)</div>' + remote.map(personRow).join('');
                    resultsEl.style.display = 'block';
                    attachPickHandlers();
                  }
                });
              }, 500);
            } else {
              resultsEl.innerHTML = '<div style="padding:4px;color:var(--sp-text-muted);font-size:10px;">Nenhum resultado. Digite 3+ letras para buscar no SMAX.</div>';
            }
          };

          searchInput.addEventListener('input', () => renderSearchResults(searchInput.value));
          searchInput.addEventListener('focus', () => renderSearchResults(searchInput.value));
          // Enter adiciona o nome digitado diretamente (fallback quando busca não encontra)
          searchInput.addEventListener('keydown', e => {
            if (e.key === 'Enter') {
              e.preventDefault();
              const name = (searchInput.value || '').trim();
              if (name) addWorkerResult(name);
            }
          });
          // Hide on blur delayed to allow click
          searchInput.addEventListener('blur', () => setTimeout(() => { resultsEl.style.display = 'none'; }, 200));
        }

        // Existing deletes
        container.querySelectorAll('.smax-worker-del-btn').forEach(b => b.addEventListener('click', e => e.target.closest('div').remove()));
      }
    };

    // Shareable config keys (no personal identity — meant for team distribution)
    const CONFIG_KEYS = [
      'nameGroups', 'ausentes', 'enableRealWrites',
      'defaultGlobalChangeId', 'teamsConfigRaw',
      'teamSignaturesRaw', 'ackMessageTemplate'
    ];

    const buildConfigJSON = () => {
      const obj = {};
      CONFIG_KEYS.forEach(key => {
        if (prefs[key] === undefined) return;
        if (key === 'teamsConfigRaw') {
          try { obj.teams = JSON.parse(prefs[key]); } catch { obj.teams = prefs[key]; }
        } else if (key === 'teamSignaturesRaw') {
          try { obj.teamSignatures = JSON.parse(prefs[key]); } catch { obj.teamSignatures = prefs[key]; }
        } else if (key === 'ausentes') {
          // Deriva ausentes dos flags isAbsent dos workers (fonte única de verdade)
          const aus = [];
          try {
            const teams = JSON.parse(prefs.teamsConfigRaw || '[]');
            if (Array.isArray(teams)) teams.forEach(t => {
              if (Array.isArray(t.workers)) t.workers.forEach(w => {
                if (w.isAbsent && w.name && !aus.includes(w.name)) aus.push(w.name);
              });
            });
          } catch {}
          obj.ausentes = aus;
        } else {
          obj[key] = prefs[key];
        }
      });
      obj._version = '1.0';
      return JSON.stringify(obj, null, 2);
    };

    const applyConfigJSON = (raw) => {
      let parsed;
      try { parsed = JSON.parse(raw); }
      catch (err) { return { ok: false, msg: `JSON inválido: ${err.message}` }; }
      if (typeof parsed !== 'object' || parsed === null) return { ok: false, msg: 'O JSON deve ser um objeto.' };
      let count = 0;
      const details = [];
      CONFIG_KEYS.forEach(key => {
        if (key === 'teamsConfigRaw' && parsed.teams !== undefined) {
          prefs.teamsConfigRaw = typeof parsed.teams === 'string' ? parsed.teams : JSON.stringify(parsed.teams);
          const teams = Array.isArray(parsed.teams) ? parsed.teams : [];
          details.push(`Equipes: ${teams.length} (${teams.map(t => t.name || t.id).join(', ')})`);
          count++;
        } else if (key === 'teamSignaturesRaw' && parsed.teamSignatures !== undefined) {
          prefs.teamSignaturesRaw = typeof parsed.teamSignatures === 'string' ? parsed.teamSignatures : JSON.stringify(parsed.teamSignatures);
          const sigCount = typeof parsed.teamSignatures === 'object' ? Object.keys(parsed.teamSignatures).length : 0;
          details.push(`Assinaturas de equipe: ${sigCount} equipe(s)`);
          count++;
        } else if (parsed[key] !== undefined) {
          prefs[key] = parsed[key];
          count++;
          if (key === 'nameGroups') {
            const n = typeof parsed[key] === 'object' ? Object.keys(parsed[key]).length : 0;
            details.push(`Grupos de nomes: ${n} grupo(s)`);
          } else if (key === 'ausentes') {
            const arr = Array.isArray(parsed[key]) ? parsed[key] : [];
            details.push(`Ausentes: ${arr.length} (${arr.join(', ') || 'nenhum'})`);
          } else if (key === 'ackMessageTemplate') {
            details.push(`Msg. recebimento: "${(parsed[key] || '').substring(0, 40)}${(parsed[key] || '').length > 40 ? '…' : ''}"`);
          } else if (key === 'defaultGlobalChangeId') {
            details.push(`ID Global: ${parsed[key] || '(vazio)'}`);
          } else if (key === 'enableRealWrites') {
            details.push(`Gravação real: ${parsed[key] ? 'SIM' : 'NÃO'}`);
          }
        }
      });
      if (!count) return { ok: false, msg: 'Nenhuma chave de configuração reconhecida.' };
      savePrefs();
      TeamsConfig.reload();
      reloadConfig();
      return { ok: true, msg: `${count} configurações aplicadas. ✓\n${details.join('\n')}` };
    };

    const publishConfigToGit = (onStatus) => {
      const token  = (prefs.githubToken || '').trim();
      const rawUrl = (prefs.sharedConfigUrl || '').trim();
      if (!token)  return onStatus('Configure o Token do GitHub primeiro.', false);
      if (!rawUrl) return onStatus('URL do shared-config não configurada.', false);

      const m = rawUrl.match(/^https:\/\/raw\.githubusercontent\.com\/([^/]+)\/([^/]+)\/([^/]+)\/(.+)$/);
      if (!m) return onStatus('URL deve ser raw.githubusercontent.com/{owner}/{repo}/{branch}/{path}.', false);
      const [, owner, repo, branch, filePath] = m;
      const apiUrl = `https://api.github.com/repos/${owner}/${repo}/contents/${filePath}`;
      const headers = { 'Authorization': `Bearer ${token}`, 'Accept': 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', 'Content-Type': 'application/json' };

      onStatus('Buscando arquivo atual no GitHub...', null);

      // Busca SHA atual do arquivo
      GM_xmlhttpRequest({
        method: 'GET', url: `${apiUrl}?ref=${branch}`, headers,
        onload: (res) => {
          let sha = '';
          let remote = null;
          try {
            if (res.status !== 200) throw new Error(`HTTP ${res.status}`);
            const meta = JSON.parse(res.responseText);
            sha = meta.sha;
            // Conteúdo atual direto da API (sem o cache de ~5 min do raw.githubusercontent.com)
            try { remote = JSON.parse(decodeURIComponent(escape(atob((meta.content || '').replace(/\s/g, ''))))); } catch {}
          } catch (e) {
            return onStatus(`Erro ao buscar arquivo: ${e.message}`, false);
          }

          // Monta novo conteúdo — preserva campos de outros scripts (ex: campos do Toolkit)
          const existing = remote || SharedConfig.get() || {};
          let teams = [];
          try { teams = JSON.parse(prefs.teamsConfigRaw); } catch {}
          let teamSigs = {};
          try { teamSigs = JSON.parse(prefs.teamSignaturesRaw || '{}'); } catch {}
          // Deriva ausentes dos flags isAbsent dos workers (fonte única de verdade)
          const ausentes = [];
          if (Array.isArray(teams)) {
            teams.forEach(t => {
              if (Array.isArray(t.workers)) {
                t.workers.forEach(w => {
                  if (w.isAbsent && w.name && !ausentes.includes(w.name)) ausentes.push(w.name);
                });
              }
            });
          }
          const newData = {
            ...existing,
            _version: ((existing._version || 0) * 1 + 1),
            _updatedAt: new Date().toISOString().split('T')[0],
            _description: existing._description || 'Configuração compartilhada SMAX Toolkit TJSP.',
            nameGroups: prefs.nameGroups || {},
            ausentes,
            enableRealWrites: prefs.enableRealWrites,
            defaultGlobalChangeId: prefs.defaultGlobalChangeId || '',
            teams,
            teamSignatures: teamSigs,
            ackMessageTemplate: prefs.ackMessageTemplate || '',
            scripts: existing.scripts || { sol: [], disc: [] },
          };
          const content = btoa(unescape(encodeURIComponent(JSON.stringify(newData, null, 2))));

          onStatus('Publicando no GitHub...', null);
          GM_xmlhttpRequest({
            method: 'PUT', url: apiUrl, headers,
            data: JSON.stringify({ message: `chore: atualiza shared-config SMAX Toolkit v${newData._version}`, content, sha, branch }),
            onload: (r) => {
              if (r.status === 200 || r.status === 201) {
                onStatus(`✓ Publicado! v${newData._version} — todos receberão na próxima sincronização.`, true);
                // Aplica o que acabou de ser publicado; não relê o raw (CDN pode devolver a versão antiga)
                SharedConfig.setData(newData);
              } else {
                let detail = '';
                try { detail = JSON.parse(r.responseText).message || ''; } catch {}
                onStatus(`Erro HTTP ${r.status}${detail ? ': ' + detail : ''}.`, false);
              }
            },
            onerror: () => onStatus('Erro de rede ao publicar.', false),
          });
        },
        onerror: () => onStatus('Erro de rede ao buscar arquivo.', false),
      });
    };

    /* ── Section content renderers ── */

    const renderSectionGeral = () => {
      const triadorName = prefs.myPersonName || '';
      return `
        <div style="display:flex;flex-direction:column;gap:14px;">
          <div class="smax-sp-card">
            <div style="display:flex;align-items:center;gap:10px;margin-bottom:12px;">
              <span style="font-size:20px;">👤</span>
              <div>
                <div style="font-weight:600;color:var(--sp-primary);font-size:15px;">Quem é você?</div>
                <div class="smax-sp-muted">Seu nome será vinculado aos chamados globais</div>
              </div>
            </div>
            <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;">
              <div style="flex:1;position:relative;min-width:180px;">
                <input type="text" id="smax-triador-search" placeholder="Buscar por nome..."
                  style="width:100%;padding:9px 12px;border-radius:8px;font-size:13px;box-sizing:border-box;transition:border-color .15s,box-shadow .15s;">
                <div id="smax-triador-results" style="display:none;position:absolute;top:100%;left:0;right:0;max-height:220px;overflow-y:auto;background:var(--sp-surface-2);border:1px solid var(--sp-input-border);border-top:none;border-radius:0 0 8px 8px;z-index:200;box-shadow:0 12px 24px rgba(0,0,0,.5);"></div>
              </div>
              ${triadorName ? `
                <div id="smax-triador-current" style="display:flex;align-items:center;padding:8px 14px;background:var(--sp-send);border-radius:8px;font-size:12px;color:#fff;font-weight:500;white-space:nowrap;box-shadow:0 4px 12px var(--sp-ring);flex-shrink:0;">
                  ✓ ${Utils.escapeHtml(triadorName)}
                </div>
              ` : `
                <div id="smax-triador-current" style="display:flex;align-items:center;padding:8px 14px;background:var(--sp-danger-bg);border:1px solid var(--sp-danger-border);border-radius:8px;font-size:12px;color:var(--sp-danger-text);white-space:nowrap;flex-shrink:0;">
                  ⚠️ Não configurado
                </div>
              `}
            </div>
          </div>
        </div>
        <div class="smax-sp-card">
          <div class="smax-sp-section-title">☁️ Config. Compartilhada</div>
          <div class="smax-sp-muted" style="margin-bottom:10px;">
            Equipes e scripts carregados de um arquivo JSON público (GitHub). Todos os usuários que apontarem para a mesma URL recebem as mesmas configurações automaticamente.
          </div>
          <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-bottom:8px;">
            <input type="text" id="smax-shared-url-input" value="${Utils.escapeHtml(prefs.sharedConfigUrl || '')}"
              placeholder="https://raw.githubusercontent.com/..."
              style="flex:1;min-width:200px;padding:7px 10px;border-radius:7px;font-size:11px;box-sizing:border-box;">
            <button type="button" id="smax-shared-save-btn" style="padding:7px 14px;border:none;border-radius:7px;background:var(--sp-primary);color:var(--sp-on-accent);font-size:12px;font-weight:600;cursor:pointer;">Salvar</button>
            <button type="button" id="smax-shared-refresh-btn" style="padding:7px 14px;border:1px solid var(--sp-border);border-radius:7px;background:var(--sp-surface-2);color:var(--sp-text);font-size:11px;cursor:pointer;">↺ Atualizar</button>
          </div>
          <div id="smax-shared-status" style="font-size:11px;color:var(--sp-text-muted);min-height:16px;"></div>
        </div>
        <div class="smax-sp-card">
          <div class="smax-sp-section-title">📨 Mensagem de Recebimento</div>
          <div class="smax-sp-muted" style="margin-bottom:10px;">Texto enviado como discussão pública ao clicar em "Recebimento". Cada linha vira um parágrafo.</div>
          <textarea id="smax-ack-template-textarea" spellcheck="false"
            style="width:100%;min-height:100px;max-height:200px;resize:vertical;padding:10px 12px;border-radius:8px;font-size:13px;font-family:'Segoe UI',system-ui,sans-serif;line-height:1.5;box-sizing:border-box;">${Utils.escapeHtml(prefs.ackMessageTemplate || '')}</textarea>
          <div style="display:flex;gap:8px;margin-top:8px;">
            <button type="button" id="smax-ack-template-save-btn" style="padding:7px 14px;border:none;border-radius:7px;background:var(--sp-primary);color:var(--sp-on-accent);font-size:12px;font-weight:600;cursor:pointer;">Salvar</button>
            <button type="button" id="smax-ack-template-reset-btn" style="padding:7px 14px;border:1px solid var(--sp-border);border-radius:7px;background:var(--sp-surface-2);color:var(--sp-text);font-size:11px;cursor:pointer;">↺ Restaurar padrão</button>
          </div>
          <div id="smax-ack-template-status" style="font-size:11px;color:var(--sp-text-muted);min-height:16px;margin-top:6px;"></div>
        </div>
        <div class="smax-sp-card">
          <div class="smax-sp-section-title">🔧 Exportar / Importar Configuração</div>
          <div class="smax-sp-muted" style="margin-bottom:10px;">JSON com todas as configurações, incluindo equipes. Copie para compartilhar ou cole para restaurar.</div>
          <textarea id="smax-config-io-textarea" spellcheck="false"
            style="width:100%;min-height:180px;max-height:320px;resize:vertical;padding:10px 12px;border-radius:8px;font-size:11px;font-family:'Cascadia Code','Fira Code','Consolas',monospace;line-height:1.5;box-sizing:border-box;transition:border-color .15s ease;"></textarea>
          <div id="smax-config-io-status" style="font-size:11px;color:var(--sp-text-muted);min-height:16px;margin:8px 0;white-space:pre-line;"></div>
          <div style="display:flex;flex-wrap:wrap;gap:8px;">
            <button type="button" id="smax-config-copy-btn" style="padding:8px 14px;border-radius:8px;border:1px solid var(--sp-border);background:var(--sp-surface);color:var(--sp-text);font-size:12px;cursor:pointer;">📋 Copiar</button>
            <button type="button" id="smax-config-save-btn" style="padding:8px 14px;border-radius:8px;border:none;background:var(--sp-primary);color:var(--sp-on-accent);font-size:12px;cursor:pointer;font-weight:600;">💾 Salvar localmente</button>
          </div>
          <div style="border-top:1px solid var(--sp-border);margin-top:14px;padding-top:14px;">
            <div class="smax-sp-section-title" style="font-size:12px;margin-bottom:4px;">🚀 Publicar para a equipe (Git)</div>
            <div class="smax-sp-muted" style="margin-bottom:8px;">Salva a config diretamente no GitHub. Todos os usuários recebem automaticamente na próxima sincronização.</div>
            <div style="display:flex;gap:8px;align-items:center;margin-bottom:8px;flex-wrap:wrap;">
              <input type="password" id="smax-github-token-input" placeholder="ghp_••••••••••••••••••••••••"
                value="${Utils.escapeHtml(prefs.githubToken || '')}"
                style="flex:1;min-width:180px;padding:7px 10px;border-radius:7px;font-size:11px;box-sizing:border-box;border:1px solid var(--sp-border);background:var(--sp-surface);color:var(--sp-text);">
              <button type="button" id="smax-github-token-save-btn" style="padding:7px 14px;border:none;border-radius:7px;background:var(--sp-surface-2);color:var(--sp-text);font-size:11px;border:1px solid var(--sp-border);cursor:pointer;white-space:nowrap;">Salvar token</button>
            </div>
            <button type="button" id="smax-config-publish-btn" style="width:100%;padding:10px;border-radius:8px;border:none;background:var(--sp-primary);color:var(--sp-on-accent);font-size:12px;font-weight:600;cursor:pointer;">🚀 Publicar para a equipe</button>
            <div id="smax-config-publish-status" style="font-size:11px;color:var(--sp-text-muted);min-height:16px;margin-top:8px;"></div>
          </div>
        </div>`;
    };

    const renderSectionEquipes = () => `<div style="display:flex;flex-direction:column;gap:14px;">${renderTeamsList()}</div>`;

    const renderSectionEspecialistas = () => {
      const allWorkers = [];
      TeamsConfig.getTeams().forEach(t => (t.workers || []).forEach(w => allWorkers.push({ ...w, teamName: t.name || t.id })));
      if (!allWorkers.length) return `<div class="smax-sp-card"><div class="smax-sp-muted" style="text-align:center;padding:20px;">Nenhum especialista cadastrado nas equipes.</div></div>`;
      return `
        <div class="smax-sp-card">
          <div class="smax-sp-section-title">Especialistas cadastrados</div>
          <div style="display:flex;flex-direction:column;gap:6px;">
            ${allWorkers.map(w => `
                <div style="display:flex;gap:8px;align-items:center;padding:8px 10px;border:1px solid var(--sp-border);border-radius:8px;background:var(--sp-surface-2);">
                  <div style="flex:1;min-width:100px;">
                    <div style="font-size:13px;font-weight:500;color:var(--sp-text);">${Utils.escapeHtml(w.name || '')}</div>
                    <div class="smax-sp-muted">${Utils.escapeHtml(w.teamName)}</div>
                  </div>
                </div>`).join('')}
          </div>
        </div>`;
    };

    const renderSectionDestaque = () => `
      <div class="smax-sp-card">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
          <div>
            <div class="smax-sp-section-title" style="margin-bottom:2px;">⭐ Usuários Destaque</div>
            <div class="smax-sp-muted">Solicitantes marcados recebem badge ⭐ na lista e no detalhe do chamado. Busca entre agentes e solicitantes dos chamados carregados.</div>
          </div>
          <button type="button" id="smax-det-add-btn" style="font-size:12px;padding:5px 12px;border-radius:6px;border:1px solid var(--sp-border);background:var(--sp-surface-2);color:var(--sp-text);cursor:pointer;">+ Adicionar</button>
        </div>
        <div id="smax-det-list" style="display:flex;flex-direction:column;gap:6px;max-height:320px;overflow-y:auto;margin-bottom:4px;">
          ${(personal.myDestaque || []).length === 0
            ? `<div style="font-size:12px;color:var(--sp-text-dim);text-align:center;padding:24px;">Nenhum usuário destaque cadastrado.</div>`
            : (personal.myDestaque || []).map((d, i) => `
              <div class="smax-det-item">
                <span>⭐ ${Utils.escapeHtml(typeof d === 'string' ? d : d.name || '')}${d.id ? ` <span style="font-size:9px;color:var(--sp-text-dim);">(${Utils.escapeHtml(d.id)})</span>` : ''}</span>
                <button class="smax-det-del" data-idx="${i}">✕</button>
              </div>`).join('')
          }
        </div>
        <div id="smax-det-input-row" style="display:none;margin-top:8px;position:relative;">
          <input type="text" id="smax-det-search" placeholder="Buscar por nome..." style="width:100%;padding:7px 10px;border-radius:6px;font-size:12px;box-sizing:border-box;">
          <div id="smax-det-search-results" style="display:none;position:absolute;top:100%;left:0;right:0;max-height:200px;overflow-y:auto;background:var(--sp-surface-2);border:1px solid var(--sp-input-border);border-top:none;border-radius:0 0 8px 8px;z-index:200;box-shadow:0 12px 24px rgba(0,0,0,.5);"></div>
        </div>
      </div>`;

    const renderSectionTemplates = () => `
      <div style="display:flex;flex-direction:column;gap:12px;">
        <div class="smax-sp-card">
          <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;margin-bottom:12px;">
            <div class="smax-sp-section-title" style="margin-bottom:0;">📋 Scripts de Respostas</div>
            <div style="display:flex;gap:6px;flex-wrap:wrap;">
              <button id="smax-tpl-clip-btn" title="Colar HTML do clipboard (OneNote, Word, etc.)" style="padding:6px 12px;border-radius:6px;border:1px solid var(--sp-border);background:var(--sp-surface);color:var(--sp-text);font-size:11px;cursor:pointer;">📎 Do clipboard</button>
              <button id="smax-tpl-export-btn" style="padding:6px 12px;border-radius:6px;border:1px solid var(--sp-border);background:var(--sp-surface);color:var(--sp-text);font-size:11px;cursor:pointer;">📤 Exportar JSON</button>
              <button id="smax-tpl-import-btn" style="padding:6px 12px;border-radius:6px;border:1px solid var(--sp-border);background:var(--sp-surface);color:var(--sp-text);font-size:11px;cursor:pointer;">📥 Importar JSON</button>
              <button id="smax-tpl-sync-btn" title="Importar scripts do Gerenciador de Chamados" style="padding:6px 12px;border-radius:6px;border:1px solid var(--sp-border);background:var(--sp-surface);color:var(--sp-text);font-size:11px;cursor:pointer;">☁️ Do Gerenciador</button>
              <button id="smax-tpl-new-btn" style="padding:6px 14px;border-radius:6px;border:none;background:var(--sp-primary);color:var(--sp-on-accent);font-size:12px;font-weight:600;cursor:pointer;">+ Novo</button>
            </div>
          </div>
          <div style="display:flex;gap:0;border-bottom:1px solid var(--sp-border);margin-bottom:10px;">
            <button class="smax-tpl-sp-tab active" data-disc="false" style="padding:7px 16px;border:none;border-bottom:2px solid var(--sp-primary);background:none;color:var(--sp-primary);font-size:12px;font-weight:600;cursor:pointer;">Solução</button>
            <button class="smax-tpl-sp-tab" data-disc="true" style="padding:7px 16px;border:none;border-bottom:2px solid transparent;background:none;color:var(--sp-text-muted);font-size:12px;cursor:pointer;">Discussão</button>
          </div>
          <div id="smax-tpl-sp-list" style="display:flex;flex-direction:column;gap:6px;max-height:280px;overflow-y:auto;min-height:40px;">
            <div style="color:var(--sp-text-dim);font-size:12px;text-align:center;padding:20px;">Carregando...</div>
          </div>
        </div>
        <div id="smax-tpl-sp-form" class="smax-sp-card" style="display:none;flex-direction:column;gap:10px;">
          <div class="smax-sp-section-title" style="margin-bottom:4px;">✏️ <span id="smax-tpl-sp-form-title-lbl">Novo script</span></div>
          <input id="smax-tpl-sp-title" type="text" placeholder="Título do script..." style="padding:8px 10px;border-radius:6px;font-size:13px;width:100%;box-sizing:border-box;">
          <div class="smax-sp-muted">Conteúdo (aceita HTML. Cole diretamente do OneNote, Word ou qualquer editor rico):</div>
          <textarea id="smax-tpl-sp-body" placeholder="Cole o conteúdo aqui ou escreva HTML..." style="min-height:140px;resize:vertical;padding:8px 10px;border-radius:6px;font-size:12px;font-family:'Segoe UI',system-ui,sans-serif;width:100%;box-sizing:border-box;line-height:1.5;"></textarea>
          <div id="smax-tpl-sp-disc-fields" style="display:none;flex-direction:column;gap:8px;">
            <div>
              <label style="font-size:11px;color:var(--sp-text-muted);display:block;margin-bottom:4px;">Para (opcional)</label>
              <select id="smax-tpl-sp-commentTo" style="width:100%;padding:8px 10px;border-radius:6px;font-size:13px;box-sizing:border-box;min-height:38px;line-height:1.4;">
                <option value="">(Não definido)</option>
                <option value="Agent">Agente</option>
                <option value="User">Usuário</option>
                <option value="Vendor">Fornecedor</option>
                <option value="ExternalServiceDesk">Central Externa</option>
                <option value="Stakeholder">Participantes</option>
              </select>
            </div>
            <div>
              <label style="font-size:11px;color:var(--sp-text-muted);display:block;margin-bottom:4px;">Objetivo (opcional)</label>
              <select id="smax-tpl-sp-purposeCode" style="width:100%;padding:8px 10px;border-radius:6px;font-size:13px;box-sizing:border-box;min-height:38px;line-height:1.4;">
                <option value="">(Não definido)</option>
                <option value="StatusUpdate">Atualização de status</option>
                <option value="FollowUp">Acompanhamento</option>
                <option value="Resolution">Resolução</option>
                <option value="RequestMoreInformation">Solicitar mais informações</option>
                <option value="ProvideInformation">Fornecer informações</option>
                <option value="Diagnosis">Diagnóstico</option>
                <option value="SCCDComment_c">Comentário para SCCD</option>
              </select>
            </div>
          </div>
          <div style="display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap;">
            <button id="smax-tpl-sp-cancel" style="padding:7px 14px;border-radius:6px;border:1px solid var(--sp-border);background:var(--sp-surface);color:var(--sp-text-muted);font-size:12px;cursor:pointer;">Cancelar</button>
            <button id="smax-tpl-sp-save" style="padding:7px 18px;border-radius:6px;border:none;background:var(--sp-primary);color:var(--sp-on-accent);font-size:12px;font-weight:600;cursor:pointer;">Salvar script</button>
          </div>
        </div>
        <div id="smax-tpl-import-area" class="smax-sp-card" style="display:none;flex-direction:column;gap:8px;">
          <div class="smax-sp-section-title" style="margin-bottom:4px;">📥 Importar scripts (JSON)</div>
          <div class="smax-sp-muted">Cole o JSON exportado anteriormente:</div>
          <textarea id="smax-tpl-import-json-input" style="min-height:100px;resize:vertical;padding:8px 10px;border-radius:6px;font-size:11px;font-family:monospace;width:100%;box-sizing:border-box;"></textarea>
          <div style="display:flex;gap:8px;justify-content:flex-end;">
            <button id="smax-tpl-import-cancel" style="padding:6px 12px;border-radius:6px;border:1px solid var(--sp-border);background:var(--sp-surface);color:var(--sp-text-muted);font-size:12px;cursor:pointer;">Cancelar</button>
            <button id="smax-tpl-import-confirm" style="padding:6px 14px;border-radius:6px;border:none;background:var(--sp-primary);color:var(--sp-on-accent);font-size:12px;font-weight:600;cursor:pointer;">Importar</button>
          </div>
        </div>
      </div>`;

    const renderSectionRespostas = () => `
      <div style="display:flex;flex-direction:column;gap:14px;">
        <div class="smax-sp-card">
          <div class="smax-sp-section-title">📨 Módulo de Respostas</div>
          <div class="smax-sp-muted" style="margin-bottom:14px;">
            Abre o painel de respostas em cima da tela atual. Selecione um colaborador, filtre por equipe e status, redija a solução com editor de texto e envie em lote.
          </div>
          <button id="smax-launch-resp-btn" style="padding:11px 28px;border-radius:8px;border:none;cursor:pointer;font-size:14px;font-weight:700;background:var(--sp-primary);color:var(--sp-on-accent);transition:opacity .15s;">
            📨 Abrir Respostas
          </button>
        </div>
        <div class="smax-sp-card">
          <div class="smax-sp-section-title">📖 Como usar</div>
          <ul style="margin:4px 0 0;padding-left:18px;font-size:12px;color:var(--sp-text);line-height:1.7;">
            <li>Selecione as equipes e clique <strong>↺ Carregar</strong> para buscar os chamados.</li>
            <li>Filtre por status operacional (Ativo, Em Andamento, Aguardando…).</li>
            <li>Clique num chamado para ver descrição, discussões, anexos e redigir a solução.</li>
            <li>Use <strong>📋 Scripts de Respostas</strong> para inserir um texto pronto.</li>
            <li>Selecione vários chamados (checkbox) e clique <strong>ENVIAR</strong> para responder em lote.</li>
            <li>Use <strong>🔗 Vincular</strong> para vincular um ou vários chamados a um Global — sem especialista, a designação é automática.</li>
            <li>Use o campo <strong>🔍 Buscar por número</strong> (topo da lista) para carregar qualquer chamado pelo ID, mesmo fora da lista atual.</li>
            <li>Chamados VIP e usuários em destaque são sinalizados no cabeçalho do detalhe.</li>
            <li style="color:var(--sp-danger-text);font-weight:600;">CUIDADO: Vincular Global não verifica se o número informado é válido.</li>
          </ul>
        </div>
        <div class="smax-sp-card">
          <div class="smax-sp-section-title">📤 Botões de Encaminhamento Rápido</div>
          <div class="smax-sp-muted" style="margin-bottom:10px;">Configure os botões exibidos ao alterar GSE com encaminhamento. Cada botão tem um rótulo e um texto pré-definido.</div>
          <div id="smax-fwd-btns-list" style="display:flex;flex-direction:column;gap:6px;margin-bottom:8px;"></div>
          <button id="smax-fwd-btns-add" style="padding:4px 14px;border-radius:6px;border:1px solid var(--sp-border);background:var(--sp-surface-2);color:var(--sp-text);font-size:11px;cursor:pointer;">+ Adicionar</button>
        </div>
        <div class="smax-sp-card">
          <div class="smax-sp-section-title">📊 Relatório de Atividades</div>
          <div class="smax-sp-muted" style="margin-bottom:10px;">Filtre por período e veja um resumo das ações realizadas (respostas, vínculos, transferências…).</div>
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:10px;">
            <label style="font-size:11px;color:var(--sp-text-muted);">De:</label>
            <input type="date" id="smax-resp-report-from-sp" style="background:var(--sp-surface-2);border:1px solid var(--sp-border);border-radius:5px;padding:4px 8px;color:var(--sp-text);font-size:11px;outline:none;">
            <label style="font-size:11px;color:var(--sp-text-muted);">Até:</label>
            <input type="date" id="smax-resp-report-to-sp" style="background:var(--sp-surface-2);border:1px solid var(--sp-border);border-radius:5px;padding:4px 8px;color:var(--sp-text);font-size:11px;outline:none;">
            <button type="button" id="smax-resp-report-gen-sp" style="padding:5px 14px;border:none;border-radius:6px;background:var(--sp-accent);color:var(--sp-on-accent);font-size:11px;font-weight:600;cursor:pointer;">Gerar</button>
            <button type="button" id="smax-resp-report-export-sp" style="padding:5px 14px;border:1px solid var(--sp-border);border-radius:6px;background:var(--sp-surface-2);color:var(--sp-text);font-size:11px;cursor:pointer;display:none;">⬇ Exportar CSV</button>
          </div>
          <div id="smax-resp-report-content-sp"></div>
        </div>
      </div>`;

    const renderSectionAssinaturas = () => {
      const sigs = SignatureManager.getPersonalSignatures();
      const sigsHtml = sigs.map((s, i) => `
        <div class="smax-sig-row" data-idx="${i}" style="display:flex;flex-direction:column;gap:6px;padding:10px;border:1px solid var(--sp-border);border-radius:8px;background:var(--sp-surface-2);">
          <div style="display:flex;gap:6px;align-items:center;">
            <input type="text" class="smax-sig-name" value="${Utils.escapeHtml(s.name || '')}" placeholder="Nome (ex: Suporte N1)"
              style="flex:1;padding:5px 8px;border:1px solid var(--sp-border);border-radius:6px;background:var(--sp-input-bg);color:var(--sp-text);font-size:12px;outline:none;">
            <button class="smax-sig-del-btn" style="background:none;border:1px solid var(--sp-danger-text);border-radius:6px;color:var(--sp-danger-text);cursor:pointer;padding:4px 10px;font-size:11px;">✕ Remover</button>
          </div>
          <textarea class="smax-sig-html" placeholder="<p>Atenciosamente,<br>Suporte TJSP</p>" rows="4"
            style="width:100%;padding:7px 10px;border:1px solid var(--sp-border);border-radius:6px;background:var(--sp-input-bg);color:var(--sp-text);font-size:11px;resize:vertical;box-sizing:border-box;font-family:monospace;outline:none;">${Utils.escapeHtml(s.html || '')}</textarea>
          <div class="smax-sig-preview" style="padding:8px 10px;border:1px dashed var(--sp-border);border-radius:6px;font-size:12px;color:var(--sp-text);min-height:20px;line-height:1.5;">${Utils.sanitizeRichText(s.html || '') || '<em style="color:var(--sp-text-muted);">Pré-visualização da assinatura</em>'}</div>
        </div>`).join('');

      return `
      <div style="display:flex;flex-direction:column;gap:14px;">
        <div class="smax-sp-card">
          <div class="smax-sp-section-title">✒️ Assinaturas Pessoais</div>
          <div class="smax-sp-muted" style="margin-bottom:10px;">
            Assinaturas pessoais que aparecem no seletor ✒️ do editor de solução. Use HTML para formatação.<br>
            Para assinaturas por equipe, edite cada equipe na aba <b>Equipes</b>.
          </div>
          <div id="smax-sig-list" style="display:flex;flex-direction:column;gap:8px;margin-bottom:10px;">${sigsHtml}</div>
          <button id="smax-sig-add-btn" style="padding:6px 16px;border:1px dashed var(--sp-border);border-radius:8px;background:transparent;color:var(--sp-text-muted);cursor:pointer;font-size:12px;transition:all .15s;">+ Adicionar Assinatura</button>
        </div>
      </div>`;
    };

    const wireAssinaturasEvents = () => {
      const saveSigs = () => {
        const rows = container.querySelectorAll('.smax-sig-row');
        const sigs = Array.from(rows).map(row => ({
          name: row.querySelector('.smax-sig-name')?.value?.trim() || '',
          html: row.querySelector('.smax-sig-html')?.value?.trim() || ''
        })).filter(s => s.name || s.html);
        SignatureManager.savePersonalSignatures(sigs);
      };

      const updatePreview = (row) => {
        const htmlEl = row.querySelector('.smax-sig-html');
        const previewEl = row.querySelector('.smax-sig-preview');
        if (htmlEl && previewEl) {
          const html = htmlEl.value.trim();
          previewEl.innerHTML = Utils.sanitizeRichText(html) || '<em style="color:var(--sp-text-muted);">Pré-visualização da assinatura</em>';
        }
      };

      const wireRow = (row) => {
        row.querySelector('.smax-sig-name')?.addEventListener('input', saveSigs);
        const htmlEl = row.querySelector('.smax-sig-html');
        if (htmlEl) {
          htmlEl.addEventListener('input', () => { saveSigs(); updatePreview(row); });
        }
        row.querySelector('.smax-sig-del-btn')?.addEventListener('click', () => { row.remove(); saveSigs(); });
      };

      container.querySelectorAll('.smax-sig-row').forEach(wireRow);

      container.querySelector('#smax-sig-add-btn')?.addEventListener('click', () => {
        const listEl = container.querySelector('#smax-sig-list');
        if (!listEl) return;
        const div = document.createElement('div');
        div.className = 'smax-sig-row';
        Object.assign(div.style, { display:'flex', flexDirection:'column', gap:'6px', padding:'10px', border:'1px solid var(--sp-border)', borderRadius:'8px', background:'var(--sp-surface-2)' });
        div.innerHTML = `
          <div style="display:flex;gap:6px;align-items:center;">
            <input type="text" class="smax-sig-name" placeholder="Nome (ex: Suporte N1)"
              style="flex:1;padding:5px 8px;border:1px solid var(--sp-border);border-radius:6px;background:var(--sp-input-bg);color:var(--sp-text);font-size:12px;outline:none;">
            <button class="smax-sig-del-btn" style="background:none;border:1px solid var(--sp-danger-text);border-radius:6px;color:var(--sp-danger-text);cursor:pointer;padding:4px 10px;font-size:11px;">✕ Remover</button>
          </div>
          <textarea class="smax-sig-html" placeholder="<p>Atenciosamente,<br>Suporte TJSP</p>" rows="4"
            style="width:100%;padding:7px 10px;border:1px solid var(--sp-border);border-radius:6px;background:var(--sp-input-bg);color:var(--sp-text);font-size:11px;resize:vertical;box-sizing:border-box;font-family:monospace;outline:none;"></textarea>
          <div class="smax-sig-preview" style="padding:8px 10px;border:1px dashed var(--sp-border);border-radius:6px;font-size:12px;color:var(--sp-text);min-height:20px;line-height:1.5;"><em style="color:var(--sp-text-muted);">Pré-visualização da assinatura</em></div>`;
        listEl.appendChild(div);
        wireRow(div);
        div.querySelector('.smax-sig-name')?.focus();
      });
    };

    const renderSectionContent = () => {
      switch (activeSection) {
        case 'geral':         return renderSectionGeral();
        case 'equipes':       return renderSectionEquipes();
        case 'especialistas': return renderSectionEspecialistas();
        case 'destaque':      return renderSectionDestaque();
        case 'templates':     return renderSectionTemplates();
        case 'respostas':     return renderSectionRespostas();
        case 'assinaturas':   return renderSectionAssinaturas();
        default:              return renderSectionGeral();
      }
    };

    /* ── Per-section event wiring ── */

    const wireGeralEvents = () => {
      if (!container) return;
      const triadorSearch  = container.querySelector('#smax-triador-search');
      const triadorResults = container.querySelector('#smax-triador-results');

      if (triadorSearch && triadorResults) {
        const selectTriador = (personId, personName) => {
          prefs.myPersonId   = personId;
          prefs.myPersonName = personName;
          savePrefs();
          triadorSearch.value = '';
          triadorResults.style.display = 'none';
          renderPanel();
        };
        const renderTriadorResults = (term) => {
          const q = (term || '').trim().toUpperCase();
          triadorResults.style.display = q ? 'block' : 'none';
          if (!q) return;
          if (!DataRepository.peopleCache.size) {
            triadorResults.innerHTML = '<div style="padding:8px;color:var(--sp-text-muted);font-size:11px;">Carregando...</div>';
            return;
          }
          const people = [...DataRepository.peopleCache.values()];
          const matches = people.filter(p =>
            (p.name || '').toUpperCase().includes(q) || (p.upn || '').toUpperCase().includes(q)
          ).slice(0, 10);
          if (!matches.length) {
            triadorResults.innerHTML = '<div style="padding:8px;color:var(--sp-text-muted);font-size:11px;">Nenhum resultado.</div>';
          } else {
            triadorResults.innerHTML = matches.map(p => `
              <div class="smax-triador-pick" data-id="${p.id}" data-name="${Utils.escapeHtml(p.name)}"
                style="padding:6px 8px;cursor:pointer;font-size:11px;border-bottom:1px solid var(--sp-border);transition:background .1s;">
                <div style="font-weight:500;color:var(--sp-text);">${Utils.escapeHtml(p.name)}</div>
                <div style="color:var(--sp-text-muted);font-size:10px;">${Utils.escapeHtml(p.upn || p.id)}</div>
              </div>
            `).join('');
            triadorResults.querySelectorAll('.smax-triador-pick').forEach(el => {
              el.addEventListener('click', () => selectTriador(el.dataset.id, el.dataset.name));
            });
          }
        };
        triadorSearch.addEventListener('input', () => renderTriadorResults(triadorSearch.value));
        triadorSearch.addEventListener('focus', () => {
          DataRepository.ensurePeopleLoaded();
          if (triadorSearch.value) renderTriadorResults(triadorSearch.value);
        });
        triadorSearch.addEventListener('blur', () => setTimeout(() => { triadorResults.style.display = 'none'; }, 200));
      }

      // Row click (outside the pill) toggles the switch
      container.querySelectorAll('.smax-module-row').forEach(row => {
        row.addEventListener('click', (e) => {
          if (e.target.closest('.smax-toggle-sw')) return;
          const cb = row.querySelector('.smax-pref-toggle');
          if (cb) { cb.checked = !cb.checked; cb.dispatchEvent(new Event('change')); }
        });
      });
      // Checkbox change: save state, update row style, trigger module
      container.querySelectorAll('.smax-pref-toggle').forEach(cb => {
        cb.addEventListener('change', () => {
          const key = cb.dataset.key;
          if (!(key in prefs)) return;
          prefs[key] = cb.checked;
          savePrefs();
          const row = cb.closest('.smax-module-row');
          if (row) row.classList.toggle('smax-active', cb.checked);
        });
      });

      // SharedConfig — salvar URL e atualizar
      const sharedStatusEl = container.querySelector('#smax-shared-status');
      const showSharedStatus = () => {
        if (!sharedStatusEl) return;
        const { text, loading } = SharedConfig.getStatus();
        sharedStatusEl.textContent = loading ? '⏳ ' + text : text;
      };
      showSharedStatus();

      container.querySelector('#smax-shared-save-btn')?.addEventListener('click', () => {
        const urlInput = container.querySelector('#smax-shared-url-input');
        const newUrl = (urlInput?.value || '').trim();
        prefs.sharedConfigUrl = newUrl;
        savePrefs();
        if (sharedStatusEl) sharedStatusEl.textContent = 'URL salva. Clique em Atualizar para buscar.';
      });

      container.querySelector('#smax-shared-refresh-btn')?.addEventListener('click', async () => {
        const urlInput = container.querySelector('#smax-shared-url-input');
        const newUrl = (urlInput?.value || '').trim();
        if (newUrl) { prefs.sharedConfigUrl = newUrl; savePrefs(); }
        if (sharedStatusEl) sharedStatusEl.textContent = '⏳ Buscando...';
        await SharedConfig.refresh(true);
        showSharedStatus();
      });

      // Ack template
      const ackTextarea = container.querySelector('#smax-ack-template-textarea');
      const ackStatusEl = container.querySelector('#smax-ack-template-status');
      container.querySelector('#smax-ack-template-save-btn')?.addEventListener('click', () => {
        prefs.ackMessageTemplate = ackTextarea?.value || '';
        savePrefs();
        if (ackStatusEl) ackStatusEl.textContent = 'Template salvo.';
      });
      container.querySelector('#smax-ack-template-reset-btn')?.addEventListener('click', () => {
        const def = PrefStore.defaults.ackMessageTemplate;
        if (ackTextarea) ackTextarea.value = def;
        prefs.ackMessageTemplate = def;
        savePrefs();
        if (ackStatusEl) ackStatusEl.textContent = 'Restaurado ao padrão.';
      });

      // Exportar / Importar Configuração JSON
      const cfgTextarea   = container.querySelector('#smax-config-io-textarea');
      const cfgStatusEl   = container.querySelector('#smax-config-io-status');
      const cfgCopyBtn    = container.querySelector('#smax-config-copy-btn');
      const cfgSaveBtn    = container.querySelector('#smax-config-save-btn');
      const pubBtn        = container.querySelector('#smax-config-publish-btn');
      const pubStatusEl   = container.querySelector('#smax-config-publish-status');
      const tokenInput    = container.querySelector('#smax-github-token-input');
      const tokenSaveBtn  = container.querySelector('#smax-github-token-save-btn');
      if (cfgTextarea) cfgTextarea.value = buildConfigJSON();
      const setCfgStatus = (msg, color) => {
        if (cfgStatusEl) { cfgStatusEl.textContent = msg; cfgStatusEl.style.color = color || 'var(--sp-text-muted)'; }
      };
      const setPubStatus = (msg, ok) => {
        if (pubStatusEl) { pubStatusEl.textContent = msg; pubStatusEl.style.color = ok === true ? '#4ade80' : ok === false ? '#fca5a5' : 'var(--sp-text-muted)'; }
      };
      tokenSaveBtn?.addEventListener('click', () => {
        prefs.githubToken = (tokenInput?.value || '').trim();
        savePrefs();
        setPubStatus('Token salvo. ✓', true);
      });
      pubBtn?.addEventListener('click', () => {
        if (pubBtn.disabled) return;
        pubBtn.disabled = true;
        const origLabel = pubBtn.textContent;
        pubBtn.textContent = '⏳ Publicando...';
        publishConfigToGit((msg, ok) => {
          setPubStatus(msg, ok);
          if (ok !== null) { pubBtn.disabled = false; pubBtn.textContent = origLabel; }
        });
      });
      cfgCopyBtn?.addEventListener('click', () => {
        if (!cfgTextarea?.value.trim()) return;
        navigator.clipboard.writeText(cfgTextarea.value)
          .then(() => setCfgStatus('Copiado! ✓', '#4ade80'))
          .catch(() => { cfgTextarea.select(); document.execCommand('copy'); setCfgStatus('Copiado! ✓', '#4ade80'); });
      });
      cfgSaveBtn?.addEventListener('click', () => {
        const raw = (cfgTextarea?.value || '').trim();
        if (!raw) { setCfgStatus('O campo está vazio.', '#fca5a5'); return; }
        const result = applyConfigJSON(raw);
        setCfgStatus(result.msg, result.ok ? '#4ade80' : '#fca5a5');
        if (result.ok) setTimeout(() => renderPanel(), 300);
      });
    };

    const wireDestaqueEvents = () => {
      if (!container) return;
      const detAddBtn   = container.querySelector('#smax-det-add-btn');
      const detInputRow = container.querySelector('#smax-det-input-row');
      const detSearch   = container.querySelector('#smax-det-search');
      const detResults  = container.querySelector('#smax-det-search-results');
      if (detSearch && detResults) {
        let detSearchTimeout = null;
        let detSearchSeq = 0; // para ignorar respostas de buscas antigas

        // Busca por prefixo na API usando operadores >= / <
        const searchPeopleByPrefix = async (term) => {
          const escaped = term.replace(/'/g, "''");
          const lastChar = escaped.charAt(escaped.length - 1);
          const upperBound = escaped.slice(0, -1) + String.fromCharCode(lastChar.charCodeAt(0) + 1);
          const data = await ApiClient.request('ems/Person', {
            method: 'GET',
            searchParams: {
              layout: 'Id,Name,Upn,Email',
              filter: `Name >= '${escaped}' and Name < '${upperBound}'`,
              size: '20',
              order: 'Name asc',
            },
            includeTenantParam: true,
            timeout: 10000,
          });
          const results = [];
          for (const ent of (data?.entities || [])) {
            if (!ent || typeof ent !== 'object') continue;
            const props = ent.properties || {};
            const id = props.Id != null ? String(props.Id) : '';
            if (!id) continue;
            const name = (props.Name || '').toString().trim();
            if (!name) continue;
            results.push({ id, name, upn: (props.Upn || '').toString().trim() });
          }
          return results;
        };

        // Busca local nos caches (substring)
        const searchLocal = (q) => {
          const results = [];
          const seen = new Set();
          const add = (id, name, upn) => {
            if (seen.has(id)) return;
            seen.add(id);
            results.push({ id, name, upn });
          };
          for (const [id, p] of DataRepository.peopleCache) {
            if ((p.name || '').toLowerCase().includes(q) || (p.upn || '').toLowerCase().includes(q)) {
              add(id, p.name || '', p.upn || '');
            }
          }
          for (const [, entry] of DataRepository.triageCache) {
            const pid = entry.requestedForPersonId;
            if (pid && (entry.requestedForName || '').toLowerCase().includes(q)) {
              add(pid, entry.requestedForName, '');
            }
          }
          return results;
        };

        const renderResults = (matches) => {
          const existingIds = new Set((personal.myDestaque || []).map(d => d.id).filter(Boolean));
          const filtered = matches.filter(p => !existingIds.has(p.id));
          if (!filtered.length) {
            detResults.innerHTML = '<div style="padding:8px;color:var(--sp-text-muted);font-size:11px;">Nenhuma pessoa encontrada.</div>';
          } else {
            detResults.innerHTML = filtered.slice(0, 15).map(p => `
              <div class="smax-det-result" data-id="${Utils.escapeHtml(p.id)}" data-name="${Utils.escapeHtml(p.name)}"
                style="padding:6px 10px;cursor:pointer;font-size:12px;border-bottom:1px solid var(--sp-border);color:var(--sp-text);transition:background .1s;">
                ${Utils.escapeHtml(p.name)}${p.upn ? ` <span style="font-size:10px;color:var(--sp-text-dim);">(${Utils.escapeHtml(p.upn)})</span>` : ''}
              </div>`).join('');
            detResults.querySelectorAll('.smax-det-result').forEach(item => {
              item.addEventListener('mouseenter', () => { item.style.background = 'var(--sp-primary-bg)'; });
              item.addEventListener('mouseleave', () => { item.style.background = ''; });
              item.addEventListener('click', () => {
                if (!Array.isArray(personal.myDestaque)) personal.myDestaque = [];
                personal.myDestaque.push({ id: item.dataset.id, name: item.dataset.name });
                savePersonal();
                renderPanel();
              });
            });
          }
          detResults.style.display = 'block';
        };

        if (detAddBtn) detAddBtn.addEventListener('click', () => {
          detInputRow.style.display = 'block';
          detSearch?.focus();
          DataRepository.ensurePeopleLoaded();
        });

        detSearch.addEventListener('input', () => {
          clearTimeout(detSearchTimeout);
          const q = (detSearch.value || '').trim();
          if (q.length < 2) { detResults.style.display = 'none'; return; }

          // Resultado local imediato
          const localMatches = searchLocal(q.toLowerCase());
          if (localMatches.length) {
            renderResults(localMatches);
          } else {
            detResults.innerHTML = '<div style="padding:8px;color:var(--sp-text-muted);font-size:11px;">Buscando...</div>';
            detResults.style.display = 'block';
          }

          // Busca na API (debounced)
          const seq = ++detSearchSeq;
          detSearchTimeout = setTimeout(() => {
            searchPeopleByPrefix(q)
              .then(apiMatches => {
                if (seq !== detSearchSeq) return; // busca mais recente já disparou
                // Mesclar: local (substring) + API (prefixo), sem duplicatas
                const merged = new Map();
                for (const p of localMatches) merged.set(p.id, p);
                for (const p of apiMatches) if (!merged.has(p.id)) merged.set(p.id, p);
                renderResults([...merged.values()]);
              })
              .catch(err => {
                if (seq !== detSearchSeq) return;
                console.warn('[SMAX] Destaque API search error:', err);
                // Mantém resultados locais se já renderizados
                if (!localMatches.length) {
                  detResults.innerHTML = '<div style="padding:8px;color:var(--sp-text-muted);font-size:11px;">Nenhuma pessoa encontrada.</div>';
                }
              });
          }, 400);
        });
        detSearch.addEventListener('blur', () => setTimeout(() => { detResults.style.display = 'none'; }, 250));
      }
      container.querySelectorAll('.smax-det-del').forEach(btn => {
        btn.addEventListener('click', () => {
          const idx = parseInt(btn.dataset.idx, 10);
          if (!isNaN(idx)) { personal.myDestaque.splice(idx, 1); savePersonal(); renderPanel(); }
        });
      });
    };

    const wireTemplatesEvents = () => {
      if (!container) return;
      let tplActiveDisc = false;
      let tplEditingIdx = null;

      const getTplList = () => container.querySelector('#smax-tpl-sp-list');
      const getForm    = () => container.querySelector('#smax-tpl-sp-form');
      const getImport  = () => container.querySelector('#smax-tpl-import-area');

      const renderTplList = () => {
        const listEl = getTplList();
        if (!listEl) return;
        const items = Templates.load(tplActiveDisc);
        if (!items.length) {
          listEl.innerHTML = `<div style="color:var(--sp-text-dim);font-size:12px;text-align:center;padding:20px;">Nenhum script. Clique em "+ Novo" para criar.</div>`;
          return;
        }
        listEl.innerHTML = items.map((t, i) => `
          <div class="smax-tpl-sp-item" data-idx="${i}" style="display:flex;align-items:center;gap:8px;padding:9px 12px;border:1px solid var(--sp-border);border-radius:8px;background:var(--sp-surface-2);cursor:pointer;transition:border-color .15s,background .15s;">
            <div style="flex:1;min-width:0;">
              <div style="font-size:13px;font-weight:600;color:var(--sp-text);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${Utils.escapeHtml(t.title)}</div>
              <div style="font-size:11px;color:var(--sp-text-dim);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${Utils.escapeHtml((t.html||'').replace(/<[^>]+>/g,' ').trim().slice(0,80))}</div>
            </div>
            <button class="smax-tpl-sp-edit-btn" data-idx="${i}" title="Editar" style="flex-shrink:0;padding:4px 8px;border-radius:5px;border:1px solid var(--sp-border);background:none;color:var(--sp-text-muted);font-size:11px;cursor:pointer;">✏️</button>
            <button class="smax-tpl-sp-del-btn" data-idx="${i}" title="Excluir" style="flex-shrink:0;padding:4px 8px;border-radius:5px;border:1px solid var(--sp-danger-border);background:var(--sp-danger-bg);color:var(--sp-danger-text);font-size:11px;cursor:pointer;">✕</button>
          </div>
        `).join('');

        listEl.querySelectorAll('.smax-tpl-sp-edit-btn').forEach(btn => {
          btn.addEventListener('click', (e) => { e.stopPropagation(); openTplForm(parseInt(btn.dataset.idx, 10)); });
        });
        listEl.querySelectorAll('.smax-tpl-sp-del-btn').forEach(btn => {
          btn.addEventListener('click', (e) => {
            e.stopPropagation();
            const idx = parseInt(btn.dataset.idx, 10);
            const arr = Templates.load(tplActiveDisc);
            if (confirm(`Excluir "${arr[idx]?.title}"?`)) {
              arr.splice(idx, 1);
              Templates.save(tplActiveDisc, arr);
              renderTplList();
            }
          });
        });
      };

      const openTplForm = (idx = null) => {
        tplEditingIdx = idx;
        const formEl = getForm();
        if (!formEl) return;
        const arr = Templates.load(tplActiveDisc);
        const tpl = idx !== null ? arr[idx] : null;
        formEl.querySelector('#smax-tpl-sp-form-title-lbl').textContent = idx !== null ? 'Editar script' : 'Novo script';
        formEl.querySelector('#smax-tpl-sp-title').value = tpl?.title || '';
        formEl.querySelector('#smax-tpl-sp-body').value  = tpl?.html  || '';
        // Campos extras de discussão
        const discFields = formEl.querySelector('#smax-tpl-sp-disc-fields');
        if (discFields) {
          discFields.style.display = tplActiveDisc ? 'flex' : 'none';
          const commentToSel = formEl.querySelector('#smax-tpl-sp-commentTo');
          const purposeSel = formEl.querySelector('#smax-tpl-sp-purposeCode');
          if (commentToSel) commentToSel.value = tpl?.commentTo || '';
          if (purposeSel) purposeSel.value = tpl?.purposeCode || '';
        }
        formEl.style.display = 'flex';
        formEl.querySelector('#smax-tpl-sp-title').focus();
        // Hide import area
        const imp = getImport(); if (imp) imp.style.display = 'none';
      };

      const closeTplForm = () => {
        tplEditingIdx = null;
        const formEl = getForm(); if (formEl) formEl.style.display = 'none';
      };

      const saveTplForm = () => {
        const formEl = getForm(); if (!formEl) return;
        const title = (formEl.querySelector('#smax-tpl-sp-title').value || '').trim();
        const html  = (formEl.querySelector('#smax-tpl-sp-body').value  || '').trim();
        if (!title) { alert('Informe um título para o script.'); return; }
        const entry = { title, html };
        if (tplActiveDisc) {
          const commentTo = formEl.querySelector('#smax-tpl-sp-commentTo')?.value || '';
          const purposeCode = formEl.querySelector('#smax-tpl-sp-purposeCode')?.value || '';
          if (commentTo) entry.commentTo = commentTo;
          if (purposeCode) entry.purposeCode = purposeCode;
        }
        const arr = Templates.load(tplActiveDisc);
        if (tplEditingIdx !== null) arr[tplEditingIdx] = entry;
        else arr.push(entry);
        Templates.save(tplActiveDisc, arr);
        closeTplForm();
        renderTplList();
      };

      // Tabs
      container.querySelectorAll('.smax-tpl-sp-tab').forEach(tab => {
        tab.addEventListener('click', () => {
          tplActiveDisc = tab.dataset.disc === 'true';
          container.querySelectorAll('.smax-tpl-sp-tab').forEach(t => {
            const isActive = t === tab;
            t.style.borderBottomColor  = isActive ? 'var(--sp-primary)' : 'transparent';
            t.style.color = isActive ? 'var(--sp-primary)' : 'var(--sp-text-muted)';
            t.style.fontWeight = isActive ? '600' : '400';
            if (isActive) t.classList.add('active'); else t.classList.remove('active');
          });
          closeTplForm();
          renderTplList();
        });
      });

      // New button
      container.querySelector('#smax-tpl-new-btn')?.addEventListener('click', () => openTplForm(null));

      // Form buttons
      container.querySelector('#smax-tpl-sp-save')?.addEventListener('click', saveTplForm);
      container.querySelector('#smax-tpl-sp-cancel')?.addEventListener('click', closeTplForm);

      // Paste from clipboard (OneNote / Word rich HTML)
      container.querySelector('#smax-tpl-clip-btn')?.addEventListener('click', async () => {
        openTplForm(null);
        const bodyEl = container.querySelector('#smax-tpl-sp-body');
        if (!bodyEl) return;
        try {
          // Tenta ler HTML do clipboard (Chrome 86+, Firefox 127+)
          const items = await navigator.clipboard.read();
          for (const item of items) {
            if (item.types.includes('text/html')) {
              const blob = await item.getType('text/html');
              const html = await blob.text();
              bodyEl.value = html;
              return;
            }
          }
          // Fallback: plain text
          const text = await navigator.clipboard.readText();
          bodyEl.value = text;
        } catch {
          // Fallback silencioso: usuário pode colar manualmente no campo
          bodyEl.placeholder = 'Cole o conteúdo aqui com Ctrl+V...';
          bodyEl.focus();
        }
      });

      // Sync from Gerenciador de Chamados (Supabase)
      container.querySelector('#smax-tpl-sync-btn')?.addEventListener('click', async () => {
        const btn = container.querySelector('#smax-tpl-sync-btn');
        const origLabel = btn?.textContent;
        if (btn) { btn.disabled = true; btn.textContent = '⏳ Importando...'; }
        try {
          const equipeId = await GM_getValue('smax_gerenciador_equipe_id', null);
          let url = `${SMAX_SB_URL}/rest/v1/scripts_customizados?select=nome,conteudo_bruto&deletado=eq.false&order=nome`;
          if (equipeId) url += `&equipe_id=eq.${equipeId}`;
          const resp = await fetch(url, {
            headers: { 'Authorization': `Bearer ${SMAX_SB_KEY}`, 'apikey': SMAX_SB_KEY, 'Accept': 'application/json' }
          });
          if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
          const scripts = await resp.json();
          if (!Array.isArray(scripts)) throw new Error('Resposta inesperada da API');
          const arr = Templates.load(tplActiveDisc);
          let added = 0;
          scripts.forEach(s => {
            if (s.nome && s.conteudo_bruto && !arr.find(t => t.title === s.nome)) {
              arr.push({ title: s.nome, html: s.conteudo_bruto });
              added++;
            }
          });
          Templates.save(tplActiveDisc, arr);
          renderTplList();
          alert(`✅ ${added} script(s) importado(s). ${scripts.length - added} já existiam.`);
        } catch(e) {
          alert('Erro ao importar do Gerenciador: ' + e.message + (e.message.includes('equipe') ? '\n\nDica: abra o Gerenciador de Chamados uma vez para sincronizar sua equipe.' : ''));
        } finally {
          if (btn) { btn.disabled = false; btn.textContent = origLabel; }
        }
      });

      // Export JSON
      container.querySelector('#smax-tpl-export-btn')?.addEventListener('click', () => {
        const data = { sol: Templates.load(false), disc: Templates.load(true) };
        const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url; a.download = 'smax_templates.json';
        document.body.appendChild(a); a.click(); document.body.removeChild(a);
        setTimeout(() => URL.revokeObjectURL(url), 2000);
      });

      // Import JSON — show textarea
      container.querySelector('#smax-tpl-import-btn')?.addEventListener('click', () => {
        const imp = getImport(); if (!imp) return;
        imp.style.display = imp.style.display === 'flex' ? 'none' : 'flex';
        closeTplForm();
      });
      container.querySelector('#smax-tpl-import-cancel')?.addEventListener('click', () => {
        const imp = getImport(); if (imp) imp.style.display = 'none';
      });
      container.querySelector('#smax-tpl-import-confirm')?.addEventListener('click', () => {
        const raw = (container.querySelector('#smax-tpl-import-json-input')?.value || '').trim();
        if (!raw) return;
        try {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) {
            // Format: array of {title, html}
            const arr = Templates.load(tplActiveDisc);
            parsed.forEach(t => { if (t.title) arr.push(t); });
            Templates.save(tplActiveDisc, arr);
          } else if (parsed.sol || parsed.disc) {
            // Format: {sol:[...], disc:[...]}
            if (Array.isArray(parsed.sol))  { const s = Templates.load(false); parsed.sol.forEach(t => s.push(t));  Templates.save(false, s); }
            if (Array.isArray(parsed.disc)) { const d = Templates.load(true);  parsed.disc.forEach(t => d.push(t)); Templates.save(true,  d); }
          }
          const imp = getImport(); if (imp) imp.style.display = 'none';
          renderTplList();
          alert('Scripts importados com sucesso!');
        } catch(e) { alert('JSON inválido: ' + e.message); }
      });

      // Initial render
      renderTplList();
    };

    const wireRespostasEvents = () => {
      if (!container) return;

      // ── Botões de encaminhamento rápido ──
      const fwdListEl = container.querySelector('#smax-fwd-btns-list');
      const fwdAddBtn = container.querySelector('#smax-fwd-btns-add');

      const getForwardingButtons = () => {
        try { return JSON.parse(prefs.forwardingButtonsRaw || '[]'); } catch { return []; }
      };
      const saveForwardingButtons = () => {
        const rows = fwdListEl ? fwdListEl.querySelectorAll('.smax-fwd-btn-row') : [];
        const btns = Array.from(rows).map(row => ({
          label: row.querySelector('.smax-fwd-btn-label')?.value?.trim() || '',
          text:  row.querySelector('.smax-fwd-btn-text')?.value?.trim()  || '',
        })).filter(b => b.label || b.text);
        prefs.forwardingButtonsRaw = JSON.stringify(btns);
        savePrefs();
      };
      const renderForwardingRow = (btn, idx) => {
        const row = document.createElement('div');
        row.className = 'smax-fwd-btn-row';
        row.style.cssText = 'display:flex;align-items:flex-start;gap:5px;margin-bottom:6px;';
        row.innerHTML = `
          <div style="display:flex;flex-direction:column;gap:3px;flex-shrink:0;">
            <input class="smax-fwd-btn-label" placeholder="Rótulo" value="${Utils.escapeHtml(btn.label || '')}"
              style="width:110px;padding:4px 7px;border-radius:5px;border:1px solid var(--sp-border);background:var(--sp-surface-2);color:var(--sp-text);font-size:11px;outline:none;">
            <button class="smax-fwd-btn-remove" style="padding:2px 8px;border-radius:5px;border:1px solid var(--sp-danger-border);background:var(--sp-danger-bg);color:var(--sp-danger);font-size:12px;cursor:pointer;">× Remover</button>
          </div>
          <textarea class="smax-fwd-btn-text" placeholder="Texto de encaminhamento (pode ser elaborado, com múltiplas linhas)..."
            style="flex:1;min-height:72px;padding:5px 7px;border-radius:5px;border:1px solid var(--sp-border);background:var(--sp-surface-2);color:var(--sp-text);font-size:11px;outline:none;resize:vertical;line-height:1.5;font-family:inherit;">${Utils.escapeHtml(btn.text || '')}</textarea>`;
        row.querySelector('.smax-fwd-btn-label')?.addEventListener('input', saveForwardingButtons);
        row.querySelector('.smax-fwd-btn-text')?.addEventListener('input', saveForwardingButtons);
        row.querySelector('.smax-fwd-btn-remove')?.addEventListener('click', () => { row.remove(); saveForwardingButtons(); });
        return row;
      };
      const renderForwardingList = () => {
        if (!fwdListEl) return;
        fwdListEl.innerHTML = '';
        getForwardingButtons().forEach((btn, i) => fwdListEl.appendChild(renderForwardingRow(btn, i)));
      };
      renderForwardingList();
      fwdAddBtn?.addEventListener('click', () => {
        if (!fwdListEl) return;
        fwdListEl.appendChild(renderForwardingRow({ label: '', text: '' }, fwdListEl.children.length));
      });

      const launchBtn = container.querySelector('#smax-launch-resp-btn');
      if (launchBtn) {
        launchBtn.addEventListener('mouseenter', () => { launchBtn.style.transform = 'translateY(-2px)'; launchBtn.style.boxShadow = '0 10px 28px var(--sp-ring)'; });
        launchBtn.addEventListener('mouseleave', () => { launchBtn.style.transform = ''; launchBtn.style.boxShadow = ''; });
        launchBtn.addEventListener('click', () => {
          container.style.display = 'none';
          const bd = document.getElementById('smax-settings-backdrop');
          if (bd) bd.style.display = 'none';
          ResponseHUD.open();
        });
      }

      // Pré-preenche datas ao renderizar
      const today = new Date();
      const pad = n => String(n).padStart(2, '0');
      const fmt = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
      const toInput = container.querySelector('#smax-resp-report-to-sp');
      const fromInput = container.querySelector('#smax-resp-report-from-sp');
      if (toInput && !toInput.value) toInput.value = fmt(today);
      if (fromInput && !fromInput.value) {
        const from = new Date(today); from.setDate(from.getDate() - 30);
        fromInput.value = fmt(from);
      }

      const genBtn = container.querySelector('#smax-resp-report-gen-sp');
      const exportBtn = container.querySelector('#smax-resp-report-export-sp');
      const contentEl = container.querySelector('#smax-resp-report-content-sp');
      let spFilteredEntries = [];

      genBtn?.addEventListener('click', async () => {
        const fromVal = fromInput?.value;
        const toVal = toInput?.value;
        if (!fromVal || !toVal || !contentEl) return;
        const fromTs = new Date(fromVal + 'T00:00:00').getTime();
        const toTs = new Date(toVal + 'T23:59:59').getTime();
        genBtn.disabled = true;
        genBtn.textContent = '…';
        contentEl.innerHTML = '<div style="color:var(--sp-text-muted);font-size:12px;padding:10px 0;">Consultando Supabase…</div>';
        let entries, source;
        try {
          entries = await ActivityLog.fetchFromSupabase(fromTs, toTs);
          source = '☁ Supabase';
        } catch (e) {
          console.warn('[SMAX] Supabase fetch failed, using local:', e);
          entries = ActivityLog.getEntries().filter(e => e.ts >= fromTs && e.ts <= toTs);
          source = '⚠ Local';
        }
        genBtn.disabled = false;
        genBtn.textContent = 'Gerar';
        if (!entries.length) {
          contentEl.innerHTML = '<div style="color:var(--sp-text-muted);font-size:12px;padding:10px 0;">Nenhuma atividade no período.</div>';
          if (exportBtn) exportBtn.style.display = 'none';
          return;
        }
        const counts = { RESPONDIDO: 0, VINCULO_GLOBAL: 0, TRANSFERIDO: 0, DESIGNADO: 0, STATUS: 0, OUTRO: 0 };
        for (const e of entries) counts[e.relevantWork] = (counts[e.relevantWork] || 0) + 1;
        const uniqueTickets = new Set(entries.map(e => e.ticketId)).size;
        const pad2 = n => String(n).padStart(2, '0');
        const fmtDate = ts => { const d = new Date(ts); return `${pad2(d.getDate())}/${pad2(d.getMonth()+1)}/${d.getFullYear()}`; };
        const fmtTime = ts => { const d = new Date(ts); return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`; };
        const summaryHtml = `
          <div style="font-size:10px;color:var(--sp-text-muted);margin-bottom:8px;">Fonte: <b>${source}</b> — ${entries.length} registro(s)</div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px;">
            ${[['Respondidos','RESPONDIDO','var(--sp-success-text)'],['Vinc. Global','VINCULO_GLOBAL','var(--sp-accent)'],['Transferidos','TRANSFERIDO','var(--sp-pending)'],['Designados','DESIGNADO','var(--sp-pending)'],['Status Op.','STATUS','var(--sp-success)'],['Outros','OUTRO','var(--sp-text-dim)']].map(([label, key, color]) =>
              `<div style="background:var(--sp-surface-2);border:1px solid var(--sp-border);border-radius:8px;padding:6px 12px;text-align:center;">
                <div style="font-size:16px;font-weight:700;color:${color};">${counts[key]||0}</div>
                <div style="font-size:10px;color:var(--sp-text-muted);">${label}</div>
              </div>`
            ).join('')}
            <div style="background:var(--sp-surface-2);border:1px solid var(--sp-border);border-radius:8px;padding:6px 12px;text-align:center;">
              <div style="font-size:16px;font-weight:700;color:var(--sp-text);">${uniqueTickets}</div>
              <div style="font-size:10px;color:var(--sp-text-muted);">Chamados únicos</div>
            </div>
            <div style="background:var(--sp-surface-2);border:1px solid var(--sp-border);border-radius:8px;padding:6px 12px;text-align:center;">
              <div style="font-size:16px;font-weight:700;color:var(--sp-text);">${entries.length}</div>
              <div style="font-size:10px;color:var(--sp-text-muted);">Total ações</div>
            </div>
          </div>
          <div style="overflow-x:auto;">
          <table style="width:100%;border-collapse:collapse;font-size:11px;">
            <thead><tr style="background:var(--sp-surface-2);">
              <th style="padding:5px 8px;text-align:left;color:var(--sp-text-muted);font-weight:600;white-space:nowrap;">Hora</th>
              <th style="padding:5px 8px;text-align:left;color:var(--sp-text-muted);font-weight:600;white-space:nowrap;">Data</th>
              <th style="padding:5px 8px;text-align:left;color:var(--sp-text-muted);font-weight:600;">Chamado</th>
              <th style="padding:5px 8px;text-align:left;color:var(--sp-text-muted);font-weight:600;">Descrição</th>
              <th style="padding:5px 8px;text-align:left;color:var(--sp-text-muted);font-weight:600;">Ação</th>
              <th style="padding:5px 8px;text-align:left;color:var(--sp-text-muted);font-weight:600;">Detalhe</th>
              <th style="padding:5px 8px;text-align:left;color:var(--sp-text-muted);font-weight:600;">Usuário</th>
            </tr></thead>
            <tbody>${entries.slice().reverse().map((e, i) => {
              const desc = (e.ticketSubject || DataRepository.triageCache.get(e.ticketId)?.subjectText || '').slice(0, 60);
              const detalhe = e.globalChangeId ? `→ Global #${e.globalChangeId}` : e.statusSCCDTo ? `→ ${STATUS_SCCD_LABELS?.[e.statusSCCDTo] || e.statusSCCDTo}` : e.transferredTo ? `→ ${e.transferredTo}` : e.assignedTo ? `→ ${e.assignedTo}` : '';
              return `<tr style="background:${i%2===0?'transparent':'var(--sp-surface-2)'};border-bottom:1px solid var(--sp-border);">
                <td style="padding:4px 8px;color:var(--sp-text);font-weight:600;white-space:nowrap;">${fmtTime(e.ts)}</td>
                <td style="padding:4px 8px;color:var(--sp-text-muted);white-space:nowrap;">${fmtDate(e.ts)}</td>
                <td style="padding:4px 8px;color:var(--sp-accent);white-space:nowrap;">#${Utils.escapeHtml(e.ticketId)}</td>
                <td style="padding:4px 8px;color:var(--sp-text);max-width:200px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;" title="${Utils.escapeHtml(desc)}">${Utils.escapeHtml(desc)}</td>
                <td style="padding:4px 8px;color:var(--sp-text);white-space:nowrap;">${Utils.escapeHtml(e.relevantWork)}</td>
                <td style="padding:4px 8px;color:var(--sp-text-muted);white-space:nowrap;">${Utils.escapeHtml(detalhe)}</td>
                <td style="padding:4px 8px;color:var(--sp-text-muted);white-space:nowrap;">${Utils.escapeHtml(e.user||'')}</td>
              </tr>`;
            }).join('')}
            </tbody>
          </table>
          </div>`;
        contentEl.innerHTML = summaryHtml;
        if (exportBtn) { exportBtn.style.display = ''; spFilteredEntries = entries; }
      });

      exportBtn?.addEventListener('click', () => Utils.exportActivityCsv(spFilteredEntries));
    };

    /* ── Main render ── */

    const renderPanel = () => {
      if (!container) return;

      container.innerHTML = `
        ${renderHeader()}
        <div style="display:flex;flex:1;min-height:0;overflow:hidden;">
          ${renderSidebar()}
          <div id="smax-settings-content">
            ${renderSectionContent()}
          </div>
        </div>
      `;

      // Header button events
      const themeToggleBtn = container.querySelector('#smax-theme-toggle-btn');
      if (themeToggleBtn) themeToggleBtn.addEventListener('click', ThemeManager.toggle);
      const panelCloseBtn = container.querySelector('#smax-settings-close-btn');
      if (panelCloseBtn) panelCloseBtn.addEventListener('click', () => {
        container.style.display = 'none';
        const bd = document.getElementById('smax-settings-backdrop');
        if (bd) bd.style.display = 'none';
      });

      // Sidebar navigation
      container.querySelectorAll('.smax-sidebar-item').forEach(btn => {
        btn.addEventListener('click', () => {
          activeSection = btn.dataset.section;
          editingTeamId = null;
          renderPanel();
        });
      });

      // Section event wiring
      switch (activeSection) {
        case 'geral':         wireGeralEvents();         break;
        case 'equipes':       wireTeamEvents();          break;
        case 'especialistas': break;
        case 'destaque':      wireDestaqueEvents();      break;
        case 'templates':     wireTemplatesEvents();     break;
        case 'respostas':     wireRespostasEvents();     break;
        case 'assinaturas':   wireAssinaturasEvents();   break;
      }
    };

    const init = () => {
      if (container) return;
      toggleBtn = document.createElement('button');
      toggleBtn.id = 'smax-settings-btn';
      toggleBtn.textContent = '⚙️';
      toggleBtn.title = 'Configurações';
      Object.assign(toggleBtn.style, { position: 'fixed', right: '12px', bottom: '12px', zIndex: 999999, border: 'none' });
      document.body.appendChild(toggleBtn);

      const backdropEl = document.createElement('div');
      backdropEl.id = 'smax-settings-backdrop';
      backdropEl.style.cssText = 'position:fixed;inset:0;z-index:999998;display:none;background:rgba(0,0,0,0.38);backdrop-filter:blur(2px);-webkit-backdrop-filter:blur(2px);transition:opacity .2s;';
      document.body.appendChild(backdropEl);

      container = document.createElement('div');
      container.id = 'smax-settings';
      Object.assign(container.style, {
        position: 'fixed',
        top: '0',
        right: '0',
        bottom: '0',
        left: '0',
        width: '100vw',
        height: '100vh',
        zIndex: '999999',
        borderRadius: '0',
        boxShadow: 'none',
        display: 'none',
        fontSize: '14px',
        flexDirection: 'column',
        overflow: 'hidden',
      });
      document.body.appendChild(container);

      const openPanel = () => {
        DataRepository.ensurePeopleLoaded();
        reloadConfig();
        renderPanel();
        container.style.display = 'flex';
        backdropEl.style.display = 'block';
        ThemeManager.init();
      };
      _openPanel = openPanel;
      const closePanel = () => {
        container.style.display = 'none';
        backdropEl.style.display = 'none';
      };

      backdropEl.addEventListener('click', closePanel);

      // ESC fecha o painel de configurações
      document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && container && container.style.display === 'flex') closePanel();
      });

      toggleBtn.addEventListener('click', () => {
        const visible = container.style.display === 'flex';
        if (!visible) openPanel(); else closePanel();
      });
    };

    return { init, renderPanel, open: () => { if (_openPanel) _openPanel(); } };
  })();

  /* =========================================================
   * Shared status maps (ResponseHUD + SettingsPanel)
   * =======================================================*/
  const REQUEST_STATUS_LABELS = {
    RequestStatusNew:                         'Novo',
    RequestStatusReady:                       'Pronto',
    RequestStatusInProgress:                  'Em Andamento',
    RequestStatusPending:                     'Usuário Final Pendente',
    RequestStatusSuspended:                   'Suspenso',
    RequestStatusComplete:                    'Concluído',
    RequestStatusPendingParent:               'Elemento Primário Pendente',
    RequestStatusRejected:                    'Rejeitado',
    RequestStatusCancelled:                   'Cancelado',
    RequestStatusPendingVendor:               'Fornecedor Pendente',
    RequestStatusPendingExternalServiceDesk:  'Central de Serviços Externa Pendente',
    RequestStatusPendingSpecialOperation:     'Operação Especial Pendente',
    RequestStatusActive:                      'Ativo',
    RequestStatusAccepted:                    'Aceito',
    RequestStatusReject:                      'Rejeitado',
    RequestStatusPendingApproval:             'Aguardando Aprovação',
    RequestStatusPendingCustomer:             'Aguardando Solicitante',
    RequestStatusClassify:                    'Classificar',
    RequestStatusAbandon:                     'Abandonado',
    RequestStatusPendingChange:               'Aguardando Mudança',
    DecursoDePrazo_c:                         'Decurso de Prazo',
  };

  const STATUS_SCCD_LABELS = {
    Agendado_c:                              'Agendado',
    Aguardando3Nivel_c:                      'Aguardando 3º Nível',
    AguardandoAceiteDefinitivo_c:            'Aguardando Aceite Definitivo',
    AguardandoAceiteCancelamento_c:          'Aguardando Aceite do Cancelamento',
    AguardandoAtendimento_c:                 'Aguardando Atendimento',
    AguardandoCliente_c:                     'Aguardando Cliente',
    AguardandoClienteContato1_c:             'Aguardando Cliente – Contato 1',
    AguardandoClienteContato1DiaZero_c:      'Aguardando Cliente – Contato 1 (Dia Zero)',
    AguardandoClienteContato2_c:             'Aguardando Cliente – Contato 2',
    AguardandoClienteContato3_c:             'Aguardando Cliente – Contato 3',
    AguardandoColeta_c:                      'Aguardando Coleta',
    AguardandoContinuidadeAtendimento_c:     'Aguardando Continuidade de Atendimento',
    AguardandoDocumentacao_c:                'Aguardando Documentação',
    AguardandoEquipeConfiguracao_c:          'Aguardando Equipe de Configuração',
    AguardandoGarantiaFabricante_c:          'Aguardando Garantia do Fabricante',
    AguardandoInformacaoProcedimento_c:      'Aguardando Informação de Procedimento',
    AguardandoInstalacaoProducao_c:          'Aguardando Instalação em Produção',
    AguardandoOutraEquipe_c:                 'Aguardando Outra Equipe',
    AguardandoPeca_c:                        'Aguardando Peça',
    AguardandoRetornoCliente_c:              'Aguardando Retorno do Cliente',
    AguardandoRetornoFornecedor_c:           'Aguardando Retorno do Fornecedor',
    AguardandoSTI_c:                         'Aguardando STI',
    ATUALIZADOUSUARIOTEAMS_c:                'Atualizado pelo Usuário do Teams',
    DevolucaoFaltaSubsidio_c:                'Devolução falta de subsídio',
    DevolucaoAtendimentoIT2B_c:              'Devolução para Atendimento IT2B',
    AnaliseATIPG_c:                          'Em Análise ATIPG',
    EmAnaliseEmpresa_c:                      'Em Análise Empresa',
    AnaliseSAAB_c:                           'Em Análise SAAB',
    EmAnaliseTJSP_c:                         'Em Análise TJSP',
    EmAtendimento_c:                         'Em Atendimento',
    EmRota_c:                                'Em Rota',
    EnviaGSE_c:                              'Envia para GSE',
    EnviadoReparoExterno_c:                  'Enviado para Reparo Externo',
    EquipamentoEnviadoReparo_c:              'Equipamento Enviado para Reparo',
    ErroIntegracao_c:                        'Erro na Integração',
    Fechado_c:                               'Fechado',
    DecursoPrazo_c:                          'Fechado por Decurso de Prazo',
    DecursoDePrazo_c:                        'Fechado por Decurso de Prazo',
    GarantiaRecusada_c:                      'Garantia Recusada',
    LaudoDescarte_c:                         'Laudo para Descarte',
    MetricaAguardando_c:                     'Métricas - Aguardando',
    MetricaCancelada_c:                      'Métricas - Cancelada',
    MetricaAnalisa_c:                        'Métricas - Em Análise',
    MetricaEmExecucao_c:                     'Métricas - Em Execução',
    MetricaHomologada_c:                     'Métricas - Homologada',
    MetricaRejeitada_c:                      'Métricas - Rejeitada',
    PecaDevolvida_c:                         'Peça Devolvida',
    PecaEnviada_c:                           'Peça Enviada',
    PedidoPeca_c:                            'Pedido de Peça',
    PedidoPecaComBackup_c:                   'Pedido de Peça com Backup',
    PedidoRecategorizacao_c:                 'Pedido de Recategorização',
    RatAnexada_c:                            'Rat Anexada',
    ReparoLaboratorio_c:                     'Reparo em Laboratório',
    RetornoAnalise_c:                        'Retorno Análise',
    RetornoAtividade_c:                      'Retorno de Atividade',
    TarefaConcluidaLogista_c:                'Tarefa Concluída Logística',
    TarefaConcluidaParcialLogisti_c:         'Tarefa Concluída Parcial Logística',
  };

  const humanReadableStatus = (raw) => {
    if (!raw) return '';
    if (REQUEST_STATUS_LABELS[raw]) return REQUEST_STATUS_LABELS[raw];
    return raw.replace(/^RequestStatus/i, '').replace(/([a-z])([A-Z])/g, '$1 $2');
  };

  /* =========================================================
   * ResponseHUD — painel de respostas a chamados
   * =======================================================*/
  const ResponseHUD = (() => {
    let backdrop = null;

    // State
    let selectedPersonId = '';
    let selectedPersonName = '';
    const selectedStatuses        = new Set(); // vazio = sem filtro de Status Operacional
    const selectedRequestStatuses = new Set(); // vazio = sem filtro de Status (regular)
    const selectedAssignees       = new Set(); // vazio = sem filtro de designado; '' = nenhum
    const selectedTeamIds   = new Set();  // equipes selecionadas para busca por GSE
    let ticketList = [];
    let allFetchedEntries = []; // todos os resultados da última busca (antes do filtro de status)
    let selectedTicketIds = new Set();
    let activeTicketId = '';
    let realChildCountMap = new Map(); // parentId -> contagem real de filhos (via API)
    let personSearchTimeout = null;
    let scriptsCache = null; // apenas resultados do DB/SharedConfig — local sempre fresh
    // Alterações pendentes compartilhadas — aplicadas a TODOS os tickets selecionados ao enviar
    let batchPending = {}; // { gse?: {id,name}, assignee?: {id,name} }
    let pendingStatusByTicket = {}; // { [ticketId]: {key, label} } — por ticket, fora do batchPending
    let pendingStatusSCCDByTicket = {}; // { [ticketId]: {key, label} } — StatusSCCDSMAX_c por ticket
    // Cache das discussões renderizadas — permite lookup por índice no handler do botão Replicar
    let currentDiscussions = [];
    // Cache de seguidores existentes no SMAX — { ticketId: [{id, name}] }
    let existingFollowersMap = new Map();
    // Filtro de texto livre sobre a lista já carregada
    let textFilter = '';
    // Ordenação da lista
    let sortField = 'id';   // 'id' | 'createTime' | 'status' | 'assignee'
    let sortDir   = 'desc';
    // Virtual scroll
    const VS_ITEM_H   = 66; // altura estimada por item (px) — média entre 2 e 3 linhas
    const VS_OVERSCAN = 8;  // itens extras acima/abaixo do viewport
    let _vsRafId = null;
    let _vsProgrammaticScroll = false;

    const getBatchPending = () => batchPending;
    const setBatchPending = (field, value) => {
      if (value === null) delete batchPending[field];
      else batchPending[field] = value;
    };
    const clearBatchPending = () => {
      batchPending = {};
      // Reset visual dos botões toggle (Seguir / Recebimento / Escalar)
      const sfBtn = backdrop?.querySelector('#smax-resp-selffollow-btn');
      if (sfBtn) sfBtn.classList.remove('dirty');
      const ackBtn = backdrop?.querySelector('#smax-resp-ack-btn');
      if (ackBtn) ackBtn.classList.remove('dirty');
      const escBtn = backdrop?.querySelector('#smax-resp-escalate-btn');
      if (escBtn) escBtn.classList.remove('dirty');
    };

    const close = () => {
      if (backdrop) backdrop.style.display = 'none';
      const settingsBtn = document.getElementById('smax-settings-btn');
      if (settingsBtn) settingsBtn.style.display = '';
    };

    // ── Editor de solução do ResponseHUD (contenteditable + toolbar) ──
    let _savedRange = null;

    const getRespSolutionData = () => {
      const el = backdrop?.querySelector('#smax-resp-solution-editor');
      return el ? el.innerHTML : '';
    };
    const setRespSolutionData = (html) => {
      const el = backdrop?.querySelector('#smax-resp-solution-editor');
      if (el) el.innerHTML = html || '';
    };
    const getRespSolutionText = () => {
      const el = backdrop?.querySelector('#smax-resp-solution-editor');
      return el ? (el.textContent || '').trim() : '';
    };

    const setStatusMsg = (msg, color) => {
      const el = backdrop?.querySelector('#smax-resp-status-msg');
      if (!el) return;
      el.textContent = msg;
      el.style.color = color || '#9ca3af';
    };

    const getSelectedCompletionCode = () => {
      const active = backdrop?.querySelector('.smax-resp-completion-btn.active');
      return active?.dataset?.code || null;
    };

    const updateSendButton = () => {
      const btn = backdrop?.querySelector('#smax-resp-send-btn');
      if (!btn) return;
      const count = selectedTicketIds.size;
      const hasSolution = !!getRespSolutionText() && !!getSelectedCompletionCode();
      const pending = getBatchPending();
      const hasPending = !!(pending.gse || pending.assignee || pending.followers?.length || pending.ackMessage || pendingStatusByTicket[activeTicketId] || pendingStatusSCCDByTicket[activeTicketId]);
      if (count > 1) {
        btn.textContent = hasSolution ? `Enviar em lote (${count})` : `Atualizar em lote (${count})`;
        btn.style.background = 'linear-gradient(135deg,#22c55e,#16a34a)';
      } else if (!hasSolution && hasPending) {
        btn.textContent = 'Atualizar';
        btn.style.background = 'linear-gradient(135deg,#3b82f6,#1d4ed8)';
      } else if (hasSolution) {
        btn.textContent = 'Enviar';
        btn.style.background = 'linear-gradient(135deg,#22c55e,#16a34a)';
      } else {
        btn.textContent = 'Atualizar';
        btn.style.background = 'linear-gradient(135deg,#3b82f6,#1d4ed8)';
      }
    };

    const updateBatchBar = () => {
      const bar = backdrop?.querySelector('#smax-resp-batch-bar');
      if (!bar) return;
      const count = selectedTicketIds.size;
      bar.style.display = count >= 1 ? 'flex' : 'none';
      const countEl = bar.querySelector('#smax-resp-batch-count');
      if (countEl) countEl.textContent = `${count} selecionado${count !== 1 ? 's' : ''}`;
      updateSendButton();
    };

    // Converte HTML para texto puro (para checagem de vazio e preview)
    const htmlToText = (html) => {
      if (!html) return '';
      const div = document.createElement('div');
      div.innerHTML = html;
      return (div.textContent || div.innerText || '').trim();
    };
    // Comprime uma imagem via canvas para evitar payloads gigantes de base64.
    // Sem compressão, um screenshot 1080p pode gerar ~5MB de base64.
    // O SMAX converte campos rich-text grandes em links/referências server-side,
    // truncando o conteúdo visível. Comprimindo (max 1200px, JPEG 75%) ficamos em ~30-80KB.
    const compressImageToDataUrl = (dataUrl) => new Promise((resolve) => {
      const MAX_DIM = 1200;
      const QUALITY = 0.75;
      const img = new Image();
      img.onload = () => {
        let { width, height } = img;
        if (width > MAX_DIM || height > MAX_DIM) {
          const scale = Math.min(MAX_DIM / width, MAX_DIM / height);
          width = Math.round(width * scale);
          height = Math.round(height * scale);
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#ffffff'; // JPEG não tem transparência: sem isso o fundo fica preto
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', QUALITY));
      };
      img.onerror = () => resolve(dataUrl); // fallback: usa original se falhar
      img.src = dataUrl;
    });

    // Adiciona suporte a colar imagem (base64 inline) em qualquer editor contenteditable.
    // Imagens são comprimidas via canvas antes de inserir para evitar payloads enormes.
    // Colar imagem (print, captura, "copiar imagem") nos editores contenteditable do HUD.
    // O listener fica na FASE DE CAPTURA do window e é registrado quando o script carrega
    // (@run-at document-start), ANTES dos scripts do SMAX. Assim nenhum listener de colagem
    // da própria página (que pode parar a propagação ou tratar o colar por conta própria)
    // impede o tratamento — era isso que fazia a colagem funcionar só "às vezes".
    const _imgPasteEditors = new Map(); // editor -> onInput
    const addImagePasteHandler = (editor, onInput) => {
      if (!editor) return;
      for (const ed of [..._imgPasteEditors.keys()]) if (!ed.isConnected) _imgPasteEditors.delete(ed);
      _imgPasteEditors.set(editor, onInput || null);
    };

    const handleImagePaste = (e) => {
      const target = e.target && e.target.nodeType === 1 ? e.target : e.target?.parentElement;
      if (!target) return;
      let editor = null;
      for (const ed of _imgPasteEditors.keys()) {
        if (ed.isConnected && (ed === target || ed.contains(target))) { editor = ed; break; }
      }
      if (!editor) return; // colagem fora dos nossos editores: não interfere

      const dt = e.clipboardData;
      if (!dt) return;
      const items = Array.from(dt.items || []);
      const imgItem = items.find(it => it.kind === 'file' && (it.type || '').startsWith('image/'));
      const file = imgItem ? imgItem.getAsFile()
        : Array.from(dt.files || []).find(f => (f.type || '').startsWith('image/')) || null;
      if (!file) return; // sem imagem: colagem normal do navegador

      // Conteúdo misto (texto + imagem, ex.: trecho do Word/Outlook) segue a colagem padrão,
      // senão o texto seria trocado pela "foto" do trecho que o Office coloca no clipboard.
      const html = dt.getData('text/html') || '';
      if (html) {
        try {
          const doc = new DOMParser().parseFromString(html, 'text/html');
          if ((doc.body?.textContent || '').trim()) return;
        } catch {}
      }

      // A partir daqui a colagem é nossa: ninguém mais (nem o SMAX) processa este evento.
      e.preventDefault();
      e.stopImmediatePropagation();

      // Guarda a posição do cursor ANTES do processamento assíncrono (leitura + compressão)
      const sel = window.getSelection();
      let range = null;
      if (sel && sel.rangeCount && editor.contains(sel.getRangeAt(0).commonAncestorContainer)) {
        range = sel.getRangeAt(0).cloneRange();
      }
      const onInput = _imgPasteEditors.get(editor);

      const reader = new FileReader();
      reader.onload = async (ev) => {
        let src = ev.target.result;
        try { src = await compressImageToDataUrl(src); } catch {}
        if (!editor.isConnected) return;
        editor.focus();
        const s2 = window.getSelection();
        if (!range || !editor.contains(range.commonAncestorContainer)) {
          range = document.createRange();
          range.selectNodeContents(editor);
          range.collapse(false); // fim do editor
        }
        s2.removeAllRanges();
        s2.addRange(range);
        const imgsAntes = editor.querySelectorAll('img').length;
        let ok = false;
        try { ok = document.execCommand('insertImage', false, src); } catch {}
        if (!ok || editor.querySelectorAll('img').length <= imgsAntes) {
          const img = document.createElement('img');
          img.src = src;
          range.deleteContents();
          range.insertNode(img);
          range.setStartAfter(img);
          range.collapse(true);
          s2.removeAllRanges();
          s2.addRange(range);
          ok = false;
        }
        if (!ok) editor.dispatchEvent(new Event('input', { bubbles: true })); // execCommand já dispara 'input'
        if (onInput) onInput();
      };
      reader.onerror = () => console.warn('[SMAX] Falha ao ler imagem colada.');
      reader.readAsDataURL(file);
    };
    window.addEventListener('paste', handleImagePaste, true);

    // Painel de anexos do ResponseHUD
    let attachFetchSeq = 0;
    const updateRespAttachPanel = ({ state, items = [] } = {}) => {
      const row  = backdrop?.querySelector('#smax-resp-attachment-row');
      const list = backdrop?.querySelector('#smax-resp-attachment-list');
      if (!row || !list) return;
      if (state === 'loading') {
        row.dataset.empty = 'false';
        list.dataset.state = 'loading';
        list.textContent = 'Carregando anexos...';
        return;
      }
      if (!items.length) {
        row.dataset.empty = 'true';
        list.dataset.state = 'empty';
        list.innerHTML = '';
        return;
      }
      row.dataset.empty = 'false';
      list.dataset.state = 'ready';
      list.innerHTML = items.map(a =>
        `<button type="button" class="smax-attachment-chip" data-att-id="${Utils.escapeHtml(a.id)}" title="${Utils.escapeHtml(a.name)}">${Utils.escapeHtml(a.name)}</button>`
      ).join('');
      list.querySelectorAll('.smax-attachment-chip').forEach(chip => {
        chip.addEventListener('click', () => {
          const att = items.find(a => a.id === chip.dataset.attId);
          if (att) AttachmentService.preview(att, items);
        });
      });
    };

    const fetchRespAttachments = (ticketId) => {
      attachFetchSeq += 1;
      const token = attachFetchSeq;
      const normalized = Utils.normalizeRequestId(ticketId);
      if (!normalized) { updateRespAttachPanel({ state: 'empty' }); return; }
      updateRespAttachPanel({ state: 'loading' });
      AttachmentService.fetchList(normalized).then(list => {
        if (token !== attachFetchSeq) return;
        updateRespAttachPanel({ state: 'ready', items: (list || []).filter(a => a && a.id) });
      }).catch(() => {
        if (token !== attachFetchSeq) return;
        updateRespAttachPanel({ state: 'empty' });
      });
    };

    // Busca a contagem real de filhos para tickets globais via API (uma única requisição com OR)
    const fetchGlobalChildCounts = async (parentIds) => {
      if (!parentIds.length) return;
      try {
        const tenantId = ApiClient.getTenantId() || SMAX_TENANT_ID;
        const filter = parentIds.length === 1
          ? `GlobalId_c='${parentIds[0]}'`
          : `(${parentIds.map(id => `GlobalId_c='${id}'`).join(' or ')})`;
        const url = `/rest/${tenantId}/ems/Request?filter=${encodeURIComponent(filter)}&layout=Id,GlobalId_c&size=1000&TENANTID=${tenantId}`;
        const resp = await fetch(url, { credentials: 'include' });
        if (!resp.ok) return;
        const data = await resp.json();
        for (const e of (data?.entities || [])) {
          const rel = e.related_properties || {};
          const p   = e.properties || {};
          const pid = rel.GlobalId_c
            ? String(rel.GlobalId_c.Id || rel.GlobalId_c.id || rel.GlobalId_c || '').replace(/^IMRfc:/i, '').trim()
            : String(p.GlobalId_c || '').replace(/^IMRfc:/i, '').trim();
          if (pid) realChildCountMap.set(pid, (realChildCountMap.get(pid) || 0) + 1);
        }
        renderTicketList();
      } catch (e) {
        console.warn('[SMAX ResponseHUD] fetchGlobalChildCounts:', e);
      }
    };

    // Constrói o HTML de um único item da lista (extraído para reuso no virtual scroll)
    const buildTicketItemHtml = (t, getGlobalId, localChildCount) => {
      const isActive  = t.id === activeTicketId;
      const isChecked = selectedTicketIds.has(t.id);
      const statusLabel = t.statusSCCD || REQUEST_STATUS_LABELS[t.status] || (t.status || '').replace('RequestStatus', '') || '';
      const globalChangeId  = getGlobalId(t.id);
      const isGlobalParent  = realChildCountMap.has(t.id) || localChildCount.has(t.id);
      const childCount      = realChildCountMap.get(t.id) ?? localChildCount.get(t.id) ?? 0;
      const isBothParentAndChild = isGlobalParent && !!globalChangeId;

      let idLineHtml;
      if (isBothParentAndChild) {
        idLineHtml = `<span style="color:var(--sp-pending);font-weight:700;">#${Utils.escapeHtml(t.id)}</span>`
          + ` <span class="smax-warning-badge" style="color:var(--sp-pending);font-size:9px;padding:1px 5px;border-radius:10px;border:1px solid var(--sp-pending);vertical-align:middle;">⚠️ Global — filho de #${Utils.escapeHtml(globalChangeId)}</span>`;
      } else if (isGlobalParent) {
        idLineHtml = `<span style="color:var(--sp-success);font-weight:700;">#${Utils.escapeHtml(t.id)}</span>`
          + `<span style="margin-left:5px;color:var(--sp-success);font-size:9px;padding:1px 5px;border-radius:10px;border:1px solid var(--sp-staged);vertical-align:middle;">🌐 Global (${childCount} filho${childCount !== 1 ? 's' : ''})</span>`;
      } else if (globalChangeId) {
        idLineHtml = `<span style="color:var(--sp-accent);font-weight:700;">#${Utils.escapeHtml(t.id)}</span>`
          + ` <span style="color:var(--sp-danger);font-size:9px;padding:1px 5px;border-radius:10px;border:1px solid var(--sp-danger);vertical-align:middle;">⬆ Global #${Utils.escapeHtml(globalChangeId)}</span>`;
      } else {
        idLineHtml = `#${Utils.escapeHtml(t.id)}`;
      }
      if (t.isVip) idLineHtml += ' <span style="padding:1px 5px;border-radius:999px;background:#facc15;color:#854d0e;font-size:9px;font-weight:700;vertical-align:middle;">VIP</span>';

      // Destaque — verifica se o solicitante está na lista pessoal
      const cachedEntry = DataRepository.triageCache.get(t.id);
      const reqPersonId = cachedEntry?.requestedForPersonId || '';
      const reqPersonName = (t.requestedForName || cachedEntry?.requestedForName || '').trim().toLowerCase();
      const destaqueList = personal.myDestaque || [];
      const isDestaque = destaqueList.length > 0 && destaqueList.some(d =>
        (d.id && reqPersonId && d.id === reqPersonId) || (d.name && reqPersonName && d.name.trim().toLowerCase() === reqPersonName)
      );

      const subjectText = t.subject && t.subject !== t.id ? (t.subject || '').slice(0, 55) : '';

      return `
        <div class="smax-resp-ticket-item${isActive ? ' active' : ''}${isDestaque ? ' smax-destaque' : ''}" data-id="${Utils.escapeHtml(t.id)}" style="display:flex;align-items:flex-start;gap:6px;padding:8px 10px;cursor:pointer;">
          <div class="smax-resp-tick-sel" data-id="${Utils.escapeHtml(t.id)}" title="Selecionar para lote"
            style="flex-shrink:0;width:16px;height:16px;border-radius:4px;margin-top:2px;border:1.5px solid ${isChecked ? 'var(--sp-accent)' : 'var(--sp-border)'};background:${isChecked ? 'var(--sp-accent)' : 'transparent'};display:flex;align-items:center;justify-content:center;font-size:11px;color:#fff;transition:all .12s;cursor:pointer;">
            ${isChecked ? '✓' : ''}
          </div>
          <div class="smax-resp-ticket-info" style="flex:1;min-width:0;">
            <div class="smax-resp-ticket-id">${idLineHtml}</div>
            ${t.descSnippet ? `<div class="smax-resp-list-desc" title="${Utils.escapeHtml(t.descSnippet)}">${Utils.escapeHtml(t.descSnippet.slice(0, 80))}</div>` : ''}
            <div class="smax-resp-ticket-status">${Utils.escapeHtml(statusLabel)}</div>
          </div>
        </div>`;
    };

    const renderTicketList = ({ preserveScroll = false } = {}) => {
      const listEl = backdrop?.querySelector('#smax-resp-ticket-list');
      if (!listEl) return;
      if (!ticketList.length) {
        listEl.innerHTML = '<div style="padding:16px 10px;color:var(--sp-text-muted);font-size:12px;text-align:center;">Nenhum chamado encontrado.</div>';
        updateSendButton();
        return;
      }

      // Mapa de vínculo global: combina ActivityLog + triageCache
      const globalLogMap = ActivityLog.getGlobalMap();
      const getGlobalId = (tid) =>
        globalLogMap.get(tid) || DataRepository.triageCache.get(tid)?.globalChangeId || '';

      // Contagem local (filhos visíveis na lista)
      const localChildCount = new Map();
      for (const t of ticketList) {
        const gid = getGlobalId(t.id);
        if (gid) localChildCount.set(gid, (localChildCount.get(gid) || 0) + 1);
      }

      // Virtual scroll: calcular janela visível
      const savedScroll = preserveScroll ? listEl.scrollTop : 0;
      const clientH = listEl.clientHeight || 420;
      const start = Math.max(0, Math.floor(savedScroll / VS_ITEM_H) - VS_OVERSCAN);
      const end   = Math.min(ticketList.length, Math.ceil((savedScroll + clientH) / VS_ITEM_H) + VS_OVERSCAN);

      const topH = start * VS_ITEM_H;
      const botH = Math.max(0, (ticketList.length - end) * VS_ITEM_H);

      const items = ticketList.slice(start, end)
        .map(t => buildTicketItemHtml(t, getGlobalId, localChildCount))
        .join('');

      listEl.innerHTML =
        `<div aria-hidden="true" style="height:${topH}px;flex-shrink:0;pointer-events:none;"></div>` +
        items +
        `<div aria-hidden="true" style="height:${botH}px;flex-shrink:0;pointer-events:none;"></div>`;

      if (preserveScroll && savedScroll) {
        _vsProgrammaticScroll = true;
        listEl.scrollTop = savedScroll;
        requestAnimationFrame(() => { _vsProgrammaticScroll = false; });
      }

      // destaque highlights — integrado diretamente em buildTicketItemHtml e showTicketDetail
      updateSendButton();

      // Event delegation — anexado uma única vez ao container
      if (!listEl._smaxVsDelegated) {
        listEl._smaxVsDelegated = true;

        listEl.addEventListener('click', e => {
          const sel = e.target.closest('.smax-resp-tick-sel');
          if (sel) {
            e.stopPropagation();
            const id = sel.dataset.id;
            if (selectedTicketIds.has(id)) {
              selectedTicketIds.delete(id);
              sel.style.border = '1.5px solid var(--sp-border)';
              sel.style.background = 'transparent';
              sel.textContent = '';
            } else {
              selectedTicketIds.add(id);
              sel.style.border = '1.5px solid var(--sp-accent)';
              sel.style.background = 'var(--sp-accent)';
              sel.textContent = '✓';
            }
            updateBatchBar();
            return;
          }
          const row = e.target.closest('.smax-resp-ticket-item');
          if (row) loadTicket(row.dataset.id);
        });

        listEl.addEventListener('scroll', () => {
          if (_vsProgrammaticScroll) return;
          if (_vsRafId) return;
          _vsRafId = requestAnimationFrame(() => {
            _vsRafId = null;
            renderTicketList({ preserveScroll: true });
          });
        }, { passive: true });
      }
    };

    const resolveSubmitterName = (entry) => {
      if (!entry) return '';
      if (entry.submitterPersonId && DataRepository.peopleCache.has(entry.submitterPersonId)) {
        const person = DataRepository.peopleCache.get(entry.submitterPersonId);
        if (person && person.name) return person.name;
      }
      return entry.submitterDisplay || '';
    };

    const replicateDiscussion = async (disc, btn) => {
      if (!activeTicketId) { setStatusMsg('Nenhum chamado ativo.', '#fca5a5'); return; }
      if (!prefs.enableRealWrites) { setStatusMsg('⚠️ Escritas reais desativadas.', '#facc15'); return; }
      if (btn) { btn.disabled = true; btn.textContent = '⏳'; }
      setStatusMsg('Replicando discussão...', '#93c5fd');
      const bodyHtml = disc.bodyRaw || disc.bodyHtml || '';
      try {
        const result = await Api.postDiscussion(activeTicketId, {
          bodyHtml,
          purposeCode: disc.purposeCode,
          privacyRaw:  disc.privacyRaw,
        });
        const outcome = Api.summarizeBulkOutcome(result);
        if (outcome?.ok !== false) {
          setStatusMsg('✓ Discussão replicada.', '#4ade80');
          if (btn) { btn.disabled = false; btn.textContent = '↺ Replicar'; }
          // Inserção otimista: adiciona nova discussão no cache e re-renderiza imediatamente
          const entry = DataRepository.triageCache.get(activeTicketId);
          if (entry) {
            const newDisc = {
              id: 'opt-' + Date.now(),
              bodyRaw: bodyHtml,
              bodyHtml: Utils.sanitizeRichText(bodyHtml) || bodyHtml,
              bodyText: '',
              purposeCode: disc.purposeCode || '',
              privacyRaw: disc.privacyRaw || '',
              createdTs: Date.now(),
              submitterDisplay: prefs.myPersonName || '',
              systemGenerated: false,
            };
            const updated = [...(entry.discussions || []), newDisc];
            DataRepository.triageCache.set(activeTicketId, Object.assign({}, entry, { discussions: updated }));
            renderDiscussions(updated);
          }
          // Re-fetch em background para sincronizar com a API
          loadTicket(activeTicketId);
        } else {
          const entityErr = result?.entity_result_list?.[0];
          const entityMsg = entityErr?.errorDetails || entityErr?.message || entityErr?.completion_status || '';
          const msg = (outcome?.messages || []).join('; ') || (entityMsg ? String(entityMsg) : 'Falha sem detalhes.');
          setStatusMsg(`Erro ao replicar: ${msg}`, '#fca5a5');
          console.warn('[SMAX] replicateDiscussion falhou — meta:', result?.meta, '— entity[0]:', entityErr);
          if (btn) { btn.disabled = false; btn.textContent = '↺ Replicar'; }
        }
      } catch (e) {
        setStatusMsg(`Erro: ${e.message}`, '#fca5a5');
        console.warn('[SMAX] replicateDiscussion exceção:', e);
        if (btn) { btn.disabled = false; btn.textContent = '↺ Replicar'; }
      }
    };

    const renderDiscussions = (discussions) => {
      const el = backdrop?.querySelector('#smax-resp-discussions-list');
      if (!el) return;
      if (!discussions || !discussions.length) {
        currentDiscussions = [];
        el.innerHTML = '<div style="color:var(--sp-text-muted);font-size:11px;padding:8px;">Sem discussões.</div>';
        return;
      }
      // Ordena por data crescente (mais antigas primeiro, mais recentes no final/baixo)
      currentDiscussions = [...discussions].sort((a, b) => (a.createdTs || 0) - (b.createdTs || 0));
      const recentThreshold = 24 * 60 * 60 * 1000; // 24h
      const nowTs = Date.now();
      el.innerHTML = currentDiscussions.map((d, idx) => {
        const dateStr = d.createdTs ? new Date(d.createdTs).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';
        const submitter = resolveSubmitterName(d);
        const isRecent = !!(d.createdTs && (nowTs - d.createdTs) < recentThreshold);
        return `
          <div class="smax-resp-discussion-item${isRecent ? ' smax-resp-disc-recent' : ''}">
            <div class="smax-resp-disc-meta">
              <span class="smax-resp-disc-author">${Utils.escapeHtml(submitter)}</span>
              <span>${Utils.escapeHtml(dateStr)}</span>
            </div>
            <div class="smax-resp-disc-body">${Utils.sanitizeRichText(d.bodyHtml) || Utils.escapeHtml(d.body || '')}</div>
            <div class="smax-resp-disc-footer">
              <button class="smax-resp-disc-expand-btn" data-disc-idx="${idx}" title="Expandir discussão">⤢</button>
              <button class="smax-resp-disc-replicate-btn" data-disc-idx="${idx}" title="Relançar esta discussão com o mesmo texto">↺ Replicar</button>
            </div>
          </div>`;
      }).join('');
      // Event listeners dos botões Replicar e Expandir
      el.querySelectorAll('.smax-resp-disc-replicate-btn').forEach(btn => {
        btn.addEventListener('click', () => {
          const disc = currentDiscussions[parseInt(btn.dataset.discIdx, 10)];
          if (disc) replicateDiscussion(disc, btn);
        });
      });
      el.querySelectorAll('.smax-resp-disc-expand-btn').forEach(btn => {
        btn.addEventListener('click', () => openDiscModal(parseInt(btn.dataset.discIdx, 10)));
      });
      // Scroll para a discussão mais recente (último item)
      requestAnimationFrame(() => { el.scrollTop = el.scrollHeight; });
    };

    let discModalIdx = 0;

    const renderDiscModal = () => {
      const modal = backdrop?.querySelector('#smax-disc-modal');
      if (!modal || !currentDiscussions.length) return;
      const d = currentDiscussions[discModalIdx];
      if (!d) return;
      const dateStr = d.createdTs
        ? new Date(d.createdTs).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })
        : '';
      const submitter = resolveSubmitterName(d);
      modal.querySelector('#smax-disc-modal-author').textContent = submitter || '—';
      modal.querySelector('#smax-disc-modal-date').textContent = dateStr;
      const badges = [];
      if (d.privacyLabel) badges.push(d.privacyLabel);
      if (d.purposeLabel) badges.push(d.purposeLabel);
      modal.querySelector('#smax-disc-modal-badges').innerHTML =
        badges.map(b => `<span class="smax-disc-modal-badge">${Utils.escapeHtml(b)}</span>`).join('');
      modal.querySelector('#smax-disc-modal-body').innerHTML = Utils.sanitizeRichText(d.bodyHtml) || Utils.escapeHtml(d.bodyText || '');
      modal.querySelector('#smax-disc-modal-counter').textContent = `${discModalIdx + 1} de ${currentDiscussions.length}`;
      modal.querySelector('#smax-disc-modal-prev').disabled = discModalIdx === 0;
      modal.querySelector('#smax-disc-modal-next').disabled = discModalIdx === currentDiscussions.length - 1;
      // Reset replicar btn
      const repBtn = modal.querySelector('#smax-disc-modal-replicate');
      if (repBtn) { repBtn.disabled = false; repBtn.textContent = '↺ Replicar'; }
    };

    const openDiscModal = (idx) => {
      const modal = backdrop?.querySelector('#smax-disc-modal');
      if (!modal || !currentDiscussions.length) return;
      discModalIdx = Math.max(0, Math.min(idx, currentDiscussions.length - 1));
      renderDiscModal();
      modal.style.display = 'flex';
    };

    const renderTicketDetail = (entry) => {
      if (!backdrop) return;
      const noTicket = backdrop.querySelector('#smax-resp-no-ticket');
      const detailPanel = backdrop.querySelector('#smax-resp-detail');
      if (!entry) {
        if (noTicket) noTicket.style.display = 'flex';
        if (detailPanel) detailPanel.style.display = 'none';
        return;
      }
      if (noTicket) noTicket.style.display = 'none';
      if (detailPanel) detailPanel.style.display = 'flex';

      const idLink = backdrop.querySelector('#smax-resp-ticket-id-link');
      if (idLink) {
        idLink.textContent = `#${entry.idText}`;
        idLink.href = `https://suporte.tjsp.jus.br/saw/Request/${encodeURIComponent(entry.idText)}/general`;
      }

      // Badge de global no painel de detalhe (mesmas regras da lista)
      const tid = entry.idText || '';
      const detailGlobalId = (ActivityLog.getGlobalMap ? ActivityLog.getGlobalMap().get(tid) : '') || DataRepository.triageCache.get(tid)?.globalChangeId || '';
      const detailIsParent = realChildCountMap.has(tid);
      const detailChildCount = realChildCountMap.get(tid) ?? 0;
      const detailIsBoth = detailIsParent && !!detailGlobalId;
      const detailGlobalBadge = backdrop.querySelector('#smax-resp-detail-global-badge');
      if (detailGlobalBadge) {
        const mkLink = id => `https://suporte.tjsp.jus.br/saw/Request/${encodeURIComponent(id)}/general`;
        if (detailIsBoth) {
          detailGlobalBadge.innerHTML = `<span style="color:var(--sp-pending);font-size:12px;padding:2px 7px;border-radius:10px;border:1px solid var(--sp-pending);white-space:nowrap;">⚠️ filho de <a href="${mkLink(detailGlobalId)}" target="_blank" style="color:var(--sp-pending);text-decoration:underline;">#${Utils.escapeHtml(detailGlobalId)}</a></span>`;
          detailGlobalBadge.style.display = '';
        } else if (detailIsParent) {
          detailGlobalBadge.innerHTML = `<span style="color:var(--sp-success);font-size:12px;padding:2px 7px;border-radius:10px;border:1px solid var(--sp-staged);white-space:nowrap;">🌐 Global (${detailChildCount} filho${detailChildCount !== 1 ? 's' : ''})</span>`;
          detailGlobalBadge.style.display = '';
        } else if (detailGlobalId) {
          detailGlobalBadge.innerHTML = `<span style="color:var(--sp-danger);font-size:12px;padding:2px 7px;border-radius:10px;border:1px solid var(--sp-danger);white-space:nowrap;">⬆ Global <a href="${mkLink(detailGlobalId)}" target="_blank" style="color:var(--sp-danger);text-decoration:underline;">#${Utils.escapeHtml(detailGlobalId)}</a></span>`;
          detailGlobalBadge.style.display = '';
        } else {
          detailGlobalBadge.innerHTML = '';
          detailGlobalBadge.style.display = 'none';
        }
      }

      const openerEl = backdrop.querySelector('#smax-resp-opener');
      if (openerEl) {
        openerEl.textContent = entry.requestedForName ? `👤 ${entry.requestedForName}` : '';
        openerEl.dataset.personId = entry.requestedForPersonId || '';
        openerEl.dataset.personName = entry.requestedForName || '';
        openerEl.dataset.locationName = entry.locationName || '';
        openerEl.style.borderBottom = entry.requestedForPersonId ? '1px dashed rgba(255,255,255,.4)' : 'none';
        openerEl.style.cursor = entry.requestedForPersonId ? 'pointer' : 'default';
      }

      // Título/cargo do solicitante — busca no peopleCache pelo ID, fallback ao campo da resposta
      const titleEl = backdrop.querySelector('#smax-resp-requester-title');
      if (titleEl) {
        let personTitle = entry.requestedForTitle || '';
        if (!personTitle && entry.requestedForPersonId) {
          personTitle = DataRepository.peopleCache.get(entry.requestedForPersonId)?.title || '';
        }
        if (personTitle) {
          titleEl.textContent = personTitle;
          titleEl.style.display = '';
        } else {
          titleEl.style.display = 'none';
        }
      }

      // Data de abertura formatada como dd/mm/aaaa - hh:mm
      const createdEl = backdrop.querySelector('#smax-resp-created-label');
      if (createdEl) {
        if (entry.createdTs) {
          const d = new Date(entry.createdTs);
          const pad = n => String(n).padStart(2, '0');
          createdEl.textContent = `🕐 ${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
          createdEl.style.display = '';
        } else {
          createdEl.style.display = 'none';
        }
      }

      const vipBadge = backdrop.querySelector('#smax-resp-vip-badge');
      if (vipBadge) vipBadge.style.display = entry.isVip ? '' : 'none';

      const locationLabel = backdrop.querySelector('#smax-resp-location-label');
      if (locationLabel) {
        if (entry.locationName) {
          locationLabel.textContent = `📍 ${entry.locationName}`;
          locationLabel.dataset.fullLocation = entry.locationName;
          locationLabel.style.display = '';
        } else {
          locationLabel.style.display = 'none';
          locationLabel.dataset.fullLocation = '';
        }
      }

      // Número do Processo — link clicável para eProc
      const processLabel = backdrop.querySelector('#smax-resp-process-label');
      if (processLabel) {
        const rawProc = (DataRepository.triageCache.get(tid)?.processNumber || '').trim();
        if (rawProc) {
          const isCNJ = /^\d{7}-\d{2}\.\d{4}\.\d\.\d{2}\.\d{4}$/.test(rawProc) || /^\d{20}$/.test(rawProc);
          const displayProc = isCNJ ? Utils.normalizeCNJ(rawProc) : rawProc;
          processLabel.innerHTML = isCNJ
            ? `📄 <span data-smax-proc="${Utils.escapeHtml(displayProc)}" style="border-bottom:1px dotted currentColor;cursor:pointer;" title="Consultar processo no eProc: ${Utils.escapeHtml(displayProc)}">${Utils.escapeHtml(displayProc)}</span>`
            : `📄 ${Utils.escapeHtml(rawProc)}`;
          processLabel.title = `Nº Processo: ${displayProc}`;
          processLabel.style.display = '';
          // Click handler para abrir no eProc
          const procSpan = processLabel.querySelector('[data-smax-proc]');
          if (procSpan) {
            procSpan.onclick = (ev) => { ev.stopPropagation(); Utils.openEprocProcess(procSpan.dataset.smaxProc); };
          }
        } else {
          processLabel.innerHTML = '';
          processLabel.style.display = 'none';
        }
      }

      // Meta-bar: GSE chip (mostra batchPending — aplica-se a todos os selecionados)
      const pending = getBatchPending();
      const gseChipName = backdrop.querySelector('#smax-resp-gse-chip-name');
      const gseBtn = backdrop.querySelector('#smax-resp-gse-btn');
      if (gseChipName && gseBtn) {
        const displayGse = pending.gse ? pending.gse.name : (entry.assignmentGroupName || '—');
        gseChipName.textContent = displayGse;
        gseBtn.classList.toggle('dirty', !!pending.gse);
        gseBtn.title = pending.gse ? `Alterar GSE (pendente: ${pending.gse.name})` : 'Alterar GSE (Grupo de Suporte)';
      }
      // Meta-bar: Especialista chip
      const assigneeChipName = backdrop.querySelector('#smax-resp-assignee-chip-name');
      const assigneeBtn = backdrop.querySelector('#smax-resp-assignee-btn');
      if (assigneeChipName && assigneeBtn) {
        let displayAssignee;
        if (pending.assignee) {
          displayAssignee = pending.assignee.name || pending.assignee.id;
        } else {
          const aid = entry.expertAssigneeId || '';
          displayAssignee = aid ? (DataRepository.resolveName(aid) || aid) : 'Sem especialista';
        }
        assigneeChipName.textContent = displayAssignee;
        assigneeBtn.classList.toggle('dirty', !!pending.assignee);
        assigneeBtn.title = pending.assignee ? `Alterar especialista (pendente: ${pending.assignee.name})` : 'Alterar especialista';
      }
      // Meta-bar: Status chip (por ticket — não usa batchPending)
      const statusChipName = backdrop.querySelector('#smax-resp-status-chip-name');
      const statusBtn = backdrop.querySelector('#smax-resp-status-btn');
      if (statusChipName && statusBtn) {
        const tid = entry.idText || '';
        const pendSt = pendingStatusByTicket[tid];
        const ownStatus = REQUEST_STATUS_LABELS[entry.status] || entry.status || '—';
        const displayStatus = pendSt ? (REQUEST_STATUS_LABELS[pendSt.key] || pendSt.key) : ownStatus;
        statusChipName.textContent = displayStatus;
        statusBtn.classList.toggle('dirty', !!pendSt);
        statusBtn.title = pendSt ? `Alterar status (pendente: ${displayStatus})` : 'Alterar status do chamado';
      }
      // Meta-bar: Status Operacional chip (por ticket)
      const sccdChipName = backdrop.querySelector('#smax-resp-statussccd-chip-name');
      const sccdBtn = backdrop.querySelector('#smax-resp-statussccd-btn');
      if (sccdChipName && sccdBtn) {
        const tid = entry.idText || '';
        const pendSCCD = pendingStatusSCCDByTicket[tid];
        const ownSCCD = STATUS_SCCD_LABELS[entry.statusSCCD] || entry.statusSCCD || '—';
        const displaySCCD = pendSCCD ? (STATUS_SCCD_LABELS[pendSCCD.key] || pendSCCD.key) : ownSCCD;
        sccdChipName.textContent = displaySCCD;
        sccdBtn.classList.toggle('dirty', !!pendSCCD);
        sccdBtn.title = pendSCCD ? `Alterar status operacional (pendente: ${displaySCCD})` : 'Alterar status operacional';
      }

      const descEl = backdrop.querySelector('#smax-resp-desc-content');
      if (descEl) descEl.innerHTML = Utils.linkifyCNJ(Utils.sanitizeRichText(entry.descriptionHtml)) || '<em style="color:var(--sp-text-muted);">Sem descrição.</em>';

      setRespSolutionData(Utils.sanitizeRichText(entry.solutionHtml) || '');

      // Meta-bar: Seguidor chip — busca seguidores existentes e mostra estado
      const follTid = entry.idText || activeTicketId || '';
      if (follTid && !existingFollowersMap.has(follTid)) {
        // Busca em background, atualiza chip quando chegar
        fetchExistingFollowers(follTid).then(list => {
          existingFollowersMap.set(follTid, list);
          if (activeTicketId === follTid) updateFollowerChip(follTid);
        });
      }
      updateFollowerChip(follTid);

      // Preencher input Global ID com valor do ticket ativo
      const globalIdInput = backdrop.querySelector('#smax-resp-global-id');
      if (globalIdInput) {
        const gid = entry.globalChangeId || DataRepository.triageCache.get(entry.idText || '')?.globalChangeId || '';
        globalIdInput.value = gid;
      }

      renderDiscussions(entry.discussions || []);
      updateSendButton();
    };

    const loadTicket = async (id) => {
      if (!id) return;
      activeTicketId = id;
      // Garante que o item ativo está na janela renderizada (virtual scroll)
      const _listElLt = backdrop?.querySelector('#smax-resp-ticket-list');
      if (_listElLt) {
        const idx = ticketList.findIndex(t => t.id === id);
        if (idx >= 0) {
          const itemTop = idx * VS_ITEM_H;
          const itemBot = itemTop + VS_ITEM_H;
          const scrollTop = _listElLt.scrollTop;
          const clientH   = _listElLt.clientHeight || 420;
          if (itemBot < scrollTop || itemTop > scrollTop + clientH) {
            // Item fora do viewport — scroll para centralizar
            _vsProgrammaticScroll = true;
            _listElLt.scrollTop = Math.max(0, itemTop - clientH / 2);
            requestAnimationFrame(() => {
              _vsProgrammaticScroll = false;
              renderTicketList({ preserveScroll: true });
            });
          }
        }
      }
      backdrop?.querySelectorAll('.smax-resp-ticket-item').forEach(el => {
        el.classList.toggle('active', el.dataset.id === id);
      });
      // destaque highlights — integrado diretamente em buildTicketItemHtml e showTicketDetail
      setStatusMsg('Carregando chamado...', '#93c5fd');

      // Função auxiliar para aplicar subject + badge global no item da lista
      const applyListItemUpdates = (ticketId) => {
        const listItem = backdrop?.querySelector(`.smax-resp-ticket-item[data-id="${CSS.escape(ticketId)}"]`);
        if (!listItem) return;
        const subjectText = DataRepository.triageCache.get(ticketId)?.subjectText || '';
        if (subjectText && subjectText !== ticketId) {
          const subEl = listItem.querySelector('.smax-resp-ticket-subject');
          if (subEl) {
            subEl.textContent = subjectText.slice(0, 55);
            subEl.title = subjectText;
          } else {
            const idDiv = listItem.querySelector('.smax-resp-ticket-id');
            if (idDiv) {
              const newSub = document.createElement('div');
              newSub.className = 'smax-resp-ticket-subject';
              newSub.title = subjectText;
              newSub.textContent = subjectText.slice(0, 55);
              idDiv.after(newSub);
            }
          }
        }
        const globalId = DataRepository.triageCache.get(ticketId)?.globalChangeId || '';
        const idDiv = listItem.querySelector('.smax-resp-ticket-id');
        if (idDiv && globalId && !idDiv.querySelector('.smax-global-badge') && !idDiv.querySelector('.smax-warning-badge')) {
          idDiv.innerHTML = `<span style="color:var(--sp-accent);font-weight:700;">#${Utils.escapeHtml(ticketId)}</span>`
            + ` <span class="smax-global-badge" style="color:var(--sp-danger);font-size:9px;padding:1px 5px;border-radius:10px;border:1px solid var(--sp-danger);vertical-align:middle;">⬆ Global #${Utils.escapeHtml(globalId)}</span>`;
        }
      };

      try {
        const entry = await DataRepository.ensureRequestPayload(id, { force: true });
        renderTicketDetail(entry || DataRepository.triageCache.get(id) || null);
        applyListItemUpdates(id);
        setStatusMsg('', '');
      } catch (e) {
        setStatusMsg('Erro ao carregar chamado.', '#fca5a5');
      }
      fetchRespAttachments(id);
    };

    // Returns border/bg/color/dotBg/dotBorder for filter pills, theme-aware
    const getPillStyle = (type, active) => {
      if (active) {
        const c = {
          team:      ['var(--sp-accent)','var(--sp-primary-bg)','var(--sp-accent)'],
          opStatus:  ['var(--sp-accent)','var(--sp-primary-bg)','var(--sp-accent)'],
          reqStatus: ['var(--sp-success)','var(--sp-success-bg)','var(--sp-success-text)'],
          assignee:  ['var(--sp-pending)','var(--sp-pending-bg)','var(--sp-pending)'],
        };
        const [brd, bg, clr] = c[type] || c.team;
        return { border:`1px solid ${brd}`, bg, color:clr, dotBg:brd, dotBorder:`1.5px solid ${brd}` };
      }
      return { border:'1px solid var(--sp-border)', bg:'transparent', color:'var(--sp-text-muted)', dotBg:'transparent', dotBorder:'1.5px solid var(--sp-text-dim)' };
    };

    const renderStatusPills = (entries) => {
      const statusSection = backdrop?.querySelector('#smax-resp-status-section');
      const filterEl = backdrop?.querySelector('#smax-resp-status-filters');
      if (!filterEl) return;
      const statusesPresentes = [...new Set(entries.map(e => e.statusSCCD).filter(Boolean))].sort();
      if (!statusesPresentes.length) {
        if (statusSection) statusSection.style.display = 'none';
        return;
      }
      if (statusSection) statusSection.style.display = '';
      filterEl.innerHTML = statusesPresentes.map(s => {
        const active = selectedStatuses.has(s);
        const ps = getPillStyle('opStatus', active);
        return `<button class="smax-resp-status-pill" data-status="${Utils.escapeHtml(s)}"
          style="display:flex;align-items:center;gap:6px;width:100%;padding:5px 8px;border-radius:6px;border:${ps.border};background:${ps.bg};color:${ps.color};font-size:11px;cursor:pointer;text-align:left;transition:all .15s;">
          <span style="width:8px;height:8px;border-radius:50%;background:${ps.dotBg};border:${ps.dotBorder};flex-shrink:0;"></span>
          ${Utils.escapeHtml(s)}
        </button>`;
      }).join('');
      filterEl.querySelectorAll('.smax-resp-status-pill').forEach(pill => {
        pill.addEventListener('click', () => {
          const s = pill.dataset.status;
          if (selectedStatuses.has(s)) selectedStatuses.delete(s);
          else selectedStatuses.add(s);
          const active = selectedStatuses.has(s);
          const ps = getPillStyle('opStatus', active);
          pill.style.border = ps.border; pill.style.background = ps.bg; pill.style.color = ps.color;
          const dot = pill.querySelector('span');
          if (dot) { dot.style.background = ps.dotBg; dot.style.border = ps.dotBorder; }
          applyFilters();
        });
      });
    };

    const renderRequestStatusPills = (entries) => {
      const section = backdrop?.querySelector('#smax-resp-req-status-section');
      const filterEl = backdrop?.querySelector('#smax-resp-req-status-filters');
      if (!filterEl) return;
      // Contar ocorrências por status nos dados
      const countMap = {};
      entries.forEach(e => { if (e.status) countMap[e.status] = (countMap[e.status] || 0) + 1; });
      // Incluir status dos dados que não estejam no mapa (fallback)
      const dataOnlyStatuses = Object.keys(countMap).filter(s => !REQUEST_STATUS_LABELS[s]);
      // Montar lista completa: todos do mapa + extras dos dados, ordenados pelo label
      const allStatuses = [...Object.keys(REQUEST_STATUS_LABELS), ...dataOnlyStatuses].sort((a, b) => {
        const la = REQUEST_STATUS_LABELS[a] || a;
        const lb = REQUEST_STATUS_LABELS[b] || b;
        return la.localeCompare(lb, 'pt');
      });
      if (section) section.style.display = '';
      filterEl.innerHTML = allStatuses.map(s => {
        const label = REQUEST_STATUS_LABELS[s] || s;
        const count = countMap[s] || 0;
        const active = selectedRequestStatuses.has(s);
        const ps = getPillStyle('reqStatus', active);
        const opacity = count > 0 || active ? '1' : '0.4';
        return `<button class="smax-resp-req-status-pill" data-status="${Utils.escapeHtml(s)}"
          style="display:flex;align-items:center;gap:6px;width:100%;padding:5px 8px;border-radius:6px;border:${ps.border};background:${ps.bg};color:${ps.color};font-size:11px;cursor:pointer;text-align:left;transition:all .15s;opacity:${opacity};">
          <span style="width:8px;height:8px;border-radius:50%;flex-shrink:0;background:${ps.dotBg};border:${ps.dotBorder};"></span>
          ${Utils.escapeHtml(label)}${count > 0 ? ` <span style="color:inherit;opacity:.6;font-size:10px;">(${count})</span>` : ''}
        </button>`;
      }).join('');
      filterEl.querySelectorAll('.smax-resp-req-status-pill').forEach(pill => {
        pill.addEventListener('click', () => {
          const s = pill.dataset.status;
          if (selectedRequestStatuses.has(s)) selectedRequestStatuses.delete(s);
          else selectedRequestStatuses.add(s);
          const active = selectedRequestStatuses.has(s);
          const ps = getPillStyle('reqStatus', active);
          const count = countMap[s] || 0;
          pill.style.border = ps.border; pill.style.background = ps.bg; pill.style.color = ps.color;
          pill.style.opacity = count > 0 || active ? '1' : '0.4';
          const dot = pill.querySelector('span');
          if (dot) { dot.style.background = ps.dotBg; dot.style.border = ps.dotBorder; }
          applyFilters();
        });
      });
    };

    const renderAssigneePills = (entries) => {
      const section = backdrop?.querySelector('#smax-resp-assignee-section');
      const filterEl = backdrop?.querySelector('#smax-resp-assignee-filters');
      if (!filterEl) return;
      // Collect unique assignee IDs ('' = nenhum)
      const ids = [...new Set(entries.map(e => e.assignee))].sort((a, b) => {
        if (a === '') return -1;
        if (b === '') return 1;
        const na = DataRepository.peopleCache.get(a)?.name || a;
        const nb = DataRepository.peopleCache.get(b)?.name || b;
        return na.localeCompare(nb, 'pt');
      });
      if (!ids.length) { if (section) section.style.display = 'none'; return; }
      if (section) section.style.display = '';
      const pillHtml = (id) => {
        const label = id === '' ? 'Nenhum' : (DataRepository.peopleCache.get(id)?.name || id);
        const active = selectedAssignees.has(id);
        const ps = getPillStyle('assignee', active);
        return `<button class="smax-resp-assignee-pill" data-assignee="${Utils.escapeHtml(id)}"
          style="display:flex;align-items:center;gap:6px;width:100%;padding:5px 8px;border-radius:6px;border:${ps.border};background:${ps.bg};color:${ps.color};font-size:11px;cursor:pointer;text-align:left;transition:all .15s;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">
          <span style="width:8px;height:8px;border-radius:50%;flex-shrink:0;background:${ps.dotBg};border:${ps.dotBorder};"></span>
          ${Utils.escapeHtml(label)}
        </button>`;
      };
      filterEl.innerHTML = ids.map(pillHtml).join('');
      filterEl.querySelectorAll('.smax-resp-assignee-pill').forEach(pill => {
        pill.addEventListener('click', () => {
          const id = pill.dataset.assignee;
          if (selectedAssignees.has(id)) selectedAssignees.delete(id);
          else selectedAssignees.add(id);
          const active = selectedAssignees.has(id);
          const ps = getPillStyle('assignee', active);
          pill.style.border = ps.border; pill.style.background = ps.bg; pill.style.color = ps.color;
          const dot = pill.querySelector('span');
          if (dot) { dot.style.background = ps.dotBg; dot.style.border = ps.dotBorder; }
          applyFilters();
        });
      });
    };

    // ── Presets de filtros ──────────────────────────────────────────
    const PRESETS_KEY = 'smax_resp_filter_presets_v1';
    const loadPresets  = () => { try { return JSON.parse(GM_getValue(PRESETS_KEY, '[]')); } catch { return []; } };
    const savePresets  = (ps) => GM_setValue(PRESETS_KEY, JSON.stringify(ps));

    const applyPreset = (preset) => {
      // Equipes
      selectedTeamIds.clear();
      if (preset.teams?.length) preset.teams.forEach(t => selectedTeamIds.add(t));
      else TeamsConfig.getTeams().forEach(t => selectedTeamIds.add(t.id));
      backdrop?.querySelectorAll('.smax-resp-team-pill').forEach(pill => {
        const id = pill.dataset.teamId;
        const active = selectedTeamIds.has(id);
        const ps = getPillStyle('team', active);
        pill.style.border = ps.border; pill.style.background = ps.bg; pill.style.color = ps.color;
        const dot = pill.querySelector('span');
        if (dot) { dot.style.background = ps.dotBg; dot.style.border = ps.dotBorder; }
      });
      // Status e designados
      selectedStatuses.clear();
      (preset.statuses        || []).forEach(s => selectedStatuses.add(s));
      selectedRequestStatuses.clear();
      (preset.requestStatuses || []).forEach(s => selectedRequestStatuses.add(s));
      selectedAssignees.clear();
      (preset.assignees       || []).forEach(a => selectedAssignees.add(a));
      if (preset.useMyAssignee && prefs.myPersonId) selectedAssignees.add(String(prefs.myPersonId));
      // Texto
      textFilter = preset.text || '';
      const inp = backdrop?.querySelector('#smax-resp-text-filter');
      const clr = backdrop?.querySelector('#smax-resp-text-filter-clear');
      if (inp) inp.value = textFilter;
      if (clr) clr.style.display = textFilter ? '' : 'none';
      // Reaplicar
      applyFilters();
      if (allFetchedEntries.length) {
        renderStatusPills(allFetchedEntries);
        renderRequestStatusPills(allFetchedEntries);
        (async () => {
          await DataRepository.ensurePeopleLoaded();
          // Buscar especialistas não resolvidos pelo cache padrão (pessoas de outros grupos)
          const missingIds = [...new Set(allFetchedEntries.map(e => e.assignee).filter(id => id && !DataRepository.peopleCache.has(id)))];
          if (missingIds.length) {
            try {
              const _tid = ApiClient.getTenantId() || SMAX_TENANT_ID;
              const _url = `/rest/${_tid}/ems/Person?filter=${encodeURIComponent('Id in (' + missingIds.join(',') + ')')}&layout=Id,Name,FirstName,LastName,Upn,Email&size=200&TENANTID=${_tid}`;
              const _r = await fetch(_url, { credentials: 'include' });
              if (_r.ok) DataRepository.ingestPersonListPayload(await _r.json());
            } catch (_e) { console.warn('[SMAX ResponseHUD] fetchMissingAssignees:', _e); }
          }
          renderAssigneePills(allFetchedEntries);
        })();
      }
    };

    const FIXED_PRESETS = [
      { id: '__rejected__', name: '🔴 Rejeitados', statuses: ['Aguardando Atendimento'], requestStatuses: ['RequestStatusReady'], assignees: [], teams: [], text: '', useMyAssignee: true },
    ];

    const renderPresetPills = () => {
      const el = backdrop?.querySelector('#smax-resp-preset-pills');
      if (!el) return;
      const presets = loadPresets();
      // Preset fixo (não deletável)
      const fixedHtml = FIXED_PRESETS.map(fp => `
        <span class="smax-resp-preset-pill smax-resp-preset-fixed" data-preset-id="${fp.id}"
          style="display:inline-flex;align-items:center;gap:3px;padding:2px 8px;border-radius:12px;border:1px solid var(--sp-danger-border);background:var(--sp-danger-bg);color:var(--sp-danger-text);font-size:10px;cursor:pointer;white-space:nowrap;transition:all .12s;user-select:none;">
          ${fp.name}
        </span>`).join('');
      const userHtml = presets.map(p => `
        <span class="smax-resp-preset-pill" data-preset-id="${Utils.escapeHtml(p.id)}"
          style="display:inline-flex;align-items:center;gap:3px;padding:2px 8px;border-radius:12px;border:1px solid var(--sp-border);background:var(--sp-surface-2);color:var(--sp-text);font-size:10px;cursor:pointer;white-space:nowrap;transition:all .12s;user-select:none;">
          ${Utils.escapeHtml(p.name)}
          <button class="smax-resp-preset-del" data-preset-id="${Utils.escapeHtml(p.id)}"
            style="background:none;border:none;color:var(--sp-text-dim);cursor:pointer;font-size:10px;padding:0;line-height:1;margin-left:2px;" title="Excluir preset">✕</button>
        </span>`).join('');
      el.innerHTML = fixedHtml + userHtml;
      // Wiring: presets fixos
      el.querySelectorAll('.smax-resp-preset-fixed').forEach(pill => {
        const fp = FIXED_PRESETS.find(f => f.id === pill.dataset.presetId);
        if (fp) pill.addEventListener('click', () => applyPreset(fp));
      });
      // Wiring: presets do usuário
      el.querySelectorAll('.smax-resp-preset-pill:not(.smax-resp-preset-fixed)').forEach(pill => {
        pill.addEventListener('click', e => {
          if (e.target.closest('.smax-resp-preset-del')) return;
          const p = loadPresets().find(p => p.id === pill.dataset.presetId);
          if (p) applyPreset(p);
        });
        pill.addEventListener('mouseenter', () => { pill.style.background = 'var(--sp-primary-bg)'; pill.style.borderColor = 'var(--sp-accent)'; });
        pill.addEventListener('mouseleave', () => { pill.style.background = 'var(--sp-surface-2)'; pill.style.borderColor = 'var(--sp-border)'; });
      });
      el.querySelectorAll('.smax-resp-preset-del').forEach(btn => {
        btn.addEventListener('click', e => {
          e.stopPropagation();
          const id  = btn.dataset.presetId;
          const all = loadPresets();
          const p   = all.find(p => p.id === id);
          if (p && confirm(`Excluir preset "${p.name}"?`)) {
            savePresets(all.filter(x => x.id !== id));
            renderPresetPills();
          }
        });
      });
    };
    // ───────────────────────────────────────────────────────────────

    const applyFilters = () => {
      const q = textFilter.toLowerCase();
      ticketList = allFetchedEntries.filter(e =>
        (selectedStatuses.size === 0 || selectedStatuses.has(e.statusSCCD)) &&
        (selectedRequestStatuses.size === 0 || selectedRequestStatuses.has(e.status)) &&
        (selectedAssignees.size === 0 || selectedAssignees.has(e.assignee)) &&
        (!q ||
          e.id.includes(q) ||
          (e.descSnippet || '').toLowerCase().includes(q) ||
          (e.requestedForName || DataRepository.triageCache.get(e.id)?.requestedForName || '').toLowerCase().includes(q) ||
          (e.locationName    || DataRepository.triageCache.get(e.id)?.locationName    || '').toLowerCase().includes(q))
      );
      // Ordenação
      ticketList.sort((a, b) => {
        let va, vb;
        if (sortField === 'createTime') {
          va = a.createTime || 0;
          vb = b.createTime || 0;
        } else if (sortField === 'status') {
          va = a.statusSCCD || REQUEST_STATUS_LABELS[a.status] || '';
          vb = b.statusSCCD || REQUEST_STATUS_LABELS[b.status] || '';
        } else if (sortField === 'assignee') {
          va = DataRepository.resolveName(a.assignee) || '';
          vb = DataRepository.resolveName(b.assignee) || '';
        } else { // 'id'
          va = parseInt(a.id, 10) || 0;
          vb = parseInt(b.id, 10) || 0;
        }
        if (va < vb) return sortDir === 'asc' ? -1 : 1;
        if (va > vb) return sortDir === 'asc' ?  1 : -1;
        return 0;
      });
      const countEl = backdrop?.querySelector('#smax-resp-ticket-count');
      if (countEl) countEl.textContent = `${ticketList.length} chamado${ticketList.length !== 1 ? 's' : ''}`;
      const clearBtn = backdrop?.querySelector('#smax-resp-clear-filters');
      if (clearBtn) clearBtn.style.display = (selectedStatuses.size > 0 || selectedRequestStatuses.size > 0 || selectedAssignees.size > 0) ? '' : 'none';
      setStatusMsg('', '');
      // Persiste filtros para próxima sessão
      try { GM_setValue('smax_resp_filters', JSON.stringify({ _initialized: true, statuses: [...selectedStatuses], requestStatuses: [...selectedRequestStatuses], assignees: [...selectedAssignees], text: textFilter })); } catch {}
      renderTicketList();
      updateBatchBar();
      if (ticketList.length && !activeTicketId) loadTicket(ticketList[0].id);
    };

    const fetchTickets = async () => {
      // Coletar GSE IDs das equipes selecionadas
      const teams = TeamsConfig.getTeams();
      const teamsToSearch = selectedTeamIds.size > 0
        ? teams.filter(t => selectedTeamIds.has(t.id))
        : teams;

      const gseIdSet = new Set();
      const gseNameMap = {}; // id -> name
      for (const t of teamsToSearch) {
        (t.gseRules || []).forEach(r => { if (r.id) { gseIdSet.add(r.id); gseNameMap[r.id] = r.name || r.id; } });
        (t.gseIds || []).forEach(id => { if (id) { gseIdSet.add(id); if (!gseNameMap[id]) gseNameMap[id] = id; } });
      }
      const gseIds = [...gseIdSet];
      console.log('[SMAX ResponseHUD] gseIds coletados:', gseIds);

      if (!gseIds.length) {
        setStatusMsg('Nenhuma GSE configurada nas equipes.', '#fca5a5');
        console.warn('[SMAX ResponseHUD] Nenhum GSE ID encontrado nas equipes.');
        return;
      }

      // Preservar filtros ativos para restaurar após recarregar
      const prevStatuses        = new Set(selectedStatuses);
      const prevRequestStatuses = new Set(selectedRequestStatuses);
      const prevAssignees       = new Set(selectedAssignees);

      // Resetar estado
      ticketList = [];
      allFetchedEntries = [];
      selectedTicketIds.clear();
      activeTicketId = '';
      selectedStatuses.clear();
      selectedRequestStatuses.clear();
      selectedAssignees.clear();
      realChildCountMap = new Map();

      const noTicket = backdrop?.querySelector('#smax-resp-no-ticket');
      const detailPanel = backdrop?.querySelector('#smax-resp-detail');
      if (noTicket) noTicket.style.display = 'flex';
      if (detailPanel) detailPanel.style.display = 'none';

      const countEl = backdrop?.querySelector('#smax-resp-ticket-count');
      if (countEl) countEl.textContent = '';
      setStatusMsg('Buscando chamados...', '#93c5fd');

      // Campo correto para filtrar por grupo é AssignedToGroup (ExpertGroup só funciona em updates)
      // Nota: o parser do SMAX exige espaços ao redor dos operadores (= != and or) — sem espaços
      // a API retorna 0 resultados silenciosamente desde a atualização da plataforma.
      // Filtro sem espaços nos operadores — sintaxe do v1.99 que funcionava
      const gseFilter = gseIds.length === 1
        ? `AssignedToGroup='${gseIds[0]}'`
        : `(${gseIds.map(id => `AssignedToGroup='${id}'`).join(' or ')})`;

      const filter = `(Active='true' and (PhaseId!='Close' and PhaseId!='Accept' or PhaseId=null) and ${gseFilter} and (StatusSCCDSMAX_c!='Fechado_c' or StatusSCCDSMAX_c=null))`;
      console.log('[SMAX ResponseHUD] filter:', filter.slice(0, 300));

      // Layout do v1.99 — sem RequestedForDisplayLabel nem Subject (campos extras causam 0 resultados silenciosamente)
      const layout = 'Id,Status,PhaseId,CreateTime,ExpertAssignee,RequestedForPerson,StatusSCCDSMAX_c,AssignedToGroup,GlobalId_c,Description,RegisteredForLocation';

      try {
        const tenantId = ApiClient.getTenantId() || SMAX_TENANT_ID;
        const PAGE_SIZE = 1000;
        const MAX_PAGES = 20;

        const fetchPage = async (skip) => {
          const url = `/rest/${tenantId}/ems/Request?filter=${encodeURIComponent(filter)}&layout=${encodeURIComponent(layout)}&size=${PAGE_SIZE}&skip=${skip}&TENANTID=${tenantId}`;
          console.log('[SMAX ResponseHUD] GET', url);
          const resp = await fetch(url, { credentials: 'include' });
          if (!resp.ok) {
            const errBody = await resp.text().catch(() => '');
            console.error('[SMAX ResponseHUD] fetchTickets HTTP', resp.status, errBody.slice(0, 500));
            throw new Error(`HTTP ${resp.status}: ${errBody.slice(0, 200)}`);
          }
          const rawText = await resp.text();
          try {
            return JSON.parse(rawText);
          } catch (pe) {
            console.error('[SMAX ResponseHUD] JSON parse error:', pe.message, '| body:', rawText.slice(0, 500));
            throw pe;
          }
        };

        const firstPage = await fetchPage(0);
        const pagedEntities = [...(firstPage?.entities || [])];
        if (!pagedEntities.length) {
          // Log diagnóstico completo para identificar mudança de formato da API
          console.warn('[SMAX ResponseHUD] DIAGNÓSTICO entities=0:',
            '\n  chaves do response:', Object.keys(firstPage || {}),
            '\n  meta:', JSON.stringify(firstPage?.meta || firstPage?.metadata || {})
          );
        }
        // O SMAX limita a resposta ao `size` pedido e não sinaliza o corte a não ser
        // pelo meta.total_count. Sem paginar, chamados além do primeiro lote somem
        // da lista silenciosamente.
        const totalCount = Number(firstPage?.meta?.total_count ?? firstPage?.meta?.totalCount) || pagedEntities.length;
        if (totalCount > pagedEntities.length) {
          setStatusMsg(`Buscando chamados... (${pagedEntities.length}/${totalCount})`, '#93c5fd');
          const skips = [];
          for (let skip = PAGE_SIZE; skip < totalCount && skips.length < MAX_PAGES; skip += PAGE_SIZE) skips.push(skip);
          const results = await Promise.allSettled(skips.map(s => fetchPage(s)));
          for (const r of results) {
            if (r.status === 'fulfilled') pagedEntities.push(...(r.value?.entities || []));
            else console.warn('[SMAX ResponseHUD] página falhou:', r.reason);
          }
          console.log('[SMAX ResponseHUD] paginação:', pagedEntities.length, 'de', totalCount, 'em', skips.length + 1, 'páginas');
        }
        // Sem `order` explícito o SMAX pode repetir registros entre páginas — dedupe por Id.
        const seenEntityIds = new Set();
        const entities = pagedEntities.filter((e) => {
          const eid = String(e?.properties?.Id || '').replace(/^IMRfc:/, '');
          if (!eid || seenEntityIds.has(eid)) return false;
          seenEntityIds.add(eid);
          return true;
        });

        allFetchedEntries = entities.map(e => {
          const p = e.properties || {};
          const rel = e.related_properties || {};
          const rawId = (p.Id || '').replace(/^IMRfc:/, '');
          if (!rawId) return null;

          // Popula triageCache agora para evitar fetch individual ao clicar no ticket
          DataRepository.upsertTriageEntryFromProps(p, rel);

          // Extrai globalChangeId — tenta rel (objeto com Id) e props (string plana)
          const globalId = rel.GlobalId_c
            ? String(rel.GlobalId_c.Id || rel.GlobalId_c.id || rel.GlobalId_c || '').replace(/^IMRfc:/i, '').trim()
            : p.GlobalId_c
              ? String(p.GlobalId_c).replace(/^IMRfc:/i, '').trim()
              : '';
          if (globalId && globalId !== rawId) {
            const existing = DataRepository.triageCache.get(rawId) || {};
            if (!existing.globalChangeId) {
              DataRepository.triageCache.set(rawId, Object.assign({}, existing, { globalChangeId: globalId }));
            }
          }
          const rawSCCDKey = p.StatusSCCDSMAX_c || '';
          const statusSCCD = STATUS_SCCD_LABELS[rawSCCDKey] || rawSCCDKey.replace(/_c$/i, '').replace(/([A-Z])/g, ' $1').trim();
          // Extrai primeira linha de texto da descrição HTML
          let descSnippet = '';
          if (p.Description) {
            const tmp = document.createElement('div');
            tmp.innerHTML = String(p.Description);
            const txt = (tmp.textContent || tmp.innerText || '').trim();
            descSnippet = txt.split('\n').map(l => l.trim()).filter(Boolean)[0] || '';
          }
          // requestedForName e locationName: lê do triageCache (pré-populado por upsertTriageEntryFromProps)
          // que tenta mais campos que a extração inline. Fallback para extração direta.
          const cached = DataRepository.triageCache.get(rawId);
          const rfp = rel.RequestedForPerson || {};
          const rfpId = rfp.Id || rfp.id || '';
          const cachedPerson = rfpId ? DataRepository.peopleCache.get(rfpId) : null;
          const isVip = !!(rfp.IsVIP ?? cachedPerson?.IsVIP ?? cachedPerson?.isVIP ?? cached?.isVip);
          const requestedForName = cached?.requestedForName
            || (rfp.DisplayLabel || rfp.Name || rfp.PrimaryDisplayValue || rfp.FullName
               || cachedPerson?.name || '').trim();
          const locationName = cached?.locationName || '';
          return {
            id: rawId,
            subject: descSnippet || DataRepository.triageCache.get(rawId)?.subjectText || rawId,
            descSnippet,
            status: p.Status || '',
            statusSCCD,
            gse: p.AssignedToGroup != null ? String(p.AssignedToGroup) : '',
            assignee: p.ExpertAssignee
              ? String(p.ExpertAssignee)
              : (rel.ExpertAssignee?.Id || rel.ExpertAssignee?.id)
                ? String(rel.ExpertAssignee.Id || rel.ExpertAssignee.id)
                : '',
            createTime: parseInt(p.CreateTime, 10) || 0,
            isVip,
            requestedForName,
            locationName,
          };
        }).filter(Boolean);
        console.log('[SMAX ResponseHUD] entities:', entities.length, '→ após filtro cliente:', allFetchedEntries.length);

        // Complementar com entradas do triageCache para equipes sem GSE IDs explícitos
        // (equipes que usam apenas matchers/regex não geram filtro de API, mas o suggestTeam funciona para elas)
        const teamsWithNoGSE = teamsToSearch.filter(t =>
          !((t.gseRules && t.gseRules.some(r => r.id)) || (t.gseIds && t.gseIds.length))
        );
        if (teamsWithNoGSE.length) {
          const coveredIds = new Set(allFetchedEntries.map(e => e.id));
          const CLOSED_STATUSES = new Set(['RequestStatusComplete', 'RequestStatusReject', 'RequestStatusCancel']);
          for (const [cacheId, ce] of DataRepository.triageCache) {
            if (coveredIds.has(cacheId)) continue;
            if (CLOSED_STATUSES.has(ce.status)) continue;
            const rawSCCDKey2 = ce.statusSCCD || '';
            const rawSCCD = STATUS_SCCD_LABELS[rawSCCDKey2] || rawSCCDKey2.replace(/_c$/i, '').replace(/([A-Z])/g, ' $1').trim();
            if (rawSCCD === 'Fechado') continue;
            const suggestedTeam = TeamsConfig.suggestTeam(ce);
            if (!suggestedTeam || !teamsWithNoGSE.some(t => t.id === suggestedTeam.id)) continue;
            coveredIds.add(cacheId);
            allFetchedEntries.push({
              id: cacheId,
              subject: ce.subjectText || cacheId,
              status: ce.status || '',
              statusSCCD: rawSCCD,
              gse: ce.assignmentGroupId || '',
              assignee: '',
            });
          }
          console.log('[SMAX ResponseHUD] após complemento triageCache (equipes sem GSE):', allFetchedEntries.length);
        }

        console.log('[SMAX ResponseHUD] equipes buscadas:', teamsToSearch.map(t => t.name || t.id), '| GSEs:', gseIds, '| total encontrado:', allFetchedEntries.length);

        // Exibir resumo do filtro no painel esquerdo
        const infoEl = backdrop?.querySelector('#smax-resp-search-info');
        if (infoEl) {
          const teamLabels = teamsToSearch.map(t => t.name || t.id);
          const gseLines = gseIds.map(id => `<div style="color:var(--sp-text);padding-left:8px;font-size:10px;line-height:1.5;">${Utils.escapeHtml(gseNameMap[id] || id)} <span style="color:var(--sp-text-dim);">(${id})</span></div>`).join('');
          const section = (label) => `<div style="font-size:9px;font-weight:600;color:var(--sp-text-dim);text-transform:uppercase;letter-spacing:.06em;margin-top:8px;margin-bottom:2px;">${label}</div>`;
          infoEl.innerHTML = section('Equipes buscadas')
            + `<div style="color:var(--sp-text);font-size:10px;line-height:1.5;">${Utils.escapeHtml(teamLabels.join(', ') || '—')}</div>`
            + section(`GSEs (${gseIds.length})`)
            + gseLines
            + section('Filtros')
            + `<div style="color:var(--sp-text);font-size:10px;line-height:1.5;">Fase: excl. Close / Accept</div>`
            + `<div style="color:var(--sp-text);font-size:10px;line-height:1.5;">Status Op.: excl. Fechado</div>`;
          infoEl.style.display = '';
        }

        // Restaurar filtros que ainda existam nos novos dados — ANTES de renderizar as pills
        // para que elas reflitam o estado ativo corretamente
        const newStatusSet        = new Set(allFetchedEntries.map(e => e.statusSCCD).filter(Boolean));
        const newRequestStatusSet = new Set(allFetchedEntries.map(e => e.status).filter(Boolean));
        const newAssigneeSet      = new Set(allFetchedEntries.map(e => e.assignee));
        prevStatuses.forEach(s        => { if (newStatusSet.has(s))        selectedStatuses.add(s); });
        prevRequestStatuses.forEach(s => { if (newRequestStatusSet.has(s)) selectedRequestStatuses.add(s); });
        prevAssignees.forEach(a       => { if (newAssigneeSet.has(a))      selectedAssignees.add(a); });

        // Gerar pills de filtro (agora refletem o estado restaurado)
        renderStatusPills(allFetchedEntries);
        renderRequestStatusPills(allFetchedEntries);
        // Sempre aguarda peopleCache para garantir nomes em vez de IDs
        (async () => {
          await DataRepository.ensurePeopleLoaded();
          // Buscar especialistas não resolvidos pelo cache padrão (pessoas de outros grupos)
          const missingIds = [...new Set(allFetchedEntries.map(e => e.assignee).filter(id => id && !DataRepository.peopleCache.has(id)))];
          if (missingIds.length) {
            try {
              const _tid = ApiClient.getTenantId() || SMAX_TENANT_ID;
              const _url = `/rest/${_tid}/ems/Person?filter=${encodeURIComponent('Id in (' + missingIds.join(',') + ')')}&layout=Id,Name,FirstName,LastName,Upn,Email&size=200&TENANTID=${_tid}`;
              const _r = await fetch(_url, { credentials: 'include' });
              if (_r.ok) DataRepository.ingestPersonListPayload(await _r.json());
            } catch (_e) { console.warn('[SMAX ResponseHUD] fetchMissingAssignees:', _e); }
          }
          renderAssigneePills(allFetchedEntries);
        })();

        // Aplicar filtros (vazio = mostrar todos)
        applyFilters();

        // Buscar contagem real de filhos para os tickets globais identificados na lista
        const parentIdsForCount = [...new Set(
          allFetchedEntries.map(e => DataRepository.triageCache.get(e.id)?.globalChangeId || '').filter(Boolean)
        )];
        if (parentIdsForCount.length) fetchGlobalChildCounts(parentIdsForCount);

      } catch (err) {
        setStatusMsg(`Erro: ${err.message}`, '#fca5a5');
        console.error('[SMAX ResponseHUD] fetchTickets error:', err);
      }
    };

    // Team color map — cores por equipe (modelo de referência)
    const SMAX_SP_TEAM_COLORS = {
      'SGS 2.2.1': '#3b82f6',   // azul
      'SGS 2.2.2': '#10b981',   // verde
      'SGS 2.3.1': '#7c3aed',   // roxo
      'SGS 2.3.2': '#f59e0b',   // âmbar
    };
    const SMAX_SP_DEFAULT_COLOR = '#94a3b8';
    const getTeamColor = (teamName) => SMAX_SP_TEAM_COLORS[teamName] || SMAX_SP_DEFAULT_COLOR;

    const loadScripts = async () => {
      const local = Templates.loadAll(false).map(t => ({ nome: t.title, conteudo_bruto: t.html, _local: true, _team: 'Local' }));

      if (!scriptsCache) {
        try {
          const hdrs = { apikey: SMAX_SB_KEY, Authorization: `Bearer ${SMAX_SB_KEY}`, 'Accept-Profile': 'public' };

          // Tenta carregar com embed do nome da equipe via FK (PostgREST resource embedding)
          let fromDB = [];
          let embedOk = false;
          try {
            const embedUrl = `${SMAX_SB_URL}/rest/v1/scripts_customizados?select=id,nome,conteudo_bruto,equipe_id,equipes(nome)&deletado=eq.false&order=nome`;
            const r1 = await fetch(embedUrl, { headers: hdrs });
            if (r1.ok) {
              fromDB = await r1.json();
              embedOk = true;
              const isUUID = (v) => /^[0-9a-f]{8}-[0-9a-f]{4}-/i.test(v);
              for (const s of fromDB) {
                const eqNome = s.equipes?.nome;
                s._team = (eqNome && !isUUID(eqNome)) ? eqNome : 'Remoto';
                delete s.equipes; // limpa campo de embed
              }
            }
          } catch (_) { /* embed falhou, tenta abordagem alternativa */ }

          // Fallback: carrega sem embed e tenta resolver equipe_id separadamente
          if (!embedOk) {
            const plainUrl = `${SMAX_SB_URL}/rest/v1/scripts_customizados?select=id,nome,conteudo_bruto,equipe_id&deletado=eq.false&order=nome`;
            const r2 = await fetch(plainUrl, { headers: hdrs });
            if (!r2.ok) throw new Error(`HTTP ${r2.status}`);
            fromDB = await r2.json();

            // Tenta carregar tabela de equipes para resolver IDs → nomes
            const eqMap = new Map();
            for (const tbl of ['equipes', 'gerenciador_equipes']) {
              try {
                const rEq = await fetch(`${SMAX_SB_URL}/rest/v1/${tbl}?select=id,nome`, { headers: hdrs });
                if (rEq.ok) {
                  for (const row of await rEq.json()) if (row.nome) eqMap.set(row.id, row.nome);
                  break;
                }
              } catch (_) { /* tabela não existe, tenta próxima */ }
            }

            for (const s of fromDB) {
              s._team = (s.equipe_id && eqMap.get(s.equipe_id)) || 'Remoto';
            }
          }

          console.log('[SMAX] Scripts carregados:', fromDB.length, '| embed:', embedOk, '| equipes:', [...new Set(fromDB.map(s => s._team))]);
          const shared = SharedConfig.getScripts(false).map(s => ({ ...s, _team: s._team || 'Compartilhado' }));
          scriptsCache = [...shared, ...fromDB];
        } catch (e) {
          console.warn('[SMAX] ResponseHUD: falha ao carregar scripts:', e);
          scriptsCache = SharedConfig.getScripts(false).map(s => ({ ...s, _team: s._team || 'Compartilhado' }));
        }
      }

      const seen = new Set(local.map(s => (s.nome || '').trim().toLowerCase()));
      const remote = scriptsCache.filter(s => !seen.has((s.nome || '').trim().toLowerCase()));
      return [...local, ...remote];
    };

    const openScriptPicker = async () => {
      const modal = backdrop?.querySelector('#smax-resp-script-modal');
      if (!modal) return;

      // Toggle
      if (modal.dataset.open === 'true') { modal.dataset.open = 'false'; return; }
      modal.dataset.open = 'true';

      // — Referências DOM —
      const listCol       = modal.querySelector('#smax-resp-script-list-col');
      const previewCol    = modal.querySelector('#smax-resp-script-preview-col');
      const previewEmpty  = modal.querySelector('#smax-resp-script-preview-empty');
      const ppContent     = modal.querySelector('#smax-resp-sp-pp-content');
      const searchInp     = modal.querySelector('#smax-resp-script-search-inp');
      const useBtn        = modal.querySelector('#smax-resp-script-use-btn');
      const closeBtn      = modal.querySelector('#smax-resp-script-modal-close');
      const teamChipsCont = modal.querySelector('#smax-resp-sp-team-chips');
      const subjectBtn    = modal.querySelector('#smax-resp-sp-subjects-btn');
      const subjectPanel  = modal.querySelector('#smax-resp-sp-subject-panel');
      const subjectCnt    = modal.querySelector('#smax-resp-sp-subjects-cnt');
      const countN        = modal.querySelector('#smax-resp-sp-count-n');
      const countSep      = modal.querySelector('#smax-resp-sp-count-sep');
      const countTot      = modal.querySelector('#smax-resp-sp-count-tot');
      const vtoggle       = modal.querySelector('#smax-resp-sp-vtoggle');
      const hoverCard     = modal.querySelector('#smax-resp-sp-hover-card');

      // — Estado —
      let selectedScript   = null;
      let allScripts       = [];
      let activeTeam       = ''; // '' = Todos
      let activeSubjects   = new Set();
      let activeView       = 'grid'; // 'grid' | 'rows' | 'tiles'
      let hoverTimer       = null;

      // Extrai assunto do nome do script (primeira parte antes de separador)
      const extractSubject = (nome) => {
        if (!nome) return null;
        const seps = ['. ', ' — ', ' - ', ' – '];
        for (const sep of seps) {
          const idx = nome.indexOf(sep);
          if (idx > 1) return nome.slice(0, idx).trim();
        }
        const first = nome.split(' ')[0];
        return first.length > 2 ? first : null;
      };

      // — Count pill —
      const updateCount = (filtered) => {
        const total = allScripts.length;
        countN.textContent = filtered.length;
        if (filtered.length < total) {
          countSep.style.display = ''; countTot.style.display = '';
          countTot.textContent = total;
        } else {
          countSep.style.display = 'none'; countTot.style.display = 'none';
        }
      };

      // — Preview panel —
      const selectScript = (s) => {
        selectedScript = s;
        useBtn.disabled = false;
        if (previewEmpty) previewEmpty.style.display = 'none';
        if (!ppContent) return;
        ppContent.classList.add('vis');

        const teamName = s._team || 'Local';
        const teamColor = getTeamColor(teamName);
        const title = s.nome || s.title || '(sem nome)';
        const subject = extractSubject(title);

        ppContent.innerHTML = `
          <div style="display:flex;align-items:center;gap:8px;">
            <span class="smax-sp-pp-team" style="background:${teamColor};">${Utils.escapeHtml(teamName)}</span>
          </div>
          <div class="smax-sp-pp-title">${Utils.escapeHtml(title)}</div>
          ${subject ? `<div><span class="smax-sp-pp-label">Assunto</span><br><span class="smax-sp-pp-subject">${Utils.escapeHtml(subject)}</span></div>` : ''}
          <div>
            <span class="smax-sp-pp-label">Conteúdo</span>
            <div class="smax-sp-pp-solution">${Utils.sanitizeRichText(s.conteudo_bruto) || '<em>Sem conteúdo.</em>'}</div>
          </div>`;

        // Marca seleção nos cards/rows/tiles
        listCol.querySelectorAll('[data-idx]').forEach(el => {
          el.classList.toggle('selected', el.dataset.idx === String(allScripts.indexOf(s)));
        });
      };

      const clearSelection = () => {
        selectedScript = null;
        useBtn.disabled = true;
        if (previewEmpty) previewEmpty.style.display = '';
        if (ppContent) { ppContent.classList.remove('vis'); ppContent.innerHTML = ''; }
        listCol.querySelectorAll('.selected').forEach(el => el.classList.remove('selected'));
      };

      // — Hover card —
      const showHoverCard = (s, rect) => {
        if (!hoverCard) return;
        const teamName = s._team || 'Local';
        const teamColor = getTeamColor(teamName);
        const stripped = (s.conteudo_bruto || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
        hoverCard.innerHTML = `
          <div style="display:flex;align-items:center;gap:6px;margin-bottom:6px;">
            <span style="font-size:9px;font-weight:700;padding:2px 6px;border-radius:10px;color:#fff;background:${teamColor};">${Utils.escapeHtml(teamName)}</span>
          </div>
          <div class="smax-sp-hc-title">${Utils.escapeHtml(s.nome || '')}</div>
          <div class="smax-sp-hc-preview">${Utils.escapeHtml(stripped.slice(0, 200))}</div>
          <div class="smax-sp-hc-hint">Clique para ver a solução completa</div>`;
        let left = rect.right + 12;
        if (left + 300 > window.innerWidth - 16) left = rect.left - 300 - 12;
        if (left < 8) left = 8;
        let top = rect.top;
        if (top + 200 > window.innerHeight - 16) top = window.innerHeight - 216;
        if (top < 8) top = 8;
        hoverCard.style.left = left + 'px';
        hoverCard.style.top = top + 'px';
        hoverCard.classList.add('vis');
      };
      const hideHoverCard = () => {
        if (hoverTimer) { clearTimeout(hoverTimer); hoverTimer = null; }
        if (hoverCard) hoverCard.classList.remove('vis');
      };

      // — Render helpers por view mode —
      const renderGrid = (filtered) => {
        listCol.innerHTML = filtered.map((s) => {
          const teamName = s._team || 'Local';
          const teamColor = getTeamColor(teamName);
          const origIdx = allScripts.indexOf(s);
          const title = s.nome || s.title || '(sem nome)';
          const isSelected = selectedScript === s;
          return `<div class="smax-sp-script-card${isSelected ? ' selected' : ''}" data-idx="${origIdx}" style="--smax-stripe:${teamColor};min-height:94px;padding:14px 16px 14px 18px;display:flex;flex-direction:column;gap:5px;box-sizing:border-box;position:relative;">
            <div class="smax-sp-card-top" style="display:flex;align-items:center;margin-bottom:3px;">
              <span class="smax-sp-card-badge" style="background:${teamColor};font-size:9.5px;padding:2px 7px;border-radius:10px;color:#fff;font-weight:700;">${Utils.escapeHtml(teamName)}</span>
            </div>
            <div class="smax-sp-card-title" style="font-size:13px;font-weight:600;color:var(--sp-text,#e4ecf6);line-height:1.45;">${Utils.escapeHtml(title)}</div>
          </div>`;
        }).join('');
      };

      const renderRows = (filtered) => {
        listCol.innerHTML = filtered.map((s) => {
          const teamName = s._team || 'Local';
          const teamColor = getTeamColor(teamName);
          const origIdx = allScripts.indexOf(s);
          const title = s.nome || s.title || '(sem nome)';
          const preview = (s.conteudo_bruto || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 150);
          const isSelected = selectedScript === s;
          return `<div class="smax-sp-script-row${isSelected ? ' selected' : ''}" data-idx="${origIdx}" style="--smax-stripe:${teamColor};display:flex;align-items:flex-start;gap:12px;padding:12px 18px;min-height:60px;box-sizing:border-box;position:relative;">
            <div class="smax-sp-row-info" style="display:flex;flex-direction:column;gap:4px;flex:1;min-width:0;">
              <span class="smax-sp-row-team" style="background:${teamColor};font-size:10px;padding:2px 8px;border-radius:10px;color:#fff;font-weight:700;display:inline-block;align-self:flex-start;">${Utils.escapeHtml(teamName)}</span>
              <div class="smax-sp-row-title" style="font-size:13.5px;font-weight:600;color:var(--sp-text,#e4ecf6);line-height:1.5;">${Utils.escapeHtml(title)}</div>
              ${preview ? `<div class="smax-sp-row-preview" style="font-size:12px;color:var(--sp-text-muted,#9aa7b8);line-height:1.4;">${Utils.escapeHtml(preview)}</div>` : ''}
            </div>
            <svg class="smax-sp-row-chevron" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="9 18 15 12 9 6"/></svg>
          </div>`;
        }).join('');
      };

      const renderTiles = (filtered) => {
        listCol.innerHTML = filtered.map((s) => {
          const teamName = s._team || 'Local';
          const teamColor = getTeamColor(teamName);
          const origIdx = allScripts.indexOf(s);
          const title = s.nome || s.title || '(sem nome)';
          const isSelected = selectedScript === s;
          return `<div class="smax-sp-tile${isSelected ? ' selected' : ''}" data-idx="${origIdx}" style="--smax-stripe:${teamColor};display:flex;flex-direction:column;min-height:80px;box-sizing:border-box;">
            <div class="smax-sp-tile-cap" style="padding:10px 12px;position:relative;display:flex;flex-direction:column;gap:4px;">
              <div class="smax-sp-tile-cap-bg" style="background:${teamColor};position:absolute;inset:0;opacity:.1;"></div>
              <span class="smax-sp-tile-badge" style="background:${teamColor};font-size:9.5px;padding:2px 6px;border-radius:10px;color:#fff;font-weight:700;display:inline-block;align-self:flex-start;position:relative;z-index:1;">${Utils.escapeHtml(teamName)}</span>
            </div>
            <div class="smax-sp-tile-body" style="padding:9px 12px 11px;flex:1;">
              <div class="smax-sp-tile-title" style="font-size:12px;font-weight:600;color:var(--sp-text,#e4ecf6);">${Utils.escapeHtml(title)}</div>
            </div>
          </div>`;
        }).join('');
      };

      // — Render dispatch —
      const renderList = (filtered) => {
        // Set view class + limpa inline styles residuais
        listCol.className = '';
        listCol.removeAttribute('style');
        listCol.id = 'smax-resp-script-list-col';
        listCol.classList.add('view-' + activeView);

        if (!filtered.length) {
          listCol.innerHTML = '<div style="grid-column:1/-1;padding:24px;color:var(--sp-text-muted);font-size:13px;text-align:center;">Nenhum script encontrado.</div>';
          return;
        }

        if (activeView === 'grid') renderGrid(filtered);
        else if (activeView === 'rows') renderRows(filtered);
        else renderTiles(filtered);

        // Wire click + hover
        listCol.querySelectorAll('[data-idx]').forEach((el) => {
          const idx = parseInt(el.dataset.idx, 10);
          const s = allScripts[idx];
          if (!s) return;
          el.addEventListener('click', () => selectScript(s));
          el.addEventListener('mouseenter', () => {
            hoverTimer = setTimeout(() => showHoverCard(s, el.getBoundingClientRect()), 180);
          });
          el.addEventListener('mouseleave', hideHoverCard);
        });
      };

      // — Filtering —
      const getFiltered = () => {
        const q = searchInp.value.trim().toLowerCase();
        return allScripts.filter(s => {
          // Team chip filter
          if (activeTeam && (s._team || 'Local') !== activeTeam) return false;
          // Subject filter
          if (activeSubjects.size > 0) {
            const subj = extractSubject(s.nome);
            if (!subj || !activeSubjects.has(subj)) return false;
          }
          // Text search
          if (q) {
            const inName = (s.nome || '').toLowerCase().includes(q);
            const inBody = (s.conteudo_bruto || '').replace(/<[^>]+>/g, ' ').toLowerCase().includes(q);
            if (!inName && !inBody) return false;
          }
          return true;
        });
      };

      const applyFilter = () => {
        const filtered = getFiltered();
        updateCount(filtered);
        renderList(filtered);
      };

      // — Build team chips (dynamic from scripts) —
      const buildChips = () => {
        const teamSet = new Set();
        allScripts.forEach(s => { if (s._team) teamSet.add(s._team); });
        const teams = [...teamSet].sort();

        // Chip com cor customizada por equipe
        const chipStyle = (team, isOn) => {
          const color = getTeamColor(team);
          if (isOn) return `background:${color};color:#fff;border-color:${color};`;
          return '';
        };

        teamChipsCont.innerHTML = `<button class="smax-sp-chip${!activeTeam ? ' on' : ''}" data-team="" type="button">Todos</button>` +
          teams.map(t => `<button class="smax-sp-chip${activeTeam === t ? ' on' : ''}" data-team="${Utils.escapeHtml(t)}" type="button" title="${Utils.escapeHtml(t)}" style="${chipStyle(t, activeTeam === t)}">${Utils.escapeHtml(t)}</button>`).join('');

        teamChipsCont.querySelectorAll('.smax-sp-chip').forEach(chip => {
          chip.addEventListener('click', () => {
            activeTeam = chip.dataset.team;
            // Update chip styles
            teamChipsCont.querySelectorAll('.smax-sp-chip').forEach(c => {
              const isOn = c.dataset.team === activeTeam;
              c.classList.toggle('on', isOn);
              if (isOn && c.dataset.team) {
                const color = getTeamColor(c.dataset.team);
                c.style.background = color; c.style.color = '#fff'; c.style.borderColor = color;
              } else if (!isOn) {
                c.style.background = ''; c.style.color = ''; c.style.borderColor = '';
              }
            });
            applyFilter();
          });
        });
      };

      // — Build subjects dropdown —
      const buildSubjects = () => {
        const subjectSet = new Set();
        allScripts.forEach(s => {
          const subj = extractSubject(s.nome);
          if (subj) subjectSet.add(subj);
        });
        const allSubjects = [...subjectSet].sort();
        if (!allSubjects.length) { subjectBtn.style.display = 'none'; return; }
        subjectBtn.style.display = '';
        subjectPanel.innerHTML = allSubjects.map(subj => `
          <label class="smax-sp-subject-item">
            <input type="checkbox" value="${Utils.escapeHtml(subj)}"${activeSubjects.has(subj) ? ' checked' : ''}>
            ${Utils.escapeHtml(subj)}
          </label>`).join('');
        subjectPanel.querySelectorAll('input[type=checkbox]').forEach(cb => {
          cb.addEventListener('change', () => {
            if (cb.checked) activeSubjects.add(cb.value); else activeSubjects.delete(cb.value);
            const cnt = activeSubjects.size;
            subjectCnt.textContent = cnt || '';
            subjectCnt.classList.toggle('vis', cnt > 0);
            subjectBtn.classList.toggle('active', cnt > 0);
            applyFilter();
          });
        });
      };

      // — View toggle —
      if (vtoggle) {
        vtoggle.querySelectorAll('.smax-sp-vtoggle-btn').forEach(btn => {
          btn.addEventListener('click', () => {
            activeView = btn.dataset.view;
            vtoggle.querySelectorAll('.smax-sp-vtoggle-btn').forEach(b => b.classList.toggle('on', b === btn));
            applyFilter();
          });
        });
      }

      // Subject dropdown toggle
      if (subjectBtn._smaxSbHandler) subjectBtn.removeEventListener('click', subjectBtn._smaxSbHandler);
      subjectBtn._smaxSbHandler = (e) => {
        e.stopPropagation();
        subjectPanel.classList.toggle('open');
        subjectBtn.classList.toggle('active', subjectPanel.classList.contains('open') || activeSubjects.size > 0);
      };
      subjectBtn.addEventListener('click', subjectBtn._smaxSbHandler);
      document.addEventListener('click', (e) => {
        if (!modal.querySelector('#smax-resp-sp-subjects-wrap')?.contains(e.target)) {
          subjectPanel.classList.remove('open');
        }
      }, { capture: true });

      // — Restore header for sol mode —
      const titleEl = modal.querySelector('.smax-sp-header-left h4');
      if (titleEl) titleEl.textContent = 'Scripts de Respostas';
      if (vtoggle) vtoggle.style.display = '';
      subjectBtn.style.display = '';

      // — Init state —
      listCol.className = 'view-grid';
      listCol.id = 'smax-resp-script-list-col';
      listCol.removeAttribute('style'); // limpa inline styles (ex: do disc picker)
      listCol.innerHTML = '<div style="grid-column:1/-1;padding:16px;color:var(--sp-text-muted);font-size:12px;">Carregando scripts...</div>';
      clearSelection();
      activeTeam = '';
      activeView = 'grid';
      activeSubjects = new Set();
      searchInp.value = '';
      subjectCnt.textContent = '';
      subjectCnt.classList.remove('vis');
      subjectBtn.classList.remove('active');
      if (vtoggle) vtoggle.querySelectorAll('.smax-sp-vtoggle-btn').forEach(b => b.classList.toggle('on', b.dataset.view === 'grid'));

      allScripts = await loadScripts();
      console.log('[SMAX SP] Scripts carregados:', allScripts.length, '| amostra:', allScripts.slice(0, 3).map(s => ({ nome: s.nome, _team: s._team, _local: s._local })));
      buildChips();
      buildSubjects();
      updateCount(allScripts);
      renderList(allScripts);
      searchInp.focus();

      // Search input
      if (searchInp._smaxFilterHandler) searchInp.removeEventListener('input', searchInp._smaxFilterHandler);
      searchInp._smaxFilterHandler = () => applyFilter();
      searchInp.addEventListener('input', searchInp._smaxFilterHandler);

      // Use button
      useBtn.onclick = () => {
        if (!selectedScript) return;
        setRespSolutionData(Utils.sanitizeRichText(selectedScript.conteudo_bruto) || '');
        const solEl = backdrop?.querySelector('#smax-resp-solution-editor');
        if (solEl) solEl.focus();
        updateSendButton();
        closePicker();
      };

      const closePicker = () => {
        modal.dataset.open = 'false';
        subjectPanel.classList.remove('open');
        hideHoverCard();
        if (modal._smaxOutsideHandler) { document.removeEventListener('mousedown', modal._smaxOutsideHandler); modal._smaxOutsideHandler = null; }
      };

      closeBtn.onclick = closePicker;

      if (modal._smaxOutsideHandler) document.removeEventListener('mousedown', modal._smaxOutsideHandler);
      modal._smaxOutsideHandler = (e) => {
        const box = modal.querySelector('#smax-resp-script-box');
        if (box && !box.contains(e.target) && modal.dataset.open === 'true') closePicker();
      };
      setTimeout(() => document.addEventListener('mousedown', modal._smaxOutsideHandler), 0);
    };

    // Picker de scripts de DISCUSSÃO — reutiliza o mesmo modal #smax-resp-script-modal
    const openDiscScriptPicker = async () => {
      const modal = backdrop?.querySelector('#smax-resp-script-modal');
      if (!modal) return;

      if (modal.dataset.open === 'true') { modal.dataset.open = 'false'; return; }
      modal.dataset.open = 'true';

      // Adapta header para modo discussão
      const titleEl = modal.querySelector('.smax-sp-header-left h4');
      if (titleEl) titleEl.textContent = 'Scripts de Discussão';

      // Oculta controles que não se aplicam ao disc picker
      const teamChipsContDisc = modal.querySelector('#smax-resp-sp-team-chips');
      if (teamChipsContDisc) teamChipsContDisc.innerHTML = '';
      const subjectBtnDisc = modal.querySelector('#smax-resp-sp-subjects-btn');
      if (subjectBtnDisc) subjectBtnDisc.style.display = 'none';
      const vtoggle = modal.querySelector('#smax-resp-sp-vtoggle');
      if (vtoggle) vtoggle.style.display = 'none';
      const countNDisc = modal.querySelector('#smax-resp-sp-count-n');
      const countSepDisc = modal.querySelector('#smax-resp-sp-count-sep');
      const countTotDisc = modal.querySelector('#smax-resp-sp-count-tot');

      const listCol    = modal.querySelector('#smax-resp-script-list-col');
      const previewCol = modal.querySelector('#smax-resp-script-preview-col');
      const previewEmpty = modal.querySelector('#smax-resp-script-preview-empty');
      const ppContent  = modal.querySelector('#smax-resp-sp-pp-content');
      const searchInp  = modal.querySelector('#smax-resp-script-search-inp');
      const useBtn     = modal.querySelector('#smax-resp-script-use-btn');
      const closeBtn   = modal.querySelector('#smax-resp-script-modal-close');

      let selectedScript = null;
      let allScripts     = [];

      const selectScript = (s) => {
        selectedScript = s;
        useBtn.disabled = false;
        // Usa o preview panel do novo layout se disponível
        if (ppContent) {
          if (previewEmpty) previewEmpty.style.display = 'none';
          ppContent.classList.add('vis');
          ppContent.innerHTML = `
            <div class="smax-sp-pp-title">${Utils.escapeHtml(s.title || '')}</div>
            <div><span class="smax-sp-pp-label">Conteúdo</span>
            <div class="smax-sp-pp-solution">${Utils.sanitizeRichText(s.html) || '<em>Sem conteúdo.</em>'}</div></div>`;
        }
        listCol.querySelectorAll('.smax-resp-script-row').forEach(r => {
          r.classList.toggle('selected', r.dataset.idx === String(allScripts.indexOf(s)));
        });
      };

      const renderList = (filtered) => {
        if (!filtered.length) {
          listCol.innerHTML = '<div style="padding:16px;color:var(--sp-text-muted);font-size:12px;text-align:center;">Nenhum script de discussão encontrado.</div>';
          return;
        }
        listCol.innerHTML = filtered.map((s) => {
          const stripped = (s.html || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
          const badge = s._shared
            ? `<span style="font-size:9px;padding:1px 4px;border-radius:999px;background:var(--sp-primary-bg);color:var(--sp-accent);border:1px solid var(--sp-accent);">☁️</span>`
            : '';
          const origIdx = allScripts.indexOf(s);
          return `<div class="smax-resp-script-row${selectedScript === s ? ' selected' : ''}" data-idx="${origIdx}">
            <div class="smax-resp-script-row-title">${Utils.escapeHtml(s.title)} ${badge}</div>
            <div class="smax-resp-script-row-preview">${Utils.escapeHtml(stripped.slice(0, 80))}</div>
          </div>`;
        }).join('');
        listCol.querySelectorAll('.smax-resp-script-row').forEach((row, rowI) => {
          row.addEventListener('click', () => selectScript(filtered[rowI]));
        });
      };

      const updateDiscCount = (filtered) => {
        const total = allScripts.length;
        if (countNDisc) {
          countNDisc.textContent = filtered.length;
          if (countSepDisc) { countSepDisc.style.display = filtered.length < total ? '' : 'none'; }
          if (countTotDisc) { countTotDisc.style.display = filtered.length < total ? '' : 'none'; countTotDisc.textContent = total; }
        }
      };

      const applyFilter = (q) => {
        if (!q) { updateDiscCount(allScripts); renderList(allScripts); return; }
        const ql = q.toLowerCase();
        const filtered = allScripts.filter(s =>
          (s.title || '').toLowerCase().includes(ql) ||
          (s.html || '').replace(/<[^>]+>/g, ' ').toLowerCase().includes(ql)
        );
        updateDiscCount(filtered);
        renderList(filtered);
      };

      // Load — disc picker usa lista simples, não grid
      listCol.className = '';
      listCol.id = 'smax-resp-script-list-col';
      listCol.style.display = 'flex';
      listCol.style.flexDirection = 'column';
      listCol.style.width = '300px';
      listCol.style.flexShrink = '0';
      listCol.style.borderRight = '1px solid var(--sp-border)';
      listCol.innerHTML = '<div style="padding:16px;color:var(--sp-text-muted);font-size:12px;">Carregando scripts de discussão...</div>';
      if (previewEmpty) previewEmpty.style.display = '';
      if (ppContent) { ppContent.classList.remove('vis'); ppContent.innerHTML = ''; }
      useBtn.disabled = true;
      selectedScript = null;
      searchInp.value = '';

      allScripts = Templates.loadAll(true);
      updateDiscCount(allScripts);
      renderList(allScripts);
      searchInp.focus();

      if (searchInp._smaxFilterHandler) searchInp.removeEventListener('input', searchInp._smaxFilterHandler);
      searchInp._smaxFilterHandler = () => applyFilter(searchInp.value.trim());
      searchInp.addEventListener('input', searchInp._smaxFilterHandler);

      useBtn.onclick = () => {
        if (!selectedScript) return;
        const discEditor = backdrop?.querySelector('#smax-resp-new-disc-editor');
        if (discEditor) {
          discEditor.innerHTML = Utils.sanitizeRichText(selectedScript.html) || '';
        }
        if (selectedScript.commentTo) {
          const toSelect = backdrop?.querySelector('#smax-resp-new-disc-to');
          if (toSelect) toSelect.value = selectedScript.commentTo;
        }
        if (selectedScript.purposeCode) {
          const purposeSelect = backdrop?.querySelector('#smax-resp-new-disc-purpose');
          if (purposeSelect) purposeSelect.value = selectedScript.purposeCode;
        }
        closePicker();
      };

      const closePicker = () => {
        modal.dataset.open = 'false';
        // Restaura estilos para próximo uso do sol picker
        if (titleEl) titleEl.textContent = 'Scripts de Respostas';
        if (subjectBtnDisc) subjectBtnDisc.style.display = '';
        if (vtoggle) vtoggle.style.display = '';
        listCol.style.cssText = ''; // limpa estilos inline do disc mode
        if (modal._smaxOutsideHandler) { document.removeEventListener('mousedown', modal._smaxOutsideHandler); modal._smaxOutsideHandler = null; }
      };

      closeBtn.onclick = closePicker;

      if (modal._smaxOutsideHandler) document.removeEventListener('mousedown', modal._smaxOutsideHandler);
      modal._smaxOutsideHandler = (e) => {
        const box = modal.querySelector('#smax-resp-script-box');
        if (box && !box.contains(e.target) && modal.dataset.open === 'true') closePicker();
      };
      setTimeout(() => document.addEventListener('mousedown', modal._smaxOutsideHandler), 0);
    };

    // Analisa o que vai mudar por ticket (para confirmação e smart-skip)
    const analyzeTicket = (id, solutionRaw) => {
      const pending = getBatchPending();
      const fetched = allFetchedEntries.find(e => e.id === id) || {};
      const cache   = DataRepository.triageCache.get(id) || {};

      // A solução só é enviada quando HÁ texto E um código de conclusão selecionado —
      // mesmo critério do botão (updateSendButton). Chamados rejeitados voltam com o
      // editor pré-preenchido; sem esta checagem qualquer ação (GSE, seguidor, status)
      // reenviaria a resposta ao usuário final com um CompletionCode fabricado.
      const hasSolution   = !!htmlToText(solutionRaw) && !!getSelectedCompletionCode();
      const curGseId      = String(fetched.gse || cache.assignmentGroupId || '');
      const gseWillChange = !!(pending.gse?.id) && String(pending.gse.id) !== curGseId;
      const curAssigneeId       = String(fetched.assignee || cache.expertAssigneeId || '');
      const assigneeWillChange  = !!(pending.assignee?.id) && String(pending.assignee.id) !== curAssigneeId;

      // Em modo lote (>1 selecionado) propaga o status/SCCD do ticket ativo para todos os demais
      const isBatch = selectedTicketIds.size > 1;
      const effectivePendingStatus = pendingStatusByTicket[id]
        ?? (isBatch && id !== activeTicketId ? pendingStatusByTicket[activeTicketId] : undefined);
      const statusWillChange = !!(effectivePendingStatus?.key)
        && effectivePendingStatus.key !== (fetched.status || cache.status || '');

      const effectivePendingSccd = pendingStatusSCCDByTicket[id]
        ?? (isBatch && id !== activeTicketId ? pendingStatusSCCDByTicket[activeTicketId] : undefined);
      const statusSCCDWillChange = !!(effectivePendingSccd?.key)
        && effectivePendingSccd.key !== (cache.statusSCCD || '');

      const followerWillChange = !!(pending.followers?.length);
      const ackWillSend = !!pending.ackMessage;
      const escalateWillSend = !!pending.escalate;
      // O texto de encaminhamento é postado mesmo que a GSE escolhida seja a atual —
      // caso contrário ele seria descartado em silêncio.
      const fwdWillSend = !!(pending.forwarding?.text);

      return { hasSolution, curGseId, gseWillChange, curAssigneeId, assigneeWillChange,
               statusWillChange, statusSCCDWillChange, followerWillChange, ackWillSend, escalateWillSend, fwdWillSend, effectivePendingStatus, effectivePendingSccd,
               willAct: hasSolution || gseWillChange || assigneeWillChange || statusWillChange || statusSCCDWillChange || followerWillChange || ackWillSend || escalateWillSend || fwdWillSend };
    };

    const commitTicket = async (id, solutionRaw, completionCode) => {
      if (!prefs.enableRealWrites) return { ok: false, msg: 'Escritas reais desativadas.' };
      const pending = getBatchPending();
      const { hasSolution, gseWillChange, assigneeWillChange, statusWillChange, statusSCCDWillChange,
              followerWillChange, ackWillSend, escalateWillSend, effectivePendingStatus, effectivePendingSccd, willAct } = analyzeTicket(id, solutionRaw);
      if (!willAct) return { skipped: true, msg: 'Sem alterações para este chamado.' };

      // Encaminhamento com GSE implica remoção do especialista designado.
      // A limpeza é feita em UPDATE separado APÓS a mudança de GSE para evitar que
      // o servidor re-designe automaticamente ao processar ambos na mesma operação.
      const fwdHtml = pending.forwarding?.text || '';
      const clearAssignee = gseWillChange && !!fwdHtml;
      let fwdPosted = false, fwdFailed = false;

      // Escalação é transição de fase — NUNCA reenviar a Solution existente junto,
      // pois isso faria o chamado voltar para aceite do usuário indevidamente.
      const sendSolution = hasSolution && !escalateWillSend && !!completionCode;

      // Determinar se há alterações de propriedades (excluindo seguidor, que é relationship)
      const hasPropertyChanges = sendSolution || gseWillChange || assigneeWillChange || clearAssignee || statusWillChange || statusSCCDWillChange || escalateWillSend;

      const props = { Id: id };
      if (sendSolution) {
        props.Solution = solutionRaw;
        props.CompletionCode = completionCode;
      }
      if (gseWillChange) props.ExpertGroup = pending.gse.id;
      // Quando clearAssignee, NÃO incluir ExpertAssignee no mesmo UPDATE que muda ExpertGroup.
      // A limpeza é feita em UPDATE separado após o primeiro suceder (ver abaixo).
      if (!clearAssignee && assigneeWillChange) {
        props.ExpertAssignee = pending.assignee.id;
      }
      if (statusWillChange && effectivePendingStatus?.key) props.Status = effectivePendingStatus.key;
      if (statusSCCDWillChange && effectivePendingSccd?.key) props.StatusSCCDSMAX_c = effectivePendingSccd.key;
      // Escalar: transição de fase Validação→Atendimento (PhaseId Escalate + Status InProgress)
      // StatusSCCD não é alterado (mantém valor atual, tipicamente AguardandoAtendimento_c)
      if (escalateWillSend) {
        props.PhaseId = 'Escalate';
        if (!statusWillChange) props.Status = 'RequestStatusInProgress';
      }

      // Diagnóstico: payload exato enviado ao SMAX, para rastrear fechamentos indevidos.
      console.info('[SMAX ResponseHUD] commitTicket →', id,
        '| props:', JSON.stringify(props),
        '| sendSolution:', sendSolution,
        '| completionCode:', completionCode || '(nenhum)',
        '| clearAssignee:', clearAssignee,
        '| fwdDiscussion:', !!fwdHtml);

      try {
        let outcome = { ok: true };
        // Atualizar propriedades do chamado (se houver)
        if (hasPropertyChanges) {
          const body = { entities: [{ entity_type: 'Request', properties: props }], operation: 'UPDATE' };
          const result = await ApiClient.ems.bulk(body);
          outcome = Api.summarizeBulkOutcome(result);
        }
        const success = outcome?.ok !== false;
        if (success) {
          const entry = DataRepository.triageCache.get(id);
          if (entry && (gseWillChange || assigneeWillChange || clearAssignee || statusWillChange || statusSCCDWillChange)) {
            DataRepository.triageCache.set(id, Object.assign({}, entry, {
              assignmentGroupId:   gseWillChange        ? pending.gse.id                         : entry.assignmentGroupId,
              assignmentGroupName: gseWillChange        ? pending.gse.name                       : entry.assignmentGroupName,
              expertAssigneeId:    clearAssignee         ? ''
                                 : assigneeWillChange   ? pending.assignee.id                    : entry.expertAssigneeId,
              status:              statusWillChange     ? (effectivePendingStatus?.key ?? entry.status)  : entry.status,
              statusSCCD:          statusSCCDWillChange ? (effectivePendingSccd?.key  ?? entry.statusSCCD) : entry.statusSCCD,
            }));
          }
          // Limpar especialista em UPDATE separado após mudança de GSE.
          // Feito antes da discussão para que o chamado já esteja sem especialista quando o texto chegar.
          if (clearAssignee) {
            try {
              const clearBody = { entities: [{ entity_type: 'Request', properties: { Id: id, ExpertAssignee: '' } }], operation: 'UPDATE' };
              const clearResult = await ApiClient.ems.bulk(clearBody);
              const clearOutcome = Api.summarizeBulkOutcome(clearResult);
              if (clearOutcome?.ok) {
                console.info('[SMAX ResponseHUD] Especialista removido:', id);
              } else {
                console.warn('[SMAX ResponseHUD] Falha ao remover especialista:', id, clearOutcome?.messages);
              }
            } catch (ce) { console.warn('[SMAX ResponseHUD] clearAssignee HTTP error:', ce); }
          }
          // Postar texto de encaminhamento como discussão interna
          if (fwdHtml) {
            const discRes = await Api.postDiscussion(id, { bodyHtml: fwdHtml, privacyRaw: 'INTERNAL' });
            const discOutcome = Api.summarizeBulkOutcome(discRes);
            if (discOutcome?.ok) {
              fwdPosted = true;
              console.info('[SMAX ResponseHUD] Discussão de encaminhamento postada:', id);
            } else {
              fwdFailed = true;
              console.warn('[SMAX ResponseHUD] Falha ao postar discussão de encaminhamento:', id, discOutcome?.messages);
            }
          }
          // Adicionar seguidores (entity Follow separada do update de propriedades)
          if (followerWillChange) {
            for (const f of (pending.followers || [])) {
              try {
                const followerResult = await Api.postAddFollower(id, f.id);
                const followerOutcome = Api.summarizeBulkOutcome(followerResult);
                if (!followerOutcome?.ok) {
                  console.warn('[SMAX ResponseHUD] addFollower falhou para', f.name, ':', followerOutcome?.messages);
                }
              } catch (fe) { console.warn('[SMAX ResponseHUD] addFollower HTTP error:', fe); }
            }
          }
          // Escalação já inclusa nas propriedades (Status + StatusSCCD)
          // Comunicar recebimento (discussão PUBLIC para o usuário)
          if (ackWillSend) {
            try {
              const template = (prefs.ackMessageTemplate || '').trim();
              // Converte texto puro em HTML: cada linha vira <p>
              const bodyHtml = template.split(/\n/).map(l => `<p>${Utils.escapeHtml(l)}</p>`).join('');
              const ackRes = await Api.postDiscussion(id, { bodyHtml, purposeCode: 'StatusUpdate', privacyRaw: 'PUBLIC', commentTo: 'User' });
              const ackOutcome = Api.summarizeBulkOutcome(ackRes);
              if (ackOutcome?.ok) {
                console.info('[SMAX ResponseHUD] Recebimento postado:', id);
              } else {
                console.warn('[SMAX ResponseHUD] Falha ao postar recebimento:', id, ackOutcome?.messages);
              }
            } catch (ae) { console.warn('[SMAX ResponseHUD] ackMessage HTTP error:', ae); }
          }
        }
        // Registrar no ActivityLog — garante que ações do ResponseHUD apareçam no relatório
        ActivityLog.log({
          ticketId:         id,
          ticketSubject:    allFetchedEntries.find(e => e.id === id)?.subject || DataRepository.triageCache.get(id)?.subjectText || '',
          answered:         sendSolution,
          assigned:         assigneeWillChange,
          assignedTo:       sendSolution       ? (prefs.myPersonName || '')
                          : assigneeWillChange ? (pending.assignee.name || pending.assignee.id)
                          : '',
          transferred:      gseWillChange,
          transferredTo:    gseWillChange ? (pending.gse.name || pending.gse.id) : '',
          followerAdded:    followerWillChange,
          followerName:     followerWillChange ? (pending.followers || []).map(f => f.name || f.id).join(', ') : '',
          statusSCCDChanged: statusSCCDWillChange,
          statusSCCDTo:     statusSCCDWillChange ? (pendingStatusSCCDByTicket[id]?.key || '') : '',
          usedScript:       false,
          success,
        });
        return Object.assign({}, outcome, { fwdPosted, fwdFailed });
      } catch (e) {
        ActivityLog.log({ ticketId: id, ticketSubject: DataRepository.triageCache.get(id)?.subjectText || '', answered: sendSolution, success: false });
        return { ok: false, msg: e.message, fwdPosted, fwdFailed: !!fwdHtml && !fwdPosted };
      }
    };

    const executeCommitAll = async (targets, solutionRaw, completionCode) => {
      const sendBtn  = backdrop?.querySelector('#smax-resp-send-btn');
      const batchBtn = backdrop?.querySelector('#smax-resp-batch-send-btn');
      if (sendBtn)  sendBtn.disabled  = true;
      if (batchBtn) batchBtn.disabled = true;

      let ok = 0, fail = 0, skipped = 0, fwdOk = 0, fwdErr = 0;
      for (let i = 0; i < targets.length; i++) {
        setStatusMsg(`Enviando ${i + 1}/${targets.length}...`, '#93c5fd');
        const r = await commitTicket(targets[i], solutionRaw, completionCode);
        if (r?.fwdPosted) fwdOk++;
        if (r?.fwdFailed) fwdErr++;
        if (r?.skipped) skipped++;
        else if (r?.ok !== false) ok++;
        else fail++;
      }
      if (sendBtn)  sendBtn.disabled  = false;
      if (batchBtn) batchBtn.disabled = false;

      if (fail === 0 && ok > 0) {
        const pendingBeforeClear = getBatchPending();
        const fwdText = pendingBeforeClear.forwarding?.text || '';
        clearBatchPending();
        // Limpar status pendente de cada ticket processado
        targets.forEach(id => { delete pendingStatusByTicket[id]; delete pendingStatusSCCDByTicket[id]; });
        setRespSolutionData('');
        backdrop?.querySelectorAll('.smax-resp-completion-btn').forEach(b => b.classList.remove('active'));
        if (activeTicketId) {
          const entry = DataRepository.triageCache.get(activeTicketId);
          if (entry) renderTicketDetail(entry);
        }
        const skipNote = skipped > 0 ? ` (${skipped} ignorado${skipped !== 1 ? 's' : ''} — sem alterações)` : '';
        // Só anunciar o encaminhamento se a discussão realmente foi aceita pelo SMAX.
        const fwdNote = !fwdText ? ''
          : fwdErr > 0 ? ` | ⚠️ Encaminhamento NÃO postado em ${fwdErr} chamado(s) — veja o console.`
          : fwdOk > 0  ? ' | 📤 Encaminhamento postado como discussão.'
          : '';
        setStatusMsg(`✓ ${ok} chamado(s) atualizado(s).${skipNote}${fwdNote}`, fwdErr > 0 ? '#facc15' : '#4ade80');
      } else if (fail === 0 && ok === 0) {
        setStatusMsg('Nenhum chamado com alterações para enviar.', '#fca5a5');
      } else {
        // Falha parcial ou total: limpar batchPending para evitar estado inconsistente
        clearBatchPending();
        const chipGseName   = backdrop?.querySelector('#smax-resp-gse-chip-name');
        const chipGseBtn    = backdrop?.querySelector('#smax-resp-gse-btn');
        const chipAssName   = backdrop?.querySelector('#smax-resp-assignee-chip-name');
        const chipAssBtn    = backdrop?.querySelector('#smax-resp-assignee-btn');
        const chipSccdName  = backdrop?.querySelector('#smax-resp-statussccd-chip-name');
        const chipSccdBtn   = backdrop?.querySelector('#smax-resp-statussccd-btn');
        const entry = DataRepository.triageCache.get(activeTicketId);
        if (chipGseName && entry) chipGseName.textContent = entry.assignmentGroupName || '—';
        if (chipGseBtn)  chipGseBtn.classList.remove('dirty');
        if (chipAssName && entry) chipAssName.textContent = DataRepository.resolveName(entry.expertAssigneeId || '') || 'Sem especialista';
        if (chipAssBtn)  chipAssBtn.classList.remove('dirty');
        if (chipSccdName && entry) chipSccdName.textContent = STATUS_SCCD_LABELS[entry.statusSCCD] || entry.statusSCCD || '—';
        if (chipSccdBtn)  chipSccdBtn.classList.remove('dirty');
        // Invalidar cache de seguidores para forçar re-busca (foram adicionados novos)
        for (const t of targets) existingFollowersMap.delete(t);
        // Re-buscar seguidores do ticket ativo e atualizar chip
        if (activeTicketId) {
          fetchExistingFollowers(activeTicketId).then(list => {
            existingFollowersMap.set(activeTicketId, list);
            updateFollowerChip(activeTicketId);
          });
        }
        updateFollowerChip(activeTicketId);
        setStatusMsg(`${ok} ok, ${fail} com erro${skipped > 0 ? `, ${skipped} ignorado(s)` : ''}.`, '#fca5a5');
      }
      updateSendButton();
    };

    const showBatchConfirm = (targets, solutionRaw, onConfirm) => {
      const pending  = getBatchPending();
      const groupMap = new Map(DataRepository.getSupportGroupsSnapshot().map(g => [g.id, g.name || g.id]));

      // Análise por ticket
      const rows = targets.map(id => {
        const a = analyzeTicket(id, solutionRaw);
        const curGseName      = groupMap.get(a.curGseId)      || a.curGseId      || '—';
        const curAssigneeName = DataRepository.resolveName(a.curAssigneeId) || a.curAssigneeId || '—';
        return { id, ...a, curGseName, curAssigneeName };
      });

      const willActCount  = rows.filter(r => r.willAct).length;
      const willSkipCount = rows.length - willActCount;

      const tagHtml = (row) => {
        if (!row.willAct) return '<span class="smax-bc-tag skip">Ignorar</span>';
        const allBatch = row.gseWillChange || row.assigneeWillChange || row.followerWillChange;
        const hasStatus = row.statusWillChange || row.statusSCCDWillChange;
        if (row.hasSolution && allBatch && !hasStatus) return '<span class="smax-bc-tag ok">Tudo</span>';
        if (!allBatch && !row.hasSolution) return `<span class="smax-bc-tag partial">${hasStatus ? 'Só status' : 'Ignorar'}</span>`;
        return '<span class="smax-bc-tag partial">Parcial</span>';
      };

      const gseColHtml = (row) => {
        if (!pending.gse?.id) return '<span style="color:var(--sp-text-muted)">—</span>';
        if (row.gseWillChange) return `<span style="color:var(--sp-text-muted)">${Utils.escapeHtml(row.curGseName)}</span> → <span style="color:var(--sp-accent)">${Utils.escapeHtml(pending.gse.name)}</span>`;
        return `<span style="color:var(--sp-text-muted)">${Utils.escapeHtml(row.curGseName)} <em style="font-size:9px;">(igual)</em></span>`;
      };

      const assigneeColHtml = (row) => {
        if (!pending.assignee?.id) return '<span style="color:var(--sp-text-muted)">—</span>';
        if (row.assigneeWillChange) return `<span style="color:var(--sp-text-muted)">${Utils.escapeHtml(row.curAssigneeName)}</span> → <span style="color:var(--sp-accent)">${Utils.escapeHtml(pending.assignee.name)}</span>`;
        return `<span style="color:var(--sp-text-muted)">${Utils.escapeHtml(row.curAssigneeName)} <em style="font-size:9px;">(igual)</em></span>`;
      };

      const overlay = document.createElement('div');
      overlay.id = 'smax-batch-confirm-overlay';
      // Sem código de conclusão a solução NÃO é enviada — não anunciar no resumo.
      const solutionPlain = getSelectedCompletionCode() ? htmlToText(solutionRaw) : '';
      const solutionPreview = solutionPlain.slice(0, 90) + (solutionPlain.length > 90 ? '…' : '');
      overlay.innerHTML = `
        <div id="smax-batch-confirm-box">
          <div id="smax-batch-confirm-header">
            <span style="font-size:14px;font-weight:700;">Confirmar ações em lote</span>
            <button id="smax-bc-cancel-x" style="background:none;border:none;color:var(--sp-text-muted);font-size:18px;cursor:pointer;line-height:1;">✕</button>
          </div>
          <div id="smax-batch-confirm-body">
            <div>
              <div class="smax-bc-section-title">Alterações que serão aplicadas a todos</div>
              <div class="smax-bc-changes">
                ${pending.gse?.id      ? `<span class="smax-bc-change-pill gse">🏢 GSE → ${Utils.escapeHtml(pending.gse.name)}</span>` : ''}
                ${pending.assignee?.id ? `<span class="smax-bc-change-pill assignee">👤 Especialista → ${Utils.escapeHtml(pending.assignee.name)}</span>` : ''}
                ${pending.followers?.length ? `<span class="smax-bc-change-pill assignee">👁️ Seguidor(es) → ${Utils.escapeHtml((pending.followers||[]).map(f=>f.name).join(', '))}</span>` : ''}
                ${solutionPlain   ? `<span class="smax-bc-change-pill solution">📋 Solução: "${Utils.escapeHtml(solutionPreview)}"</span>` : ''}
                ${!pending.gse?.id && !pending.assignee?.id && !pending.followers?.length && !solutionPlain ? '<span style="color:var(--sp-danger);font-size:12px;">Nenhuma alteração definida.</span>' : ''}
              </div>
            </div>
            <div>
              <div class="smax-bc-section-title">${rows.length} chamado(s) selecionado(s) — ${willActCount} será(ão) atualizado(s)${willSkipCount > 0 ? `, ${willSkipCount} ignorado(s)` : ''}</div>
              <table class="smax-bc-ticket-table">
                <thead>
                  <tr>
                    <th>Chamado</th>
                    ${pending.gse?.id      ? '<th>GSE</th>'         : ''}
                    ${pending.assignee?.id ? '<th>Especialista</th>' : ''}
                    ${pending.followers?.length ? '<th>Seguidor</th>'    : ''}
                    ${solutionPlain   ? '<th>Solução</th>'      : ''}
                    <th>Ação</th>
                  </tr>
                </thead>
                <tbody>
                  ${rows.map(r => `
                    <tr style="${!r.willAct ? 'opacity:.45;' : ''}">
                      <td style="font-weight:700;color:var(--sp-accent);">#${Utils.escapeHtml(r.id)}</td>
                      ${pending.gse?.id      ? `<td>${gseColHtml(r)}</td>`      : ''}
                      ${pending.assignee?.id ? `<td>${assigneeColHtml(r)}</td>` : ''}
                      ${pending.followers?.length ? `<td><span style="color:var(--sp-success-text);">✓ ${Utils.escapeHtml((pending.followers||[]).map(f=>f.name).join(', '))}</span></td>` : ''}
                      ${solutionPlain   ? `<td><span style="color:${r.hasSolution ? 'var(--sp-success-text)' : 'var(--sp-text-dim)'};">${r.hasSolution ? '✓' : '—'}</span></td>` : ''}
                      <td>${tagHtml(r)}</td>
                    </tr>`).join('')}
                </tbody>
              </table>
            </div>
          </div>
          <div id="smax-batch-confirm-footer">
            <span id="smax-batch-confirm-summary" style="color:var(--sp-text-muted);font-size:12px;">
              ${willActCount > 0 ? `${willActCount} chamado(s) serão atualizados.` : 'Nenhum chamado será alterado.'}
            </span>
            <div style="display:flex;gap:8px;">
              <button id="smax-bc-cancel-btn" style="padding:7px 18px;border:1px solid var(--sp-border);border-radius:8px;background:transparent;color:var(--sp-text-muted);font-size:13px;cursor:pointer;">Cancelar</button>
              <button id="smax-bc-confirm-btn" ${willActCount === 0 ? 'disabled' : ''}
                style="padding:7px 22px;border:none;border-radius:8px;background:${willActCount > 0 ? 'var(--sp-send)' : 'var(--sp-surface-2)'};color:${willActCount > 0 ? '#fff' : 'var(--sp-text-muted)'};font-size:13px;font-weight:700;cursor:${willActCount > 0 ? 'pointer' : 'default'};">
                Confirmar e Enviar (${willActCount})
              </button>
            </div>
          </div>
        </div>`;

      document.body.appendChild(overlay);
      const close = () => overlay.remove();
      overlay.querySelector('#smax-bc-cancel-x').addEventListener('click', close);
      overlay.querySelector('#smax-bc-cancel-btn').addEventListener('click', close);
      overlay.addEventListener('click', e => { if (e.target === overlay) close(); });
      overlay.querySelector('#smax-bc-confirm-btn').addEventListener('click', () => {
        close();
        onConfirm();
      });
    };

    const commitAll = async () => {
      const targets = selectedTicketIds.size > 0
        ? [...selectedTicketIds]
        : (activeTicketId ? [activeTicketId] : []);
      if (!targets.length) { setStatusMsg('Nenhum chamado selecionado.', '#fca5a5'); return; }

      if (!prefs.enableRealWrites) {
        setStatusMsg('⚠️ Escritas reais desativadas. Ative em Configurações → Geral.', '#facc15');
        return;
      }

      const solutionRaw = getRespSolutionData();
      const completionCode = getSelectedCompletionCode();

      // Chamado único: executa diretamente sem modal de confirmação
      if (targets.length === 1) {
        executeCommitAll(targets, solutionRaw, completionCode);
        return;
      }

      // Múltiplos: mostra confirmação antes de executar
      showBatchConfirm(targets, solutionRaw, () => executeCommitAll(targets, solutionRaw, completionCode));
    };

    const closeAllPickers = () => {
      backdrop?.querySelectorAll('.smax-resp-field-picker').forEach(p => {
        p.style.display = 'none';
        if (p._closeHandler) {
          document.removeEventListener('mousedown', p._closeHandler, true);
          p._closeHandler = null;
        }
      });
    };

    const positionPicker = (picker, anchorBtn) => {
      const rect = anchorBtn.getBoundingClientRect();
      picker.style.position = 'fixed';
      picker.style.display = 'block';
      const pickerH = picker.offsetHeight || 280;
      const spaceBelow = window.innerHeight - rect.bottom - 8;
      if (spaceBelow < pickerH && rect.top > pickerH) {
        picker.style.top = (rect.top - pickerH - 4) + 'px';
      } else {
        picker.style.top = (rect.bottom + 4) + 'px';
      }
      picker.style.left = Math.min(rect.left, window.innerWidth - 388) + 'px';
    };

    const openGsePicker = async () => {
      if (!backdrop || !activeTicketId) return;
      const picker = backdrop.querySelector('#smax-resp-gse-picker');
      const btn = backdrop.querySelector('#smax-resp-gse-btn');
      if (!picker || !btn) return;
      if (picker.style.display !== 'none') { picker.style.display = 'none'; return; }
      closeAllPickers();
      picker.innerHTML = '<div class="smax-resp-field-picker-empty">Carregando grupos...</div>';
      positionPicker(picker, btn);

      const groups = await DataRepository.ensureSupportGroups();
      const pending = getBatchPending();
      const currentGroupId = pending.gse?.id || DataRepository.triageCache.get(activeTicketId)?.assignmentGroupId || '';

      const renderGroups = (filter) => {
        const q = (filter || '').toLowerCase();
        const filtered = q ? groups.filter(g => (g.name || g.id).toLowerCase().includes(q)) : groups;
        if (!filtered.length) {
          picker.querySelector('.smax-resp-field-picker-list').innerHTML =
            '<div class="smax-resp-field-picker-empty">Nenhum grupo encontrado.</div>';
          return;
        }
        picker.querySelector('.smax-resp-field-picker-list').innerHTML = filtered.map(g => {
          const isActive = g.id === currentGroupId;
          return `<div class="smax-resp-field-picker-item${isActive ? ' active' : ''}" data-id="${Utils.escapeHtml(g.id)}" data-name="${Utils.escapeHtml(g.name || g.id)}">
            ${isActive ? '✓ ' : ''}<span>${Utils.escapeHtml(g.name || g.id)}</span>
          </div>`;
        }).join('');
        picker.querySelectorAll('.smax-resp-field-picker-item').forEach(item => {
          item.addEventListener('click', () => {
            const gid = item.dataset.id;
            const gname = item.dataset.name;
            const curPending = getBatchPending();
            const alreadySet = curPending.gse?.id === gid;

            if (alreadySet) {
              // Toggle off — remove GSE pending e encaminhamento
              const chipEl = backdrop.querySelector('#smax-resp-gse-chip-name');
              const chipBtn = backdrop.querySelector('#smax-resp-gse-btn');
              setBatchPending('gse', null);
              setBatchPending('forwarding', null);
              if (chipEl) chipEl.textContent = DataRepository.triageCache.get(activeTicketId)?.assignmentGroupName || '—';
              if (chipBtn) { chipBtn.classList.remove('dirty'); chipBtn.title = 'Alterar GSE (Grupo de Suporte)'; }
              updateSendButton();
              picker.style.display = 'none';
              return;
            }

            // Mostrar painel de confirmação + encaminhamento
            // Remover closeOnOutside enquanto estiver no painel de confirmação — evita fechar ao clicar no editor
            if (picker._closeHandler) {
              document.removeEventListener('mousedown', picker._closeHandler, true);
              picker._closeHandler = null;
            }

            let QUICK_BTNS = [];
            try { QUICK_BTNS = JSON.parse(prefs.forwardingButtonsRaw || '[]'); } catch {}
            if (!QUICK_BTNS.length) QUICK_BTNS = [
              { label: 'STI \u2013 Migra\u00e7\u00e3o', text: 'Encaminhado para STI \u2013 Migra\u00e7\u00e3o.' },
              { label: 'N3',            text: 'Encaminhado para N3.' },
              { label: 'SPI',           text: 'Encaminhado para SPI.' },
              { label: 'Devolu\u00e7\u00e3o SAJ', text: 'Devolvido ao SAJ.' },
            ];
            const quickHtml = QUICK_BTNS.map(b =>
              `<button class="smax-gse-fwd-quick" data-text="${Utils.escapeHtml(b.text)}"
                style="font-size:10px;padding:2px 8px;border-radius:12px;border:1px solid var(--sp-border);background:var(--sp-surface-2);color:var(--sp-text-muted);cursor:pointer;white-space:nowrap;">${Utils.escapeHtml(b.label)}</button>`
            ).join('');

            picker.innerHTML = `
              <div style="padding:8px 12px;font-size:11px;color:var(--sp-text-muted);border-bottom:1px solid var(--sp-border);">GSE selecionada:</div>
              <div style="padding:8px 12px 6px;font-size:12px;color:var(--sp-text);font-weight:600;">${Utils.escapeHtml(gname)}</div>
              <div style="padding:6px 12px 8px;border-top:1px solid var(--sp-border);">
                <label style="display:flex;align-items:center;gap:6px;cursor:pointer;font-size:11px;color:var(--sp-text);user-select:none;">
                  <input type="checkbox" id="smax-gse-fwd-cb" style="cursor:pointer;"> 📤 Com encaminhamento
                </label>
              </div>
              <div id="smax-gse-fwd-area" style="display:none;padding:0 12px 10px;">
                <div style="display:flex;flex-wrap:wrap;gap:4px;margin-bottom:6px;">${quickHtml}</div>
                <div id="smax-gse-fwd-editor" contenteditable="true" spellcheck="false"
                  data-placeholder="Texto de encaminhamento (suporta imagens coladas)..."></div>
              </div>
              <div style="display:flex;gap:6px;padding:8px 12px;border-top:1px solid var(--sp-border);">
                <button id="smax-gse-fwd-back" style="flex:1;padding:5px 0;border-radius:6px;border:1px solid var(--sp-border);background:transparent;color:var(--sp-text-muted);font-size:11px;cursor:pointer;">← Voltar</button>
                <button id="smax-gse-fwd-confirm" style="flex:2;padding:5px 0;border-radius:6px;border:none;background:var(--sp-accent);color:var(--sp-on-accent);font-size:11px;font-weight:600;cursor:pointer;">Confirmar</button>
              </div>`;

            // Checkbox toggle
            const cb = picker.querySelector('#smax-gse-fwd-cb');
            const fwdArea = picker.querySelector('#smax-gse-fwd-area');
            cb.addEventListener('change', () => {
              fwdArea.style.display = cb.checked ? 'block' : 'none';
              if (cb.checked) picker.querySelector('#smax-gse-fwd-editor')?.focus();
            });
            // Paste de imagem no editor de encaminhamento
            addImagePasteHandler(picker.querySelector('#smax-gse-fwd-editor'));

            // Botões rápidos
            picker.querySelectorAll('.smax-gse-fwd-quick').forEach(qbtn => {
              qbtn.addEventListener('click', () => {
                const ta = picker.querySelector('#smax-gse-fwd-editor');
                if (ta) { ta.innerHTML = Utils.escapeHtml(qbtn.dataset.text).replace(/\n/g, '<br>'); ta.focus(); }
              });
            });

            // Voltar — volta para a lista de grupos e re-registra closeOnOutside
            picker.querySelector('#smax-gse-fwd-back').addEventListener('click', () => {
              picker.innerHTML = `<input class="smax-resp-field-picker-search" type="text" placeholder="Buscar grupo..." autocomplete="off"><div class="smax-resp-field-picker-list"></div>`;
              renderGroups('');
              const s = picker.querySelector('.smax-resp-field-picker-search');
              s?.addEventListener('input', () => renderGroups(s.value));
              s?.focus();
              const newHandler = (e) => { if (!picker.contains(e.target) && e.target !== btn) { picker.style.display = 'none'; document.removeEventListener('mousedown', newHandler, true); picker._closeHandler = null; } };
              picker._closeHandler = newHandler;
              setTimeout(() => document.addEventListener('mousedown', newHandler, true), 0);
            });

            // Confirmar
            picker.querySelector('#smax-gse-fwd-confirm').addEventListener('click', () => {
              const chipEl = backdrop.querySelector('#smax-resp-gse-chip-name');
              const chipBtn = backdrop.querySelector('#smax-resp-gse-btn');
              setBatchPending('gse', { id: gid, name: gname });
              if (chipEl) chipEl.textContent = gname;
              const fwdRaw = cb.checked ? (picker.querySelector('#smax-gse-fwd-editor')?.innerHTML || '').trim() : '';
              const fwdText = fwdRaw ? Utils.normalizeContentEditableHtml(fwdRaw) : '';
              setBatchPending('forwarding', fwdText ? { text: fwdText } : null);
              if (chipBtn) {
                chipBtn.classList.add('dirty');
                chipBtn.title = `Alterar GSE → ${gname} (todos selecionados)${fwdText ? ' | 📤 Com encaminhamento' : ''}`;
              }
              // Encaminhamento implica remoção do especialista (chamado vai para outra equipe)
              if (fwdText) {
                setBatchPending('assignee', null);
                const assigneeChipName = backdrop.querySelector('#smax-resp-assignee-chip-name');
                const assigneeChipBtn  = backdrop.querySelector('#smax-resp-assignee-btn');
                const origEntry = DataRepository.triageCache.get(activeTicketId);
                if (assigneeChipName) assigneeChipName.textContent = DataRepository.resolveName(origEntry?.expertAssigneeId || '') || 'Sem especialista';
                if (assigneeChipBtn)  { assigneeChipBtn.classList.remove('dirty'); assigneeChipBtn.title = 'Alterar especialista'; }
              }
              updateSendButton();
              picker.style.display = 'none';
            });
          });
        });
      };

      picker.innerHTML = `
        <input class="smax-resp-field-picker-search" type="text" placeholder="Buscar grupo..." autocomplete="off">
        <div class="smax-resp-field-picker-list"></div>`;
      renderGroups('');
      positionPicker(picker, btn);

      const search = picker.querySelector('.smax-resp-field-picker-search');
      search?.addEventListener('input', Utils.debounce(() => renderGroups(search.value), 120));
      search?.focus();

      const closeOnOutside = (e) => {
        if (!picker.contains(e.target) && e.target !== btn) {
          picker.style.display = 'none';
          document.removeEventListener('mousedown', closeOnOutside, true);
          picker._closeHandler = null;
        }
      };
      if (picker._closeHandler) document.removeEventListener('mousedown', picker._closeHandler, true);
      picker._closeHandler = closeOnOutside;
      setTimeout(() => document.addEventListener('mousedown', closeOnOutside, true), 0);
    };

    const openAssigneePicker = async () => {
      if (!backdrop || !activeTicketId) return;
      const picker = backdrop.querySelector('#smax-resp-assignee-picker');
      const btn = backdrop.querySelector('#smax-resp-assignee-btn');
      if (!picker || !btn) return;
      if (picker.style.display !== 'none') { picker.style.display = 'none'; return; }
      closeAllPickers();
      picker.innerHTML = '<div class="smax-resp-field-picker-empty">Carregando pessoas...</div>';
      positionPicker(picker, btn);

      await DataRepository.ensurePeopleLoaded();
      const pending = getBatchPending();
      const currentAssigneeId = pending.assignee?.id || DataRepository.triageCache.get(activeTicketId)?.expertAssigneeId || '';
      const people = Array.from(DataRepository.peopleCache.values()).sort((a, b) =>
        (a.name || '').localeCompare(b.name || '', 'pt'));

      const renderPeople = (filter) => {
        const q = (filter || '').toLowerCase();
        const filtered = q ? people.filter(p => (p.name || p.fullName || '').toLowerCase().includes(q)) : people.slice(0, 80);
        if (!filtered.length) {
          picker.querySelector('.smax-resp-field-picker-list').innerHTML =
            '<div class="smax-resp-field-picker-empty">Nenhuma pessoa encontrada.</div>';
          return;
        }
        picker.querySelector('.smax-resp-field-picker-list').innerHTML = filtered.map(p => {
          const isActive = p.id === currentAssigneeId;
          const label = p.name || p.fullName || p.id;
          return `<div class="smax-resp-field-picker-item${isActive ? ' active' : ''}" data-id="${Utils.escapeHtml(p.id)}" data-name="${Utils.escapeHtml(label)}">
            ${isActive ? '✓ ' : ''}<span>${Utils.escapeHtml(label)}</span>
          </div>`;
        }).join('');
        picker.querySelectorAll('.smax-resp-field-picker-item').forEach(item => {
          item.addEventListener('click', () => {
            const pid = item.dataset.id;
            const pname = item.dataset.name;
            const chipEl = backdrop.querySelector('#smax-resp-assignee-chip-name');
            const chipBtn = backdrop.querySelector('#smax-resp-assignee-btn');
            const curPending = getBatchPending();
            const alreadySet = curPending.assignee?.id === pid;
            setBatchPending('assignee', alreadySet ? null : { id: pid, name: pname });
            const isDirty = !alreadySet;
            const origEntry = DataRepository.triageCache.get(activeTicketId);
            if (chipEl) chipEl.textContent = isDirty ? pname : (DataRepository.resolveName(origEntry?.expertAssigneeId || '') || 'Sem especialista');
            if (chipBtn) {
              chipBtn.classList.toggle('dirty', isDirty);
              chipBtn.title = isDirty ? `Alterar especialista → ${pname} (todos selecionados)` : 'Alterar especialista';
            }
            updateSendButton();
            picker.style.display = 'none';
          });
        });
      };

      picker.innerHTML = `
        <input class="smax-resp-field-picker-search" type="text" placeholder="Buscar especialista..." autocomplete="off">
        <div class="smax-resp-field-picker-list"></div>`;
      renderPeople('');
      positionPicker(picker, btn);

      const search = picker.querySelector('.smax-resp-field-picker-search');
      search?.addEventListener('input', Utils.debounce(() => renderPeople(search.value), 120));
      search?.focus();

      const closeOnOutside = (e) => {
        if (!picker.contains(e.target) && e.target !== btn) {
          picker.style.display = 'none';
          document.removeEventListener('mousedown', closeOnOutside, true);
          picker._closeHandler = null;
        }
      };
      if (picker._closeHandler) document.removeEventListener('mousedown', picker._closeHandler, true);
      picker._closeHandler = closeOnOutside;
      setTimeout(() => document.addEventListener('mousedown', closeOnOutside, true), 0);
    };

    // Statuses oferecidos no picker (os mais usados no dia a dia)
    const CHANGEABLE_STATUSES = [
      'RequestStatusActive',
      'RequestStatusInProgress',
      'RequestStatusPending',
      'RequestStatusPendingCustomer',
      'RequestStatusPendingApproval',
      'RequestStatusPendingVendor',
      'RequestStatusPendingExternalServiceDesk',
      'RequestStatusPendingSpecialOperation',
      'RequestStatusPendingParent',
      'RequestStatusPendingChange',
      'RequestStatusSuspended',
      'RequestStatusClassify',
      'RequestStatusReady',
      'RequestStatusAccepted',
      'RequestStatusReject',
      'RequestStatusAbandon',
    ];

    const openStatusPicker = () => {
      if (!backdrop || !activeTicketId) return;
      const picker = backdrop.querySelector('#smax-resp-status-picker');
      const btn = backdrop.querySelector('#smax-resp-status-btn');
      if (!picker || !btn) return;
      if (picker.style.display !== 'none') { picker.style.display = 'none'; return; }
      closeAllPickers();

      const tid = activeTicketId;
      const cache = DataRepository.triageCache.get(tid);
      const pendSt = pendingStatusByTicket[tid];
      const ownStatus = cache?.status || '';

      const cancelHtml = pendSt
        ? `<div class="smax-resp-field-picker-item" data-key="__clear__" style="color:var(--sp-danger);border-bottom:1px solid var(--sp-border);">× Cancelar alteração de status</div>`
        : '';

      picker.innerHTML = cancelHtml + CHANGEABLE_STATUSES.map(key => {
        const label = REQUEST_STATUS_LABELS[key] || key.replace('RequestStatus', '');
        const isPending  = pendSt?.key === key;
        const isOwn      = !pendSt && key === ownStatus;
        const cls = (isPending || isOwn) ? ' status-current' : '';
        return `<div class="smax-resp-field-picker-item${cls}" data-key="${Utils.escapeHtml(key)}">
          ${(isPending || isOwn) ? '✓ ' : ''}<span>${Utils.escapeHtml(label)}</span>
        </div>`;
      }).join('');

      positionPicker(picker, btn);

      const updateChip = (key, label) => {
        const chipName = backdrop.querySelector('#smax-resp-status-chip-name');
        const chipBtn2 = backdrop.querySelector('#smax-resp-status-btn');
        if (chipName) chipName.textContent = label;
        if (chipBtn2) {
          chipBtn2.classList.toggle('dirty', !!key);
          chipBtn2.title = key ? `Alterar status (pendente: ${label})` : 'Alterar status do chamado';
        }
        updateSendButton();
      };

      picker.querySelectorAll('.smax-resp-field-picker-item').forEach(item => {
        item.addEventListener('click', () => {
          const key = item.dataset.key;
          if (picker._closeHandler) { document.removeEventListener('mousedown', picker._closeHandler, true); picker._closeHandler = null; }
          picker.style.display = 'none';

          if (key === '__clear__') {
            delete pendingStatusByTicket[tid];
            updateChip('', REQUEST_STATUS_LABELS[ownStatus] || ownStatus || '—');
            return;
          }
          // Clicar no status já pendente ou no status atual sem pending → limpar
          if ((pendSt?.key === key) || (!pendSt && key === ownStatus)) {
            delete pendingStatusByTicket[tid];
            updateChip('', REQUEST_STATUS_LABELS[ownStatus] || ownStatus || '—');
            return;
          }
          const label = REQUEST_STATUS_LABELS[key] || key.replace('RequestStatus', '');
          pendingStatusByTicket[tid] = { key, label };
          updateChip(key, label);
        });
      });

      const closeOnOutside = (e) => {
        if (!picker.contains(e.target) && e.target !== btn) {
          picker.style.display = 'none';
          document.removeEventListener('mousedown', closeOnOutside, true);
          picker._closeHandler = null;
        }
      };
      if (picker._closeHandler) document.removeEventListener('mousedown', picker._closeHandler, true);
      picker._closeHandler = closeOnOutside;
      setTimeout(() => document.addEventListener('mousedown', closeOnOutside, true), 0);
    };

    const openStatusSCCDPicker = () => {
      if (!backdrop || !activeTicketId) return;
      const picker = backdrop.querySelector('#smax-resp-statussccd-picker');
      const btn = backdrop.querySelector('#smax-resp-statussccd-btn');
      if (!picker || !btn) return;
      if (picker.style.display !== 'none') { picker.style.display = 'none'; return; }
      closeAllPickers();

      const tid = activeTicketId;
      const cache = DataRepository.triageCache.get(tid);
      const pendSCCD = pendingStatusSCCDByTicket[tid];
      const ownSCCD = cache?.statusSCCD || '';

      const cancelHtml = pendSCCD
        ? `<div class="smax-resp-field-picker-item" data-key="__clear__" style="color:var(--sp-danger);border-bottom:1px solid var(--sp-border);padding-bottom:8px;margin-bottom:4px;">× Cancelar alteração de status operacional</div>`
        : '';

      picker.innerHTML = cancelHtml + Object.entries(STATUS_SCCD_LABELS).map(([key, label]) => {
        const isPending = pendSCCD?.key === key;
        const isOwn = !pendSCCD && key === ownSCCD;
        return `<div class="smax-resp-field-picker-item${(isPending || isOwn) ? ' active' : ''}" data-key="${key}">
          ${label}${(isPending || isOwn) ? ' <span style="font-size:10px;opacity:.6;">✓</span>' : ''}
        </div>`;
      }).join('');

      positionPicker(picker, btn);

      const updateChip = (key, label) => {
        const chipName = backdrop.querySelector('#smax-resp-statussccd-chip-name');
        const chipBtn2 = backdrop.querySelector('#smax-resp-statussccd-btn');
        if (chipName) chipName.textContent = label;
        if (chipBtn2) {
          chipBtn2.classList.toggle('dirty', !!key);
          chipBtn2.title = key ? `Alterar status operacional (pendente: ${label})` : 'Alterar status operacional';
        }
        updateSendButton();
      };

      picker.querySelectorAll('.smax-resp-field-picker-item').forEach(item => {
        item.addEventListener('click', () => {
          const key = item.dataset.key;
          if (picker._closeHandler) { document.removeEventListener('mousedown', picker._closeHandler, true); picker._closeHandler = null; }
          picker.style.display = 'none';

          if (key === '__clear__') {
            delete pendingStatusSCCDByTicket[tid];
            updateChip('', STATUS_SCCD_LABELS[ownSCCD] || ownSCCD || '—');
            return;
          }
          if ((pendSCCD?.key === key) || (!pendSCCD && key === ownSCCD)) {
            delete pendingStatusSCCDByTicket[tid];
            updateChip('', STATUS_SCCD_LABELS[ownSCCD] || ownSCCD || '—');
            return;
          }
          const label = STATUS_SCCD_LABELS[key] || key;
          pendingStatusSCCDByTicket[tid] = { key, label };
          updateChip(key, label);
        });
      });

      const closeOnOutside = (e) => {
        if (!picker.contains(e.target) && e.target !== btn) {
          picker.style.display = 'none';
          document.removeEventListener('mousedown', closeOnOutside, true);
          picker._closeHandler = null;
        }
      };
      if (picker._closeHandler) document.removeEventListener('mousedown', picker._closeHandler, true);
      picker._closeHandler = closeOnOutside;
      setTimeout(() => document.addEventListener('mousedown', closeOnOutside, true), 0);
    };

    // ── Follower (Seguidor) — buscar existentes ─────────────────────
    const fetchExistingFollowers = async (ticketId) => {
      if (!ticketId) return [];
      try {
        const res = await ApiClient.ems.collection('Person', {
          filter: `(FollowedByUsers[Id = '${ticketId}'])`,
          layout: 'Id,Name',
          size: 200
        });
        const entities = res?.entities || [];
        return entities.map(e => {
          const props = e?.properties || e || {};
          return {
            id: String(props.Id || ''),
            name: props.Name || String(props.Id || '')
          };
        }).filter(f => f.id);
      } catch (err) {
        console.warn('[SMAX] fetchExistingFollowers falhou:', err.message);
        return [];
      }
    };

    const updateFollowerChip = (ticketId) => {
      const chipEl = backdrop?.querySelector('#smax-resp-follower-chip-name');
      const chipBtn = backdrop?.querySelector('#smax-resp-follower-btn');
      if (!chipEl || !chipBtn) return;
      const pending = getBatchPending();
      const pendingAdd = pending.followers || [];
      const existing = existingFollowersMap.get(ticketId) || [];
      const total = existing.length;
      const hasPending = pendingAdd.length > 0;
      if (total > 0) {
        chipEl.textContent = `${total} seguidor${total > 1 ? 'es' : ''}`;
        chipBtn.title = `Seguidores: ${existing.map(f => f.name).join(', ')}${hasPending ? `\n+ Adicionar: ${pendingAdd.map(f => f.name).join(', ')}` : ''}`;
      } else {
        chipEl.textContent = 'Seguidor';
        chipBtn.title = hasPending ? `Adicionar: ${pendingAdd.map(f => f.name).join(', ')}` : 'Adicionar seguidor';
      }
      chipBtn.classList.toggle('dirty', hasPending);
      updateSelfFollowBtn();
    };

    // Sincroniza o estado visual do botão "Seguir" com batchPending.followers
    const updateSelfFollowBtn = () => {
      const btn = backdrop?.querySelector('#smax-resp-selffollow-btn');
      if (!btn || !prefs.myPersonId) return;
      const pending = getBatchPending();
      const myId = String(prefs.myPersonId);
      const isActive = (pending.followers || []).some(f => String(f.id) === myId);
      btn.classList.toggle('dirty', isActive);
    };

    // ── Follower (Seguidor) picker ─────────────────────────────────
    const openFollowerPicker = async () => {
      if (!backdrop || !activeTicketId) return;
      const picker = backdrop.querySelector('#smax-resp-follower-picker');
      const btn = backdrop.querySelector('#smax-resp-follower-btn');
      if (!picker || !btn) return;
      if (picker.style.display !== 'none') { picker.style.display = 'none'; return; }
      closeAllPickers();
      picker.innerHTML = '<div class="smax-resp-field-picker-empty">Carregando...</div>';
      positionPicker(picker, btn);

      await DataRepository.ensurePeopleLoaded();
      // Buscar seguidores existentes (force refresh ao abrir)
      existingFollowersMap.set(activeTicketId, await fetchExistingFollowers(activeTicketId));
      const existingList = existingFollowersMap.get(activeTicketId) || [];
      const existingIds = new Set(existingList.map(f => f.id));
      const ticketIdForPicker = activeTicketId;

      const pending = getBatchPending();
      const selectedFollowers = new Map((pending.followers || []).map(f => [f.id, f.name]));
      const people = Array.from(DataRepository.peopleCache.values()).sort((a, b) =>
        (a.name || '').localeCompare(b.name || '', 'pt'));

      const updateChipLocal = () => {
        const arr = Array.from(selectedFollowers.entries()).map(([id, name]) => ({ id, name }));
        setBatchPending('followers', arr.length ? arr : null);
        updateFollowerChip(ticketIdForPicker);
        updateSendButton();
      };

      const renderList = (filter) => {
        const q = (filter || '').toLowerCase();
        const listEl = picker.querySelector('.smax-resp-field-picker-list');
        if (!listEl) return;

        // 1) Seguidores existentes (sempre no topo, independente do filtro de busca)
        const existingHtml = existingList
          .filter(f => !q || f.name.toLowerCase().includes(q))
          .map(f => `<div class="smax-resp-field-picker-item" data-id="${Utils.escapeHtml(f.id)}" data-name="${Utils.escapeHtml(f.name)}" data-existing="1" style="cursor:pointer;background:var(--sp-success-bg);border-left:3px solid var(--sp-success);">
            <span style="display:inline-block;width:18px;text-align:center;color:var(--sp-success);">●</span>
            <span style="font-weight:600;color:var(--sp-success-text);">${Utils.escapeHtml(f.name)}</span>
            <span style="margin-left:auto;font-size:10px;color:var(--sp-danger);cursor:pointer;" title="Remover seguidor">✕</span>
          </div>`).join('');

        // 2) Pessoas disponíveis (não existentes)
        const available = q
          ? people.filter(p => !existingIds.has(p.id) && (p.name || '').toLowerCase().includes(q))
          : people.filter(p => !existingIds.has(p.id)).slice(0, 80);
        const availableHtml = available.map(p => {
          const isSelected = selectedFollowers.has(p.id);
          const label = p.name || p.id;
          return `<div class="smax-resp-field-picker-item${isSelected ? ' active' : ''}" data-id="${Utils.escapeHtml(p.id)}" data-name="${Utils.escapeHtml(label)}" style="cursor:pointer;">
            <span style="display:inline-block;width:18px;text-align:center;">${isSelected ? '✓' : ''}</span><span>${Utils.escapeHtml(label)}</span>
          </div>`;
        }).join('');

        // Separador entre existentes e disponíveis
        const sepHtml = existingHtml && availableHtml
          ? '<div style="border-top:1px solid var(--sp-border);margin:4px 0;font-size:10px;color:var(--sp-text-muted);padding:4px 8px;">Adicionar novo:</div>'
          : '';

        listEl.innerHTML = existingHtml + sepHtml + availableHtml
          || '<div class="smax-resp-field-picker-empty">Nenhuma pessoa encontrada.</div>';

        // Bind: remover seguidor existente
        listEl.querySelectorAll('[data-existing="1"]').forEach(item => {
          item.addEventListener('click', async () => {
            const pid = item.dataset.id;
            const pname = item.dataset.name;
            if (!confirm(`Remover "${pname}" como seguidor deste chamado?`)) return;
            item.style.opacity = '.3';
            item.style.pointerEvents = 'none';
            await Api.postRemoveFollower(ticketIdForPicker, pid);
            // Atualizar lista de existentes
            const updated = (existingFollowersMap.get(ticketIdForPicker) || []).filter(f => f.id !== pid);
            existingFollowersMap.set(ticketIdForPicker, updated);
            existingList.length = 0;
            existingList.push(...updated);
            existingIds.delete(pid);
            updateFollowerChip(ticketIdForPicker);
            renderList(picker.querySelector('.smax-resp-field-picker-search')?.value || '');
          });
        });

        // Bind: selecionar novo seguidor
        listEl.querySelectorAll('.smax-resp-field-picker-item:not([data-existing])').forEach(item => {
          item.addEventListener('click', () => {
            const pid = item.dataset.id;
            const pname = item.dataset.name;
            if (selectedFollowers.has(pid)) {
              selectedFollowers.delete(pid);
            } else {
              selectedFollowers.set(pid, pname);
            }
            updateChipLocal();
            renderList(picker.querySelector('.smax-resp-field-picker-search')?.value || '');
          });
        });
      };

      const existingCount = existingList.length;
      const headerHtml = `<div style="display:flex;gap:6px;padding:4px 6px 6px;border-bottom:1px solid var(--sp-border);margin-bottom:4px;align-items:center;">
        ${existingCount ? `<span style="font-size:10px;color:var(--sp-text-muted);">👁️ ${existingCount} atual</span>` : ''}
        <span style="flex:1;"></span>
        <button class="smax-fp-clear-btn" style="padding:4px 8px;border:1px solid var(--sp-danger-border);background:transparent;color:var(--sp-danger);border-radius:5px;cursor:pointer;font-size:11px;">× Limpar</button>
        <button class="smax-fp-confirm-btn" style="padding:4px 8px;border:none;background:var(--sp-send);color:#fff;border-radius:5px;cursor:pointer;font-size:11px;font-weight:600;">✓ OK</button>
      </div>`;

      picker.innerHTML = headerHtml + `
        <input class="smax-resp-field-picker-search" type="text" placeholder="Buscar pessoa..." autocomplete="off">
        <div class="smax-resp-field-picker-list"></div>`;

      picker.querySelector('.smax-fp-clear-btn')?.addEventListener('click', () => {
        selectedFollowers.clear();
        updateChipLocal();
        picker.style.display = 'none';
      });
      picker.querySelector('.smax-fp-confirm-btn')?.addEventListener('click', () => {
        picker.style.display = 'none';
      });

      renderList('');
      positionPicker(picker, btn);

      const search = picker.querySelector('.smax-resp-field-picker-search');
      search?.addEventListener('input', Utils.debounce(() => renderList(search.value), 120));
      search?.focus();

      const closeOnOutside = (e) => {
        if (!picker.contains(e.target) && e.target !== btn) {
          picker.style.display = 'none';
          document.removeEventListener('mousedown', closeOnOutside, true);
          picker._closeHandler = null;
        }
      };
      if (picker._closeHandler) document.removeEventListener('mousedown', picker._closeHandler, true);
      picker._closeHandler = closeOnOutside;
      setTimeout(() => document.addEventListener('mousedown', closeOnOutside, true), 0);
    };

    // ── Signature picker ──
    const openSignaturePicker = () => {
      if (!backdrop) return;
      const picker = backdrop.querySelector('#smax-resp-signature-picker');
      const btn = backdrop.querySelector('#smax-resp-sig-btn');
      if (!picker || !btn) return;
      if (picker.style.display !== 'none') { picker.style.display = 'none'; return; }
      closeAllPickers();

      const sigs = SignatureManager.buildSignatureList();
      if (!sigs.length) {
        picker.innerHTML = '<div style="padding:10px 14px;font-size:11px;color:var(--sp-text-muted);">Nenhuma assinatura configurada.<br>Vá em ⚙ Configurações → ✒️ Assinaturas.</div>';
        positionPicker(picker, btn);
        const closeOnOutside = (e) => {
          if (!picker.contains(e.target) && e.target !== btn) {
            picker.style.display = 'none';
            document.removeEventListener('mousedown', closeOnOutside, true);
            picker._closeHandler = null;
          }
        };
        if (picker._closeHandler) document.removeEventListener('mousedown', picker._closeHandler, true);
        picker._closeHandler = closeOnOutside;
        setTimeout(() => document.addEventListener('mousedown', closeOnOutside, true), 0);
        return;
      }

      picker.innerHTML = sigs.map((s, i) => {
        const icon = s.source === 'team' ? '👥' : '👤';
        return `<div class="smax-resp-field-picker-item" data-sig-idx="${i}" style="padding:6px 12px;cursor:pointer;font-size:12px;">
          ${icon} <span>${Utils.escapeHtml(s.label)}</span>
        </div>`;
      }).join('');

      picker.querySelectorAll('.smax-resp-field-picker-item').forEach(item => {
        item.addEventListener('click', () => {
          const idx = parseInt(item.dataset.sigIdx, 10);
          const sig = sigs[idx];
          if (sig) {
            const editor = backdrop.querySelector('#smax-resp-solution-editor');
            if (editor) SignatureManager.appendToContenteditable(editor, sig.html);
            updateSendButton();
          }
          picker.style.display = 'none';
        });
      });

      positionPicker(picker, btn);
      const closeOnOutside = (e) => {
        if (!picker.contains(e.target) && e.target !== btn) {
          picker.style.display = 'none';
          document.removeEventListener('mousedown', closeOnOutside, true);
          picker._closeHandler = null;
        }
      };
      if (picker._closeHandler) document.removeEventListener('mousedown', picker._closeHandler, true);
      picker._closeHandler = closeOnOutside;
      setTimeout(() => document.addEventListener('mousedown', closeOnOutside, true), 0);
    };

    // Renderiza (ou re-renderiza) as pills de equipe — chamado no open() para garantir
    // que as equipes do SharedConfig (carregado assincronamente) já estejam disponíveis
    const renderTeamPills = () => {
      if (!backdrop) return;
      const teamFilterEl = backdrop.querySelector('#smax-resp-team-filters');
      if (!teamFilterEl) return;
      const teams = TeamsConfig.getTeams();
      // Pré-seleciona todas as equipes na primeira abertura
      if (selectedTeamIds.size === 0) teams.forEach(t => selectedTeamIds.add(t.id));
      if (teams.length) {
        teamFilterEl.innerHTML = teams.map(t => {
          const active = selectedTeamIds.has(t.id);
          const hasGSE = (t.gseRules && t.gseRules.some(r => r.id)) || (t.gseIds && t.gseIds.length > 0);
          const srcHint = hasGSE ? '🔵' : '🟡';
          const srcTitle = hasGSE ? 'Busca por GSE na API' : 'Busca via fila local (sem GSE IDs configurados)';
          const ps = getPillStyle('team', active);
          return `<button class="smax-resp-team-pill" data-team-id="${Utils.escapeHtml(t.id)}"
            title="${Utils.escapeHtml(srcTitle)}"
            style="display:flex;align-items:center;gap:6px;width:100%;padding:5px 8px;border-radius:6px;border:${ps.border};background:${ps.bg};color:${ps.color};font-size:11px;cursor:pointer;text-align:left;transition:all .15s;">
            <span style="width:8px;height:8px;border-radius:50%;background:${ps.dotBg};border:${ps.dotBorder};flex-shrink:0;"></span>
            <span style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${Utils.escapeHtml(t.name || t.id)}</span>
            <span style="font-size:9px;opacity:.7;">${srcHint}</span>
          </button>`;
        }).join('');
        teamFilterEl.querySelectorAll('.smax-resp-team-pill').forEach(pill => {
          pill.addEventListener('click', () => {
            const id = pill.dataset.teamId;
            if (selectedTeamIds.has(id)) selectedTeamIds.delete(id);
            else selectedTeamIds.add(id);
            const active = selectedTeamIds.has(id);
            const ps = getPillStyle('team', active);
            pill.style.border = ps.border; pill.style.background = ps.bg; pill.style.color = ps.color;
            const dot = pill.querySelector('span');
            if (dot) { dot.style.background = ps.dotBg; dot.style.border = ps.dotBorder; }
          });
        });
      } else {
        teamFilterEl.innerHTML = '<div style="font-size:11px;color:var(--sp-text-muted);">Nenhuma equipe configurada.</div>';
      }
    };

    const open = () => {
      if (!backdrop) return;
      DataRepository.ensurePeopleLoaded();
      const settingsBtn = document.getElementById('smax-settings-btn');
      if (settingsBtn) settingsBtn.style.display = 'none';
      backdrop.style.display = 'flex';
      if (prefs.myPersonId && !selectedPersonId) {
        selectedPersonId = prefs.myPersonId;
        selectedPersonName = prefs.myPersonName || prefs.myPersonId;
        const displayEl = backdrop.querySelector('#smax-resp-person-display');
        if (displayEl) displayEl.textContent = selectedPersonName;
      }
      // Re-renderiza pills de equipe toda vez que o HUD abre — SharedConfig pode ter
      // carregado após o init() inicial e as equipes estariam ausentes
      renderTeamPills();
      // Sempre exibe o painel de filtros para o usuário poder selecionar equipes
      const criteriaEl = backdrop.querySelector('#smax-resp-filter-criteria');
      const toggleBtn  = backdrop.querySelector('#smax-resp-toggle-criteria');
      if (criteriaEl && criteriaEl.classList.contains('collapsed')) {
        criteriaEl.classList.remove('collapsed');
        if (toggleBtn) { toggleBtn.textContent = '▲'; toggleBtn.title = 'Ocultar critérios'; }
      }
    };

    const init = () => {
      if (backdrop) return;

      backdrop = document.createElement('div');
      backdrop.id = 'smax-resp-hud-backdrop';
      backdrop.innerHTML = `
        <div id="smax-resp-hud">
          <!-- Left: filter + ticket list -->
          <div id="smax-resp-hud-list">
            <div id="smax-resp-filter-panel">
              <div id="smax-resp-filter-header">
                <span style="font-size:10px;font-weight:600;color:var(--sp-text-muted);text-transform:uppercase;letter-spacing:.07em;">Filtros</span>
                <div style="display:flex;align-items:center;gap:5px;margin-left:auto;">
                  <button id="smax-resp-clear-filters" title="Limpar filtros ativos" style="display:none;padding:3px 7px;border:1px solid var(--sp-danger-border);border-radius:5px;background:var(--sp-danger-bg);color:var(--sp-danger);font-size:10px;cursor:pointer;white-space:nowrap;">✕ Limpar</button>
                  <button id="smax-resp-fetch-btn" style="padding:5px 10px;border:none;border-radius:6px;background:var(--sp-accent);color:var(--sp-on-accent);font-size:11px;font-weight:600;cursor:pointer;white-space:nowrap;">↺ Carregar</button>
                  <button id="smax-resp-toggle-criteria" title="Mostrar/ocultar critérios" style="padding:4px 7px;border:1px solid var(--sp-border);border-radius:5px;background:transparent;color:var(--sp-text-muted);font-size:11px;cursor:pointer;line-height:1;">▲</button>
                </div>
              </div>
              <div id="smax-resp-preset-bar" style="padding:5px 12px 6px;border-bottom:1px solid var(--sp-border);display:flex;align-items:center;gap:6px;flex-wrap:wrap;background:var(--sp-surface-2);">
                <span style="font-size:9px;font-weight:700;color:var(--sp-text-dim);text-transform:uppercase;letter-spacing:.07em;flex-shrink:0;">Presets</span>
                <div id="smax-resp-preset-pills" style="display:flex;flex-wrap:wrap;gap:4px;flex:1;align-items:center;min-height:20px;"></div>
                <button id="smax-resp-preset-save" title="Salvar filtro atual como preset" style="flex-shrink:0;padding:3px 8px;border:1px solid var(--sp-staged);border-radius:6px;background:var(--sp-staged-bg);color:var(--sp-success);font-size:10px;cursor:pointer;white-space:nowrap;">💾 Salvar</button>
              </div>
              <div id="smax-resp-filter-criteria">
                <div style="font-size:10px;font-weight:600;color:var(--sp-text-muted);text-transform:uppercase;letter-spacing:.07em;margin-bottom:6px;">Equipes</div>
                <div id="smax-resp-team-filters" style="display:flex;flex-direction:column;gap:3px;margin-bottom:10px;"></div>
                <div id="smax-resp-req-status-section" style="display:none;">
                  <div style="font-size:10px;font-weight:600;color:var(--sp-text-muted);text-transform:uppercase;letter-spacing:.07em;margin-bottom:6px;">Status</div>
                  <div id="smax-resp-req-status-filters" style="display:flex;flex-direction:column;gap:3px;margin-bottom:10px;"></div>
                </div>
                <div id="smax-resp-status-section" style="display:none;">
                  <div style="font-size:10px;font-weight:600;color:var(--sp-text-muted);text-transform:uppercase;letter-spacing:.07em;margin-bottom:6px;">Status Operacional</div>
                  <div id="smax-resp-status-filters" style="display:flex;flex-direction:column;gap:3px;margin-bottom:10px;"></div>
                </div>
                <div id="smax-resp-assignee-section" style="display:none;">
                  <div style="font-size:10px;font-weight:600;color:var(--sp-text-muted);text-transform:uppercase;letter-spacing:.07em;margin-bottom:6px;">Designado</div>
                  <div id="smax-resp-assignee-filters" style="display:flex;flex-direction:column;gap:3px;margin-bottom:10px;"></div>
                </div>
                <div id="smax-resp-search-info" style="display:none;padding:8px;background:var(--sp-surface-2);border-radius:6px;border:1px solid var(--sp-border);"></div>
              </div>
            </div>
            <div id="smax-resp-count-bar" style="padding:5px 10px;display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid var(--sp-border);background:var(--sp-surface);">
              <span id="smax-resp-ticket-count" style="font-size:12px;font-weight:700;color:var(--sp-accent);"></span>
              <span id="smax-resp-status-msg" style="font-size:10px;"></span>
              <div id="smax-resp-select-all-btn" style="display:flex;align-items:center;gap:5px;cursor:pointer;font-size:11px;color:var(--sp-text-muted);padding:2px 6px;border-radius:4px;border:1px solid var(--sp-border);transition:background .12s;" title="Selecionar/desmarcar todos">
                <span id="smax-resp-select-all-icon" style="font-size:13px;">☐</span> Todos
              </div>
            </div>
            <div id="smax-resp-num-search-bar" style="padding:5px 8px;border-bottom:1px solid var(--sp-border);background:var(--sp-surface);">
              <div style="display:flex;gap:5px;">
                <input type="text" id="smax-resp-num-search-input" placeholder="🔍 Buscar por número..." inputmode="numeric" autocomplete="off"
                  style="flex:1;background:var(--sp-input-bg);border:1px solid var(--sp-border);border-radius:5px;padding:4px 8px;color:var(--sp-input-text);font-size:11px;outline:none;min-width:0;">
                <button id="smax-resp-num-search-btn" type="button" style="padding:4px 10px;border:none;border-radius:5px;background:var(--sp-accent);color:var(--sp-on-accent);font-size:11px;cursor:pointer;white-space:nowrap;">→</button>
              </div>
            </div>
            <div id="smax-resp-text-filter-bar" style="padding:4px 8px;border-bottom:1px solid var(--sp-border);background:var(--sp-surface);">
              <div style="position:relative;">
                <input type="text" id="smax-resp-text-filter" placeholder="Filtrar lista (desc, solicitante, local)..." autocomplete="off"
                  style="width:100%;box-sizing:border-box;background:var(--sp-input-bg);border:1px solid var(--sp-border);border-radius:5px;padding:4px 24px 4px 8px;color:var(--sp-input-text);font-size:11px;outline:none;">
                <button id="smax-resp-text-filter-clear" type="button"
                  style="display:none;position:absolute;right:4px;top:50%;transform:translateY(-50%);background:none;border:none;color:var(--sp-text-muted);cursor:pointer;font-size:13px;line-height:1;padding:0 2px;" title="Limpar filtro">✕</button>
              </div>
            </div>
            <div id="smax-resp-sort-bar" style="padding:3px 8px;border-bottom:1px solid var(--sp-border);background:var(--sp-surface);display:flex;align-items:center;gap:4px;flex-wrap:wrap;">
              <span style="font-size:9px;color:var(--sp-text-dim);text-transform:uppercase;letter-spacing:.06em;flex-shrink:0;">Ord.</span>
              <button class="smax-sort-btn active" data-field="id">ID</button>
              <button class="smax-sort-btn" data-field="createTime">Data</button>
              <button class="smax-sort-btn" data-field="status">Status</button>
              <button class="smax-sort-btn" data-field="assignee">Espec.</button>
              <button id="smax-sort-dir-btn" type="button" style="margin-left:auto;background:none;border:none;color:var(--sp-text-muted);font-size:12px;cursor:pointer;padding:0 2px;line-height:1;" title="Inverter ordem">↓</button>
            </div>
            <div id="smax-resp-ticket-list" style="flex:1;overflow-y:auto;"></div>
            <div id="smax-resp-batch-bar" style="display:none;padding:6px 10px;border-top:1px solid var(--sp-border);align-items:center;background:var(--sp-primary-bg);">
              <span id="smax-resp-batch-count" style="font-size:11px;color:var(--sp-accent);"></span>
            </div>
          </div>

          <!-- Right: detail -->
          <div id="smax-resp-hud-main">
            <div id="smax-resp-hud-header">
              <div style="display:flex;align-items:center;gap:10px;flex:1;min-width:0;overflow:hidden;">
                <a id="smax-resp-ticket-id-link" href="#" target="_blank" style="font-size:16px;font-weight:700;color:var(--sp-header-fg);text-decoration:none;white-space:nowrap;letter-spacing:.01em;">—</a>
                <span id="smax-resp-detail-global-badge" style="display:none;flex-shrink:0;"></span>
                <span id="smax-resp-vip-badge" style="display:none;padding:2px 7px;border-radius:999px;background:#facc15;color:#854d0e;font-size:10px;font-weight:700;flex-shrink:0;">VIP</span>
                <a id="smax-resp-opener" href="javascript:void(0)" title="Clique para ver dados do solicitante" style="font-size:13px;color:var(--sp-header-fg);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;flex-shrink:1;min-width:0;max-width:280px;text-decoration:none;cursor:pointer;border-bottom:1px dashed rgba(255,255,255,.4);"></a>
                <span id="smax-resp-requester-title" style="display:none;font-size:13px;color:var(--sp-header-sub);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;flex-shrink:1;min-width:0;max-width:240px;font-style:italic;"></span>
                <span id="smax-resp-location-label" style="display:none;font-size:13px;color:var(--sp-header-fg);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;flex:1;min-width:0;cursor:pointer;" title="Clique para ver nome completo"></span>
                <span id="smax-resp-process-label" style="display:none;font-size:12px;color:var(--sp-header-fg);font-family:monospace;font-weight:600;white-space:nowrap;flex-shrink:0;opacity:.92;"></span>
                <span id="smax-resp-created-label" style="display:none;font-size:12px;color:var(--sp-header-sub);white-space:nowrap;flex-shrink:0;margin-left:auto;"></span>
              </div>
              <div style="display:flex;align-items:center;gap:6px;flex-shrink:0;">
                <input type="text" id="smax-resp-global-id" placeholder="Global ID" inputmode="numeric" autocomplete="off">
                <button type="button" id="smax-resp-global-link-btn" title="Vincular chamado ativo ao Global informado">🔗 Vincular</button>
                <button type="button" id="smax-resp-back-btn" title="Voltar para Configurações" style="padding:4px 10px;border-radius:6px;border:1px solid var(--sp-border);background:var(--sp-surface-2);color:var(--sp-text-muted);font-size:11px;cursor:pointer;white-space:nowrap;flex-shrink:0;">← Voltar</button>
                <button id="smax-theme-toggle-hud" type="button" title="Alternar tema" style="width:32px;height:32px;border-radius:6px;border:1px solid var(--sp-border);background:var(--sp-surface-2);color:var(--sp-text);font-size:16px;cursor:pointer;display:flex;align-items:center;justify-content:center;flex-shrink:0;">🌙</button>
                <button type="button" id="smax-resp-close-btn" title="Fechar" style="border:1px solid var(--sp-border);background:var(--sp-input-bg);color:var(--sp-text);font-size:15px;width:30px;height:30px;border-radius:6px;cursor:pointer;">✕</button>
              </div>
            </div>

            <div id="smax-resp-hud-body">
              <div id="smax-resp-content-area">
                <div id="smax-resp-no-ticket" style="flex:1;display:flex;align-items:center;justify-content:center;">
                  <span>Selecione um chamado para começar.</span>
                </div>
                <div id="smax-resp-detail" style="display:none;">
                  <!-- Meta-bar: GSE, Especialista e Status editáveis -->
                  <div id="smax-resp-meta-bar">
                    <button id="smax-resp-gse-btn" class="smax-resp-meta-chip" title="Alterar GSE (Grupo de Suporte)">
                      🏢 <span id="smax-resp-gse-chip-name">—</span><span class="chip-edit">✎</span>
                    </button>
                    <button id="smax-resp-assignee-btn" class="smax-resp-meta-chip" title="Alterar especialista">
                      👤 <span id="smax-resp-assignee-chip-name">Sem especialista</span><span class="chip-edit">✎</span>
                    </button>
                    <button id="smax-resp-status-btn" class="smax-resp-meta-chip" title="Alterar status do chamado">
                      🔄 <span id="smax-resp-status-chip-name">—</span><span class="chip-edit">✎</span>
                    </button>
                    <button id="smax-resp-statussccd-btn" class="smax-resp-meta-chip" title="Alterar status operacional">
                      🏷️ <span id="smax-resp-statussccd-chip-name">—</span><span class="chip-edit">✎</span>
                    </button>
                    <button id="smax-resp-follower-btn" class="smax-resp-meta-chip" title="Adicionar seguidor">
                      👁️ <span id="smax-resp-follower-chip-name">Seguidor</span><span class="chip-edit">✎</span>
                    </button>
                    <button id="smax-resp-selffollow-btn" class="smax-resp-meta-chip" title="Seguir este chamado">
                      👤 Seguir
                    </button>
                    <button id="smax-resp-ack-btn" class="smax-resp-meta-chip" title="Comunicar recebimento">
                      📨 Recebimento
                    </button>
                    <button id="smax-resp-escalate-btn" class="smax-resp-meta-chip" title="Escalar chamado (Validação → Atendimento)">
                      ⬆️ Escalar
                    </button>
                    <button id="smax-resp-extract-btn" class="smax-resp-meta-chip" title="Extrair chamado para Markdown (copiar para IA)">
                      📥 Extrair
                    </button>
                  </div>
                  <!-- Pickers fixos (posicionados via JS) -->
                  <div id="smax-resp-gse-picker" class="smax-resp-field-picker"></div>
                  <div id="smax-resp-assignee-picker" class="smax-resp-field-picker"></div>
                  <div id="smax-resp-status-picker" class="smax-resp-field-picker"></div>
                  <div id="smax-resp-statussccd-picker" class="smax-resp-field-picker" style="max-height:320px;overflow-y:auto;"></div>
                  <div id="smax-resp-follower-picker" class="smax-resp-field-picker"></div>
                  <div id="smax-resp-desc-panel">
                    <div style="font-size:10px;font-weight:600;color:var(--sp-text-muted);text-transform:uppercase;letter-spacing:.07em;margin-bottom:6px;">📋 Descrição</div>
                    <div id="smax-resp-desc-content"></div>
                  </div>
                  <div id="smax-resp-solution-panel">
                    <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:6px;">
                      <span style="font-size:10px;font-weight:600;color:var(--sp-text-muted);text-transform:uppercase;letter-spacing:.07em;">✏️ Solução</span>
                      <div style="display:flex;gap:4px;align-items:center;">
                        <button id="smax-resp-sig-btn" type="button" class="smax-resp-action-btn" title="Inserir assinatura">✒️ Assinatura</button>
                        <button id="smax-resp-scripts-btn" type="button" class="smax-resp-action-btn">📋 Scripts</button>
                      </div>
                    </div>
                    <div style="position:relative;">
                      <div id="smax-resp-signature-picker" class="smax-resp-field-picker" style="display:none;"></div>
                      <div id="smax-resp-solution-toolbar">
                        <button type="button" class="smax-resp-tb-btn" data-cmd="bold" title="Negrito"><b>B</b></button>
                        <button type="button" class="smax-resp-tb-btn" data-cmd="italic" title="Itálico"><i>I</i></button>
                        <button type="button" class="smax-resp-tb-btn" data-cmd="underline" title="Sublinhado"><u>U</u></button>
                        <button type="button" class="smax-resp-tb-btn" data-cmd="strikeThrough" title="Tachado"><s>S</s></button>
                        <button type="button" class="smax-resp-tb-btn" data-cmd="removeFormat" title="Limpar formatação">⊘</button>
                        <span class="smax-resp-tb-sep"></span>
                        <button type="button" class="smax-resp-tb-btn" data-cmd="insertOrderedList" title="Lista numerada">1.</button>
                        <button type="button" class="smax-resp-tb-btn" data-cmd="insertUnorderedList" title="Lista com marcadores">•</button>
                        <button type="button" class="smax-resp-tb-btn" data-cmd="indent" title="Aumentar recuo">⇥</button>
                        <button type="button" class="smax-resp-tb-btn" data-cmd="outdent" title="Diminuir recuo">⇤</button>
                        <span class="smax-resp-tb-sep"></span>
                        <button type="button" class="smax-resp-tb-btn" data-action="link" title="Inserir link">🔗</button>
                        <button type="button" class="smax-resp-tb-btn" data-cmd="unlink" title="Remover link">🔗̸</button>
                        <button type="button" class="smax-resp-tb-btn" data-cmd="insertHorizontalRule" title="Linha horizontal">―</button>
                        <span class="smax-resp-tb-sep"></span>
                        <select class="smax-resp-tb-select" id="smax-resp-tb-fontsize" title="Tamanho da fonte">
                          <option value="">Tam.</option>
                          <option value="1">8</option><option value="2">10</option><option value="3">12</option>
                          <option value="4">14</option><option value="5">18</option><option value="6">24</option><option value="7">36</option>
                        </select>
                        <label class="smax-resp-tb-label" title="Cor do texto">A <input type="color" class="smax-resp-tb-color" id="smax-resp-tb-fgcolor" value="#000000"></label>
                        <label class="smax-resp-tb-label" title="Cor de fundo">🖌 <input type="color" class="smax-resp-tb-color" id="smax-resp-tb-bgcolor" value="#ffff00"></label>
                        <span class="smax-resp-tb-sep"></span>
                        <button type="button" class="smax-resp-tb-btn" data-action="autoformat" title="Formatar texto e imagens">🧹</button>
                      </div>
                      <div id="smax-resp-solution-editor" contenteditable="true" data-placeholder="Digite aqui a solução do chamado..."></div>
                      <div id="smax-resp-script-picker"></div>
                    </div>
                    <div id="smax-resp-completion-bar">
                      <span style="font-size:10px;font-weight:600;color:var(--sp-text-muted);text-transform:uppercase;letter-spacing:.07em;flex-shrink:0;">Código:</span>
                      <button type="button" class="smax-resp-completion-btn" data-code="CompletionCodeFulfilled">Atendido Offline</button>
                      <button type="button" class="smax-resp-completion-btn" data-code="CompletionCodeFulfilledByLiveSupport">Suporte ao Vivo</button>
                      <button type="button" class="smax-resp-completion-btn" data-code="CompletionCodeIncidentResolved">Incidente Resolvido</button>
                    </div>
                  </div>
                  <!-- Anexos -->
                  <div id="smax-resp-attachment-row" data-empty="true">
                    <span style="font-size:10px;font-weight:600;color:var(--sp-text-muted);text-transform:uppercase;letter-spacing:.07em;flex-shrink:0;">📎 Anexos</span>
                    <div id="smax-resp-attachment-list" data-state="empty"></div>
                  </div>
                </div>
              </div>

              <aside id="smax-resp-hud-discussions">
                <div style="font-size:10px;font-weight:600;color:var(--sp-text-muted);text-transform:uppercase;letter-spacing:.07em;padding:10px 12px 8px;border-bottom:1px solid var(--sp-border);flex-shrink:0;">💬 Discussões</div>
                <div id="smax-resp-discussions-list"></div>
                <div id="smax-resp-new-disc-panel">
                  <div id="smax-resp-new-disc-label" style="display:flex;align-items:center;justify-content:space-between;">
                    <span>Nova discussão</span>
                    <button id="smax-resp-disc-scripts-btn" type="button" style="font-size:10px;padding:2px 8px;border-radius:5px;border:1px solid var(--sp-border);background:var(--sp-surface-2);color:var(--sp-text);cursor:pointer;">📋 Scripts</button>
                  </div>
                  <div id="smax-resp-new-disc-editor" contenteditable="true" spellcheck="false" data-placeholder="Escreva a nova discussão..."></div>
                  <div class="smax-resp-new-disc-footer">
                    <span id="smax-resp-new-disc-status"></span>
                    <select id="smax-resp-new-disc-to" title="Para">
                      <option value="Agent">→ Agente</option>
                      <option value="User">→ Usuário</option>
                      <option value="Vendor">→ Fornecedor</option>
                      <option value="ExternalServiceDesk">→ Central Externa</option>
                      <option value="Stakeholder">→ Participantes</option>
                    </select>
                    <select id="smax-resp-new-disc-purpose" title="Objetivo">
                      <option value="StatusUpdate">Atualização de status</option>
                      <option value="FollowUp">Acompanhamento</option>
                      <option value="Resolution">Resolução</option>
                      <option value="ResolutionActivity">Atividade de resolução</option>
                      <option value="RequestMoreInformation">Solicitar mais informações</option>
                      <option value="ProvideInformation">Fornecer informações</option>
                      <option value="EndUserComment">Comentário do usuário</option>
                      <option value="Diagnosis">Diagnóstico</option>
                      <option value="SolucaoContorno_c">Solução de Contorno</option>
                      <option value="SCCDComment_c">Comentário para SCCD</option>
                      <option value="Fornecedor_c">Comentário para Fornecedor</option>
                    </select>
                    <button id="smax-resp-new-disc-send" type="button">💬 Enviar</button>
                  </div>
                </div>
              </aside>
            </div>

            <div id="smax-resp-hud-footer">
              <div style="font-size:11px;color:var(--sp-text-muted);">Escritas reais: <span style="color:${prefs.enableRealWrites ? 'var(--sp-success)' : 'var(--sp-danger)'};font-weight:600;">${prefs.enableRealWrites ? 'ativadas' : 'desativadas'}</span></div>
              <div style="display:flex;align-items:center;gap:8px;">
                <button id="smax-resp-report-btn" type="button" class="smax-resp-action-btn">📊 Relatório</button>
                <button id="smax-resp-send-btn" type="button" style="padding:8px 28px;border:none;border-radius:8px;background:var(--sp-send);color:#fff;font-size:13px;font-weight:700;cursor:pointer;box-shadow:0 4px 12px var(--sp-ring);transition:transform .12s,box-shadow .12s;">ENVIAR</button>
              </div>
            </div>
          </div>
          <!-- Script Picker Modal -->
          <div id="smax-resp-script-modal">
            <div id="smax-resp-script-box">
              <div id="smax-resp-script-box-header">
                <div class="smax-sp-header-left">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/></svg>
                  <h4>Scripts de Respostas</h4>
                </div>
                <div class="smax-sp-header-right">
                  <div class="smax-sp-vtoggle" id="smax-resp-sp-vtoggle">
                    <button class="smax-sp-vtoggle-btn on" data-view="grid" type="button" title="Grade">▦</button>
                    <button class="smax-sp-vtoggle-btn" data-view="rows" type="button" title="Linhas">☰</button>
                    <button class="smax-sp-vtoggle-btn" data-view="tiles" type="button" title="Mosaico">▧</button>
                  </div>
                  <button id="smax-resp-script-modal-close" type="button">✕</button>
                </div>
              </div>
              <div id="smax-resp-script-filter-bar">
                <div id="smax-resp-script-search-wrap">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
                  <input id="smax-resp-script-search-inp" type="text" placeholder="Buscar por título ou conteúdo..." autocomplete="off">
                </div>
                <div class="smax-sp-team-chips" id="smax-resp-sp-team-chips"></div>
                <div class="smax-sp-subjects-wrap" id="smax-resp-sp-subjects-wrap">
                  <button class="smax-sp-subjects-btn" id="smax-resp-sp-subjects-btn" type="button">
                    Assuntos <span class="smax-sp-subjects-btn-count" id="smax-resp-sp-subjects-cnt"></span> ▾
                  </button>
                  <div class="smax-sp-subject-panel" id="smax-resp-sp-subject-panel"></div>
                </div>
                <div class="smax-sp-count-pill" id="smax-resp-sp-count-pill">
                  <span class="smax-sp-count-n" id="smax-resp-sp-count-n">0</span>
                  <span class="smax-sp-count-sep" id="smax-resp-sp-count-sep" style="display:none;">de</span>
                  <span class="smax-sp-count-tot" id="smax-resp-sp-count-tot" style="display:none;"></span>
                </div>
              </div>
              <div id="smax-resp-script-split">
                <div id="smax-resp-script-list-col" class="view-grid"></div>
                <div id="smax-resp-script-preview-col">
                  <div id="smax-resp-script-preview-empty">
                    <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round" style="opacity:.35;"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>
                    <span>Selecione um script para ver o conteúdo</span>
                  </div>
                  <div class="smax-sp-pp-content" id="smax-resp-sp-pp-content"></div>
                </div>
              </div>
              <div id="smax-resp-script-box-footer">
                <span id="smax-resp-script-count" style="display:none;"></span>
                <button id="smax-resp-script-use-btn" disabled>Usar script</button>
              </div>
            </div>
            <div class="smax-sp-hover-card" id="smax-resp-sp-hover-card"></div>
          </div>
          <!-- Discussion Expand Modal (overlay) -->
          <div id="smax-disc-modal">
            <div id="smax-disc-modal-header">
              <div id="smax-disc-modal-meta">
                <div id="smax-disc-modal-author"></div>
                <div id="smax-disc-modal-date"></div>
                <div id="smax-disc-modal-badges"></div>
              </div>
              <div id="smax-disc-modal-nav">
                <button id="smax-disc-modal-prev" title="Discussão anterior">←</button>
                <button id="smax-disc-modal-next" title="Próxima discussão">→</button>
              </div>
              <div id="smax-disc-modal-zoom">
                <button id="smax-disc-modal-zoom-out" title="Diminuir fonte">A−</button>
                <span id="smax-disc-modal-zoom-label">13px</span>
                <button id="smax-disc-modal-zoom-in" title="Aumentar fonte">A+</button>
              </div>
              <button id="smax-disc-modal-close" title="Fechar">✕</button>
            </div>
            <div id="smax-disc-modal-body"></div>
            <div id="smax-disc-modal-footer">
              <span id="smax-disc-modal-counter"></span>
              <button id="smax-disc-modal-replicate">↺ Replicar</button>
            </div>
          </div>

          <!-- Activity Report Modal (overlay) -->
          <div id="smax-resp-report-modal" style="display:none;position:absolute;inset:0;background:var(--sp-bg);z-index:10;border-radius:inherit;flex-direction:column;overflow:hidden;">
            <div style="display:flex;align-items:center;justify-content:space-between;padding:12px 16px;border-bottom:1px solid var(--sp-border);flex-shrink:0;">
              <span style="font-size:14px;font-weight:700;color:var(--sp-text);">📊 Relatório de Atividades</span>
              <button id="smax-resp-report-close" type="button" style="border:none;background:var(--sp-input-bg);color:var(--sp-text);font-size:14px;width:28px;height:28px;border-radius:6px;cursor:pointer;border:1px solid var(--sp-border);">✕</button>
            </div>
            <div style="padding:12px 16px;border-bottom:1px solid var(--sp-border);flex-shrink:0;display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
              <label style="font-size:11px;color:var(--sp-text-muted);">De:</label>
              <input type="date" id="smax-resp-report-from" style="background:var(--sp-input-bg);border:1px solid var(--sp-border);border-radius:5px;padding:4px 8px;color:var(--sp-text);font-size:11px;outline:none;">
              <label style="font-size:11px;color:var(--sp-text-muted);">Até:</label>
              <input type="date" id="smax-resp-report-to" style="background:var(--sp-input-bg);border:1px solid var(--sp-border);border-radius:5px;padding:4px 8px;color:var(--sp-text);font-size:11px;outline:none;">
              <button id="smax-resp-report-gen-btn" type="button" style="padding:5px 14px;border:none;border-radius:6px;background:var(--sp-accent);color:var(--sp-on-accent);font-size:11px;font-weight:600;cursor:pointer;">Gerar</button>
              <button id="smax-resp-report-export-btn" type="button" style="padding:5px 14px;border:1px solid var(--sp-border);border-radius:6px;background:var(--sp-surface-2);color:var(--sp-text);font-size:11px;cursor:pointer;display:none;">⬇ Exportar CSV</button>
            </div>
            <div id="smax-resp-report-content" style="flex:1;overflow-y:auto;padding:12px 16px;">
              <div style="color:var(--sp-text-muted);font-size:12px;text-align:center;padding-top:40px;">Selecione o período e clique em Gerar.</div>
            </div>
          </div>
        </div>`;

      document.body.appendChild(backdrop);

      // Filtros padrão — SEMPRE aplicados ao abrir.
      // O usuário pode alterá-los durante a sessão; ao reabrir, defaults voltam.
      selectedRequestStatuses.add('RequestStatusInProgress');
      selectedStatuses.add('Em Atendimento');
      if (prefs.myPersonId) selectedAssignees.add(String(prefs.myPersonId));
      // Restaura filtros extras da sessão anterior (complementa os defaults)
      try {
        const saved = JSON.parse(GM_getValue('smax_resp_filters', '{}'));
        if (saved._initialized) {
          if (saved.statuses?.length) saved.statuses.forEach(s => selectedStatuses.add(s));
          if (saved.requestStatuses?.length) saved.requestStatuses.forEach(s => selectedRequestStatuses.add(s));
          if (saved.assignees?.length) saved.assignees.forEach(a => selectedAssignees.add(a));
          if (saved.text) {
            textFilter = saved.text;
            const tfInp = backdrop.querySelector('#smax-resp-text-filter');
            const tfClr = backdrop.querySelector('#smax-resp-text-filter-clear');
            if (tfInp) tfInp.value = textFilter;
            if (tfClr) tfClr.style.display = textFilter ? '' : 'none';
          }
        }
      } catch {}

      // Team pills são renderizadas no open(). Registra callback para re-renderizar
      // quando SharedConfig terminar de carregar (pode ser posterior ao init())
      SharedConfig.onTeamsLoaded(() => {
        selectedTeamIds.clear(); // reseta seleção para refletir novas equipes
        renderTeamPills();
      });

      // Close
      backdrop.querySelector('#smax-resp-close-btn').addEventListener('click', close);
      backdrop.querySelector('#smax-resp-back-btn')?.addEventListener('click', () => { close(); SettingsPanel.open(); });
      backdrop.querySelector('#smax-theme-toggle-hud')?.addEventListener('click', () => ThemeManager.toggle());
      backdrop.addEventListener('click', e => { if (e.target === backdrop) close(); });

      // ESC fecha o ResponseHUD
      document.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && backdrop && backdrop.style.display !== 'none') close();
      });

      // Local do solicitante: clique revela nome completo via tooltip flutuante
      backdrop.querySelector('#smax-resp-location-label')?.addEventListener('click', function() {
        const full = this.dataset.fullLocation || this.textContent;
        if (!full) return;
        let tip = backdrop.querySelector('#smax-resp-location-tip');
        if (!tip) {
          tip = document.createElement('div');
          tip.id = 'smax-resp-location-tip';
          Object.assign(tip.style, {
            position: 'fixed', background: 'var(--sp-elevated)', color: 'var(--sp-text)', fontSize: '12px',
            padding: '6px 10px', borderRadius: '7px', border: '1px solid var(--sp-border)',
            boxShadow: 'var(--sp-shadow)', zIndex: '9999999',
            maxWidth: '320px', wordBreak: 'break-word', cursor: 'pointer',
            lineHeight: '1.5',
          });
          tip.title = 'Clique para fechar';
          tip.addEventListener('click', () => tip.remove());
          backdrop.appendChild(tip);
        }
        tip.textContent = full;
        const rect = this.getBoundingClientRect();
        tip.style.top = (rect.bottom + 6) + 'px';
        tip.style.left = rect.left + 'px';
        // auto-remove on next click outside
        setTimeout(() => {
          const removeTip = (ev) => { if (!tip.contains(ev.target)) { tip.remove(); document.removeEventListener('click', removeTip, true); } };
          document.addEventListener('click', removeTip, true);
        }, 0);
      });

      // Nome do solicitante clicável — popup flutuante com dados completos
      backdrop.querySelector('#smax-resp-opener')?.addEventListener('click', async function (e) {
        e.preventDefault();
        const personId = this.dataset.personId;
        const personName = this.dataset.personName || '';
        if (!personId) return;

        // Remove popup anterior se houver
        backdrop.querySelector('#smax-resp-person-popup')?.remove();

        const popup = document.createElement('div');
        popup.id = 'smax-resp-person-popup';
        Object.assign(popup.style, {
          position: 'fixed', zIndex: '9999999',
          background: 'var(--sp-elevated)', color: 'var(--sp-text)',
          border: '1px solid var(--sp-border)', borderRadius: '10px',
          boxShadow: 'var(--sp-shadow)', padding: '14px 16px',
          minWidth: '280px', maxWidth: '380px',
          fontSize: '12px', lineHeight: '1.6',
        });
        const rect = this.getBoundingClientRect();
        popup.style.top = (rect.bottom + 8) + 'px';
        popup.style.left = Math.min(rect.left, window.innerWidth - 400) + 'px';
        popup.innerHTML = '<div style="text-align:center;color:var(--sp-text-muted);padding:8px 0;">Carregando dados...</div>';
        backdrop.appendChild(popup);

        // Fecha ao clicar fora
        const closePopup = (ev) => { if (!popup.contains(ev.target) && ev.target !== this) { popup.remove(); document.removeEventListener('click', closePopup, true); } };
        setTimeout(() => document.addEventListener('click', closePopup, true), 0);

        // Helper: row clicável que copia o valor
        const row = (label, value) => {
          if (!value) return '';
          const escaped = Utils.escapeHtml(String(value));
          return `<div class="smax-person-row" data-copy="${escaped}" style="display:flex;gap:8px;padding:4px 0;border-bottom:1px solid var(--sp-border);cursor:pointer;transition:background .1s;border-radius:3px;" title="Clique para copiar">
            <span style="font-weight:600;color:var(--sp-text-muted);min-width:90px;flex-shrink:0;">${label}</span>
            <span style="color:var(--sp-text);word-break:break-word;flex:1;">${escaped}</span>
            <span style="color:var(--sp-text-muted);font-size:10px;opacity:.5;flex-shrink:0;">📋</span>
          </div>`;
        };

        // Helper: resolve campo que pode ser ID numérico, objeto, ou string legível
        const resolveField = (raw, fallback) => {
          if (!raw && !fallback) return '';
          if (typeof raw === 'object' && raw !== null) return raw.Name || raw.DisplayLabel || raw.FullName || fallback || '';
          const str = String(raw || '').trim();
          // Se for apenas dígitos, é um ID — usa fallback
          if (/^\d+$/.test(str)) return fallback || '';
          return str || fallback || '';
        };

        try {
          // Busca dados completos da pessoa via API
          const _tid = ApiClient.getTenantId() || SMAX_TENANT_ID;
          const layout = 'Id,Name,FirstName,LastName,Email,Upn,Title,EmployeeNumber,Location,OrganizationalGroup,IsVIP,OfficePhoneNumber,MobilePhoneNumber';
          const url = `/rest/${_tid}/ems/Person/${encodeURIComponent(personId)}?layout=${layout}&TENANTID=${_tid}`;
          const res = await fetch(url, { credentials: 'include' });
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          const data = await res.json();
          const p = data?.properties
            || (Array.isArray(data?.entities) && data.entities[0]?.properties)
            || {};

          // Fallback de localização do opener (data-attribute do ticket)
          const entryLoc = this.dataset.locationName || '';

          const name = p.Name || personName;
          const title = p.Title || '';
          const empNum = p.EmployeeNumber || '';
          const email = p.Email || p.Upn || '';
          const phone = p.OfficePhoneNumber || p.Phone || '';
          const cell = p.MobilePhoneNumber || p.CellPhone || '';
          const loc = resolveField(p.Location, entryLoc);
          const org = resolveField(p.OrganizationalGroup, '');
          const isVip = !!p.IsVIP;

          if (p.Id || personId) {
            DataRepository.peopleCache.set(String(p.Id || personId), {
              id: String(p.Id || personId), name, upn: p.Upn || '', email: p.Email || '',
              isVip, employeeNumber: empNum, firstName: p.FirstName || '', lastName: p.LastName || '',
              location: loc, title
            });
          }

          popup.innerHTML = `
            <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:10px;">
              <div style="font-weight:700;font-size:14px;color:var(--sp-text);">${Utils.escapeHtml(name)}</div>
              ${isVip ? '<span style="padding:2px 7px;border-radius:999px;background:#facc15;color:#854d0e;font-size:10px;font-weight:700;">VIP</span>' : ''}
            </div>
            <div style="display:flex;flex-direction:column;gap:0;">
              ${row('Cargo', title)}
              ${row('Matrícula', empNum)}
              ${row('E-mail', email)}
              ${row('Telefone', phone)}
              ${row('Celular', cell)}
              ${row('Localização', loc)}
              ${row('Organização', org)}
            </div>
            ${!title && !empNum && !email ? '<div style="color:var(--sp-text-muted);text-align:center;padding:6px 0;font-style:italic;">Nenhum dado adicional disponível.</div>' : ''}
            <div style="color:var(--sp-text-muted);font-size:9px;margin-top:8px;text-align:center;font-style:italic;">Clique em um campo para copiar</div>
          `;

          // Wire click-to-copy on rows
          popup.querySelectorAll('.smax-person-row').forEach(r => {
            r.addEventListener('click', (ev) => {
              ev.stopPropagation();
              const val = r.dataset.copy;
              if (!val) return;
              navigator.clipboard.writeText(val).then(() => {
                const icon = r.querySelector('span:last-child');
                if (icon) { icon.textContent = '✓'; setTimeout(() => { icon.textContent = '📋'; }, 1200); }
              }).catch(() => {});
            });
            r.addEventListener('mouseenter', () => { r.style.background = 'var(--sp-primary-bg)'; });
            r.addEventListener('mouseleave', () => { r.style.background = ''; });
          });
        } catch (err) {
          console.warn('[SMAX] Erro ao buscar dados da pessoa:', err);
          const cached = DataRepository.peopleCache.get(personId);
          if (cached && (cached.title || cached.employeeNumber || cached.email)) {
            popup.innerHTML = `<div style="font-weight:700;font-size:14px;color:var(--sp-text);margin-bottom:10px;">${Utils.escapeHtml(cached.name || personName)}</div>
              <div style="display:flex;flex-direction:column;gap:0;">${row('Cargo', cached.title)}${row('Matrícula', cached.employeeNumber)}${row('E-mail', cached.email || cached.upn)}</div>
              <div style="color:var(--sp-text-muted);font-size:10px;font-style:italic;margin-top:6px;">Dados do cache (API indisponível)</div>`;
            popup.querySelectorAll('.smax-person-row').forEach(r => {
              r.addEventListener('click', (ev) => { ev.stopPropagation(); const val = r.dataset.copy; if (val) navigator.clipboard.writeText(val).catch(() => {}); });
            });
          } else {
            popup.innerHTML = `<div style="color:var(--sp-danger-text);padding:8px 0;">Erro ao buscar dados: ${Utils.escapeHtml(err.message)}</div>`;
          }
        }
      });

      // Toggle criteria visibility
      const criteriaEl = backdrop.querySelector('#smax-resp-filter-criteria');
      const toggleBtn  = backdrop.querySelector('#smax-resp-toggle-criteria');
      const setCriteriaVisible = (visible) => {
        if (!criteriaEl || !toggleBtn) return;
        criteriaEl.classList.toggle('collapsed', !visible);
        toggleBtn.textContent = visible ? '▲' : '▼';
        toggleBtn.title = visible ? 'Ocultar critérios' : 'Mostrar critérios';
      };
      toggleBtn?.addEventListener('click', () => setCriteriaVisible(criteriaEl?.classList.contains('collapsed')));

      // Presets — render inicial e salvar
      renderPresetPills();
      backdrop.querySelector('#smax-resp-preset-save')?.addEventListener('click', () => {
        const name = prompt('Nome para este preset de filtros:');
        if (!name?.trim()) return;
        const presets = loadPresets();
        presets.push({
          id: Math.random().toString(36).slice(2) + Date.now().toString(36),
          name: name.trim(),
          statuses:  [...selectedStatuses],
          assignees: [...selectedAssignees],
          teams:     [...selectedTeamIds],
          text:      textFilter,
        });
        savePresets(presets);
        renderPresetPills();
      });

      // Limpar filtros ativos
      backdrop.querySelector('#smax-resp-clear-filters')?.addEventListener('click', () => {
        selectedStatuses.clear();
        selectedRequestStatuses.clear();
        selectedAssignees.clear();
        applyFilters();
        renderStatusPills(allFetchedEntries);
        renderRequestStatusPills(allFetchedEntries);
        (async () => {
          await DataRepository.ensurePeopleLoaded();
          // Buscar especialistas não resolvidos pelo cache padrão (pessoas de outros grupos)
          const missingIds = [...new Set(allFetchedEntries.map(e => e.assignee).filter(id => id && !DataRepository.peopleCache.has(id)))];
          if (missingIds.length) {
            try {
              const _tid = ApiClient.getTenantId() || SMAX_TENANT_ID;
              const _url = `/rest/${_tid}/ems/Person?filter=${encodeURIComponent('Id in (' + missingIds.join(',') + ')')}&layout=Id,Name,FirstName,LastName,Upn,Email&size=200&TENANTID=${_tid}`;
              const _r = await fetch(_url, { credentials: 'include' });
              if (_r.ok) DataRepository.ingestPersonListPayload(await _r.json());
            } catch (_e) { console.warn('[SMAX ResponseHUD] fetchMissingAssignees:', _e); }
          }
          renderAssigneePills(allFetchedEntries);
        })();
      });

      // Fetch button — carregar e recolher critérios automaticamente
      backdrop.querySelector('#smax-resp-fetch-btn')?.addEventListener('click', async () => {
        await fetchTickets();
        setCriteriaVisible(false);
      });

      // Select all button
      backdrop.querySelector('#smax-resp-select-all-btn')?.addEventListener('click', () => {
        // Computa estado real a partir do Set em vez de toggle booleano
        const allCurrentlySelected = ticketList.length > 0 && ticketList.every(t => selectedTicketIds.has(t.id));
        if (allCurrentlySelected) selectedTicketIds.clear();
        else ticketList.forEach(t => selectedTicketIds.add(t.id));
        const icon = backdrop.querySelector('#smax-resp-select-all-icon');
        if (icon) icon.textContent = allCurrentlySelected ? '☐' : '☑';
        renderTicketList();
        updateBatchBar();
      });

      // Botões de código de conclusão — toggle (clique no ativo desmarca)
      backdrop.querySelectorAll('.smax-resp-completion-btn').forEach(btn => {
        btn.addEventListener('click', () => {
          const isActive = btn.classList.contains('active');
          backdrop.querySelectorAll('.smax-resp-completion-btn').forEach(b => b.classList.remove('active'));
          if (!isActive) btn.classList.add('active');
          updateSendButton();
        });
      });

      // ── Auto-format helper ──
      const autoFormatEditor = (editor) => {
        if (!editor) return;
        // 1. Remove empty p/div (keep elements with images, tables etc.)
        editor.querySelectorAll('p, div').forEach(el => {
          const text = (el.textContent || '').replace(/\u00A0/g, ' ').trim();
          if (!text && !el.querySelector('img, table, video, canvas, svg, iframe')) el.remove();
        });
        // 2. Normalize paragraph spacing
        editor.querySelectorAll('p, div').forEach(el => {
          el.style.marginTop = '0'; el.style.marginBottom = '10px';
          el.style.paddingTop = '0'; el.style.paddingBottom = '0';
          el.style.lineHeight = '1.35';
        });
        editor.querySelectorAll('li').forEach(el => {
          el.style.marginTop = '0'; el.style.marginBottom = '4px';
          el.style.paddingTop = '0'; el.style.paddingBottom = '0';
          el.style.lineHeight = '1.35';
        });
        // 3. Clean HTML: collapse excessive <br>, remove nbsp, strip empty blocks
        let html = editor.innerHTML || '';
        html = html
          .replace(/&nbsp;/gi, ' ')
          .replace(/(<br\s*\/?>\s*){3,}/gi, '<br><br>')
          .replace(/<(p|div)([^>]*)>\s*<br\s*\/?>\s*<\/\1>/gi, '')
          .replace(/<(p|div)([^>]*)>\s*<\/\1>/gi, '')
          .replace(/^(\s|<br\s*\/?>)+/gi, '')
          .replace(/(\s|<br\s*\/?>)+$/gi, '');
        editor.innerHTML = html;
        // Re-apply spacing after innerHTML reset
        editor.querySelectorAll('p, div').forEach(el => {
          el.style.marginTop = '0'; el.style.marginBottom = '10px';
          el.style.paddingTop = '0'; el.style.paddingBottom = '0';
          el.style.lineHeight = '1.35';
        });
        // 4. Format images: border + radius
        editor.querySelectorAll('img').forEach(img => {
          img.style.border = '4px solid #004b8d';
          img.style.borderRadius = '4px';
          img.style.boxSizing = 'border-box';
          img.style.padding = '0';
          img.style.marginTop = '10px';
          img.style.marginBottom = '10px';
          img.style.outline = 'none';
          img.style.boxShadow = 'none';
        });
      };

      // ── Toolbar do editor de solução (contenteditable) ──
      const solEditor = backdrop.querySelector('#smax-resp-solution-editor');
      if (solEditor) {
        solEditor.addEventListener('input', updateSendButton);
        addImagePasteHandler(solEditor); // colar prints/imagens no campo de solução
        // Salvar seleção ao mudar (para restaurar ao usar controles da toolbar)
        document.addEventListener('selectionchange', () => {
          const sel = window.getSelection();
          if (sel && sel.rangeCount && solEditor.contains(sel.anchorNode)) {
            _savedRange = sel.getRangeAt(0).cloneRange();
          }
        });
        const restoreSelection = () => {
          if (!_savedRange) return;
          solEditor.focus();
          const sel = window.getSelection();
          sel.removeAllRanges();
          sel.addRange(_savedRange);
        };
        // Botões simples (data-cmd)
        backdrop.querySelectorAll('#smax-resp-solution-toolbar [data-cmd]').forEach(btn => {
          btn.addEventListener('mousedown', e => e.preventDefault());
          btn.addEventListener('click', () => { restoreSelection(); document.execCommand(btn.dataset.cmd, false, null); });
        });
        // Link
        backdrop.querySelector('#smax-resp-solution-toolbar [data-action="link"]')?.addEventListener('click', () => {
          restoreSelection();
          const url = prompt('URL do link:');
          if (url) document.execCommand('createLink', false, url);
        });
        // Font size
        const fontSizeSel = backdrop.querySelector('#smax-resp-tb-fontsize');
        if (fontSizeSel) {
          fontSizeSel.addEventListener('mousedown', e => e.stopPropagation());
          fontSizeSel.addEventListener('change', () => { restoreSelection(); document.execCommand('fontSize', false, fontSizeSel.value); fontSizeSel.value = ''; });
        }
        // Cores
        const fgColor = backdrop.querySelector('#smax-resp-tb-fgcolor');
        if (fgColor) {
          fgColor.addEventListener('input', () => { restoreSelection(); document.execCommand('foreColor', false, fgColor.value); });
        }
        const bgColor = backdrop.querySelector('#smax-resp-tb-bgcolor');
        if (bgColor) {
          bgColor.addEventListener('input', () => { restoreSelection(); document.execCommand('hiliteColor', false, bgColor.value); });
        }
        // Auto-format
        backdrop.querySelector('#smax-resp-solution-toolbar [data-action="autoformat"]')?.addEventListener('click', () => {
          autoFormatEditor(solEditor);
        });
      }

      // Scripts picker
      backdrop.querySelector('#smax-resp-scripts-btn')?.addEventListener('click', openScriptPicker);

      // GSE picker
      backdrop.querySelector('#smax-resp-gse-btn')?.addEventListener('click', openGsePicker);

      // Especialista picker
      backdrop.querySelector('#smax-resp-assignee-btn')?.addEventListener('click', openAssigneePicker);

      // Status picker
      backdrop.querySelector('#smax-resp-status-btn')?.addEventListener('click', openStatusPicker);
      // Status Operacional picker
      backdrop.querySelector('#smax-resp-statussccd-btn')?.addEventListener('click', openStatusSCCDPicker);
      // Seguidor picker
      backdrop.querySelector('#smax-resp-follower-btn')?.addEventListener('click', openFollowerPicker);
      // Self-follow (toggle)
      backdrop.querySelector('#smax-resp-selffollow-btn')?.addEventListener('click', () => {
        if (!prefs.myPersonId) { alert('Configure "Quem é você?" em Settings antes de usar esta função.'); return; }
        const pending = getBatchPending();
        const current = pending.followers || [];
        const myId = String(prefs.myPersonId);
        const alreadyAdded = current.some(f => String(f.id) === myId);
        if (alreadyAdded) {
          const filtered = current.filter(f => String(f.id) !== myId);
          setBatchPending('followers', filtered.length ? filtered : null);
        } else {
          const updated = [...current, { id: prefs.myPersonId, name: prefs.myPersonName || 'Eu' }];
          setBatchPending('followers', updated);
        }
        updateFollowerChip(activeTicketId); // já chama updateSelfFollowBtn() internamente
        updateSendButton();
      });
      // Comunicar recebimento (toggle — efetiva no Atualizar)
      backdrop.querySelector('#smax-resp-ack-btn')?.addEventListener('click', () => {
        const pending = getBatchPending();
        const isActive = !!pending.ackMessage;
        const ackBtn = backdrop.querySelector('#smax-resp-ack-btn');
        if (isActive) {
          setBatchPending('ackMessage', null);
          if (ackBtn) ackBtn.classList.remove('dirty');
        } else {
          const template = prefs.ackMessageTemplate || '';
          if (!template.trim()) { setStatusMsg('Template de recebimento vazio. Configure em Settings.', '#fca5a5'); return; }
          setBatchPending('ackMessage', true);
          if (ackBtn) ackBtn.classList.add('dirty');
        }
        updateSendButton();
      });
      // Escalar chamado (toggle — efetiva no Atualizar)
      backdrop.querySelector('#smax-resp-escalate-btn')?.addEventListener('click', () => {
        const pending = getBatchPending();
        const isActive = !!pending.escalate;
        const escBtn = backdrop.querySelector('#smax-resp-escalate-btn');
        if (isActive) {
          setBatchPending('escalate', null);
          if (escBtn) escBtn.classList.remove('dirty');
        } else {
          setBatchPending('escalate', true);
          if (escBtn) escBtn.classList.add('dirty');
        }
        updateSendButton();
      });
      // Extrair chamado para Markdown (ADM exclusivo)
      backdrop.querySelector('#smax-resp-extract-btn')?.addEventListener('click', async () => {
        const id = activeTicketId;
        if (!id) { setStatusMsg('Selecione um chamado primeiro.', '#fca5a5'); return; }
        const entry = DataRepository.triageCache.get(String(id));
        if (!entry) { setStatusMsg('Dados do chamado não disponíveis.', '#fca5a5'); return; }

        setStatusMsg('📥 Extraindo chamado (buscando imagens)…', '#93c5fd');

        const fmtDate = (ts) => {
          if (!ts) return '—';
          const d = new Date(ts);
          return `${String(d.getDate()).padStart(2,'0')}/${String(d.getMonth()+1).padStart(2,'0')}/${d.getFullYear()} ${String(d.getHours()).padStart(2,'0')}:${String(d.getMinutes()).padStart(2,'0')}`;
        };

        // Busca um blob via URL com autenticação e converte para data URI base64
        const fetchAsDataUri = async (url) => {
          try {
            const absUrl = new URL(url, window.location.origin).href;
            const resp = await fetch(absUrl, { credentials: 'include' });
            if (!resp.ok) return null;
            const blob = await resp.blob();
            if (!blob.type.startsWith('image/')) return null;
            return await new Promise((resolve) => {
              const reader = new FileReader();
              reader.onloadend = () => resolve(reader.result);
              reader.onerror = () => resolve(null);
              reader.readAsDataURL(blob);
            });
          } catch { return null; }
        };

        // Tenta baixar um attachment record (testa cada downloadCandidate)
        const fetchAttachmentAsDataUri = async (att) => {
          const candidates = Array.isArray(att.downloadCandidates) ? att.downloadCandidates : (att.downloadUrl ? [att.downloadUrl] : []);
          for (const url of candidates) {
            const dataUri = await fetchAsDataUri(url);
            if (dataUri) return dataUri;
          }
          return null;
        };

        // Converte as <img src> de um HTML para base64 inline; devolve o container
        const embedImagesInHtml = async (html) => {
          const container = document.createElement('div');
          if (!html) return container;
          container.innerHTML = Utils.sanitizeRichText(html);
          const imgs = container.querySelectorAll('img[src]');
          if (imgs.length) {
            await Promise.all(Array.from(imgs).map(async (img) => {
              const dataUri = await fetchAsDataUri(img.getAttribute('src'));
              if (dataUri) { img.setAttribute('src', dataUri); img.setAttribute('data-smax-img', '1'); }
              else { img.remove(); }
            }));
          }
          return container;
        };

        // Numera as imagens sobreviventes e insere o marcador [IMAGEM N] antes de cada uma.
        // O ChatGPT descarta imagens vindas do clipboard HTML, então o marcador é o que
        // correlaciona o texto colado com os arquivos baixados.
        const collected = [];
        const numberImages = (container) => {
          container.querySelectorAll('img[data-smax-img]').forEach((img) => {
            collected.push(img.getAttribute('src'));
            img.removeAttribute('data-smax-img');
            img.insertAdjacentText('beforebegin', `[IMAGEM ${collected.length}] `);
          });
          return container.innerHTML;
        };

        const plurImg = (n) => (n === 1 ? 'imagem' : 'imagens');

        // Baixa as imagens coletadas como arquivos numerados, para arrastar no chat
        const downloadCollected = async (fileBase) => {
          for (let i = 0; i < collected.length; i++) {
            try {
              const blob = await (await fetch(collected[i])).blob();
              const ext = ((blob.type.split('/')[1] || 'png').split('+')[0]).replace('jpeg', 'jpg');
              const url = URL.createObjectURL(blob);
              const a = document.createElement('a');
              a.href = url;
              a.download = `chamado-${fileBase}-img${i + 1}.${ext}`;
              document.body.appendChild(a);
              a.click();
              a.remove();
              setTimeout(() => URL.revokeObjectURL(url), 10000);
              await new Promise(r => setTimeout(r, 350));
            } catch (e) {
              console.warn('[SMAX] Falha ao baixar imagem', i + 1, e);
            }
          }
        };

        try {
          // Processa descrição, discussões e anexos em paralelo
          const descPromise = embedImagesInHtml(entry.descriptionHtml);
          const discs = entry.discussions || [];
          const discPromises = discs.map(d => embedImagesInHtml(d.bodyHtml || d.bodyRaw));
          const attachPromise = AttachmentService.fetchList(String(id)).catch(() => []);
          const [descContainer, ...discContainers] = await Promise.all([descPromise, ...discPromises]);
          const attachments = await attachPromise;

          // Numeração sequencial das imagens: descrição → discussões → anexos
          const descHtmlEmbed = numberImages(descContainer);
          const discHtmlEmbeds = discContainers.map(numberImages);

          // Baixa cada anexo de imagem e converte para base64
          const imageAtts = (attachments || []).filter(a => a && a.isImage);
          const imageDataUris = await Promise.all(imageAtts.map(a => fetchAttachmentAsDataUri(a)));
          const validImages = imageAtts.map((att, i) => ({ att, dataUri: imageDataUris[i] })).filter(x => x.dataUri);
          const attachStartIdx = collected.length;
          validImages.forEach(x => collected.push(x.dataUri));

          // ── Monta versão HTML (com imagens base64 embutidas) ──
          let html = `<h1>Chamado #${Utils.escapeHtml(entry.idText || id)}</h1>`;
          html += `<table border="1" cellpadding="4" cellspacing="0">`;
          html += `<tr><td><b>Data de abertura</b></td><td>${Utils.escapeHtml(fmtDate(entry.createdTs))}</td></tr>`;
          html += `<tr><td><b>Solicitante</b></td><td>${Utils.escapeHtml(entry.requestedForName || '—')}</td></tr>`;
          html += `<tr><td><b>Local</b></td><td>${Utils.escapeHtml(entry.locationName || '—')}</td></tr>`;
          html += `</table>`;
          html += `<h2>Descrição</h2>`;
          html += `<div>${descHtmlEmbed || Utils.escapeHtml(entry.descriptionText || '(sem descrição)')}</div>`;

          if (discs.length) {
            html += `<h2>Discussões</h2>`;
            discs.forEach((d, i) => {
              const privacy = d.privacyLabel || (d.privacyCode === 'INTERNAL' ? 'INTERNO' : 'PÚBLICO');
              html += `<h3>${i + 1}. ${Utils.escapeHtml(resolveSubmitterName(d) || 'Desconhecido')} (${Utils.escapeHtml(fmtDate(d.createdTs))}) [${Utils.escapeHtml(privacy)}]</h3>`;
              html += `<div>${discHtmlEmbeds[i] || Utils.escapeHtml(d.bodyText || '')}</div>`;
            });
          } else {
            html += `<h2>Discussões</h2><p>(nenhuma discussão)</p>`;
          }

          // Anexos de imagem
          if (validImages.length) {
            html += `<h2>Anexos (${validImages.length} ${plurImg(validImages.length)})</h2>`;
            validImages.forEach((x, i) => {
              html += `<p><b>[IMAGEM ${attachStartIdx + i + 1}] ${Utils.escapeHtml(x.att.name || 'Imagem')}</b></p>`;
              html += `<img src="${x.dataUri}" alt="${Utils.escapeHtml(x.att.name || 'Anexo')}" style="max-width:800px;">`;
            });
          }

          // ── Monta versão texto puro (fallback) ──
          const htmlToText = (h) => { const t = document.createElement('div'); t.innerHTML = h; return (t.textContent || '').trim(); };
          let plain = `# Chamado #${entry.idText || id}\n\n`;
          plain += `Data de abertura: ${fmtDate(entry.createdTs)}\n`;
          plain += `Solicitante: ${entry.requestedForName || '—'}\n`;
          plain += `Local: ${entry.locationName || '—'}\n`;
          plain += `\n## Descrição\n\n${htmlToText(descHtmlEmbed) || entry.descriptionText || '(sem descrição)'}\n`;
          if (discs.length) {
            plain += `\n## Discussões\n`;
            discs.forEach((d, i) => {
              const privacy = d.privacyLabel || (d.privacyCode === 'INTERNAL' ? 'INTERNO' : 'PÚBLICO');
              plain += `\n### ${i + 1}. ${resolveSubmitterName(d) || 'Desconhecido'} (${fmtDate(d.createdTs)}) [${privacy}]\n\n`;
              plain += `${htmlToText(discHtmlEmbeds[i]) || (d.bodyText || '').trim()}\n`;
            });
          } else {
            plain += `\n## Discussões\n\n(nenhuma discussão)\n`;
          }
          if (validImages.length) {
            plain += `\n## Anexos\n`;
            validImages.forEach((x, i) => {
              plain += `\n[IMAGEM ${attachStartIdx + i + 1}] ${x.att.name || 'Imagem'}\n`;
            });
          }
          const fileBase = String(entry.idText || id).replace(/[^\w-]/g, '') || String(id);
          if (collected.length) {
            plain += `\n---\nAs ${collected.length} ${plurImg(collected.length)} referenciadas como [IMAGEM N] foram baixadas como chamado-${fileBase}-imgN — anexe ao chat.\n`;
          }

          // ── Copia para clipboard como HTML rico (imagens embutidas) + texto puro ──
          const htmlBlob = new Blob([html], { type: 'text/html' });
          const textBlob = new Blob([plain], { type: 'text/plain' });
          await navigator.clipboard.write([new ClipboardItem({ 'text/html': htmlBlob, 'text/plain': textBlob })]);

          const imgCount = collected.length;
          if (imgCount) {
            setStatusMsg(`📥 Texto copiado — baixando ${imgCount} ${plurImg(imgCount)}…`, '#93c5fd');
            await downloadCollected(fileBase);
            setStatusMsg(`📥 Extraído! ${imgCount} ${plurImg(imgCount)} baixada${imgCount === 1 ? '' : 's'} — anexe ao chat.`, '#4ade80');
          } else {
            setStatusMsg('📥 Extraído (sem imagens).', '#4ade80');
          }
          const btn = backdrop.querySelector('#smax-resp-extract-btn');
          if (btn) { btn.classList.add('dirty'); setTimeout(() => btn.classList.remove('dirty'), 2000); }
        } catch (err) {
          console.warn('[SMAX] Falha na extração rica, tentando texto puro:', err);
          let md = `# Chamado #${entry.idText || id}\n\n`;
          md += `Data de abertura: ${fmtDate(entry.createdTs)}\n`;
          md += `Solicitante: ${entry.requestedForName || '—'}\n`;
          md += `Local: ${entry.locationName || '—'}\n`;
          md += `\n## Descrição\n\n${(entry.descriptionText || '(sem descrição)').trim()}\n`;
          const discs2 = entry.discussions || [];
          if (discs2.length) {
            md += `\n## Discussões\n`;
            discs2.forEach((d, i) => {
              const privacy = d.privacyLabel || (d.privacyCode === 'INTERNAL' ? 'INTERNO' : 'PÚBLICO');
              md += `\n### ${i + 1}. ${resolveSubmitterName(d) || 'Desconhecido'} (${fmtDate(d.createdTs)}) [${privacy}]\n\n`;
              md += `${(d.bodyText || '').trim()}\n`;
            });
          }
          try {
            await navigator.clipboard.writeText(md);
            setStatusMsg('📥 Extraído (só texto — imagens falharam).', '#facc15');
          } catch {
            setStatusMsg('Erro ao copiar para a área de transferência.', '#fca5a5');
          }
        }
      });
      // Assinatura picker
      backdrop.querySelector('#smax-resp-sig-btn')?.addEventListener('click', openSignaturePicker);

      // Botão Vincular Global — suporte a lote, auto-designar, detectar duplicata
      backdrop.querySelector('#smax-resp-global-link-btn')?.addEventListener('click', async () => {
        const inputEl = backdrop.querySelector('#smax-resp-global-id');
        const globalId = (inputEl?.value || '').trim().replace(/\D/g, '');
        if (!globalId) { setStatusMsg('Informe o ID do chamado global.', '#fca5a5'); return; }
        if (!prefs.enableRealWrites) { setStatusMsg('⚠️ Escritas reais desativadas.', '#facc15'); return; }

        // Determina alvos: selecionados em lote ou chamado ativo
        const targets = selectedTicketIds.size > 0
          ? [...selectedTicketIds]
          : activeTicketId ? [activeTicketId] : [];
        if (!targets.length) { setStatusMsg('Selecione um chamado primeiro.', '#fca5a5'); return; }

        // Detecta já vinculados ao mesmo global
        const alreadyLinked = targets.filter(id => {
          const c = DataRepository.triageCache.get(id);
          return c?.globalChangeId === globalId;
        });
        const toLink = targets.filter(id => !alreadyLinked.includes(id));

        if (alreadyLinked.length && !toLink.length) {
          setStatusMsg(`⚠️ Chamado(s) já vinculado(s) ao Global #${globalId}.`, '#facc15');
          return;
        }
        if (alreadyLinked.length) {
          setStatusMsg(`⚠️ ${alreadyLinked.length} já vinculado(s). Vinculando os demais...`, '#facc15');
        } else {
          setStatusMsg(`Vinculando ${toLink.length} chamado(s) ao Global #${globalId}...`, '#93c5fd');
        }

        let ok = 0, fail = 0;
        for (const ticketId of toLink) {
          try {
            const result = await Api.postCreateRequestCausesRequest(globalId, ticketId);
            const outcome = Api.summarizeBulkOutcome(result);
            if (outcome?.ok !== false) {
              const existing = DataRepository.triageCache.get(ticketId) || {};
              const noAssignee = !existing.expertAssigneeId;
              DataRepository.triageCache.set(ticketId, Object.assign({}, existing, { globalChangeId: globalId }));
              ActivityLog.log({ ticketId, globalAssigned: true, globalChangeId: globalId });

              // Auto-designar ao usuário atual se sem especialista
              if (noAssignee && prefs.myPersonId) {
                try {
                  await Api.postUpdateRequest({ Id: ticketId, ExpertAssignee: prefs.myPersonId });
                  const cur = DataRepository.triageCache.get(ticketId) || {};
                  DataRepository.triageCache.set(ticketId, Object.assign({}, cur, { expertAssigneeId: prefs.myPersonId }));
                } catch {}
              }

              // Atualizar status para Suspenso e status operacional para Aguardando 3º Nível
              try {
                await Api.postUpdateRequest({ Id: ticketId, Status: 'RequestStatusSuspended' });
                const cur2 = DataRepository.triageCache.get(ticketId) || {};
                DataRepository.triageCache.set(ticketId, Object.assign({}, cur2, { status: 'RequestStatusSuspended' }));
                const statusEl = backdrop.querySelector(`.smax-resp-ticket-item[data-id="${CSS.escape(ticketId)}"] .smax-resp-ticket-status`);
                if (statusEl) statusEl.textContent = 'Suspenso';
              } catch {}
              // StatusSCCDSMAX_c precisa de delay para não ser sobrescrito pela rotina do servidor
              try {
                await new Promise(r => setTimeout(r, 2000));
                await Api.postUpdateRequest({ Id: ticketId, StatusSCCDSMAX_c: 'Aguardando3Nivel_c' });
                const cur3 = DataRepository.triageCache.get(ticketId) || {};
                DataRepository.triageCache.set(ticketId, Object.assign({}, cur3, { statusSCCD: 'Aguardando3Nivel_c' }));
              } catch {}

              // Atualiza badge na lista
              const listItem = backdrop.querySelector(`.smax-resp-ticket-item[data-id="${CSS.escape(ticketId)}"]`);
              const idDiv = listItem?.querySelector('.smax-resp-ticket-id');
              if (idDiv && !idDiv.querySelector('.smax-global-badge') && !idDiv.querySelector('.smax-warning-badge')) {
                idDiv.innerHTML = `<span style="color:var(--sp-accent);font-weight:700;">#${Utils.escapeHtml(ticketId)}</span>`
                  + ` <span class="smax-global-badge" style="color:var(--sp-danger);font-size:9px;padding:1px 5px;border-radius:10px;border:1px solid var(--sp-danger);vertical-align:middle;">⬆ Global #${Utils.escapeHtml(globalId)}</span>`;
              }
              ok++;
            } else {
              fail++;
            }
          } catch {
            fail++;
          }
        }

        if (inputEl) inputEl.value = '';
        if (fail === 0) {
          setStatusMsg(`✓ ${ok} chamado(s) vinculado(s) ao Global #${globalId}.`, '#4ade80');
        } else {
          setStatusMsg(`${ok} vinculado(s), ${fail} erro(s).`, '#fca5a5');
        }

        // Limpar editor de solução e CompletionCode após vincular global,
        // impedindo reenvio acidental da solução existente via "Enviar"
        if (ok > 0) {
          setRespSolutionData('');
          backdrop?.querySelectorAll('.smax-resp-completion-btn').forEach(b => b.classList.remove('active'));
          updateSendButton();
        }
      });

      // Buscar chamado por número
      const doSearchTicket = async () => {
        const searchInput = backdrop.querySelector('#smax-resp-num-search-input');
        const id = (searchInput?.value || '').trim().replace(/\D/g, '');
        if (!id) return;
        setStatusMsg(`Buscando #${id}...`, '#93c5fd');
        try {
          await DataRepository.ensurePeopleLoaded();
          const entry = await DataRepository.ensureRequestPayload(id, { force: true });
          if (!entry && !DataRepository.triageCache.get(id)) {
            setStatusMsg(`Chamado #${id} não encontrado.`, '#fca5a5');
            return;
          }
          if (!ticketList.find(t => t.id === id)) {
            const cached = DataRepository.triageCache.get(id) || {};
            ticketList.unshift({
              id,
              subject: cached.subjectText || id,
              descSnippet: '',
              status: cached.status || '',
              statusSCCD: cached.statusSCCD || '',
              gse: cached.assignmentGroupName || '',
              assignee: cached.expertAssigneeId || '',
              isVip: cached.isVip || false,
              requestedForName: cached.requestedForName || '',
              locationName: cached.locationName || '',
            });
          }
          renderTicketList();
          setStatusMsg('', '');
          loadTicket(id);
          if (searchInput) searchInput.value = '';
        } catch (e) {
          setStatusMsg(`Erro: ${e.message}`, '#fca5a5');
        }
      };
      backdrop.querySelector('#smax-resp-num-search-btn')?.addEventListener('click', doSearchTicket);
      backdrop.querySelector('#smax-resp-num-search-input')?.addEventListener('keydown', e => {
        if (e.key === 'Enter') doSearchTicket();
      });

      // Filtro de texto livre sobre a lista carregada
      backdrop.querySelector('#smax-resp-text-filter')?.addEventListener('input', function() {
        textFilter = this.value;
        const clearBtn = backdrop.querySelector('#smax-resp-text-filter-clear');
        if (clearBtn) clearBtn.style.display = this.value ? '' : 'none';
        applyFilters();
      });
      backdrop.querySelector('#smax-resp-text-filter-clear')?.addEventListener('click', () => {
        textFilter = '';
        const inp = backdrop.querySelector('#smax-resp-text-filter');
        if (inp) inp.value = '';
        const clearBtn = backdrop.querySelector('#smax-resp-text-filter-clear');
        if (clearBtn) clearBtn.style.display = 'none';
        applyFilters();
      });

      // Botões de ordenação
      backdrop.querySelectorAll('.smax-sort-btn').forEach(btn => {
        btn.addEventListener('click', () => {
          const field = btn.dataset.field;
          if (sortField === field) {
            sortDir = sortDir === 'asc' ? 'desc' : 'asc';
          } else {
            sortField = field;
            sortDir = (field === 'status' || field === 'assignee') ? 'asc' : 'desc';
          }
          backdrop.querySelectorAll('.smax-sort-btn').forEach(b =>
            b.classList.toggle('active', b.dataset.field === sortField));
          const dirBtn = backdrop.querySelector('#smax-sort-dir-btn');
          if (dirBtn) dirBtn.textContent = sortDir === 'asc' ? '↑' : '↓';
          applyFilters();
        });
      });
      backdrop.querySelector('#smax-sort-dir-btn')?.addEventListener('click', () => {
        sortDir = sortDir === 'asc' ? 'desc' : 'asc';
        const dirBtn = backdrop.querySelector('#smax-sort-dir-btn');
        if (dirBtn) dirBtn.textContent = sortDir === 'asc' ? '↑' : '↓';
        applyFilters();
      });

      // Modal de expansão de discussão
      const discModal = backdrop.querySelector('#smax-disc-modal');
      backdrop.querySelector('#smax-disc-modal-close')?.addEventListener('click', () => {
        if (discModal) discModal.style.display = 'none';
      });
      backdrop.querySelector('#smax-disc-modal-prev')?.addEventListener('click', () => {
        if (discModalIdx > 0) { discModalIdx--; renderDiscModal(); }
      });
      backdrop.querySelector('#smax-disc-modal-next')?.addEventListener('click', () => {
        if (discModalIdx < currentDiscussions.length - 1) { discModalIdx++; renderDiscModal(); }
      });
      backdrop.querySelector('#smax-disc-modal-replicate')?.addEventListener('click', function() {
        const disc = currentDiscussions[discModalIdx];
        if (disc) replicateDiscussion(disc, this);
      });

      // Zoom de fonte nas discussões expandidas
      let discFontSize = 13;
      const discBody = backdrop.querySelector('#smax-disc-modal-body');
      const discZoomLabel = backdrop.querySelector('#smax-disc-modal-zoom-label');
      const updateDiscZoom = () => {
        if (discBody) discBody.style.fontSize = discFontSize + 'px';
        if (discZoomLabel) discZoomLabel.textContent = discFontSize + 'px';
      };
      backdrop.querySelector('#smax-disc-modal-zoom-in')?.addEventListener('click', () => {
        if (discFontSize < 28) { discFontSize += 2; updateDiscZoom(); }
      });
      backdrop.querySelector('#smax-disc-modal-zoom-out')?.addEventListener('click', () => {
        if (discFontSize > 9) { discFontSize -= 2; updateDiscZoom(); }
      });

      // Relatório de atividades
      const reportModal = backdrop.querySelector('#smax-resp-report-modal');
      backdrop.querySelector('#smax-resp-report-btn')?.addEventListener('click', () => {
        if (!reportModal) return;
        reportModal.style.display = 'flex';
        // Pré-preencher datas: 30 dias atrás até hoje
        const toInput = backdrop.querySelector('#smax-resp-report-to');
        const fromInput = backdrop.querySelector('#smax-resp-report-from');
        const today = new Date();
        const pad = n => String(n).padStart(2, '0');
        const fmt = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
        if (toInput && !toInput.value) toInput.value = fmt(today);
        if (fromInput && !fromInput.value) {
          const from = new Date(today); from.setDate(from.getDate() - 30);
          fromInput.value = fmt(from);
        }
      });
      backdrop.querySelector('#smax-resp-report-close')?.addEventListener('click', () => {
        if (reportModal) reportModal.style.display = 'none';
      });
      let respFilteredEntries = [];
      backdrop.querySelector('#smax-resp-report-gen-btn')?.addEventListener('click', async function() {
        const fromVal = backdrop.querySelector('#smax-resp-report-from')?.value;
        const toVal = backdrop.querySelector('#smax-resp-report-to')?.value;
        const content = backdrop.querySelector('#smax-resp-report-content');
        const exportBtn = backdrop.querySelector('#smax-resp-report-export-btn');
        if (!fromVal || !toVal) { if (content) content.innerHTML = '<div style="color:var(--sp-danger);font-size:12px;padding:20px;">Informe o período completo.</div>'; return; }
        const fromTs = new Date(fromVal + 'T00:00:00').getTime();
        const toTs = new Date(toVal + 'T23:59:59').getTime();
        this.disabled = true; this.textContent = '…';
        if (content) content.innerHTML = '<div style="color:var(--sp-text-muted);font-size:12px;padding:20px;text-align:center;">Consultando Supabase…</div>';
        let entries, source;
        try {
          entries = await ActivityLog.fetchFromSupabase(fromTs, toTs);
          source = '☁ Supabase';
        } catch (e) {
          console.warn('[SMAX] Supabase fetch failed, using local:', e);
          entries = ActivityLog.getEntries().filter(e => e.ts >= fromTs && e.ts <= toTs);
          source = '⚠ Local';
        }
        this.disabled = false; this.textContent = 'Gerar';
        if (!entries.length) {
          if (content) content.innerHTML = '<div style="color:var(--sp-text-muted);font-size:12px;padding:20px;text-align:center;">Nenhuma atividade no período.</div>';
          if (exportBtn) exportBtn.style.display = 'none';
          return;
        }
        // Resumo por tipo
        const counts = { RESPONDIDO: 0, VINCULO_GLOBAL: 0, TRANSFERIDO: 0, DESIGNADO: 0, STATUS: 0, OUTRO: 0 };
        for (const e of entries) counts[e.relevantWork] = (counts[e.relevantWork] || 0) + 1;
        const uniqueTickets = new Set(entries.map(e => e.ticketId)).size;
        const pad2 = n => String(n).padStart(2, '0');
        const fmtDate = ts => { const d = new Date(ts); return `${pad2(d.getDate())}/${pad2(d.getMonth()+1)}/${d.getFullYear()}`; };
        const fmtTime = ts => { const d = new Date(ts); return `${pad2(d.getHours())}:${pad2(d.getMinutes())}`; };
        const summaryHtml = `
          <div style="font-size:10px;color:var(--sp-text-muted);margin-bottom:8px;">Fonte: <b style="color:var(--sp-text-muted);">${source}</b> — ${entries.length} registro(s)</div>
          <div style="display:flex;gap:10px;flex-wrap:wrap;margin-bottom:12px;">
            ${[['Respondidos','RESPONDIDO','var(--sp-success-text)'],['Vinc. Global','VINCULO_GLOBAL','var(--sp-accent)'],['Transferidos','TRANSFERIDO','var(--sp-pending)'],['Designados','DESIGNADO','var(--sp-pending)'],['Status Op.','STATUS','var(--sp-success)'],['Outros','OUTRO','var(--sp-text-dim)']].map(([label, key, color]) =>
              `<div style="background:var(--sp-surface-2);border:1px solid var(--sp-border);border-radius:8px;padding:8px 14px;text-align:center;">
                <div style="font-size:18px;font-weight:700;color:${color};">${counts[key]||0}</div>
                <div style="font-size:10px;color:var(--sp-text-muted);">${label}</div>
              </div>`
            ).join('')}
            <div style="background:var(--sp-surface-2);border:1px solid var(--sp-border);border-radius:8px;padding:8px 14px;text-align:center;">
              <div style="font-size:18px;font-weight:700;color:var(--sp-text);">${uniqueTickets}</div>
              <div style="font-size:10px;color:var(--sp-text-muted);">Chamados únicos</div>
            </div>
            <div style="background:var(--sp-surface-2);border:1px solid var(--sp-border);border-radius:8px;padding:8px 14px;text-align:center;">
              <div style="font-size:18px;font-weight:700;color:var(--sp-text);">${entries.length}</div>
              <div style="font-size:10px;color:var(--sp-text-muted);">Total ações</div>
            </div>
          </div>
          <table style="width:100%;border-collapse:collapse;font-size:11px;">
            <thead><tr style="background:var(--sp-surface-2);">
              <th style="padding:5px 8px;text-align:left;color:var(--sp-text-muted);font-weight:600;white-space:nowrap;">Hora</th>
              <th style="padding:5px 8px;text-align:left;color:var(--sp-text-muted);font-weight:600;white-space:nowrap;">Data</th>
              <th style="padding:5px 8px;text-align:left;color:var(--sp-text-muted);font-weight:600;">Chamado</th>
              <th style="padding:5px 8px;text-align:left;color:var(--sp-text-muted);font-weight:600;">Descrição</th>
              <th style="padding:5px 8px;text-align:left;color:var(--sp-text-muted);font-weight:600;">Ação</th>
              <th style="padding:5px 8px;text-align:left;color:var(--sp-text-muted);font-weight:600;">Detalhe</th>
              <th style="padding:5px 8px;text-align:left;color:var(--sp-text-muted);font-weight:600;">Usuário</th>
            </tr></thead>
            <tbody>${entries.slice().reverse().map((e, i) => {
              const desc = e.ticketSubject || DataRepository.triageCache.get(e.ticketId)?.subjectText || '';
              const detalhe = e.globalChangeId ? `→ Global #${Utils.escapeHtml(e.globalChangeId)}` : e.statusSCCDTo ? `→ ${Utils.escapeHtml(STATUS_SCCD_LABELS?.[e.statusSCCDTo] || e.statusSCCDTo)}` : e.transferredTo ? `→ ${Utils.escapeHtml(e.transferredTo)}` : e.assignedTo ? `→ ${Utils.escapeHtml(e.assignedTo)}` : '';
              return `<tr style="background:${i%2===0?'transparent':'var(--sp-surface-2)'};border-bottom:1px solid var(--sp-border);">
                <td style="padding:4px 8px;color:var(--sp-text);font-weight:600;white-space:nowrap;">${fmtTime(e.ts)}</td>
                <td style="padding:4px 8px;color:var(--sp-text-muted);white-space:nowrap;">${fmtDate(e.ts)}</td>
                <td style="padding:4px 8px;color:var(--sp-accent);white-space:nowrap;">#${Utils.escapeHtml(e.ticketId)}</td>
                <td style="padding:4px 8px;color:var(--sp-text);max-width:180px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;" title="${Utils.escapeHtml(desc)}">${Utils.escapeHtml(desc)}</td>
                <td style="padding:4px 8px;color:var(--sp-text);white-space:nowrap;">${Utils.escapeHtml(e.relevantWork)}</td>
                <td style="padding:4px 8px;color:var(--sp-text-muted);white-space:nowrap;">${detalhe}</td>
                <td style="padding:4px 8px;color:var(--sp-text-muted);white-space:nowrap;">${Utils.escapeHtml(e.user||'')}</td>
              </tr>`;
            }).join('')}
            </tbody>
          </table>`;
        if (content) content.innerHTML = summaryHtml;
        if (exportBtn) exportBtn.style.display = '';
        respFilteredEntries = entries;
      });
      backdrop.querySelector('#smax-resp-report-export-btn')?.addEventListener('click', () => Utils.exportActivityCsv(respFilteredEntries));

      // Send button
      backdrop.querySelector('#smax-resp-send-btn')?.addEventListener('click', commitAll);

      // Nova Discussão — editor independente, suporta chamado único e lote
      const newDiscEditor  = backdrop.querySelector('#smax-resp-new-disc-editor');
      const newDiscSendBtn = backdrop.querySelector('#smax-resp-new-disc-send');
      const newDiscStatus  = backdrop.querySelector('#smax-resp-new-disc-status');
      addImagePasteHandler(newDiscEditor); // colar prints/imagens na nova discussão

      if (newDiscSendBtn && newDiscEditor) {
        const setDiscStatus = (msg, color) => {
          if (newDiscStatus) { newDiscStatus.textContent = msg; newDiscStatus.style.color = color || '#6b7280'; }
        };

        newDiscSendBtn.addEventListener('click', async () => {
          const rawHtml = newDiscEditor.innerHTML.trim();
          if (!rawHtml || rawHtml === '<br>') { setDiscStatus('Escreva algo antes de enviar.', '#fca5a5'); return; }
          const bodyHtml = Utils.normalizeContentEditableHtml(rawHtml) || rawHtml;

          const commentTo = backdrop.querySelector('#smax-resp-new-disc-to')?.value || 'Agent';
          const purposeCode = backdrop.querySelector('#smax-resp-new-disc-purpose')?.value || 'StatusUpdate';
          const privacyRaw = commentTo === 'User' ? 'PUBLIC' : 'INTERNAL';
          const targets = selectedTicketIds.size > 0 ? [...selectedTicketIds] : (activeTicketId ? [activeTicketId] : []);
          if (!targets.length) { setDiscStatus('Nenhum chamado selecionado.', '#fca5a5'); return; }
          if (!prefs.enableRealWrites) { setDiscStatus('⚠️ Escritas reais desativadas.', '#facc15'); return; }

          newDiscSendBtn.disabled = true;
          let ok = 0, fail = 0;

          for (let i = 0; i < targets.length; i++) {
            setDiscStatus(`Enviando ${i + 1}/${targets.length}...`, '#93c5fd');
            try {
              const result = await Api.postDiscussion(targets[i], { bodyHtml, purposeCode, privacyRaw, commentTo });
              const outcome = Api.summarizeBulkOutcome(result);
              if (result?.skipped || outcome?.ok !== false) {
                ok++;
                // Inserção otimista no ticket ativo para feedback imediato
                if (targets[i] === activeTicketId) {
                  const entry = DataRepository.triageCache.get(activeTicketId);
                  if (entry) {
                    const newDisc = {
                      id: 'opt-' + Date.now(),
                      bodyRaw: bodyHtml,
                      bodyHtml: Utils.sanitizeRichText ? (Utils.sanitizeRichText(bodyHtml) || bodyHtml) : bodyHtml,
                      bodyText: '',
                      purposeCode: 'StatusUpdate',
                      privacyRaw,
                      createdTs: Date.now(),
                      submitterDisplay: prefs.myPersonName || '',
                      systemGenerated: false,
                    };
                    const updated = [...(entry.discussions || []), newDisc];
                    DataRepository.triageCache.set(activeTicketId, Object.assign({}, entry, { discussions: updated }));
                    renderDiscussions(updated);
                  }
                }
              } else {
                fail++;
              }
            } catch (e) {
              fail++;
              console.warn('[SMAX] nova discussão failed:', e);
            }
          }

          newDiscSendBtn.disabled = false;
          if (fail === 0) {
            newDiscEditor.innerHTML = '';
            setDiscStatus(`✓ ${ok} discussão(ões) enviada(s).`, '#4ade80');
            // Reload em background para sincronizar
            if (activeTicketId) loadTicket(activeTicketId);
          } else {
            setDiscStatus(`${ok} ok, ${fail} com erro.`, '#fca5a5');
          }
        });
      }

      // Botão de scripts de discussão
      backdrop.querySelector('#smax-resp-disc-scripts-btn')?.addEventListener('click', openDiscScriptPicker);
    };

    return { init, open, close };
  })();



  /* =========================================================
   * Templates — respostas reutilizáveis (localStorage)
   * =======================================================*/
  const Templates = (() => {
    const KEY_SOL  = 'smax_solutions_v2';
    const KEY_DISC = 'smax_discussions_v2';

    let _sharedSol = [], _sharedDisc = [];

    const setSharedScripts = (sol, disc) => {
      _sharedSol = Array.isArray(sol) ? sol : [];
      _sharedDisc = Array.isArray(disc) ? disc : [];
    };

    // Normaliza os dois formatos: { title, html } (nosso) e { title, content } (Felipe)
    const normalize = (arr) => arr.map(t => ({
      title: t.title || '',
      html: t.html || t.content || '',
      commentTo: t.commentTo || '',
      purposeCode: t.purposeCode || '',
      _shared: t._shared || false,
    }));

    // Migra dados do localStorage para GM_storage (evita quota exceeded)
    (() => {
      for (const key of [KEY_SOL, KEY_DISC]) {
        try {
          const lsVal = localStorage.getItem(key);
          if (lsVal) {
            const parsed = JSON.parse(lsVal);
            if (Array.isArray(parsed) && parsed.length > 0 && !GM_getValue(key, null)) {
              GM_setValue(key, lsVal);
            }
            localStorage.removeItem(key);
          }
        } catch {}
      }
    })();

    const load = (disc) => {
      try { const r = JSON.parse(GM_getValue(disc ? KEY_DISC : KEY_SOL, '[]')); return normalize(Array.isArray(r) ? r : []); }
      catch { return []; }
    };

    // Returns local + shared (shared appended, marked with _shared:true)
    const loadAll = (disc) => {
      const local = load(disc);
      const shared = normalize(disc ? _sharedDisc : _sharedSol).map(s => ({ ...s, _shared: true }));
      return [...local, ...shared];
    };
    // Salva sempre no formato { title, html } — usa GM_storage para evitar quota do localStorage
    const save = (disc, arr) => GM_setValue(disc ? KEY_DISC : KEY_SOL, JSON.stringify(normalize(arr)));

    const insertIntoEditor = (html) => {
      const ck = getPageCKEditor();
      if (ck) {
        const instances = Object.values(ck.instances || {});
        const focused = instances.find(i => i.focusManager?.hasFocus) || instances[instances.length - 1];
        if (focused) { focused.insertHtml(html); return true; }
      }
      const ed = document.querySelector('.cke_editable:focus, [contenteditable="true"]:focus');
      if (ed) { document.execCommand('insertHTML', false, html); return true; }
      return false;
    };

    let modalEl = null;
    let activeDisc = false;
    let editingIdx = null;

    const renderList = () => {
      const list = loadAll(activeDisc);
      const listEl = modalEl.querySelector('.smax-tpl-list');
      if (!listEl) return;

      listEl.innerHTML = list.length === 0
        ? `<div class="smax-tpl-empty">Nenhum script. Clique em "+ Novo" para criar.</div>`
        : list.map((t, i) => `
          <div class="smax-tpl-item" data-idx="${i}" data-shared="${t._shared ? '1' : ''}">
            <div class="smax-tpl-item-title">
              ${Utils.escapeHtml(t.title)}
              ${t._shared ? '<span style="margin-left:5px;font-size:9px;padding:1px 5px;border-radius:999px;background:var(--sp-primary-bg);color:var(--sp-accent);border:1px solid var(--sp-accent);vertical-align:middle;">☁️ Compartilhado</span>' : ''}
            </div>
            <div class="smax-tpl-item-preview">${Utils.escapeHtml((t.html || '').replace(/<[^>]+>/g, ' ').trim())}</div>
            ${!t._shared ? `<div class="smax-tpl-item-actions">
              <button class="smax-tpl-edit-btn" data-idx="${i}">Editar</button>
              <button class="smax-tpl-del-btn"  data-idx="${i}">Excluir</button>
            </div>` : ''}
          </div>
        `).join('');

      // Event delegation — um único listener na lista, evita acúmulo a cada renderList()
      if (!listEl._delegated) {
        listEl._delegated = true;
        listEl.addEventListener('click', (e) => {
          const editBtn = e.target.closest('.smax-tpl-edit-btn');
          if (editBtn) { openForm(parseInt(editBtn.dataset.idx, 10)); return; }
          const delBtn = e.target.closest('.smax-tpl-del-btn');
          if (delBtn) {
            const idx = parseInt(delBtn.dataset.idx, 10);
            const arr = load(activeDisc);
            if (confirm(`Excluir "${arr[idx]?.title}"?`)) {
              arr.splice(idx, 1);
              save(activeDisc, arr);
              renderList();
              hideForm();
            }
            return;
          }
          const item = e.target.closest('.smax-tpl-item');
          if (item) {
            const idx = parseInt(item.dataset.idx, 10);
            const tpl = loadAll(activeDisc)[idx];
            if (!tpl) return;
            if (!insertIntoEditor(tpl.html)) {
              navigator.clipboard?.writeText(tpl.html).catch(() => {});
              alert('Editor não encontrado — conteúdo copiado para a área de transferência.');
            }
            closeModal();
          }
        });
      }
    };

    const openForm = (idx = null) => {
      editingIdx = idx;
      const arr = load(activeDisc);
      const tpl = idx !== null ? arr[idx] : null;
      const formEl = modalEl.querySelector('.smax-tpl-form');
      const titleInput = formEl.querySelector('.smax-tpl-form-title');
      const htmlInput  = formEl.querySelector('.smax-tpl-form-html');
      titleInput.value = tpl ? tpl.title : '';
      htmlInput.value  = tpl ? tpl.html  : '';
      formEl.style.display = 'flex';
      titleInput.focus();
    };

    const hideForm = () => {
      editingIdx = null;
      const formEl = modalEl?.querySelector('.smax-tpl-form');
      if (formEl) formEl.style.display = 'none';
    };

    const saveForm = () => {
      const formEl = modalEl.querySelector('.smax-tpl-form');
      const title = (formEl.querySelector('.smax-tpl-form-title').value || '').trim();
      const html  = (formEl.querySelector('.smax-tpl-form-html').value  || '').trim();
      if (!title) { alert('Informe um título para o script.'); return; }
      const arr = load(activeDisc);
      if (editingIdx !== null) arr[editingIdx] = { title, html };
      else arr.push({ title, html });
      save(activeDisc, arr);
      hideForm();
      renderList();
    };

    const closeModal = () => {
      if (modalEl) modalEl.classList.remove('open');
    };

    const openModal = (preferDisc = false) => {
      if (!modalEl) buildModal();
      activeDisc = preferDisc;
      // Set active tab
      modalEl.querySelectorAll('.smax-tpl-tab').forEach(t => {
        t.classList.toggle('active', t.dataset.disc === String(preferDisc));
      });
      hideForm();
      renderList();
      modalEl.classList.add('open');
    };

    const buildModal = () => {
      modalEl = document.createElement('div');
      modalEl.id = 'smax-tpl-modal';
      modalEl.innerHTML = `
        <div id="smax-tpl-box">
          <h3>📋 Scripts de Respostas</h3>
          <div class="smax-tpl-tabs">
            <div class="smax-tpl-tab active" data-disc="false">Solução</div>
            <div class="smax-tpl-tab" data-disc="true">Discussão</div>
          </div>
          <div class="smax-tpl-list"></div>
          <button class="smax-tpl-add-btn">+ Novo script</button>
          <div class="smax-tpl-form" style="display:none;">
            <input class="smax-tpl-form-title" type="text" placeholder="Título do script">
            <textarea class="smax-tpl-form-html" placeholder="Conteúdo HTML (ou texto simples)"></textarea>
            <div class="smax-tpl-form-actions">
              <button class="smax-tpl-cancel-btn">Cancelar</button>
              <button class="smax-tpl-save-btn">Salvar</button>
            </div>
          </div>
          <div class="smax-tpl-footer">
            <button class="smax-tpl-close-btn">Fechar</button>
          </div>
        </div>
      `;
      document.body.appendChild(modalEl);

      // Tabs
      modalEl.querySelectorAll('.smax-tpl-tab').forEach(tab => {
        tab.addEventListener('click', () => {
          activeDisc = tab.dataset.disc === 'true';
          modalEl.querySelectorAll('.smax-tpl-tab').forEach(t => t.classList.toggle('active', t === tab));
          hideForm();
          renderList();
        });
      });

      // Add button
      modalEl.querySelector('.smax-tpl-add-btn').addEventListener('click', () => openForm(null));

      // Form buttons
      modalEl.querySelector('.smax-tpl-save-btn').addEventListener('click', saveForm);
      modalEl.querySelector('.smax-tpl-cancel-btn').addEventListener('click', hideForm);
      modalEl.querySelector('.smax-tpl-close-btn').addEventListener('click', closeModal);

      // Click outside box to close
      modalEl.addEventListener('click', (e) => { if (e.target === modalEl) closeModal(); });
    };

    const init = () => { /* botão externo removido — acesso via painel de configurações */ };

    return { init, openModal, load, loadAll, save, insertIntoEditor, setSharedScripts };
  })();

  /* =========================================================
   * SharedConfig — configuração compartilhada via GitHub JSON
   * Busca um arquivo JSON público e distribui equipes e scripts
   * para toda a equipe sem banco de dados.
   * =======================================================*/
  const SharedConfig = (() => {
    const CACHE_KEY = 'smax_shared_cache';
    const TTL_MS = 60 * 60 * 1000; // 1 hora

    let data = null;
    let fetchedAt = 0;
    let statusText = '';
    let isLoading = false;

    const loadCache = () => {
      try {
        const raw = GM_getValue(CACHE_KEY);
        if (!raw) return;
        const saved = JSON.parse(raw);
        data = saved.data || null;
        fetchedAt = saved.fetchedAt || 0;
      } catch {}
    };

    const saveCache = (d) => {
      try { GM_setValue(CACHE_KEY, JSON.stringify({ data: d, fetchedAt: Date.now() })); } catch {}
    };

    const _listeners = [];
    const onTeamsLoaded = (fn) => { if (typeof fn === 'function') _listeners.push(fn); };

    const applyToModules = () => {
      if (!data) return;
      const log = [];

      // --- Equipes ---
      if (Array.isArray(data.teams) && data.teams.length) {
        TeamsConfig.setSharedTeams(data.teams);
        DataRepository.ensurePeopleLoaded({ force: true });
        _listeners.forEach(fn => { try { fn(data.teams); } catch {} });
        log.push({ key: 'Equipes', detail: `${data.teams.length} equipe(s): ${data.teams.map(t => t.name || t.id).join(', ')}`, ok: true });
      } else if (data.teams !== undefined) {
        log.push({ key: 'Equipes', detail: 'recebido mas vazio', ok: false });
      }

      // --- Scripts ---
      if (data.scripts) {
        const solArr  = Array.isArray(data.scripts.sol)  ? data.scripts.sol  : [];
        const discArr = Array.isArray(data.scripts.disc) ? data.scripts.disc : [];
        Templates.setSharedScripts(solArr, discArr);
        log.push({ key: 'Scripts', detail: `${solArr.length} solução, ${discArr.length} discussão`, ok: solArr.length > 0 || discArr.length > 0 });
      }

      // --- Chaves de config compartilhada ---
      const SHARED_KEYS = ['nameGroups', 'ausentes', 'defaultGlobalChangeId', 'ackMessageTemplate'];
      let sharedApplied = false;

      SHARED_KEYS.forEach(key => {
        if (data[key] !== undefined) {
          prefs[key] = data[key];
          sharedApplied = true;

          if (key === 'nameGroups') {
            const groups = typeof data[key] === 'object' && data[key] ? data[key] : {};
            const count = Object.keys(groups).length;
            const totalPeople = Object.values(groups).reduce((s, arr) => s + (Array.isArray(arr) ? arr.length : 0), 0);
            log.push({ key: 'Grupos de nomes', detail: `${count} grupo(s), ${totalPeople} pessoa(s)`, ok: count > 0 });
          } else if (key === 'ausentes') {
            const arr = Array.isArray(data[key]) ? data[key] : [];
            log.push({ key: 'Ausentes', detail: arr.length ? arr.join(', ') : '(nenhum)', ok: true });
          } else if (key === 'defaultGlobalChangeId') {
            log.push({ key: 'ID Global padrão', detail: data[key] || '(vazio)', ok: !!data[key] });
          } else if (key === 'ackMessageTemplate') {
            const tpl = data[key] || '';
            log.push({ key: 'Msg. recebimento', detail: tpl ? `"${tpl.substring(0, 60)}${tpl.length > 60 ? '…' : ''}"` : '(vazia)', ok: !!tpl });
          }
        }
      });

      // --- Teams → teamsConfigRaw ---
      if (data.teams !== undefined) {
        prefs.teamsConfigRaw = typeof data.teams === 'string' ? data.teams : JSON.stringify(data.teams);
        sharedApplied = true;
      }

      // --- Assinaturas de equipe ---
      if (data.teamSignatures !== undefined && typeof data.teamSignatures === 'object') {
        prefs.teamSignaturesRaw = JSON.stringify(data.teamSignatures);
        sharedApplied = true;
        const sigEntries = Object.entries(data.teamSignatures).filter(([, v]) => v);
        log.push({ key: 'Assinaturas de equipe', detail: `${sigEntries.length} equipe(s): ${sigEntries.map(([k]) => k).join(', ') || '(nenhuma)'}`, ok: sigEntries.length > 0 });
      }

      if (sharedApplied) { savePrefs(); }

      // Log detalhado no console
      if (log.length) {
        console.group('[SMAX SharedConfig ADM] Configurações importadas (v' + (data._version || '?') + ')');
        log.forEach(l => console.log(`  ${l.ok ? '✓' : '—'} ${l.key}: ${l.detail}`));
        console.groupEnd();
      } else {
        console.log('[SMAX SharedConfig ADM] Nenhuma configuração importada.');
      }
    };

    const refresh = (force = false) => {
      const url = (prefs.sharedConfigUrl || '').trim();
      if (!url) { statusText = 'URL não configurada.'; return Promise.resolve(null); }
      if (!force && data && (Date.now() - fetchedAt) < TTL_MS) return Promise.resolve(data);

      isLoading = true;
      statusText = 'Buscando...';

      return new Promise((resolve) => {
        GM_xmlhttpRequest({
          method: 'GET',
          url: url + (url.includes('?') ? '&' : '?') + '_t=' + Date.now(),
          headers: { 'Cache-Control': 'no-cache' },
          timeout: 15000,
          onload: (res) => {
            isLoading = false;
            try {
              if (res.status !== 200) throw new Error(`HTTP ${res.status}`);
              const parsed = JSON.parse(res.responseText);
              // raw.githubusercontent.com tem cache de ~5 min: ignora versão mais antiga que a já conhecida
              if (data && (Number(parsed._version) || 0) < (Number(data._version) || 0)) {
                statusText = `✓ v${data._version} (servidor ainda com cópia antiga v${parsed._version || '?'})`;
                console.log('[SMAX SharedConfig] ignorando versão antiga do CDN:', parsed._version, '<', data._version);
                resolve(data);
                return;
              }
              data = parsed;
              fetchedAt = Date.now();
              saveCache(data);
              const now = new Date();
              const hm = `${String(now.getHours()).padStart(2,'0')}:${String(now.getMinutes()).padStart(2,'0')}`;
              const pubDate = data._updatedAt ? ` | publicado em ${data._updatedAt}` : '';
              statusText = `✓ v${data._version || '1'} — sincronizado às ${hm}${pubDate}`;
              console.log('[SMAX SharedConfig] carregado:', data._version, '| equipes:', (data.teams||[]).length, '| scripts sol:', (data.scripts?.sol||[]).length);
              applyToModules();
              resolve(data);
            } catch (e) {
              statusText = `Erro: ${e.message}`;
              console.warn('[SMAX SharedConfig]', e);
              resolve(data);
            }
          },
          onerror: () => { isLoading = false; statusText = 'Erro de rede (cache local em uso)'; resolve(data); },
          ontimeout: () => { isLoading = false; statusText = 'Timeout (cache local em uso)'; resolve(data); },
        });
      });
    };

    const init = () => {
      loadCache();
      if (data) {
        applyToModules(); // aplica cache imediatamente
        const ageMs = Date.now() - fetchedAt;
        if (ageMs > TTL_MS) {
          const ageMin = Math.round(ageMs / 60000);
          statusText = `⚠️ Cache desatualizado (${ageMin > 90 ? Math.round(ageMin / 60) + 'h' : ageMin + 'min'}) — atualizando...`;
        } else {
          const d = new Date(fetchedAt);
          const hm = `${String(d.getHours()).padStart(2,'0')}:${String(d.getMinutes()).padStart(2,'0')}`;
          const pubDate = data._updatedAt ? ` | publicado em ${data._updatedAt}` : '';
          statusText = `✓ v${data._version || '1'} — cache de ${hm}${pubDate}`;
        }
      }
      refresh();                  // atualiza em segundo plano (sem await)
    };

    // Scripts no formato compatível com o picker do ResponseHUD (nome/conteudo_bruto)
    const getScripts = (disc) => {
      if (!data?.scripts) return [];
      const arr = disc ? (data.scripts.disc || []) : (data.scripts.sol || []);
      return arr.map(s => ({
        ...s,
        _shared: true,
        nome: s.title || s.nome || '',
        conteudo_bruto: s.html || s.conteudo_bruto || '',
      }));
    };

    const getStatus = () => ({ text: statusText, loading: isLoading, fetchedAt });
    const get = () => data;

    const setData = (d) => {
      if (!d || typeof d !== 'object') return;
      data = d;
      fetchedAt = Date.now();
      saveCache(data);
      statusText = `✓ v${data._version || '1'} — publicado agora`;
      applyToModules();
    };

    return { init, refresh, get, setData, getStatus, getScripts, onTeamsLoaded };
  })();

  /* =========================================================
   * Boot
   * =======================================================*/
  const boot = () => {
    ThemeManager.init();
    SettingsPanel.init();
    ResponseHUD.init();
    Templates.init();
    SharedConfig.init();
    DataRepository.refreshQueueFromApi().catch(() => { });
    DataRepository.ensureSupportGroups().catch(() => { });
  };

  Utils.onDomReady(boot);
})();

// ═══════════════════════════════════════════════════════════════════════════
// ── eProc SMAX Bridge ────────────────────────────────────────────────────
// Roda no domínio do eProc. Recebe o número de processo via postMessage
// enviado pelo script SMAX e executa a consulta dentro da sessão ativa.
// ═══════════════════════════════════════════════════════════════════════════
if (window.location.hostname === 'eproc1g.tjsp.jus.br') {
  (function () {
    'use strict';

    const SMAX_ORIGIN = 'https://suporte.tjsp.jus.br';
    const STORAGE_KEY = 'eproc_smax_bridge_proc';
    const MSG_TYPE    = 'SMAX_CONSULTAR_PROCESSO';

    const normalizeCNJ = (s) => {
      const t = (s || '').trim();
      const d = t.replace(/\D/g, '');
      return d.length === 20
        ? `${d.slice(0,7)}-${d.slice(7,9)}.${d.slice(9,13)}.${d.slice(13,14)}.${d.slice(14,16)}.${d.slice(16,20)}`
        : t;
    };

    const tryConsultar = (processNumber) => {
      // Pesquisa rápida (barra superior — presente em todas as páginas do eProc)
      const quickSearch = document.querySelector('#txtNumProcessoPesquisaRapida');
      if (quickSearch) {
        const nativeSetter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set;
        if (nativeSetter) nativeSetter.call(quickSearch, processNumber);
        else quickSearch.value = processNumber;
        quickSearch.dispatchEvent(new Event('input',  { bubbles: true }));
        quickSearch.dispatchEvent(new Event('change', { bubbles: true }));
        console.log('[SMAX Bridge] Consultando via pesquisa rápida:', processNumber);
        setTimeout(() => {
          quickSearch.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', keyCode: 13, bubbles: true }));
          quickSearch.dispatchEvent(new KeyboardEvent('keypress', { key: 'Enter', code: 'Enter', keyCode: 13, bubbles: true }));
          quickSearch.dispatchEvent(new KeyboardEvent('keyup',   { key: 'Enter', code: 'Enter', keyCode: 13, bubbles: true }));
          // Fallback: submete o form pai se existir
          const form = quickSearch.closest('form');
          if (form) form.submit();
        }, 200);
        return true;
      }

      // Fallback: formulário de consulta interno (páginas específicas)
      const selectors = [
        '#txtNumProcesso', '#NumProcesso',
        'input[name="num_processo"]',
        'input[id*="Processo"][type="text"]',
        'input[name*="processo"][type="text"]',
      ];
      let input = null;
      for (const s of selectors) { input = document.querySelector(s); if (input) break; }
      if (!input) return false;

      const nativeSetter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set;
      if (nativeSetter) nativeSetter.call(input, processNumber);
      else input.value = processNumber;
      input.dispatchEvent(new Event('input',  { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));

      const keywords = ['pesquisar', 'consultar', 'buscar', 'localizar'];
      const candidates = [
        ...document.querySelectorAll('button[type="submit"]'),
        ...document.querySelectorAll('input[type="submit"]'),
        ...document.querySelectorAll('.infraButton'),
        ...document.querySelectorAll('.btn-primary'),
      ];
      let button = candidates.find(b => keywords.some(k => (b.textContent || b.value || '').toLowerCase().includes(k)));
      if (!button && candidates.length) button = candidates[0];
      if (!button) return false;

      console.log('[SMAX Bridge] Consultando via formulário interno:', processNumber);
      setTimeout(() => button.click(), 300);
      return true;
    };

    const consultarProcesso = (raw) => {
      const num = normalizeCNJ(raw);
      if (tryConsultar(num)) { sessionStorage.removeItem(STORAGE_KEY); return; }
      console.warn('[SMAX Bridge] Campo de pesquisa não encontrado. Número:', num);
      sessionStorage.removeItem(STORAGE_KEY);
    };

    // Listener postMessage (vindo do SMAX)
    window.addEventListener('message', (event) => {
      if (event.origin !== SMAX_ORIGIN) return;
      if (!event.data || event.data.type !== MSG_TYPE) return;
      console.log('[SMAX Bridge] Mensagem recebida:', event.data.num);
      consultarProcesso(event.data.num);
    });

    // Retomada após redirecionamento interno
    const run = () => {
      const pending = sessionStorage.getItem(STORAGE_KEY);
      if (!pending) return;
      // Só limpa o pending se a consulta foi bem-sucedida
      if (tryConsultar(pending)) sessionStorage.removeItem(STORAGE_KEY);
    };

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', run);
    else run();

    console.log('[SMAX Bridge] Aguardando mensagens do SMAX...');
  })();
}

