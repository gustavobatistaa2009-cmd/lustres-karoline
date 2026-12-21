// Teste de regressão do motor do DRE.
//   node test/regressao.js                 -> roda o caso sintético (test/fixture-sintetica.json)
//   node test/regressao.js caminho.json    -> roda um caso real guardado FORA do repositório (o repo é público)
// Formato do caso: { receita, config, custos, esperado: { campo: valor } }
const fs = require('fs'), path = require('path');
const DRE = require('../dre.js');

const file = process.argv[2] || path.join(__dirname, 'fixture-sintetica.json');
const caso = JSON.parse(fs.readFileSync(file, 'utf8'));
const r = DRE.calcV1(caso.custos, caso.receita, caso.config);
let falhas = 0;
for (const [campo, esperado] of Object.entries(caso.esperado)) {
  const obtido = campo.split('.').reduce((o, k) => o && o[k], r);
  const ok = Math.abs(obtido - esperado) < 0.005;
  if (!ok) falhas++;
  console.log(`${ok ? 'OK  ' : 'FALHA'} ${campo.padEnd(22)} esperado ${esperado.toFixed(2).padStart(12)}  obtido ${(+obtido).toFixed(2).padStart(12)}`);
}
console.log(falhas ? `\n${falhas} falha(s)` : '\nTudo certo');
process.exit(falhas ? 1 : 0);
