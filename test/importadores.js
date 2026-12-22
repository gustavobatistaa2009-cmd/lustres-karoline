// Testes dos importadores (Rede, Vindi) e da conta de frete com dados sintéticos.
const DRE = require('../dre.js');
let falhas = 0;
const eq = (nome, o, e) => { const ok = Math.abs(o - e) < 0.005; if (!ok) falhas++; console.log(`${ok ? 'OK   ' : 'FALHA'} ${nome.padEnd(42)} esperado ${e.toFixed(2).padStart(10)} obtido ${o.toFixed(2).padStart(10)}`); };

// Rede: linha de título antes do cabeçalho; só aprovada/pago entram
const rede = DRE.parseRede([
  ['Relatório de vendas — período 01/11 a 30/11'], [],
  ['data da venda', 'status da venda', 'valor da venda original', 'modalidade', 'número de parcelas', 'bandeira', 'valor MDR', 'valor recebimento automático', 'valor total das taxas', 'valor líquido', 'meio de pagamento'],
  ['01/11', 'aprovada', 'R$ 1.000,00', 'crédito à vista', '1', 'visa', '20,00', '10,00', '30,00', '970,00', 'cartão'],
  ['02/11', 'pago', 500, 'crédito parcelado', '10', 'master', 15, 25, 40, 460, 'link de pagamento'],
  ['02/11', 'aprovada', 300, 'pix', '1', '', 0, 0, 0, 300, 'pix'],
  ['03/11', 'estornada', 800, 'débito', '1', 'elo', 8, 0, 8, 792, 'cartão'],
  ['03/11', 'negada', 100, 'débito', '1', 'elo', 1, 0, 1, 99, 'cartão'],
  ['03/11', 'expirado', 100, '', '', '', 0, 0, 0, 0, 'link de pagamento'],
]);
eq('Rede: MDR', rede.mdr, 35); eq('Rede: recebimento automático', rede.ra, 35); eq('Rede: bruto (só aprovada/pago)', rede.bruto, 1800); eq('Rede: vendas', rede.vendas, 3);

// Vindi: CSV com ";" e vírgula decimal
const csv = 'id;status;valor_original;valor_pago;valor_ao_vendedor;sub_store;forma_pagamento\n' +
  '1;Aprovada;1000,00;1000,00;993,20;Lustres Karoline;Pix\n' +
  '2;Aprovada;2000,00;2300,00;1880,00;;Cartão 10x\n' +      // 10x: juros do cliente 300, taxa da empresa 120
  '3;Cancelada;500,00;500,00;480,00;;Cartão\n' +
  '4;Paga;600,00;600,00;570,00;Lustres Karoline;Cartão 3x\n';
const vindi = DRE.parseVindi(DRE.csvParaMatriz(csv));
eq('Vindi: taxa site', vindi.site.taxa, 36.8); eq('Vindi: taxa link comercial', vindi.link.taxa, 120); eq('Vindi: juros pagos pelo cliente', vindi.link.juros, 300);

// DRE: relatórios substituem as linhas manuais da mesma adquirente; frete como conta de passagem
const m = DRE.novoMes();
m.taxa_cartao = [{ label: 'Taxas maquininha (Rede)', value: 999 }, { label: 'Vindi mensalidade', value: 50 }, { label: 'Outra taxa', value: 10 }];
m.taxas_import = { rede: { mdr: rede.mdr, ra: rede.ra }, vindi: { site: vindi.site, link: vindi.link } };
m.frete_pago = [{ label: 'Correios', value: 700 }]; m.frete_compra = [{ label: 'Transportadora', value: 90 }]; m.compras_mercadoria = [{ label: 'Compras', value: 3000 }];
const CMV = { custo_real: 3000, venda_itens: 9000, venda_sem_custo: 0 };
const r = DRE.calcV2(m, 10000, { tax_pct: 10 }, { frete_cobrado: 1000, cmv: CMV });
eq('Taxas = Rede + Vindi + manual não substituída', r.taxaCartao, 70 + 156.8 + 10);
eq('Frete: diferença cobrado − pago', r.freteDiferenca, 300);
eq('Receita líquida sem o frete cobrado', r.recLiquida, 10000 - 1000 - 1000);
eq('CMV com frete de compra', r.cmv, 3090); eq('Frete de compra % das compras', r.freteCompraPct, 3);
const r0 = DRE.calcV2({ ...m, frete_cobrado_manual: null }, 10000, { tax_pct: 10 }, { cmv: CMV });
eq('Sem frete cobrado: resultado do frete = −pago', r0.lucroBruto - r0.custosVariaveis - (r.lucroBruto - r.custosVariaveis), 0);
// CMV pelo custo do Olist + estimativa só para o que não tem custo; compras vão para o caixa
const mc = DRE.novoMes();
mc.compras_mercadoria = [{ label: 'Fornecedor', value: 9000 }];
mc.frete_compra = [{ label: 'Transportadora', value: 300 }];
const rc = DRE.calcV2(mc, 20000, { tax_pct: 10, cmv_pct: 50 }, { frete_cobrado: 0, cmv: { custo_real: 6000, venda_itens: 20000, venda_sem_custo: 4000 } });
eq('CMV: custo real + 50% da venda sem custo + frete', rc.cmv, 6000 + 2000 + 300);
eq('CMV: % da venda com custo real', rc.cmvPctReal, 80);
eq('Frete de compra % das compras', rc.freteCompraPct, 300 / 9000 * 100);
eq('Compras ficam no caixa, não no CMV', rc.compras, 9000);

