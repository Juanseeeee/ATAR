// Genera las pantallas del panel del cliente con el menú lateral compartido y las exporta a PNG.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { chromium } from 'playwright-core';

const DIR = new URL('.', import.meta.url).pathname;
const OUT = '/Users/nck/ATAR/output/mockups-solicitud-comparador/';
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

/* Header actual de la app (barra azul + navegación), sin menú lateral. */
const appHeader = (active) => {
  const nav = [['inicio', 'Inicio'], ['panel', 'Panel'], ['proveedores', 'Proveedores'], ['solicitudes', 'Mis solicitudes'], ['cotizaciones', 'Cotizaciones'], ['pedidos', 'Mis pedidos'], ['favoritos', 'Favoritos']];
  const W = 'rgba(255,255,255,.35)';
  return `<header style="background:#1847ff;color:#fff;flex:none">
  <div style="height:72px;display:flex;align-items:center;gap:14px;padding:0 28px">
    <div style="display:flex;align-items:center;gap:9px;margin-right:10px"><img src="${PUB}logoatarblanco.png" style="width:30px"><b style="font-size:18px;font-weight:800">ATAR</b></div>
    <div style="flex:1;max-width:820px;height:46px;background:#fff;border-radius:11px;display:flex;align-items:center;overflow:hidden">
      <span style="flex:1;padding:0 16px;color:#7a849c;font-size:15px">¿Qué necesitás comprar para tu empresa?</span>
      <span style="height:100%;background:#0b1530;display:flex;align-items:center;gap:8px;padding:0 20px;font-weight:700;font-size:14.5px">${ic('srch', 18)}Buscar</span></div>
    <span style="margin-left:auto;height:40px;padding:0 16px;border-radius:10px;background:#fff;color:#1238d6;font-weight:700;font-size:14px;display:flex;align-items:center;gap:7px">${ic('plus', 17)}Solicitar cotización</span>
    <span style="height:40px;padding:0 12px;border-radius:10px;border:1px solid ${W};display:flex;align-items:center;gap:7px;font-weight:700;font-size:13.5px"><img src="${PUB}flags/ar.png" style="width:20px;border-radius:2px">AR</span>
    <span style="width:40px;height:40px;border-radius:10px;border:1px solid ${W};display:flex;align-items:center;justify-content:center">${ic('chat', 18)}</span>
    <span style="width:40px;height:40px;border-radius:10px;border:1px solid ${W};display:flex;align-items:center;justify-content:center;position:relative">${ic('bell', 18)}<em style="position:absolute;top:-6px;right:-6px;font-style:normal;font-size:11px;font-weight:800;background:#fff;color:#1238d6;border-radius:9px;padding:1px 6px">5</em></span>
    <span style="height:44px;padding:0 12px 0 6px;border-radius:12px;background:#fff;color:#0b1530;display:flex;align-items:center;gap:9px"><span class="av" style="width:32px;height:32px;font-size:12px">AC</span><span style="line-height:1.15"><b style="font-size:13.5px;display:block">Ana Compras</b><small style="font-size:11.5px;color:#6b7590">Compradora Demo SA</small></span>${ic('chev', 15, 'style="transform:rotate(90deg);margin-left:4px"')}</span>
  </div>
  <nav style="height:44px;display:flex;align-items:stretch;gap:24px;padding:0 28px;border-top:1px solid rgba(255,255,255,.15)">
    ${nav.map(([k, l]) => `<span style="display:flex;align-items:center;font-size:14.5px;font-weight:${k === active ? 800 : 600};color:${k === active ? '#fff' : 'rgba(255,255,255,.82)'};border-bottom:3px solid ${k === active ? '#fff' : 'transparent'}">${l}</span>`).join('')}
  </nav>
</header>`;
};
/* ======================= PÁGINAS ======================= */
const pages = [];
const page = (file, active, body) => pages.push({ file, active, body });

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

