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

  const ESQUEMA = 3;
  const RE_FRETE_COMPRA = /transportad|expresso|santíssimo|santissimo|jc ?log|frete de compra/i;
  const RE_EMBALAGEM = /embalag/i;
  const RE_FRETE_VENDA = /correios|olist envios|frete de venda|jadlog|loggi|sedex/i;

  // Atualiza meses v2 salvos com regras antigas (esquema < 3): separa frete de compra e embalagens.
  function migra(m) {
    if ((m.esquema || 2) >= ESQUEMA) return m;
    m.frete_compra = m.frete_compra || []; m.embalagens = m.embalagens || [];
    m.frete_pago = (m.frete_pago || []).filter(x => RE_FRETE_COMPRA.test(x.label || '') ? (m.frete_compra.push(x), false) : true);
    m.admin = (m.admin || []).filter(x => RE_EMBALAGEM.test(x.label || '') ? (m.embalagens.push(x), false) : true);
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
    (c.cmv_itens || []).forEach(x => put('cmv_itens', x));
    ['ocupacao', 'utilidades', 'encargos'].forEach(k => (c[k] || []).forEach(x => put(k, x)));
    (c.comercial || []).forEach(x => put('rt', x));
    (c.marketing || []).forEach(x => put(/facebook|instagram|meta|google ads|facebk/i.test(x.label) ? 'trafego' : 'marketing_fixo', x));
    (c.logistica || []).forEach(x => {
      const l = x.label || '';
      put(RE_FRETE_COMPRA.test(l) ? 'frete_compra' : RE_EMBALAGEM.test(l) ? 'embalagens' : RE_FRETE_VENDA.test(l) || /frete/i.test(l) ? 'frete_pago' : 'admin', x);
    });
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

  // Linhas manuais de taxa que o relatório importado substitui (ficam guardadas, mas não somam).
  const RE_TAXA_REDE = /\brede\b|maquin|cielo|mdr/i, RE_TAXA_VINDI = /vindi|yapay/i;

  // vendas = dados do Olist do mês ({frete_cobrado}); opcional.
  function calcV2(m, recBruta, cfgIn, vendas) {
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
    // Frete cobrado do cliente: está dentro da receita do Olist e vai para a conta de passagem do frete.
    r.freteCobradoFonte = m.frete_cobrado_manual != null && m.frete_cobrado_manual !== '' ? 'manual' : (vendas && vendas.frete_cobrado != null ? 'olist' : null);
    r.freteCobrado = r.freteCobradoFonte === 'manual' ? +m.frete_cobrado_manual || 0 : r.freteCobradoFonte === 'olist' ? +vendas.frete_cobrado || 0 : 0;
    r.recLiquida = recBruta - r.devolucoes - r.freteCobrado - r.simples;
    // CMV = compras (ou estimativa) + frete de compra
    r.cmvReal = S('cmv_itens');
    r.cmvMetodo = r.cmvReal > 0 ? 'compras' : 'estimado';
    r.cmvMercadoria = r.cmvReal > 0 ? r.cmvReal : recBruta * cfg.cmv_pct / 100;
    r.freteCompra = S('frete_compra');
    r.freteCompraPct = r.cmvReal > 0 ? r.freteCompra / r.cmvReal * 100 : 0;
    r.cmv = r.cmvMercadoria + r.freteCompra;
    r.lucroBruto = r.recLiquida - r.cmv;
    // Taxas: relatórios importados (Rede, Vindi) + lançamentos manuais não cobertos por eles
    const ti = m.taxas_import || {};
    r.rede = ti.rede ? { mdr: +ti.rede.mdr || 0, ra: +ti.rede.ra || 0 } : null;
    r.vindi = ti.vindi ? { site: +(ti.vindi.site && ti.vindi.site.taxa) || 0, link: +(ti.vindi.link && ti.vindi.link.taxa) || 0, juros: (+(ti.vindi.site && ti.vindi.site.juros) || 0) + (+(ti.vindi.link && ti.vindi.link.juros) || 0) } : null;
    r.taxaManuais = (m.taxa_cartao || []).map(x => ({ ...x, substituida: !!((r.rede && RE_TAXA_REDE.test(x.label || '')) || (r.vindi && RE_TAXA_VINDI.test(x.label || ''))) }));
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
    r.trafegoMeta = S('trafego');
    r.trafego = r.trafegoMeta * (1 + cfg.trafego_imposto_pct / 100);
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

  const api = { num, norm, linhasDeMatriz, parseRede, parseVindi, csvParaMatriz, migra, ESQUEMA, sumItems, folhaSub, folhaTotal, calcV1, calcV2, fromV1, novoMes, LISTAS, CONFIG_PADRAO };
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.DRE = api;
})(typeof window !== 'undefined' ? window : this);
