// Genera las pantallas del panel del cliente con el menú lateral compartido y las exporta a PNG.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { chromium } from 'playwright-core';

const DIR = new URL('.', import.meta.url).pathname;
const OUT = '/Users/nck/ATAR/output/mockups-iniciar-cotizacion/';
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
  <div class="me"><div class="av">AC</div><div><b>Ana Compras</b><small>Compradora Demo SA</small></div>${ic('dots', 18)}</div>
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


const MORE_CSS = `<style>
  .crumb { font-size:13.5px; color:#5d6781; display:flex; align-items:center; gap:6px; font-weight:600; }
  .crumb b { color:var(--ink); }
  .kv { display:grid; gap:0; }
  .kv div { display:flex; justify-content:space-between; gap:12px; font-size:13.5px; padding:9px 0; border-bottom:1px solid #eef1f6; }
  .kv div:last-child { border-bottom:0; } .kv span { color:#6b7590; } .kv b { text-align:right; }
  .spec { display:grid; grid-template-columns:repeat(4,1fr); gap:10px; }
  .spec div { background:#f6f8fc; border-radius:10px; padding:10px 12px; font-size:12px; color:#6b7590; font-weight:600; }
  .spec div b { display:block; color:var(--ink); font-size:14px; margin-top:2px; }
  .facts4 { display:grid; grid-template-columns:repeat(4,1fr); border-top:1px solid var(--line); }
  .facts4 div { padding:14px 22px; border-right:1px solid var(--line); font-size:12.5px; color:#6b7590; font-weight:600; }
  .facts4 div:last-child { border-right:0; } .facts4 b { display:block; font-size:15px; color:var(--ink); margin-top:3px; }
  .badge { display:inline-flex; align-items:center; gap:4px; font-size:11.5px; font-weight:700; padding:3px 8px; border-radius:20px; white-space:nowrap; }
  .b-green { background:#e9f8ef; color:#15803d; } .b-blue { background:#eef3ff; color:#1238d6; } .b-amber { background:#fff4e5; color:#b45309; } .b-grey { background:#f1f3f8; color:#46506a; } .b-rose { background:#fdeef3; color:#be123c; }
  .next { border-radius:16px; padding:20px 24px; background:linear-gradient(120deg,#0b1f66,#1f5bff); color:#fff; display:flex; align-items:center; gap:20px; }
  .next h3 { font-size:19px; font-weight:800; } .next p { font-size:13.5px; color:#c4d4ff; margin-top:3px; }
  .qmini { flex:1; background:rgba(255,255,255,.1); border:1px solid rgba(255,255,255,.18); border-radius:12px; padding:11px 13px; }
  .qmini b { display:block; font-size:16px; } .qmini small { font-size:12px; color:#c4d4ff; }
  .qrow { display:grid; grid-template-columns:26px 1.6fr 1fr .8fr 1.3fr auto; gap:16px; align-items:center; padding:16px 20px; border-top:1px solid #e6eaf2; }
  .qrow .cb { width:20px; height:20px; border-radius:6px; border:2px solid #b8c0d2; }
  .qrow .cb.on { background:var(--blue) url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='white' stroke-width='3.5' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m5 12 4.5 4.5L19 7'/%3E%3C/svg%3E") center/13px no-repeat; border-color:var(--blue); }
  .qrow .lbl { font-size:11.5px; color:#8a93a8; font-weight:600; } .qrow .val { font-size:14.5px; font-weight:700; margin-top:2px; }
  .tl { position:relative; padding-left:22px; }
  .tl::before { content:''; position:absolute; left:6px; top:6px; bottom:6px; width:2px; background:#e3e8f2; }
  .tl div { position:relative; padding:0 0 14px; font-size:13px; } .tl div:last-child { padding-bottom:0; }
  .tl div::before { content:''; position:absolute; left:-21px; top:4px; width:10px; height:10px; border-radius:50%; background:#fff; border:2.5px solid var(--blue); }
  .tl b { display:block; font-size:13.5px; } .tl small { color:#8a93a8; font-size:12px; }
  .cmp2 th, .cmp2 td { text-align:left; vertical-align:top; }
  .cmp2 td { padding:13px 18px; font-size:14px; } .cmp2 th { padding:16px 18px; }
  .cmp2 .grp td { background:#f8f9fc; font-size:11.5px; font-weight:700; color:#7a849c; padding:8px 18px; letter-spacing:.02em; }
  .cmp2 td.k { color:#5d6781; font-weight:600; width:210px; }
  .cmp2 td.good { color:#15803d; font-weight:700; } .cmp2 td.good b { color:#15803d; }
  .cmp2 td.warn { color:#b45309; }
  .cmp2 .col-sel { background:#f5f8ff; }
  .hint { display:flex; gap:12px; align-items:flex-start; border-radius:14px; padding:14px 18px; background:#fff; border:1px solid #c4d4ff; font-size:13.5px; line-height:1.5; color:#2b3550; }
  .hint img { width:42px; flex:none; }
  .toggle { width:38px; height:22px; border-radius:11px; background:var(--blue); position:relative; flex:none; } .toggle::after { content:''; position:absolute; right:3px; top:3px; width:16px; height:16px; border-radius:50%; background:#fff; }
  .toggle.off { background:#cfd6e4; } .toggle.off::after { right:auto; left:3px; }
  .slider { height:6px; border-radius:3px; background:#e3e8f2; position:relative; margin:10px 0 4px; }
  .slider i { position:absolute; left:0; top:0; bottom:0; border-radius:3px; background:var(--blue); }
  .slider em { position:absolute; top:50%; width:18px; height:18px; margin:-9px 0 0 -9px; border-radius:50%; background:#fff; border:3px solid var(--blue); box-shadow:0 2px 6px rgba(31,91,255,.3); }
  .rank { background:#fff; border:1px solid var(--line); border-radius:16px; padding:18px 20px; display:grid; grid-template-columns:44px 1.35fr 1.05fr 1fr 170px; gap:20px; align-items:center; flex-shrink:0; }
  .rank.first { border:2px solid var(--blue); box-shadow:0 8px 24px rgba(31,91,255,.12); }
  .rank .pos { width:40px; height:40px; border-radius:50%; background:#f1f3f8; font-size:17px; font-weight:800; display:flex; align-items:center; justify-content:center; color:#46506a; }
  .rank.first .pos { background:var(--blue); color:#fff; }
  .pc { font-size:13px; line-height:1.4; display:flex; gap:6px; color:#2b3550; padding:2px 0; } .pc i { font-style:normal; font-weight:800; width:12px; flex:none; }
  .pc.p i { color:#16a34a; } .pc.c i { color:#e11d48; }
</style>`;
/* ======================= PÁGINAS: INICIAR COTIZACIÓN ======================= */
const pages = [];
const page = (file, active, body) => pages.push({ file, active, body });

