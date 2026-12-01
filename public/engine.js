/*
 * Motor de dados do Chat de Relatórios.
 * Lê planilhas (CSV/TSV/matriz do Excel), infere o tipo de cada coluna e executa as
 * consultas que a IA pede (agregar e amostra_linhas). Tudo roda no navegador:
 * as planilhas nunca são enviadas inteiras para a IA.
 * O arquivo também funciona no Node.js (module.exports), o que permite testá-lo.
 */
const MAX_ROWS = 100000;
const tables = [];
const r2 = x => Math.round(x * 100) / 100;
const nf = (v, d = 2) => Number(v).toLocaleString('pt-BR', { maximumFractionDigits: d });
const isoDate = ms => new Date(ms).toISOString().slice(0, 10);
const brDate = ms => { const d = new Date(ms); return String(d.getUTCDate()).padStart(2, '0') + '/' + String(d.getUTCMonth() + 1).padStart(2, '0') + '/' + d.getUTCFullYear(); };

/* ---------- leitura e tipos ---------- */
function parseNum(s) {
  s = String(s).trim().replace(/^R\$\s*/, '').replace(/\s/g, '');
  if (!s) return NaN;
  if (/^-?\d+$/.test(s)) return +s;
  if (/^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(s)) return +s.replace(/\./g, '').replace(',', '.');
  if (/^-?\d+,\d+$/.test(s)) return +s.replace(',', '.');
  if (/^-?\d+\.\d+$/.test(s)) return +s;
  if (/^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(s)) return +s.replace(/,/g, '');
  return NaN;
}
function parseDate(s) {
  s = String(s).trim();
  let m = /^(\d{4})-(\d{2})-(\d{2})(?:[T\s].*)?$/.exec(s), y, mo, d;
  if (m) { y = +m[1]; mo = +m[2]; d = +m[3]; }
  else if ((m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s.*)?$/.exec(s))) { d = +m[1]; mo = +m[2]; y = +m[3]; }
  else return NaN;
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return NaN;
  return Date.UTC(y, mo - 1, d);
}
function parseDelimited(text) {
  text = text.replace(/^﻿/, '');
  const head = text.slice(0, 4000).split(/\r?\n/)[0] || '';
  let delim = ',', best = -1;
  for (const d of [';', '\t', ',']) {
    let c = 0, q = false;
    for (const ch of head) { if (ch === '"') q = !q; else if (!q && ch === d) c++; }
    if (c > best) { best = c; delim = d; }
  }
  const rows = []; let row = [], cur = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) { if (ch === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += ch; }
    else if (ch === '"') q = true;
    else if (ch === delim) { row.push(cur); cur = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(cur); cur = ''; rows.push(row); row = []; }
    else cur += ch;
  }
  if (cur !== '' || row.length) { row.push(cur); rows.push(row); }
  return rows;
}
function inferCol(vals) {
  const nn = vals.filter(v => v !== '');
  if (!nn.length) return 'text';
  const lim = Math.min(nn.length, 2000);
  let nd = 0, nnum = 0, lead0 = false;
  for (let i = 0; i < lim; i++) {
    const v = nn[i];
    if (!isNaN(parseDate(v))) nd++;
    if (!isNaN(parseNum(v))) { nnum++; if (/^0\d/.test(v.trim())) lead0 = true; }
  }
  if (nd / lim >= 0.9) return 'date';
  if (nnum / lim >= 0.9 && !lead0) return 'number';
  return 'text';
}
function buildTable(name, matrix, example) {
  matrix = matrix.filter(r => r.some(c => String(c == null ? '' : c).trim() !== ''));
  if (matrix.length < 2) throw new Error('A planilha precisa de um cabeçalho e ao menos uma linha.');
  let width = 0;
  for (let i = 0; i < Math.min(matrix.length, 500); i++) width = Math.max(width, matrix[i].length);
  let headers = [];
  for (let i = 0; i < width; i++) headers.push(String(matrix[0][i] == null ? '' : matrix[0][i]).trim() || 'coluna_' + (i + 1));
  const seen = {};
  headers = headers.map(h => { let k = h, n = 2; while (seen[k.toLowerCase()]) k = h + '_' + n++; seen[k.toLowerCase()] = 1; return k; });
  let body = matrix.slice(1), truncated = false;
  if (body.length > MAX_ROWS) { body = body.slice(0, MAX_ROWS); truncated = true; }
  const raw = body.map(r => headers.map((_, i) => String(r[i] == null ? '' : r[i]).trim()));
  const cols = headers.map((h, ci) => ({ name: h, type: inferCol(raw.map(r => r[ci])) }));
  const rows = raw.map(r => r.map((v, ci) => {
    if (v === '') return null;
    const t = cols[ci].type;
    if (t === 'number') { const n = parseNum(v); return isNaN(n) ? null : n; }
    if (t === 'date') { const d = parseDate(v); return isNaN(d) ? null : d; }
    return v;
  }));
  return { name, cols, rows, example: !!example, truncated };
}

