// Genera las pantallas del panel del cliente con el menú lateral compartido y las exporta a PNG.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { chromium } from 'playwright-core';

const DIR = new URL('.', import.meta.url).pathname;
const OUT = '/Users/nck/ATAR/output/mockups-panel-cliente/';
const PUB = 'file:///Users/nck/ATAR/apps/web/public/';
mkdirSync(OUT, { recursive: true });
mkdirSync(DIR + 'pages', { recursive: true });

const base = readFileSync(DIR + 'index.html', 'utf8');
const head = base.slice(0, base.indexOf('</style>'));
const icons = base.slice(base.indexOf('<!-- ICONOS -->'), base.indexOf('<aside>'));
const homeMain = base.slice(base.indexOf('<div class="scroll">'), base.lastIndexOf('</main>'));

const ic = (id, s = 20, extra = '') => {
  const m = extra.match(/style="([^"]*)"/);
  const st = m ? m[1] : '';
  const rest = m ? extra.replace(m[0], '') : extra;
  return `<svg class="ic" style="width:${s}px;height:${s}px;flex:none;${st}" ${rest}><use href="#${id}"/></svg>`;
};

const EXTRA_CSS = `
  .ph { display:flex; align-items:flex-end; gap:16px; }
  .ph h1 { font-size:28px; font-weight:800; letter-spacing:-.025em; }
  .ph p { font-size:14.5px; color:#5d6781; margin-top:4px; }
  .ph .acts { margin-left:auto; display:flex; gap:10px; }
  .btn { height:42px; padding:0 16px; border-radius:10px; font-size:14px; font-weight:700; display:inline-flex; align-items:center; gap:8px; white-space:nowrap; }
  .btn.p { background:var(--blue); color:#fff; box-shadow:0 4px 12px rgba(31,91,255,.25); }
  .btn.s { background:#fff; border:1px solid var(--line); color:#2b3550; }
  .btn.sm { height:34px; padding:0 12px; font-size:13px; border-radius:9px; }
  .chips { display:flex; gap:8px; flex-wrap:wrap; }
  .chip { height:36px; padding:0 14px; border-radius:18px; border:1px solid var(--line); background:#fff; font-size:13.5px; font-weight:600; color:#3b4560; display:flex; align-items:center; gap:6px; }
  .chip.on { background:var(--ink); border-color:var(--ink); color:#fff; }
  .chip em { font-style:normal; font-size:12px; color:#8a93a8; } .chip.on em { color:#9aa6c4; }
  .tabs { display:flex; gap:4px; border-bottom:1px solid var(--line); padding:0 20px; }
  .tab { padding:14px 12px 12px; font-size:14px; font-weight:600; color:#5d6781; border-bottom:2.5px solid transparent; display:flex; gap:7px; align-items:center; }
  .tab.on { color:var(--blue-d); border-color:var(--blue); }
  .tab em { font-style:normal; font-size:12px; background:#eef1f7; color:#46506a; border-radius:10px; padding:1px 7px; }
  .tab.on em { background:var(--soft); color:var(--blue-d); }
  table { width:100%; border-collapse:collapse; font-size:14px; }
  th { text-align:left; font-size:12px; font-weight:600; color:#7a849c; padding:11px 20px; background:#f8f9fc; border-bottom:1px solid var(--line); }
  td { padding:14px 20px; border-bottom:1px solid #e6eaf2; vertical-align:middle; }
  tr:last-child td { border-bottom:0; }
  td b { display:block; font-size:14px; } td small { font-size:12.5px; color:#6b7590; }
  .muted { color:#6b7590; }
  .pg { display:grid; gap:16px; }
  .prod { background:#fff; border:1px solid var(--line); border-radius:14px; overflow:hidden; }
  .prod .im { height:150px; background:#f1f4fa; position:relative; }
  .prod .im img { width:100%; height:100%; object-fit:cover; }
  .prod .im .fav { position:absolute; top:10px; right:10px; width:32px; height:32px; border-radius:50%; background:#fff; display:flex; align-items:center; justify-content:center; color:#5d6781; box-shadow:0 2px 6px rgba(0,0,0,.12); }
  .prod .bd { padding:12px 14px 14px; }
  .prod .bd small { font-size:12px; font-weight:600; color:var(--blue); }
  .prod .bd b { display:block; font-size:14.5px; margin-top:3px; }
  .prod .bd span { display:block; font-size:12.5px; color:#6b7590; margin-top:3px; }
  .prod .ft span { white-space:nowrap; } .prod .ft { display:flex; align-items:center; justify-content:space-between; margin-top:10px; font-size:12.5px; color:#3b4560; font-weight:600; }
  .side { background:#fff; border:1px solid var(--line); border-radius:14px; padding:16px; }
  .side h5 { font-size:13px; font-weight:700; margin:14px 0 8px; } .side h5:first-child { margin-top:0; }
  .ck { display:flex; align-items:center; gap:9px; font-size:13.5px; color:#3b4560; padding:5px 0; }
  .ck i { width:17px; height:17px; border-radius:5px; border:1.5px solid #b8c0d2; flex:none; }
  .ck i.on { background:var(--blue) url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='white' stroke-width='3.5' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m5 12 4.5 4.5L19 7'/%3E%3C/svg%3E") center/12px no-repeat; border-color:var(--blue); }
  .ck em { margin-left:auto; font-style:normal; font-size:12px; color:#8a93a8; }
  .supc { background:#fff; border:1px solid var(--line); border-radius:16px; overflow:hidden; }
  .supc .cv { height:96px; position:relative; }
  .supc .cv img { width:100%; height:100%; object-fit:cover; }
  .supc .lgx { position:absolute; left:16px; bottom:-24px; width:56px; height:56px; border-radius:14px; background:#fff; border:1px solid var(--line); display:flex; align-items:center; justify-content:center; font-weight:800; font-size:16px; box-shadow:0 4px 10px rgba(0,0,0,.08); }
  .supc .lgx img { width:44px; }
  .supc .bd { padding:32px 16px 16px; }
  .supc .bd b { font-size:15.5px; display:flex; align-items:center; gap:6px; }
  .supc .bd .loc { font-size:12.5px; color:#6b7590; margin-top:3px; }
  .tags { display:flex; flex-wrap:wrap; gap:6px; margin-top:10px; }
  .tags span { font-size:11.5px; font-weight:600; padding:3px 8px; border-radius:6px; background:#f1f4fa; color:#46506a; }
  .facts { display:grid; grid-template-columns:1fr 1fr; gap:8px; margin-top:12px; font-size:12px; color:#6b7590; }
  .facts b { display:block; font-size:13px; color:var(--ink); font-weight:700; }
  .supc .row2 { display:flex; gap:8px; margin-top:14px; }
  .supc .row2 .btn { flex:1; justify-content:center; height:38px; font-size:13px; }
  .heart { color:#e11d48; }
  .bar { height:6px; background:#e8ecf4; border-radius:4px; overflow:hidden; } .bar i { display:block; height:100%; background:var(--blue); border-radius:4px; }
  .steps { display:flex; align-items:center; gap:0; }
  .stp { display:flex; flex-direction:column; align-items:center; gap:6px; font-size:12px; font-weight:600; color:#8a93a8; width:110px; text-align:center; position:relative; }
  .stp .c { width:30px; height:30px; border-radius:50%; border:2px solid #cfd6e4; background:#fff; display:flex; align-items:center; justify-content:center; color:#fff; z-index:1; }
  .stp.ok .c { background:var(--blue); border-color:var(--blue); } .stp.ok, .stp.cur { color:var(--ink); }
  .stp.cur .c { border-color:var(--blue); box-shadow:0 0 0 4px #dfe8ff; } .stp.cur .c::after { content:''; width:10px; height:10px; border-radius:50%; background:var(--blue); }
  .stp::before { content:''; position:absolute; top:15px; right:50%; width:100%; height:2px; background:#cfd6e4; }
  .stp:first-child::before { display:none; } .stp.ok::before, .stp.cur::before { background:var(--blue); }
  .field { display:flex; flex-direction:column; gap:6px; }
  .field label { font-size:13px; font-weight:600; color:#2b3550; }
  .inp { height:44px; border:1.5px solid var(--line); border-radius:11px; padding:0 13px; display:flex; align-items:center; font-size:14px; color:var(--ink); background:#fff; gap:8px; }
  .inp.ph2 { color:#8a93a8; } .inp.area { height:96px; align-items:flex-start; padding-top:12px; line-height:1.5; }
  .inp.foc { border-color:var(--blue); box-shadow:0 0 0 3px #dfe8ff; }
  .opt { border:1.5px solid var(--line); border-radius:12px; padding:12px; display:flex; flex-direction:column; align-items:center; gap:6px; font-size:13px; font-weight:700; background:#fff; }
  .opt img { width:54px; height:54px; object-fit:contain; } .opt.on { border-color:var(--blue); background:#f5f8ff; box-shadow:0 0 0 3px #dfe8ff; color:var(--blue-d); }
  .bubble { max-width:62%; padding:11px 14px; border-radius:14px; font-size:14px; line-height:1.45; }
  .bubble.in { background:#fff; border:1px solid var(--line); border-top-left-radius:4px; }
  .bubble.out { background:var(--blue); color:#fff; margin-left:auto; border-top-right-radius:4px; }
  .bubble small { display:block; font-size:11px; margin-top:4px; opacity:.65; }
  .cv-item { display:flex; gap:11px; padding:13px 16px; border-bottom:1px solid #e6eaf2; }
  .cv-item.on { background:#f5f8ff; box-shadow:inset 3px 0 0 var(--blue); }
  .cv-item b { font-size:14px; display:flex; justify-content:space-between; gap:6px; } .cv-item b em { font-style:normal; font-size:11.5px; color:#8a93a8; font-weight:500; }
  .cv-item small { font-size:12.5px; color:#6b7590; display:block; margin-top:2px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; max-width:220px; }
  .best { background:#f5f8ff; }
  .cmp td, .cmp th { text-align:center; } .cmp td:first-child, .cmp th:first-child { text-align:left; }
  .win { display:inline-block; font-size:11px; font-weight:700; padding:2px 8px; border-radius:10px; background:#e9f8ef; color:#15803d; margin-left:6px; }
  .faq { padding:15px 20px; border-top:1px solid #e6eaf2; display:flex; align-items:center; gap:12px; font-size:14.5px; font-weight:600; }
  .faq svg { margin-left:auto; color:#8a93a8; }
`;