const CSS4 = `<style>
  .inp { white-space:nowrap; overflow:hidden; }
  .ent { background:#fff; border:1px solid var(--line); border-radius:18px; padding:22px; display:flex; flex-direction:column; gap:10px; position:relative; }
  .ent.main { border:2px solid var(--blue); box-shadow:0 10px 30px rgba(31,91,255,.12); }
  .ent .ico { width:52px; height:52px; border-radius:14px; display:flex; align-items:center; justify-content:center; }
  .ent h3 { font-size:18px; font-weight:800; letter-spacing:-.015em; } .ent p { font-size:13.5px; color:#5d6781; line-height:1.5; }
  .ent .go { margin-top:auto; font-size:14px; font-weight:700; color:var(--blue); display:flex; align-items:center; gap:6px; }
  .rec { display:flex; align-items:center; gap:12px; padding:12px 18px; border-top:1px solid #e6eaf2; font-size:13.5px; }
  .rec img { width:42px; height:42px; border-radius:10px; object-fit:cover; }
  .vstep { display:flex; gap:12px; align-items:flex-start; padding:10px 0; position:relative; }
  .vstep .c { width:28px; height:28px; border-radius:50%; flex:none; border:2px solid #cfd6e4; background:#fff; display:flex; align-items:center; justify-content:center; font-size:12.5px; font-weight:800; color:#8a93a8; z-index:1; }
  .vstep.ok .c { background:var(--blue); border-color:var(--blue); color:#fff; } .vstep.cur .c { border-color:var(--blue); color:var(--blue); box-shadow:0 0 0 4px #dfe8ff; }
  .vstep b { font-size:14px; display:block; } .vstep small { font-size:12.5px; color:#7a849c; }
  .vstep:not(:last-child)::after { content:''; position:absolute; left:13px; top:40px; bottom:-8px; width:2px; background:#e3e8f2; }
  .vstep.ok:not(:last-child)::after { background:var(--blue); }
  .line { display:grid; grid-template-columns:52px 1.4fr 1fr 1fr 34px; gap:14px; align-items:center; padding:12px 16px; border:1px solid var(--line); border-radius:14px; background:#fff; }
  .line img { width:52px; height:52px; object-fit:contain; background:#f4f6fb; border-radius:12px; padding:4px; }
  .line.open { border:2px solid var(--blue); grid-template-columns:52px 1fr 34px; }
  .cart { display:flex; gap:10px; align-items:center; padding:10px 0; border-bottom:1px solid #eef1f6; font-size:13.5px; }
  .cart img { width:40px; height:40px; object-fit:contain; background:#f4f6fb; border-radius:10px; padding:3px; }
  .seg { display:flex; background:#eef1f7; border-radius:11px; padding:4px; gap:4px; }
  .seg span { flex:1; text-align:center; padding:8px 10px; border-radius:8px; font-size:13px; font-weight:600; color:#46506a; white-space:nowrap; }
  .seg span.on { background:#fff; color:var(--blue-d); box-shadow:0 1px 3px rgba(15,23,42,.12); }
  .sup-pick { display:flex; align-items:center; gap:11px; padding:11px 14px; border:1.5px solid var(--line); border-radius:13px; background:#fff; }
  .sup-pick.on { border-color:var(--blue); background:#f7f9ff; }
  .tick { width:20px; height:20px; border-radius:6px; border:2px solid #b8c0d2; flex:none; margin-left:auto; }
  .tick.on { background:var(--blue) url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='white' stroke-width='3.5' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m5 12 4.5 4.5L19 7'/%3E%3C/svg%3E") center/13px no-repeat; border-color:var(--blue); }
  .sec { background:#fff; border:1px solid var(--line); border-radius:16px; padding:18px 20px; }
  .sec h3 { font-size:16px; font-weight:800; display:flex; align-items:center; gap:10px; margin-bottom:12px; }
  .sec h3 .n { width:26px; height:26px; border-radius:50%; background:var(--blue); color:#fff; font-size:13px; display:flex; align-items:center; justify-content:center; }
  .sec h3 .n.done { background:#16a34a; }
  .msg { max-width:80%; padding:11px 14px; border-radius:14px; font-size:14px; line-height:1.5; }
  .msg.bot { background:#fff; border:1px solid var(--line); border-top-left-radius:4px; }
  .msg.me { background:var(--blue); color:#fff; margin-left:auto; border-top-right-radius:4px; }
  .quick { display:flex; gap:8px; flex-wrap:wrap; } .quick span { border:1.5px solid #c4d4ff; color:#1238d6; background:#fff; border-radius:18px; padding:6px 12px; font-size:13px; font-weight:600; }
  .draft-row { display:flex; justify-content:space-between; gap:10px; font-size:13px; padding:7px 0; border-bottom:1px solid #eef1f6; }
  .draft-row span { color:#6b7590; } .draft-row b.fill { background:#fff6d6; border-radius:4px; padding:0 4px; }
  .pend { color:#b8c0d2 !important; font-weight:600; font-style:italic; }
</style>`;

