// Motor de cálculo do DRE. Funções puras: usadas pela página e pelos testes (node test/regressao.js).
(function (root) {
  const sumItems = a => (a || []).reduce((s, x) => s + (+x.value || 0), 0);
  const folhaSub = (f, field) => (f || []).reduce((s, e) => s + (+e[field] || 0), 0);
  const folhaTotal = f => ['salario', 'comissao', 'vt', 'ferias'].reduce((s, k) => s + folhaSub(f, k), 0);

  // ── Estrutura v1 (antiga): mantida só para conversão e regressão ──
  const V1_CATS = ['ocupacao', 'utilidades', 'encargos', 'comercial', 'marketing', 'logistica', 'sistemas', 'admin', 'cartoes'];
  function calcV1(c, recBruta, config) {
    c = c || {}; recBruta = recBruta || 0;
    const devolucoes = +c.devolucoes || 0, descontos = +c.descontos || 0;
    const recLiquida = recBruta - devolucoes - descontos;
    const impReal = sumItems(c.impostos_itens), cmvReal = sumItems(c.cmv_itens);
    const impostos = impReal > 0 ? impReal : recBruta * config.tax_pct / 100;
    const cmv = cmvReal > 0 ? cmvReal : recBruta * config.cmv_pct / 100;
    const lucroBruto = recLiquida - impostos - cmv;
    const despOpTotal = folhaTotal(c.folha) + V1_CATS.reduce((s, id) => s + sumItems(c[id]), 0);
    const ebitda = lucroBruto - despOpTotal, despFin = sumItems(c.financeiro);
    const resultado = ebitda - despFin, foraDre = sumItems(c.fora_dre);
    return { recBruta, recLiquida, impostos, cmv, lucroBruto, despOpTotal, ebitda, despFin, resultado, foraDre, resultadoCaixa: resultado - foraDre };
  }

  // ── Estrutura v2: 3 blocos ──
  // Listas de lançamentos ({label, value}) por linha do DRE.
  const LISTAS = {
    // Bloco 1 — Operação
    simples_itens:    { bloco: 1, label: 'Simples Nacional', icon: '🏛️' },
    cmv_itens:        { bloco: 1, label: 'CMV', icon: '📦' },
    taxa_cartao:      { bloco: 1, label: 'Taxa de cartão / gateway', icon: '💳' },
    frete_pago:       { bloco: 1, label: 'Frete pago', icon: '🚚' },
    com_vendedores:   { bloco: 1, label: 'Comissões de vendedores (fora da folha)', icon: '🏆' },
    com_eletricistas: { bloco: 1, label: 'Comissões de eletricistas', icon: '🔌' },
    rt:               { bloco: 1, label: 'RT de arquitetos', icon: '📐' },
    trafego:          { bloco: 1, label: 'Tráfego pago (Meta)', icon: '📣' },
    // Bloco 2 — Empresa
    ocupacao:         { bloco: 2, label: 'Ocupação', icon: '🏢' },
    utilidades:       { bloco: 2, label: 'Utilidades', icon: '⚡' },
    encargos:         { bloco: 2, label: 'Encargos e benefícios', icon: '🩺' },
    contabilidade:    { bloco: 2, label: 'Contabilidade', icon: '🧾' },
    sistemas:         { bloco: 2, label: 'Sistemas', icon: '💻' },
    admin:            { bloco: 2, label: 'Administrativo', icon: '📋' },
    marketing_fixo:   { bloco: 2, label: 'Marketing fixo', icon: '📢' },
    cartoes_classificar: { bloco: 2, label: 'Faturas de cartão — a classificar', icon: '❓' },
    juros_tarifas:    { bloco: 2, label: 'Juros e tarifas bancárias', icon: '🏦' },
    nao_recorrentes:  { bloco: 2, label: 'Itens não recorrentes', icon: '⚠️' },
    // Bloco 3 — Caixa (fora do resultado)
    caixa_pessoal:    { bloco: 3, label: 'Retiradas e despesas pessoais', icon: '👤', pessoa: true },
    emprestimos:      { bloco: 3, label: 'Empréstimos — parcelas', icon: '🏧' },
    parcelamentos:    { bloco: 3, label: 'Parcelamentos de impostos', icon: '📑' },
    consorcios:       { bloco: 3, label: 'Consórcios', icon: '🔁' },
    compras_mercadoria: { bloco: 3, label: 'Compras de mercadoria (estoque)', icon: '🛒' },
    caixa_outros:     { bloco: 3, label: 'Outras saídas de caixa', icon: '💸' },
  };

  const CONFIG_PADRAO = { cmv_pct: 46, tax_pct: 11.5, provisao_pct: 19.44, trafego_imposto_pct: 12.5, prolabore: [] };

  function novoMes() {
    const m = { versao: 2, devolucoes: 0, folha: [] };
    Object.keys(LISTAS).forEach(k => { m[k] = []; });
    return m;
  }

  // Converte um mês v1 para v2 sem perder nenhum lançamento.
  function fromV1(c) {
    c = c || {};
    const m = novoMes();
    const cp = x => ({ ...x });
    const put = (lista, x) => m[lista].push(cp(x));
    m.devolucoes = (+c.devolucoes || 0) + (+c.descontos || 0);
    m.folha = (c.folha || []).map(e => ({ name: e.name, salario: +e.salario || 0, vt: +e.vt || 0, comissao: +e.comissao || 0, ferias: +e.ferias || 0 }));
    (c.impostos_itens || []).forEach(x => put('simples_itens', x));
    (c.cmv_itens || []).forEach(x => put('cmv_itens', x));
    ['ocupacao', 'utilidades', 'encargos'].forEach(k => (c[k] || []).forEach(x => put(k, x)));
    (c.comercial || []).forEach(x => put('rt', x));
    (c.marketing || []).forEach(x => put(/facebook|instagram|meta|google ads|facebk/i.test(x.label) ? 'trafego' : 'marketing_fixo', x));
    (c.logistica || []).forEach(x => put(/correios|transportad|frete|olist envios|jadlog|loggi/i.test(x.label) ? 'frete_pago' : 'admin', x));
    (c.sistemas || []).forEach(x => put(/vindi|yapay|gateway|pagar\.me|mercado ?pago/i.test(x.label) ? 'taxa_cartao' : 'sistemas', x));
    (c.admin || []).forEach(x => put(/contabil|contador/i.test(x.label) ? 'contabilidade' : 'admin', x));
    (c.cartoes || []).forEach(x => put('cartoes_classificar', x));
    (c.financeiro || []).forEach(x => put(/maquin|mdr|cielo|rede|vindi|taxa cart/i.test(x.label) ? 'taxa_cartao' : 'juros_tarifas', x));
    (c.fora_dre || []).forEach(x => {
      const l = x.label || '';
      if (/retirad/i.test(l)) {
        const nome = (l.match(/retirad\w*\s*[—–-]\s*([^\s—–(-]+)/i) || [])[1];
        const p = /vanusa/i.test(l) ? 'Vanusa' : /gustavo/i.test(l) ? 'Gustavo' : (nome || 'A atribuir');
        m.caixa_pessoal.push({ ...x, pessoa: p });
      } else if (/pessoa|família|familia/i.test(l)) m.caixa_pessoal.push({ ...x, pessoa: 'A atribuir' });
      else if (/empr[eé]stim/i.test(l)) put('emprestimos', x);
      else if (/refis|parcelament/i.test(l)) put('parcelamentos', x);
      else if (/cons[oó]rcio/i.test(l)) put('consorcios', x);
      else put('caixa_outros', x);
    });
    m.convertido_de_v1 = true;
    return m;
  }

  function calcV2(m, recBruta, cfgIn) {
    const cfg = { ...CONFIG_PADRAO, ...(cfgIn || {}) };
    m = m || novoMes(); recBruta = recBruta || 0;
    const S = k => sumItems(m[k]);
    const r = { recBruta };
    // Bloco 1
    r.devolucoes = +m.devolucoes || 0;
    r.simplesEst = recBruta * cfg.tax_pct / 100;
    r.simplesReal = S('simples_itens');
    r.simplesTipo = r.simplesReal > 0 ? 'real' : 'estimado';
    r.simples = r.simplesReal > 0 ? r.simplesReal : r.simplesEst;
    r.recLiquida = recBruta - r.devolucoes - r.simples;
    r.cmvReal = S('cmv_itens');
    r.cmvMetodo = r.cmvReal > 0 ? 'compras' : 'estimado';
    r.cmv = r.cmvReal > 0 ? r.cmvReal : recBruta * cfg.cmv_pct / 100;
    r.lucroBruto = r.recLiquida - r.cmv;
    r.taxaCartao = S('taxa_cartao');
    r.fretePago = S('frete_pago');
    r.comFolha = folhaSub(m.folha, 'comissao');
    r.comVendedores = r.comFolha + S('com_vendedores');
    r.comEletricistas = S('com_eletricistas');
    r.rt = S('rt');
    r.trafegoMeta = S('trafego');
    r.trafego = r.trafegoMeta * (1 + cfg.trafego_imposto_pct / 100);
    r.custosVariaveis = r.taxaCartao + r.fretePago + r.comVendedores + r.comEletricistas + r.rt + r.trafego;
    r.mc = r.lucroBruto - r.custosVariaveis;
    r.mcPct = recBruta > 0 ? r.mc / recBruta * 100 : 0;
    // Bloco 2
    r.salarios = folhaSub(m.folha, 'salario');
    r.vt = folhaSub(m.folha, 'vt');
    r.provisao = r.salarios * cfg.provisao_pct / 100;
    r.folhaFixa = r.salarios + r.vt + r.provisao;
    r.prolabore = (cfg.prolabore || []).reduce((s, p) => s + (+p.valor || 0), 0);
    r.fixos = {};
    ['ocupacao', 'utilidades', 'encargos', 'contabilidade', 'sistemas', 'admin', 'marketing_fixo', 'cartoes_classificar'].forEach(k => { r.fixos[k] = S(k); });
    r.fixosTotal = Object.values(r.fixos).reduce((s, v) => s + v, 0);
    r.ebitda = r.mc - r.folhaFixa - r.prolabore - r.fixosTotal;
    r.juros = S('juros_tarifas');
    r.llOperacional = r.ebitda - r.juros;
    r.naoRecorrentes = S('nao_recorrentes');
    r.lucroLiquido = r.llOperacional - r.naoRecorrentes;
    // Bloco 3 — por pessoa, só o que excede o pró-labore
    const porPessoa = {};
    (m.caixa_pessoal || []).forEach(x => { const p = (x.pessoa || 'A atribuir').trim() || 'A atribuir'; porPessoa[p] = (porPessoa[p] || 0) + (+x.value || 0); });
    (cfg.prolabore || []).forEach(p => { if (p.pessoa && !(p.pessoa in porPessoa)) porPessoa[p.pessoa] = 0; });
    r.pessoas = Object.entries(porPessoa).map(([pessoa, retirado]) => {
      const pl = (cfg.prolabore || []).filter(p => (p.pessoa || '').trim().toLowerCase() === pessoa.toLowerCase()).reduce((s, p) => s + (+p.valor || 0), 0);
      return { pessoa, retirado, prolabore: pl, excedente: retirado - pl };
    });
    r.pessoalExcedente = r.pessoas.reduce((s, p) => s + p.excedente, 0);
    r.decimoPago = folhaSub(m.folha, 'ferias');
    r.emprestimos = S('emprestimos');
    r.parcelamentos = S('parcelamentos');
    r.consorcios = S('consorcios');
    r.compras = S('compras_mercadoria');
    r.caixaOutros = S('caixa_outros');
    r.caixaTotal = r.pessoalExcedente + r.decimoPago - r.provisao + r.emprestimos + r.parcelamentos + r.consorcios + r.compras + r.caixaOutros;
    r.sobraCaixa = r.lucroLiquido - r.caixaTotal;
    return r;
  }

  const api = { sumItems, folhaSub, folhaTotal, calcV1, calcV2, fromV1, novoMes, LISTAS, CONFIG_PADRAO };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.DRE = api;
})(typeof window !== 'undefined' ? window : this);