function aside(active) {
  const item = (key, icon, label, badge = '', grey = false) =>
    `<a class="${active === key ? 'on' : ''}">${ic(icon)}${label}${badge ? `<span class="n${grey ? ' g' : ''}">${badge}</span>` : ''}</a>`;
  return `<aside>
  <div class="brand"><img src="${PUB}logoatar.png"><b>ATAR</b></div>
  <div class="cta" style="${active === 'nueva' ? 'box-shadow:0 0 0 3px #c4d4ff, 0 6px 16px rgba(31,91,255,.28)' : ''}">${ic('plus')}Solicitar cotización</div>
  <nav>
    ${item('inicio', 'home', 'Inicio')}${item('catalogo', 'grid', 'Catálogo')}${item('proveedores', 'bld', 'Proveedores')}
    <div class="group">Mis compras</div>
    ${item('solicitudes', 'file', 'Solicitudes', 4, true)}${item('cotizaciones', 'tag', 'Cotizaciones', 3)}${item('pedidos', 'box', 'Pedidos')}${item('mensajes', 'chat', 'Mensajes', 2)}${item('favoritos', 'heart', 'Favoritos')}
    <div class="group">Cuenta</div>
    ${item('empresa', 'gear', 'Mi empresa')}${item('ayuda', 'help', 'Ayuda')}
  </nav>
  <div class="ataria"><img src="${PUB}botatar.png"><p>¿Te ayudo a cotizar?</p><span>ATARIA arma tu solicitud en un minuto.</span><i>Hablar con ATARIA</i></div>
  <div class="me"><div class="av">MG</div><div><b>Martín Gómez</b><small>Envases del Sur S.A.</small></div>${ic('dots', 18)}</div>
</aside>`;
}

const topbar = `<div class="top">
    <div class="search">${ic('srch')}Buscá productos, materiales o proveedores<kbd>⌘ K</kbd></div>
    <div class="region"><img src="${PUB}flags/ar.png">Argentina</div>
    <div class="bell">${ic('bell')}</div>
  </div>`;