function colProfile(t, ci) {
  const c = t.cols[ci], vals = t.rows.map(r => r[ci]);
  const nonnull = vals.filter(v => v !== null);
  const out = { nulos: vals.length - nonnull.length };
  if (c.type === 'number') {
    let s = 0, mn = Infinity, mx = -Infinity;
    for (const v of nonnull) { s += v; if (v < mn) mn = v; if (v > mx) mx = v; }
    if (nonnull.length) { out.soma = r2(s); out.media = r2(s / nonnull.length); out.min = mn; out.max = mx; }
  } else if (c.type === 'date') {
    let mn = Infinity, mx = -Infinity;
    for (const v of nonnull) { if (v < mn) mn = v; if (v > mx) mx = v; }
    if (nonnull.length) { out.de = isoDate(mn); out.ate = isoDate(mx); }
  } else {
    const m = new Map();
    for (const v of nonnull) m.set(v, (m.get(v) || 0) + 1);
    out.distintos = m.size;
    const ord = [...m].sort((a, b) => b[1] - a[1]);
    if (m.size <= 15) out.valores = ord.map(([k, n]) => k + ' (' + n + ')');
    else out.mais_frequentes = ord.slice(0, 8).map(([k, n]) => k + ' (' + n + ')');
  }
  return out;
}

/* ---------- consultas (ferramentas da IA) ---------- */
const colErr = (t, n) => new Error('Coluna "' + n + '" não existe em "' + t.name + '". Colunas: ' + t.cols.map(c => c.name).join(', '));
function findTable(n) {
  const k = String(n || '').toLowerCase().trim();
  const t = tables.find(x => x.name.toLowerCase() === k) || (tables.length === 1 && !k ? tables[0] : null);
  if (!t) throw new Error('Tabela "' + (n || '') + '" não existe. Tabelas: ' + tables.map(x => x.name).join(', '));
  return t;
}
function findCol(t, n) { const k = String(n || '').toLowerCase().trim(); return t.cols.findIndex(c => c.name.toLowerCase() === k); }

