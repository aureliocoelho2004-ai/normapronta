# Gera documentos de teste com erros comuns de alunos (formatação bagunçada).
import copy, os, random
from docx import Document
from docx.shared import Pt, Cm, RGBColor
from docx.enum.text import WD_ALIGN_PARAGRAPH, WD_BREAK
from docx.enum.section import WD_ORIENT, WD_SECTION
from docx.oxml.ns import qn
from docx.oxml import OxmlElement, parse_xml

OUT = '/home/claude/corpus/in'
IMG = '/home/claude/corpus/src'
random.seed(7)

LOREM = ("A formatação de trabalhos acadêmicos segue normas que organizam a apresentação do conteúdo, "
         "facilitando a leitura e a verificação das informações pelo leitor e pela banca avaliadora. "
         "Diversos autores destacam que a padronização contribui para a qualidade da comunicação científica, "
         "pois garante que elementos como citações, referências e ilustrações sejam reconhecidos com facilidade.")
LONGQ = ("A normalização documental constitui um conjunto de procedimentos que visa garantir a uniformidade "
         "na apresentação de documentos técnicos e científicos, permitindo que leitores de diferentes áreas "
         "identifiquem com rapidez a estrutura do texto, as fontes consultadas e os dados apresentados, o que "
         "favorece a avaliação crítica e a reprodução dos resultados obtidos pela pesquisa em diferentes contextos")

REFS = [
    "SOUZA, Ana Maria. Metodologia científica aplicada. 3. ed. Rio de Janeiro: Vozes, 2019.",
    "ALMEIDA, Carlos; PEREIRA, João. Normalização de documentos. Revista de Biblioteconomia, v. 10, n. 2, p. 33-48, 2021.",
    "BRASIL. Lei nº 9.610, de 19 de fevereiro de 1998. Dispõe sobre direitos autorais. Diário Oficial da União, Brasília, DF, 20 fev. 1998.",
    "SILVA, João Carlos. A forma do texto acadêmico. São Paulo: Atlas, 2020.",
    "INSTITUTO BRASILEIRO DE GEOGRAFIA E ESTATÍSTICA. Censo demográfico 2022. Rio de Janeiro: IBGE, 2023. Disponível em: https://www.ibge.gov.br. Acesso em: 5 nov. 2026.",
    "MARTINS, Pedro et al. Estudo de caso em clínica veterinária. Ciência Animal, v. 5, p. 1-9, 2018.",
]


def font(run, name=None, size=None, bold=None, italic=None, color=None):
    if name:
        run.font.name = name
        run._element.rPr.rFonts.set(qn('w:eastAsia'), name)
    if size: run.font.size = Pt(size)
    if bold is not None: run.bold = bold
    if italic is not None: run.italic = italic
    if color: run.font.color.rgb = RGBColor(*color)


def P(doc, text='', bold=False, size=None, name=None, align=None, first=None, left=None, line=None,
      after=None, before=None, italic=False, pbb=False, color=None, style=None):
    p = doc.add_paragraph(style=style) if style else doc.add_paragraph()
    if text:
        r = p.add_run(text); font(r, name, size, bold or None, italic or None, color)
    pf = p.paragraph_format
    if align: pf.alignment = {'c': WD_ALIGN_PARAGRAPH.CENTER, 'j': WD_ALIGN_PARAGRAPH.JUSTIFY, 'r': WD_ALIGN_PARAGRAPH.RIGHT, 'l': WD_ALIGN_PARAGRAPH.LEFT}[align]
    if first is not None: pf.first_line_indent = Cm(first)
    if left is not None: pf.left_indent = Cm(left)
    if line is not None: pf.line_spacing = line
    if after is not None: pf.space_after = Pt(after)
    if before is not None: pf.space_before = Pt(before)
    if pbb: pf.page_break_before = True
    return p


def br(doc):
    doc.add_paragraph().add_run().add_break(WD_BREAK.PAGE)


def blanks(doc, n):
    for _ in range(n): doc.add_paragraph()


def margins(doc, t=2.5, l=2.5, b=2.5, r=2.5):
    for s in doc.sections:
        s.top_margin, s.left_margin, s.bottom_margin, s.right_margin = Cm(t), Cm(l), Cm(b), Cm(r)