const IMG = { bb: `${PUB}categorias/ico-bigbags.png`, bol: `${PUB}categorias/ico-bolsas.png`, tel: `${PUB}categorias/ico-telas.png` };
const PRODS = [
  { img: IMG.bb, n: 'Big bags', q: '1.000 unidades', spec: '1.000 kg · asa cruzada · faldón · descarga total', ok: true },
  { img: IMG.bol, n: 'Bolsas PP', q: '5.000 unidades', spec: '50×80 cm · 70 g · laminado 1 cara', ok: true },
  { img: IMG.tel, n: 'Tela tubular', q: '2.000 metros', spec: 'Faltan 2 datos', ok: false },
];
const SUPS = [
  ['env', 'Envapack SA', 'Rosario · Big bags, bolsas', true, 'Responde en ~1 día'],
  ['rafia', 'Rafia del Litoral SA', 'Santa Fe · Big bags, telas', true, 'Responde en ~6 h'],
  ['metal', 'Proveedor Metal Demo SRL', 'Córdoba · Big bags, maquinaria', true, 'Responde en ~1 día'],
  ['tp', 'Tejidos del Plata', 'Buenos Aires · Telas tubulares', false, 'Nuevo en ATAR'],
];
const SUPLG = { env: { logo: 'envapack-sa.svg' }, metal: { logo: 'proveedor-metal-demo-srl.svg' }, rafia: { ini: 'RL', c: '#b45309', bg: '#fff4e5' }, tp: { ini: 'TP', c: '#0e7490', bg: '#e6f6fa' } };
const slg = (k, size = 40) => { const s = SUPLG[k]; return `<div class="lg" style="width:${size}px;height:${size}px;flex:none;${s.ini ? `color:${s.c};background:${s.bg}` : ''}">${s.logo ? `<img src="${PUB}logos/${s.logo}" style="width:${size - 10}px">` : s.ini}</div>`; };
const chev = (r = 90) => ic('chev', 15, `style="margin-left:auto;transform:rotate(${r}deg);color:#8a93a8"`);

