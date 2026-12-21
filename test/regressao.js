// Teste de regressão do motor do DRE.
//   node test/regressao.js               -> caso sintético (test/fixture-sintetica.json)
//   node test/regressao.js caso.json     -> caso real guardado FORA do repositório (o repo é público)
// Formato: { receita, config, custos (estrutura v1), esperado_v1: {...}, esperado_v2: {...} }
// O v2 é calculado a partir da conversão do v1 (fromV1) e confere também que nenhum lançamento se perdeu.
const fs = require('fs'), path = require('path');
const DRE = require('../dre.js');

const file = process.argv[2] || path.join(__dirname, 'fixture-sintetica.json');
const caso = JSON.parse(fs.readFileSync(file, 'utf8'));
let falhas = 0;
function confere(nome, r, esperado) {
  console.log(`\n${nome}`);
  for (const [campo, e] of Object.entries(esperado || {})) {
    const o = campo.split('.').reduce((x, k) => x && x[k], r);
    const ok = Math.abs(o - e) < 0.005;
    if (!ok) falhas++;
    console.log(`${ok ? 'OK   ' : 'FALHA'} ${campo.padEnd(20)} esperado ${e.toFixed(2).padStart(12)}  obtido ${(+o).toFixed(2).padStart(12)}`);
  }
}
confere('Estrutura antiga (v1)', DRE.calcV1(caso.custos, caso.receita, caso.config), caso.esperado_v1);
const v2 = DRE.fromV1(caso.custos);
const somaListas = o => Object.entries(o).filter(([k, v]) => Array.isArray(v) && k !== 'folha').reduce((s, [, v]) => s + DRE.sumItems(v), 0);
confere('Conversão v1 → v2 (nada se perde)', { diferenca: somaListas(v2) - somaListas(caso.custos) }, { diferenca: 0 });
confere('Estrutura nova (v2, 3 blocos)', DRE.calcV2(v2, caso.receita, caso.config), caso.esperado_v2);
console.log(falhas ? `\n${falhas} falha(s)` : '\nTudo certo');
process.exit(falhas ? 1 : 0);