function makeFilter(t, f) {
  const ci = findCol(t, f.coluna);
  if (ci < 0) throw colErr(t, f.coluna);
  const type = t.cols[ci].type, op = String(f.op || '=').toLowerCase();
  const conv = v => type === 'number' ? parseNum(v) : type === 'date' ? parseDate(v) : String(v).toLowerCase();
  if (op === 'em') {
    // aceita lista em "valores", lista em "valor" ou texto separado por vírgulas em "valor"
    const list = Array.isArray(f.valores) && f.valores.length ? f.valores
      : Array.isArray(f.valor) ? f.valor
      : String(f.valor == null ? '' : f.valor).split(',').map(s => s.trim()).filter(Boolean);
    const set = new Set(list.map(conv));
    return row => { let v = row[ci]; if (v === null) return false; if (type === 'text') v = v.toLowerCase(); return set.has(v); };
  }
  const a = conv(f.valor), b = f.valor2 != null && f.valor2 !== '' ? conv(f.valor2) : null;
  if (type !== 'text' && isNaN(a)) throw new Error('Valor inválido para ' + f.coluna + ': ' + f.valor);
  if (op === 'entre' && (b === null || (type !== 'text' && isNaN(b)))) throw new Error('O filtro "entre" precisa de valor e valor2.');
  return row => {
    let v = row[ci]; if (v === null) return false;
    if (type === 'text') v = v.toLowerCase();
    switch (op) {
      case '=': case '==': return v === a;
      case '!=': return v !== a;
      case '>': return v > a;
      case '>=': return v >= a;
      case '<': return v < a;
      case '<=': return v <= a;
      case 'contem': return String(v).includes(String(a));
      case 'entre': return v >= a && v <= b;
      default: throw new Error('Operador inválido: ' + op + '. Use =, !=, >, >=, <, <=, contem, entre ou em.');
    }
  };
}
function groupSpec(t, g) {
  const parts = String(g).split(':'), ci = findCol(t, parts[0]);
  if (ci < 0) throw colErr(t, parts[0]);
  if (t.cols[ci].type === 'date') {
    const gr = (parts[1] || 'mes').toLowerCase();
    return { label: parts[0] + (parts[1] ? '_' + gr : '_mes'), ci, fn: v => {
      const d = new Date(v), y = d.getUTCFullYear(), m = d.getUTCMonth() + 1;
      return gr === 'ano' ? String(y) : gr === 'trimestre' ? y + '-T' + Math.ceil(m / 3) : gr === 'dia' ? isoDate(v) : y + '-' + String(m).padStart(2, '0');
    }, isDate: true };
  }
  return { label: parts[0], ci, fn: v => String(v), isDate: false };
}
function newAcc(ms) { return ms.map(() => ({ s: 0, c: 0, mn: Infinity, mx: -Infinity, set: new Set() })); }
function feed(acc, ms, row) {
  ms.forEach((m, i) => {
    const a = acc[i];
    if (m.ci < 0) { a.c++; return; }
    const v = row[m.ci]; if (v === null) return;
    a.c++;
    if (m.fn === 'distintos') a.set.add(v);
    else if (typeof v === 'number') { a.s += v; if (v < a.mn) a.mn = v; if (v > a.mx) a.mx = v; }
  });
}
function accVal(m, a) {
  switch (m.fn) {
    case 'soma': return r2(a.s);
    case 'media': return a.c ? r2(a.s / a.c) : null;
    case 'min': return a.c ? (m.isDate ? isoDate(a.mn) : r2(a.mn)) : null;
    case 'max': return a.c ? (m.isDate ? isoDate(a.mx) : r2(a.mx)) : null;
    case 'distintos': return a.set.size;
    default: return a.c;
  }
}
function runAgg(q) {
  const t = findTable(q.tabela);
  const filters = (q.filtros || []).map(f => makeFilter(t, f));
  const groups = (q.agrupar_por || []).map(g => groupSpec(t, g));
  const metrics = (q.metricas && q.metricas.length ? q.metricas : [{ funcao: 'contagem' }]).map(m => {
    const fn = String(m.funcao || 'contagem').toLowerCase();
    const ci = m.coluna ? findCol(t, m.coluna) : -1;
    if (m.coluna && ci < 0) throw colErr(t, m.coluna);
    if (!['soma', 'media', 'min', 'max', 'contagem', 'distintos'].includes(fn)) throw new Error('Função inválida: ' + fn + '. Use soma, media, min, max, contagem ou distintos.');
    const type = ci >= 0 ? t.cols[ci].type : null;
    if ((fn === 'soma' || fn === 'media') && type !== 'number') throw new Error('"' + fn + '" exige coluna numérica.');
    if ((fn === 'min' || fn === 'max') && type !== 'number' && type !== 'date') throw new Error('"' + fn + '" exige coluna numérica ou de data.');
    return { fn, ci, alias: m.apelido || (fn + (m.coluna ? '_' + m.coluna : '')), isDate: type === 'date' };
  });
  const map = new Map(), total = newAcc(metrics);
  let n = 0;
  for (const row of t.rows) {
    if (!filters.every(f => f(row))) continue;
    n++;
    const key = groups.map(g => { const v = row[g.ci]; return v === null ? '(vazio)' : g.fn(v); });
    const k = key.join('\u0001');
    let a = map.get(k);
    if (!a) { a = { key, acc: newAcc(metrics) }; map.set(k, a); }
    feed(a.acc, metrics, row); feed(total, metrics, row);
  }
  const totais = {}; metrics.forEach((m, i) => { totais[m.alias] = accVal(m, total[i]); });
  if (!groups.length) return { linhas_filtradas: n, resultado: [totais] };
  let out = [...map.values()].map(a => {
    const o = {}; groups.forEach((g, i) => { o[g.label] = a.key[i]; });
    metrics.forEach((m, i) => { o[m.alias] = accVal(m, a.acc[i]); });
    return o;
  });
  const sortKey = q.ordenar_por && (groups.some(g => g.label === q.ordenar_por) || metrics.some(m => m.alias === q.ordenar_por)) ? q.ordenar_por : null;
  const dir = String(q.direcao || '').toLowerCase();
  if (sortKey) {
    const sgn = dir === 'asc' ? 1 : -1;
    out.sort((a, b) => (a[sortKey] > b[sortKey] ? 1 : a[sortKey] < b[sortKey] ? -1 : 0) * sgn);
  } else if (groups.some(g => g.isDate)) {
    const gl = groups.map(g => g.label);
    out.sort((a, b) => { for (const l of gl) { if (a[l] !== b[l]) return a[l] > b[l] ? 1 : -1; } return 0; });
  } else out.sort((a, b) => (b[metrics[0].alias] || 0) - (a[metrics[0].alias] || 0));
  const lim = Math.min(Math.max(parseInt(q.limite, 10) || 20, 1), 60);
  const res = { linhas_filtradas: n, grupos_total: out.length, resultado: out.slice(0, lim), totais };
  if (out.length > lim) res.aviso = 'Mostrando ' + lim + ' de ' + out.length + ' grupos. Use limite maior (até 60), filtros ou ordenação.';
  return res;
}
function fmtCell(t, ci, v) {
  if (v === null) return '';
  const ty = t.cols[ci].type;
  return ty === 'date' ? isoDate(v) : ty === 'number' ? r2(v) : v;
}
function runSample(q) {
  const t = findTable(q.tabela);
  const filters = (q.filtros || []).map(f => makeFilter(t, f));
  const lim = Math.min(Math.max(parseInt(q.limite, 10) || 8, 1), 15);
  const out = [];
  for (const row of t.rows) {
    if (!filters.every(f => f(row))) continue;
    const o = {}; t.cols.forEach((c, ci) => { o[c.name] = fmtCell(t, ci, row[ci]); });
    out.push(o);
    if (out.length >= lim) break;
  }
  return { linhas: out };
}

