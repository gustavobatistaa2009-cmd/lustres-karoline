// Importação de extrato bancário (OFX) e comprovantes (PDF) para o DRE.
// Funções puras: usadas pela página e pelos testes (node test/extrato.js).
// Regras com nome de pessoa ou fornecedor NÃO ficam aqui: vêm do banco (fin_regras_extrato).
(function (root) {
  const DRE = root.DRE || (typeof require !== 'undefined' ? require('./dre.js') : null);
  const DESDE = '2026-12';            // novembro e anteriores foram lançados à mão
  const DIA_SALARIO_ATE = 8;          // pagamento a colaborador até este dia = salário/VT, que já está na folha
  const cent = v => Math.round((+v || 0) * 100) / 100;
  const igual = (a, b) => Math.abs(a - b) < 0.005;
  const norm = s => String(s == null ? '' : s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim();
  const dias = (a, b) => Math.abs((Date.parse(a) - Date.parse(b)) / 864e5);
  const dataISO = br => { const m = String(br || '').match(/(\d{2})\/(\d{2})\/(\d{4})/); return m ? `${m[3]}-${m[2]}-${m[1]}` : null; };
  function hash(s) { // cyrb53
    let a = 0xdeadbeef, b = 0x41c6ce57;
    for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); }
    a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
    b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
    return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
  }

  // ── Leitura do OFX ──
  const BANCOS = { 1: 'Banco do Brasil', 33: 'Santander', 77: 'Inter', 104: 'Caixa', 237: 'Bradesco', 341: 'Itaú', 748: 'Sicredi', 756: 'Sicoob' };
  function decodifica(buf) {
    try { return new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch (e) { return new TextDecoder('windows-1252').decode(buf); }
  }
  function parseOFX(txt) {
    const tag = (s, k) => ((s.match(new RegExp('<' + k + '>([^<\\r\\n]*)', 'i')) || [])[1] || '').trim();
    if (!/<OFX>/i.test(txt)) throw new Error('não é um arquivo OFX');
    if ((txt.match(/<(STMTRS|CCSTMTRS)>/gi) || []).length > 1) throw new Error('o arquivo tem mais de uma conta; exporte uma conta por vez');
    if (/<CCSTMTRS>/i.test(txt)) throw new Error('é uma fatura de cartão, não um extrato de conta');
    const banco = parseInt(tag(txt, 'BANKID'), 10), numero = tag(txt, 'ACCTID').replace(/\D/g, '');
    const conta = { id: hash(banco + '|' + numero), nome: `${BANCOS[banco] || 'Banco ' + (banco || '?')} final ${numero.slice(-4) || '?'}` };
    const vezes = {};
    const trans = txt.split(/<STMTTRN>/i).slice(1).map(b => {
      const d = tag(b, 'DTPOSTED'), memo = [tag(b, 'NAME'), tag(b, 'MEMO')].filter(Boolean).join(' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ');
      const valor = cent(DRE.num(tag(b, 'TRNAMT'))), data = `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}`;
      if (!/^\d{4}-\d{2}-\d{2}$/.test(data)) throw new Error('lançamento sem data válida');
      const doc = (tag(b, 'CHECKNUM') || tag(b, 'FITID')).replace(/^0+/, '');
      // FITID não serve de chave: o Bradesco repete a mesma sequência em todo arquivo.
      const base = [conta.id, data, valor, doc, norm(memo)].join('|');
      vezes[base] = (vezes[base] || 0) + 1;
      return { id: hash(base + '|' + vezes[base]), conta: conta.nome, data, valor, doc, memo };
    });
    if (!trans.length) throw new Error('nenhum lançamento no arquivo');
    return { conta, trans };
  }

  // ── Leitura dos PDFs (texto já em linhas) ──
  // Comprovante de boleto do Bradesco: diz quem recebeu, o que o extrato não diz.
  function parseComprovante(linhas) {
    const txt = linhas.join('\n');
    if (!/Comprovante de Transa/i.test(txt)) return null;
    const campo = re => { const m = txt.match(re); const v = m ? m[1].trim() : ''; return /^n[ãa]o informado$/i.test(v) ? '' : v; };
    const razoes = [...txt.matchAll(/Raz[ãa]o Social[ \t]+([^\n]+)/gi)].map(m => m[1].trim()).map(v => (/^n[ãa]o informado$/i.test(v) ? '' : v));
    const valor = cent(DRE.num(campo(/Valor total:?\s*(R\$\s*[\d.,]+)/i))), data = dataISO(campo(/Data de d[ée]bito:?\s*([\d/]+)/i)) || dataISO(campo(/Data da opera[çc][ãa]o:?\s*([\d/]+)/i));
    if (!razoes[0] || !valor || !data) return null;
    // Boleto cedido a fundo (FIDC): o fornecedor de verdade é o beneficiário final.
    const nome = /FIDC|FUNDO DE INVEST|\bINVEST\b/i.test(razoes[0]) && razoes[1] ? razoes[1] : razoes[0];
    return { id: hash(txt), nome, outros: [...razoes, campo(/Nome Fantasia[ \t]+([^\n]+)/i)].filter(Boolean).join(' '), valor, data, vencimento: dataISO(campo(/Data de vencimento:?\s*([\d/]+)/i)) };
  }
  // Extrato em PDF da Caixa: o OFX não traz nomes; aqui eles vêm junto do número do documento.
  function parseCaixaPDF(linhas) {
    if (!/Extrato no per[íi]odo/i.test(linhas.join('\n'))) return null;
    const RE_DOC = /[\d*]{2,3}\.[\d*]{3}\.[\d*]{3}[/-][\d*/-]+/;
    const nomeDe = l => { const m = l && l.match(RE_DOC); return m ? l.slice(0, m.index).replace(/^[\s\d/:]+(?=\s)/, '').replace(/^\s*\d{6}\s+/, '').trim() : ''; };
    const out = [];
    linhas.forEach((l, i) => {
      const m = l.match(/(?:^|\s)(\d{6})(?:\s|$)/), v = l.match(/(-?)\s*R\$\s*([\d.]+,\d{2})/);
      if (!m || !v || +m[1] === 0) return;
      const nome = nomeDe(l) || nomeDe(linhas[i + 1]) || nomeDe(linhas[i - 1]);
      if (nome) out.push({ doc: String(+m[1]), valor: cent(DRE.num(v[2])) * (v[1] ? -1 : 1), nome });
    });
    return out;
  }

  // Junta os pedaços de texto do pdf.js em linhas, de cima para baixo e da esquerda para a direita.
  function linhasDePDF(items) {
    const L = [];
    items.filter(t => t.str && t.str.trim()).forEach(t => {
      const x = t.transform[4], y = t.transform[5]; let l = L.find(l => Math.abs(l.y - y) < 2.5);
      if (!l) L.push(l = { y, p: [] }); l.p.push({ x, s: t.str });
    });
    return L.sort((a, b) => b.y - a.y).map(l => l.p.sort((a, b) => a.x - b.x).map(p => p.s).join(' ').replace(/\s+/g, ' ').trim());
  }

  const RE_SEM_NOME = /PAG COBRANCA NET EMPRESA$|^PAG BOLETO$|^(DEB|CRED?) PIX CH/;
  // Completa os nomes que faltam. Cada comprovante serve para um lançamento só.
  // x = {data, valor (negativo = saída), doc, memo, nome}
  function completaNomes(itens, comprovantes, caixa) {
    let n = 0;
    itens.filter(x => !x.nome).forEach(x => {
      const c = (caixa || []).find(c => !c.usado && c.doc === x.doc && igual(c.valor, x.valor));
      if (c) { c.usado = true; x.nome = c.nome; n++; }
    });
    const faltam = itens.filter(x => !x.nome && x.valor < 0 && RE_SEM_NOME.test(norm(x.memo)));
    for (const folga of [0, 1, 4]) faltam.forEach(x => {
      if (x.nome) return;
      const c = (comprovantes || []).find(c => !c.usado && igual(c.valor, -x.valor) && dias(c.data, x.data) <= folga);
      if (c) { c.usado = true; x.nome = c.nome; x.outros = c.outros; x.vencimento = c.vencimento; n++; }
    });
    return n;
  }
  // Nome de quem recebeu, sem CPF/CNPJ, data nem o histórico do banco.
  function nomeLimpo(x) {
    if (x.nome) return x.nome;
    if (RE_SEM_NOME.test(norm(x.memo))) return '';
    return x.memo.replace(/^.*\bDES:\s*/i, '').replace(/^(BOLETO PAGO|PIX ENVIADO|PAGAMENTOS|PIX QR CODE \w+)\s+/i, '')
      .replace(/[\d*]{2,3}\.[\d*]{3}\.[\d*]{3}[/-][\d*/-]+/g, '').replace(/\d{2}\/\d{2}(\/\d{4})?\s*$/, '').replace(/\d{6,}/g, '').replace(/\s+/g, ' ').trim();
  }
  // Chave para lembrar a escolha. 20 letras porque o Bradesco corta o nome.
  const chaveNome = x => (/PIX|BOLETO/.test(norm(x.memo)) || x.nome ? norm(nomeLimpo(x)).slice(0, 20).trim() : '');

  // ── Regras gerais (sem nome de pessoa ou fornecedor) ──
  // d = destino (lista do DRE, 'ignorar', 'devolucoes', 'folha'); fila = sempre pergunta, com sugestão
  const GERAIS = [
    [/\bAPLIC|INVEST FACIL|RESGATE/, { d: 'ignorar', l: 'Aplicação automática' }],
    [/SANTA HELENA/, { d: 'caixa_pessoal', l: 'Plano de saúde da família (gasto pessoal) — Santa Helena', p: 'Família' }],
    [/CARTOES CAIXA VISA PJ|CAIXA CARTOES ELO/, { d: 'cartao_faturas', l: 'Fatura do cartão da empresa', cartao: true, fila: 'O DRE usa o total da fatura que vence no mês. Se parte dela foi paga antes, corrija o valor em "Faturas de cartão".' }],
    [/SIMPLES NACIONAL|\bDAS\b/, { d: 'parcelamentos', l: 'Parcelamentos Simples Nacional (REFIS)', fila: 'Parcela do REFIS ou guia do mês? A guia do mês entra pelo quadro "Impostos em aberto": nesse caso escolha "Não entra no DRE".' }],
    [/VINDI|YAPAY/, { d: '', l: 'Vindi', fila: 'Taxa ou compra? As taxas de venda já vêm do relatório da Vindi.' }],
    [/CIELO/, { d: 'taxa_cartao', l: 'Cielo — débito em conta', x: { cobranca_a_parte: true } }],
    [/REDECARD/, { d: 'taxa_cartao', l: 'Rede — mensalidade, boleto Redecard', x: { cobranca_a_parte: true } }],
    [/CPFL/, { d: 'utilidades', l: 'Energia Elétrica — CPFL' }],
    [/SABESP/, { d: 'utilidades', l: 'Água e Esgoto — Sabesp' }],
    [/TELEFONICA|\bVIVO\b/, { d: 'utilidades', l: 'Internet / Telefone — Vivo' }],
    [/CORREIOS/, { d: 'frete_pago', l: 'Correios — envios' }],
    [/FGTS|CEF MATRIZ/, { d: 'encargos', l: 'FGTS' }],
    [/DARF/, { d: 'encargos', l: 'INSS / DARF' }],
    [/ODONTOPREV/, { d: 'encargos', l: 'Plano Odontológico — Odontoprev' }],
    [/VIDA E PREVIDENCIA/, { d: 'encargos', l: 'Seguro de vida — Bradesco Vida e Previdência' }],
    [/SINDICATO/, { d: 'encargos', l: 'Sindicato — contribuição assistencial' }],
    [/PREF MUN|P M GUARUJA/, { d: 'ocupacao', l: 'Alvará / taxas municipais' }],
    [/CONSORCIO|BRADESCO ADMIN/, { d: 'consorcios', l: 'Consórcios' }],
    [/DEB PREST/, { d: 'emprestimos', l: 'Empréstimos — parcelas (Caixa)' }],
    [/CX CAP|CAPITALIZACAO/, { d: 'caixa_outros', l: 'Título de capitalização' }],
    [/PEDAGIO|FIX PAY/, { d: 'veiculo', l: 'Pedágio / deslocamentos' }],
    [/ENCARGOS|\bIOF\b|\bJUROS\b/, { d: 'juros_tarifas', l: 'Juros e encargos (limite / conta garantida)' }],
    [/TARIFA/, { d: 'juros_tarifas', l: 'Tarifas bancárias' }],
    [/ANUIDADE/, { d: 'juros_tarifas', l: 'Anuidade cartão' }],
  ];

  // regras do banco: [{k, d, l, p, t, v, fila}] — k = texto contido; v = valor exato (opcional)
  function regraDe(x, regras) {
    const txt = ' ' + norm([x.memo, x.nome, x.outros].filter(Boolean).join(' ')) + ' ';
    const cabe = (regras || []).filter(r => r.k && txt.includes(' ' + r.k) && (r.v == null || igual(r.v, -x.valor)));
    cabe.sort((a, b) => (b.v != null) - (a.v != null) || b.k.length - a.k.length);
    if (cabe[0]) return cabe[0];
    const g = GERAIS.find(([re]) => re.test(txt));
    return g ? g[1] : null;
  }

  // Decide o destino de uma saída. Devolve {d, l, p, t, c, x, fila}: com fila, espera confirmação.
  function classifica(x, regras, mes) {
    const r = regraDe(x, regras), nome = nomeLimpo(x);
    if (!r) return { d: '', l: nome || 'Boleto sem nome', novo: !!nome, fila: nome ? 'Ainda não conheço este favorecido.' : 'O extrato não diz quem recebeu. Importe o comprovante em PDF.' };
    const c = { d: r.d, l: r.l || nome, p: r.p, t: r.t, x: r.x, fila: r.fila };
    if (r.cartao) {
      const venc = x.vencimento ? ` — venc. ${x.vencimento.slice(8)}/${x.vencimento.slice(5, 7)}` : '';
      c.l += venc;
      if (x.vencimento && x.vencimento.slice(0, 7) > mes) { c.d = 'cartao_antecipado'; c.fila = undefined; }
    }
    if (r.d === 'folha') {
      if (+x.data.slice(8) <= DIA_SALARIO_ATE) return { d: 'ignorar', l: `${r.l} — salário ou VT, já está na folha`, folha: true };
      return { d: 'folha', c: '', l: r.l, fila: 'Colaborador: comissão, 13º/férias ou adiantamento de salário?' };
    }
    return c;
  }

  // Débito devolvido ou estornado: os dois lados se anulam.
  function anulaEstornos(trans) {
    trans.filter(c => c.valor > 0 && /ESTORNO|\bDEV\b|DEVOL/.test(norm(c.memo))).forEach(c => {
      const d = trans.filter(d => !d.estornado && igual(d.valor, -c.valor) && d.data <= c.data && dias(d.data, c.data) <= 5).sort((a, b) => (a.data < b.data ? 1 : -1))[0];
      if (d) d.estornado = true;
    });
  }

  // Monta a prévia: nada é gravado. extratos = saídas de parseOFX.
  // Pode ser chamada de novo com mais arquivos: as marcas de uso são refeitas a cada vez.
  function previa(m, mes, extratos, comprovantes, caixa, regras) {
    const ja = new Set((m.extrato_mov || []).map(x => x.id)), vistos = new Set(), itens = [], contas = [];
    let repetidos = 0, foraDoMes = 0;
    extratos.forEach(e => {
      const ts = e.trans.map(t => ({ ...t })); anulaEstornos(ts);
      const c = { nome: e.conta.nome, saidas: 0, total: 0, entradas: 0 };
      ts.forEach(t => {
        if (t.data.slice(0, 7) !== mes) { foraDoMes++; return; }
        if (t.valor >= 0) { c.entradas++; return; }
        if (ja.has(t.id) || vistos.has(t.id)) { repetidos++; return; }
        vistos.add(t.id); c.saidas++; c.total = cent(c.total - t.valor); itens.push(t);
      });
      contas.push(c);
    });
    [...(comprovantes || []), ...(caixa || [])].forEach(c => { c.usado = false; });
    const nomes = completaNomes(itens, comprovantes, caixa);
    const movs = itens.map(x => {
      const c = x.estornado ? { d: 'ignorar', l: 'Estornado ou devolvido no mesmo extrato' } : classifica(x, regras, mes);
      return { id: x.id, cta: x.conta, dt: x.data, v: cent(-x.valor), doc: x.doc, memo: semDocs(x.memo), nome: nomeLimpo(x), k: chaveNome(x), ...limpa(c) };
    });
    // Lançamento manual ou copiado do mês anterior que parece ser o mesmo gasto.
    const conflitos = [];
    movs.filter(x => !x.fila && DRE.LISTAS[x.d]).forEach(x => (m[x.d] || []).forEach((it, i) => {
      if (/^(extrato|cartao|cartao_pessoal)$/.test(it.origem || '') || !(+it.value) || conflitos.some(c => c.d === x.d && c.i === i)) return;
      const pal = norm(x.l).split(' ').filter(w => w.length > 4), lab = norm(it.label).split(' ');
      if (igual(+it.value, x.v) || pal.some(w => lab.includes(w))) conflitos.push({ d: x.d, i, label: it.label, value: +it.value, trocar: !!it.copiado });
    }));
    return { mes, contas, movs, repetidos, foraDoMes, nomes, conflitos, comprovantes: (comprovantes || []).length, sobraram: (comprovantes || []).filter(c => !c.usado).length };
  }
  const semDocs = s => s.replace(/[\d*]{2,3}\.[\d*]{3}\.[\d*]{3}[/-][\d*/-]+/g, '').replace(/\d{8,}/g, '').replace(/\s+/g, ' ').trim();
  const limpa = o => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== ''));

  // ── Lançamento no mês ──
  // Soma (sinal 1) ou tira (sinal -1) um movimento do DRE. Devolve erro ou null.
  function aplica(m, mv, sinal) {
    const v = mv.v * sinal;
    if (mv.d === 'ignorar') return null;
    if (mv.d === 'devolucoes') { m.devolucoes = cent((+m.devolucoes || 0) + v); return null; }
    if (mv.d === 'folha') {
      const e = (m.folha || []).find(e => e.name === mv.l);
      if (!e || !['comissao', 'ferias'].includes(mv.c)) return 'Colaborador não encontrado na folha';
      e[mv.c] = Math.max(0, cent((+e[mv.c] || 0) + v)); return null;
    }
    if (!DRE.LISTAS[mv.d]) return 'Destino inválido';
    const L = m[mv.d] = m[mv.d] || [], chave = [mv.l, mv.p || ''].join('|');
    const rot = n => mv.l + (n > 1 ? ` — ${n} pgtos` : '');
    let it = L.find(x => x.origem === 'extrato' && x.ext === chave);
    if (!it) { if (sinal < 0) return null; it = { label: rot(1), value: 0, origem: 'extrato', ext: chave, n: 0, ...limpa({ pessoa: mv.p, titular: mv.t }), ...(mv.x || {}) }; L.push(it); }
    const auto = it.n === 0 || it.label === rot(it.n);
    it.n += sinal; it.value = cent((+it.value || 0) + v);
    if (auto) it.label = rot(it.n);
    if (it.n <= 0) L.splice(L.indexOf(it), 1);
    return null;
  }
  const paraFila = mv => ({ label: `${mv.dt.slice(8)}/${mv.dt.slice(5, 7)} · ${mv.nome || (RE_SEM_NOME.test(norm(mv.memo)) ? 'Boleto sem nome' : mv.memo)} · ${mv.cta}`, value: mv.v, origem: 'extrato', mov: mv });

  function lancar(m, pv, trocar) {
    const fora = {};
    (pv.conflitos || []).forEach((c, i) => { if (trocar && trocar[i]) (fora[c.d] = fora[c.d] || new Set()).add(m[c.d][c.i]); });
    Object.keys(fora).forEach(d => { m[d] = m[d].filter(x => !fora[d].has(x)); });
    m.extrato_mov = m.extrato_mov || []; m.a_confirmar = m.a_confirmar || [];
    pv.movs.forEach(mv => {
      if (mv.fila) { m.extrato_mov.push({ id: mv.id, cta: mv.cta, dt: mv.dt, v: mv.v, d: 'fila' }); m.a_confirmar.push(paraFila(mv)); return; }
      if (!aplica(m, mv, 1)) m.extrato_mov.push(registro(mv));
    });
  }
  const registro = mv => limpa({ id: mv.id, cta: mv.cta, dt: mv.dt, v: mv.v, d: mv.d, l: mv.l, p: mv.p, t: mv.t, c: mv.c, x: mv.x });

  // Classifica um item da fila. esc = {d, l, p, c}. Devolve erro ou null.
  function classificarFila(m, id, esc) {
    const i = (m.a_confirmar || []).findIndex(x => x.mov && x.mov.id === id); if (i < 0) return 'Lançamento não encontrado';
    const orig = m.a_confirmar[i].mov, mv = { ...orig, fila: undefined, novo: undefined, p: undefined, t: undefined, x: undefined, c: undefined, ...esc };
    const err = aplica(m, mv, 1); if (err) return err;
    m.a_confirmar.splice(i, 1);
    m.extrato_mov = (m.extrato_mov || []).filter(x => x.id !== id).concat(registro(mv));
    return null;
  }
  // Comprovante que chegou depois: completa os nomes da fila e lança o que virou conhecido.
  function reprocessaFila(m, mes, comprovantes, caixa, regras) {
    const fila = (m.a_confirmar || []).filter(x => x.mov);
    const xs = fila.map(x => ({ item: x, data: x.mov.dt, valor: -x.mov.v, doc: x.mov.doc || '', memo: x.mov.memo, nome: x.mov.nome || '', outros: x.mov.outros }));
    const nomes = completaNomes(xs, comprovantes, caixa); let lancados = 0;
    xs.forEach(x => {
      const c = classifica(x, regras, mes), nome = nomeLimpo(x), mv = x.item.mov;
      if (!c.fila) { if (!classificarFila(m, mv.id, limpa(c))) lancados++; return; }
      if (nome && nome !== mv.nome) Object.assign(x.item, paraFila({ ...mv, nome, k: chaveNome(x), novo: undefined, ...limpa(c) }));
    });
    return { nomes, lancados };
  }
  // Tira do mês tudo o que veio dos extratos de uma conta. Não mexe no que foi lançado à mão.
  function desfazer(m, cta) {
    const sai = (m.extrato_mov || []).filter(x => x.cta === cta);
    sai.filter(x => x.d !== 'fila').forEach(x => aplica(m, x, -1));
    m.a_confirmar = (m.a_confirmar || []).filter(x => !(x.mov && x.mov.cta === cta));
    m.extrato_mov = m.extrato_mov.filter(x => x.cta !== cta);
    return sai.length;
  }
  function resumo(m) {
    const o = {};
    (m.extrato_mov || []).forEach(x => { const c = o[x.cta] = o[x.cta] || { n: 0, total: 0, lancado: 0, ignorado: 0, fila: 0, nFila: 0, ate: '' }; c.n++; c.total = cent(c.total + x.v); const k = x.d === 'fila' ? 'fila' : x.d === 'ignorar' ? 'ignorado' : 'lancado'; c[k] = cent(c[k] + x.v); if (k === 'fila') c.nFila++; if (x.dt > c.ate) c.ate = x.dt; });
    return o;
  }

  const api = { DESDE, GERAIS, norm, decodifica, parseOFX, parseComprovante, parseCaixaPDF, linhasDePDF, nomeLimpo, chaveNome, classifica, previa, lancar, classificarFila, reprocessaFila, desfazer, resumo };
  root.EXT = api;
  if (typeof module !== 'undefined') module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
