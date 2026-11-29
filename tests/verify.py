# Verificador automático: compara original x formatado e aponta falhas.
import json, os, re, subprocess, sys, zipfile, collections, difflib, unicodedata

C = '/home/claude/corpus'
IN, OUT, OUT2, PDF = f'{C}/in', f'{C}/out', f'{C}/out2', f'{C}/pdf'
os.makedirs(PDF, exist_ok=True)
only = sys.argv[1] if len(sys.argv) > 1 else ''
files = sorted(f for f in os.listdir(IN) if f.endswith('.docx') and only in f)
report = json.load(open(f'{C}/report.json'))


def xml(path, part='word/document.xml'):
    with zipfile.ZipFile(path) as z:
        return z.read(part).decode('utf8') if part in z.namelist() else ''


def paras_text(path):
    x = xml(path)
    x = re.sub(r'<w:del\b.*?</w:del>', '', x, flags=re.S)                 # revisões apagadas
    x = re.sub(r'<mc:Fallback>.*?</mc:Fallback>', '', x, flags=re.S)      # duplicata de caixas de texto
    out = []
    for p in re.findall(r'<w:p[ >].*?</w:p>', x, flags=re.S):
        out.append(''.join(re.findall(r'<w:t(?: [^>]*)?>([^<]*)</w:t>', p)))
    return out


def norm_tokens(txt):
    t = unicodedata.normalize('NFC', txt).lower()
    t = re.sub(r'\.{3,}|…+', ' ', t)
    toks = re.findall(r'[\wà-ÿ]+', t)
    return [re.sub(r'(?<=[a-zà-ÿ])\d+$', '', k) for k in toks]   # “INTRODUÇÃO4” do sumário digitado


def pdf(path, tag):
    dst = f'{PDF}/{tag}'
    os.makedirs(dst, exist_ok=True)
    name = os.path.basename(path).replace('.docx', '.pdf')
    if not os.path.exists(f'{dst}/{name}') or os.path.getmtime(f'{dst}/{name}') < os.path.getmtime(path):
        subprocess.run(['soffice', '--headless', '--convert-to', 'pdf', '--outdir', dst, path], capture_output=True, timeout=180)
    return f'{dst}/{name}'


def pages(pdfpath):
    try:
        n = int(re.search(r'Pages:\s+(\d+)', subprocess.run(['pdfinfo', pdfpath], capture_output=True, text=True).stdout).group(1))
    except Exception:
        return []
    imgs = collections.Counter()
    for line in subprocess.run(['pdfimages', '-list', pdfpath], capture_output=True, text=True).stdout.splitlines()[2:]:
        parts = line.split()
        if parts and parts[0].isdigit(): imgs[int(parts[0])] += 1
    txt = subprocess.run(['pdftotext', '-layout', pdfpath, '-'], capture_output=True, text=True).stdout.split('\f')
    return [{'n': i + 1, 'text': txt[i] if i < len(txt) else '', 'imgs': imgs[i + 1]} for i in range(n)]


def heading_texts(path):
    """títulos de 1º nível no resultado: estilo Heading1 do app"""
    x = xml(path); res = []
    for p in re.findall(r'<w:p[ >].*?</w:p>', x, flags=re.S):
        if re.search(r'<w:pStyle w:val="(Heading1|Ttulo1|Titulo1)"', p) or ('ABNTTituloSemIndicativo' in p):
            t = ''.join(re.findall(r'<w:t(?: [^>]*)?>([^<]*)</w:t>', p)).strip()
            if t: res.append((t, 'pageBreakBefore' in p))
    return res