const header = (title, sub, acts = '') =>
  `<div class="ph"><div><h1>${title}</h1><p>${sub}</p></div>${acts ? `<div class="acts">${acts}</div>` : ''}</div>`;

const pill = (txt, bg, fg) => `<span class="pill" style="margin-left:0;background:${bg};color:${fg}">${txt}</span>`;
const P = {
  abierta: pill('Esperando propuestas', '#eef3ff', '#1238d6'),
  comparar: pill('Propuestas para comparar', '#fff4e5', '#b45309'),
  curso: pill('Pedido en curso', '#e9f8ef', '#15803d'),
  cerrada: pill('Cerrada', '#f1f3f8', '#46506a'),
  borrador: pill('Borrador', '#f6f0ff', '#6440e8'),
};

const logo = (name) => {
  const map = { Envapack: 'envapack-sa.svg', 'Metal Demo': 'proveedor-metal-demo-srl.svg' };
  for (const k in map) if (name.startsWith(k)) return `<img src="${PUB}logos/${map[k]}">`;
  return null;
};
const SUP = [
  { n: 'Envapack S.A.', loc: 'Córdoba, Argentina', tags: ['Big bags', 'Sacos', 'Liners'], cv: 'bigbags.png', plazo: '15 días', min: '500 u.', v: 1 },
  { n: 'Metal Demo S.R.L.', loc: 'Buenos Aires, Argentina', tags: ['Maquinaria', 'Repuestos'], cv: 'maquinariaweb.png', plazo: '30 días', min: '1 equipo', v: 1 },
  { n: 'Rafia Textil', loc: 'Rosario, Santa Fe', tags: ['Telas planas', 'Tubulares'], cv: 'telatubular.png', plazo: '10 días', min: '2.000 m', ini: 'RT', c: '#16a34a', bg: '#e9f8ef', v: 1 },
  { n: 'Polímeros del Norte', loc: 'San Miguel de Tucumán', tags: ['Polipropileno', 'Masterbatch'], cv: 'polietileno.png', plazo: '7 días', min: '1 t', ini: 'PN', c: '#6440e8', bg: '#f3f0ff' },
  { n: 'Hilados Patagonia', loc: 'Trelew, Chubut', tags: ['Hilos', 'Multifilamento'], cv: 'hilomulti.png', plazo: '12 días', min: '500 kg', ini: 'HP', c: '#0e7490', bg: '#e6f6fa', v: 1 },
  { n: 'Tintas Andinas', loc: 'Mendoza, Argentina', tags: ['Tintas', 'Flexografía'], cv: 'tintas.png', plazo: '5 días', min: '20 kg', ini: 'TA', c: '#d97706', bg: '#fff4e5' },
  { n: 'Cordelería del Litoral', loc: 'Paraná, Entre Ríos', tags: ['Cuerdas', 'Sogas'], cv: 'cuerdas.png', plazo: '8 días', min: '200 rollos', ini: 'CL', c: '#be123c', bg: '#fdeef3', v: 1 },
  { n: 'Bolsas Pampa', loc: 'Bahía Blanca, Bs. As.', tags: ['Bolsas PP', 'Impresión'], cv: 'bolsapp.png', plazo: '14 días', min: '5.000 u.', ini: 'BP', c: '#1f5bff', bg: '#eef3ff' },
];
const supCard = (s, fav = false) => `<div class="supc">
  <div class="cv"><img src="${PUB}${s.cv}"><div class="lgx" style="${s.ini ? `color:${s.c};background:${s.bg}` : ''}">${logo(s.n) ?? s.ini}</div>
  ${fav ? `<div style="position:absolute;top:10px;right:10px;width:32px;height:32px;border-radius:50%;background:#fff;display:flex;align-items:center;justify-content:center" class="heart"><svg class="ic" style="width:17px;height:17px;fill:#e11d48"><use href="#heart"/></svg></div>` : ''}</div>
  <div class="bd"><b>${s.n}${s.v ? `<svg class="ic ver" style="width:16px;height:16px"><use href="#check"/></svg>` : ''}</b><div class="loc">${s.loc}</div>
  <div class="tags">${s.tags.map((t) => `<span>${t}</span>`).join('')}</div>
  <div class="facts"><div>Plazo de entrega<b>${s.plazo}</b></div><div>Pedido mínimo<b>${s.min}</b></div></div>
  <div class="row2"><span class="btn s">Ver perfil</span><span class="btn p">Pedir cotización</span></div></div></div>`;

/* ======================= PÁGINAS ======================= */
const pages = [];
const page = (file, active, body) => pages.push({ file, active, body });

page('01-inicio', 'inicio', homeMain);

