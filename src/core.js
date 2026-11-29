/* NormaPronta — motor de formatação ABNT
 * NBR 14724:2024 (errata 2025), NBR 6023:2025, NBR 10520:2023, NBR 6024:2012, NBR 6027:2012, NBR 6028:2021
 * Funciona no navegador (DOMParser/XMLSerializer/JSZip globais) e no Node (injetados).
 */
(function (root) {
  'use strict';
  const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
  const R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  const CM = 567; // twips por cm (aprox.)

  const PPR_ORDER = ['pStyle','keepNext','keepLines','pageBreakBefore','framePr','widowControl','numPr','suppressLineNumbers','pBdr','shd','tabs','suppressAutoHyphens','kinsoku','wordWrap','overflowPunct','topLinePunct','autoSpaceDE','autoSpaceDN','bidi','adjustRightInd','snapToGrid','spacing','ind','contextualSpacing','mirrorIndents','suppressOverlap','jc','textDirection','textAlignment','textboxTightWrap','outlineLvl','divId','cnfStyle','rPr','sectPr','pPrChange'];
  const RPR_ORDER = ['rStyle','rFonts','b','bCs','i','iCs','caps','smallCaps','strike','dstrike','outline','shadow','emboss','imprint','noProof','snapToGrid','vanish','webHidden','color','spacing','w','kern','position','sz','szCs','highlight','u','effect','bdr','shd','fitText','vertAlign','rtl','cs','em','lang','eastAsianLayout','specVanish','oMath'];
  const SECT_ORDER = ['headerReference','footerReference','footnotePr','endnotePr','type','pgSz','pgMar','paperSrc','pgBorders','lnNumType','pgNumType','cols','formProt','vAlign','noEndnote','titlePg','textDirection','bidi','rtlGutter','docGrid','printerSettings','sectPrChange'];
  const STYLE_ORDER = ['name','aliases','basedOn','next','link','autoRedefine','hidden','uiPriority','semiHidden','unhideWhenUsed','qFormat','locked','personal','personalCompose','personalReply','rsid','pPr','rPr','tblPr','trPr','tcPr','tblStylePr'];
  const KEEP_FONTS = /symbol|wingdings|webdings|cambria math|math/i;

  const MESES = { janeiro:'jan.', fevereiro:'fev.', 'março':'mar.', marco:'mar.', abril:'abr.', maio:'maio', junho:'jun.', julho:'jul.', agosto:'ago.', setembro:'set.', outubro:'out.', novembro:'nov.', dezembro:'dez.' };

  const PRE_TITLES = /^(RESUMO|ABSTRACT|RESUMEN|R[ÉE]SUM[ÉE]|SUM[ÁA]RIO|AGRADECIMENTOS?|LISTA D[EO]S? .+|ERRATA|DEDICAT[ÓO]RIA|EP[ÍI]GRAFE|FOLHA DE APROVA[ÇC][ÃA]O)$/i;
  const POST_TITLES = /^(REFER[ÊE]NCIAS?( BIBLIOGR[ÁA]FICAS?)?|REFERENCIA[LIS]* BIBLIOGR[ÁA]FICOS?|BIBLIOGRAFIA|GLOSS[ÁA]RIO|AP[ÊE]NDICES?(\s+[A-Z])?(\s*[–—-].*)?|ANEXOS?(\s+[A-Z])?(\s*[–—-].*)?|[ÍI]NDICE)$/i;
  const REF_TITLE = /^(REFER[ÊE]NCIAS?( BIBLIOGR[ÁA]FICAS?)?|REFERENCIA[LIS]* BIBLIOGR[ÁA]FICOS?|BIBLIOGRAFIA)$/i;
  const REF_WRONG = /^(\d{1,2}(?:\.\d{1,2})*\s+)?(REFER[ÊE]NCIAS?\s+BIBLIOGR[ÁA]FICAS?|REFERENCIA[LIS]*\s+BIBLIOGR[ÁA]FICOS?|REFER[ÊE]NCIA)$/i;
  const CAPTION = /^(Figura|Tabela|Quadro|Gr[áa]fico|Ilustra[çc][ãa]o|Fotografia|Mapa|Desenho|Esquema|Fluxograma|Organograma|Imagem|Diagrama|Planta|Retrato|Prancha|Lâmina)\s+\d+/i;
  const SOURCE = /^(Fonte|Fontes|Nota|Notas|Legenda)\s*:/i;
  const SOURCE_SELF = /^(Fonte|Fontes)\s*:\s*(o\s+|a\s+)?(pr[óo]prio\s+|pr[óo]pria\s+)?(autor|autora|autores|autoras|autoria\s+pr[óo]pria|elaborad[oa]\s+pel[oa]s?\s+(pr[óo]pri[oa]s?\s+)?autor(a|es|as)?|dados\s+da\s+pesquisa\s+\(?autor)[^.]*\.?\s*$/i;

  function deaccent(s) { return s.normalize('NFD').replace(/[̀-ͯ]/g, ''); }

  // ---------- utilidades XML ----------
  function kids(el, name) {
    const out = [];
    if (!el) return out;
    for (let n = el.firstChild; n; n = n.nextSibling) if (n.nodeType === 1 && n.localName === name && n.namespaceURI === W) out.push(n);
    return out;
  }
  function kid(el, name) { return kids(el, name)[0] || null; }
  function all(el, name) { return Array.from(el.getElementsByTagNameNS(W, name)); }
  function attr(el, name) { return el ? el.getAttributeNS(W, name) || el.getAttribute('w:' + name) : null; }
  function mk(doc, name, attrs) {
    const e = doc.createElementNS(W, 'w:' + name);
    if (attrs) for (const k in attrs) if (attrs[k] !== undefined && attrs[k] !== null) e.setAttributeNS(W, 'w:' + k, String(attrs[k]));
    return e;
  }
  function insertOrdered(parent, el, order) {
    const idx = order.indexOf(el.localName);
    for (let n = parent.firstChild; n; n = n.nextSibling) {
      if (n.nodeType !== 1) continue;
      const j = order.indexOf(n.localName);
      if (j > idx) { parent.insertBefore(el, n); return el; }
    }
    parent.appendChild(el);
    return el;
  }
  function setProp(parent, name, attrs, order) {
    kids(parent, name).forEach(n => parent.removeChild(n));
    return insertOrdered(parent, mk(parent.ownerDocument, name, attrs), order);
  }
  function delProp(parent, name) { kids(parent, name).forEach(n => parent.removeChild(n)); }
  function ensure(parent, name, order) {
    let e = kid(parent, name);
    if (!e) { e = mk(parent.ownerDocument, name); if (order) insertOrdered(parent, e, order); else parent.insertBefore(e, parent.firstChild); }
    return e;
  }
  function pPr(p) { return ensure(p, 'pPr'); }
  function runs(p) { return all(p, 'r').filter(r => !hasAncestor(r, 'pPr')); }
  function hasAncestor(n, name) { for (let a = n.parentNode; a; a = a.parentNode) if (a.localName === name) return true; return false; }
  function ancestor(n, name) { for (let a = n.parentNode; a; a = a.parentNode) if (a.localName === name) return a; return null; }
  function textNodes(p) { return all(p, 't').filter(t => !hasAncestor(t, 'del')); }
  function pText(p) { return textNodes(p).map(t => t.textContent).join(''); }
  function hasDrawing(p) { return all(p, 'drawing').length + all(p, 'pict').length + p.getElementsByTagName('m:oMath').length > 0; }

  // Edição de texto preservando runs: aplica fn ao texto concatenado com mesmo comprimento
  function mapChars(p, start, end, fn) {
    let pos = 0;
    for (const t of textNodes(p)) {
      const s = t.textContent, a = pos, b = pos + s.length;
      if (b > start && a < end) {
        const i0 = Math.max(0, start - a), i1 = Math.min(s.length, end - a);
        t.textContent = s.slice(0, i0) + fn(s.slice(i0, i1)) + s.slice(i1);
      }
      pos = b;
    }
  }
  function setPreserve(t) { t.setAttribute('xml:space', 'preserve'); }

  // Divide um run em [antes][alvo][depois] e devolve o run do alvo
  function splitRun(r, t, i0, i1) {
    const doc = r.ownerDocument, s = t.textContent;
    const mkRun = (txt) => {
      const nr = r.cloneNode(true);
      // mantém só rPr e um único t
      for (let n = nr.firstChild; n;) { const nx = n.nextSibling; if (n.nodeType === 1 && n.localName !== 'rPr') nr.removeChild(n); n = nx; }
      const nt = mk(doc, 't'); nt.textContent = txt; setPreserve(nt); nr.appendChild(nt); return nr;
    };
    if (kids(r, 't').length !== 1) return null;
    const parent = r.parentNode;
    const before = s.slice(0, i0), mid = s.slice(i0, i1), after = s.slice(i1);
    const mr = mkRun(mid);
    if (before) parent.insertBefore(mkRun(before), r);
    parent.insertBefore(mr, r);
    if (after) parent.insertBefore(mkRun(after), r);
    parent.removeChild(r);
    return mr;
  }

  // ---------- estilos ----------
  function fontAttrs(font) { return { ascii: font, hAnsi: font, cs: font, eastAsia: font }; }

  function fixStyles(sdoc, o, rep) {
    const styles = sdoc.documentElement;
    const dd = ensure(styles, 'docDefaults', ['docDefaults', 'latentStyles', 'style']);
    const rprD = ensure(ensure(dd, 'rPrDefault', ['rPrDefault', 'pPrDefault']), 'rPr');
    setProp(rprD, 'rFonts', fontAttrs(o.font), RPR_ORDER);
    setProp(rprD, 'sz', { val: o.SZ }, RPR_ORDER); setProp(rprD, 'szCs', { val: o.SZ }, RPR_ORDER);
    setProp(rprD, 'lang', { val: 'pt-BR', eastAsia: 'en-US', bidi: 'ar-SA' }, RPR_ORDER);
    const pprD = ensure(ensure(dd, 'pPrDefault', ['rPrDefault', 'pPrDefault']), 'pPr');
    setProp(pprD, 'spacing', { after: 0, line: o.LINE, lineRule: 'auto' }, PPR_ORDER);

    const byName = {};
    for (const st of kids(styles, 'style')) {
      const nm = (attr(kid(st, 'name'), 'val') || '').toLowerCase();
      byName[nm] = st;
      // fontes: tirar fontes de tema e cores de todos os estilos
      const rpr = kid(st, 'rPr');
      if (rpr) {
        const rf = kid(rpr, 'rFonts');
        if (rf && !KEEP_FONTS.test(attr(rf, 'ascii') || '')) setProp(rpr, 'rFonts', fontAttrs(o.font), RPR_ORDER);
        if (attr(st, 'type') !== 'character' || !/hyperlink/i.test(nm)) delProp(rpr, 'color');
      }
    }
    rep.styleIndex = {};
    for (const st of kids(styles, 'style')) {
      rep.styleIndex[attr(st, 'styleId')] = { name: (attr(kid(st, 'name'), 'val') || '').toLowerCase(), outline: attr(kid(kid(st, 'pPr'), 'outlineLvl'), 'val'), basedOn: attr(kid(st, 'basedOn'), 'val') };
    }
    function upsert(id, name, type, build) {
      let st = byName[name.toLowerCase()];
      if (!st) {
        st = mk(sdoc, 'style', { type, styleId: id });
        styles.appendChild(st);
        insertOrdered(st, mk(sdoc, 'name', { val: name }), STYLE_ORDER);
        byName[name.toLowerCase()] = st;
      }
      delProp(st, 'pPr'); delProp(st, 'rPr');
      const ppr = insertOrdered(st, mk(sdoc, 'pPr'), STYLE_ORDER);
      const rpr = insertOrdered(st, mk(sdoc, 'rPr'), STYLE_ORDER);
      setProp(rpr, 'rFonts', fontAttrs(o.font), RPR_ORDER);
      setProp(rpr, 'color', { val: '000000' }, RPR_ORDER);
      build(ppr, rpr, st);
      return attr(st, 'styleId');
    }
    const ids = {};
    ids.normal = upsert('Normal', 'Normal', 'paragraph', (ppr, rpr) => {
      setProp(ppr, 'spacing', { before: 0, after: 0, line: o.LINE, lineRule: 'auto' }, PPR_ORDER);
      setProp(ppr, 'jc', { val: 'both' }, PPR_ORDER);
      setProp(rpr, 'sz', { val: o.SZ }, RPR_ORDER); setProp(rpr, 'szCs', { val: o.SZ }, RPR_ORDER);
    });
    // NBR 6024: primária MAIÚSC+negrito; secundária MAIÚSC; terciária negrito; quaternária normal; quinária itálico
    const H = o.HEAD;
    ids.h = [null];
    for (let lv = 1; lv <= 5; lv++) {
      ids.h[lv] = upsert('Heading' + lv, 'heading ' + lv, 'paragraph', (ppr, rpr, st) => {
        delProp(st, 'basedOn'); delProp(st, 'next');
        insertOrdered(st, mk(sdoc, 'basedOn', { val: ids.normal }), STYLE_ORDER);
        insertOrdered(st, mk(sdoc, 'next', { val: ids.normal }), STYLE_ORDER);
        if (!kid(st, 'qFormat')) insertOrdered(st, mk(sdoc, 'qFormat'), STYLE_ORDER);
        setProp(ppr, 'keepNext', null, PPR_ORDER); setProp(ppr, 'keepLines', null, PPR_ORDER);
        setProp(ppr, 'spacing', { before: lv === 1 ? 0 : o.LINE, after: o.LINE, line: o.LINE, lineRule: 'auto' }, PPR_ORDER);
        setProp(ppr, 'ind', { left: 0, firstLine: 0 }, PPR_ORDER);
        setProp(ppr, 'jc', { val: H[lv].center ? 'center' : 'left' }, PPR_ORDER);
        setProp(ppr, 'outlineLvl', { val: lv - 1 }, PPR_ORDER);
        if (H[lv].b) { setProp(rpr, 'b', null, RPR_ORDER); setProp(rpr, 'bCs', null, RPR_ORDER); } else { setProp(rpr, 'b', { val: 0 }, RPR_ORDER); setProp(rpr, 'bCs', { val: 0 }, RPR_ORDER); }
        setProp(rpr, 'i', { val: H[lv].i ? 1 : 0 }, RPR_ORDER); setProp(rpr, 'iCs', { val: H[lv].i ? 1 : 0 }, RPR_ORDER);
        setProp(rpr, 'caps', { val: H[lv].caps ? 1 : 0 }, RPR_ORDER);
        setProp(rpr, 'sz', { val: o.SZ }, RPR_ORDER); setProp(rpr, 'szCs', { val: o.SZ }, RPR_ORDER);
      });
    }
    ids.pre = upsert('ABNTTituloSemIndicativo', 'ABNT Título sem indicativo', 'paragraph', (ppr, rpr, st) => {
      insertOrdered(st, mk(sdoc, 'basedOn', { val: ids.normal }), STYLE_ORDER);
      setProp(ppr, 'keepNext', null, PPR_ORDER);
      setProp(ppr, 'spacing', { before: 0, after: o.LINE, line: o.LINE, lineRule: 'auto' }, PPR_ORDER);
      setProp(ppr, 'ind', { left: 0, firstLine: 0 }, PPR_ORDER);
      setProp(ppr, 'jc', { val: 'center' }, PPR_ORDER);
      setProp(rpr, 'b', null, RPR_ORDER); setProp(rpr, 'caps', null, RPR_ORDER);
    });
    upsert('FootnoteText', 'footnote text', 'paragraph', (ppr, rpr) => {
      setProp(ppr, 'spacing', { before: 0, after: 0, line: 240, lineRule: 'auto' }, PPR_ORDER);
      setProp(ppr, 'jc', { val: 'both' }, PPR_ORDER);
      setProp(rpr, 'sz', { val: o.SM }, RPR_ORDER); setProp(rpr, 'szCs', { val: o.SM }, RPR_ORDER);
    });
    upsert('Caption', 'caption', 'paragraph', (ppr, rpr) => {
      setProp(ppr, 'spacing', { before: 0, after: 0, line: 240, lineRule: 'auto' }, PPR_ORDER);
      setProp(rpr, 'sz', { val: o.SM }, RPR_ORDER); setProp(rpr, 'szCs', { val: o.SM }, RPR_ORDER);
      setProp(rpr, 'i', { val: 0 }, RPR_ORDER);
    });
    // TOC 1..5 (NBR 6027): mesma grafia dos títulos
    ids.toc = [null];
    for (let lv = 1; lv <= 5; lv++) {
      ids.toc[lv] = upsert('TOC' + lv, 'toc ' + lv, 'paragraph', (ppr, rpr, st) => {
        insertOrdered(st, mk(sdoc, 'basedOn', { val: ids.normal }), STYLE_ORDER);
        setProp(ppr, 'tabs', null, PPR_ORDER);
        const tabs = kid(ppr, 'tabs'); tabs.appendChild(mk(sdoc, 'tab', { val: 'right', leader: 'dot', pos: 9061 }));
        setProp(ppr, 'spacing', { before: 0, after: 0, line: o.LINE, lineRule: 'auto' }, PPR_ORDER);
        setProp(ppr, 'ind', { left: 0, firstLine: 0 }, PPR_ORDER);
        setProp(ppr, 'jc', { val: 'left' }, PPR_ORDER);
        if (H[lv].b) setProp(rpr, 'b', null, RPR_ORDER);
        if (H[lv].i) setProp(rpr, 'i', null, RPR_ORDER);
        if (H[lv].caps) setProp(rpr, 'caps', null, RPR_ORDER);
      });
    }
    return ids;
  }

  // ---------- classificação ----------
  function headingLevelFromStyle(p, rep) {
    const ps = attr(kid(kid(p, 'pPr'), 'pStyle'), 'val');
    let ol = attr(kid(kid(p, 'pPr'), 'outlineLvl'), 'val');
    if (ol !== null && ol !== '' && +ol < 9) return +ol + 1;
    let id = ps, guard = 0;
    while (id && rep.styleIndex[id] && guard++ < 6) {
      const s = rep.styleIndex[id];
      let m = s.name.match(/^(heading|t[íi]tulo)\s*(\d)$/);
      if (m) return Math.min(5, +m[2]);
      if (s.outline !== null && s.outline !== '' && +s.outline < 9) return Math.min(5, +s.outline + 1);
      id = s.basedOn;
    }
    return 0;
  }
  function isBoldPara(p) {
    const rs = runs(p).filter(r => kids(r, 't').some(t => t.textContent.trim()));
    if (!rs.length) return false;
    return rs.every(r => { const b = kid(kid(r, 'rPr'), 'b'); return b && attr(b, 'val') !== '0' && attr(b, 'val') !== 'false'; });
  }
  // nome próprio sugestivamente feminino (heurística de terminação + lista)
  const FEM_LIST = /^(beatriz|isabel|raquel|rute|ruth|ester|esther|lourdes|in[êe]s|mercedes|carmen|ingrid|miriam|mirian|lilian|vivian|abigail|iris|[íi]ris|ketlen|kelly|nicole|nathalie|joyce|grace|ellen|helen|karen|evelyn|jennifer|rachel|sarah|deborah|dalila|yasmin|jasmin|thais|tha[íi]s|la[íi]s|lais|ma[íi]s|mais|ana[íi]s|denise|alice|clarice|berenice|eunice|irene|marlene|darlene|ivone|yvone|simone|aline|elaine|ruth|luz|flor|miriam|noemi|nair|zuleide|adelaide|neide|cleide|aparecida|lucimar|rosimar|edinalva)$/i;
  const MASC_A = /^(luca|lucca|joshua|nicola|mustafa|isaia|jeremia|batista|jonatha|garcia|costa|souza|sousa|silva|moura|rocha|cunha|vieira|pereira|oliveira|ferreira)$/i;
  function isFeminineName(n) {
    const w = deaccent(String(n).toLowerCase());
    if (FEM_LIST.test(w) || FEM_LIST.test(String(n).toLowerCase())) return true;
    if (MASC_A.test(w)) return false;
    return /a$/.test(w) || /(iane|ane|ine|ice|elle|ele|eire|lene|zete|sete|ete)$/.test(w) && !/^(rene|jose|alexandre|felipe|filipe|andre|henrique|rique|jorge|ete)$/.test(w);
  }
  function isUpper(s) { return s === s.toUpperCase() && /\p{L}/u.test(s); }

  // ---------- fotos soltas → tabela organizada ----------
  const WPNS_ = 'http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing';
  const ANS_ = 'http://schemas.openxmlformats.org/drawingml/2006/main';
  function planFigureTable(blk) {
    const imgs = [], caps = [], srcs = [];
    for (const p of blk) {
      // imagens (fotos), na ordem do documento; caixas de texto viram fontes
      const drs = Array.from(p.getElementsByTagNameNS(W, 'drawing')).filter(d => !ancestorEl(d, 'Fallback'));
      for (const d of drs) {
        const isPic = d.getElementsByTagNameNS('http://schemas.openxmlformats.org/drawingml/2006/picture', 'pic').length > 0;
        const tb = Array.from(d.getElementsByTagNameNS(W, 'txbxContent'));
        if (isPic) {
          const host = d.firstElementChild || Array.from(d.childNodes).find(n => n.nodeType === 1);
          const ph = host && host.getElementsByTagNameNS(WPNS_, 'positionH')[0];
          let hx = 0; if (ph) { const al = ph.getElementsByTagNameNS(WPNS_, 'align')[0], of = ph.getElementsByTagNameNS(WPNS_, 'posOffset')[0]; hx = al ? (/right/.test(al.textContent) ? 9e9 : /center/.test(al.textContent) ? 4e9 : 0) : (of ? +of.textContent : 0); }
          imgs.push({ d, hx, p });
        } else if (tb.length) {
          const t = tb.map(x => all(x, 't').map(n => n.textContent).join('')).join(' ').trim();
          if (t) t.split(/\s{3,}/).map(z => z.trim()).filter(Boolean).forEach(z => srcs.push(z));
        }
      }
      // texto do próprio parágrafo, fora das caixas
      const own = all(p, 't').filter(t => !ancestor(t, 'txbxContent')).map(t => t.textContent).join('').trim();
      if (!own) continue;
      const parts = own.split(/\s{3,}/).map(z => z.trim()).filter(Boolean);
      for (const z of parts) {
        if (/^(Figura|Figuras|Foto|Fotografia|Imagem|Quadro|Gr[áa]fico)s?\s+\d/i.test(z)) caps.push(z);
        else if (/^(acervo|fonte|elaborad|arquivo|autor)/i.test(z)) srcs.push(z);
        else return null; // texto corrido no meio: não mexe
      }
    }
    if (!imgs.length || !caps.length) return null;
    // ordena pares lado a lado (mesmo parágrafo ou vizinhos) da esquerda para a direita
    for (let i = 0; i + 1 < imgs.length; i += 2) if (imgs[i].p === imgs[i + 1].p && imgs[i].hx > imgs[i + 1].hx) { const t = imgs[i]; imgs[i] = imgs[i + 1]; imgs[i + 1] = t; }
    // cada legenda leva 1 foto, ou 2 quando for “Figuras 18 e 19”
    const groups = []; let k = 0;
    for (const c of caps) { const n = /^figuras\s+\d+\s*(e|a|,)\s*\d+/i.test(c) ? 2 : 1; if (k + n > imgs.length) return null; groups.push({ cap: c, imgs: imgs.slice(k, k + n).map(x => x.d) }); k += n; }
    if (k !== imgs.length) return null;
    const totalSlots = groups.reduce((a, g) => a + g.imgs.length, 0);
    const uniq = [...new Set(srcs.map(z => z.replace(/\.$/, '')))];
    let si = 0; groups.forEach(g => { g.srcs = g.imgs.map(() => srcs.length === totalSlots ? srcs[si++] : (uniq.length === 1 ? uniq[0] : (srcs[si++] || ''))); });
    return { groups };
  }
  function ancestorEl(n, local) { for (let x = n.parentNode; x; x = x.parentNode) if (x.localName === local) return x; return null; }
  function toInline(doc, d, maxEmu) {
    const host = Array.from(d.childNodes).find(n => n.nodeType === 1); if (!host) return;
    const ext = host.getElementsByTagNameNS(WPNS_, 'extent')[0];
    let cx = ext ? +ext.getAttribute('cx') : 0, cy = ext ? +ext.getAttribute('cy') : 0;
    if (cx > maxEmu) { cy = Math.round(cy * maxEmu / cx); cx = maxEmu; }
    const inl = doc.createElementNS(WPNS_, 'wp:inline');
    ['distT', 'distB', 'distL', 'distR'].forEach(a => inl.setAttribute(a, '0'));
    const e = doc.createElementNS(WPNS_, 'wp:extent'); e.setAttribute('cx', String(cx)); e.setAttribute('cy', String(cy)); inl.appendChild(e);
    const keep = ['docPr', 'cNvGraphicFramePr'];
    keep.forEach(n => { const el = host.getElementsByTagNameNS(WPNS_, n)[0]; if (el) inl.appendChild(el); });
    const g = host.getElementsByTagNameNS(ANS_, 'graphic')[0]; if (g) inl.appendChild(g);
    // tamanho também na própria imagem
    if (g) { const xf = g.getElementsByTagNameNS(ANS_, 'ext')[0]; if (xf) { xf.setAttribute('cx', String(cx)); xf.setAttribute('cy', String(cy)); } }
    d.replaceChild(inl, host);
  }
  function buildFigureTable(doc, plan, o) {
    const TW = 11906 - o.MAR.left - o.MAR.right, col = Math.floor(TW / 2), maxEmu = Math.round((col - 280) / 567 * 360000);
    const el = (n, attrs) => mk(doc, n, attrs);
    const tbl = el('tbl'); const tp = el('tblPr');
    tp.appendChild(el('tblW', { w: TW, type: 'dxa' })); tp.appendChild(el('jc', { val: 'center' }));
    const bd = el('tblBorders'); ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].forEach(b => bd.appendChild(el(b, { val: 'nil' }))); tp.appendChild(bd);
    tp.appendChild(el('tblLayout', { type: 'fixed' }));
    tbl.appendChild(tp); const gr = el('tblGrid'); gr.appendChild(el('gridCol', { w: col })); gr.appendChild(el('gridCol', { w: TW - col })); tbl.appendChild(gr);
    const cellP = (content, kind) => {
      const p = el('p'), pp = el('pPr'); pp.appendChild(el('keepNext')); pp.appendChild(el('spacing', { before: kind === 'cap' ? 120 : 0, after: kind === 'src' ? 200 : 0, line: 240, lineRule: 'auto' })); pp.appendChild(el('jc', { val: 'center' })); p.appendChild(pp);
      if (typeof content === 'string') { const r = el('r'); const rp = el('rPr'); if (kind === 'cap') rp.appendChild(el('b')); rp.appendChild(el('sz', { val: o.SM })); rp.appendChild(el('szCs', { val: o.SM })); r.appendChild(rp); const t = el('t'); t.setAttribute('xml:space', 'preserve'); t.textContent = content; r.appendChild(t); p.appendChild(r); }
      else if (content) { const r = el('r'); r.appendChild(content); p.appendChild(r); }
      return p;
    };
    const cell = (paras, span) => { const tc = el('tc'), pr = el('tcPr'); pr.appendChild(el('tcW', { w: span ? TW : col, type: 'dxa' })); if (span) pr.appendChild(el('gridSpan', { val: 2 })); pr.appendChild(el('vAlign', { val: 'bottom' })); tc.appendChild(pr); (paras.length ? paras : [cellP('', 'img')]).forEach(p => tc.appendChild(p)); return tc; };
    const row = cells => { const tr = el('tr'), trp = el('trPr'); trp.appendChild(el('cantSplit')); tr.appendChild(trp); cells.forEach(c => tr.appendChild(c)); return tr; };
    const gs = plan.groups.slice();
    while (gs.length) {
      let left, right, merged = false;
      if (gs[0].imgs.length === 2) { left = gs.shift(); merged = true; }
      else { left = gs.shift(); if (gs.length && gs[0].imgs.length === 1) right = gs.shift(); }
      const items = merged ? [{ d: left.imgs[0], s: left.srcs[0] }, { d: left.imgs[1], s: left.srcs[1] }] : [{ d: left.imgs[0], s: left.srcs[0], cap: left.cap }].concat(right ? [{ d: right.imgs[0], s: right.srcs[0], cap: right.cap }] : []);
      items.forEach(it => toInline(doc, it.d, maxEmu));
      if (merged) tbl.appendChild(row([cell([cellP(left.cap, 'cap')], true)]));
      else tbl.appendChild(row(items.length === 2 ? items.map(it => cell([cellP(it.cap, 'cap')])) : [cell([cellP(items[0].cap, 'cap')], true)]));
      if (items.length === 2) tbl.appendChild(row(items.map(it => cell([cellP(it.d, 'img')]))));
      else tbl.appendChild(row([cell([cellP(items[0].d, 'img')], true)]));
      if (items.length === 2) tbl.appendChild(row(items.map(it => cell([cellP(it.s || '', 'src')]))));
      else tbl.appendChild(row([cell([cellP(items[0].s || '', 'src')], true)]));
    }
    return tbl;
  }

  // largura aproximada de um texto em fonte 12 (cm): maiúsculas ~0,27 cm, demais ~0,2 cm
  function estWidthCm(t, caps) { let w = 0; for (const ch of t) w += /\s/.test(ch) ? 0.11 : (caps || /[A-ZÀ-Ý0-9]/.test(ch)) ? 0.27 : 0.2; return w; }

  function classifyHeading(p, text, rep) {
    const t = text.trim();
    if (!t || t.length > 160) return null;
    const lvStyle = headingLevelFromStyle(p, rep);
    const bare = t.replace(/[.:]\s*$/, '').trim();
    if (PRE_TITLES.test(bare) && (isUpper(bare) || lvStyle || isBoldPara(p))) return { kind: 'pre', level: 1 };
    const bareNoNum = bare.replace(/^\d{1,2}(?:\.\d{1,2})*\s+/, '');
    if (bareNoNum !== bare && REF_TITLE.test(bareNoNum) && (isUpper(bareNoNum) || lvStyle || isBoldPara(p))) return { kind: 'post', level: 1, refs: true };
    if (POST_TITLES.test(bare) && (isUpper(bare.split(/\s+[–—-]\s+/)[0]) || lvStyle || isBoldPara(p))) return { kind: 'post', level: 1, refs: REF_TITLE.test(bare) };
    const t0 = t.length < 100 ? t.replace(/\s*[.:]$/, '') : t;
    // “CAPÍTULO 1 – INTRODUÇÃO”: trata como seção primária 1 (a troca do texto fica como sugestão)
    const mc = t0.match(/^CAP[ÍI]TULO\s+(\d{1,2}|[IVXL]{1,6})\b\s*[-–—:.]?\s*(.*)$/i);
    if (mc && t0.length < 120 && (lvStyle || isBoldPara(p) || isUpper(t0))) {
      const rn = s => { const v = { I: 1, V: 5, X: 10, L: 50 }; let n = 0; s = s.toUpperCase(); for (let i = 0; i < s.length; i++) { const a = v[s[i]], b = v[s[i + 1]] || 0; n += a < b ? -a : a; } return n; };
      return { kind: 'num', level: 1, number: String(/^\d/.test(mc[1]) ? +mc[1] : rn(mc[1])), chapter: true, styled: !!lvStyle };
    }
    const m = t0.match(/^(\d{1,2}(?:\.\d{1,2}){0,4})(?:\.\s*|\s*[-–—)]\s*|\s+)(\p{L}.*)$/u);
    if (m && !/[.;,?!]$/.test(t0) && m[2].length < 140 && /^\p{Lu}/u.test(m[2])) {
      const lv = m[1].split('.').length;
      if (lvStyle || isBoldPara(p) || isUpper(m[2]) || t.length < 90) return { kind: 'num', level: lv, number: m[1], styled: !!lvStyle };
    }
    if (lvStyle) return { kind: 'style', level: lvStyle };
    if (/^(\d+\s*[.\-–—)]?\s*)?INTRODU[ÇC][ÃA]O$/i.test(bare)) return { kind: 'style', level: 1 };
    // linha curta toda em negrito, sem pontuação final: título sem número ou subtítulo (decidido depois)
    if (isBoldPara(p) && t.length <= 90 && !/[.;,:]$/.test(t) && !/:\s/.test(t) && !CAPTION.test(t) && !SOURCE.test(t) && /\p{L}{3}/u.test(t))
      return { kind: 'boldline', level: 1, caps: isUpper(t) };
    return null;
  }

  // ---------- formatação de parágrafo ----------
  function cleanRuns(p, o, size) {
    for (const r of runs(p)) {
      const rpr = kid(r, 'rPr'); if (!rpr && !size) continue;
      const rp = rpr || ensure(r, 'rPr');
      const rf = kid(rp, 'rFonts');
      if (rf && !KEEP_FONTS.test(attr(rf, 'ascii') || '') && !kid(r, 'sym')) delProp(rp, 'rFonts');
      delProp(rp, 'color'); delProp(rp, 'highlight'); delProp(rp, 'shd'); delProp(rp, 'kern'); delProp(rp, 'spacing'); delProp(rp, 'w');
      const isRefMark = kid(rp, 'vertAlign') || /FootnoteReference|EndnoteReference/i.test(attr(kid(rp, 'rStyle'), 'val') || '');
      if (size && !isRefMark) { setProp(rp, 'sz', { val: size }, RPR_ORDER); setProp(rp, 'szCs', { val: size }, RPR_ORDER); }
      else if (!isRefMark) { delProp(rp, 'sz'); delProp(rp, 'szCs'); }
      // hiperlinks: ABNT não pede azul/sublinhado nas referências
      if (ancestor(r, 'hyperlink')) { const rs = kid(rp, 'rStyle'); if (rs && /hyperlink|link/i.test(attr(rs, 'val'))) { rp.removeChild(rs); delProp(rp, 'u'); } }
    }
  }
  function stripRunEmphasisForHeading(p) {
    for (const r of runs(p)) {
      const rp = kid(r, 'rPr'); if (!rp) continue;
      ['b', 'bCs', 'i', 'iCs', 'caps', 'smallCaps', 'u', 'sz', 'szCs', 'color', 'rFonts', 'highlight'].forEach(n => delProp(rp, n));
    }
  }
  function setPara(p, cfg) {
    const pp = pPr(p);
    if (cfg.style !== undefined) { if (cfg.style) setProp(pp, 'pStyle', { val: cfg.style }, PPR_ORDER); else delProp(pp, 'pStyle'); }
    if (cfg.keepNext) setProp(pp, 'keepNext', null, PPR_ORDER); else if (cfg.keepNext === false) delProp(pp, 'keepNext');
    if (cfg.pageBreak) setProp(pp, 'pageBreakBefore', null, PPR_ORDER); else if (cfg.pageBreak === false) delProp(pp, 'pageBreakBefore');
    if (cfg.spacing) setProp(pp, 'spacing', Object.assign({ lineRule: 'auto' }, cfg.spacing), PPR_ORDER);
    if (cfg.ind) setProp(pp, 'ind', cfg.ind, PPR_ORDER);
    if (cfg.ind === null) delProp(pp, 'ind');
    if (cfg.jc) setProp(pp, 'jc', { val: cfg.jc }, PPR_ORDER);
    if (cfg.outline === null) delProp(pp, 'outlineLvl');
    delProp(pp, 'shd'); delProp(pp, 'pBdr'); delProp(pp, 'contextualSpacing');
    const mark = kid(pp, 'rPr');
    if (mark) { delProp(mark, 'rFonts'); delProp(mark, 'color'); if (cfg.size) { setProp(mark, 'sz', { val: cfg.size }, RPR_ORDER); setProp(mark, 'szCs', { val: cfg.size }, RPR_ORDER); } else { delProp(mark, 'sz'); delProp(mark, 'szCs'); } }
  }
  function isPageBreakOnly(p) {
    if (pText(p).trim() || hasDrawing(p)) return false;
    return all(p, 'br').some(b => attr(b, 'type') === 'page') || !!kid(kid(p, 'pPr'), 'pageBreakBefore');
  }
  function isEmpty(p) {
    if (pText(p).trim() || hasDrawing(p)) return false;
    if (kid(kid(p, 'pPr'), 'sectPr')) return false;
    if (all(p, 'fldChar').length || all(p, 'instrText').length || all(p, 'footnoteReference').length || all(p, 'object').length) return false;
    if (all(p, 'br').some(b => attr(b, 'type') === 'page')) return false;
    return true;
  }
  function firstTextEdit(p, re, rep) {
    const ts = textNodes(p);
    const t = ts.find(x => x.textContent.length);
    if (!t) return false;
    const before = t.textContent; const after = before.replace(re, rep);
    if (after !== before) { t.textContent = after; setPreserve(t); return true; }
    return false;
  }
  function trimTrailingDot(p) {
    const ts = textNodes(p).filter(t => t.textContent.trim());
    const t = ts[ts.length - 1]; if (!t) return false;
    const s = t.textContent; const n = s.replace(/\s*[.:]\s*$/, '');
    if (n !== s && !/\b(et al|etc|p|v|n)$/i.test(n)) { t.textContent = n; return true; }
    return false;
  }
  function replaceAllText(p, text) {
    const ts = textNodes(p); if (!ts.length) return;
    ts[0].textContent = text; setPreserve(ts[0]);
    for (let i = 1; i < ts.length; i++) ts[i].textContent = '';
  }

  // ---------- referências (NBR 6023:2025) ----------
  function parseAuthors(text) {
    // devolve [{s,e}] intervalos de sobrenomes a pôr em MAIÚSCULAS, e o fim do bloco de autoria
    const spans = []; let i = 0; const L = text.length;
    for (let guard = 0; guard < 25 && i < L; guard++) {
      while (text[i] === ' ') i++;
      if (/^et al\.?/i.test(text.slice(i))) break;
      const comma = text.indexOf(',', i);
      if (comma < 0 || comma - i > 60) break;
      const surname = text.slice(i, comma);
      if (!/^\p{Lu}[\p{L}'’\- ]*$/u.test(surname) || surname.trim().split(/\s+/).length > 4) break;
      spans.push({ s: i, e: comma });
      // nomes
      let j = comma + 1, end = -1, next = -1;
      while (j < L) {
        while (text[j] === ' ') j++;
        let k = j; while (k < L && !/[ ;]/.test(text[k])) k++;
        let tok = text.slice(j, k);
        if (text[k] === ';') { next = k + 1; break; }
        if (!tok) { end = j; break; }
        if (/\.$/.test(tok)) {
          const core = tok.replace(/\.$/, '');
          const isInit = /^\p{Lu}(\.?-?\p{Lu})?$/u.test(core) || /^\p{Lu}\.\p{Lu}$/u.test(core);
          if (!isInit) { end = k; break; }
          // inicial: continua se o próximo também for inicial ou partícula
          let m = k; while (text[m] === ' ') m++;
          let q = m; while (q < L && !/[ ;]/.test(text[q])) q++;
          const nx = text.slice(m, q);
          if (text[q] === ';' && /^\p{Lu}\.?$/u.test(nx.replace(/\.$/, ''))) { j = m; continue; }
          if (/^(\p{Lu}\.)+(-\p{Lu}\.)?;?$/u.test(nx) || /^(de|da|do|dos|das|e)$/i.test(nx)) { j = m; continue; }
          end = k; break;
        }
        j = k; if (j - comma > 80) { end = -2; break; }
      }
      if (end === -2) { spans.pop(); break; }
      if (next > 0) { i = next; continue; }
      break;
    }
    return spans;
  }
  function titleCase(w) { return w.toLowerCase().replace(/(^|[\s\-'’])(\p{L})/gu, (m, a, b) => a + b.toUpperCase()).replace(/\b(De|Da|Do|Dos|Das|E)\b/g, x => x.toLowerCase()); }

  function fixReference(p, rep) {
    let changed = [];
    const text = pText(p);
    const spans = parseAuthors(text);
    for (const sp of spans) {
      const seg = text.slice(sp.s, sp.e);
      if (seg !== seg.toUpperCase()) { mapChars(p, sp.s, sp.e, s => s.toUpperCase()); changed.push('autoria em maiúsculas'); }
      rep.surnames.add(deaccent(seg.trim().toUpperCase()));
      seg.trim().split(/\s+/).forEach(w => w.length > 2 && rep.surnames.add(deaccent(w.toUpperCase())));
    }
    if (!spans.length) {
      const m = text.match(/^([^.]{2,90})\./);
      if (m && m[1] === m[1].toUpperCase() && /\p{L}{2}/u.test(m[1])) { /* entidade já em maiúsculas */ }
      else rep.refNoAuthor.push(text.slice(0, 70));
    }
    for (const t of textNodes(p)) {
      let s = t.textContent, o = s;
      s = s.replace(/<\s*((?:https?:\/\/|www\.)[^>\s]+)\s*>/gi, '$1');
      s = s.replace(/Dispon[ií]vel\s+(em|no\s+site|na\s+internet|on-?line)\s*:?\s*/gi, 'Disponível em: ');
      s = s.replace(/Acess(?:o|ado)\s+(?:em|no\s+dia)\s*:?\s*/gi, 'Acesso em: ');
      s = s.replace(/(Acesso em: )(\d{1,2})(?:º)?\s*(?:de\s+)?(janeiro|fevereiro|março|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro)\s*(?:de\s+)?(\d{4})/gi,
        (m, a, d, mes, y) => a + (+d) + ' ' + MESES[mes.toLowerCase()] + ' ' + y);
      s = s.replace(/(Acesso em: )(\d{1,2})\/(\d{1,2})\/(\d{4})/g, (m, a, d, mo, y) => a + (+d) + ' ' + Object.values(MESES).filter((v, i, arr) => arr.indexOf(v) === i)[+mo - 1] + ' ' + y);
      s = s.replace(/\bdoi\s*:\s*/gi, 'DOI: ').replace(/DOI: (?:https?:\/\/)?(?:dx\.)?doi\.org\//gi, 'DOI: https://doi.org/');
      s = s.replace(/\s{2,}/g, ' ');
      if (s !== o) { t.textContent = s; setPreserve(t); changed.push('elementos complementares'); }
    }
    const hasEmph = runs(p).some(r => { const rp = kid(r, 'rPr'); return rp && (kid(rp, 'b') || kid(rp, 'i')) && kids(r, 't').some(t => t.textContent.trim()); });
    if (!hasEmph && spans.length) rep.refNoEmph.push(text.slice(0, 70));
    return changed.length > 0;
  }

  // ---------- citações (NBR 10520:2023) ----------
  // substitui no texto inteiro do parágrafo, mesmo quando o trecho está dividido em vários pedaços (runs)
  function replaceAcross(p, re, fn) {
    const ts = all(p, 't').filter(t => !ancestor(t, 'txbxContent')); if (!ts.length) return 0;
    const offs = []; let full = ''; ts.forEach(t => { offs.push(full.length); full += t.textContent; });
    const hits = [];
    full.replace(re, (...m) => { const idx = m[m.length - 2], r = fn(...m); if (r !== m[0]) hits.push([idx, idx + m[0].length, r]); return m[0]; });
    const nodeAt = pos => { let i = 0; while (i + 1 < ts.length && offs[i + 1] <= pos) i++; return i; };
    for (const [a, b, r] of hits.slice().reverse()) {
      const i = nodeAt(a), j = nodeAt(Math.max(a, b - 1));
      if (i === j) { const t = ts[i].textContent; ts[i].textContent = t.slice(0, a - offs[i]) + r + t.slice(b - offs[i]); }
      else { ts[i].textContent = ts[i].textContent.slice(0, a - offs[i]) + r; for (let k = i + 1; k < j; k++) ts[k].textContent = ''; ts[j].textContent = ts[j].textContent.slice(b - offs[j]); }
      ts[i].setAttribute('xml:space', 'preserve'); ts[j].setAttribute('xml:space', 'preserve');
    }
    return hits.length;
  }
  function fixCitations(p, rep) {
    let n = 0;
    for (const t of textNodes(p)) {
      let s = t.textContent, o = s;
      // (SILVA, 2020, p. 3) -> (Silva, 2020, p. 3) ; também 'SILVA; SOUZA, 2019'
      s = s.replace(/\(([^()]{2,200}?\d{4}[a-z]?[^()]*)\)/g, (m, inner) => '(' + inner.replace(/\b(\p{Lu}[\p{Lu}'’\-]+(?:\s+\p{Lu}[\p{Lu}'’\-]+){0,3})\b/gu, (w) => { if (rep.surnames.has(deaccent(w)) || rep.surnames.has(deaccent(w.split(/\s+/)[0]))) { rep.diag.citUpper++; return titleCase(w); } return w; }) + ')');
      // narrativa: SILVA (2020) / SILVA et al. (2020)
      s = s.replace(/\b(\p{Lu}[\p{Lu}'’\-]{2,})(\s+et\s+al\.?)?(\s*\(\d{4})/gu, (m, w, ea, rest) => (rep.surnames.has(deaccent(w)) ? (rep.diag.citUpper++, titleCase(w)) : w) + (ea || '') + rest);
      s = s.replace(/\bet\s+al\b\.?/g, 'et al.').replace(/\bet al\.\./g, 'et al.');

      if (s !== o) { t.textContent = s; setPreserve(t); n++; }
    }
    // itálico em et al. e apud
    for (const t of textNodes(p)) {
      const r = t.parentNode; if (r.localName !== 'r') continue;
      const rp = kid(r, 'rPr'); if (rp && kid(rp, 'i')) continue;
      const m = t.textContent.match(/\bet al\.|\bapud\b/);
      if (!m) continue;
      const mr = splitRun(r, t, m.index, m.index + m[0].length);
      if (mr) { setProp(ensure(mr, 'rPr', null), 'i', null, RPR_ORDER); n++; rep.diag.citItalic++; return n + fixCitations(p, rep); }
    }
    return n;
  }

  // ---------- documento principal ----------
  function bodyParas(body) { return all(body, 'p'); }

  function makeHeaderXml(o) {
    const tag = /^bottom/.test(o.pageNumPos) ? 'ftr' : 'hdr', jc = /center/.test(o.pageNumPos) ? 'center' : 'right';
    return ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<w:hdr xmlns:w="' + W + '" xmlns:r="' + R + '"><w:p><w:pPr><w:jc w:val="' + jc + '"/><w:spacing w:before="0" w:after="0" w:line="240" w:lineRule="auto"/><w:ind w:firstLine="0"/></w:pPr>' +
      '<w:r><w:rPr><w:sz w:val="20"/><w:szCs w:val="20"/></w:rPr><w:fldChar w:fldCharType="begin"/></w:r>' +
      '<w:r><w:rPr><w:sz w:val="20"/><w:szCs w:val="20"/></w:rPr><w:instrText xml:space="preserve"> PAGE </w:instrText></w:r>' +
      '<w:r><w:rPr><w:sz w:val="20"/><w:szCs w:val="20"/></w:rPr><w:fldChar w:fldCharType="separate"/></w:r>' +
      '<w:r><w:rPr><w:sz w:val="20"/><w:szCs w:val="20"/></w:rPr><w:t>1</w:t></w:r>' +
      '<w:r><w:rPr><w:sz w:val="20"/><w:szCs w:val="20"/></w:rPr><w:fldChar w:fldCharType="end"/></w:r></w:p></w:hdr>').replace(/w:hdr/g, 'w:' + tag);
  }

  function fixSect(sp, o, keepRef) {
    kids(sp, 'headerReference').concat(kids(sp, 'footerReference')).forEach(n => { if (!(keepRef && keepRef(n))) sp.removeChild(n); });
    if (!kids(sp, 'headerReference').length && !kids(sp, 'footerReference').length) delProp(sp, 'titlePg');
    const old = kid(sp, 'pgSz');
    const land = old && attr(old, 'orient') === 'landscape';
    setProp(sp, 'pgSz', land ? { w: 16838, h: 11906, orient: 'landscape' } : { w: 11906, h: 16838 }, SECT_ORDER);
    // anverso: esquerda/superior 3 cm; direita/inferior 2 cm
    setProp(sp, 'pgMar', { top: o.MAR.top, right: o.MAR.right, bottom: o.MAR.bottom, left: o.MAR.left, header: Math.max(567, Math.min(1134, o.MAR.top - 400)), footer: Math.max(567, Math.min(1134, o.MAR.bottom - 400)), gutter: 0 }, SECT_ORDER);
    delProp(sp, 'pgNumType');
    const cl = kids(sp, 'cols'); if (cl.some(c => +attr(c, 'num') > 1 || kids(c, 'col').length) || cl.length > 1) { cl.forEach(c => sp.removeChild(c)); insertOrdered(sp, mk(sp.ownerDocument, 'cols', { space: 708 }), SECT_ORDER); }
  }

  // ---------- diagnóstico (estado original, antes de formatar) ----------
  function snapshotStyles(sdoc) {
    const S = sdoc.documentElement, out = { font: '', sz: 0, line: 0, rule: '', after: 0, jc: '', first: 0 };
    const dd = kid(S, 'docDefaults');
    const take = (rpr, ppr) => {
      const rf = kid(rpr, 'rFonts');
      if (rf) { const f = attr(rf, 'ascii') || (attr(rf, 'asciiTheme') ? '(tema)' : ''); if (f) out.font = f; }
      const sz = kid(rpr, 'sz'); if (sz) out.sz = +attr(sz, 'val');
      const sp = kid(ppr, 'spacing');
      if (sp) { if (attr(sp, 'line')) { out.line = +attr(sp, 'line'); out.rule = attr(sp, 'lineRule') || 'auto'; } if (attr(sp, 'after')) out.after = +attr(sp, 'after'); }
      const jc = kid(ppr, 'jc'); if (jc) out.jc = attr(jc, 'val');
      const ind = kid(ppr, 'ind'); if (ind && attr(ind, 'firstLine')) out.first = +attr(ind, 'firstLine');
    };
    if (dd) take(kid(kid(dd, 'rPrDefault'), 'rPr'), kid(kid(dd, 'pPrDefault'), 'pPr'));
    const normal = kids(S, 'style').find(st => attr(st, 'type') === 'paragraph' && (attr(st, 'default') === '1' || attr(st, 'styleId') === 'Normal'));
    if (normal) take(kid(normal, 'rPr'), kid(normal, 'pPr'));
    if (!out.font || out.font === '(tema)') out.font = out.font || '(tema)';
    if (!out.sz) out.sz = 20;
    if (!out.line) { out.line = 240; out.rule = 'auto'; }
    if (!out.jc) out.jc = 'left';
    return out;
  }
  const OK_FONT = /^(times new roman|arial)$/i;
  function paraDeviations(p, base, o) {
    const pp = kid(p, 'pPr');
    const sp = kid(pp, 'spacing'), jc = kid(pp, 'jc'), ind = kid(pp, 'ind');
    const line = sp && attr(sp, 'line') ? +attr(sp, 'line') : base.line;
    const rule = sp && attr(sp, 'line') ? (attr(sp, 'lineRule') || 'auto') : base.rule;
    const after = sp && attr(sp, 'after') ? +attr(sp, 'after') : base.after;
    const before = sp && attr(sp, 'before') ? +attr(sp, 'before') : 0;
    const align = jc ? attr(jc, 'val') : base.jc;
    const first = ind && attr(ind, 'firstLine') ? +attr(ind, 'firstLine') : (ind && attr(ind, 'hanging') ? -attr(ind, 'hanging') : base.first);
    const r = runs(p).find(r => kids(r, 't').some(t => t.textContent.trim()));
    const rp = r ? kid(r, 'rPr') : null;
    const rf = kid(rp, 'rFonts');
    const font = rf ? (attr(rf, 'ascii') || (attr(rf, 'asciiTheme') ? '(tema)' : base.font)) : base.font;
    const sz = kid(rp, 'sz') ? +attr(kid(rp, 'sz'), 'val') : base.sz;
    return {
      font: !OK_FONT.test(font) || sz !== o.SZ,
      spacing: rule !== 'auto' || Math.abs(line - o.LINE) > 12 || after > 40 || before > 40,
      align: align !== 'both' && align !== 'distribute',
      indent: Math.abs(first - o.IND) > 40
    };
  }

  function derive(o) {
    const n = (v, d) => (typeof v === 'number' && isFinite(v) ? v : d);
    o.SZ = Math.round(n(o.fontSize, 12) * 2); o.SM = Math.round(n(o.smallSize, 10) * 2);
    o.LINE = Math.round(240 * n(o.lineSpacing, 1.5));
    const m = o.margins || {};
    o.MAR = { top: Math.round(n(m.top, 3) * CM), left: Math.round(n(m.left, 3) * CM), bottom: Math.round(n(m.bottom, 2) * CM), right: Math.round(n(m.right, 2) * CM) };
    o.IND = o.indent === false ? 0 : Math.round(n(o.indentCm, 1.25) * CM);
    o.QIND = o.longQuoteIndent === false ? 0 : Math.round(n(o.quoteIndentCm, 4) * CM);
    o.REFLINE = Math.round(240 * n(o.refsLine, 1)); o.REFAFTER = o.refsGap === false ? 0 : 240;
    const H = Array.isArray(o.headings) ? o.headings : [];
    const def = [null, { b: 1, caps: 1 }, { caps: 1 }, { b: 1 }, {}, { i: 1 }];
    o.HEAD = def.map((d, i) => i ? Object.assign({}, d, H[i] || {}) : null);
    return o;
  }
  async function formatDocx(zip, opts, env) {
    const o = Object.assign({ font: 'Times New Roman', indent: true, longQuoteIndent: true, refsSort: true, refsFix: true, citations: true, removeBlank: true, pageBreaks: true, figAlign: 'center', fixSource: true, pageNumbers: true, hasCover: true,
      fontSize: 12, smallSize: 10, lineSpacing: 1.5, margins: { top: 3, left: 3, bottom: 2, right: 2 }, indentCm: 1.25, quoteIndentCm: 4, pageNumPos: 'top-right',
      headings: [null, { b: 1, caps: 1 }, { caps: 1 }, { b: 1 }, {}, { i: 1 }], refsLine: 1, refsGap: true, refsAlign: 'left', sourceText: 'Fonte: elaborado pelo próprio autor.' }, opts || {});
    derive(o);
    const DP = env.DOMParser, XS = env.XMLSerializer;
    const parse = s => new DP().parseFromString(s, 'application/xml');
    const ser = d => new XS().serializeToString(d);
    const rep = { changes: {}, warnings: [], notes: [], suggest: [], detect: { multiTitle: 0, footLong: 0, cip: false, floatFigs: 0 }, surnames: new Set(), refNoAuthor: [], refNoEmph: [], words: 0, stats: {},
      diag: { pageSize: false, margins: false, marginsTxt: '', paraTotal: 0, paraWrong: 0, paraFont: 0, paraSpacing: 0, paraAlign: 0, paraIndent: 0,
        headings: 0, headNoStyle: 0, citUpper: 0, citItalic: 0, quotes: 0, figs: 0, refs: 0, refsOrder: false, refNoEmph: 0, pageNum: 'ok', blank: 0, capitulo: 0, defaultFont: '' } };
    const inc = (k, n = 1) => { rep.changes[k] = (rep.changes[k] || 0) + n; };

    const docFile = zip.file('word/document.xml');
    if (!docFile) throw new Error('Arquivo .docx inválido (word/document.xml não encontrado).');
    // cabeçalhos/rodapés que têm imagem (logotipo da instituição) e não têm número de página: mantidos na capa
    const logoRels = new Set();
    try {
      const rx = zip.file('word/_rels/document.xml.rels') ? await zip.file('word/_rels/document.xml.rels').async('string') : '';
      for (const m of rx.matchAll(/<Relationship\b[^>]*>/g)) {
        const id = (m[0].match(/Id="([^"]+)"/) || [])[1], tg = (m[0].match(/Target="([^"]+)"/) || [])[1];
        if (!id || !tg || !/(header|footer)\d*\.xml$/.test(tg)) continue;
        const f = zip.file('word/' + tg.replace(/^\/?word\//, '').replace(/^\//, ''));
        const x = f ? await f.async('string') : '';
        if (/<w:drawing|<w:pict/.test(x) && !/\bPAGE\b/.test(x)) logoRels.add(id);
      }
    } catch (e) { }
    const isLogoRef = r => logoRels.has(r.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id') || attr(r, 'id'));
    const keepLogoRefs = sp => kids(sp, 'headerReference').concat(kids(sp, 'footerReference')).forEach(r => { if (!logoRels.has(r.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id') || attr(r, 'id'))) r.parentNode.removeChild(r); });
    const doc = parse(await docFile.async('string'));
    let stylesXml = zip.file('word/styles.xml') ? await zip.file('word/styles.xml').async('string') :
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles xmlns:w="' + W + '"/>';
    const sdoc = parse(stylesXml);
    const base = snapshotStyles(sdoc);
    rep.diag.defaultFont = base.font + ' ' + (base.sz / 2).toString().replace('.', ',');
    // margens e papel originais
    {
      const bs = kid(kid(doc.documentElement, 'body'), 'sectPr');
      const sz = kid(bs, 'pgSz'), mg = kid(bs, 'pgMar');
      if (sz) { const w = +attr(sz, 'w'), h = +attr(sz, 'h'); const a = Math.min(w, h), b = Math.max(w, h); if (Math.abs(a - 11906) > 60 || Math.abs(b - 16838) > 60) rep.diag.pageSize = true; }
      if (mg) {
        const v = ['top', 'left', 'bottom', 'right'].map(k => +attr(mg, k));
        const want = [o.MAR.top, o.MAR.left, o.MAR.bottom, o.MAR.right];
        if (v.some((x, i) => Math.abs(x - want[i]) > 30)) { rep.diag.margins = true; rep.diag.marginsTxt = v.map(x => (x / CM).toFixed(1).replace('.0', '').replace('.', ',')).join(' / ') + ' cm'; }
      } else rep.diag.margins = true;
      // numeração original
      const files = Object.keys(zip.files);
      const hasPage = async re => { for (const f of files.filter(f => re.test(f))) { if (/PAGE/.test(await zip.file(f).async('string'))) return true; } return false; };
      if (await hasPage(/^word\/footer[^/]*\.xml$/)) rep.diag.pageNum = 'rodape';
      else if (!(await hasPage(/^word\/header[^/]*\.xml$/))) rep.diag.pageNum = 'nenhuma';
    }
    const ids = fixStyles(sdoc, o, rep);
    inc('Fonte ' + o.font + ' 12 e entrelinha 1,5 como padrão');

    const body = kid(doc.documentElement, 'body');
    const paras = bodyParas(body);
    rep.words = paras.reduce((a, p) => a + (pText(p).match(/\S+/g) || []).length, 0);

    // sumário digitado à mão: linhas logo após "SUMÁRIO" que terminam com número de página
    const manualToc = new Map();
    {
      const TOCLINE = /^(\d{1,2}(?:\.\d{1,2}){0,4})?\.?\s*(?:[-–—)]\s*)?(\p{L}.{0,160}?)[\s.…·_\-]*?(\d{1,4})$/u;
      const si = paras.findIndex(p => !ancestor(p, 'tbl') && /^SUM[AÁ]RIO$/i.test(pText(p).trim()));
      if (si >= 0) {
        for (let j = si + 1; j < paras.length; j++) {
          const p = paras[j]; if (ancestor(p, 'tbl') || ancestor(p, 'txbxContent')) break;
          const t = pText(p).replace(/\t/g, ' ').trim();
          if (!t) { if (kid(kid(p, 'pPr'), 'sectPr') && manualToc.size) break; continue; }
          const m = t.match(TOCLINE); if (!m) break;
          manualToc.set(p, { num: m[1] || '', label: m[2].replace(/[\s.…·_\-]+$/, ''), page: m[3] });
          if (kid(kid(p, 'pPr'), 'sectPr')) break;
        }
        if (manualToc.size < 2) manualToc.clear();
      }
    }
    // figuras flutuantes (imagens/caixas de texto posicionadas): o bloco é mantido como o aluno montou
    const floatBlocks = [];
    {
      const WPNS = 'http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing';
      const isFloat = p => p.getElementsByTagNameNS(WPNS, 'anchor').length > 0 || all(p, 'pict').some(pi => /position:\s*absolute/i.test(Array.from(pi.getElementsByTagName('*')).map(e => e.getAttribute('style') || '').join(';')));
      const flat = paras.filter(p => !ancestor(p, 'txbxContent'));
      const top = flat.filter(p => !ancestor(p, 'tbl'));
      const near = p => { const t = pText(p).trim(); return !t || CAPTION.test(t) || SOURCE.test(t) || /^acervo|^fonte|^figuras?\s+\d/i.test(t) || hasDrawing(p); };
      let i = 0;
      while (i < top.length) {
        if (!isFloat(top[i])) { i++; continue; }
        let a = i, b = i;
        // estende o bloco enquanto houver figuras, legendas, fontes ou linhas vazias (até 4 sem figura)
        for (let j = i + 1, gap = 0; j < top.length && gap <= 4; j++) { if (isFloat(top[j])) { b = j; gap = 0; } else if (near(top[j])) gap++; else break; }
        while (b + 1 < top.length && near(top[b + 1]) && pText(top[b + 1]).trim() && b - i < 60) b++;
        for (let k = 0; k < 2 && a - 1 >= 0 && near(top[a - 1]); k++) a--;
        for (let k = a; k <= b; k++) top[k]._layout = true;
        floatBlocks.push(top.slice(a, b + 1));
        i = b + 1;
      }
      // opcional (com o “sim” do operador): reorganiza cada bloco numa tabela sem bordas — legenda, foto e fonte
      for (const blk of floatBlocks) {
        const plan = planFigureTable(blk);
        if (!plan) continue;
        rep.detect.floatFigs++;
        if (!o.fixFloatFigs) continue;
        const tbl = buildFigureTable(doc, plan, o);
        blk[0].parentNode.insertBefore(tbl, blk[0]);
        const after = mk(doc, 'p'); blk[0].parentNode.insertBefore(after, blk[0]);
        blk.forEach(x => { x._layout = false; if (x.parentNode) x.parentNode.removeChild(x); });
        inc('Fotos reorganizadas em tabela: legenda em cima, foto e fonte embaixo, lado a lado (NBR 14724:2024)');
      }
      if (o.fixFloatFigs) paras.splice(0, paras.length, ...bodyParas(body));
    }

    // margens originais por seção: compensa recuos usados para simular margens (ex.: capa com margem 0)
    const sectDelta = new Map();
    {
      const bodySect = kid(body, 'sectPr'); let group = [];
      const flush = sp => {
        const mg = kid(sp, 'pgMar'); if (!mg) { group = []; return; }
        const dl = o.MAR.left - (+attr(mg, 'left') || 0), dr = o.MAR.right - (+attr(mg, 'right') || 0);
        group.forEach(p => sectDelta.set(p, { dl, dr })); group = [];
      };
      paras.forEach(p => { if (ancestor(p, 'tbl') || ancestor(p, 'txbxContent')) return; group.push(p); const sp = kid(kid(p, 'pPr'), 'sectPr'); if (sp) flush(sp); });
      if (bodySect) flush(bodySect);
    }
    const TEXTW = 11906 - o.MAR.left - o.MAR.right;
    const fixIndents = p => {
      const ind = kid(kid(p, 'pPr'), 'ind'); if (!ind) return;
      const d = sectDelta.get(p) || { dl: 0, dr: 0 };
      const get = ks => { for (const k of ks) { const v = attr(ind, k); if (v !== null && v !== '') return [k, +v]; } return null; };
      const L = get(['left', 'start']), Rr = get(['right', 'end']);
      let l = L ? L[1] : 0, r = Rr ? Rr[1] : 0, changed = false;
      if (d.dl > 200 && L && l > 0) { l = Math.max(0, l - d.dl); changed = true; }
      if (d.dr > 200 && Rr && r > 0) { r = Math.max(0, r - d.dr); changed = true; }
      if (l + r > TEXTW * 0.6) { l = 0; r = 0; changed = true; }
      if (!changed) return;
      if (L) ind.setAttributeNS(W, 'w:' + L[0], String(l));
      if (Rr) ind.setAttributeNS(W, 'w:' + Rr[0], String(r));
      inc('Recuos da capa e folha de rosto ajustados às novas margens');
    };

    // 1ª passada: títulos e regiões
    const info = new Map();
    let firstText = -1;
    const isToc = p => { if (manualToc.has(p)) return true; const s = attr(kid(kid(p, 'pPr'), 'pStyle'), 'val') || ''; const sdt = ancestor(p, 'sdt'); return /^TOC|^Sum[aá]?rio\d|^toc/i.test(s) || (sdt && all(sdt, 'docPartGallery').some(g => /Table of Contents/i.test(attr(g, 'val')))); };
    paras.forEach((p, idx) => {
      if (ancestor(p, 'tbl') || ancestor(p, 'txbxContent') || isToc(p)) return;
      const t = pText(p);
      const h = classifyHeading(p, t, rep);
      if (h) info.set(p, h);
      if (firstText < 0 && h && h.level === 1 && (h.kind === 'num' || /^INTRODU/i.test(t.replace(/^[\d.\s]+/, '')))) firstText = idx;
    });
    // “Referências” escrito sem destaque, logo antes de uma lista que parece de referências
    {
      const REFLIKE = /^\s*(\[\d+\]\s*|\d+[.)]\s+)?[A-ZÀ-Ý][A-ZÀ-Ý'\-]+(\s+[A-ZÀ-Ý'\-]+)*\s*,\s*\S|^\s*[A-ZÀ-Ý]{2,}[A-ZÀ-Ý ]*\.\s/;
      paras.forEach((p, idx) => {
        if (info.get(p) || ancestor(p, 'tbl')) return;
        const t = pText(p).trim(); if (!/^(refer[êe]ncias(\s+bibliogr[áa]ficas)?|bibliografia)\s*:?$/i.test(t)) return;
        const nx = paras.slice(idx + 1, idx + 6).find(x => pText(x).trim());
        if (nx && REFLIKE.test(pText(nx))) info.set(p, { kind: 'post', level: 1, refs: true });
      });
    }
    // linhas em negrito: título primário (trabalho sem números) ou subtítulo dentro da seção
    {
      const numbered = [...info.values()].some(h => h.kind === 'num' && h.level === 1);
      paras.forEach((p, idx) => {
        const h = info.get(p); if (!h || h.kind !== 'boldline') return;
        if (firstText < 0 || idx <= firstText) { info.delete(p); return; }
        info.set(p, !numbered && h.caps ? { kind: 'style', level: 1 } : { kind: 'sub', level: 2 });
      });
    }
    // TOC: parágrafos dentro de sdt de sumário ou com estilo TOC
    const hasPre = firstText > 0;
    if (hasPre && o.hasCover) {
      // só desconta a capa se houver conteúdo antes do primeiro título pré-textual
      const firstPreTitle = paras.findIndex(p => info.get(p) && info.get(p).kind === 'pre');
      const limit = firstPreTitle >= 0 ? Math.min(firstPreTitle, firstText) : firstText;
      if (!paras.slice(0, limit).some(p => pText(p).trim() && !isToc(p))) o.hasCover = false;
    }

    // capa e folha de rosto: espaço simples para caberem cada uma na sua página
    const coverEnd = (() => { const fp = paras.findIndex(p => (info.get(p) && info.get(p).kind === 'pre') || manualToc.has(p) || (isToc(p) && /^SUM[ÁA]RIO$/i.test(pText(p).trim()))); return fp >= 0 ? fp : Math.max(0, firstText); })();
    const anyNumbered = [...info.values()].some(h => h.kind === 'num' && h.level === 1);
    let region = hasPre ? 'pre' : 'text';
    let preTitle = '', refParas = [], refBlocks = [];
    let sawTocField = paras.some(p => all(p, 'instrText').some(i => /\bTOC\b/.test(i.textContent)));

    for (let idx = 0; idx < paras.length; idx++) {
      const p = paras[idx];
      if (!p.parentNode) continue;
      const inTbl = ancestor(p, 'tbl'), inBox = ancestor(p, 'txbxContent');
      const t = pText(p), tt = t.trim();
      if (idx === firstText) region = 'text';
      p._region = region;
      let h = info.get(p);
      // em apêndices e anexos, itens numerados (questionário, roteiro) não são títulos de seção
      if (h && h.kind === 'num' && region === 'post' && !h.styled) h = null;

      if (inBox) { cleanRuns(p, o); continue; }
      if (p._layout && !h) {
        // só a fonte muda; tamanho, espaços, recuos e posição ficam como estavam
        for (const r of runs(p)) { const rp = kid(r, 'rPr'); const rf = rp && kid(rp, 'rFonts'); if (rf && !KEEP_FONTS.test(attr(rf, 'ascii') || '') && !kid(r, 'sym')) delProp(rp, 'rFonts'); }
        inc('Figuras com posição livre mantidas no lugar (bloco preservado)');
        continue;
      }
      if (inTbl && region === 'pre' && idx < firstText) { cleanRuns(p, o); continue; } // capa/sumário montados em tabela: mantém o tamanho
      if (inTbl) {
        cleanRuns(p, o, o.SM);
        setPara(p, { spacing: { before: 0, after: 0, line: 240 }, ind: { left: 0, right: 0, firstLine: 0 } });
        inc('Texto de tabelas e quadros em tamanho menor, espaço simples');
        continue;
      }
      if (manualToc.has(p)) {
        const e = manualToc.get(p); const lv = Math.min(5, e.num ? e.num.split('.').length : 1);
        cleanRuns(p, o);
        if (o.refsTitleFix !== false && REF_WRONG.test(((e.num ? e.num + ' ' : '') + e.label).trim()) || REF_TITLE.test(e.label.trim()) && e.num) { e.num = ''; e.label = 'REFERÊNCIAS'; }
        replaceAllText(p, (e.num ? e.num + ' ' : '') + e.label);
        all(p, 'r').forEach(r => { all(r, 'tab').concat(all(r, 'ptab')).forEach(t => t.parentNode.removeChild(t)); ['b', 'i', 'caps', 'u'].forEach(k => delProp(kid(r, 'rPr'), k)); });
        const runs = all(p, 'r'), last = runs[runs.length - 1];
        const r2 = mk(doc, 'r'); if (last && kid(last, 'rPr')) r2.appendChild(kid(last, 'rPr').cloneNode(true));
        r2.appendChild(mk(doc, 'tab')); const tn = mk(doc, 't'); tn.textContent = e.page; r2.appendChild(tn);
        p.appendChild(r2);
        setPara(p, { style: ids.toc[lv], ind: null, jc: null, spacing: null });
        ['ind', 'jc', 'spacing', 'tabs'].forEach(k => delProp(pPr(p), k));
        // vira um sumário automático do Word (campo TOC), que atualiza as páginas ao abrir
        const keys = [...manualToc.keys()];
        if (p === keys[0] && !sawTocField) {
          const fr = (type) => { const r = mk(doc, 'r'); r.appendChild(mk(doc, 'fldChar', { fldCharType: type })); return r; };
          const ir = mk(doc, 'r'), it = mk(doc, 'instrText'); it.setAttribute('xml:space', 'preserve'); it.textContent = ' TOC \\o "1-5" \\h \\z \\u '; ir.appendChild(it);
          const firstRun = all(p, 'r')[0];
          [fr('begin'), ir, fr('separate')].forEach(r => p.insertBefore(r, firstRun));
        }
        if (p === keys[keys.length - 1] && !sawTocField) {
          const r = mk(doc, 'r'); r.appendChild(mk(doc, 'fldChar', { fldCharType: 'end' })); p.appendChild(r);
          inc('Sumário convertido em sumário automático do Word (páginas atualizadas ao abrir)');
        }
        inc('Sumário ajustado (NBR 6027): títulos alinhados e páginas com pontilhado');
        continue;
      }
      if (isToc(p) && /^SUM[ÁA]RIO$/i.test(tt)) {
        // título “SUMÁRIO” dentro do bloco de sumário do Word: também começa em página nova, centralizado
        preTitle = 'SUMÁRIO'; stripRunEmphasisForHeading(p);
        setPara(p, { style: ids.pre, pageBreak: o.pageBreaks, ind: null, jc: 'center', outline: null });
        inc('Títulos sem indicativo numérico centralizados (NBR 6024)');
        continue;
      }
      if (isToc(p)) { cleanRuns(p, o); inc('Sumário ajustado'); continue; }

      if (h) {
        if (h.kind === 'pre') {
          preTitle = tt.toUpperCase();
          stripRunEmphasisForHeading(p);
          // “RESUMO” dentro do texto (ex.: relato de caso no formato de resumo) não abre página nova
          setPara(p, { style: ids.pre, pageBreak: region === 'pre' ? o.pageBreaks : false, ind: null, jc: 'center', outline: null });
          trimTrailingDot(p);
          inc('Títulos sem indicativo numérico centralizados (NBR 6024)');
          continue;
        }
        if (h.kind === 'post') {
          region = h.refs ? 'refs' : 'post';
          if (h.refs) refBlocks.push([]);
          if (o.refsTitleFix !== false && h.refs && REF_WRONG.test(tt.replace(/[.:]\s*$/, '')) || (o.refsTitleFix !== false && h.refs && /^\d/.test(tt) && !/BIBLIOGRAFIA/i.test(tt))) {
            const old = tt.replace(/[.:]\s*$/, '');
            replaceAllText(p, 'REFERÊNCIAS'); rep.diag.refTitle = old;
            rep.notes.push('O título “' + old + '” foi trocado por “REFERÊNCIAS”, sem número: é o nome que a ABNT NBR 14724:2024 dá a esse elemento pós-textual obrigatório. ' + (/REFERENCIA[LIS]/i.test(old) ? '“Referencial bibliográfico” não é um nome previsto na norma.' : /BIBLIOGR/i.test(old) ? '“Referências bibliográficas” é a forma antiga: a lista inclui sites, leis e outros documentos, não só livros.' : 'Na norma, esse título não leva número de seção.'));
            inc('Título da lista corrigido para “REFERÊNCIAS” (NBR 14724:2024)');
          }
          stripRunEmphasisForHeading(p);
          setPara(p, { style: ids.h[1], pageBreak: o.pageBreaks, ind: null, jc: 'center' });
          trimTrailingDot(p);
          firstTextEdit(p, /\s*[-–—]\s+/, ' – ');
          inc('Títulos sem indicativo numérico centralizados (NBR 6024)');
          continue;
        }
        if (region === 'pre' && h.kind !== 'num') { cleanRuns(p, o); fixIndents(p); continue; }
        if (h.kind === 'sub' || (h.kind === 'style' && anyNumbered && !/^INTRODU/i.test(tt))) {
          // subtítulo sem número num trabalho com seções numeradas (ex.: “RELATO DE CASO”, “DISCUSSÃO” dentro de uma seção):
          // fica como subtítulo em negrito, sem página nova e fora do sumário
          cleanRuns(p, o, o.SZ);
          setPara(p, { style: ids.normal, pageBreak: false, outline: null, keepNext: true, ind: { left: 0, firstLine: 0 }, spacing: { before: o.LINE, after: 0, line: o.LINE } });
          delProp(pPr(p), 'numPr');
          inc('Subtítulos sem número mantidos dentro da seção, sem página nova');
          continue;
        }
        // seção numerada depois de uma lista de referências (ex.: referências do relato de caso) volta a ser texto
        region = region === 'post' ? region : 'text';
        if (region !== 'text') { /* títulos dentro de apêndices */ }
        let headBad = h.kind === 'num' && !h.styled;
        if (headBad) rep.diag.headNoStyle++;
        stripRunEmphasisForHeading(p);
        // número digitado e numeração automática ao mesmo tempo apareceriam duplicados (“1 1 INTRODUÇÃO”)
        if (h.kind === 'num' && kid(pPr(p), 'numPr')) { delProp(pPr(p), 'numPr'); inc('Numeração automática duplicada removida dos títulos'); }
        const lv = Math.min(5, h.level);
        setPara(p, { style: ids.h[lv], pageBreak: lv === 1 && o.pageBreaks && idx !== firstText ? true : (lv === 1 ? undefined : false), ind: null, jc: 'left', spacing: null });
        delProp(pPr(p), 'spacing'); delProp(pPr(p), 'jc');
        if (firstTextEdit(p, /^(\d{1,2}(?:\.\d{1,2}){0,4})(?:\s*[.\-–—)]+(?!\d)\s*|(?=\p{L}))/u, '$1 ')) { inc('Indicativo numérico separado do título só por espaço (NBR 6024)'); headBad = true; }
        if (trimTrailingDot(p)) { inc('Ponto final removido de títulos'); headBad = true; }
        if (headBad) rep.diag.headings++;
        inc('Títulos de seção ' + lv + 'ª ordem padronizados (NBR 6024)');
        {
          const ht = pText(p).trim(), mnum = ht.match(/^(\d{1,2}(?:\.\d{1,2}){0,4})\s+/);
          const caps = !!(o.HEAD[lv] && o.HEAD[lv].caps);
          if (mnum && estWidthCm(ht, caps) > (11906 - o.MAR.left - o.MAR.right) / CM - 0.3) {
            rep.detect.multiTitle++;
            if (o.fixMultiTitle) {
              const hang = Math.round((estWidthCm(mnum[1], true) + 0.15) * CM);
              setPara(p, { ind: { left: hang, hanging: hang } });
              inc('Títulos de seção com mais de uma linha alinhados sob a primeira letra (NBR 14724:2024)');
            }
          }
        }
        if (/^cap[íi]tulo\b/i.test(tt)) rep.warnings.push('Título “' + tt.slice(0, 50) + '”: a NBR 14724:2024 usa “seções”, não “capítulos”. Revise o texto.');
        continue;
      }

      // parágrafos comuns
      if (region === 'pre') {
        cleanRuns(p, o, o.SZ);
        fixIndents(p);
        if (idx < coverEnd) setPara(p, { spacing: { before: 0, after: 0, line: 240 } });
        if (/^(RESUMO|ABSTRACT|RESUMEN)/.test(preTitle) && tt) {
          setPara(p, { jc: 'both', ind: { left: 0, firstLine: 0 }, spacing: { before: 0, after: 0, line: o.LINE } });
          if (/^(palavras?-chave|keywords?|palabras clave)\s*:/i.test(tt)) {
            setPara(p, { spacing: { before: o.LINE, after: 0, line: o.LINE } }); inc('Resumo em parágrafo único, palavras-chave destacadas (NBR 6028)');
            // NBR 6028:2021: palavras-chave separadas por ponto e vírgula e finalizadas por ponto
            const ts = textNodes(p); const ci = ts.findIndex(t => t.textContent.includes(':'));
            if (ci >= 0 && o.kwFix !== false) {
              const head = ts[ci].textContent, k = head.indexOf(':');
              const rest = head.slice(k + 1) + ts.slice(ci + 1).map(t => t.textContent).join('');
              let fixed = rest.trim().replace(/\s*[.,;]\s*$/, '').split(/\s*[;.,]\s+|\s*;\s*/).map(x => x.trim()).filter(Boolean).join('; ');
              fixed = ' ' + fixed + '.';
              if (fixed.trim() !== rest.trim()) {
                ts[ci].textContent = head.slice(0, k + 1) + (ci + 1 < ts.length ? '' : fixed); setPreserve(ts[ci]);
                if (ci + 1 < ts.length) { ts[ci + 1].textContent = fixed; setPreserve(ts[ci + 1]); for (let z = ci + 2; z < ts.length; z++) ts[z].textContent = ''; }
                inc('Palavras-chave separadas por ponto e vírgula e finalizadas por ponto (NBR 6028:2021)');
              }
            }
          } else if (/^RESUMO/.test(preTitle)) rep._resumoWords = (rep._resumoWords || 0) + (tt.match(/\S+/g) || []).length;
        } else if (/^(DEDICAT|EP[ÍI]GRAFE)/.test(preTitle) && tt) {
          setPara(p, { jc: 'both', ind: { left: 8 * CM, firstLine: 0 }, spacing: { before: 0, after: 0, line: o.LINE } });
          inc('Dedicatória e epígrafe alinhadas do meio da mancha para a direita (NBR 14724:2024)');
        } else if (/apresentad[oa]\s+(ao|à|a)|requisito\s+parcial|como\s+requisito|para\s+obten[çc][ãa]o\s+do\s+t[íi]tulo/i.test(tt)) {
          setPara(p, { jc: 'both', ind: { left: 8 * CM, firstLine: 0 }, spacing: { before: 0, after: 0, line: 240 } });
          inc('Natureza do trabalho recuada do meio da mancha, espaço simples');
        }
        continue;
      }

      if (region === 'refs') {
        if (!tt && !hasDrawing(p)) { if (o.removeBlank && isEmpty(p)) { p.parentNode.removeChild(p); inc('Linhas em branco extras removidas'); rep.diag.blank++; } continue; }
        // continuação de uma referência que ficou em outro parágrafo (comum em PDF): junta com a anterior
        const lastRef = refBlocks.length && refBlocks[refBlocks.length - 1].length ? refBlocks[refBlocks.length - 1][refBlocks[refBlocks.length - 1].length - 1] : null;
        const unfinished = lastRef && /[:,;–-]$|\b(v|p|n|ed|In|Disponível em)[.:]?$/.test(pText(lastRef).trim());
        if (lastRef && lastRef.parentNode && ((/^[\p{Ll}\d(]/u.test(tt) && !/^\d+[.)]\s+\p{Lu}/u.test(tt) && !/^\[\d+\]/.test(tt)) || unfinished)) {
          const sp = mk(doc, 'r'); const st = mk(doc, 't'); st.setAttribute('xml:space', 'preserve'); st.textContent = ' '; sp.appendChild(st); lastRef.appendChild(sp);
          Array.from(p.childNodes).filter(n => n.nodeType === 1 && n.localName !== 'pPr').forEach(n => lastRef.appendChild(n));
          p.parentNode.removeChild(p); inc('Linhas de uma mesma referência reunidas');
          continue;
        }
        cleanRuns(p, o, o.SZ);
        setPara(p, { style: ids.normal, jc: o.refsAlign === 'both' ? 'both' : 'left', ind: { left: 0, right: 0, firstLine: 0, hanging: 0 }, spacing: { before: 0, after: o.REFAFTER, line: o.REFLINE } });
        delProp(pPr(p), 'numPr');
        if (o.refsFix && fixReference(p, rep)) { inc('Referências padronizadas (NBR 6023:2025)'); rep.diag.refs++; }
        refParas.push(p); if (!refBlocks.length) refBlocks.push([]); refBlocks[refBlocks.length - 1].push(p);
        inc('Referências alinhadas à esquerda, espaço simples, separadas por linha em branco');
        continue;
      }

      // região textual e pós-textual
      if (o.removeBlank && !tt && isEmpty(p)) {
        p.parentNode.removeChild(p); inc('Linhas em branco extras removidas'); rep.diag.blank++; continue;
      }
      if (isPageBreakOnly(p)) {
        const next = paras.slice(idx + 1).find(x => x.parentNode && !ancestor(x, 'tbl') && (pText(x).trim() || hasDrawing(x)));
        if (o.pageBreaks && next && info.get(next) && info.get(next).level === 1) { p.parentNode.removeChild(p); inc('Quebras de página manuais substituídas por início de seção em nova página'); }
        continue;
      }
      if (hasDrawing(p) && !tt) {
        cleanRuns(p, o);
        setPara(p, { jc: o.figAlign, ind: { left: 0, firstLine: 0 }, spacing: { before: 0, after: 0, line: 240 }, keepNext: true });
        inc('Ilustrações alinhadas de forma consistente (NBR 14724:2024)');
        continue;
      }
      if (CAPTION.test(tt)) {
        let pv = p.previousSibling; while (pv && pv.nodeType !== 1) pv = pv.previousSibling;
        if (pv && (pv.localName === 'tbl' || (pv.localName === 'p' && hasDrawing(pv) && !pText(pv).trim()))) {
          let pv2 = pv.previousSibling; while (pv2 && pv2.nodeType !== 1) pv2 = pv2.previousSibling;
          if (!(pv2 && pv2.localName === 'p' && CAPTION.test(pText(pv2).trim()))) { pv.parentNode.insertBefore(p, pv); inc('Título de tabela/ilustração movido para cima do elemento (NBR 14724:2024)'); p._figBad = true; }
        }
        cleanRuns(p, o, o.SM);
        setPara(p, { jc: o.figAlign, ind: { left: 0, firstLine: 0 }, spacing: { before: 240, after: 0, line: 240 }, keepNext: true });
        if (firstTextEdit(p, /^((?:\S+)\s+\d+)\s*[-–—:.]\s*/, '$1 – ')) { inc('Designação de ilustrações e tabelas com travessão'); p._figBad = true; }
        if (p._figBad) rep.diag.figs++;
        inc('Títulos de ilustrações e tabelas na parte superior, tamanho menor');
        continue;
      }
      if (SOURCE.test(tt)) {
        cleanRuns(p, o, o.SM);
        if (o.fixSource && o.sourceText && SOURCE_SELF.test(tt) && tt.replace(/\.$/, '') !== o.sourceText.trim().replace(/\.$/, '')) { rep.diag.figs++; replaceAllText(p, o.sourceText.trim()); inc('“Fonte: o autor” atualizado para “elaborado pelo próprio autor” (NBR 14724:2024)'); }
        setPara(p, { jc: o.figAlign, ind: { left: 0, firstLine: 0 }, spacing: { before: 0, after: 240, line: 240 } });
        inc('Fontes e notas de ilustrações em tamanho menor, espaço simples');
        continue;
      }
      const curInd = kid(pPr(p), 'ind');
      const leftInd = curInd ? +(attr(curInd, 'left') || attr(curInd, 'start') || 0) : 0;
      const sName = (rep.styleIndex[attr(kid(pPr(p), 'pStyle'), 'val')] || {}).name || '';
      const isList = !!kid(pPr(p), 'numPr') || /^([•●▪◦\-–]\s|[a-z]\)\s|\d+\)\s)/.test(tt) || /list/i.test(sName);
      const quoteLike = /quote|cita[çc][ãa]o|citacao/i.test(sName) || (leftInd >= 2 * CM && !isList && !kid(pPr(p), 'numPr')) ||
        (/^[“"«]/.test(tt) && /[”"»]\s*\(?[^()]*\d{4}[^()]*\)?\.?$/.test(tt) && tt.length > 300);
      if (quoteLike && o.longQuoteIndent !== 'off') {
        {
          const sp0 = kid(pPr(p), 'spacing'); const line0 = sp0 && attr(sp0, 'line') ? +attr(sp0, 'line') : base.line;
          const r0 = runs(p).find(r => kids(r, 't').some(t => t.textContent.trim())); const sz0 = kid(kid(r0, 'rPr'), 'sz') ? +attr(kid(kid(r0, 'rPr'), 'sz'), 'val') : base.sz;
          if (Math.abs(leftInd - o.QIND) > 60 || line0 > 260 || sz0 > o.SM || /^[“"«]/.test(tt)) rep.diag.quotes++;
        }
        cleanRuns(p, o, o.SM);
        if (/^[“"«]/.test(tt)) { mapChars(p, t.indexOf(tt[0]), t.indexOf(tt[0]) + 1, () => ''); const t2 = pText(p); const m = t2.match(/[”"»](?=\s*(\(|$|\.))/); if (m) mapChars(p, m.index, m.index + 1, () => ''); inc('Aspas removidas de citações longas'); }
        setPara(p, { style: ids.normal, jc: 'both', ind: { left: o.QIND, right: 0, firstLine: 0 }, spacing: { before: o.LINE, after: o.LINE, line: 240 } });
        p._needsCite = true;
        inc('Citações diretas longas: recuo 4 cm, fonte menor, espaço simples (NBR 10520:2023)');
        continue;
      }
      {
        const dv = paraDeviations(p, base, o);
        if (isList) dv.indent = false;
        rep.diag.paraTotal++;
        if (dv.font) rep.diag.paraFont++; if (dv.spacing) rep.diag.paraSpacing++; if (dv.align) rep.diag.paraAlign++; if (dv.indent) rep.diag.paraIndent++;
        if (dv.font || dv.spacing || dv.align || dv.indent) rep.diag.paraWrong++;
      }
      cleanRuns(p, o);
      if (isList) {
        setPara(p, { style: ids.normal, jc: 'both', spacing: { before: 0, after: 0, line: o.LINE } });
        inc('Alíneas justificadas, entrelinha 1,5');
      } else {
        setPara(p, { style: ids.normal, jc: 'both', ind: { left: 0, right: 0, firstLine: o.IND }, spacing: { before: 0, after: 0, line: o.LINE } });
        inc('Parágrafos justificados, recuo 1,25 cm, entrelinha 1,5');
        // tabulação ou espaços no começo usados como recuo: o recuo agora é o da formatação
        let lead = false;
        for (const r of runs(p)) {
          const ch = Array.from(r.childNodes).filter(n => n.nodeType === 1 && n.localName !== 'rPr');
          let stop = false;
          for (const n of ch) {
            if (n.localName === 'tab') { r.removeChild(n); lead = true; continue; }
            if (n.localName === 't') { const v = n.textContent, w = v.replace(/^[\s\u00a0]+/, ''); if (w !== v) { n.textContent = w; setPreserve(n); lead = true; } if (w.length) { stop = true; break; } continue; }
            stop = true; break;
          }
          if (stop) break;
        }
        if (lead) inc('Tabulações e espaços no início do parágrafo trocados pelo recuo de 1,25 cm');
      }
      p._needsCite = true;
    }

    // ordem alfabética das referências (sistema autor-data)
    // cada lista de referências é ordenada separadamente, sem misturar listas diferentes
    for (const block of refBlocks) {
      if (!o.refsSort || block.length < 2) continue;
      const parent = block[0].parentNode;
      if (!block.every(p => p.parentNode === parent)) continue;
      const numbered = block.filter(p => /^\s*(\[\d+\]|\d+[.)\s])/.test(pText(p))).length > block.length / 2;
      if (numbered) continue;
      const key = p => deaccent(pText(p)).toUpperCase().replace(/[^A-Z0-9 ,.]/g, '');
      const sorted = block.slice().sort((a, b) => key(a).localeCompare(key(b), 'pt'));
      if (sorted.some((p, i) => p !== block[i])) {
        const marker = doc.createComment('refs');
        parent.insertBefore(marker, block[0]);
        block.forEach(p => p.parentNode.removeChild(p));
        sorted.forEach(p => parent.insertBefore(p, marker));
        parent.removeChild(marker);
        inc('Referências em ordem alfabética (sistema autor-data)'); rep.diag.refsOrder = true;
      }
    }
    // capa e folha de rosto: local e ano no pé da página (quadro ancorado na margem inferior)
    if (o.cityBottom !== false && coverEnd > 0) {
      const pages = []; let cur = [];
      for (let i = 0; i < coverEnd; i++) {
        const x = paras[i]; if (!x.parentNode || ancestor(x, 'tbl') || ancestor(x, 'txbxContent')) continue;
        if (kid(kid(x, 'pPr'), 'pageBreakBefore') && cur.length) { pages.push(cur); cur = []; }
        cur.push(x);
        if (kid(kid(x, 'pPr'), 'sectPr') || all(x, 'br').some(b => attr(b, 'type') === 'page')) { pages.push(cur); cur = []; }
      }
      if (cur.length) pages.push(cur);
      const YEAR = /\b(19|20)\d{2}\b/;
      let moved = 0;
      for (const pg of pages) {
        const full = pg.filter(x => pText(x).trim());
        const last = full[full.length - 1]; if (!last) continue;
        const lt = pText(last).trim(); if (!YEAR.test(lt) || lt.length > 40) continue;
        const group = [last]; const prev = full[full.length - 2];
        if (prev && !YEAR.test(pText(prev)) && pText(prev).trim().length <= 40 && !/apresentad|requisito|orienta/i.test(pText(prev)) && full.length > 2) group.unshift(prev);
        // a página da capa precisa ter outro conteúdo acima
        if (full.length <= group.length) continue;
        const W = 11906 - o.MAR.left - o.MAR.right;
        for (const g of group) {
          if (all(g, 'br').some(b => attr(b, 'type') === 'page')) continue; // quebra de página dentro do quadro não funciona
          setPara(g, { jc: 'center', ind: { left: 0, right: 0, firstLine: 0 } });
          delProp(pPr(g), 'framePr');
          insertOrdered(pPr(g), mk(doc, 'framePr', { w: W, wrap: 'notBeside', vAnchor: 'margin', hAnchor: 'margin', xAlign: 'center', yAlign: 'bottom' }), PPR_ORDER);
          // a quebra de seção não pode ficar dentro do quadro: passa para um parágrafo vazio logo depois
          const sx = kid(pPr(g), 'sectPr');
          if (sx) {
            const np = mk(doc, 'p'); const npp = pPr(np);
            insertOrdered(npp, mk(doc, 'spacing', { before: 0, after: 0, line: 240, lineRule: 'auto' }), PPR_ORDER);
            const rp = mk(doc, 'rPr'); rp.appendChild(mk(doc, 'sz', { val: 2 })); rp.appendChild(mk(doc, 'szCs', { val: 2 })); insertOrdered(npp, rp, PPR_ORDER);
            pPr(g).removeChild(sx); insertOrdered(npp, sx, PPR_ORDER);
            g.parentNode.insertBefore(np, g.nextSibling);
          }
          moved++;
        }
      }
      if (moved) inc('Local e ano no pé da capa e da folha de rosto (NBR 14724:2024)');
    }

    // ---------- sugestões de texto: só aplicadas com o aceite do cliente ----------
    {
      const want = new Set(o.applySuggest || []);
      const live = paras.filter(x => x.parentNode && !ancestor(x, 'txbxContent') && !isToc(x) && !all(x, 'instrText').length);
      const S = {}; const add = (key, label, ex) => { (S[key] = S[key] || { key, label, count: 0, ex: [] }).count++; if (ex && S[key].ex.length < 2) S[key].ex.push(ex); };
      // procura no texto inteiro do parágrafo (mesmo dividido em vários trechos) e edita só o que mudou
      const edit = (x, re, fn, key, label) => {
        const ts = textNodes(x); if (!ts.length) return;
        const offs = []; let full = ''; ts.forEach(t => { offs.push(full.length); full += t.textContent; });
        const hits = [];
        full.replace(re, (...m) => { const idx = m[m.length - 2], r = fn(...m); if (r !== m[0]) hits.push([idx, idx + m[0].length, r]); return m[0]; });
        if (!hits.length) return;
        const show = (a, b, r) => { const L = Math.max(0, a - 18), R = Math.min(full.length, b + 18); return '…' + full.slice(L, R).replace(/ {2,}/g, m => '·'.repeat(m.length)) + '… → …' + (full.slice(L, a) + r + full.slice(b, R)) + '…'; };
        hits.forEach(([a, b, r]) => add(key, label, show(a, b, r)));
        if (!want.has(key)) return;
        const nodeAt = pos => { let i = 0; while (i + 1 < ts.length && offs[i + 1] <= pos) i++; return i; };
        for (const [a, b, r] of hits.slice().reverse()) {
          const i = nodeAt(a), j = nodeAt(Math.max(a, b - 1));
          if (i === j) { const t = ts[i].textContent; ts[i].textContent = t.slice(0, a - offs[i]) + r + t.slice(b - offs[i]); }
          else { ts[i].textContent = ts[i].textContent.slice(0, a - offs[i]) + r; for (let k = i + 1; k < j; k++) ts[k].textContent = ''; ts[j].textContent = ts[j].textContent.slice(b - offs[j]); }
          setPreserve(ts[i]); setPreserve(ts[j]);
        }
      };
      const keepCase = (src, dst) => src === src.toUpperCase() ? dst.toUpperCase() : src[0] === src[0].toUpperCase() ? dst[0].toUpperCase() + dst.slice(1) : dst;
      const CAP = { neste: 'nesta', deste: 'desta', no: 'na', do: 'da', este: 'esta', esse: 'essa', nesse: 'nessa', desse: 'dessa', 'próximo': 'próxima', proximo: 'próxima', primeiro: 'primeira', segundo: 'segunda', terceiro: 'terceira', quarto: 'quarta', quinto: 'quinta', 'último': 'última', ultimo: 'última', o: 'a', um: 'uma', cada: 'cada', os: 'as', nos: 'nas', dos: 'das', pelo: 'pela', ao: 'à', aos: 'às', seguinte: 'seguinte', presente: 'presente' };
      const PART = /^(da|de|do|das|dos|e|di|du|van|von|del)$/i;
      for (const x of live) {
        const inTbl = !!ancestor(x, 'tbl');
        // espaços duplos entre palavras e espaço antes de pontuação
        edit(x, /(\S) {2,}(?=\S)/g, (m, a) => a + ' ', 'dupspace', 'Espaços duplos entre palavras');
        if (!inTbl) edit(x, /([\p{L}\d”"')\]]) +([,.;:!?])(?=\s|$)/gu, (m, a, b) => a + b, 'spacepunct', 'Espaço antes de vírgula, ponto ou dois-pontos');
        if (x._region === 'text' || x._region === 'post') {
          // “capítulo” referindo-se à estrutura do trabalho → “seção” (NBR 14724:2024)
          edit(x, /\b(neste|deste|no|do|este|esse|nesse|desse|pr[óo]ximo|primeiro|segundo|terceiro|quarto|quinto|[úu]ltimo|o|um|cada|os|nos|dos|pelo|ao|aos|seguinte|presente)(\s+)(cap[íi]tulos?)\b/giu,
            (m, d, sp, c) => { const dd = CAP[d.toLowerCase()]; if (!dd) return m; return keepCase(d, dd) + sp + keepCase(c, /s$/i.test(c) ? 'seções' : 'seção'); }, 'capitulo', '“Capítulo” trocado por “seção”, como a NBR 14724:2024 chama as divisões do trabalho');
        }
        if (x._region === 'pre') {
          // palavra de modelo esquecida antes do nome do orientador
          edit(x, /(\b(?:Prof(?:a|ª)?\.?|Professor(?:a)?|Dr(?:a|ª)?\.?)\s+)(T[íi]tulo|Nome)\s+(?=\p{Lu})/gu, (m, a) => a, 'placeholder', 'Palavra de modelo esquecida antes do nome do orientador');
          // professora/doutora: “Prof.”/“Dr.” antes de nome feminino → “Profa.”/“Dra.”
          edit(x, /(\b(?:do|pelo|ao|no|o|Do|Pelo|Ao|No|O)\s+)?\b(Prof\.|Prof(?=\s)|Professor(?=\s)|Dr\.|Dr(?=\s))(\s+)((?:(?:Dr|Me|Ms|Esp)\.?\s+)?)((?:(?:T[íi]tulo|Nome)\s+)?)(\p{Lu}[\p{Ll}\p{M}]+)/gu,
            (m, pre, t, sp, t2, ph, nm) => {
              if (!isFeminineName(nm)) return m;
              const fem = z => z.replace(/^Professor$/, 'Professora').replace(/^Prof\.?$/, 'Profa.').replace(/^Dr\.?$/, 'Dra.');
              const t2f = t2 ? t2.replace(/^(Dr)\.?/, 'Dra.') : t2;
              const ART = { do: 'da', pelo: 'pela', ao: 'à', no: 'na', o: 'a' };
              const pref = pre ? pre.replace(/^\S+/, w => { const f = ART[w.toLowerCase()]; return w[0] === w[0].toUpperCase() ? f[0].toUpperCase() + f.slice(1) : f; }) : '';
              return pref + fem(t) + sp + t2f + ph + nm;
            }, 'profa', 'Título no masculino antes de nome feminino (“Prof.” → “Profa.”, “Dr.” → “Dra.”)');
          // nome do orientador com sobrenome em minúscula
          edit(x, /(\b(?:Prof(?:a|ª)?\.?|Professor(?:a)?)\s+(?:(?:Dr|Dra|Me|Ma|Esp)(?:a|ª)?\.?\s+)?)((?:\p{L}+\s+){1,6}\p{L}+)(?=\s*(?:,|\.|$|\s+como\b|\s+e\s+co))/gu,
            (m, a, nm) => { const w = nm.split(/\s+/); if (!/^\p{Lu}/u.test(w[0])) return m; return a + w.map(z => PART.test(z) ? z.toLowerCase() : z[0].toUpperCase() + z.slice(1)).join(' '); }, 'namecase', 'Nome do orientador com inicial minúscula');
        }
      }
      // texto colado de PDF: cada linha virou um parágrafo → junta as linhas quebradas no meio da frase
      {
        const plain = x => x.parentNode && x._region === 'text' && !info.get(x) && !ancestor(x, 'tbl') && !ancestor(x, 'txbxContent') && !kid(kid(x, 'pPr'), 'numPr') && !hasDrawing(x) && !kid(kid(x, 'pPr'), 'sectPr') && pText(x).trim() && !CAPTION.test(pText(x).trim()) && !SOURCE.test(pText(x).trim());
        const pairs = [];
        for (let i = 0; i + 1 < live.length; i++) {
          const a = live[i], b = live[i + 1];
          if (!plain(a) || !plain(b) || a.nextSibling && a.nextSibling !== b && (a.nextSibling.nodeType === 1 && a.nextSibling !== b)) continue;
          const ta = pText(a).trim(), tb = pText(b).trim();
          if (/[.!?:;…”"]$/.test(ta) || ta.length < 25) continue;
          if (!/^[\p{Ll}(“"]/u.test(tb) && !/[,\p{Ll}]$/u.test(ta)) continue;
          if (!/^\p{Ll}/u.test(tb) && /\p{Lu}$/u.test(ta)) continue;
          pairs.push([a, b]);
        }
        if (pairs.length >= 2) {
          pairs.forEach(([a, b]) => add('joinlines', 'Linhas quebradas no meio da frase (texto colado de PDF): juntar em parágrafos', '…' + pText(a).trim().slice(-30) + ' ⏎ ' + pText(b).trim().slice(0, 30) + '…'));
          if (want.has('joinlines')) {
            // junta de trás para a frente, para encadear várias linhas no mesmo parágrafo
            for (const [a, b] of pairs.slice().reverse()) {
              if (!a.parentNode || !b.parentNode) continue;
              const sp = mk(doc, 'r'); const st = mk(doc, 't'); st.setAttribute('xml:space', 'preserve'); st.textContent = ' '; sp.appendChild(st); a.appendChild(sp);
              Array.from(b.childNodes).filter(n => n.nodeType === 1 && n.localName !== 'pPr').forEach(n => a.appendChild(n));
              b.parentNode.removeChild(b);
            }
          }
        }
        // quebras de linha manuais (Shift+Enter) no meio do parágrafo do texto
        for (const x of live) {
          if (!x.parentNode || x._region !== 'text' || info.get(x) || ancestor(x, 'tbl')) continue;
          const brs = all(x, 'br').filter(b => !attr(b, 'type') || attr(b, 'type') === 'textWrapping');
          if (!brs.length) continue;
          brs.forEach(() => add('softbreak', 'Quebra de linha manual (Shift+Enter) no meio do parágrafo: trocar por espaço', '…' + pText(x).trim().slice(0, 40) + '…'));
          if (want.has('softbreak')) brs.forEach(b => { const t = mk(doc, 't'); t.setAttribute('xml:space', 'preserve'); t.textContent = ' '; b.parentNode.replaceChild(t, b); });
        }
      }
      // “CAPÍTULO 1 – INTRODUÇÃO” → “1 INTRODUÇÃO” (NBR 6024: indicativo numérico + espaço + título)
      for (const x of live) {
        const h = info.get(x); if (!h || !h.chapter) continue;
        edit(x, /^\s*CAP[ÍI]TULO\s+(\d{1,2}|[IVXL]{1,6})\b\s*[-–—:.]?\s*/i, () => h.number + ' ', 'chaptertitle', '“Capítulo 1 – Título” trocado por “1 TÍTULO”, como a NBR 6024 numera as seções');
      }
      // título x natureza do trabalho: “Interno” num, “Externo” no outro
      const preP = live.filter(x => x._region === 'pre');
      const nat = preP.find(x => /apresentad[oa]|requisito|obten[çc][ãa]o do t[íi]tulo/i.test(pText(x)));
      if (nat) {
        const others = preP.filter(x => x !== nat).map(x => pText(x)).join(' ');
        for (const [a, b] of [['intern', 'extern'], ['extern', 'intern']]) {
          const reO = new RegExp('\\b' + a + '[oa]s?\\b', 'i'), reN = new RegExp('\\b' + b + '([oa]s?)\\b', 'gi');
          if (reO.test(others) && !new RegExp('\\b' + b + '[oa]s?\\b', 'i').test(others) && reN.test(pText(nat)))
            edit(nat, reN, (m, suf) => keepCase(m, a + suf), 'natureza', 'Natureza do trabalho diferente do título: igualar ao título');
        }
      }
      // dedicatória e epígrafe não levam título
      for (const x of live) if (x._region === 'pre' && /^(DEDICAT[ÓO]RIA|EP[ÍI]GRAFE)$/i.test(pText(x).trim())) { add('dedtitle', 'Título “Dedicatória/Epígrafe” retirado (esses elementos não levam título, NBR 14724:2024)', '“' + pText(x).trim() + '” → (sem título)'); if (want.has('dedtitle')) replaceAllText(x, ''); }
      rep.suggest = Object.values(S);
      for (const k of want) { const sg = S[k]; if (sg) { inc('Sugestão aceita: ' + sg.label, sg.count); rep.notes.push('Correção de texto aceita por você: ' + sg.label.replace(/\s*\([^)]*\)\s*$/, '') + (sg.count > 1 ? ' (' + sg.count + ' ocorrências).' : '.')); } }
    }

    // imagens maiores que a largura do texto: reduz proporcionalmente para caber entre as margens
    {
      const WPN = 'http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing', AN = 'http://schemas.openxmlformats.org/drawingml/2006/main';
      let shrunk = 0;
      const sects = all(body, 'sectPr');
      for (const inl of Array.from(body.getElementsByTagNameNS(WPN, 'inline'))) {
        if (ancestor(inl, 'tbl') || ancestor(inl, 'txbxContent')) continue;
        const ext = inl.getElementsByTagNameNS(WPN, 'extent')[0]; if (!ext) continue;
        // largura útil da seção onde a imagem está (paisagem tem mais espaço)
        let host = inl; while (host.parentNode && host.parentNode !== body) host = host.parentNode;
        let sp = null; for (let n = host; n; n = n.nextSibling) { if (n.nodeType !== 1) continue; const s1 = n.localName === 'sectPr' ? n : kid(kid(n, 'pPr'), 'sectPr'); if (s1) { sp = s1; break; } }
        const pg = sp && kid(sp, 'pgSz');
        const land = pg && +attr(pg, 'w') > +attr(pg, 'h');
        const tw = (land ? 16838 : 11906) - o.MAR.left - o.MAR.right;
        const maxEmu = Math.round(tw / 567 * 360000);
        const cx = +ext.getAttribute('cx'), cy = +ext.getAttribute('cy');
        if (cx > maxEmu * 1.01) {
          const ncy = Math.round(cy * maxEmu / cx);
          ext.setAttribute('cx', String(maxEmu)); ext.setAttribute('cy', String(ncy));
          const ax = inl.getElementsByTagNameNS(AN, 'ext')[0]; if (ax) { ax.setAttribute('cx', String(maxEmu)); ax.setAttribute('cy', String(ncy)); }
          shrunk++;
        }
      }
      if (shrunk) inc('Imagens maiores que a página reduzidas para caber entre as margens', shrunk);
    }

    // citações no texto (depois de conhecer os sobrenomes das referências)
    if (o.citations) {
      for (const p of paras) if (p._needsCite && p.parentNode) {
        const n = fixCitations(p, rep); if (n) inc('Chamadas de autoria em maiúsculas e minúsculas (NBR 10520:2023)', n);
        // NBR 10520:2023: sem ponto final entre o trecho citado e a chamada: “... texto” (Silva, 2020, p. 3).
        const d = replaceAcross(p, /\.(["”])(\s*\([^()]{2,200}?\d{4}[a-z]?[^()]*\))\.?/g, (m, q, cit) => q + cit + '.');
        if (d) { rep.diag.citDot = (rep.diag.citDot || 0) + d; inc('Ponto final depois da chamada da citação, não antes (NBR 10520:2023)', d); }
      }
    }

    // seções e paginação
    const bodySect = kid(body, 'sectPr') || body.appendChild(mk(doc, 'sectPr'));
    const sects = all(body, 'sectPr');
    sects.forEach(sp => fixSect(sp, o, isLogoRef));
    inc('Papel A4 e margens 3 cm (sup./esq.) e 2 cm (inf./dir.)');
    if (o.pageNumbers) {
      // parte do cabeçalho
      let n = 1; while (zip.file('word/headerABNT' + n + '.xml') || zip.file('word/footerABNT' + n + '.xml')) n++;
      const isFtr = /^bottom/.test(o.pageNumPos), kind = isFtr ? 'footer' : 'header';
      const hdrName = kind + 'ABNT' + n + '.xml';
      zip.file('word/' + hdrName, makeHeaderXml(o));
      const relsPath = 'word/_rels/document.xml.rels';
      const rdoc = parse(zip.file(relsPath) ? await zip.file(relsPath).async('string') : '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"/>');
      const RNS = 'http://schemas.openxmlformats.org/package/2006/relationships';
      let rid = 'rIdABNT' + n;
      const rel = rdoc.createElementNS(RNS, 'Relationship');
      rel.setAttribute('Id', rid); rel.setAttribute('Type', 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/' + kind); rel.setAttribute('Target', hdrName);
      rdoc.documentElement.appendChild(rel);
      zip.file(relsPath, ser(rdoc));
      const ct = parse(await zip.file('[Content_Types].xml').async('string'));
      const CT = 'http://schemas.openxmlformats.org/package/2006/content-types';
      const ov = ct.createElementNS(CT, 'Override');
      ov.setAttribute('PartName', '/word/' + hdrName); ov.setAttribute('ContentType', 'application/vnd.openxmlformats-officedocument.wordprocessingml.' + kind + '+xml');
      ct.documentElement.appendChild(ov);
      zip.file('[Content_Types].xml', ser(ct));

      const clearRefs = sp => { kids(sp, 'headerReference').concat(kids(sp, 'footerReference')).forEach(n => sp.removeChild(n)); delProp(sp, 'titlePg'); };
      const addHdr = sp => { clearRefs(sp); const hr = mk(doc, kind + 'Reference', { type: 'default' }); hr.setAttributeNS(R, 'r:id', rid); sp.insertBefore(hr, sp.firstChild); };
      if (hasPre) {
        // quebra de seção antes da primeira seção textual: pré-textuais sem número visível
        const target = paras[firstText];
        let prev = target.previousSibling; while (prev && prev.nodeType !== 1) prev = prev.previousSibling;
        let holder, sp;
        // procura uma quebra de seção já existente logo antes da introdução, pulando só parágrafos vazios
        let prevSect = null;
        {
          const empties = []; let q = prev;
          while (q && q.localName === 'p') {
            const qs = kid(kid(q, 'pPr'), 'sectPr');
            if (qs) { prevSect = qs; prev = q; break; }
            if (pText(q).trim() || hasDrawing(q)) break;
            empties.push(q); q = q.previousSibling; while (q && q.nodeType !== 1) q = q.previousSibling;
          }
          if (!prevSect && empties.length) {
            // linhas vazias e quebras de página soltas antes da introdução: a quebra de seção já faz a página nova
            empties.forEach(e => e.parentNode && e.parentNode.removeChild(e));
            prev = q;
          }
          // duas quebras de seção seguidas (só com vazios no meio) viram uma só
          while (prevSect) {
            let b = prev.previousSibling; const mid = [];
            while (b && (b.nodeType !== 1 || (b.localName === 'p' && !pText(b).trim() && !hasDrawing(b) && !kid(kid(b, 'pPr'), 'sectPr')))) { if (b.nodeType === 1) mid.push(b); b = b.previousSibling; }
            const bs = b && b.localName === 'p' ? kid(kid(b, 'pPr'), 'sectPr') : null;
            if (!bs || pText(b).trim()) break;
            mid.forEach(m => m.parentNode.removeChild(m)); prev.parentNode.removeChild(prev);
            prev = b; prevSect = bs;
          }
          if (prevSect) {
            empties.forEach(e => e.parentNode && e.parentNode.removeChild(e)); // vazios depois da quebra virariam página em branco
            // vazios no fim da página anterior (ex.: sobra de linhas depois do sumário) também empurram para uma página em branco
            let b = prev.previousSibling; while (b && b.nodeType !== 1) b = b.previousSibling;
            while (b && b.localName === 'p' && !pText(b).trim() && !hasDrawing(b) && !kid(kid(b, 'pPr'), 'sectPr') && !kid(kid(b, 'pPr'), 'framePr')) {
              const nb = b.previousSibling; b.parentNode.removeChild(b); b = nb; while (b && b.nodeType !== 1) b = b.previousSibling;
            }
          }
        }
        if (prevSect) {
          // já existe quebra de seção logo antes da introdução: reaproveita (duas seguidas criariam uma página em branco)
          holder = prev; sp = prevSect;
          keepLogoRefs(sp); if (!kids(sp, 'headerReference').length && !kids(sp, 'footerReference').length) delProp(sp, 'titlePg');
          delProp(sp, 'pgNumType');
          delProp(sp, 'type'); insertOrdered(sp, mk(doc, 'type', { val: 'nextPage' }), SECT_ORDER);
          setProp(sp, 'pgSz', { w: 11906, h: 16838 }, SECT_ORDER);
          if (o.hasCover) insertOrdered(sp, mk(doc, 'pgNumType', { start: 0 }), SECT_ORDER);
        } else {
          if (prev && prev.localName === 'p' && !kid(kid(prev, 'pPr'), 'framePr')) {
            holder = prev;
            all(holder, 'br').filter(b => attr(b, 'type') === 'page').forEach(b => b.parentNode.removeChild(b));
            if (!pText(holder).trim()) delProp(pPr(holder), 'pageBreakBefore');
          }
          else { holder = mk(doc, 'p'); target.parentNode.insertBefore(holder, target); }
          sp = bodySect.cloneNode(true);
          keepLogoRefs(sp); if (!kids(sp, 'headerReference').length && !kids(sp, 'footerReference').length) delProp(sp, 'titlePg');
          delProp(sp, 'type'); insertOrdered(sp, mk(doc, 'type', { val: 'nextPage' }), SECT_ORDER);
          // sempre retrato nas pré-textuais
          setProp(sp, 'pgSz', { w: 11906, h: 16838 }, SECT_ORDER);
          if (o.hasCover) insertOrdered(sp, mk(doc, 'pgNumType', { start: 0 }), SECT_ORDER);
          insertOrdered(pPr(holder), sp, PPR_ORDER);
        }
        // seções anteriores (se houver várias): também sem cabeçalho, contagem começa na primeira
        const pre = all(body, 'sectPr').filter(s => s !== sp && s !== bodySect && (s.compareDocumentPosition ? (s.compareDocumentPosition(sp) & 4) : true));
        if (pre.length && o.hasCover) { delProp(sp, 'pgNumType'); insertOrdered(pre[0], mk(doc, 'pgNumType', { start: 0 }), SECT_ORDER); }
        delProp(pPr(target), 'pageBreakBefore');
        // primeira seção textual em diante: número no canto superior direito
        const after = all(body, 'sectPr'); const iSp = after.indexOf(sp);
        addHdr(after[iSp + 1]);
        // logotipo só nas pré-textuais; seções seguintes herdam o número de página
        after.slice(iSp + 2).forEach(clearRefs);
        // seções da capa antes da última pré-textual: cabeçalho de logotipo, sem número
        after.slice(0, iSp + 1).forEach(x => kids(x, 'headerReference').concat(kids(x, 'footerReference')).forEach(n => { if (!isLogoRef(n)) x.removeChild(n); }));
        inc('Numeração no canto superior direito a partir da primeira seção textual (capa não contada)');
        // ficha catalográfica no verso da folha de rosto: não é contada (NBR 14724:2024, 5.3)
        const cipIdx = paras.findIndex((x, i) => i < firstText && x.parentNode && /dados internacionais de cataloga|ficha catalogr[áa]fica|\bCD[DU]\s*[:\-]?\s*\d/i.test(pText(x)));
        if (cipIdx >= 0) {
          rep.detect.cip = true;
          if (o.fixCIP) {
            // fim da página da ficha: parágrafo antes do próximo título pré-textual, quebra de página ou seção
            let endP = null;
            for (let j = cipIdx; j < firstText; j++) {
              const x = paras[j]; if (!x.parentNode || ancestor(x, 'tbl') || ancestor(x, 'txbxContent')) continue;
              if (j > cipIdx && ((info.get(x) && info.get(x).kind === 'pre') || kid(kid(x, 'pPr'), 'pageBreakBefore'))) break;
              endP = x;
              if (kid(kid(x, 'pPr'), 'sectPr') || all(x, 'br').some(b => attr(b, 'type') === 'page')) break;
            }
            if (endP) {
              let spF = kid(kid(endP, 'pPr'), 'sectPr');
              if (!spF) {
                spF = bodySect.cloneNode(true); kids(spF, 'headerReference').forEach(x => spF.removeChild(x)); delProp(spF, 'pgNumType');
                delProp(spF, 'type'); insertOrdered(spF, mk(doc, 'type', { val: 'nextPage' }), SECT_ORDER);
                all(endP, 'br').filter(b => attr(b, 'type') === 'page').forEach(b => b.parentNode.removeChild(b));
                insertOrdered(pPr(endP), spF, PPR_ORDER);
              }
              const list = all(body, 'sectPr'), nx = list[list.indexOf(spF) + 1];
              if (nx) { delProp(nx, 'pgNumType'); insertOrdered(nx, mk(doc, 'pgNumType', { start: 2 }), SECT_ORDER); inc('Verso da folha de rosto (ficha catalográfica) fora da contagem de páginas (NBR 14724:2024)'); }
            }
          }
        }
      } else {
        all(body, 'sectPr').forEach(clearRefs);
        addHdr(sects[0] === bodySect ? bodySect : sects[0]);
        inc('Numeração de páginas no canto superior direito');
      }
    }

    // notas de rodapé
    if (zip.file('word/footnotes.xml')) {
      const fdoc = parse(await zip.file('word/footnotes.xml').async('string'));
      let fnIdx = 0;
      for (const p of all(fdoc.documentElement, 'p')) {
        cleanRuns(p, o, o.SM);
        setPara(p, { jc: 'both', ind: { left: 0, firstLine: 0 }, spacing: { before: 0, after: 0, line: 240 } });
        if (all(p, 'footnoteRef').length) {
          fnIdx++;
          if (pText(p).trim().length > 95) {
            rep.detect.footLong++;
            if (o.fixFootHang) { const h = fnIdx < 10 ? 180 : 260; setPara(p, { ind: { left: h, hanging: h } }); inc('Notas de rodapé com as linhas seguintes alinhadas sob o texto da nota (NBR 14724:2024)'); }
          }
        }
      }
      zip.file('word/footnotes.xml', ser(fdoc));
      inc('Notas de rodapé em tamanho menor, espaço simples');
    }
    // atualizar sumário/campos ao abrir
    if (zip.file('word/settings.xml')) {
      const st = parse(await zip.file('word/settings.xml').async('string'));
      const S = st.documentElement;
      if (!kid(S, 'updateFields')) { const u = mk(st, 'updateFields', { val: 'true' }); S.appendChild(u); }
      zip.file('word/settings.xml', ser(st));
    }

    zip.file('word/document.xml', ser(doc));
    zip.file('word/styles.xml', ser(sdoc));

    // avisos
    const capCount = paras.filter(p => p.parentNode && /\bcap[íi]tulos?\b/i.test(pText(p))).length;
    if (capCount) rep.warnings.push('A palavra “capítulo” aparece em ' + capCount + ' parágrafo(s). A NBR 14724:2024 divide o trabalho em “seções”; troque por “seção” onde se referir à estrutura do trabalho.');
    if (rep._resumoWords && (rep._resumoWords < 150 || rep._resumoWords > 500)) rep.warnings.push('O resumo tem cerca de ' + rep._resumoWords + ' palavras. Para trabalhos acadêmicos, a NBR 6028:2021 pede de 150 a 500 palavras. Avise o aluno: isso é conteúdo, não formatação.');
    if (paras.some(p => /^(DEDICAT[ÓO]RIA|EP[ÍI]GRAFE)$/i.test(pText(p).trim()))) rep.warnings.push('Dedicatória e epígrafe não levam título (NBR 14724:2024, 5.2.4). O título foi mantido; confira com o aluno se pode ser retirado.');
    if (!refParas.length) rep.warnings.push('Não encontrei a seção REFERÊNCIAS. Confira se o título está escrito exatamente “REFERÊNCIAS”.');
    if (rep.refNoAuthor.length) rep.warnings.push(rep.refNoAuthor.length + ' referência(s) sem autoria pessoal reconhecida (entidade ou título como entrada). Confira manualmente: “' + rep.refNoAuthor.slice(0, 3).join('”, “') + '”.');
    if (rep.refNoEmph.length) rep.warnings.push(rep.refNoEmph.length + ' referência(s) sem destaque no título (negrito ou itálico, NBR 6023). Ex.: “' + rep.refNoEmph.slice(0, 2).join('”, “') + '”.');
    if (!hasPre) rep.warnings.push('Não identifiquei elementos pré-textuais (capa, folha de rosto). A numeração foi aplicada a todas as páginas.');
    if (sawTocField) rep.warnings.push('O sumário automático será atualizado quando você abrir o arquivo no Word (aceite “atualizar campos”).');
    rep.diag.capitulo = capCount; rep.diag.refNoEmph = rep.refNoEmph.length;
    rep.stats = { palavras: rep.words, paginasEstimadas: Math.max(1, Math.round(rep.words / 280)), referencias: refParas.length, titulos: info.size };
    delete rep.styleIndex; rep.surnames = rep.surnames.size;
    return rep;
  }

  // ---------- PDF → DOCX (texto) ----------
  function esc(s) { return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
  function buildDocxFromBlocks(JSZip, blocks) {
    const zip = new JSZip();
    zip.file('[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/word/settings.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.settings+xml"/></Types>');
    zip.file('_rels/.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>');
    zip.file('word/_rels/document.xml.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/settings" Target="settings.xml"/></Relationships>');
    zip.file('word/styles.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles xmlns:w="' + W + '"><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style></w:styles>');
    zip.file('word/settings.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:settings xmlns:w="' + W + '"/>');
    let body = '';
    for (const b of blocks) {
      let ppr = '';
      if (b.center) ppr += '<w:jc w:val="center"/>';
      if (b.pageBreak) ppr = '<w:pageBreakBefore/>' + ppr;
      if (b.indentLeft) ppr += '';
      const indent = b.indentLeft ? '<w:ind w:left="' + Math.round(b.indentLeft) + '"/>' : '';
      const pp = '<w:pPr>' + (b.pageBreak ? '<w:pageBreakBefore/>' : '') + indent + (b.center ? '<w:jc w:val="center"/>' : '') + '</w:pPr>';
      const rs = b.runs.map(r => '<w:r>' + ((r.b || r.i) ? '<w:rPr>' + (r.b ? '<w:b/>' : '') + (r.i ? '<w:i/>' : '') + '</w:rPr>' : '') + '<w:t xml:space="preserve">' + esc(r.t) + '</w:t></w:r>').join('');
      body += '<w:p>' + pp + rs + '</w:p>';
    }
    zip.file('word/document.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="' + W + '" xmlns:r="' + R + '"><w:body>' + body + '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1701" w:right="1134" w:bottom="1134" w:left="1701" w:header="709" w:footer="709" w:gutter="0"/></w:sectPr></w:body></w:document>');
    return zip;
  }

  // pages: [{width,height,items:[{str,x,y,h,bold,italic}]}]  (y medido do topo)
  function blocksFromPdfPages(pages) {
    // remove cabeçalhos/rodapés repetidos e números de página
    const edgeCount = {};
    const lineize = pg => {
      const items = pg.items.filter(i => i.str.trim() || i.str === ' ').sort((a, b) => a.y - b.y || a.x - b.x);
      const lines = [];
      for (const it of items) {
        let L = lines.find(l => Math.abs(l.y - it.y) < Math.max(2, it.h * 0.4));
        if (!L) { L = { y: it.y, h: it.h, items: [] }; lines.push(L); }
        L.items.push(it); L.h = Math.max(L.h, it.h);
      }
      lines.sort((a, b) => a.y - b.y);
      lines.forEach(l => { l.items.sort((a, b) => a.x - b.x); l.x = l.items[0].x; l.xEnd = Math.max(...l.items.map(i => i.x + (i.w || 0))); l.text = l.items.map(i => i.str).join('').replace(/\s+/g, ' ').trim(); });
      return lines.filter(l => l.text);
    };
    const pls = pages.map(pg => ({ pg, lines: lineize(pg) }));
    pls.forEach(({ lines }) => [lines[0], lines[lines.length - 1]].forEach(l => { if (l) { const k = l.text.replace(/\d+/g, '#'); edgeCount[k] = (edgeCount[k] || 0) + 1; } }));
    const blocks = [];
    let cur = null;
    const allH = []; pls.forEach(({ lines }) => lines.forEach(l => allH.push(l.h)));
    allH.sort((a, b) => a - b);
    const bodyH = allH[Math.floor(allH.length / 2)] || 12;
    const gaps = []; pls.forEach(({ lines }) => { for (let i = 1; i < lines.length; i++) { const g = lines[i].y - lines[i - 1].y; if (g > 0) gaps.push(g / lines[i].h); } });
    gaps.sort((a, b) => a - b);
    const gapRatio = gaps[Math.floor(gaps.length * 0.4)] || 1.5;
    const flush = () => { if (cur && cur.runs.length) blocks.push(cur); cur = null; };
    pls.forEach(({ pg, lines }, pi) => {
      const lefts = lines.map(l => l.x).sort((a, b) => a - b);
      const marginL = lefts[Math.floor(lefts.length * 0.15)] || 0;
      const rights = lines.map(l => l.xEnd).sort((a, b) => a - b);
      const marginR = rights[Math.floor(rights.length * 0.85)] || pg.width;
      let prevY = null, prevH = bodyH;
      lines.forEach((l, li) => {
        const k = l.text.replace(/\d+/g, '#');
        if ((li === 0 || li === lines.length - 1) && (/^\d{1,4}$/.test(l.text) || (edgeCount[k] >= Math.max(3, pages.length * 0.5)))) return;
        const gap = prevY === null ? 0 : l.y - prevY;
        const bold = l.items.every(i => i.bold || !i.str.trim());
        const big = l.h > bodyH * 1.15;
        const centered = Math.abs((l.x - marginL) - (marginR - l.xEnd)) < 20 && l.x - marginL > 30;
        const indentFirst = l.x - marginL > 10 && l.x - marginL < 60;
        const indentBlock = l.x - marginL >= 60 && !centered;
        const newPara = !cur || prevY === null || gap > prevH * gapRatio * 1.45 || CAPTION.test(l.text) || SOURCE.test(l.text) || /^\d{1,2}\p{Lu}/u.test(l.text) && l.h < bodyH * 0.95 || bold !== cur.bold || big || cur.big || (indentFirst && !cur.quote) || centered !== cur.center || indentBlock !== !!cur.quote || /^(\d+(\.\d+)*\s+\p{Lu}|[•●▪]\s|[a-z]\)\s)/u.test(l.text) && gap > 0;
        const prevLine = li > 0 ? lines[li - 1] : null;
        const prevFull = prevLine && !/[.:!?]$/.test(prevLine.text) && prevLine.xEnd >= marginR - 50 && cur && !cur.center;
        const cont = cur && prevFull && prevY !== null && gap < prevH * 3.2 && !big && !cur.big && bold === cur.bold && !centered && !indentFirst && !CAPTION.test(l.text) && !SOURCE.test(l.text);
        if (newPara && !cont) {
          flush();
          cur = { runs: [], bold, big, center: centered, quote: indentBlock, indentLeft: indentBlock ? (l.x - marginL) * 20 : 0, pageBreak: li === 0 && pi > 0 && blocks.length > 0 && false };
        } else {
          if (!newPara) { } 
          const last = cur.runs[cur.runs.length - 1];
          if (last && /[A-Za-zÀ-ÿ]-$/.test(last.t) && /^\p{Ll}/u.test(l.text)) last.t = last.t.slice(0, -1);
          else if (last) last.t += ' ';
        }
        for (const it of l.items) {
          const last = cur.runs[cur.runs.length - 1];
          const s = it.str;
          if (last && !!last.b === !!it.bold && !!last.i === !!it.italic) last.t += s;
          else cur.runs.push({ t: s, b: it.bold, i: it.italic });
        }
        cur.runs.forEach(r => r.t = r.t.replace(/\s{2,}/g, ' '));
        prevY = l.y; prevH = l.h;
        if (/[.:]$/.test(l.text) && l.xEnd < marginR - 40) { flush(); prevY = null; }
      });
      // quebra de página: mantém parágrafo se a última linha não fechou frase
      if (cur && /[.:!?]$/.test(cur.runs.map(r => r.t).join('').trim())) flush();
      prevY = null;
    });
    flush();
    blocks.forEach(b => { b.runs = b.runs.map(r => ({ ...r, t: r.t })).filter(r => r.t); if (b.runs.length) { b.runs[0].t = b.runs[0].t.replace(/^\s+/, ''); b.runs[b.runs.length - 1].t = b.runs[b.runs.length - 1].t.replace(/\s+$/, ''); } });
    return blocks.filter(b => b.runs.length);
  }

  async function extractPdfPages(pdfjsLib, data, onProgress, opt) {
    opt = opt || {};
    const pdf = await pdfjsLib.getDocument({ data, disableFontFace: true, isEvalSupported: false }).promise;
    const pages = [];
    const last = opt.maxPages ? Math.min(pdf.numPages, opt.maxPages) : pdf.numPages;
    for (let n = 1; n <= last; n++) {
      const page = await pdf.getPage(n);
      const vp = page.getViewport({ scale: 1 });
      const tc = await page.getTextContent();
      if (!opt.light) { try { await page.getOperatorList(); } catch (e) { } }
      await new Promise(r => setTimeout(r, 0)); // deixa a tela respirar entre páginas
      const fontInfo = {};
      const items = [];
      for (const it of tc.items) {
        if (!('str' in it)) continue;
        let fi = fontInfo[it.fontName];
        if (!fi) {
          let name = '';
          try { const f = page.commonObjs.get(it.fontName); name = (f && (f.name || f.loadedName)) || ''; } catch (e) { }
          name += ' ' + ((tc.styles[it.fontName] || {}).fontFamily || '');
          fi = fontInfo[it.fontName] = { bold: /bold|black|heavy|semibold|,b\b/i.test(name), italic: /italic|oblique/i.test(name) };
        }
        const tr = it.transform;
        const h = Math.hypot(tr[2], tr[3]) || Math.abs(tr[3]) || 10;
        items.push({ str: it.str, x: tr[4], y: vp.height - tr[5], h, w: it.width, bold: fi.bold, italic: fi.italic });
      }
      pages.push({ width: vp.width, height: vp.height, items });
      if (onProgress) onProgress(n, last);
    }
    return pages;
  }


  // ---------- leitura do manual da instituição (sem IA: busca por padrões) ----------
  function rulesFromManualText(raw) {
    const text = String(raw || '').replace(/ /g, ' ').replace(/[ \t]+/g, ' ');
    const sents = text.split(/\n+|(?<=[.;!?])\s+(?=[A-ZÁÉÍÓÚÂÊÔÃÕÇ0-9“"(])/).map(x => x.trim()).filter(x => x.length > 8 && x.length < 700);
    const N = x => parseFloat(String(x).replace(',', '.'));
    const low = x => deaccent(x.toLowerCase());
    const rules = {}, found = [];
    const ev = (field, label, value, sent) => { if (found.some(f => f.field === field)) return false; found.push({ field, label, value, sentence: sent.length > 220 ? sent.slice(0, 217) + '…' : sent }); return true; };
    const NUMCM = /(\d{1,2}(?:[.,]\d{1,2})?)\s*(?:cm|centimetros?)\b/g;
    // margens
    const mg = {};
    let mgSent = '';
    for (const s of sents) {
      const l = low(s); if (!/margem|margens/.test(l)) continue;
      if (/paragraf|recuo|iniciad|afastamento|citac|entre linhas/.test(l)) continue; // fala de recuo, não de margem da página
      const nums = [...l.matchAll(NUMCM)].map(m => ({ v: N(m[1]), i: m.index, e: m.index + m[0].length }));
      if (!nums.length) continue;
      const before = Object.keys(mg).length;
      for (const m of l.matchAll(/(\d{1,2}(?:[.,]\d{1,2})?)\s*(?:cm|centimetros?)\s*\(([^)]{3,60})\)/g))
        for (const side of ['superior', 'inferior', 'esquerda', 'direita']) if (m[2].includes(side) && mg[side] == null) mg[side] = N(m[1]);
      for (const side of ['superior', 'inferior', 'esquerda', 'direita']) {
        if (mg[side] != null) continue;
        let idx = l.indexOf(side); if (idx < 0) continue;
        const after = nums.find(n => n.i > idx && n.i - idx < 45);
        const bef = nums.filter(n => n.e <= idx && idx - n.e < 25).pop();
        const pick = after || bef; if (pick && pick.v >= 1 && pick.v <= 5) mg[side] = pick.v;
      }
      if (Object.keys(mg).length > before) mgSent = mgSent ? mgSent : s;
    }
    if (Object.keys(mg).length) {
      rules.margins = { top: mg.superior ?? 3, left: mg.esquerda ?? 3, bottom: mg.inferior ?? 2, right: mg.direita ?? 2 };
      const r = rules.margins;
      ev('margins', 'Margens', `superior ${r.top} · esquerda ${r.left} · inferior ${r.bottom} · direita ${r.right} cm`.replace(/\./g, ','), mgSent);
    }
    for (const s of sents) {
      const l = low(s);
      const aboutQuote = /citac/.test(l), aboutNote = /nota|rodape|legenda|paginac|ficha|tabela/.test(l), aboutRef = /referenc/.test(l);
      // família da fonte
      if (!rules.font && /fonte|letra|tipo/.test(l)) {
        const hasT = /times new roman/.test(l), hasA = /\barial\b/.test(l);
        if (hasT !== hasA) { rules.font = hasT ? 'Times New Roman' : 'Arial'; ev('font', 'Fonte', rules.font, s); }
      }
      // tamanho da fonte do texto
      const exc = l.search(/excet|exceto|excec|salvo|com excecao|menos as|menos nas/);
      const head = exc > 0 ? l.slice(0, exc) : l, tail = exc > 0 ? l.slice(exc) : '';
      const headMain = !/citac|nota|rodape|legenda|paginac|ficha|tabela/.test(head);
      if (rules.fontSize == null && /(fonte|tamanho|corpo|letra)/.test(head) && headMain) {
        const m = head.match(/(?:tamanho|corpo|fonte|letra)[^0-9]{0,20}(1[0-4])(?!\s*(?:cm|,\d))\b/) || head.match(/\b(1[0-4])\s*(?:pt|pontos)\b/);
        if (m) { rules.fontSize = +m[1]; ev('fontSize', 'Tamanho do texto', m[1], s); }
      }
      // tamanho menor
      const smallSrc = tail || ((aboutQuote || aboutNote) ? l : '');
      if (rules.smallSize == null && smallSrc && /(tamanho|corpo|fonte|letra)/.test(smallSrc)) {
        const m = smallSrc.match(/(?:tamanho|corpo|fonte|letra)[^0-9]{0,40}(\d{1,2})(?!\s*(?:cm|,\d))\b/) || smallSrc.match(/\b(\d{1,2})\s*(?:pt|pontos)\b/);
        if (m && +m[1] >= 8 && +m[1] <= 11) { rules.smallSize = +m[1]; ev('smallSize', 'Tamanho menor (citações longas, notas, legendas)', m[1], s); }
      }
      // entrelinha do texto
      if (rules.lineSpacing == null && /(espacamento|entrelinha|espaco entre (as )?linhas|espaco entrelinhas)/.test(l) && !aboutQuote && !aboutNote && !aboutRef) {
        let v = null;
        if (/\b1[,.]5\b|um e meio/.test(l)) v = 1.5; else if (/\bduplo\b|\b2[,.]0\b/.test(l)) v = 2; else if (/\b1[,.]15\b/.test(l)) v = 1.15; else if (/\bsimples\b/.test(l) && !/1[,.]5/.test(l)) v = 1;
        if (v) { rules.lineSpacing = v; ev('lineSpacing', 'Entrelinha do texto', String(v).replace('.', ','), s); }
      }
      // recuo do parágrafo
      if (rules.indentCm == null && /(paragrafo|primeira linha)/.test(l) && /(recuo|entrada|adentramento|tabulac|afastamento|iniciad)/.test(l) && !aboutQuote && !/sem (afastamento|recuo)|referenc/.test(l)) {
        // ignora números de entrelinha (“espaçamento entre linhas de 1,5 cm”)
        const m = [...l.matchAll(NUMCM)].filter(x => !/(entre linhas|espacamento)[^.]{0,20}$/.test(l.slice(Math.max(0, x.index - 40), x.index))).map(x => N(x[1])).find(v => v > 0 && v <= 3);
        if (m != null) { rules.indentCm = m; ev('indentCm', 'Recuo da primeira linha', String(m).replace('.', ',') + ' cm', s); }
      }
      // recuo da citação longa
      if (rules.quoteIndentCm == null && aboutQuote && /(recuo|margem esquerda|afastamento|adentramento)/.test(l)) {
        const m = [...l.matchAll(NUMCM)].map(x => N(x[1])).find(v => v >= 1.5 && v <= 7);
        if (m != null) { rules.quoteIndentCm = m; ev('quoteIndentCm', 'Recuo da citação longa', String(m).replace('.', ',') + ' cm', s); }
      }
      // numeração das páginas
      if (!rules.pageNumPos && /(numerac|paginac|numero da pagina|numero das paginas|numeradas|numero da folha)/.test(l)) {
        let v = null;
        if (/(canto )?superior direit/.test(l)) v = 'top-right';
        else if (/(canto )?inferior direit/.test(l)) v = 'bottom-right';
        else if (/(rodape|inferior)[^.]{0,40}(centr)|(centr)[^.]{0,40}(rodape|inferior)/.test(l)) v = 'bottom-center';
        else if (/(superior|cabecalho)[^.]{0,40}(centr)|(centr)[^.]{0,40}(superior|cabecalho)/.test(l)) v = 'top-center';
        if (v) { rules.pageNumPos = v; ev('pageNumPos', 'Numeração das páginas', { 'top-right': 'canto superior direito', 'bottom-right': 'canto inferior direito', 'bottom-center': 'rodapé, ao centro', 'top-center': 'cabeçalho, ao centro' }[v], s); }
      }
      // títulos das seções primárias centralizados
      if (!rules.headCenter && /(titulo|secao|secoes)/.test(l) && /(primari|capitulo|secoes principais)/.test(l) && /centraliz/.test(l) && !/sem indicativo|nao numerad/.test(l)) {
        rules.headCenter = true; ev('headCenter', 'Títulos das seções primárias', 'centralizados', s);
      }
      // referências
      if (aboutRef && /(espaco|espacamento|entrelinha)/.test(l)) {
        if (rules.refsLine == null) { if (/simples/.test(l)) { rules.refsLine = 1; ev('refsLine', 'Entrelinha das referências', 'simples', s); } else if (/1[,.]5/.test(l)) { rules.refsLine = 1.5; ev('refsLine', 'Entrelinha das referências', '1,5', s); } }
        if (rules.refsGap == null && /(linha em branco|espaco simples em branco|espaco duplo entre|separad)/.test(l)) { rules.refsGap = true; ev('refsGap', 'Linha em branco entre referências', 'sim', s); }
      }
      if (aboutRef && rules.refsAlign == null && /(alinhad|justificad)/.test(l)) {
        if (/justificad/.test(l) && !/nao (devem ser )?justificad/.test(l)) { rules.refsAlign = 'both'; ev('refsAlign', 'Alinhamento das referências', 'justificado', s); }
        else if (/esquerda/.test(l)) { rules.refsAlign = 'left'; ev('refsAlign', 'Alinhamento das referências', 'à esquerda', s); }
      }
    }
    // palavras-chave: manual ainda no padrão de 2003 (separadas por ponto)
    for (const s of sents) { const l = low(s); if (/palavras?-chave/.test(l) && /separad[ao]s?\s+(entre si\s+)?por\s+ponto(?!\s*e\s*virgula|-e-virgula)/.test(l)) { rules.kwPeriod = true; ev('kwPeriod', 'Palavras-chave', 'separadas por ponto (regra do manual)', s); break; } }
    // título da lista de referências exigido pelo manual
    for (const s of sents) { if (/REFER[ÊE]NCIAS\s+BIBLIOGR[ÁA]FICAS/.test(s) && !/\bn[ãa]o\b.{0,60}REFER[ÊE]NCIAS\s+BIBLIOGR/i.test(s)) { rules.refsTitleKeep = true; ev('refsTitleKeep', 'Título das referências', '“REFERÊNCIAS BIBLIOGRÁFICAS” (o manual usa este título)', s); break; } }
    return { rules, found };
  }

  // ---------- modelo (template) da instituição: lê as regras da própria formatação ----------
  const TEMPLATE_HINTS = /nome (completo )?d[oa] (autor|aluno|estudante|discente)|t[íi]tulo do trabalho|subt[íi]tulo|lorem ipsum|digite (aqui|o)|insira (aqui|o)|\bxxx+\b|nome d[oa] (orientador|institui[çc][ãa]o|curso)|cidade\s*[–—-]?\s*(uf|estado)|\bano\b\s*$|modelo de (tcc|trabalho|monografia|artigo)/im;
  function looksLikeTemplate(text) { const m = String(text).match(new RegExp(TEMPLATE_HINTS.source, 'gim')); return m ? m.length : 0; }
  async function rulesFromTemplateDocx(zip, DP) {
    const parse = s => new DP().parseFromString(s, 'application/xml');
    const doc = parse(await zip.file('word/document.xml').async('string'));
    const sdoc = zip.file('word/styles.xml') ? parse(await zip.file('word/styles.xml').async('string')) : null;
    const rules = {}, found = [];
    const add = (field, label, value, how) => found.push({ field, label, value, sentence: how });
    const cm = tw => Math.round((+tw / CM) * 20) / 20;
    const fmt = v => String(v).replace('.', ',');
    // margens (última seção do documento)
    const sps = all(doc.documentElement, 'sectPr'); const sp = sps[sps.length - 1];
    const mg = sp && kid(sp, 'pgMar');
    if (mg) {
      rules.margins = { top: cm(attr(mg, 'top')), left: cm(attr(mg, 'left')), bottom: cm(attr(mg, 'bottom')), right: cm(attr(mg, 'right')) };
      if (Object.values(rules.margins).every(v => v > 0.5 && v < 6)) add('margins', 'Margens', 'superior ' + fmt(rules.margins.top) + ' · esquerda ' + fmt(rules.margins.left) + ' · inferior ' + fmt(rules.margins.bottom) + ' · direita ' + fmt(rules.margins.right) + ' cm', 'Configuração de página do modelo');
      else delete rules.margins;
    }
    // estilos
    const styles = sdoc ? all(sdoc.documentElement, 'style') : [];
    const styleById = {}; styles.forEach(st => { styleById[attr(st, 'styleId')] = st; });
    const dd = sdoc && kid(sdoc.documentElement, 'docDefaults');
    const defR = dd && kid(kid(dd, 'rPrDefault'), 'rPr'), defP = dd && kid(kid(dd, 'pPrDefault'), 'pPr');
    const normal = styles.find(st => attr(st, 'type') === 'paragraph' && attr(st, 'default') === '1') || styleById.Normal;
    const sProp = (st, box, name, seen = 0) => { if (!st || seen > 8) return null; const b = kid(st, box), v = b && kid(b, name); if (v) return v; const base = kid(st, 'basedOn'); return base ? sProp(styleById[attr(base, 'val')], box, name, seen + 1) : null; };
    const fontOf = el => el && (attr(el, 'ascii') || attr(el, 'hAnsi'));
    // corpo do texto: parágrafos comuns com bastante texto
    const W2 = (k, m, v, n) => { m[v] = (m[v] || 0) + n; };
    const fonts = {}, sizes = {}, lines = {}, inds = {}, jcs = {}, qinds = {}, qsizes = {};
    const paras = all(doc.documentElement, 'p').filter(p => !ancestor(p, 'tbl') && !ancestor(p, 'txbxContent'));
    for (const p of paras) {
      const t = pText(p).trim(); if (t.length < 120) continue;
      const pp = kid(p, 'pPr'), sid = attr(kid(pp, 'pStyle'), 'val'), st = sid ? styleById[sid] : normal;
      if (st && /heading|t[íi]tulo|caption|legenda|toc|sum/i.test((attr(kid(st, 'name'), 'val') || '') + sid)) continue;
      const sp2 = kid(pp, 'spacing') || sProp(st, 'pPr', 'spacing') || (defP && kid(defP, 'spacing'));
      const ind = kid(pp, 'ind') || sProp(st, 'pPr', 'ind');
      const left = ind ? +(attr(ind, 'left') || attr(ind, 'start') || 0) : 0, first = ind ? +(attr(ind, 'firstLine') || 0) : 0;
      let sz = null, font = null;
      for (const r of all(p, 'r')) { const rp = kid(r, 'rPr'); const n = (kid(r, 't') || {}).textContent ? kid(r, 't').textContent.length : 0; if (!n) continue;
        const s1 = kid(rp, 'sz') ? +attr(kid(rp, 'sz'), 'val') : null; const f1 = fontOf(kid(rp, 'rFonts'));
        sz = s1 || sz; font = f1 || font;
        W2(0, fonts, f1 || fontOf(sProp(st, 'rPr', 'rFonts')) || fontOf(defR && kid(defR, 'rFonts')) || '', n); }
      sz = sz || (sProp(st, 'rPr', 'sz') ? +attr(sProp(st, 'rPr', 'sz'), 'val') : (defR && kid(defR, 'sz') ? +attr(kid(defR, 'sz'), 'val') : 22));
      if (left >= 1.5 * CM && first < 100) { if (left <= 6 * CM && !/apresentad[oa]|requisito|obten[çc][ãa]o do t[íi]tulo/i.test(t)) { W2(0, qinds, cm(left), t.length); W2(0, qsizes, sz / 2, t.length); } continue; }
      W2(0, sizes, sz / 2, t.length);
      if (sp2 && (!attr(sp2, 'lineRule') || attr(sp2, 'lineRule') === 'auto') && attr(sp2, 'line')) W2(0, lines, Math.round(+attr(sp2, 'line') / 240 * 100) / 100, t.length);
      const firstRun = all(p, 'r')[0]; const startsTab = firstRun && Array.from(firstRun.childNodes).some(n => n.nodeType === 1 && n.localName === 'tab') && !(kid(firstRun, 't') && kid(firstRun, 't').textContent.trim());
      W2(0, inds, first > 0 ? cm(first) : (startsTab || /^\s{3,}/.test(pText(p)) ? 1.25 : 0), t.length);
      const jc = attr(kid(pp, 'jc') || sProp(st, 'pPr', 'jc'), 'val'); if (jc) W2(0, jcs, jc, t.length);
    }
    const top = m => { const e = Object.entries(m).filter(([k]) => k !== ''); e.sort((a, b) => b[1] - a[1]); return e.length ? e[0][0] : null; };
    const f = top(fonts); if (f) { rules.font = /arial/i.test(f) ? 'Arial' : /times/i.test(f) ? 'Times New Roman' : f; if (/arial|times/i.test(f)) add('font', 'Fonte', rules.font, 'Fonte do texto do modelo'); else delete rules.font; }
    const z = top(sizes); if (z) { rules.fontSize = +z; add('fontSize', 'Tamanho do texto', fmt(+z), 'Tamanho da fonte do texto do modelo'); }
    const l = top(lines); if (l) { rules.lineSpacing = +l >= 1.4 && +l <= 1.6 ? 1.5 : +l; add('lineSpacing', 'Entrelinha do texto', fmt(rules.lineSpacing), 'Espaçamento entre linhas do texto do modelo'); }
    const i = top(inds); if (i != null) { rules.indentCm = +i; add('indentCm', 'Recuo da primeira linha', fmt(+i) + ' cm', 'Recuo de parágrafo do modelo'); }
    const q = top(qinds); if (q) { rules.quoteIndentCm = +q; add('quoteIndentCm', 'Recuo da citação longa', fmt(+q) + ' cm', 'Citação longa no modelo'); const qs = top(qsizes); if (qs && +qs < (rules.fontSize || 12)) { rules.smallSize = +qs; add('smallSize', 'Tamanho menor', fmt(+qs), 'Fonte da citação longa no modelo'); } }
    // numeração das páginas: cabeçalho ou rodapé com campo PAGE
    for (const fn of Object.keys(zip.files).filter(n => /^word\/(header|footer)\d*\.xml$/.test(n))) {
      const x = await zip.file(fn).async('string'); if (!/PAGE/.test(x)) continue;
      const hd = parse(x); const pg = all(hd.documentElement, 'p').find(p => /PAGE/.test(p.textContent + all(p, 'instrText').map(e => e.textContent).join('') + all(p, 'fldSimple').map(e => attr(e, 'instr')).join('')));
      const jc = pg ? attr(kid(kid(pg, 'pPr'), 'jc'), 'val') : null;
      rules.pageNumPos = (/footer/.test(fn) ? 'bottom' : 'top') + '-' + (jc === 'center' ? 'center' : 'right');
      add('pageNumPos', 'Numeração das páginas', { 'top-right': 'canto superior direito', 'top-center': 'superior, ao centro', 'bottom-right': 'canto inferior direito', 'bottom-center': 'inferior, ao centro' }[rules.pageNumPos], 'Cabeçalho/rodapé do modelo');
      break;
    }
    // referências: parágrafos depois do título REFERÊNCIAS
    let ri = -1; paras.forEach((p, k) => { if (/^REFER[ÊE]NCIAS(\s+BIBLIOGR\S*)?\s*$/i.test(pText(p).trim())) ri = k; });
    if (ri >= 0) {
      const refs = paras.slice(ri + 1, ri + 12).filter(p => pText(p).trim().length > 30);
      if (refs.length) {
        const p0 = refs[0], pp = kid(p0, 'pPr'), st = attr(kid(pp, 'pStyle'), 'val') ? styleById[attr(kid(pp, 'pStyle'), 'val')] : normal;
        const sp3 = kid(pp, 'spacing') || sProp(st, 'pPr', 'spacing'); const jc = attr(kid(pp, 'jc') || sProp(st, 'pPr', 'jc'), 'val');
        if (sp3 && attr(sp3, 'line')) { rules.refsLine = +attr(sp3, 'line') >= 330 ? 1.5 : 1; add('refsLine', 'Entrelinha das referências', rules.refsLine === 1 ? 'simples' : '1,5', 'Referências do modelo'); }
        if (jc) { rules.refsAlign = jc === 'both' ? 'both' : 'left'; add('refsAlign', 'Alinhamento das referências', rules.refsAlign === 'both' ? 'justificado' : 'à esquerda', 'Referências do modelo'); }
      }
    }
    // título com caixa e centralização: estilo Título 1 centralizado?
    const h1 = styleById.Heading1 || styles.find(st => /heading 1|t[íi]tulo 1/i.test(attr(kid(st, 'name'), 'val') || ''));
    if (h1 && attr(sProp(h1, 'pPr', 'jc'), 'val') === 'center') { rules.headCenter = true; add('headCenter', 'Títulos de seção', 'centralizados', 'Estilo Título 1 do modelo'); }
    return { rules, found };
  }
  // modelo em PDF: estimativa pelas posições do texto
  function rulesFromTemplatePdf(pages) {
    const rules = {}, found = []; const PT = 72 / 2.54;
    const body = pages.slice(Math.min(2, pages.length - 1));
    const xs = [], xe = [], ys = [], ye = [], hs = {};
    let numTop = 0, numBot = 0, numCenter = 0, numRight = 0;
    for (const pg of body) {
      const its = pg.items.filter(i => i.str.trim()); if (its.length < 8) continue;
      for (const it of its) { hs[Math.round(it.h)] = (hs[Math.round(it.h)] || 0) + it.str.length; }
      const num = its.filter(i => /^\d{1,3}$/.test(i.str.trim()));
      const cand = num.find(i => i.y < pg.height * 0.12 || i.y > pg.height * 0.9);
      if (cand) { if (cand.y < pg.height * 0.12) numTop++; else numBot++; if (Math.abs(cand.x + cand.w / 2 - pg.width / 2) < 30) numCenter++; else numRight++; }
      const rest = its.filter(i => i !== cand && i.str.length > 3);
      if (!rest.length) continue;
      xs.push(Math.min(...rest.map(i => i.x))); xe.push(pg.width - Math.max(...rest.map(i => i.x + i.w)));
      ys.push(Math.min(...rest.map(i => i.y - i.h))); ye.push(pg.height - Math.max(...rest.map(i => i.y)));
    }
    const med = a => { if (!a.length) return null; const b = a.slice().sort((x, y) => x - y); return b[Math.floor(b.length / 2)]; };
    const r1 = v => Math.round(v / PT * 2) / 2;
    if (xs.length >= 2) {
      const mn = a => Math.min(...a);
      const est = { left: r1(med(xs)), right: r1(mn(xe)), top: r1(med(ys)), bottom: r1(mn(ye)) };
      const def = { top: 3, left: 3, bottom: 2, right: 2 }, ok = k => est[k] >= 1 && est[k] <= 5;
      if (['left', 'top'].every(ok)) {
        rules.margins = {}; const miss = [];
        for (const k of ['top', 'left', 'bottom', 'right']) { if (ok(k)) rules.margins[k] = est[k]; else { rules.margins[k] = def[k]; miss.push(k); } }
        const f = v => String(v).replace('.', ',');
        found.push({ field: 'margins', label: 'Margens', value: 'superior ' + f(rules.margins.top) + ' · esquerda ' + f(rules.margins.left) + ' · inferior ' + f(rules.margins.bottom) + ' · direita ' + f(rules.margins.right) + ' cm (estimadas' + (miss.length ? '; ' + miss.map(k => ({ top: 'superior', left: 'esquerda', bottom: 'inferior', right: 'direita' })[k]).join(' e ') + ' no padrão ABNT' : '') + ')', sentence: 'Medido pela posição do texto nas páginas do modelo em PDF' });
      }
    }
    const topH = Object.entries(hs).sort((a, b) => b[1] - a[1])[0];
    if (topH && +topH[0] >= 9 && +topH[0] <= 14) { rules.fontSize = +topH[0]; found.push({ field: 'fontSize', label: 'Tamanho do texto', value: String(rules.fontSize) + ' (estimado)', sentence: 'Medido pela altura do texto no PDF' }); }
    if (numTop + numBot >= 2) { rules.pageNumPos = (numTop >= numBot ? 'top' : 'bottom') + '-' + (numCenter > numRight ? 'center' : 'right'); found.push({ field: 'pageNumPos', label: 'Numeração das páginas', value: rules.pageNumPos.replace('top-right', 'canto superior direito').replace('top-center', 'superior, ao centro').replace('bottom-right', 'canto inferior direito').replace('bottom-center', 'inferior, ao centro'), sentence: 'Posição dos números de página no PDF' }); }
    return { rules, found };
  }

  const api = { rulesFromManualText, rulesFromTemplateDocx, rulesFromTemplatePdf, looksLikeTemplate, extractPdfPages, formatDocx, buildDocxFromBlocks, blocksFromPdfPages, parseAuthors };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.NormaPronta = api;
})(typeof window !== 'undefined' ? window : globalThis);