/* ---------- 0. ENTRADA: ¿cómo querés empezar? ---------- */
page('0-entrada-como-empezar', 'nueva', MORE_CSS + CSS4 + `<div class="scroll">
  ${header('Nueva solicitud de cotización', 'Elegí cómo querés empezar. Podés pedir varios productos en la misma solicitud.')}
  <div style="display:grid;grid-template-columns:1.25fr 1fr 1fr 1fr;gap:16px">
    <div class="ent main"><span class="badge b-blue" style="position:absolute;top:-11px;left:20px;background:#1f5bff;color:#fff">Más usado</span>
      <div class="ico" style="background:#eef3ff;color:#1f5bff">${ic('grid', 26)}</div><h3>Elegir del catálogo</h3>
      <p>Buscá los productos, completá las medidas y sumalos a la solicitud. Ideal si sabés qué necesitás.</p>
      <div style="display:flex;gap:8px;margin:6px 0">${[IMG.bb, IMG.bol, IMG.tel, `${PUB}categorias/ico-hilos.png`].map((s) => `<img src="${s}" style="width:46px;height:46px;object-fit:contain;background:#f4f6fb;border-radius:10px;padding:3px">`).join('')}</div>
      <span class="go">Empezar ${ic('arr', 16)}</span></div>
    <div class="ent"><div class="ico" style="background:#f3f0ff;color:#6440e8"><img src="${PUB}botatar.png" style="width:40px"></div><h3>Contárselo a ATARIA</h3>
      <p>Escribí o dictá lo que necesitás con tus palabras y ATARIA arma la solicitud por vos.</p><span class="go">Hablar con ATARIA ${ic('arr', 16)}</span></div>
    <div class="ent"><div class="ico" style="background:#e9f8ef;color:#16a34a">${ic('file', 26)}</div><h3>Subir una planilla o PDF</h3>
      <p>Cargá tu pedido en Excel, PDF o una foto de la orden y lo convertimos en productos.</p><span class="go">Subir archivo ${ic('arr', 16)}</span></div>
    <div class="ent"><div class="ico" style="background:#fff4e5;color:#d97706">${ic('plus', 26)}</div><h3>Producto a medida</h3>
      <p>¿No está en el catálogo? Describilo y adjuntá un plano o muestra. Lo reciben quienes pueden fabricarlo.</p><span class="go">Describir ${ic('arr', 16)}</span></div>
  </div>
  <div style="display:grid;grid-template-columns:1.6fr 1fr;gap:18px">
    <div class="card"><h3>Repetir un pedido anterior<a>Ver todos</a></h3>
      ${[['bigbags.png', 'Big Bags - Polipropileno virgen', '1.000 u. · asignada a Rafia del Litoral · oct 2026'], ['sacos.png', 'Solicitud de 3 productos', 'Big bags, bolsas PP · asignada a Metal Demo · sep 2026'], ['hilomulti.png', 'Hilo multifilamento PP', '1.200 kg · entregado · ago 2026']].map(([img, t, s]) => `<div class="rec"><img src="${PUB}${img}"><div style="flex:1"><b>${t}</b><div class="muted" style="font-size:12.5px">${s}</div></div><span class="btn sm s">${ic('box', 15)}Repetir</span></div>`).join('')}
    </div>
    <div class="card" style="padding:20px 22px;background:linear-gradient(140deg,#0b1f66,#1f5bff);color:#fff;border:0">
      <div style="font-size:17px;font-weight:800">Cómo funciona</div>
      ${[['1', 'Armás la solicitud', 'Uno o varios productos, con sus medidas y la entrega.'], ['2', 'Elegís proveedores', 'Te sugerimos los que trabajan esos productos.'], ['3', 'Comparás propuestas', 'Sin compromiso: decidís si comprás y a quién.']].map(([n, t, d]) => `<div style="display:flex;gap:12px;margin-top:14px"><span style="width:28px;height:28px;border-radius:50%;background:rgba(255,255,255,.18);display:flex;align-items:center;justify-content:center;font-weight:800;font-size:13px;flex:none">${n}</span><div><b style="font-size:14px">${t}</b><div style="font-size:13px;color:#c4d4ff;margin-top:2px">${d}</div></div></div>`).join('')}
    </div>
  </div>
</div>`);