page('02-solicitar-cotizacion', 'nueva', `<div class="scroll">
  ${header('Solicitar cotización', 'Contá qué necesitás y lo reciben los proveedores que pueden hacerlo.', `<span class="btn s">Guardar borrador</span>`)}
  <div class="card" style="padding:20px 24px"><div class="steps" style="justify-content:center">
    <div class="stp ok"><div class="c">${ic('check', 16)}</div>Producto</div>
    <div class="stp cur"><div class="c"></div>Detalle</div>
    <div class="stp"><div class="c"></div>Entrega</div>
    <div class="stp"><div class="c"></div>Proveedores</div>
    <div class="stp"><div class="c"></div>Revisar</div>
  </div></div>
  <div style="display:grid;grid-template-columns:1.6fr 1fr;gap:18px">
    <div class="card" style="padding:22px 24px;display:flex;flex-direction:column;gap:16px">
      <div style="font-size:17px;font-weight:800">¿Qué necesitás?</div>
      <div style="display:grid;grid-template-columns:repeat(6,1fr);gap:10px">
        <div class="opt on"><img src="${PUB}categorias/ico-bigbags.png">Big bags</div>
        <div class="opt"><img src="${PUB}categorias/ico-bolsas.png">Sacos</div>
        <div class="opt"><img src="${PUB}categorias/ico-telas.png">Telas</div>
        <div class="opt"><img src="${PUB}categorias/ico-hilos.png">Hilos</div>
        <div class="opt"><img src="${PUB}categorias/ico-polimeros.png">Polímeros</div>
        <div class="opt"><img src="${PUB}categorias/ico-tintas.png">Tintas</div>
      </div>
      <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:14px">
        <div class="field"><label>Medidas</label><div class="inp foc">90 × 90 × 120 cm</div></div>
        <div class="field"><label>Capacidad</label><div class="inp">1.000 kg</div></div>
        <div class="field"><label>Cantidad</label><div class="inp">2.000 unidades</div></div>
        <div class="field"><label>Tipo de tela</label><div class="inp">Laminada · 180 g/m² ${ic('chev', 16, 'style="margin-left:auto;transform:rotate(90deg);color:#8a93a8"')}</div></div>
        <div class="field"><label>Boca de carga</label><div class="inp">Faldón ${ic('chev', 16, 'style="margin-left:auto;transform:rotate(90deg);color:#8a93a8"')}</div></div>
        <div class="field"><label>Impresión</label><div class="inp">1 color, 2 caras ${ic('chev', 16, 'style="margin-left:auto;transform:rotate(90deg);color:#8a93a8"')}</div></div>
      </div>
      <div class="field"><label>Comentarios para los proveedores</label><div class="inp area">Uso alimenticio, con liner interno y válvula de descarga. Necesitamos certificado de calidad por lote.</div></div>
      <div style="display:flex;gap:10px;justify-content:flex-end"><span class="btn s">Volver</span><span class="btn p">Continuar ${ic('arr', 16)}</span></div>
    </div>
    <div style="display:flex;flex-direction:column;gap:18px">
      <div class="card" style="padding:18px 20px">
        <div style="font-size:15px;font-weight:800;margin-bottom:12px">Resumen</div>
        ${[['Producto', 'Big bag'], ['Medidas', '90 × 90 × 120 cm'], ['Capacidad', '1.000 kg'], ['Cantidad', '2.000 u.'], ['Entrega', 'A definir']].map(([a, b]) => `<div style="display:flex;justify-content:space-between;font-size:13.5px;padding:7px 0;border-bottom:1px solid #eef1f6"><span class="muted">${a}</span><b>${b}</b></div>`).join('')}
        <div style="margin-top:14px;font-size:13px;color:#3b4560;display:flex;gap:8px;align-items:center">${ic('bld', 18, 'style="color:#1f5bff"')}<span><b>12 proveedores</b> pueden fabricarlo</span></div>
      </div>
      <div class="card" style="padding:18px 20px;background:linear-gradient(140deg,#0b1f66,#1f5bff);color:#fff;border:0;position:relative">
        <img src="${PUB}botatar.png" style="position:absolute;right:10px;bottom:0;width:84px">
        <div style="font-size:15px;font-weight:800">¿Dudas con las medidas?</div>
        <div style="font-size:13px;color:#c4d4ff;margin-top:4px;max-width:210px;line-height:1.45">ATARIA te sugiere las especificaciones más comunes para tu uso.</div>
        <span class="btn sm" style="background:#fff;color:#1238d6;margin-top:12px">Preguntarle a ATARIA</span>
      </div>
      <div class="card" style="padding:16px 20px;font-size:13px;color:#3b4560;line-height:1.5">${ic('help', 18, 'style="color:#1f5bff;display:inline;vertical-align:-4px;margin-right:6px"')}Pedir una cotización no te compromete: elegís la propuesta que quieras cuando las compares.</div>
    </div>
  </div>
</div>`);

const prods = [
  ['Big bags', 'Big bag 90×90×120 con faldón', '1.000 kg · tela laminada', 'bigbags.png', 'Envapack S.A.', 18],
  ['Sacos y bolsas', 'Saco de rafia 50 kg', 'Impresión hasta 4 colores', 'sacos.png', 'Bolsas Pampa', 9],
  ['Telas', 'Tela plana de polipropileno', '80 a 220 g/m² · rollos', 'telaplana.png', 'Rafia Textil', 7],
  ['Telas', 'Tela tubular 60 cm', 'Laminada o sin laminar', 'telatubular.png', 'Rafia Textil', 6],
  ['Hilos y cintas', 'Hilo multifilamento PP', 'Títulos de 600 a 3.000 dtex', 'hilomulti.png', 'Hilados Patagonia', 5],
  ['Hilos y cintas', 'Cinta de rafia para costura', 'Bobinas de 5 kg', 'cintas.png', 'Hilados Patagonia', 4],
  ['Polímeros', 'Polipropileno homopolímero', 'Para rafia · bolsas de 25 kg', 'polietileno.png', 'Polímeros del Norte', 8],
  ['Tintas', 'Tinta flexográfica base solvente', 'Colores Pantone a pedido', 'tintas.png', 'Tintas Andinas', 3],
];
const prodCard = ([cat, n, d, img, sup, k]) => `<div class="prod"><div class="im"><img src="${PUB}${img}"><div class="fav">${ic('heart', 16)}</div></div>
  <div class="bd"><small>${cat}</small><b>${n}</b><span>${d}</span><div class="ft"><span class="muted" style="font-weight:500">${k} proveedores</span><span style="color:#1f5bff">Cotizar ${ic('arr', 14, 'style="display:inline;vertical-align:-2px"')}</span></div></div></div>`;
page('03-catalogo', 'catalogo', `<div class="scroll">
  ${header('Catálogo', '248 productos de 64 proveedores verificados.', `<span class="btn s">${ic('grid', 17)}Ordenar: relevancia</span><span class="btn p">${ic('plus', 17)}Pedir a medida</span>`)}
  <div class="chips"><span class="chip on">Todos <em>248</em></span><span class="chip">Big bags <em>42</em></span><span class="chip">Sacos y bolsas <em>57</em></span><span class="chip">Telas <em>36</em></span><span class="chip">Hilos y cintas <em>29</em></span><span class="chip">Polímeros <em>18</em></span><span class="chip">Tintas <em>21</em></span><span class="chip">Maquinaria <em>45</em></span></div>
  <div style="display:grid;grid-template-columns:230px 1fr;gap:18px">
    <div class="side">
      <h5>Ubicación del proveedor</h5>
      <div class="ck"><i class="on"></i>Buenos Aires<em>24</em></div><div class="ck"><i class="on"></i>Córdoba<em>11</em></div><div class="ck"><i></i>Santa Fe<em>9</em></div><div class="ck"><i></i>Mendoza<em>6</em></div><div class="ck"><i></i>Tucumán<em>4</em></div>
      <h5>Plazo de entrega</h5>
      <div class="ck"><i></i>Hasta 7 días</div><div class="ck"><i class="on"></i>Hasta 15 días</div><div class="ck"><i></i>Más de 15 días</div>
      <h5>Proveedor</h5>
      <div class="ck"><i class="on"></i>Solo verificados</div><div class="ck"><i></i>Fabricante directo</div><div class="ck"><i></i>Hace envíos al exterior</div>
      <h5>Certificaciones</h5>
      <div class="ck"><i></i>ISO 9001</div><div class="ck"><i></i>Apto alimentos</div>
    </div>
    <div class="pg" style="grid-template-columns:repeat(4,1fr);align-content:start">${prods.map(prodCard).join('')}</div>
  </div>
</div>`);