const SUPQ = {
  rafia: { n: 'Rafia del Litoral SA', loc: 'Santa Fe', ini: 'RL', c: '#16a34a', bg: '#e9f8ef' },
  env: { n: 'Envapack SA', loc: 'Rosario', logo: 'envapack-sa.svg' },
  metal: { n: 'Proveedor Metal Demo SRL', short: 'Metal Demo SRL', loc: 'Córdoba', logo: 'proveedor-metal-demo-srl.svg' },
};
const lg = (s, size = 46) => `<div class="lg" style="width:${size}px;height:${size}px;flex:none;${s.ini ? `color:${s.c};background:${s.bg}` : ''}">${s.logo ? `<img src="${PUB}logos/${s.logo}" style="width:${size - 10}px">` : s.ini}</div>`;
const verified = `<svg class="ic ver" style="width:15px;height:15px;flex:none"><use href="#check"/></svg>`;
const back = (t) => `<div class="crumb">${ic('chev', 15, 'style="transform:rotate(180deg)"')}Mis solicitudes <span style="color:#b8c0d2">/</span> <b>${t}</b></div>`;
const SPECS = [['Material', 'PP virgen'], ['Capacidad', '750 kg'], ['Tipo de asa', 'Tubular'], ['Boca', 'Faldón'], ['Fondo', 'Descarga total'], ['Liner', 'Suelto'], ['Impresión', 'Cobertura total'], ['Cantidad', '1.000 u.']];
const stepper = (cur) => `<div class="steps" style="justify-content:center">${['Publicada', 'Recibiendo propuestas', 'Comparando', 'Compra asignada', 'Entregado'].map((n, i) => `<div class="stp ${i < cur ? 'ok' : i === cur ? 'cur' : ''}" style="width:150px"><div class="c">${i < cur ? ic('check', 15) : ''}</div>${n}</div>`).join('')}</div>`;

/* ---------- DETALLE A: centro de la solicitud ---------- */
page('detalle-A-centro-de-la-solicitud', 'solicitudes', MORE_CSS + `<div class="scroll">
  ${back('Big Bags - Polipropileno virgen')}
  <div class="card">
    <div style="display:flex;align-items:flex-start;gap:16px;padding:20px 22px 16px">
      <div style="width:64px;height:64px;border-radius:14px;overflow:hidden;flex:none"><img src="${PUB}bigbags.png" style="width:100%;height:100%;object-fit:cover"></div>
      <div><div style="display:flex;gap:8px;align-items:center"><span class="badge b-amber">Comparando propuestas</span><span class="muted" style="font-size:12.5px">SOL-724681 · creada el 23 sep</span></div>
        <h1 style="font-size:26px;font-weight:800;letter-spacing:-.02em;margin-top:6px">Big Bags - Polipropileno virgen</h1></div>
      <div style="margin-left:auto;display:flex;gap:8px"><span class="btn s">${ic('file', 17)}Descargar PDF</span><span class="btn s">Acciones ${ic('chev', 15, 'style="transform:rotate(90deg)"')}</span></div>
    </div>
    <div style="padding:6px 22px 18px">${stepper(2)}</div>
    <div class="facts4"><div>Cantidad<b>1.000 unidades</b></div><div>Entrega<b>Ferré · lo antes posible</b></div><div>Proveedores invitados<b>3 de 3 respondieron</b></div><div>Rango de precios<b>$13,9 M – $15,3 M</b></div></div>
  </div>

  <div class="next">
    <div style="width:250px;flex:none"><h3>Ya podés decidir</h3><p>Recibiste las 3 propuestas. Comparalas lado a lado y asigná la compra cuando estés listo.</p>
      <span class="btn" style="background:#fff;color:#1238d6;margin-top:14px">Abrir comparador ${ic('arr', 16)}</span></div>
    <div class="qmini"><div style="display:flex;justify-content:space-between;align-items:center"><small>Rafia del Litoral SA</small><span class="badge b-green">Mejor precio</span></div><b style="margin-top:6px">$ 13.900.000</b><small>18 días · 50% anticipo</small></div>
    <div class="qmini"><div style="display:flex;justify-content:space-between;align-items:center"><small>Envapack SA</small><span class="badge b-blue">Flete incluido</span></div><b style="margin-top:6px">$ 14.200.000</b><small>12 días · 30 días f. f.</small></div>
    <div class="qmini"><div style="display:flex;justify-content:space-between;align-items:center"><small>Metal Demo SRL</small><span class="badge b-amber">Más rápida</span></div><b style="margin-top:6px">$ 15.300.000</b><small>8 días · contado</small></div>
  </div>

  <div style="display:grid;grid-template-columns:1.7fr 1fr;gap:18px">
    <div style="display:flex;flex-direction:column;gap:18px">
      <div class="card"><h3>Producto solicitado<a>Editar</a></h3><div style="padding:0 20px 18px"><div class="spec">${SPECS.map(([a, b]) => `<div>${a}<b>${b}</b></div>`).join('')}</div></div></div>
      <div class="card"><h3>Entrega y contacto</h3><div style="padding:0 20px 18px"><div class="spec" style="grid-template-columns:repeat(3,1fr)"><div>Dirección<b>Antártida Argentina, Ferré</b></div><div>Fecha<b>Lo antes posible</b></div><div>Contacto en planta<b>Ana Compras</b></div></div></div></div>
    </div>
    <div style="display:flex;flex-direction:column;gap:18px">
      <div class="card"><h3>Proveedores invitados<a>+ Invitar</a></h3>
        ${[['rafia', 'hace 6 h'], ['env', 'hace 1 día'], ['metal', 'hace 18 h']].map(([k, t]) => `<div style="display:flex;gap:11px;align-items:center;padding:11px 20px;border-top:1px solid #e6eaf2">${lg(SUPQ[k], 38)}<div style="flex:1;min-width:0"><b style="font-size:13.5px;display:flex;gap:4px;align-items:center">${SUPQ[k].short ?? SUPQ[k].n}${k !== 'rafia' ? verified : ''}</b><small class="muted" style="font-size:12px">Cotizó ${t}</small></div>${ic('chat', 18, 'style="color:#8a93a8"')}</div>`).join('')}
      </div>
      <div class="card"><h3>Historial<a>Ver todo</a></h3><div style="padding:2px 20px 18px"><div class="tl">
        <div><b>Rafia del Litoral envió su propuesta</b><small>12 nov, 21:15</small></div>
        <div><b>Metal Demo envió su propuesta</b><small>12 nov, 09:15</small></div>
        <div><b>Envapack envió su propuesta</b><small>11 nov, 21:15</small></div>
        <div><b>Publicaste la solicitud</b><small>23 sep, 18:09</small></div>
      </div></div></div>
    </div>
  </div>
</div>`);

