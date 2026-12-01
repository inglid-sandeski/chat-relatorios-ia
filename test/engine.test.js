// Testes do motor de dados (public/engine.js), executado em um contexto isolado do Node.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const code = readFileSync(new URL('../public/engine.js', import.meta.url), 'utf8');
const sandbox = { module: { exports: {} } };
vm.runInNewContext(code, sandbox);
const E = sandbox.module.exports;

test('parseNum entende formatos brasileiros e americanos', () => {
  assert.equal(E.parseNum('R$ 1.234,56'), 1234.56);
  assert.equal(E.parseNum('1,5'), 1.5);
  assert.equal(E.parseNum('1,234.5'), 1234.5);
  assert.ok(Number.isNaN(E.parseNum('abc')));
});

test('parseDate aceita aaaa-mm-dd e dd/mm/aaaa', () => {
  assert.equal(E.parseDate('2026-03-15'), Date.UTC(2026, 2, 15));
  assert.equal(E.parseDate('15/03/2026'), Date.UTC(2026, 2, 15));
  assert.ok(Number.isNaN(E.parseDate('32/13/2026')));
});

test('parseDelimited detecta ponto e vírgula e aspas', () => {
  const rows = E.parseDelimited('nome;valor\n"Silva; Ana";10\nBruno;20');
  assert.deepEqual(JSON.parse(JSON.stringify(rows)), [['nome', 'valor'], ['Silva; Ana', '10'], ['Bruno', '20']]);
});

test('buildTable infere tipos de coluna', () => {
  const t = E.buildTable('t', [['data', 'cidade', 'valor', 'cep'], ['2026-01-01', 'Sinop', '10,5', '01234'], ['2026-01-02', 'Sorriso', '20', '04567']]);
  assert.deepEqual(JSON.parse(JSON.stringify(t.cols.map(c => c.type))), ['date', 'text', 'number', 'text']);
});

function loadSales() {
  E.tables.length = 0;
  E.tables.push(E.buildTable('vendas', [
    ['data', 'regiao', 'receita'],
    ['2026-01-05', 'Sul', '100'], ['2026-01-20', 'Norte', '50'],
    ['2026-02-03', 'Sul', '200'], ['2026-02-10', 'Sul', '30']
  ]));
}

test('runAgg soma por grupo e ordena', () => {
  loadSales();
  const r = E.runAgg({ tabela: 'vendas', agrupar_por: ['regiao'], metricas: [{ coluna: 'receita', funcao: 'soma', apelido: 'total' }] });
  assert.equal(r.linhas_filtradas, 4);
  assert.deepEqual(JSON.parse(JSON.stringify(r.resultado)), [{ regiao: 'Sul', total: 330 }, { regiao: 'Norte', total: 50 }]);
  assert.equal(r.totais.total, 380);
});

test('runAgg agrupa datas por mês e aplica filtros', () => {
  loadSales();
  const r = E.runAgg({ tabela: 'vendas', agrupar_por: ['data:mes'], metricas: [{ coluna: 'receita', funcao: 'soma' }], filtros: [{ coluna: 'regiao', op: '=', valor: 'sul' }] });
  assert.deepEqual(JSON.parse(JSON.stringify(r.resultado)), [{ data_mes: '2026-01', soma_receita: 100 }, { data_mes: '2026-02', soma_receita: 230 }]);
});

test('filtro "em" aceita lista em valores ou texto com vírgulas', () => {
  loadSales();
  const a = E.runAgg({ tabela: 'vendas', filtros: [{ coluna: 'regiao', op: 'em', valores: ['Norte'] }] });
  const b = E.runAgg({ tabela: 'vendas', filtros: [{ coluna: 'regiao', op: 'em', valor: 'Norte, Sul' }] });
  assert.equal(a.linhas_filtradas, 1);
  assert.equal(b.linhas_filtradas, 4);
});

test('erros claros para coluna ou tabela inexistente', () => {
  loadSales();
  assert.throws(() => E.runAgg({ tabela: 'vendas', agrupar_por: ['cidade'] }), /Coluna "cidade" não existe/);
  assert.throws(() => E.runAgg({ tabela: 'clientes' }), /Tabela "clientes" não existe/);
});

test('dados de exemplo são gerados de forma determinística', () => {
  const [v1] = E.exampleTables();
  const [v2] = E.exampleTables();
  assert.equal(v1.rows.length, v2.rows.length);
  assert.ok(v1.rows.length > 600);
});