def base(fontname='Calibri', size=11):
    d = Document()
    st = d.styles['Normal']; st.font.name = fontname; st.font.size = Pt(size)
    st.element.rPr.rFonts.set(qn('w:eastAsia'), fontname)
    return d


def cover(doc, blanks_n=8, inst='UNIVERSIDADE FEDERAL DE TESTE', city='CABO FRIO', year='2026', natureza=True, sizes=(12, 16)):
    P(doc, inst, bold=True, align='c', size=sizes[0])
    P(doc, 'CURSO DE MEDICINA VETERINÁRIA', align='c', size=sizes[0])
    blanks(doc, 4)
    P(doc, 'MARIA DA SILVA SOUZA', align='c', size=sizes[0])
    blanks(doc, blanks_n)
    P(doc, 'O MANEJO CLÍNICO DE PEQUENOS ANIMAIS: UM ESTUDO DE CASO', bold=True, align='c', size=sizes[1])
    blanks(doc, blanks_n)
    P(doc, city, align='c'); P(doc, year, align='c')
    br(doc)
    P(doc, 'MARIA DA SILVA SOUZA', align='c')
    blanks(doc, 6)
    P(doc, 'O MANEJO CLÍNICO DE PEQUENOS ANIMAIS: UM ESTUDO DE CASO', bold=True, align='c')
    blanks(doc, 3)
    if natureza:
        P(doc, 'Trabalho de Conclusão de Curso apresentado ao Curso de Medicina Veterinária da Universidade Federal de Teste, como requisito parcial para obtenção do título de Bacharel em Medicina Veterinária.', left=8, align='j')
        P(doc, 'Orientador: Prof. Dr. Carlos Alberto Lima', left=8)
    blanks(doc, 6)
    P(doc, city, align='c'); P(doc, year, align='c')
    br(doc)


def body_section(doc, title, n=3, sub=None, cite=True, style=None, bold=True, pbb=False):
    P(doc, title, bold=bold, style=style, pbb=pbb)
    for k in range(n):
        txt = LOREM
        if cite and k == 0: txt += ' Segundo SILVA (2020), a padronização é essencial (SOUZA, 2019, p. 15).'
        if cite and k == 1: txt += ' Isso é reforçado por estudos recentes (MARTINS et al., 2018; ALMEIDA; PEREIRA, 2021).'
        P(doc, txt, align='j')
    if sub:
        P(doc, sub, bold=False, style=None)
        P(doc, LOREM, align='j')


def refs(doc, title='REFERÊNCIAS', just=True, first=1.25, line=2.0, order=None, numbered=False):
    P(doc, title, bold=True, align='c', pbb=False)
    items = REFS if order is None else [REFS[i] for i in order]
    for i, r in enumerate(items):
        t = (f'[{i+1}] ' if numbered else '') + r
        p = P(doc, t, align='j' if just else None, first=first, line=line)


def add_image(doc, path, width_cm, para=None):
    p = para or doc.add_paragraph()
    p.add_run().add_picture(path, width=Cm(width_cm))
    return p


# ---------- documentos ----------

def d01():
    d = base(); margins(d)
    cover(d)
    P(d, 'SUMÁRIO', bold=True, align='c')
    for t, pg in [('1. INTRODUÇÃO', 5), ('2 - DESENVOLVIMENTO', 6), ('2.1. Objetivos', 6), ('3. CONCLUSÃO', 8), ('REFERÊNCIAS BIBLIOGRÁFICAS', 9)]:
        p = P(d, f'{t}\t{pg}'); p.paragraph_format.tab_stops.add_tab_stop(Cm(15))
    blanks(d, 12)
    br(d)
    body_section(d, '1. INTRODUÇÃO', 3)
    P(d, f'Conforme explica o autor, "{LONGQ}" (SILVA, 2020, p. 45).', align='j')
    blanks(d, 2)
    body_section(d, '2 - DESENVOLVIMENTO', 2, sub='2.1. Objetivos')
    blanks(d, 20)
    body_section(d, '3. CONCLUSÃO', 2)
    refs(d, 'REFERÊNCIAS BIBLIOGRÁFICAS', order=[3, 0, 5, 1, 4, 2])
    d.save(f'{OUT}/d01_bagunca_geral.docx')