page('04-proveedores', 'proveedores', `<div class="scroll">
  ${header('Proveedores', 'Fabricantes y distribuidores de la industria de la rafia.', `<span class="btn s">${ic('srch', 17)}Buscar por nombre</span>`)}
  <div class="chips"><span class="chip on">Todos <em>64</em></span><span class="chip">Verificados <em>41</em></span><span class="chip">Big bags</span><span class="chip">Sacos y bolsas</span><span class="chip">Telas</span><span class="chip">Hilos</span><span class="chip">Polímeros</span><span class="chip">Tintas</span><span class="chip">Maquinaria</span><span class="chip">${ic('chev', 14, 'style="transform:rotate(90deg)"')}Provincia</span></div>
  <div class="pg" style="grid-template-columns:repeat(4,1fr)">${SUP.map((s) => supCard(s)).join('')}</div>
</div>`);

const reqs = [
  ['Big bags 90×90×120 cm', 'Big bags · 2.000 u.', 'comparar', '3 de 5', '10 nov', 'Comparar'],
  ['Tela tubular 60 cm laminada', 'Telas · 8.000 m', 'abierta', '1 de 4', '12 nov', 'Ver detalle'],
  ['Sacos 50 kg con impresión', 'Sacos y bolsas · 10.000 u.', 'curso', '4 de 4', '28 oct', 'Seguir pedido'],
  ['Polipropileno homopolímero', 'Polímeros · 5 t', 'comparar', '2 de 3', '6 nov', 'Comparar'],
  ['Tinta flexo azul Pantone 2728', 'Tintas · 60 kg', 'abierta', '0 de 3', '13 nov', 'Ver detalle'],
  ['Hilo multifilamento PP', 'Hilos · 1.200 kg', 'cerrada', '3 de 3', '2 oct', 'Repetir'],
  ['Big bag con liner alimenticio', 'Big bags · 500 u.', 'borrador', '—', '—', 'Continuar'],
];
page('05-solicitudes', 'solicitudes', `<div class="scroll">
  ${header('Mis solicitudes', 'Seguí cada pedido de cotización desde que lo enviás hasta que elegís proveedor.', `<span class="btn p">${ic('plus', 17)}Nueva solicitud</span>`)}
  <div class="card">
    <div class="tabs"><div class="tab on">Todas <em>7</em></div><div class="tab">Esperando propuestas <em>2</em></div><div class="tab">Para comparar <em>2</em></div><div class="tab">En curso <em>1</em></div><div class="tab">Cerradas <em>1</em></div><div class="tab">Borradores <em>1</em></div>
      <div style="margin-left:auto;align-self:center" class="inp ph2">${ic('srch', 17)}Buscar solicitud</div></div>
    <table><tr><th>Solicitud</th><th>Estado</th><th>Propuestas</th><th>Enviada</th><th style="text-align:right">Acción</th></tr>
    ${reqs.map(([t, s, st, pr, f, a]) => `<tr><td><b>${t}</b><small>${s}</small></td><td>${P[st]}</td><td>${pr === '—' ? '<span class="muted">—</span>' : `<b>${pr}</b><small>proveedores respondieron</small>`}</td><td class="muted">${f}</td><td style="text-align:right"><span class="btn sm ${st === 'comparar' ? 'p' : 's'}">${a}</span></td></tr>`).join('')}
    </table>
  </div>
</div>`);

const tick = `<svg class="ic" style="width:16px;height:16px;color:#16a34a;display:inline;vertical-align:-3px"><use href="#check"/></svg>`;
page('06-cotizaciones', 'cotizaciones', `<div class="scroll">
  ${header('Comparar propuestas', 'Big bags 90×90×120 cm · 2.000 unidades · 3 propuestas recibidas', `<span class="btn s">${ic('file', 17)}Ver solicitud</span><span class="btn s">${ic('chev', 17, 'style="transform:rotate(90deg)"')}Otra solicitud</span>`)}
  <div class="card cmp">
    <table>
      <tr><th style="width:22%;background:#fff"></th>
        ${[['Envapack S.A.', 'Córdoba', 1, 'envapack-sa.svg'], ['Rafia Textil', 'Rosario', 0, null, 'RT', '#16a34a', '#e9f8ef'], ['Bolsas Pampa', 'Bahía Blanca', 0, null, 'BP', '#1f5bff', '#eef3ff']].map(([n, l, best, lg, ini, c, bg]) => `<th class="${best ? 'best' : ''}" style="background:${best ? '#f5f8ff' : '#fff'};padding:18px 20px">
          <div style="display:flex;flex-direction:column;align-items:center;gap:8px"><div class="lg" style="${ini ? `color:${c};background:${bg}` : ''}">${lg ? `<img src="${PUB}logos/${lg}">` : ini}</div>
          <span style="font-size:15px;color:#0b1530;font-weight:800">${n}</span><span style="font-weight:500">${l}${best ? '<span class="win">Mejor precio</span>' : ''}</span></div></th>`).join('')}</tr>
      ${[
        ['Precio unitario', '<b>USD 7,40</b>', '<b>USD 7,95</b>', '<b>USD 8,10</b>'],
        ['Total estimado', 'USD 14.800', 'USD 15.900', 'USD 16.200'],
        ['Plazo de entrega', '18 días', '<b>12 días</b> <span class="win">Más rápido</span>', '15 días'],
        ['Pedido mínimo', '500 u.', '1.000 u.', '2.000 u.'],
        ['Forma de pago', '30% anticipo, saldo a 30 días', 'Contado contra entrega', '50% anticipo'],
        ['Flete', 'Incluido a Buenos Aires', 'A cargo del comprador', 'Incluido'],
        ['Tela', `Laminada 180 g/m² ${tick}`, `Laminada 170 g/m²`, `Laminada 180 g/m² ${tick}`],
        ['Certificado por lote', tick + ' Sí', tick + ' Sí', '<span class="muted">No informa</span>'],
        ['Validez de la oferta', '15 días', '10 días', '20 días'],
      ].map(([k, ...v]) => `<tr><td class="muted" style="font-weight:600">${k}</td>${v.map((x, i) => `<td class="${i === 0 ? 'best' : ''}">${x}</td>`).join('')}</tr>`).join('')}
      <tr><td></td>${[1, 0, 0].map((b) => `<td class="${b ? 'best' : ''}" style="padding:16px 20px"><div style="display:flex;gap:8px;justify-content:center"><span class="btn sm s">${ic('chat', 15)}Consultar</span><span class="btn sm ${b ? 'p' : 's'}">Elegir propuesta</span></div></td>`).join('')}</tr>
    </table>
  </div>
  <div style="font-size:13px;color:#5d6781;display:flex;gap:8px;align-items:center">${ic('help', 17, 'style="color:#1f5bff"')}Al elegir una propuesta, el proveedor la confirma antes de emitir el pedido. Podés seguir consultando a los demás mientras tanto.</div>
</div>`);