/* ---------- DETALLE B: pestañas + selección para comparar ---------- */
const qrow = (k, total, unit, plazo, pago, badges, on) => `<div class="qrow" style="${on ? 'background:#f8faff' : ''}">
  <div class="cb ${on ? 'on' : ''}"></div>
  <div style="display:flex;gap:12px;align-items:center">${lg(SUPQ[k], 44)}<div><b style="font-size:14.5px;display:flex;gap:5px;align-items:center;white-space:nowrap">${SUPQ[k].short ?? SUPQ[k].n}${k !== 'rafia' ? verified : ''}</b><div style="display:flex;gap:5px;margin-top:4px">${badges}</div></div></div>
  <div><div class="lbl">Total</div><div class="val">$ ${total}</div><small class="muted" style="font-size:12px">$ ${unit} por unidad</small></div>
  <div><div class="lbl">Entrega</div><div class="val">${plazo}</div></div>
  <div><div class="lbl">Pago</div><div class="val" style="font-size:13.5px;font-weight:600">${pago}</div></div>
  <div style="display:flex;gap:8px"><span class="btn sm s">${ic('chat', 15)}</span><span class="btn sm s">Ver propuesta</span></div>
</div>`;
page('detalle-B-pestanas-y-seleccion', 'solicitudes', MORE_CSS + `<div class="scroll">
  ${back('Big Bags - Polipropileno virgen')}
  <div style="display:flex;align-items:flex-end;gap:16px">
    <div><div style="display:flex;gap:8px;align-items:center"><span class="badge b-amber">3 propuestas por decidir</span><span class="muted" style="font-size:12.5px">SOL-724681</span></div>
    <h1 style="font-size:28px;font-weight:800;letter-spacing:-.025em;margin-top:6px">Big Bags - Polipropileno virgen</h1>
    <p class="muted" style="font-size:14px;margin-top:3px">1.000 unidades · 750 kg · entrega en Ferré lo antes posible</p></div>
    <div style="margin-left:auto;display:flex;gap:8px"><span class="btn s">Duplicar</span><span class="btn s">Acciones ${ic('chev', 15, 'style="transform:rotate(90deg)"')}</span></div>
  </div>
  <div style="display:grid;grid-template-columns:1fr 330px;gap:18px;align-items:start">
    <div class="card">
      <div class="tabs"><div class="tab">Resumen</div><div class="tab on">Propuestas <em>3</em></div><div class="tab">Mensajes <em>2</em></div><div class="tab">Historial</div>
        <div style="margin-left:auto;align-self:center;font-size:13px;color:#5d6781;display:flex;gap:6px;align-items:center">Ordenar por <b style="color:#0b1530">menor precio</b>${ic('chev', 14, 'style="transform:rotate(90deg)"')}</div></div>
      <div style="padding:14px 20px;display:flex;gap:10px;align-items:center;font-size:13.5px;color:#2b3550;background:#f8f9fc"><img src="${PUB}botatar.png" style="width:30px"><div>La diferencia entre la más barata y la más cara es de <b>$ 1.400.000 (10%)</b>. Envapack es la única con flete incluido.</div></div>
      ${qrow('rafia', '13.900.000', '13.900', '18 días', '50% anticipo, saldo contra entrega', '<span class="badge b-green">Mejor precio</span>', 1)}
      ${qrow('env', '14.200.000', '14.200', '12 días', '30 días fecha factura', '<span class="badge b-blue">Flete incluido</span>', 1)}
      ${qrow('metal', '15.300.000', '15.300', '8 días', 'Contado contra entrega', '<span class="badge b-amber">Más rápida</span><span class="badge b-rose">Ofrece alternativa</span>', 1)}
      <div style="display:flex;align-items:center;gap:14px;padding:14px 20px;border-top:1px solid var(--line);background:#0b1530;color:#fff;border-radius:0 0 16px 16px">
        <b style="font-size:14px">3 propuestas seleccionadas</b><span style="font-size:13px;color:#9aa6c4">Destildá las que no quieras ver en el comparador</span>
        <span class="btn" style="margin-left:auto;background:#fff;color:#1238d6">Comparar seleccionadas ${ic('arr', 16)}</span></div>
    </div>
    <div style="display:flex;flex-direction:column;gap:18px">
      <div class="card"><h3>Lo que pediste<a>Editar</a></h3><div style="padding:0 20px 8px"><div class="kv">${SPECS.map(([a, b]) => `<div><span>${a}</span><b>${b}</b></div>`).join('')}</div></div></div>
      <div class="card"><h3>Entrega</h3><div style="padding:0 20px 8px"><div class="kv"><div><span>Dirección</span><b>Antártida Argentina, Ferré</b></div><div><span>Fecha</span><b>Lo antes posible</b></div><div><span>Contacto</span><b>Ana Compras</b></div></div></div></div>
    </div>
  </div>
</div>`);

