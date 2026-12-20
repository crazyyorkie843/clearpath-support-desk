// CSV import and export (RFC 4180 style: quotes, commas and newlines inside fields).
const CSV = {
  parse(text) {
    text = text.replace(/^\uFEFF/, '');
    const rows = [];
    let row = [], field = '', i = 0, q = false;
    while (i < text.length) {
      const c = text[i];
      if (q) {
        if (c === '"') {
          if (text[i + 1] === '"') { field += '"'; i += 2; continue; }
          q = false; i++; continue;
        }
        field += c; i++; continue;
      }
      if (c === '"') { q = true; i++; continue; }
      if (c === ',' || c === ';' && CSV._semi) { row.push(field); field = ''; i++; continue; }
      if (c === '\r') { i++; continue; }
      if (c === '\n') { row.push(field); rows.push(row); row = []; field = ''; i++; continue; }
      field += c; i++;
    }
    if (field !== '' || row.length) { row.push(field); rows.push(row); }
    const clean = rows.filter(r => r.some(v => v.trim() !== ''));
    if (!clean.length) return { headers: [], records: [] };
    const headers = clean[0].map(h => h.trim());
    const records = clean.slice(1).map(r => Object.fromEntries(headers.map((h, j) => [h, (r[j] ?? '').trim()])));
    return { headers, records };
  },
  cell(v) {
    if (v === null || v === undefined) return '';
    if (Array.isArray(v)) v = v.join('; ');
    else if (typeof v === 'object') v = JSON.stringify(v);
    v = String(v);
    return /[",\n\r]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
  },
  stringify(rows, columns) {
    const lines = [columns.map(c => CSV.cell(c.label || c.key)).join(',')];
    for (const r of rows) lines.push(columns.map(c => CSV.cell(c.get ? c.get(r) : r[c.key])).join(','));
    return '\uFEFF' + lines.join('\r\n') + '\r\n';
  }
};
window.CSV = CSV;