def check(f):
    probs, info = [], []
    o, r, r2 = f'{IN}/{f}', f'{OUT}/{f}', f'{OUT2}/{f}'
    rep = report.get(f, {})
    if rep.get('error'): return [f'ERRO no motor: {rep["error"][:200]}'], info
    # 1) XML em ordem
    oc = subprocess.run(['node', '/home/claude/abnt/test/order.js', r], capture_output=True, text=True, cwd='/home/claude/abnt/test').stdout
    m = re.search(r'order problems: (\d+)', oc)
    oo = subprocess.run(['node', '/home/claude/abnt/test/order.js', o], capture_output=True, text=True, cwd='/home/claude/abnt/test').stdout
    mo = re.search(r'order problems: (\d+)', oo)
    if m and mo and int(m.group(1)) > int(mo.group(1)): probs.append(f'XML fora de ordem: {m.group(1)} (original {mo.group(1)})')
    # 2) texto preservado
    ot, rt = paras_text(o), paras_text(r)
    A, B = norm_tokens(' '.join(ot)), norm_tokens(' '.join(rt))
    ca, cb = collections.Counter(A), collections.Counter(B)
    allowed = {'bibliográficas', 'bibliográfico', 'referencial', 'capítulo', 'capitulo', 'lt', 'gt', 'acessado', 'acesso', 'o', 'a', 'de', 'em',
               'janeiro', 'fevereiro', 'março', 'abril', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'}
    lost = {k: v for k, v in (ca - cb).items() if k not in allowed and not k.isdigit()}
    extra = {k: v for k, v in (cb - ca).items() if not k.isdigit() and k not in {'referências', 'seção', 'fonte', 'elaborado', 'pelo', 'próprio', 'autor', 'figura', 'nesta'}}
    if lost: probs.append(f'Texto perdido ({sum(lost.values())} palavras): ' + ', '.join(f'{k}×{v}' for k, v in list(lost.items())[:12]))
    if sum(extra.values()) > 6: probs.append(f'Texto a mais ({sum(extra.values())} palavras): ' + ', '.join(f'{k}×{v}' for k, v in list(extra.items())[:12]))
    # 3) ordem do texto (referências podem ser reordenadas)
    def core_seq(ps):
        keep = [x for x in ps if x.strip() and not re.match(r'^\s*(\[\d+\]\s*)?[A-ZÀ-Ý][A-ZÀ-Ý\- ]{1,40}[,.]', x) and not re.search(r'(\.{4,}|\t)\s*\d{1,3}\s*$|\D\d{1,3}$', x.strip())]
        return norm_tokens(' '.join(keep))
    A2, B2 = core_seq(ot), core_seq(rt)
    sm = difflib.SequenceMatcher(None, A2, B2, autojunk=False).ratio() if len(A2) < 40000 else 1
    if sm < 0.95: probs.append(f'Ordem do texto mudou (semelhança {sm:.2f})')
    # 4) PDF: páginas em branco, imagens, tamanho
    po, pr, pr2 = pages(pdf(o, 'in')), pages(pdf(r, 'out')), pages(pdf(r2, 'out2'))
    if not pr: probs.append('Resultado não abriu/converteu no LibreOffice'); return probs, info
    blank = [p['n'] for p in pr if len(re.sub(r'\s', '', p['text'])) < 3 and p['imgs'] == 0]
    if blank: probs.append(f'Página(s) em branco: {blank}')
    io, ir = sum(p['imgs'] for p in po), sum(p['imgs'] for p in pr)
    if ir < io: probs.append(f'Imagens sumiram: {io} → {ir}')
    if po and (len(pr) > len(po) * 2.3 + 2): probs.append(f'Páginas demais: {len(po)} → {len(pr)}')
    info.append(f'páginas {len(po)}→{len(pr)}')
    # 5) notas e tabelas preservadas
    fo, fr = len(re.findall(r'<w:footnote [^>]*w:id="[1-9]', xml(o, 'word/footnotes.xml'))), len(re.findall(r'<w:footnote [^>]*w:id="[1-9]', xml(r, 'word/footnotes.xml')))
    if fr < fo: probs.append(f'Notas de rodapé sumiram: {fo} → {fr}')
    to, tr = xml(o).count('<w:tbl>'), xml(r).count('<w:tbl>')
    if tr < to: probs.append(f'Tabelas sumiram: {to} → {tr}')
    # 6) títulos primários no topo da página
    for t, should_top in heading_texts(r):
        if not should_top: continue
        key = re.sub(r'\s+', ' ', t)[:25].upper()
        def has_line(p):
            for l in p['text'].splitlines():
                L = re.sub(r'\s+', ' ', l).strip().upper()
                full = re.sub(r'\s+', ' ', t).strip().upper()
                if (L == full or (len(full) > 25 and L.startswith(key[:20]))) and not re.search(r'\.{3,}|\s\d{1,3}$', L): return True
            return False
        pg = next((p for p in pr if has_line(p) and not re.search(r'^\s*SUM[ÁA]RIO\s*$', p['text'], flags=re.M)), None)
        if not pg: continue
        lines = [l.strip() for l in pg['text'].splitlines() if l.strip()]
        lines = [l for l in lines if not re.fullmatch(r'\d{1,3}', l)]
        if lines and key[:15] not in re.sub(r'\s+', ' ', ' '.join(lines[:2])).upper():
            probs.append(f'Título “{t[:40]}” não começa no topo da página {pg["n"]}')
    # 7) numeração das páginas: aparece na introdução, não na capa
    intro = next((p for p in pr if re.search(r'^\s*(1\s+)?INTRODU[ÇC][ÃA]O\s*$', p['text'], flags=re.M)), None)
    def numbered(p): return any(re.fullmatch(r'\d{1,3}', l.strip()) for l in p['text'].splitlines() if l.strip())
    if intro and not numbered(intro): probs.append(f'Sem número de página na introdução (pág. {intro["n"]})')
    if intro and intro['n'] > 1 and numbered(pr[0]): probs.append('Número de página aparece na capa')
    # 8) idempotência: formatar de novo não pode mudar a estrutura
    if pr2 and abs(len(pr2) - len(pr)) > 1: probs.append(f'Formatar de novo muda o nº de páginas: {len(pr)} → {len(pr2)}')
    t2 = norm_tokens(' '.join(paras_text(r2)))
    if collections.Counter(B) != collections.Counter(t2):
        d = (collections.Counter(B) - collections.Counter(t2)) + (collections.Counter(t2) - collections.Counter(B))
        if sum(d.values()) > 2: probs.append(f'Formatar de novo muda o texto: {list(d.items())[:6]}')
    b2 = [p['n'] for p in pr2 if len(re.sub(r'\s', '', p['text'])) < 3 and p['imgs'] == 0]
    if b2: probs.append(f'Ao formatar de novo surgem páginas em branco: {b2}')
    # 9) estilo base
    st = xml(r, 'word/styles.xml')
    nm = re.search(r'<w:style w:type="paragraph" w:default="1"[^>]*>.*?</w:style>', st, flags=re.S)
    if nm:
        s = nm.group(0)
        if "w:line=" not in s: probs.append("Estilo Normal sem entrelinha")
        if 'w:val="24"' not in s and 'w:sz w:val="24"' not in st[:3000]: probs.append('Estilo Normal sem fonte 12')
    # 10) fontes estranhas sobrando no corpo
    body = xml(r)
    fonts = collections.Counter(re.findall(r'w:ascii="([^"]+)"', body))
    odd = {k: v for k, v in fonts.items() if k not in ('Times New Roman', 'Arial', 'Symbol', 'Wingdings', 'Courier New', 'Cambria Math')}
    if odd: probs.append(f'Fontes fora do padrão no texto: {odd}')
    if rep.get('warnings'): info.append(f'{len(rep["warnings"])} aviso(s)')
    return probs, info


total = 0
for f in files:
    try:
        probs, info = check(f)
    except Exception as e:
        probs, info = [f'verificador falhou: {e}'], []
    total += len(probs)
    print(('✔ ' if not probs else '✘ ') + f + '  [' + '; '.join(info) + ']')
    for p in probs: print('     - ' + p)
print(f'\nTOTAL DE PROBLEMAS: {total}')