/* ---------- COMPARADOR A: tabla de decisión ---------- */
const colHead = (k, badge, sel) => `<th class="${sel ? 'col-sel' : ''}" style="width:24%;background:${sel ? '#f5f8ff' : '#fff'}"><div style="display:flex;gap:11px;align-items:center">${lg(SUPQ[k], 42)}<div><span style="font-size:14.5px;color:#0b1530;font-weight:800;display:flex;gap:4px;align-items:center">${SUPQ[k].short ?? SUPQ[k].n}${k !== 'rafia' ? verified : ''}</span><span style="font-weight:500;font-size:12.5px">${SUPQ[k].loc}</span></div></div><div style="margin-top:10px">${badge}</div></th>`;
const row = (k, cells, cls = []) => `<tr><td class="k">${k}</td>${cells.map((c, i) => `<td class="${[cls[i] || '', i === 0 ? 'col-sel' : ''].join(' ')}">${c}</td>`).join('')}</tr>`;
const grp = (t) => `<tr class="grp"><td colspan="4">${t}</td></tr>`;
page('comparador-A-tabla-de-decision', 'cotizaciones', MORE_CSS + `<div class="scroll">
  <div class="crumb">${ic('chev', 15, 'style="transform:rotate(180deg)"')}Volver a la solicitud <span style="color:#b8c0d2">/</span> <b>Big Bags - Polipropileno virgen</b></div>
  ${header('Comparar propuestas', '3 propuestas para 1.000 big bags de 750 kg · entrega en Ferré', `<span class="btn s" style="gap:10px">Mostrar solo diferencias <span class="toggle"></span></span><span class="btn s">${ic('file', 17)}Exportar</span>`)}
  <div class="hint"><img src="${PUB}botatar.png"><div><b>Resumen de ATARIA:</b> Rafia del Litoral tiene el mejor precio, pero no informa flete. Envapack cuesta $ 300.000 más e incluye el flete a Ferré, así que puede terminar siendo la opción más económica. Metal Demo entrega en 8 días pero pide contado y ofrece un liner distinto al que pediste.</div></div>
  <div class="card cmp2">
    <table>
      <tr><th style="background:#fff;vertical-align:bottom"><span style="font-size:12px">Elegida para revisar:</span><br><span style="color:#0b1530;font-size:13.5px;font-weight:700">Rafia del Litoral</span></th>
        ${colHead('rafia', '<span class="badge b-green">Mejor precio</span>', 1)}${colHead('env', '<span class="badge b-blue">Flete incluido</span>')}${colHead('metal', '<span class="badge b-amber">Más rápida</span>')}</tr>
      ${grp('PRECIO')}
      ${row('Total', ['<b style="font-size:17px">$ 13.900.000</b>', '<b style="font-size:17px">$ 14.200.000</b>', '<b style="font-size:17px">$ 15.300.000</b>'], ['good'])}
      ${row('Precio por unidad', ['$ 13.900', '$ 14.200', '$ 15.300'])}
      ${row('Diferencia con la más barata', ['—', '+ $ 300.000 (2%)', '+ $ 1.400.000 (10%)'], ['', '', 'warn'])}
      ${grp('ENTREGA')}
      ${row('Plazo', ['18 días', '12 días', '8 días'], ['', '', 'good'])}
      ${row('Llegada estimada', ['1 dic', '25 nov', '21 nov'])}
      ${row('Flete a Ferré', ['<span class="muted">No informa</span>', 'Incluido', 'A cargo tuyo'], ['warn', 'good', 'warn'])}
      ${grp('CONDICIONES')}
      ${row('Forma de pago', ['50% anticipo, saldo contra entrega', '30 días fecha factura', 'Contado contra entrega'], ['', 'good', ''])}
      ${row('Pedido mínimo', ['500 u.', '500 u.', '1.000 u.'])}
      ${row('Oferta válida hasta', ['2 dic', '27 nov', '22 nov'])}
      ${grp('PRODUCTO')}
      ${row('Cumple lo que pediste', [`${ic('check', 15, 'style="display:inline;vertical-align:-3px;color:#16a34a"')} Sí`, `${ic('check', 15, 'style="display:inline;vertical-align:-3px;color:#16a34a"')} Sí`, `<span class="badge b-amber">Alternativa</span><div style="font-size:12.5px;margin-top:4px;color:#5d6781">Liner termosellado en lugar de suelto</div>`])}
      ${row('Comentario del proveedor', ['<span style="font-size:13px">Tela 180 g/m², impresión a 4 colores y certificado por lote. Precio sujeto al arte final.</span>', '<span style="font-size:13px">Tela 170 g/m² con UV, 90×90×110 cm.</span>', '<span style="font-size:13px">Entrega más rápida. Flete a cargo del comprador.</span>'])}
      <tr><td></td>${['rafia', 'env', 'metal'].map((k, i) => `<td class="${i === 0 ? 'col-sel' : ''}" style="padding:16px 18px"><div style="display:flex;flex-direction:column;gap:8px"><span class="btn ${i === 0 ? 'p' : 's'}" style="justify-content:center">Asignar compra</span><span class="btn sm s" style="justify-content:center">${ic('chat', 15)}Hacer una pregunta</span></div></td>`).join('')}</tr>
    </table>
  </div>
  <div style="font-size:13px;color:#5d6781;display:flex;gap:8px;align-items:center">${ic('help', 17, 'style="color:#1f5bff"')}Antes de asignar te pedimos confirmar. Al asignar la compra, las otras propuestas quedan rechazadas y se les avisa a los proveedores.</div>
</div>`);