/* ---------- A. ASISTENTE POR PASOS con pasos verticales y carrito ---------- */
page('A-asistente-por-pasos', 'nueva', MORE_CSS + CSS4 + `<div class="scroll">
  <div class="crumb">${ic('chev', 15, 'style="transform:rotate(180deg)"')}Nueva solicitud <span style="color:#b8c0d2">/</span> <b>Especificaciones</b></div>
  <div style="display:grid;grid-template-columns:230px 1fr 320px;gap:18px;align-items:start">
    <div class="side" style="padding:16px 18px">
      ${[['ok', 'Productos', '3 agregados'], ['cur', 'Especificaciones', '2 de 3 completos'], ['', 'Entrega', 'Dónde y cuándo'], ['', 'Proveedores', 'A quién se la mandás'], ['', 'Revisar y enviar', '']].map(([st, t, d], i) => `<div class="vstep ${st}"><span class="c">${st === 'ok' ? ic('check', 14) : i + 1}</span><div><b>${t}</b><small>${d}</small></div></div>`).join('')}
      <div style="margin-top:12px;padding-top:12px;border-top:1px solid var(--line);font-size:12.5px;color:#6b7590;display:flex;gap:6px;align-items:center">${ic('check', 15, 'style="color:#16a34a"')}Borrador guardado hace 1 min</div>
    </div>
    <div style="display:flex;flex-direction:column;gap:12px">
      <div><h1 style="font-size:24px;font-weight:800;letter-spacing:-.02em">Completá las especificaciones</h1><p class="muted" style="font-size:14px;margin-top:3px">Cuanto más detalle, más precisas las propuestas. Lo que no sepas, dejalo en "a definir".</p></div>
      ${PRODS.slice(0, 2).map((p) => `<div class="line"><img src="${p.img}"><div><b style="font-size:14.5px">${p.n}</b><div class="muted" style="font-size:12.5px">${p.spec}</div></div><div><b style="font-size:14px">${p.q}</b></div><div><span class="badge b-green">${ic('check', 13)}Completo</span></div>${ic('chev', 18, 'style="color:#8a93a8"')}</div>`).join('')}
      <div class="line open" style="align-items:start"><img src="${IMG.tel}"><div>
        <div style="display:flex;align-items:center;gap:10px"><b style="font-size:15px">Tela tubular</b><span class="badge b-amber">Faltan 2 datos</span></div>
        <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:12px;margin-top:12px">
          <div class="field"><label>Cantidad</label><div class="inp">2.000 <span class="muted" style="margin-left:auto;font-size:13px;display:flex;align-items:center;gap:4px">metros ${ic('chev', 14, 'style="transform:rotate(90deg)"')}</span></div></div>
          <div class="field"><label>Ancho</label><div class="inp foc">60 cm</div></div>
          <div class="field"><label>Gramaje <span style="color:#b45309">*</span></label><div class="inp ph2">Ej.: 90 g/m²</div></div>
          <div class="field"><label>Laminado</label><div class="seg"><span class="on">Sin laminar</span><span>1 cara</span><span>2 caras</span></div></div>
          <div class="field"><label>Color <span style="color:#b45309">*</span></label><div class="inp ph2">Elegí ${chev()}</div></div>
          <div class="field"><label>Tratamiento UV</label><div class="seg"><span>Sí</span><span class="on">No</span><span>A definir</span></div></div>
        </div>
        <div class="field" style="margin-top:12px"><label>Comentarios para el proveedor</label><div class="inp" style="color:#8a93a8">Opcional: uso, plano, muestra…</div></div>
      </div>${ic('chev', 18, 'style="color:#8a93a8;transform:rotate(-90deg)"')}</div>
      <div style="display:flex;gap:10px;justify-content:space-between;margin-top:4px"><span class="btn s">${ic('chev', 15, 'style="transform:rotate(180deg)"')}Productos</span><span class="btn p">Continuar a entrega ${ic('arr', 16)}</span></div>
    </div>
    <div style="display:flex;flex-direction:column;gap:14px">
      <div class="side"><div style="display:flex;justify-content:space-between;align-items:center"><b style="font-size:15px">Tu solicitud</b><a style="font-size:13px;font-weight:600;color:#1f5bff">+ Agregar</a></div>
        ${PRODS.map((p) => `<div class="cart"><img src="${p.img}"><div style="flex:1"><b>${p.n}</b><div class="muted" style="font-size:12px">${p.q}</div></div>${p.ok ? ic('check', 17, 'style="color:#16a34a"') : '<span class="badge b-amber">2</span>'}</div>`).join('')}
        <div style="font-size:13px;color:#3b4560;margin-top:12px;display:flex;gap:8px;align-items:center">${ic('bld', 18, 'style="color:#1f5bff"')}<span><b>9 proveedores</b> trabajan estos productos</span></div>
      </div>
      <div class="hint" style="padding:14px 16px;border-radius:14px;background:#fff;border:1px solid #c4d4ff;display:flex;gap:10px;font-size:13px;line-height:1.5"><img src="${PUB}botatar.png" style="width:36px;height:36px"><div><b>¿No sabés el gramaje?</b> Para tela tubular de big bags se usa entre 80 y 100 g/m². <a style="color:#1f5bff;font-weight:600">Usar 90 g/m²</a></div></div>
    </div>
  </div>
</div>`);

