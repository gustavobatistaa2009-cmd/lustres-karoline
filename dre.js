// Motor de cálculo do DRE. Funções puras: usadas pela página e pelos testes (node test/regressao.js).
(function (root) {
  const OTHER_CATS = [
    {id:'ocupacao',   label:'Ocupação',           icon:'🏢', items:['Aluguel','Condomínio / IPTU']},
    {id:'utilidades', label:'Utilidades',          icon:'⚡', items:['Energia Elétrica','Internet / Telefone','Água e Esgoto']},
    {id:'encargos',   label:'Encargos & Benefícios',icon:'🩺', items:['FGTS','INSS / DARF','Plano de Saúde','Plano Odontológico','Sindicato']},
    {id:'comercial',  label:'Comissões de Parceiros (RT)',icon:'🤝', items:['RT Arquitetos / Designers']},
    {id:'marketing',  label:'Marketing & Mídia',   icon:'📣', items:['Facebook / Instagram Ads','Google Ads']},
    {id:'logistica',  label:'Logística',           icon:'📦', items:['Frete de Vendas','Embalagens / Materiais']},
    {id:'sistemas',   label:'Sistemas & TI',       icon:'💻', items:['ERP (Olist / Tiny)','Plataformas E-commerce']},
    {id:'admin',      label:'Administrativo',      icon:'📋', items:['Contabilidade / Contador','Material de Escritório','Seguros','Manutenção']},
    {id:'cartoes',    label:'Cartões Corporativos',icon:'💳', items:[]},
    {id:'financeiro', label:'Despesas Financeiras',icon:'🏦', items:['Taxa Cartão de Crédito (MDR)','Tarifas Bancárias','Juros e Encargos']},
  ];

  const sumItems = a => (a || []).reduce((s, x) => s + (+x.value || 0), 0);
  const folhaTotal = f => (f || []).reduce((s, e) => s + (+e.salario || 0) + (+e.comissao || 0) + (+e.vt || 0) + (+e.ferias || 0), 0);
  const folhaSub = (f, field) => (f || []).reduce((s, e) => s + (+e[field] || 0), 0);

  // DRE v1 (estrutura atual). c = custos do mês, recBruta = receita do Olist, config = {cmv_pct, tax_pct}
  function calcV1(c, recBruta, config) {
    c = c || {};
    recBruta = recBruta || 0;
    const devolucoes = +c.devolucoes || 0, descontos = +c.descontos || 0;
    const recLiquida = recBruta - devolucoes - descontos;
    const impEst = recBruta * config.tax_pct / 100, impReal = sumItems(c.impostos_itens);
    const cmvEst = recBruta * config.cmv_pct / 100, cmvReal = sumItems(c.cmv_itens);
    const impostos = impReal > 0 ? impReal : impEst;
    const cmv = cmvReal > 0 ? cmvReal : cmvEst;
    const lucroBruto = recLiquida - impostos - cmv;
    const catTotals = { pessoal: folhaTotal(c.folha) };
    let despOpTotal = catTotals.pessoal;
    OTHER_CATS.filter(cat => cat.id !== 'financeiro').forEach(cat => {
      const tot = sumItems(c[cat.id]);
      catTotals[cat.id] = tot; despOpTotal += tot;
    });
    const ebitda = lucroBruto - despOpTotal;
    const despFin = sumItems(c.financeiro);
    catTotals.financeiro = despFin;
    const resultado = ebitda - despFin;
    const foraDre = sumItems(c.fora_dre), resultadoCaixa = resultado - foraDre;
    return { recBruta, devolucoes, descontos, recLiquida, impostos, impEst, impReal, cmv, cmvEst, cmvReal,
      lucroBruto, despOpTotal, ebitda, despFin, resultado, foraDre, resultadoCaixa, catTotals };
  }

  const api = { OTHER_CATS, sumItems, folhaTotal, folhaSub, calcV1 };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.DRE = api;
})(typeof window !== 'undefined' ? window : this);
