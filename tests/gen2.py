# Segunda rodada: casos mais difíceis
import sys
sys.argv = ['x']
exec(open('/home/claude/corpus/src/gen.py').read().split('for f in [d01')[0])
from docx.shared import Cm


def e01():
    # títulos com numeração automática do Word E número digitado (aparece “1 1 INTRODUÇÃO”)
    d = base(); margins(d)
    d.add_paragraph('x', style='List Number')._p.getparent().remove(d.paragraphs[-1]._p)
    numbering_part(d)
    for i, t in enumerate(['INTRODUÇÃO', 'MÉTODO', 'CONCLUSÃO'], 1):
        h = d.add_paragraph(f'{i} {t}', style='Heading 1'); set_num(h, 0)
        P(d, LOREM, align='j')
    refs(d)
    d.save(f'{OUT}/e01_numero_duplicado.docx')


def e02():
    # referências com linhas em branco entre elas e recuo deslocado (hanging)
    d = base(); margins(d)
    body_section(d, '1 INTRODUÇÃO', 2); body_section(d, '2 CONCLUSÃO', 1)
    P(d, 'REFERÊNCIAS', bold=True, align='c')
    for r in REFS:
        p = P(d, r, first=-1.25, left=1.25, line=1.5); blanks(d, 2)
    d.save(f'{OUT}/e02_refs_com_linhas_em_branco.docx')


def e03():
    # resumo em vários parágrafos; palavras-chave sem dois-pontos; abstract
    d = base(); margins(d)
    cover(d, blanks_n=4)
    P(d, 'RESUMO', bold=True, align='c'); P(d, LOREM, align='j'); P(d, LOREM, align='j'); P(d, 'Palavras chave - Formatação, Normas, TCC')
    br(d)
    P(d, 'SUMÁRIO', bold=True, align='c'); P(d, '1 INTRODUÇÃO 5'); P(d, '2 CONCLUSÃO 6'); br(d)
    body_section(d, '1 INTRODUÇÃO', 2); body_section(d, '2 CONCLUSÃO', 1); refs(d)
    d.save(f'{OUT}/e03_resumo_varios_paragrafos.docx')


def e04():
    # logotipo da instituição no cabeçalho da capa
    d = base(); margins(d)
    sec = d.sections[0]; sec.different_first_page_header_footer = True
    sec.first_page_header.paragraphs[0].add_run().add_picture(f'{IMG}/img3.png', width=Cm(6))
    cover(d, blanks_n=4)
    body_section(d, '1 INTRODUÇÃO', 2); body_section(d, '2 CONCLUSÃO', 1); refs(d)
    d.save(f'{OUT}/e04_logo_no_cabecalho.docx')


def e05():
    # parte do texto em duas colunas
    d = base(); margins(d)
    body_section(d, '1 INTRODUÇÃO', 2)
    s = d.add_section(WD_SECTION.CONTINUOUS)
    s._sectPr.append(parse_xml('<w:cols xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" w:num="2" w:space="708"/>'))
    body_section(d, '2 DESENVOLVIMENTO', 3)
    s2 = d.add_section(WD_SECTION.CONTINUOUS)
    body_section(d, '3 CONCLUSÃO', 1); refs(d)
    d.save(f'{OUT}/e05_duas_colunas.docx')