const orders = [
  ['Sacos 50 kg con impresión', 'Bolsas Pampa · 10.000 u. · USD 4.900', 2, 'Entrega estimada 22 nov', 'BP', '#1f5bff', '#eef3ff'],
  ['Tela plana 120 g/m²', 'Rafia Textil · 6.000 m · USD 3.180', 3, 'En camino · llega el 15 nov', 'RT', '#16a34a', '#e9f8ef'],
  ['Hilo multifilamento PP', 'Hilados Patagonia · 1.200 kg · USD 3.360', 4, 'Entregado el 12 oct', 'HP', '#0e7490', '#e6f6fa'],
];
const stepNames = ['Confirmado', 'En producción', 'Despachado', 'Entregado'];
page('07-pedidos', 'pedidos', `<div class="scroll">
  ${header('Mis pedidos', 'Las compras que adjudicaste y su estado de entrega.')}
  <div class="chips"><span class="chip on">Todos <em>3</em></span><span class="chip">En curso <em>2</em></span><span class="chip">Entregados <em>1</em></span></div>
  ${orders.map(([t, s, step, eta, ini, c, bg], idx) => `<div class="card" style="padding:20px 22px;display:flex;align-items:center;gap:22px">
    <div class="lg" style="color:${c};background:${bg};width:52px;height:52px">${ini}</div>
    <div style="width:300px"><div style="font-size:12px;color:#8a93a8;font-weight:600">Pedido #A-10${42 - idx}</div><b style="font-size:16px;display:block;margin-top:2px">${t}</b><small class="muted" style="font-size:13px">${s}</small></div>
    <div class="steps" style="flex:1;justify-content:center">${stepNames.map((n, i) => `<div class="stp ${i + 1 < step || step === 4 ? 'ok' : i + 1 === step ? 'cur' : ''}"><div class="c">${i + 1 < step || step === 4 ? ic('check', 15) : ''}</div>${n}</div>`).join('')}</div>
    <div style="text-align:right;width:210px"><div style="font-size:13px;font-weight:700;color:${step === 4 ? '#15803d' : '#0b1530'}">${eta}</div>
    <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:10px"><span class="btn sm s">${ic('chat', 15)}Mensaje</span><span class="btn sm ${step === 4 ? 's' : 'p'}">${step === 4 ? 'Volver a pedir' : 'Ver detalle'}</span></div></div>
  </div>`).join('')}
  <div class="card" style="padding:18px 22px;display:flex;align-items:center;gap:16px;background:#f5f8ff;border-color:#c4d4ff">
    ${ic('box', 26, 'style="color:#1f5bff"')}<div><b style="font-size:15px">¿Necesitás reponer algo que ya compraste?</b><div class="muted" style="font-size:13.5px;margin-top:2px">Repetí un pedido anterior con un clic y recibí una cotización actualizada del mismo proveedor.</div></div>
    <span class="btn s" style="margin-left:auto">Ver compras anteriores</span>
  </div>
</div>`);