def numbering_part(doc):
    # define numeração multinível para títulos (Heading 1/2 com numPr)
    numbering = doc.part.numbering_part.element
    absn = parse_xml(
        '<w:abstractNum xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" w:abstractNumId="90">'
        '<w:multiLevelType w:val="multilevel"/>'
        '<w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="decimal"/><w:lvlText w:val="%1"/><w:lvlJc w:val="left"/></w:lvl>'
        '<w:lvl w:ilvl="1"><w:start w:val="1"/><w:numFmt w:val="decimal"/><w:lvlText w:val="%1.%2"/><w:lvlJc w:val="left"/></w:lvl>'
        '</w:abstractNum>')
    numbering.insert(0, absn)
    num = parse_xml('<w:num xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" w:numId="90"><w:abstractNumId w:val="90"/></w:num>')
    numbering.append(num)


def set_num(p, lvl):
    pPr = p._p.get_or_add_pPr()
    numPr = parse_xml(f'<w:numPr xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:ilvl w:val="{lvl}"/><w:numId w:val="90"/></w:numPr>')
    pPr.append(numPr)


def toc_field(doc):
    p = doc.add_paragraph()
    p._p.append(parse_xml('<w:r xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:fldChar w:fldCharType="begin"/></w:r>'))
    p._p.append(parse_xml('<w:r xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:instrText xml:space="preserve"> TOC \\o "1-3" \\h \\z \\u </w:instrText></w:r>'))
    p._p.append(parse_xml('<w:r xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:fldChar w:fldCharType="separate"/></w:r>'))
    p.add_run('INTRODUÇÃO 5')
    p2 = doc.add_paragraph(); p2.add_run('DESENVOLVIMENTO 6')
    p2._p.append(parse_xml('<w:r xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:fldChar w:fldCharType="end"/></w:r>'))


def d02():
    d = base('Arial', 12); margins(d, 3, 3, 2, 2)
    # numbering part exists only after a list style is used; force creation
    d.add_paragraph('x', style='List Number')._p.getparent().remove(d.paragraphs[-1]._p)
    numbering_part(d)
    cover(d)
    P(d, 'DEDICATÓRIA', bold=True, align='c'); blanks(d, 15); P(d, 'Aos meus pais, por todo o apoio.', align='r'); br(d)
    P(d, 'AGRADECIMENTOS', bold=True, align='c'); P(d, LOREM, align='j'); br(d)
    blanks(d, 18); P(d, '“A persistência é o caminho do êxito.” (Charles Chaplin)', italic=True, align='r'); br(d)
    P(d, 'RESUMO', bold=True, align='c'); P(d, LOREM + ' ' + LOREM, align='j')
    P(d, 'Palavras-chave: Formatação. Normas técnicas. Trabalho acadêmico.', align='j'); br(d)
    P(d, 'ABSTRACT', bold=True, align='c'); P(d, 'This study discusses academic formatting standards and their role in scientific communication.', align='j')
    P(d, 'Keywords: Formatting. Technical standards.', align='j'); br(d)
    P(d, 'LISTA DE FIGURAS', bold=True, align='c'); P(d, 'Figura 1 – Fluxograma do estudo ........ 7'); br(d)
    P(d, 'LISTA DE ABREVIATURAS E SIGLAS', bold=True, align='c'); P(d, 'ABNT\tAssociação Brasileira de Normas Técnicas'); br(d)
    P(d, 'SUMÁRIO', bold=True, align='c'); toc_field(d); br(d)
    for t, lvl, subs in [('INTRODUÇÃO', 0, []), ('REVISÃO DE LITERATURA', 0, ['Conceitos', 'Aplicações']), ('CONCLUSÃO', 0, [])]:
        h = d.add_paragraph(t, style='Heading 1'); set_num(h, 0)
        P(d, LOREM + ' Conforme (IBGE, 2023) e (BRASIL, 1998), os dados confirmam a tendência.', align='j')
        for s in subs:
            h2 = d.add_paragraph(s, style='Heading 2'); set_num(h2, 1)
            P(d, LOREM, align='j')
    refs(d, 'REFERÊNCIAS', just=False, first=0, line=1.0)
    d.save(f'{OUT}/d02_numeracao_automatica_pretextuais.docx')