/* ---------- B. UNA SOLA PÁGINA con secciones y resumen fijo ---------- */
page('B-una-sola-pagina', 'nueva', MORE_CSS + CSS4 + `<div class="scroll">
  ${header('Nueva solicitud de cotización', 'Todo en una página: completá las secciones en el orden que quieras.', `<span class="btn s">Guardar borrador</span>`)}
  <div style="display:grid;grid-template-columns:1fr 330px;gap:18px;align-items:start">
    <div style="display:flex;flex-direction:column;gap:14px">
      <div class="sec"><h3><span class="n">1</span>Productos <span class="muted" style="font-size:13px;font-weight:600">3</span><span class="btn sm s" style="margin-left:auto">${ic('plus', 15)}Agregar producto</span></h3>
        <table style="font-size:13.5px"><tr><th style="padding:8px 12px">Producto</th><th style="padding:8px 12px">Especificaciones</th><th style="padding:8px 12px">Cantidad</th><th style="padding:8px 12px"></th></tr>
        ${PRODS.map((p) => `<tr><td style="padding:10px 12px"><div style="display:flex;gap:10px;align-items:center"><img src="${p.img}" style="width:38px;height:38px;object-fit:contain;background:#f4f6fb;border-radius:9px;padding:3px"><b>${p.n}</b></div></td><td style="padding:10px 12px;${p.ok ? 'color:#5d6781' : 'color:#b45309;font-weight:700'}">${p.spec}</td><td style="padding:10px 12px"><b>${p.q}</b></td><td style="padding:10px 12px;text-align:right"><span style="color:#1f5bff;font-weight:600">${p.ok ? 'Editar' : 'Completar'}</span></td></tr>`).join('')}
        </table></div>
      <div class="sec"><h3><span class="n">2</span>Entrega</h3>
        <div style="display:grid;grid-template-columns:1.3fr 1fr 1fr;gap:12px">
          <div class="field"><label>Dirección de entrega</label><div class="inp">${ic('home', 17, 'style="color:#8a93a8"')}Planta Ferré · Antártida Argentina ${chev()}</div></div>
          <div class="field"><label>¿Para cuándo?</label><div class="seg"><span class="on">Lo antes posible</span><span>Fecha</span></div></div>
          <div class="field"><label>Contacto en planta</label><div class="inp">Ana Compras</div></div>
        </div></div>
      <div class="sec"><h3><span class="n">3</span>Proveedores<span class="muted" style="font-size:13px;font-weight:600;margin-left:4px">Te sugerimos los que trabajan tus productos</span></h3>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
          ${SUPS.map(([k, n, d, on, r]) => `<div class="sup-pick ${on ? 'on' : ''}">${slg(k, 38)}<div style="min-width:0"><b style="font-size:13.5px">${n}</b><div class="muted" style="font-size:12px">${d} · ${r}</div></div><span class="tick ${on ? 'on' : ''}"></span></div>`).join('')}
        </div>
        <div style="display:flex;align-items:center;gap:10px;margin-top:12px;font-size:13.5px;font-weight:600"><span class="toggle off"></span>Publicarla también para otros proveedores verificados del rubro</div>
      </div>
    </div>
    <div class="side" style="padding:18px 20px">
      <b style="font-size:16px">Resumen</b>
      <div class="kv" style="margin-top:8px">${[['Productos', '3'], ['Entrega', 'Ferré · lo antes posible'], ['Proveedores', '3 elegidos']].map(([a, b]) => `<div class="draft-row"><span>${a}</span><b>${b}</b></div>`).join('')}</div>
      <div style="margin-top:14px;display:flex;flex-direction:column;gap:8px">
        ${[['Productos cargados', 1], ['Especificaciones completas', 0, 'Falta 1 producto'], ['Entrega definida', 1], ['Proveedores elegidos', 1]].map(([t, ok, w]) => `<div style="display:flex;gap:8px;align-items:center;font-size:13.5px">${ok ? ic('check', 17, 'style="color:#16a34a"') : '<span style="width:17px;height:17px;border-radius:50%;border:2px solid #f59e0b;flex:none"></span>'}<span>${t}${w ? `<span style="display:block;font-size:12px;color:#b45309">${w}</span>` : ''}</span></div>`).join('')}
      </div>
      <span class="btn p" style="width:100%;justify-content:center;margin-top:16px;opacity:.55">Enviar a 3 proveedores</span>
      <div class="muted" style="font-size:12px;margin-top:8px;text-align:center">Completá la tela tubular para enviar.</div>
      <div style="font-size:12.5px;color:#5d6781;margin-top:14px;padding-top:12px;border-top:1px solid var(--line);line-height:1.5">Enviar la solicitud no te compromete a comprar: recibís propuestas y decidís después.</div>
    </div>
  </div>
</div>`);