// Faturas de cartão: distribuídas por linha; tráfego da fatura não recebe imposto de novo
const mf = DRE.novoMes();
mf.cartao_faturas = [{ label: 'Visa', value: 1000 }];
mf.trafego = [{ label: 'Meta (fatura)', value: 400, origem: 'cartao', com_imposto: true }, { label: 'Meta (gerenciador)', value: 100 }];
mf.compras_mercadoria = [{ label: 'Fornecedor (fatura)', value: 500, origem: 'cartao' }];
const rf = DRE.calcV2(mf, 0, {}, null);
eq('Tráfego: fatura cheia + gerenciador com 12,5%', rf.trafego, 400 + 112.5);
eq('Cartão: distribuído', rf.cartaoDistribuido, 900);
eq('Cartão: não distribuído pesa no bloco 2', rf.fixos.cartao_nao_distribuido, 100);

// Migração do esquema 3: compras saem do CMV, faturas inteiras viram "não distribuído"
const m3 = DRE.migra({ esquema: 3, cmv_itens: [{ label: 'F', value: 700 }], cartoes_classificar: [{ label: 'Fatura', value: 250 }] });
eq('Migração: compras → bloco 3', DRE.sumItems(m3.compras_mercadoria), 700);
eq('Migração: faturas → faturas do mês', DRE.sumItems(m3.cartao_faturas), 250);

// Vindi: formato real de exportação (cabeçalho com chaves internas, sem coluna de status, "R$ 1.234,56")
const P = 'translation missing: pt-BR.report.column.order.';
const csv2 = ['transaction', 'sub_store', 'price_original', 'price_payment', 'price_seller', 'transaction_payment_method_name', 'transaction_split'].map(c => P + c).join(';') + '\n' +
  '1;Lustres Karoline;R$ 1.000,00;R$ 1.000,00;R$ 993,20;Pix;1\n' +
  '2;;R$ 2.000,00;R$ 2.000,00;R$ 1.880,00;Visa;10\n';
const v2 = DRE.parseVindi(DRE.csvParaMatriz(csv2, ';'));
eq('Vindi (chaves internas): taxa site', v2.site.taxa, 6.8); eq('Vindi (chaves internas): taxa link', v2.link.taxa, 120);

// Cartão pessoal pago pela empresa: itens LOJA saem da retirada para a despesa; a sobra de caixa não muda
const mp = DRE.novoMes();
mp.caixa_pessoal = [{ label: 'Cartão Magalu', value: 1000, pessoa: 'Sócio', titular: 'Givaldo' }];
const rp0 = DRE.calcV2(JSON.parse(JSON.stringify(mp)), 10000, { tax_pct: 10 }, null);
eq('Separar LOJA: sem erro', DRE.separarLoja(mp, 0, 'veiculo', 'Combustível', 300, '') === null ? 1 : 0, 1);
DRE.separarLoja(mp, 0, 'admin', 'Serviço', 50, 'a confirmar');
const rp = DRE.calcV2(mp, 10000, { tax_pct: 10 }, null);
eq('Separar LOJA: retirada fica com o resto', rp.retiradas, 650);
eq('Separar LOJA: veículo no bloco 2', rp.fixos.veiculo, 300);
eq('Separar LOJA: lucro cai o valor separado', rp0.lucroLiquido - rp.lucroLiquido, 350);
eq('Separar LOJA: sobra de caixa não muda', rp.sobraCaixa - rp0.sobraCaixa, 0);
eq('Separar LOJA: por titular', rp.porTitular.Givaldo, 650);
const ms = DRE.novoMes(); ms.caixa_pessoal = [{ label: 'Reembolso', value: 500 }];
const rs0 = DRE.calcV2(JSON.parse(JSON.stringify(ms)), 10000, { tax_pct: 10 }, null);
DRE.separarLoja(ms, 0, 'compras_mercadoria', 'Fornecedor', 120);
const rs = DRE.calcV2(ms, 10000, { tax_pct: 10 }, null);
eq('Separar LOJA: fornecedor vira compra de estoque', rs.compras, 120);
eq('Separar LOJA: compra não mexe no lucro', rs.lucroLiquido - rs0.lucroLiquido, 0);
eq('Separar LOJA: compra não mexe na sobra', rs.sobraCaixa - rs0.sobraCaixa, 0);
eq('Separar LOJA: não aceita destino fora do bloco 2/estoque', DRE.separarLoja(ms, 0, 'emprestimos', 'x', 1) ? 1 : 0, 1);
eq('Separar LOJA: não deixa passar do valor', DRE.separarLoja(mp, 0, 'admin', 'x', 9999) ? 1 : 0, 1);

