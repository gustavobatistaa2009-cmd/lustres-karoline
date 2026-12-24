// Testes da importação de extrato com dados inventados: node test/extrato.js
const DRE = require('../dre.js'), E = require('../extrato.js');
let falhas = 0;
const ok = (n, c, x) => { if (!c) falhas++; console.log((c ? 'OK    ' : 'FALHA ') + n + (c || x === undefined ? '' : ' → ' + JSON.stringify(x))); };
const ofx = (banco, conta, ts) => `OFXHEADER:100\n<OFX><STMTRS><BANKACCTFROM><BANKID>${banco}\n<ACCTID>${conta}\n</BANKACCTFROM>` + ts.map((t, i) => `<STMTTRN>\n<TRNTYPE>X\n<DTPOSTED>${t[0]}120000\n<TRNAMT>${t[1]}\n<FITID>N${i}\n<CHECKNUM>${t[3] || i + 1}\n<MEMO>${t[2]}\n</STMTTRN>`).join('\n') + '</STMTRS></OFX>';
const BOL = 'PAGTO ELETRON  COBRANCA PAG COBRANCA NET EMPRESA';
const A = () => E.parseOFX(ofx('0237', '99991', [
  ['20261203', '-1.500,00', BOL], ['20261203', '-1500,00', BOL], ['20261204', '-80,10', 'CONTA DE LUZ INTERNET --CPFL - TESTE'],
  ['20261205', '-2000,00', 'PIX ENVIADO DES: FULANO COLABORADOR  05/12'], ['20261216', '-300,00', 'PIX ENVIADO DES: FULANO COLABORADOR  16/12'],
  ['20261210', '-50,00', 'TARIFA BANCARIA PACOTE'], ['20261212', '50,00', 'ESTORNO TARIFAS PACOTE'], ['20261210', '-0,50', 'TARIFA BANCARIA PIX'], ['20261210', '-0,50', 'TARIFA BANCARIA PIX'],
  ['20261215', '-700,00', 'PIX ENVIADO DES: PESSOA DESCONHECID 15/12'], ['20261218', '-90,00', 'PIX ENVIADO DES: PESSOA DESCONHECID 18/12'], ['20261220', '-2237,97', BOL],
  ['20261228', '-1000,00', BOL], ['20261215', '-999,00', 'APLIC.INVEST FACIL'], ['20261216', '5000,00', 'PIX RECEBIDO REM: CLIENTE'], ['20270102', '-10,00', 'TARIFA BANCARIA PIX']]));
const compr = (nome, valor, data, venc, final, ctrl) => ['Comprovante de Transação Bancária', 'Boletos de Cobrança', 'N° de controle: ' + (ctrl || nome), 'Razão Social ' + nome, 'Nome Fantasia ' + nome, 'Razão Social ' + (final || 'Não informado'), 'Data de vencimento: ' + venc, 'Valor do Documento: R$ 1,00', 'Valor total: R$ ' + valor, 'Data de débito: ' + data];
const comps = () => [compr('FORNECEDOR UM LTDA', '1.500,00', '03/12/2026', '01/12/2026'), compr('FUNDO DE INVESTIMENTO XYZ', '1.500,00', '03/12/2026', '01/12/2026', 'FORNECEDOR DOIS LTDA'),
  compr('SANTA HELENA ASSI MEDICA', '2.237,97', '20/12/2026', '05/12/2026'), compr('CARTOES CAIXA VISA PJ', '1.000,00', '28/12/2026', '01/01/2027')].map(E.parseComprovante);
const regras = [{ k: 'FORNECEDOR UM', d: 'compras_mercadoria', l: 'Fornecedor Um' }, { k: 'FORNECEDOR DOIS', d: 'compras_mercadoria', l: 'Fornecedor Dois' }, { k: 'FULANO COLABORADOR', d: 'folha', l: 'Fulano' }];
const mes = () => { const m = DRE.novoMes(); m.folha = [{ name: 'Fulano', salario: 2000, vt: 0, comissao: 0, ferias: 0 }]; m.utilidades = [{ label: 'Energia Elétrica — CPFL', value: 75, copiado: true }, { label: 'Outra conta', value: 9 }]; return m; };
const soma = (m, k) => Math.round(DRE.sumItems(m[k]) * 100) / 100;