page('08-mensajes', 'mensajes', `<div style="flex:1;display:grid;grid-template-columns:330px 1fr 300px;min-height:0">
  <div style="background:#fff;border-right:1px solid var(--line)">
    <div style="padding:18px 16px 12px"><div style="font-size:20px;font-weight:800">Mensajes</div><div class="inp ph2" style="margin-top:12px;height:40px">${ic('srch', 17)}Buscar conversación</div></div>
    ${[['Envapack S.A.', '10:42', 'Te confirmo que el liner es apto alimentos…', 1, 'logo'], ['Rafia Textil', 'ayer', 'El despacho sale el jueves por la mañana.', 1, 'RT', '#16a34a', '#e9f8ef'], ['Bolsas Pampa', 'lun', 'Adjunto la prueba de impresión.', 0, 'BP', '#1f5bff', '#eef3ff'], ['Polímeros del Norte', '8 nov', '¿Necesitás el certificado de análisis?', 0, 'PN', '#6440e8', '#f3f0ff'], ['Hilados Patagonia', '2 nov', 'Gracias por la compra, quedamos atentos.', 0, 'HP', '#0e7490', '#e6f6fa']].map(([n, t, m, u, ini, c, bg], i) => `<div class="cv-item ${i === 0 ? 'on' : ''}"><div class="lg" style="width:42px;height:42px;${ini !== 'logo' ? `color:${c};background:${bg}` : ''}">${ini === 'logo' ? `<img src="${PUB}logos/envapack-sa.svg" style="width:34px">` : ini}</div><div style="flex:1;min-width:0"><b>${n}<em>${t}</em></b><small style="${u ? 'color:#0b1530;font-weight:600' : ''}">${m}</small></div>${u ? '<span style="width:9px;height:9px;border-radius:50%;background:#1f5bff;align-self:center"></span>' : ''}</div>`).join('')}
  </div>
  <div style="display:flex;flex-direction:column;background:#f4f6fb">
    <div style="height:68px;background:#fff;border-bottom:1px solid var(--line);display:flex;align-items:center;gap:12px;padding:0 22px"><div class="lg" style="width:40px;height:40px"><img src="${PUB}logos/envapack-sa.svg" style="width:32px"></div><div><b style="font-size:15px;display:flex;gap:5px;align-items:center">Envapack S.A. <svg class="ic ver" style="width:15px;height:15px"><use href="#check"/></svg></b><small class="muted" style="font-size:12.5px">Sobre: Big bags 90×90×120 cm</small></div><span class="btn sm s" style="margin-left:auto">Ver propuesta</span></div>
    <div style="flex:1;padding:22px;display:flex;flex-direction:column;gap:12px">
      <div style="align-self:center;font-size:12px;color:#8a93a8;font-weight:600">Hoy</div>
      <div class="bubble in">Hola Martín, te enviamos la propuesta por los 2.000 big bags. Incluye flete a Buenos Aires.<small>09:15</small></div>
      <div class="bubble out">Gracias. ¿El liner interno es apto para contacto con alimentos?<small>10:02</small></div>
      <div class="bubble in">Sí, usamos polietileno virgen con certificación para uso alimenticio. Te adjunto la ficha técnica.<small>10:40</small></div>
      <div class="bubble in" style="display:flex;align-items:center;gap:10px;padding:10px 12px"><div style="width:38px;height:38px;border-radius:9px;background:#fdeef3;color:#e11d48;display:flex;align-items:center;justify-content:center;font-size:11px;font-weight:800">PDF</div><div><b style="font-size:13.5px">Ficha-liner-alimenticio.pdf</b><small style="opacity:1;color:#6b7590">240 KB</small></div></div>
      <div class="bubble in">Te confirmo que el liner es apto alimentos y podemos entregar en 18 días.<small>10:42</small></div>
    </div>
    <div style="padding:14px 22px 18px;background:#fff;border-top:1px solid var(--line);display:flex;gap:10px;align-items:center"><div class="inp ph2" style="flex:1">Escribí un mensaje…</div><span class="btn p" style="width:44px;padding:0;justify-content:center">${ic('arr', 18)}</span></div>
  </div>
  <div style="background:#fff;border-left:1px solid var(--line);padding:20px 18px;display:flex;flex-direction:column;gap:14px">
    <div style="font-size:15px;font-weight:800">Propuesta de Envapack</div>
    <div style="border-radius:12px;overflow:hidden;height:120px"><img src="${PUB}bigbags.png" style="width:100%;height:100%;object-fit:cover"></div>
    ${[['Precio unitario', 'USD 7,40'], ['Total', 'USD 14.800'], ['Entrega', '18 días'], ['Pago', '30% anticipo'], ['Flete', 'Incluido']].map(([a, b]) => `<div style="display:flex;justify-content:space-between;font-size:13.5px;border-bottom:1px solid #eef1f6;padding-bottom:8px"><span class="muted">${a}</span><b>${b}</b></div>`).join('')}
    <span class="btn p" style="justify-content:center">Elegir propuesta</span><span class="btn s" style="justify-content:center">Comparar con otras (3)</span>
  </div>
</div>`);

page('09-favoritos', 'favoritos', `<div class="scroll">
  ${header('Favoritos', 'Los proveedores y productos que guardaste para tener a mano.')}
  <div class="chips"><span class="chip on">Proveedores <em>6</em></span><span class="chip">Productos <em>4</em></span></div>
  <div class="pg" style="grid-template-columns:repeat(4,1fr)">${[0, 2, 4, 1, 6, 7].map((i) => supCard(SUP[i], true)).join('')}
    <div style="border:2px dashed #c9d1e1;border-radius:16px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;color:#5d6781;font-size:14px;text-align:center;padding:20px">${ic('heart', 30, 'style="color:#9db7ff"')}<b style="color:#0b1530">Guardá más proveedores</b>Tocá el corazón en cualquier perfil para sumarlo acá.<span class="btn sm s" style="margin-top:4px">Explorar proveedores</span></div>
  </div>
</div>`);

page('10-mi-empresa', 'empresa', `<div class="scroll">
  ${header('Mi empresa', 'Los datos que ven los proveedores cuando les pedís una cotización.', `<span class="btn p">Guardar cambios</span>`)}
  <div class="card" style="overflow:visible"><div class="tabs"><div class="tab on">Datos de la empresa</div><div class="tab">Equipo <em>3</em></div><div class="tab">Direcciones de entrega <em>2</em></div><div class="tab">Notificaciones</div><div class="tab">Seguridad</div></div>
    <div style="display:grid;grid-template-columns:260px 1fr;gap:28px;padding:24px">
      <div style="display:flex;flex-direction:column;align-items:center;gap:12px;text-align:center">
        <div style="width:120px;height:120px;border-radius:28px;background:linear-gradient(140deg,#0b1f66,#1f5bff);color:#fff;font-size:38px;font-weight:800;display:flex;align-items:center;justify-content:center">ES</div>
        <span class="btn sm s">Cambiar logo</span>
        <div style="font-size:13px;color:#15803d;font-weight:700;background:#e9f8ef;padding:5px 10px;border-radius:8px;display:flex;gap:5px;align-items:center">${ic('check', 15)}Empresa verificada</div>
        <div style="width:100%;margin-top:6px;text-align:left"><div style="display:flex;justify-content:space-between;font-size:13px;font-weight:600"><span>Perfil completo</span><span style="color:#1f5bff">80%</span></div><div class="bar" style="margin-top:6px"><i style="width:80%"></i></div><div class="muted" style="font-size:12.5px;margin-top:6px">Sumá tus rubros de compra para recibir mejores sugerencias.</div></div>
      </div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:16px;align-content:start">
        <div class="field"><label>Razón social</label><div class="inp">Envases del Sur S.A.</div></div>
        <div class="field"><label>CUIT</label><div class="inp">30-71234567-8</div></div>
        <div class="field"><label>Rubro</label><div class="inp">Envases para agroindustria</div></div>
        <div class="field"><label>Tamaño</label><div class="inp">51 a 200 empleados</div></div>
        <div class="field"><label>Teléfono</label><div class="inp">+54 11 4567-8900</div></div>
        <div class="field"><label>Sitio web</label><div class="inp">envasesdelsur.com.ar</div></div>
        <div class="field" style="grid-column:span 2"><label>Dirección principal</label><div class="inp">Av. Industrial 2450, Pilar, Buenos Aires</div></div>
        <div class="field" style="grid-column:span 2"><label>¿Qué suele comprar tu empresa?</label><div class="inp" style="gap:6px"><span class="chip" style="height:28px;font-size:12.5px">Big bags ✕</span><span class="chip" style="height:28px;font-size:12.5px">Sacos ✕</span><span class="chip" style="height:28px;font-size:12.5px">Polímeros ✕</span><span class="muted" style="font-size:13px">+ Agregar</span></div></div>
      </div>
    </div>
  </div>
  <div class="card" style="padding:16px 22px;display:flex;align-items:center;gap:14px">
    <div style="display:flex">${['MG', 'LP', 'SR'].map((x, i) => `<div class="av" style="margin-left:${i ? -8 : 0}px;border:2px solid #fff;${i === 1 ? 'background:#e9f8ef;color:#15803d' : i === 2 ? 'background:#fff4e5;color:#b45309' : ''}">${x}</div>`).join('')}</div>
    <div><b style="font-size:14.5px">3 personas de tu equipo usan ATAR</b><div class="muted" style="font-size:13px">Invitá a compras o calidad para que sigan las solicitudes.</div></div>
    <span class="btn s" style="margin-left:auto">${ic('plus', 16)}Invitar</span>
  </div>
</div>`);