def d03():
    d = base('Times New Roman', 12); margins(d, 2, 2, 2, 2)
    P(d, 'UM ESTUDO SEM CAPA', bold=True, align='c')
    for t in ['INTRODUÇÃO', 'DESENVOLVIMENTO', 'CONCLUSÃO']:
        body_section(d, t, 2)
    refs(d)
    d.save(f'{OUT}/d03_sem_capa_titulos_sem_numero.docx')


def d04():
    d = base(); margins(d)
    cover(d, blanks_n=4)
    body_section(d, '1 INTRODUÇÃO', 2)
    add_image(d, f'{IMG}/img1.png', 20)   # maior que a página
    P(d, 'Figura 1: Vista geral do consultório', align='c', size=9)
    P(d, LOREM, align='j')
    add_image(d, f'{IMG}/img2.png', 6)
    P(d, 'Figura 2 - Sala de espera. Fonte: o autor', align='c')
    P(d, 'Fonte: Dados da pesquisa (2026)', align='l', size=8)
    t = d.add_table(rows=3, cols=3); t.style = 'Table Grid'
    for i in range(3):
        for j in range(3): t.cell(i, j).text = f'Valor {i}{j}'
    P(d, 'Tabela 1 – Casos atendidos por mês', align='c', bold=True)
    body_section(d, '2 RESULTADOS', 2)
    # seção paisagem com tabela larga
    s = d.add_section(WD_SECTION.NEW_PAGE); s.orientation = WD_ORIENT.LANDSCAPE; s.page_width, s.page_height = s.page_height, s.page_width
    P(d, 'Quadro 1 – Comparação ampla', bold=True, align='c')
    t2 = d.add_table(rows=2, cols=8); t2.style = 'Table Grid'
    for i in range(2):
        for j in range(8): t2.cell(i, j).text = f'Coluna {j}'
    P(d, 'Fonte: elaborado pelo autor.')
    s2 = d.add_section(WD_SECTION.NEW_PAGE); s2.orientation = WD_ORIENT.PORTRAIT; s2.page_width, s2.page_height = s2.page_height, s2.page_width
    body_section(d, '3 CONCLUSÃO', 2)
    refs(d)
    d.save(f'{OUT}/d04_figuras_tabelas_paisagem.docx')


def d06():
    d = base(); margins(d)
    cover(d)
    P(d, 'SUMÁRIO', bold=True, align='c', pbb=True)
    P(d, '1 INTRODUÇÃO ........................ 4'); P(d, '2 MÉTODO ........................ 5')
    br(d); br(d)   # duas quebras seguidas
    blanks(d, 3)
    body_section(d, '1 INTRODUÇÃO', 3, pbb=True)
    br(d)
    body_section(d, '2 MÉTODO', 2, pbb=True)
    s = d.add_section(WD_SECTION.NEW_PAGE)
    body_section(d, '3 RESULTADOS', 2)
    br(d)
    refs(d)
    d.save(f'{OUT}/d06_quebras_duplas.docx')


def d07():
    d = base('Arial', 11); margins(d)
    P(d, '1 INTRODUÇÃO', bold=True)
    words = (LOREM + ' ' + LOREM).split()
    # texto copiado de PDF: cada linha é um parágrafo
    for i in range(0, len(words), 12):
        P(d, ' '.join(words[i:i+12]))
    P(d, '2 DESENVOLVIMENTO', bold=True)
    p = d.add_paragraph()
    r = p.add_run('\tParágrafo com tabulação no início e quebra de linha manual.'); r.add_break(); p.add_run('Continuação depois da quebra manual. ' + LOREM)
    P(d, '     Parágrafo com espaços no início no lugar do recuo. ' + LOREM)
    P(d, '3 CONCLUSÃO', bold=True); P(d, LOREM)
    refs(d)
    d.save(f'{OUT}/d07_linhas_quebradas_pdf.docx')


def d08():
    d = base(); margins(d)
    sec = d.sections[0]
    hp = sec.header.paragraphs[0]; hp.text = 'Universidade Federal de Teste - Relatório'
    fp = sec.footer.paragraphs[0]; fp.alignment = WD_ALIGN_PARAGRAPH.CENTER
    fp._p.append(parse_xml('<w:fldSimple xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" w:instr=" PAGE "><w:r><w:t>1</w:t></w:r></w:fldSimple>'))
    cover(d)
    body_section(d, '1 INTRODUÇÃO', 3); body_section(d, '2 CONCLUSÃO', 2); refs(d)
    d.save(f'{OUT}/d08_cabecalho_rodape_existente.docx')


