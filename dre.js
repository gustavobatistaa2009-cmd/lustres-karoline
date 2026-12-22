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
    frete_compra:     { bloco: 1, label: 'Frete de compra (transportadoras de fornecedores)', icon: '🚛' },
    taxa_cartao:      { bloco: 1, label: 'Outras taxas de cartão (manuais)', icon: '💳' },
    frete_pago:       { bloco: 1, label: 'Frete de venda pago (Correios, Olist Envios)', icon: '🚚' },
    embalagens:       { bloco: 1, label: 'Embalagens', icon: '🎁' },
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
    veiculo:          { bloco: 2, label: 'Veículo, viagem e deslocamento', icon: '🚗' },
    marketing_fixo:   { bloco: 2, label: 'Marketing fixo', icon: '📢' },
    juros_tarifas:    { bloco: 2, label: 'Juros e tarifas bancárias', icon: '🏦' },
    nao_recorrentes:  { bloco: 2, label: 'Itens não recorrentes', icon: '⚠️' },
    // Bloco 3 — Caixa (fora do resultado)
    caixa_pessoal:    { bloco: 3, label: 'Retiradas e despesas pessoais', icon: '👤', pessoa: true },
    a_confirmar:      { bloco: 3, label: 'A confirmar — fila de aprovação', icon: '⏳' },
    cartao_antecipado: { bloco: 3, label: 'Fatura do mês seguinte paga antecipadamente', icon: '⏩' },
    simples_itens:    { bloco: 3, label: 'Simples pago no mês (guia de outro mês)', icon: '🏛️' },
    emprestimos:      { bloco: 3, label: 'Empréstimos — parcelas', icon: '🏧' },
    parcelamentos:    { bloco: 3, label: 'Parcelamentos de impostos', icon: '📑' },
    consorcios:       { bloco: 3, label: 'Consórcios', icon: '🔁' },
    compras_mercadoria: { bloco: 3, label: 'Compras de mercadoria (estoque)', icon: '🛒' },
    caixa_outros:     { bloco: 3, label: 'Outras saídas de caixa', icon: '💸' },
    // Faturas de cartão que VENCEM no mês. O valor é distribuído nas linhas acima,
    // com lançamentos marcados origem:'cartao'; o que faltar distribuir aparece no bloco 2.
    cartao_faturas:   { bloco: 0, label: 'Faturas de cartão que vencem no mês', icon: '💳' },
  };

  const FIXOS = ['ocupacao', 'utilidades', 'encargos', 'contabilidade', 'sistemas', 'admin', 'veiculo', 'marketing_fixo'];
  const TITULARES = ['Vanusa', 'Givaldo', 'Gustavo'];

  // Regra: fatura de cartão pessoal (ou reembolso a pessoa física) paga pela empresa é retirada,
  // exceto os itens marcados como LOJA, que saem da retirada e vão para a despesa da empresa
  // (ou para compras de estoque, quando é compra de fornecedor).
  // Tira `valor` do lançamento `idx` de caixa_pessoal e lança em `destino`. Pura: devolve erro ou null.
  function separarLoja(m, idx, destino, label, valor, marca) {
    const x = (m.caixa_pessoal || [])[idx];
    valor = Math.round((+valor || 0) * 100) / 100;
    if (!x) return 'Retirada não encontrada';
    if (!LISTAS[destino] || (LISTAS[destino].bloco !== 2 && destino !== 'compras_mercadoria')) return 'Destino precisa ser uma despesa do bloco 2 ou compra de estoque';
    if (!(valor > 0)) return 'Valor inválido';
    if (valor > (+x.value || 0) + 0.004) return 'Valor maior que a retirada';
    x.value = Math.round(((+x.value || 0) - valor) * 100) / 100;
    x.loja_separado = Math.round(((+x.loja_separado || 0) + valor) * 100) / 100;
    const it = { label: label || ('Item da loja — ' + (x.label || '')), value: valor, origem: 'cartao_pessoal', de: x.label || '' };
    if (x.titular) it.titular = x.titular;
    if (marca) it.marca = marca;
    m[destino] = m[destino] || []; m[destino].push(it);
    return null;
  }

  // Regra: a partir de dezembro/2026 o plano de saúde da família (Santa Helena) é gasto pessoal, não benefício.
  // Lançamento em qualquer outra lista é movido (não copiado) para caixa_pessoal. Meses anteriores não mudam.
  // Só move com valor preenchido, para não tirar a linha do lugar enquanto está sendo digitada.
  const PESSOAL_DESDE = '2026-12', RE_PLANO_FAMILIA = /santa\s+helena/i, NOME_PLANO_FAMILIA = 'Plano de saúde da família (gasto pessoal)';
  function moverPessoais(m, mes) {
    if (!m || !(String(mes) >= PESSOAL_DESDE)) return 0;
    let n = 0;
    Object.keys(LISTAS).forEach(k => {
      if (k === 'caixa_pessoal' || k === 'cartao_faturas' || !Array.isArray(m[k])) return;
      m[k] = m[k].filter(x => {
        if (!RE_PLANO_FAMILIA.test(x.label || '') || !(+x.value)) return true;
        (m.caixa_pessoal = m.caixa_pessoal || []).push({ ...x, label: NOME_PLANO_FAMILIA + ' — ' + x.label, pessoa: 'Família' });
        n++; return false;
      });
    });
    return n;
  }

  const CONFIG_PADRAO = { cmv_pct: 46, tax_pct: 11.5, provisao_pct: 19.44, trafego_imposto_pct: 12.5, prolabore: [] };

  const ESQUEMA = 4;
  const RE_FRETE_COMPRA = /transportad|expresso|santíssimo|santissimo|jc ?log|frete de compra/i;
  const RE_EMBALAGEM = /embalag/i;
  const RE_FRETE_VENDA = /correios|olist envios|frete de venda|jadlog|loggi|sedex/i;

  // Atualiza meses v2 salvos com regras antigas (esquema < 3): separa frete de compra e embalagens.
  function migra(m) {
    if ((m.esquema || 2) >= ESQUEMA) return m;
    if ((m.esquema || 2) < 3) {
    m.frete_compra = m.frete_compra || []; m.embalagens = m.embalagens || [];
    m.frete_pago = (m.frete_pago || []).filter(x => RE_FRETE_COMPRA.test(x.label || '') ? (m.frete_compra.push(x), false) : true);
    m.admin = (m.admin || []).filter(x => RE_EMBALAGEM.test(x.label || '') ? (m.embalagens.push(x), false) : true);
    }
    if ((m.esquema || 2) < 4) {
      // Esquema 4: CMV passa a ser o custo dos produtos vendidos (Olist). As compras pagas vão para o
      // bloco 3 como compra de estoque. Faturas de cartão passam a ser distribuídas; o que não estiver
      // distribuído continua pesando no bloco 2.
      m.compras_mercadoria = (m.compras_mercadoria || []).concat(m.cmv_itens || []);
      m.cartao_faturas = (m.cartao_faturas || []).concat(m.cartoes_classificar || []);
      const sp = sumItems(m.simples_itens);
      if (sp > 0 && m.simples_guia == null) m.simples_guia = sp;
      delete m.cmv_itens; delete m.cartoes_classificar;
    }
    m.esquema = ESQUEMA;
    return m;
  }

  function novoMes() {
    const m = { versao: 2, esquema: ESQUEMA, devolucoes: 0, folha: [] };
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
    if (sumItems(c.impostos_itens) > 0) m.simples_guia = sumItems(c.impostos_itens);
    (c.cmv_itens || []).forEach(x => put('compras_mercadoria', x));
    ['ocupacao', 'utilidades', 'encargos'].forEach(k => (c[k] || []).forEach(x => put(k, x)));
    (c.comercial || []).forEach(x => put('rt', x));
    (c.marketing || []).forEach(x => put(/facebook|instagram|meta|google ads|facebk/i.test(x.label) ? 'trafego' : 'marketing_fixo', x));
    (c.logistica || []).forEach(x => {
      const l = x.label || '';
      put(RE_FRETE_COMPRA.test(l) ? 'frete_compra' : RE_EMBALAGEM.test(l) ? 'embalagens' : RE_FRETE_VENDA.test(l) || /frete/i.test(l) ? 'frete_pago' : 'admin', x);
    });
    (c.sistemas || []).forEach(x => put(/vindi|yapay|gateway|pagar\.me|mercado ?pago/i.test(x.label) ? 'taxa_cartao' : 'sistemas', x));
    (c.admin || []).forEach(x => put(/contabil|contador/i.test(x.label) ? 'contabilidade' : 'admin', x));
    (c.cartoes || []).forEach(x => put('cartao_faturas', x));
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

  // Linhas manuais de taxa que o relatório importado substitui (ficam guardadas, mas não somam).
  // Exceção: cobranca_a_parte (mensalidade, débito em conta) não está no relatório por venda e sempre soma.
  const RE_TAXA_REDE = /\brede\b|maquin|cielo|mdr/i, RE_TAXA_VINDI = /vindi|yapay/i;

  // ── Quadro "Impostos em aberto" (fora dos meses; não entra no DRE enquanto não for pago) ──
  // Guia: {id, competencia:'AAAA-MM', valor, vencimento, status:'aberto'|'pago'|'parcelado', pago_em, valor_pago}
  const cent = v => Math.round((+v || 0) * 100) / 100;
  function pagarGuia(x, data, valor) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(data || '')) return 'Informe a data do pagamento';
    if (!(+valor > 0)) return 'Informe o valor pago';
    if (cent(valor) < cent(x.valor)) return 'O valor pago é menor que o original. Se a guia foi parcelada, use o status "parcelado"';
    x.status = 'pago'; x.pago_em = data; x.valor_pago = cent(valor);
    return null;
  }
  function reabrirGuia(x, status) { x.status = status === 'parcelado' ? 'parcelado' : 'aberto'; x.pago_em = null; x.valor_pago = null; }
  function resumoGuias(itens) {
    const t = st => cent((itens || []).filter(x => x.status === st).reduce((s, x) => s + (+x.valor || 0), 0));
    return { aberto: t('aberto'), parcelado: t('parcelado'), pago: t('pago'), qtdAberto: (itens || []).filter(x => x.status === 'aberto').length };
  }
  // Guias pagas no mês: o original é "Simples pago no mês" (bloco 3) e o que passou dele é multa/juros (bloco 2).
  function guiasPagas(itens, mes) {
    return (itens || []).filter(x => x.status === 'pago' && (x.pago_em || '').slice(0, 7) === mes)
      .map(x => ({ id: x.id, competencia: x.competencia, pago_em: x.pago_em, principal: cent(x.valor), juros: cent(cent(x.valor_pago) - cent(x.valor)) }));
  }

  // guias = resultado de guiasPagas() para o mês; opcional.
  // vendas = dados do Olist do mês ({frete_cobrado}); opcional.
  function calcV2(m, recBruta, cfgIn, vendas, guias) {
    const cfg = { ...CONFIG_PADRAO, ...(cfgIn || {}) };
    m = m || novoMes(); recBruta = recBruta || 0;
    const S = k => sumItems(m[k]);
    const r = { recBruta };
    // Bloco 1
    r.devolucoes = +m.devolucoes || 0;
    // Simples do mês: guia real (competência do mês) quando lançada; senão estimativa.
    r.simplesEst = recBruta * cfg.tax_pct / 100;
    r.simplesGuia = m.simples_guia != null && m.simples_guia !== '' ? +m.simples_guia || 0 : null;
    r.simplesTipo = r.simplesGuia != null ? 'real' : 'estimado';
    r.simples = r.simplesGuia != null ? r.simplesGuia : r.simplesEst;
    r.guias = guias || [];
    r.simplesPago = S('simples_itens') + r.guias.reduce((t, x) => t + x.principal, 0);   // guias pagas no mês (normalmente do mês anterior) — bloco 3
    // Frete cobrado do cliente: está dentro da receita do Olist e vai para a conta de passagem do frete.
    r.freteCobradoFonte = m.frete_cobrado_manual != null && m.frete_cobrado_manual !== '' ? 'manual' : (vendas && vendas.frete_cobrado != null ? 'olist' : null);
    r.freteCobrado = r.freteCobradoFonte === 'manual' ? +m.frete_cobrado_manual || 0 : r.freteCobradoFonte === 'olist' ? +vendas.frete_cobrado || 0 : 0;
    r.recLiquida = recBruta - r.devolucoes - r.freteCobrado - r.simples;
    // CMV = custo dos produtos vendidos no mês (custo do Olist × quantidade).
    // Produto sem custo cadastrado: venda × cmv_pct (estimado). Nunca as compras pagas.
    const cv = vendas && vendas.cmv;
    if (cv) {
      r.cmvCustoReal = +cv.custo_real || 0;
      r.cmvVendaSemCusto = +cv.venda_sem_custo || 0;
      r.cmvVendaItens = +cv.venda_itens || 0;
      r.cmvEstimado = r.cmvVendaSemCusto * cfg.cmv_pct / 100;
      r.cmvPctReal = r.cmvVendaItens > 0 ? (r.cmvVendaItens - r.cmvVendaSemCusto) / r.cmvVendaItens * 100 : 0;
      r.cmvMetodo = r.cmvVendaSemCusto > 0 ? 'olist + estimado' : 'olist';
    } else {
      r.cmvCustoReal = 0; r.cmvVendaItens = 0; r.cmvPctReal = 0;
      r.cmvVendaSemCusto = Math.max(0, recBruta - r.freteCobrado);
      r.cmvEstimado = r.cmvVendaSemCusto * cfg.cmv_pct / 100;
      r.cmvMetodo = 'estimado';
    }
    r.cmvMercadoria = r.cmvCustoReal + r.cmvEstimado;
    r.freteCompra = S('frete_compra');
    r.compras = S('compras_mercadoria');
    r.freteCompraPct = r.compras > 0 ? r.freteCompra / r.compras * 100 : 0;
    r.cmv = r.cmvMercadoria + r.freteCompra;
    r.lucroBruto = r.recLiquida - r.cmv;
    // Taxas: relatórios importados (Rede, Vindi) + lançamentos manuais não cobertos por eles
    const ti = m.taxas_import || {};
    r.rede = ti.rede ? { mdr: +ti.rede.mdr || 0, ra: +ti.rede.ra || 0 } : null;
    r.vindi = ti.vindi ? { site: +(ti.vindi.site && ti.vindi.site.taxa) || 0, link: +(ti.vindi.link && ti.vindi.link.taxa) || 0, juros: (+(ti.vindi.site && ti.vindi.site.juros) || 0) + (+(ti.vindi.link && ti.vindi.link.juros) || 0) } : null;
    r.taxaManuais = (m.taxa_cartao || []).map(x => ({ ...x, substituida: !x.cobranca_a_parte && !!((r.rede && RE_TAXA_REDE.test(x.label || '')) || (r.vindi && RE_TAXA_VINDI.test(x.label || ''))) }));
    r.taxaRede = r.rede ? r.rede.mdr + r.rede.ra : 0;
    r.taxaVindi = r.vindi ? r.vindi.site + r.vindi.link : 0;
    r.taxaManual = r.taxaManuais.filter(x => !x.substituida).reduce((s, x) => s + (+x.value || 0), 0);
    r.taxaCartao = r.taxaRede + r.taxaVindi + r.taxaManual;
    // Frete de venda: conta de passagem — só a diferença entra
    r.fretePago = S('frete_pago');
    r.freteDiferenca = r.freteCobrado - r.fretePago;   // positivo = ganho
    r.embalagens = S('embalagens');
    r.comFolha = folhaSub(m.folha, 'comissao');
    r.comVendedores = r.comFolha + S('com_vendedores');
    r.comEletricistas = S('com_eletricistas');
    r.rt = S('rt');
    // Valor do gerenciador da Meta recebe o imposto; o que vem da fatura (com_imposto) já está cheio.
    r.trafegoMeta = (m.trafego || []).filter(x => !x.com_imposto).reduce((t, x) => t + (+x.value || 0), 0);
    r.trafegoCobrado = (m.trafego || []).filter(x => x.com_imposto).reduce((t, x) => t + (+x.value || 0), 0);
    r.trafego = r.trafegoMeta * (1 + cfg.trafego_imposto_pct / 100) + r.trafegoCobrado;
    r.custosVariaveis = r.taxaCartao - r.freteDiferenca + r.embalagens + r.comVendedores + r.comEletricistas + r.rt + r.trafego;
    r.mc = r.lucroBruto - r.custosVariaveis;
    r.mcPct = recBruta > 0 ? r.mc / recBruta * 100 : 0;
    // Bloco 2
    r.salarios = folhaSub(m.folha, 'salario');
    r.vt = folhaSub(m.folha, 'vt');
    r.provisao = r.salarios * cfg.provisao_pct / 100;
    r.folhaFixa = r.salarios + r.vt + r.provisao;
    r.prolabore = (cfg.prolabore || []).reduce((s, p) => s + (+p.valor || 0), 0);
    r.fixos = {};
    FIXOS.forEach(k => { r.fixos[k] = S(k); });
    // Faturas de cartão: o que venceu no mês e ainda não foi distribuído pesa aqui.
    r.cartaoFaturas = S('cartao_faturas');
    r.cartaoPorLinha = {};
    Object.keys(LISTAS).forEach(k => { if (k === 'cartao_faturas') return; const v = (m[k] || []).filter(x => x.origem === 'cartao').reduce((t, x) => t + (+x.value || 0), 0); if (v) r.cartaoPorLinha[k] = v; });
    r.cartaoDistribuido = Object.values(r.cartaoPorLinha).reduce((t, v) => t + v, 0);
    r.cartaoNaoDistribuido = Math.round((r.cartaoFaturas - r.cartaoDistribuido) * 100) / 100;
    r.fixos.cartao_nao_distribuido = Math.max(0, r.cartaoNaoDistribuido);
    r.fixosTotal = Object.values(r.fixos).reduce((s, v) => s + v, 0);
    r.ebitda = r.mc - r.folhaFixa - r.prolabore - r.fixosTotal;
    r.juros = S('juros_tarifas') + r.guias.reduce((t, x) => t + x.juros, 0);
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
    r.retiradas = S('caixa_pessoal');
    const porTit = {};
    (m.caixa_pessoal || []).forEach(x => { const t = (x.titular || '').trim() || '(sem titular)'; porTit[t] = (porTit[t] || 0) + (+x.value || 0); });
    r.porTitular = porTit;
    r.decimoPago = folhaSub(m.folha, 'ferias');
    r.emprestimos = S('emprestimos');
    r.parcelamentos = S('parcelamentos');
    r.consorcios = S('consorcios');
    r.aConfirmar = S('a_confirmar');
    r.cartaoAntecipado = S('cartao_antecipado');
    r.caixaOutros = S('caixa_outros');
    // Custos do resultado que não saíram do caixa no mês (voltam para a sobra)
    r.naoCaixa = r.cmvMercadoria + r.provisao + r.simples;
    // Saídas de caixa que não são despesa do mês
    r.saidasForaResultado = r.compras + r.cartaoAntecipado + r.aConfirmar + r.pessoalExcedente + r.decimoPago + r.simplesPago + r.emprestimos + r.parcelamentos + r.consorcios + r.caixaOutros;
    r.caixaTotal = r.saidasForaResultado - r.naoCaixa;
    r.sobraCaixa = r.lucroLiquido - r.caixaTotal;
    return r;
  }

  // ── Importação de relatórios de adquirentes ──
  const norm = t => String(t == null ? '' : t).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[_\s]+/g, ' ').trim();
  function num(v) {
    if (typeof v === 'number') return v;
    let t = String(v == null ? '' : v).replace(/r\$|\s|%/gi, '');
    if (!t) return 0;
    const neg = /^-|^\(.*\)$/.test(t); t = t.replace(/[()\-]/g, '');
    if (t.includes(',') && t.includes('.')) t = t.lastIndexOf(',') > t.lastIndexOf('.') ? t.replace(/\./g, '').replace(',', '.') : t.replace(/,/g, '');
    else if (t.includes(',')) t = t.replace(',', '.');
    const n = parseFloat(t); return isNaN(n) ? 0 : (neg ? -n : n);
  }
  // Acha a linha de cabeçalho numa matriz (relatórios costumam ter linhas de título antes) e devolve objetos.
  function linhasDeMatriz(mat, palavras) {
    let h = -1;
    for (let i = 0; i < Math.min(mat.length, 40); i++) {
      const row = (mat[i] || []).map(norm);
      if (palavras.every(p => row.some(c => c.includes(p)))) { h = i; break; }
    }
    if (h < 0) throw new Error('Cabeçalho não encontrado (procurei: ' + palavras.join(', ') + ')');
    const cab = mat[h].map(norm);
    return { cab, linhas: mat.slice(h + 1).filter(r => r && r.some(c => c !== '' && c != null)).map(r => { const o = {}; cab.forEach((c, j) => { o[c] = r[j]; }); return o; }) };
  }
  const acha = (cab, testes) => { for (const t of testes) { const c = cab.find(t); if (c) return c; } return null; };
  const tem = (...ps) => c => ps.every(p => c.includes(p));

  // Relatório de vendas da Rede (xlsx convertido em matriz). Só "aprovada" e "pago".
  function parseRede(mat) {
    const { cab, linhas } = linhasDeMatriz(mat, ['status', 'valor']);
    const C = {
      status: acha(cab, [tem('status')]),
      original: acha(cab, [tem('valor', 'original'), tem('valor da venda'), tem('valor bruto')]),
      mdr: acha(cab, [tem('valor', 'mdr'), c => c.includes('mdr') && !c.includes('%') && !c.includes('taxa')]),
      ra: acha(cab, [tem('valor', 'recebimento automatico'), c => c.includes('recebimento automatico') && !c.includes('%') && !c.includes('taxa')]),
      total: acha(cab, [tem('valor total', 'taxa'), tem('total', 'taxa')]),
      liquido: acha(cab, [tem('valor', 'liquido'), tem('liquido')]),
      modalidade: acha(cab, [tem('modalidade')]),
      parcelas: acha(cab, [tem('parcela')]),
      bandeira: acha(cab, [tem('bandeira')]),
      meio: acha(cab, [tem('meio de pagamento'), tem('meio')]),
    };
    if (!C.status || !C.original) throw new Error('Colunas de status/valor original não encontradas no relatório da Rede');
    const r = { bruto: 0, mdr: 0, ra: 0, total: 0, liquido: 0, vendas: 0, por_status: {}, por_modalidade: {}, colunas: C };
    linhas.forEach(l => {
      const st = norm(l[C.status]);
      r.por_status[st || '(vazio)'] = (r.por_status[st || '(vazio)'] || 0) + 1;
      if (!/^(aprovad|pag)/.test(st)) return;
      const orig = num(l[C.original]);
      let mdr = C.mdr ? Math.abs(num(l[C.mdr])) : null, ra = C.ra ? Math.abs(num(l[C.ra])) : null;
      const total = C.total ? Math.abs(num(l[C.total])) : (C.liquido ? orig - num(l[C.liquido]) : (mdr || 0) + (ra || 0));
      if (mdr == null && ra == null) mdr = total, ra = 0;
      else if (mdr == null) mdr = total - ra;
      else if (ra == null) ra = total - mdr;
      const mod = [l[C.meio], l[C.modalidade]].filter(Boolean).map(String).join(' · ') || '(sem modalidade)';
      const pm = (r.por_modalidade[mod] = r.por_modalidade[mod] || { vendas: 0, bruto: 0, taxas: 0 });
      pm.vendas++; pm.bruto += orig; pm.taxas += total;
      r.vendas++; r.bruto += orig; r.mdr += mdr; r.ra += ra; r.total += total; r.liquido += C.liquido ? num(l[C.liquido]) : orig - total;
    });
    return r;
  }

  // CSV ";" (o navegador lê em latin-1). Aceita campos entre aspas.
  function csvParaMatriz(txt, sep = ';') {
    const out = []; let row = [], cur = '', q = false;
    for (let i = 0; i < txt.length; i++) {
      const ch = txt[i];
      if (q) { if (ch === '"') { if (txt[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += ch; }
      else if (ch === '"') q = true;
      else if (ch === sep) { row.push(cur); cur = ''; }
      else if (ch === '\n') { row.push(cur); out.push(row); row = []; cur = ''; }
      else if (ch !== '\r') cur += ch;
    }
    if (cur !== '' || row.length) { row.push(cur); out.push(row); }
    return out;
  }

  // Relatório da Vindi. Taxa da empresa = original − valor ao vendedor; juros do cliente = pago − original.
  // Site = sub_store "Lustres Karoline"; link do comercial = sub_store vazio.
  function parseVindi(mat) {
    // A Vindi exporta às vezes com cabeçalho em português ("valor original", "valor ao vendedor")
    // e às vezes com as chaves internas ("...price_original", "...price_seller", "...sub_store").
    let lm;
    try { lm = linhasDeMatriz(mat, ['original', 'vendedor']); }
    catch (e) { lm = linhasDeMatriz(mat, ['price original', 'price seller']); }
    const { cab, linhas } = lm;
    const C = {
      status: acha(cab, [tem('status'), tem('situacao')]),
      original: acha(cab, [tem('valor', 'original'), tem('price original'), tem('original')]),
      vendedor: acha(cab, [tem('valor', 'vendedor'), tem('price seller'), tem('vendedor')]),
      pago: acha(cab, [tem('valor', 'pago'), tem('price payment'), tem('pago')]),
      sub: acha(cab, [tem('sub store'), tem('sub_store'), tem('substore'), tem('sub loja')]),
      meio: acha(cab, [tem('forma'), tem('payment method'), tem('meio'), tem('metodo')]),
    };
    if (!C.original || !C.vendedor) throw new Error('Colunas de valor original / valor ao vendedor não encontradas no relatório da Vindi');
    const ok = st => !st || (/aprovad|pag|conclu|finaliz|captur|autoriz/.test(st) && !/cancel|estorn|negad|expir|aguard|pendent|reembols|devolv|contest|recus/.test(st));
    const r = { site: { vendas: 0, bruto: 0, taxa: 0, juros: 0 }, link: { vendas: 0, bruto: 0, taxa: 0, juros: 0 }, por_status: {}, por_meio: {}, colunas: C };
    linhas.forEach(l => {
      const st = C.status ? norm(l[C.status]) : '';
      r.por_status[st || '(vazio)'] = (r.por_status[st || '(vazio)'] || 0) + 1;
      if (!ok(st)) return;
      const orig = num(l[C.original]), vend = num(l[C.vendedor]), pago = C.pago ? num(l[C.pago]) : orig;
      if (!orig) return;
      const sub = C.sub ? norm(l[C.sub]) : '';
      const g = sub ? r.site : r.link;
      if (sub && !sub.includes('lustres karoline')) (r.outros_sub = r.outros_sub || {})[sub] = 1;
      g.vendas++; g.bruto += orig; g.taxa += orig - vend; g.juros += pago - orig;
      const meio = C.meio ? String(l[C.meio] || '') : '';
      const pm = (r.por_meio[(sub ? 'site · ' : 'link · ') + (meio || '?')] = r.por_meio[(sub ? 'site · ' : 'link · ') + (meio || '?')] || { vendas: 0, bruto: 0, taxa: 0 });
      pm.vendas++; pm.bruto += orig; pm.taxa += orig - vend;
    });
    return r;
  }

  // CMV a partir dos itens vendidos ({id, q, v, n}) e do custo cadastrado no Olist ({id: {c, n}}).
  function cmvDeItens(itens, custos) {
    const r = { custo_real: 0, venda_itens: 0, venda_sem_custo: 0, itens: 0, itens_sem_custo: 0, produtos: 0, produtos_sem_custo: 0, sem_custo: [], fonte: 'Olist: preco_custo do produto × quantidade vendida' };
    const porProd = {};
    (itens || []).forEach(x => {
      const c = +((custos || {})[x.id] || {}).c || 0, venda = (+x.q || 0) * (+x.v || 0);
      r.venda_itens += venda; r.itens++;
      if (c > 0) r.custo_real += c * (+x.q || 0);
      else { r.venda_sem_custo += venda; r.itens_sem_custo++; }
      const p = porProd[x.id] = porProd[x.id] || { id: x.id, n: x.n || ((custos || {})[x.id] || {}).n || '', q: 0, venda: 0, semCusto: !(c > 0) };
      p.q += +x.q || 0; p.venda += venda;
    });
    const ps = Object.values(porProd);
    r.produtos = ps.length; r.produtos_sem_custo = ps.filter(p => p.semCusto).length;
    r.sem_custo = ps.filter(p => p.semCusto).sort((a, b) => b.venda - a.venda).slice(0, 20).map(p => ({ id: p.id, n: p.n, q: p.q, venda: Math.round(p.venda * 100) / 100 }));
    ['custo_real', 'venda_itens', 'venda_sem_custo'].forEach(k => { r[k] = Math.round(r[k] * 100) / 100; });
    return r;
  }

  const api = { pagarGuia, reabrirGuia, resumoGuias, guiasPagas, FIXOS, TITULARES, separarLoja, moverPessoais, cmvDeItens, num, norm, linhasDeMatriz, parseRede, parseVindi, csvParaMatriz, migra, ESQUEMA, sumItems, folhaSub, folhaTotal, calcV1, calcV2, fromV1, novoMes, LISTAS, CONFIG_PADRAO };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.DRE = api;
})(typeof window !== 'undefined' ? window : this);