/* ---------- C. CONVERSACIONAL con ATARIA + borrador en vivo ---------- */
page('C-conversacional-ataria', 'nueva', MORE_CSS + CSS4 + `<div style="flex:1;display:grid;grid-template-columns:1fr 400px;min-height:0">
  <div style="display:flex;flex-direction:column;background:#f4f6fb">
    <div style="padding:16px 28px;display:flex;align-items:center;gap:12px;background:#fff;border-bottom:1px solid var(--line)"><img src="${PUB}botatar.png" style="width:40px"><div><b style="font-size:16px">Nueva solicitud con ATARIA</b><div class="muted" style="font-size:12.5px">Contale qué necesitás y armamos la solicitud juntos. Podés editar todo a la derecha.</div></div><span class="btn sm s" style="margin-left:auto">Prefiero el formulario</span></div>
    <div style="flex:1;padding:22px 28px;display:flex;flex-direction:column;gap:12px">
      <div class="msg bot">¡Hola Ana! ¿Qué necesitás cotizar?</div>
      <div class="msg me">Necesito 1000 big bags de 1 tonelada con asa cruzada, 5000 bolsas de 50x80 y 2000 metros de tela tubular de 60 cm, para la planta de Ferré lo antes posible</div>
      <div class="msg bot">Perfecto, sumé los 3 productos a la solicitud 👉 Para la <b>tela tubular</b> me faltan dos datos: ¿qué <b>gramaje</b> y qué <b>color</b> necesitás?
        <div class="quick" style="margin-top:10px"><span>80 g/m²</span><span>90 g/m²</span><span>100 g/m²</span><span>No sé, recomendame</span></div></div>
      <div class="msg me">90, blanca</div>
      <div class="msg bot">Listo ✅ Ya está todo completo. Te sugiero estos proveedores porque trabajan los 3 productos: <b>Envapack</b>, <b>Rafia del Litoral</b> y <b>Metal Demo</b>. ¿Se la mandamos a ellos?
        <div class="quick" style="margin-top:10px"><span>Sí, enviar a los 3</span><span>Quiero elegir</span><span>Sumar más proveedores</span></div></div>
    </div>
    <div style="padding:14px 28px 20px;background:#fff;border-top:1px solid var(--line);display:flex;gap:10px;align-items:center">
      <span class="btn s" style="width:44px;padding:0;justify-content:center">${ic('file', 18)}</span>
      <div class="inp ph2" style="flex:1;height:48px">Escribí o pegá tu pedido…</div>
      <span class="btn p" style="width:48px;height:48px;padding:0;justify-content:center">${ic('arr', 18)}</span></div>
  </div>
  <div style="background:#fff;border-left:1px solid var(--line);padding:20px 22px;display:flex;flex-direction:column;gap:12px">
    <div style="display:flex;align-items:center;gap:8px"><b style="font-size:16px">Borrador de la solicitud</b><span class="badge b-amber" style="margin-left:auto">Falta confirmar proveedores</span></div>
    ${PRODS.map((p, i) => `<div style="border:1px solid var(--line);border-radius:12px;padding:10px 12px;display:flex;gap:10px;${i === 2 ? 'background:#fffcf0;border-color:#f5d76e' : ''}"><img src="${p.img}" style="width:38px;height:38px;object-fit:contain;background:#f4f6fb;border-radius:9px;padding:3px"><div style="flex:1;min-width:0"><div style="display:flex;justify-content:space-between"><b style="font-size:13.5px">${p.n}</b><b style="font-size:13px">${p.q}</b></div><div class="muted" style="font-size:12px">${i === 2 ? '60 cm · <b class="fill" style="color:#0b1530;background:#fff1b8;padding:0 3px;border-radius:3px">90 g/m²</b> · <b style="color:#0b1530;background:#fff1b8;padding:0 3px;border-radius:3px">blanca</b> · sin laminar' : p.spec}</div></div>${ic('chev', 16, 'style="color:#8a93a8;align-self:center"')}</div>`).join('')}
    <div class="draft-row" style="margin-top:4px"><span>Entrega</span><b>Ferré · lo antes posible</b></div>
    <div class="draft-row"><span>Contacto</span><b>Ana Compras</b></div>
    <div class="draft-row"><span>Proveedores</span><b class="pend">A confirmar</b></div>
    <div style="display:flex;gap:6px;margin-top:4px">${['env', 'rafia', 'metal'].map((k) => slg(k, 34)).join('')}</div>
    <span class="btn p" style="justify-content:center;margin-top:auto">Revisar y enviar</span>
    <div class="muted" style="font-size:12px;text-align:center">Nada se envía hasta que lo confirmes.</div>
  </div>
</div>`);


/* ======================= RENDER ======================= */
const html = (p) => `${head}${EXTRA_CSS}body{height:auto;min-height:1000px;overflow:visible}</style></head><body>${icons}${aside(p.active)}<main>${topbar}${p.body}</main></body></html>`;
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
  await tab.screenshot({ path: `${OUT}${p.file}.png`, fullPage: true });
  console.log(p.file, over > 0 ? `DESBORDA ${over}px` : 'ok');
}
await browser.close();