def e06():
    # folha de aprovação com linhas de assinatura e listas de tabelas/quadros
    d = base(); margins(d)
    cover(d, blanks_n=4)
    P(d, 'MARIA DA SILVA SOUZA', align='c'); P(d, 'O MANEJO CLÍNICO DE PEQUENOS ANIMAIS', bold=True, align='c')
    P(d, 'Trabalho apresentado como requisito parcial para obtenção do título de Bacharel.', left=8)
    P(d, 'Aprovado em: ____/____/______', align='l')
    P(d, 'BANCA EXAMINADORA', bold=True, align='c')
    for n in ['Prof. Dr. Carlos Alberto Lima – Orientador', 'Profa. Dra. Ana Paula Reis', 'Prof. Me. João Mendes']:
        blanks(d, 2); P(d, '_______________________________________', align='c'); P(d, n, align='c')
    br(d)
    P(d, 'LISTA DE TABELAS', bold=True, align='c'); P(d, 'Tabela 1 – Casos por mês ........ 8'); br(d)
    P(d, 'LISTA DE QUADROS', bold=True, align='c'); P(d, 'Quadro 1 – Comparação ........ 9'); br(d)
    body_section(d, '1 INTRODUÇÃO', 2); body_section(d, '2 CONCLUSÃO', 1); refs(d)
    d.save(f'{OUT}/e06_folha_aprovacao_listas.docx')


def e07():
    # citação longa já certa (4 cm, 10, simples) + citação longa quebrada em 2 parágrafos + epígrafe no início da seção
    d = base('Times New Roman', 12); margins(d, 3, 3, 2, 2)
    P(d, '1 INTRODUÇÃO', bold=True)
    P(d, '“O saber se aprende com os mestres e os livros.” (Freire, 1996, p. 2)', italic=True, left=8, size=10)
    P(d, LOREM, align='j')
    P(d, LONGQ + ' (SOUZA, 2019, p. 10).', left=4, size=10, line=1.0, align='j')
    P(d, '"Primeira parte de uma citação longa que o aluno quebrou em dois parágrafos sem querer, ' + LONGQ[:120], align='j')
    P(d, LONGQ[120:] + '" (SILVA, 2020, p. 3).', align='j')
    P(d, '2 CONCLUSÃO', bold=True); P(d, LOREM)
    refs(d)
    d.save(f'{OUT}/e07_citacoes_longas_diversas.docx')


def e08():
    # referências numeradas pela numeração automática do Word (lista) e sem título em negrito
    d = base(); margins(d)
    d.add_paragraph('x', style='List Number')._p.getparent().remove(d.paragraphs[-1]._p)
    body_section(d, '1 INTRODUÇÃO', 2); body_section(d, '2 CONCLUSÃO', 1)
    P(d, 'Referências', align='l')
    for r in REFS: d.add_paragraph(r, style='List Number')
    d.save(f'{OUT}/e08_refs_lista_automatica.docx')


def e09():
    # títulos em minúsculas com numeração e subníveis profundos
    d = base(); margins(d)
    for t in ['1 Introdução', '2 Revisão de literatura', '2.1 Histórico', '2.1.1 Primeiros estudos', '2.1.1.1 Detalhe', '3 Conclusão']:
        P(d, t, bold=t.count('.') < 2); P(d, LOREM, align='j')
    refs(d)
    d.save(f'{OUT}/e09_titulos_minusculos_niveis.docx')


def e10():
    # trabalho com marcadores (bullets) longos, alíneas a), b) e tabela sem título
    d = base(); margins(d)
    P(d, '1 INTRODUÇÃO', bold=True); P(d, 'Os objetivos específicos são:')
    for a in ['a) identificar os erros mais comuns;', 'b) comparar com a norma;', 'c) propor correções.']: P(d, a, left=1)
    for b in ['Primeiro item com marcador longo ' + LOREM[:80], 'Segundo item']: d.add_paragraph(b, style='List Bullet')
    t = d.add_table(rows=2, cols=2); t.style = 'Table Grid'; t.cell(0, 0).text = 'A'; t.cell(1, 1).text = 'B'
    P(d, '2 CONCLUSÃO', bold=True); P(d, LOREM); refs(d)
    d.save(f'{OUT}/e10_listas_alineas_tabela_sem_titulo.docx')


for f in [e01, e02, e03, e04, e05, e06, e07, e08, e09, e10]:
    try:
        f(); print('ok', f.__name__)
    except Exception as e:
        import traceback; traceback.print_exc(); print('ERRO', f.__name__, e)