page('11-ayuda', 'ayuda', `<div class="scroll">
  ${header('Ayuda', '¿En qué te podemos ayudar?')}
  <div style="display:grid;grid-template-columns:1.5fr 1fr;gap:18px">
    <div style="display:flex;flex-direction:column;gap:18px">
      <div class="inp ph2" style="height:52px;font-size:15px">${ic('srch')}Buscá una pregunta, por ejemplo “cómo comparo propuestas”</div>
      <div class="pg" style="grid-template-columns:repeat(3,1fr)">${[['plus', 'Pedir cotizaciones', '6 artículos'], ['tag', 'Comparar y elegir', '5 artículos'], ['box', 'Pedidos y entregas', '7 artículos'], ['chat', 'Hablar con proveedores', '4 artículos'], ['gear', 'Mi cuenta y equipo', '8 artículos'], ['help', 'Seguridad y confianza', '3 artículos']].map(([i, t, s]) => `<div class="card" style="padding:16px;display:flex;gap:12px;align-items:center"><div class="si" style="width:42px;height:42px;border-radius:12px;background:#eef3ff;color:#1f5bff;display:flex;align-items:center;justify-content:center">${ic(i)}</div><div><b style="font-size:14px">${t}</b><div class="muted" style="font-size:12.5px">${s}</div></div></div>`).join('')}</div>
      <div class="card"><h3>Preguntas frecuentes</h3>
        ${['¿Pedir una cotización me obliga a comprar?', '¿Cómo sé si un proveedor está verificado?', '¿Puedo enviar la misma solicitud a varios proveedores?', '¿Qué pasa después de elegir una propuesta?', '¿Cómo invito a alguien de mi equipo?'].map((q, i) => `<div class="faq">${q}${ic('chev', 18, `style="${i === 0 ? 'transform:rotate(90deg)' : ''}"`)}</div>${i === 0 ? '<div style="padding:0 20px 16px;font-size:13.5px;color:#5d6781;line-height:1.55">No. Recibís propuestas, las comparás y decidís si querés avanzar con alguna. El pedido recién se emite cuando elegís una propuesta y el proveedor la confirma.</div>' : ''}`).join('')}
      </div>
    </div>
    <div style="display:flex;flex-direction:column;gap:18px">
      <div class="card" style="padding:22px;background:linear-gradient(140deg,#0b1f66,#1f5bff);color:#fff;border:0;position:relative;min-height:200px">
        <img src="${PUB}botatar.png" style="position:absolute;right:12px;bottom:0;width:120px">
        <div style="font-size:19px;font-weight:800">Preguntale a ATARIA</div>
        <div style="font-size:13.5px;color:#c4d4ff;margin-top:6px;max-width:220px;line-height:1.5">Te responde al instante y te guía paso a paso por cualquier pantalla.</div>
        <span class="btn" style="background:#fff;color:#1238d6;margin-top:16px">Abrir chat</span>
      </div>
      <div class="card" style="padding:20px 22px;display:flex;flex-direction:column;gap:14px">
        <div style="font-size:15px;font-weight:800">Hablá con el equipo de ATAR</div>
        ${[['chat', 'WhatsApp', 'Lunes a viernes de 9 a 18 h'], ['file', 'Correo', 'Respondemos en menos de 24 h'], ['help', 'Recorridos guiados', 'Volvé a ver el instructivo de cada pantalla']].map(([i, t, s]) => `<div style="display:flex;gap:12px;align-items:center">${ic(i, 20, 'style="color:#1f5bff"')}<div><b style="font-size:14px">${t}</b><div class="muted" style="font-size:12.5px">${s}</div></div>${ic('chev', 17, 'style="margin-left:auto;color:#9aa3b8"')}</div>`).join('')}
      </div>
    </div>
  </div>
</div>`);

/* ======================= RENDER ======================= */
const html = (p) => `${head}${EXTRA_CSS}</style></head><body>${icons}${aside(p.active)}<main>${topbar}${p.body}</main></body></html>`;
const browser = await chromium.launch({ channel: 'chrome' });
const tab = await browser.newPage({ viewport: { width: 1600, height: 1000 }, deviceScaleFactor: 2 });
const only = process.argv[2];
for (const p of pages) {
  if (only && !p.file.startsWith(only)) continue;
  const f = `${DIR}pages/${p.file}.html`;
  writeFileSync(f, html(p));
  await tab.goto('file://' + f);
  await tab.waitForTimeout(700);
  const over = await tab.evaluate(() => document.querySelector('main').scrollHeight - 1000);
  await tab.screenshot({ path: `${OUT}${p.file}.png` });
  console.log(p.file, over > 0 ? `DESBORDA ${over}px` : 'ok');
}
await browser.close();