/* ---------- COMPARADOR B: ranking por prioridades ---------- */
const rank = (pos, k, score, total, plazo, pago, pros, cons, top) => `<div class="rank ${top ? 'first' : ''}">
  <div class="pos">${pos}</div>
  <div style="display:flex;gap:12px;align-items:center">${lg(SUPQ[k], 48)}<div><b style="font-size:15.5px;display:flex;gap:5px;align-items:center">${SUPQ[k].n}${k !== 'rafia' ? verified : ''}</b>
    <div style="display:flex;align-items:center;gap:8px;margin-top:6px"><div class="bar" style="width:120px"><i style="width:${score}%;${top ? '' : 'background:#93a5e3'}"></i></div><b style="font-size:13px">${score}/100</b><span class="muted" style="font-size:12px">coincide con tus prioridades</span></div></div></div>
  <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px 14px"><div><div class="lbl" style="font-size:11.5px;color:#8a93a8;font-weight:600">Total</div><b style="font-size:16px;white-space:nowrap">$ ${total}</b></div><div><div style="font-size:11.5px;color:#8a93a8;font-weight:600">Entrega</div><b style="font-size:16px;white-space:nowrap">${plazo}</b></div><div style="grid-column:span 2"><div style="font-size:11.5px;color:#8a93a8;font-weight:600">Pago</div><b style="font-size:13.5px">${pago}</b></div></div>
  <div>${pros.map((x) => `<div class="pc p"><i>+</i>${x}</div>`).join('')}${cons.map((x) => `<div class="pc c"><i>−</i>${x}</div>`).join('')}</div>
  <div style="display:flex;flex-direction:column;gap:8px;width:170px"><span class="btn ${top ? 'p' : 's'}" style="justify-content:center">Asignar compra</span><span class="btn sm s" style="justify-content:center">Ver propuesta completa</span></div>
</div>`;
page('comparador-B-ranking-por-prioridades', 'cotizaciones', MORE_CSS + `<div class="scroll">
  <div class="crumb">${ic('chev', 15, 'style="transform:rotate(180deg)"')}Volver a la solicitud <span style="color:#b8c0d2">/</span> <b>Big Bags - Polipropileno virgen</b></div>
  ${header('¿Cuál te conviene?', 'Ordenamos las 3 propuestas según lo que más te importa en esta compra.', `<span class="btn s">${ic('grid', 17)}Ver como tabla</span>`)}
  <div style="display:grid;grid-template-columns:290px 1fr;gap:18px;align-items:start">
    <div class="side" style="padding:20px">
      <div style="font-size:16px;font-weight:800">Tus prioridades</div><div class="muted" style="font-size:12.5px;margin-top:3px">Mové las barras y el orden se actualiza.</div>
      ${[['Precio', 50], ['Plazo de entrega', 30], ['Condiciones de pago', 20], ['Cumple lo pedido', 40]].map(([n, v]) => `<div style="margin-top:18px"><div style="display:flex;justify-content:space-between;font-size:13.5px;font-weight:700">${n}<span style="color:#1f5bff">${v >= 40 ? 'Alta' : v >= 30 ? 'Media' : 'Baja'}</span></div><div class="slider"><i style="width:${v * 1.6}%"></i><em style="left:${v * 1.6}%"></em></div></div>`).join('')}
      <div style="margin-top:20px;padding-top:16px;border-top:1px solid var(--line);display:flex;flex-direction:column;gap:10px">
        <div style="display:flex;align-items:center;gap:10px;font-size:13.5px;font-weight:600"><span class="toggle"></span>Sumar flete estimado</div>
        <div style="display:flex;align-items:center;gap:10px;font-size:13.5px;font-weight:600"><span class="toggle off"></span>Solo proveedores verificados</div>
      </div>
    </div>
    <div style="display:flex;flex-direction:column;gap:14px">
      <div class="hint" style="align-items:center"><img src="${PUB}botatar.png"><div>Con <b>flete estimado de $ 450.000</b> a Ferré, Envapack pasa a ser la más económica: <b>$ 14.200.000</b> contra <b>$ 14.350.000</b> de Rafia del Litoral.</div></div>
      ${rank(1, 'env', 86, '14.200.000', '12 días', '30 días fecha factura', ['Flete incluido a Ferré', 'Mejor financiación', 'Proveedor verificado'], ['Tela de 170 g/m² (pediste sin gramaje)'], 1)}
      ${rank(2, 'rafia', 78, '13.900.000', '18 días', '50% anticipo y saldo contra entrega', ['Precio más bajo', 'Impresión 4 colores y certificado por lote'], ['No informa flete', 'Entrega más lenta']) }
      ${rank(3, 'metal', 61, '15.300.000', '8 días', 'Contado contra entrega', ['Entrega en 8 días'], ['10% más cara', 'Liner distinto al pedido', 'Flete a tu cargo'])}
      <div style="font-size:13px;color:#5d6781;display:flex;gap:8px;align-items:center;margin-top:4px">${ic('help', 17, 'style="color:#1f5bff"')}El puntaje es una ayuda para ordenar, no una recomendación de compra. Vos decidís a quién asignar y confirmás antes de hacerlo.</div>
    </div>
  </div>
</div>`);

/* ======================= RENDER ======================= */
const html = (p) => `${head}${EXTRA_CSS}body{height:auto;min-height:1000px;overflow:visible} .scroll{padding:24px 32px 36px}</style></head><body>${icons}<main>${appHeader(p.active)}${p.body}</main></body></html>`;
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
