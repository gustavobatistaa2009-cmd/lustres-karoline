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
m.frete_pago = [{ label: 'Correios', value: 700 }]; m.frete_compra = [{ label: 'Transportadora', value: 90 }]; m.cmv_itens = [{ label: 'Compras', value: 3000 }];
const r = DRE.calcV2(m, 10000, { tax_pct: 10 }, { frete_cobrado: 1000 });
eq('Taxas = Rede + Vindi + manual não substituída', r.taxaCartao, 70 + 156.8 + 10);
eq('Frete: diferença cobrado − pago', r.freteDiferenca, 300);
eq('Receita líquida sem o frete cobrado', r.recLiquida, 10000 - 1000 - 1000);
eq('CMV com frete de compra', r.cmv, 3090); eq('Frete de compra % das compras', r.freteCompraPct, 3);
const r0 = DRE.calcV2({ ...m, frete_cobrado_manual: null }, 10000, { tax_pct: 10 }, null);
eq('Sem frete cobrado: resultado do frete = −pago', r0.lucroBruto - r0.custosVariaveis - (r.lucroBruto - r.custosVariaveis), 0);
// Vindi: formato real de exportação (cabeçalho com chaves internas, sem coluna de status, "R$ 1.234,56")
const P = 'translation missing: pt-BR.report.column.order.';
const csv2 = ['transaction', 'sub_store', 'price_original', 'price_payment', 'price_seller', 'transaction_payment_method_name', 'transaction_split'].map(c => P + c).join(';') + '\n' +
  '1;Lustres Karoline;R$ 1.000,00;R$ 1.000,00;R$ 993,20;Pix;1\n' +
  '2;;R$ 2.000,00;R$ 2.000,00;R$ 1.880,00;Visa;10\n';
const v2 = DRE.parseVindi(DRE.csvParaMatriz(csv2, ';'));
eq('Vindi (chaves internas): taxa site', v2.site.taxa, 6.8); eq('Vindi (chaves internas): taxa link', v2.link.taxa, 120);

console.log(falhas ? `\n${falhas} falha(s)` : '\nTudo certo'); process.exit(falhas ? 1 : 0);