def d09():
    d = base(); margins(d)
    cover(d, blanks_n=5)
    body_section(d, '1 INTRODUÇÃO', 2); body_section(d, '2 CONCLUSÃO', 1); refs(d)
    P(d, 'GLOSSÁRIO', bold=True, align='c', pbb=True); P(d, 'Anamnese: entrevista clínica com o tutor.')
    P(d, 'APÊNDICE A – QUESTIONÁRIO APLICADO', bold=True, align='c', pbb=True); P(d, '1. Qual a idade do animal?'); P(d, '2. Qual a queixa principal?')
    P(d, 'ANEXO A – FICHA DE ATENDIMENTO', bold=True, align='c', pbb=True); add_image(d, f'{IMG}/img2.png', 12)
    P(d, 'ANEXO B – TERMO DE CONSENTIMENTO', bold=True, align='c', pbb=True); add_image(d, f'{IMG}/img1.png', 14)
    d.save(f'{OUT}/d09_apendices_anexos.docx')


def d10():
    d = base('Times New Roman', 12); margins(d, 3, 3, 2, 2)
    cover(d, blanks_n=5)
    body_section(d, '1 INTRODUÇÃO', 2); body_section(d, '2 ATIVIDADES', 2)
    P(d, '3 RELATO DE CASO', bold=True)
    P(d, 'RESUMO', bold=True, align='c'); P(d, LOREM, align='j'); P(d, 'Palavras-chave: hamster, neoplasia, nutrição')
    P(d, 'INTRODUÇÃO', bold=True); P(d, LOREM, align='j')
    P(d, 'DISCUSSÃO', bold=True); P(d, LOREM, align='j')
    P(d, 'REFERÊNCIAS', bold=True, align='c'); [P(d, r) for r in [REFS[5], REFS[0]]]
    body_section(d, '4 CONSIDERAÇÕES FINAIS', 2)
    refs(d)
    d.save(f'{OUT}/d10_artigo_dentro_do_relatorio.docx')


def d11():
    d = base(); margins(d)
    t = d.add_table(rows=4, cols=1)
    t.cell(0, 0).text = 'UNIVERSIDADE FEDERAL DE TESTE'; t.cell(1, 0).text = 'JOSÉ PEREIRA'
    t.cell(2, 0).text = 'TÍTULO DO TRABALHO EM TABELA'; t.cell(3, 0).text = 'CABO FRIO\n2026'
    for c in t.columns[0].cells: c.paragraphs[0].alignment = WD_ALIGN_PARAGRAPH.CENTER
    br(d)
    body_section(d, '1 INTRODUÇÃO', 2); body_section(d, '2 CONCLUSÃO', 1); refs(d)
    d.save(f'{OUT}/d11_capa_em_tabela.docx')


def d13():
    d = base(); margins(d)
    body_section(d, '1 INTRODUÇÃO', 2)
    p = d.paragraphs[-1]._p
    W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'
    p.append(parse_xml(f'<w:ins xmlns:w="{W}" w:id="901" w:author="Orientador" w:date="2026-11-01T10:00:00Z"><w:r><w:t xml:space="preserve"> Texto inserido pelo orientador.</w:t></w:r></w:ins>'))
    p.append(parse_xml(f'<w:del xmlns:w="{W}" w:id="902" w:author="Orientador" w:date="2026-11-01T10:00:00Z"><w:r><w:delText xml:space="preserve"> Texto apagado.</w:delText></w:r></w:del>'))
    body_section(d, '2 CONCLUSÃO', 1); refs(d)
    d.save(f'{OUT}/d13_revisoes_controladas.docx')


def d15():
    d = base(); margins(d)
    body_section(d, '1 INTRODUÇÃO', 2, cite=False)
    P(d, 'Estudos mostram resultados semelhantes [1, 3].', align='j')
    body_section(d, '2 CONCLUSÃO', 1, cite=False)
    refs(d, numbered=True)
    d.save(f'{OUT}/d15_referencias_numeradas.docx')