const e = A();
ok('OFX: lê 16 lançamentos e valor com milhar', e.trans.length === 16 && e.trans[0].valor === -1500);
ok('OFX: lançamentos idênticos têm ids diferentes', new Set(e.trans.map(t => t.id)).size === 16);
ok('OFX: mesmo arquivo gera os mesmos ids', A().trans.every((t, i) => t.id === e.trans[i].id));
ok('OFX: formato com ponto e tag fechada', E.parseOFX(ofx('0104', '1', [['20261201', '-861.00</TRNAMT>', 'PAG BOLETO</MEMO>']])).trans[0].valor === -861);
let erro = ''; try { E.parseOFX('qualquer coisa'); } catch (x) { erro = x.message; } ok('OFX: recusa outro arquivo', /OFX/.test(erro));
ok('Comprovante: boleto cedido a fundo usa o beneficiário final', comps()[1].nome === 'FORNECEDOR DOIS LTDA', comps()[1]);
ok('Comprovante: outro PDF é recusado', E.parseComprovante(['nada']) === null);
const cx = E.parseCaixaPDF(['Extrato no período de 01/12/2026', '03/12/2026 PAGAMENTO DE BOLETO', '031308 - R$ 861,00 R$ 3,00 C', '03/12 13:08 METALURGICA TESTE LTDA 11.222.333/0001-44']);
ok('Extrato PDF da Caixa: nome, valor e documento', cx.length === 1 && cx[0].nome === 'METALURGICA TESTE LTDA' && cx[0].valor === -861 && cx[0].doc === '31308', cx);

let m = mes(), pv = E.previa(m, '2026-12', [e], comps(), [], regras);
ok('Prévia não altera o mês', JSON.stringify(m) === JSON.stringify(mes()));
ok('Prévia: ignora entradas e outro mês', pv.movs.length === 13 && pv.foraDoMes === 1, pv.movs.length);
ok('Prévia: aponta o lançamento copiado parecido', pv.conflitos.length === 1 && pv.conflitos[0].trocar === true, pv.conflitos);
const total = pv.movs.reduce((s, x) => s + x.v, 0);
E.lancar(m, pv, [true]);
ok('Compras: um boleto para cada comprovante', soma(m, 'compras_mercadoria') === 3000 && m.compras_mercadoria.length === 2, m.compras_mercadoria);
ok('Troca o valor copiado e mantém o outro', soma(m, 'utilidades') === 89.1, m.utilidades);
ok('Tarifa estornada não entra; as outras somam', soma(m, 'juros_tarifas') === 1 && m.juros_tarifas[0].label.endsWith('2 pgtos'), m.juros_tarifas);
ok('Santa Helena vai para retirada da família', m.caixa_pessoal.length === 1 && m.caixa_pessoal[0].pessoa === 'Família', m.caixa_pessoal);
ok('Fatura que vence no mês seguinte vira antecipada', soma(m, 'cartao_antecipado') === 1000);
ok('Salário no início do mês não duplica a folha', m.folha[0].salario === 2000 && m.folha[0].comissao === 0);
ok('Fila: comissão e desconhecidos', m.a_confirmar.length === 3 && soma(m, 'a_confirmar') === 1090, m.a_confirmar.map(x => x.label));
const r = E.resumo(m)[e.conta.nome]; ok('Resumo fecha com o total das saídas', Math.abs(r.lancado + r.ignorado + r.fila - total) < 0.005 && Math.abs(r.total - total) < 0.005, r);
ok('Reimportar o mesmo arquivo não soma de novo', E.previa(m, '2026-12', [A()], comps(), [], regras).movs.length === 0);
const antes = JSON.stringify(m); const cpl = JSON.parse(antes);

const com = m.a_confirmar.find(x => x.mov.d === 'folha');
ok('Fila: comissão vai para o colaborador', E.classificarFila(m, com.mov.id, { d: 'folha', l: 'Fulano', c: 'comissao' }) === null && m.folha[0].comissao === 300);
const desc = m.a_confirmar[0].mov; E.classificarFila(m, desc.id, { d: 'rt', l: 'Parceiro' });
const rp = E.reprocessaFila(m, '2026-12', [], [], [...regras, { k: desc.k, d: 'rt', l: 'Parceiro' }]);
ok('Regra aprendida resolve o outro pagamento da mesma pessoa', rp.lancados === 1 && soma(m, 'rt') === 790 && !m.a_confirmar.length, rp);
E.desfazer(m, e.conta.nome);
ok('Desfazer devolve o mês sem os extratos', soma(m, 'compras_mercadoria') === 0 && soma(m, 'rt') === 0 && soma(m, 'utilidades') === 9 && m.folha[0].comissao === 0 && !m.a_confirmar.length && !m.extrato_mov.length, m);

m = mes(); E.lancar(m, E.previa(m, '2026-12', [A()], [], [], regras));
ok('Sem comprovante, boleto espera na fila', m.a_confirmar.length === 7 && soma(m, 'compras_mercadoria') === 0, m.a_confirmar.length);
const r2 = E.reprocessaFila(m, '2026-12', comps(), [], regras);
ok('Comprovante que chega depois resolve a fila', r2.nomes === 4 && r2.lancados === 4 && soma(m, 'compras_mercadoria') === 3000, r2);
ok('O mês guardado não tem CPF, CNPJ nem número de conta', !/\d{3}\.\d{3}\.\d{3}|99991/.test(antes) && cpl.extrato_mov.length === 13);
console.log(falhas ? `\n${falhas} FALHA(S)` : '\nTudo certo'); process.exit(falhas ? 1 : 0);