// Impostos em aberto: não mexe no DRE até pagar; pago entra no caixa e só multa/juros vira despesa
const guias = [{ id: 'a', competencia: '2030-01', valor: 1000, status: 'aberto' }, { id: 'b', competencia: '2030-02', valor: 500, status: 'aberto' }];
const mg = DRE.novoMes(), cg = mes => DRE.calcV2(mg, 10000, { tax_pct: 10 }, null, DRE.guiasPagas(guias, mes));
const g0 = DRE.calcV2(mg, 10000, { tax_pct: 10 }, null);
eq('Impostos: total em aberto', DRE.resumoGuias(guias).aberto, 1500);
eq('Impostos: em aberto não muda o lucro', cg('2030-03').lucroLiquido - g0.lucroLiquido, 0);
eq('Impostos: em aberto não muda a sobra', cg('2030-03').sobraCaixa - g0.sobraCaixa, 0);
eq('Impostos: recusa valor menor que o original', DRE.pagarGuia(guias[0], '2030-03-10', 900) ? 1 : 0, 1);
eq('Impostos: recusa sem data', DRE.pagarGuia(guias[0], '', 1000) ? 1 : 0, 1);
eq('Impostos: paga com multa', DRE.pagarGuia(guias[0], '2030-03-10', 1080.55) === null ? 1 : 0, 1);
eq('Impostos: original em Simples pago', cg('2030-03').simplesPago, 1000);
eq('Impostos: multa e juros em juros', cg('2030-03').juros, 80.55);
eq('Impostos: lucro cai só multa e juros', g0.lucroLiquido - cg('2030-03').lucroLiquido, 80.55);
eq('Impostos: sobra cai o total pago', g0.sobraCaixa - cg('2030-03').sobraCaixa, 1080.55);
eq('Impostos: outro mês não muda', cg('2030-01').sobraCaixa - g0.sobraCaixa, 0);
eq('Impostos: total em aberto depois de pagar', DRE.resumoGuias(guias).aberto, 500);
DRE.reabrirGuia(guias[0], 'aberto');
eq('Impostos: reabrir desfaz tudo', cg('2030-03').sobraCaixa - g0.sobraCaixa, 0);

// Plano de saúde da família: de dezembro/2026 em diante vai para retiradas; antes disso não mexe
const mesPlano = () => { const m = DRE.novoMes(); m.encargos = [{ label: 'Plano Santa Helena (04/12)', value: 300 }, { label: 'FGTS', value: 50 }]; m.a_confirmar = [{ label: 'SANTA  HELENA ASSIST', value: 20 }]; m.admin = [{ label: 'Santa Helena', value: 0 }]; return m; };
const pa = mesPlano(), pd = mesPlano();
eq('Plano família: novembro/2026 e antes não move', DRE.moverPessoais(pa, '2026-11') + DRE.moverPessoais(pa, '2026-01'), 0);
eq('Plano família: dezembro move os dois', DRE.moverPessoais(pd, '2026-12'), 2);
eq('Plano família: segunda passada não move de novo', DRE.moverPessoais(pd, '2027-01'), 0);
eq('Plano família: retiradas', DRE.sumItems(pd.caixa_pessoal), 320);
eq('Plano família: encargos fica com o resto', DRE.sumItems(pd.encargos), 50);
eq('Plano família: linha sem valor espera', pd.admin.length, 1);
eq('Plano família: lucro sobe só o valor movido do bloco 2', DRE.calcV2(pd, 1000, {}).lucroLiquido - DRE.calcV2(pa, 1000, {}).lucroLiquido, 300);
eq('Plano família: sobra não muda', DRE.calcV2(pd, 1000, {}).sobraCaixa - DRE.calcV2(pa, 1000, {}).sobraCaixa, 0);

// Cobrança à parte (mensalidade, débito em conta) soma mesmo com o relatório importado
const mt = p => { const x = DRE.novoMes(); x.taxas_import = m.taxas_import; x.taxa_cartao = [{ label: 'Rede mensalidade', value: 30, ...p }]; return DRE.calcV2(x, 1000, {}); };
eq('Taxa manual: sem a marca, o relatório substitui', mt({}).taxaManual, 0);
eq('Taxa manual: cobrança à parte soma', mt({ cobranca_a_parte: true }).taxaManual, 30);
eq('Taxa manual: cobrança à parte baixa o lucro', mt({}).lucroLiquido - mt({ cobranca_a_parte: true }).lucroLiquido, 30);

console.log(falhas ? `\n${falhas} falha(s)` : '\nTudo certo'); process.exit(falhas ? 1 : 0);