def d16():
    d = base(); margins(d)
    P(d, '1 INTRODUÇÃO', bold=True)
    P(d, 'Segundo SILVA (2020), o tema é relevante. Outros autores concordam (SOUZA, 2019; MARTINS et al, 2018). '
         'Dados oficiais (IBGE, 2023) e a legislação (BRASIL, 1998) também foram usados. Para ALMEIDA e PEREIRA (2021, p. 40), '
         '“a padronização é parte da comunicação.” (ALMEIDA; PEREIRA, 2021, p. 40). Citação de citação (FREIRE, 1996 apud SILVA, 2020).', align='j')
    P(d, f'"{LONGQ}" (SOUZA, 2019, p. 10).', align='j')
    P(d, LONGQ + ' (MARTINS et al., 2018, p. 3).', left=4, size=10, line=1.0)
    P(d, '2 CONCLUSÃO', bold=True); P(d, LOREM)
    refs(d)
    d.save(f'{OUT}/d16_citacoes_variadas.docx')


def d18():
    d = base(); margins(d)
    cover(d)
    for i in range(1, 16):
        body_section(d, f'{i} CAPÍTULO DE TESTE NÚMERO {i}', 6, sub=f'{i}.1 Subseção {i}')
    refs(d)
    d.save(f'{OUT}/d18_documento_grande.docx')


def d20():
    d = base(); margins(d)
    cover(d, blanks_n=5)
    body_section(d, 'CAPÍTULO 1 – INTRODUÇÃO', 2)
    P(d, 'Neste capítulo apresenta-se o problema. No próximo capítulo, o método.', align='j')
    body_section(d, 'CAPÍTULO 2 – MÉTODO', 2)
    refs(d)
    d.save(f'{OUT}/d20_capitulos.docx')


def d22():
    d = base(); margins(d)
    cover(d, blanks_n=5)
    P(d, 'SUMÁRIO', bold=True, align='c')
    t = d.add_table(rows=3, cols=2)
    for i, (a, b) in enumerate([('1 INTRODUÇÃO', '4'), ('2 CONCLUSÃO', '5'), ('REFERÊNCIAS', '6')]):
        t.cell(i, 0).text = a; t.cell(i, 1).text = b
    br(d)
    body_section(d, '1 INTRODUÇÃO', 2); body_section(d, '2 CONCLUSÃO', 1); refs(d)
    d.save(f'{OUT}/d22_sumario_em_tabela.docx')


def d24():
    d = base('Comic Sans MS', 13); margins(d)
    P(d, '1 INTRODUÇÃO', bold=True, color=(200, 0, 0), size=16)
    p = P(d, LOREM, align='l', color=(0, 0, 160), line=2.0)
    r = p.add_run(' Trecho destacado em amarelo.'); r.font.highlight_color = 7
    r2 = p.add_run(' Trecho sublinhado.'); r2.underline = True
    P(d, '2 CONCLUSÃO', bold=True, size=14, name='Verdana'); P(d, LOREM, name='Georgia', size=10)
    refs(d)
    d.save(f'{OUT}/d24_cores_fontes_misturadas.docx')


def d25():
    # trabalho só com texto corrido, sem títulos nem referências
    d = base(); P(d, LOREM); P(d, LOREM)
    d.save(f'{OUT}/d25_so_texto.docx')


def d26():
    # títulos com estilo Título 1 do Word mas sem número, e subtítulos negrito
    d = base(); margins(d)
    cover(d, blanks_n=5)
    for t in ['INTRODUÇÃO', 'OBJETIVOS', 'METODOLOGIA', 'RESULTADOS E DISCUSSÃO', 'CONCLUSÃO']:
        d.add_paragraph(t, style='Heading 1'); P(d, LOREM, align='j')
        if t == 'OBJETIVOS':
            P(d, 'Objetivo geral', bold=True); P(d, LOREM, align='j')
    d.add_paragraph('REFERÊNCIAS', style='Heading 1'); [P(d, r) for r in REFS]
    d.save(f'{OUT}/d26_titulo1_sem_numero.docx')


for f in [d01, d02, d03, d04, d06, d07, d08, d09, d10, d11, d13, d15, d16, d18, d20, d22, d24, d25, d26]:
    try:
        f(); print('ok', f.__name__)
    except Exception as e:
        print('ERRO', f.__name__, e)