/* ---------- dados de exemplo (gerados com semente fixa) ---------- */
function mulberry(a) { return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function exampleTables() {
  const rnd = mulberry(2026), pick = a => a[Math.floor(rnd() * a.length)];
  const regioes = [['Sudeste', .34], ['Sul', .24], ['Nordeste', .2], ['Centro-Oeste', .12], ['Norte', .1]];
  const vend = { 'Sudeste': ['Marina Alves', 'Rafael Costa', 'Júlia Mendes'], 'Sul': ['Bruno Teixeira', 'Camila Rocha'], 'Nordeste': ['Diego Farias', 'Larissa Nunes', 'Paulo Ribeiro'], 'Centro-Oeste': ['Fernanda Lima', 'Tiago Moura'], 'Norte': ['Aline Barros', 'Henrique Dias'] };
  const prods = [['Plano Essencial', 'Assinaturas', 190, .46], ['Plano Premium', 'Assinaturas', 450, .38], ['Plano Corporativo', 'Assinaturas', 1280, .41], ['Implantação', 'Serviços', 2400, .62], ['Consultoria (hora)', 'Serviços', 320, .55], ['Treinamento', 'Serviços', 1500, .5], ['Licença Adicional', 'Licenças', 90, .3], ['Suporte Estendido', 'Licenças', 260, .35]];
  const pickReg = () => { let x = rnd(), acc = 0; for (const [n, w] of regioes) { acc += w; if (x <= acc) return n; } return 'Sudeste'; };
  const lines = [];
  for (let m = 0; m < 9; m++) {
    const count = Math.round(70 + m * 6 + (rnd() - .5) * 14);
    for (let i = 0; i < count; i++) {
      const reg = pickReg(), p = pick(prods), day = 1 + Math.floor(rnd() * 28);
      const qty = rnd() < .8 ? 1 + Math.floor(rnd() * 2) : 3 + Math.floor(rnd() * 3);
      let disc = rnd() * .08;
      if (reg === 'Nordeste' && m >= 6) disc += .12 + rnd() * .06;
      const rec = r2(qty * p[2] * (1 - disc)), cost = r2(qty * p[2] * p[3] * (1 + (rnd() - .5) * .06));
      const x = rnd(), st = x < .86 ? 'Pago' : x < .95 ? 'Pendente' : 'Cancelado';
      lines.push({ date: '2026-' + String(m + 1).padStart(2, '0') + '-' + String(day).padStart(2, '0'), reg, vendedor: pick(vend[reg]), p, qty, rec, cost, st });
    }
  }
  lines.sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : 0);
  const mv = [['data', 'pedido', 'regiao', 'vendedor', 'produto', 'categoria', 'quantidade', 'preco_tabela', 'receita', 'custo', 'status']];
  lines.forEach((l, i) => mv.push([l.date, 'PD-' + String(i + 1).padStart(4, '0'), l.reg, l.vendedor, l.p[0], l.p[1], String(l.qty), String(l.p[2]), String(l.rec), String(l.cost), l.st]));
  const mm = [['regiao', 'mes', 'meta_receita']];
  for (const [reg, w] of regioes) for (let m = 0; m < 9; m++) mm.push([reg, '2026-' + String(m + 1).padStart(2, '0') + '-01', String(Math.round(w * (105000 + m * 8000) / 500) * 500)]);
  return [buildTable('vendas_exemplo', mv, true), buildTable('metas_exemplo', mm, true)];
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = { tables, parseNum, parseDate, parseDelimited, inferCol, buildTable, colProfile, runAgg, runSample, exampleTables };
}
