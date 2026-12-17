import { api, TIPOS } from './api.js';
import { cargarModelos, abrirCamara, cerrarCamara, capturarMuestras } from './rostro.js';

const $ = (id) => document.getElementById(id);
let clave = sessionStorage.getItem('adminClave') || localStorage.getItem('adminClave') || '';
let datos = null;

function cargando(t) { $('cargando').hidden = !t; if (t) $('cargandoT').textContent = t; }
function msg(el, clase, t) { el.hidden = !t; el.className = 'msg ' + (clase || ''); el.textContent = t || ''; }
function el(tag, props = {}, ...hijos) {
  const e = document.createElement(tag);
  Object.entries(props).forEach(([k, v]) => { if (k === 'class') e.className = v; else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (v !== undefined && v !== null) e[k] = v; });
  hijos.flat().forEach((h) => e.append(h instanceof Node ? h : document.createTextNode(String(h ?? ''))));
  return e;
}
const chip = (txt, cls) => el('span', { class: 'chip ' + cls, textContent: txt });
const adm = (accion, d = {}) => api(accion, { clave, ...d });

// ---------------------------------------------------------------- Clave
$('fClave').addEventListener('submit', async (e) => {
  e.preventDefault();
  const c = $('clave').value.trim();
  cargando('Verificando…');
  try {
    await api('adminEntrar', { clave: c });
    clave = c;
    sessionStorage.setItem('adminClave', c);
    if ($('recordar').checked) localStorage.setItem('adminClave', c); else localStorage.removeItem('adminClave');
    $('clave').value = '';
    await abrirPanel();
  } catch (err) { msg($('claveMsg'), 'err', err.message); } finally { cargando(null); }
});
$('bSalir').addEventListener('click', () => { clave = ''; sessionStorage.removeItem('adminClave'); localStorage.removeItem('adminClave'); mostrarClave(); });
function mostrarClave() { $('vPanel').hidden = true; $('vClave').hidden = false; }

// ---------------------------------------------------------------- Panel
async function abrirPanel() {
  $('vClave').hidden = true; $('vPanel').hidden = false;
  await refrescar();
}
async function refrescar() {
  cargando('Cargando datos…');
  try {
    datos = await adm('adminListar');
    pintar();
  } catch (err) {
    if (err.codigo === 'ADMIN') { mostrarClave(); msg($('claveMsg'), 'err', err.message); }
    else msg($('panelMsg'), 'err', err.message);
  } finally { cargando(null); }
}
$('bActualizar').addEventListener('click', refrescar);

document.querySelectorAll('.tabs button').forEach((b) => b.addEventListener('click', () => {
  document.querySelectorAll('.tabs button').forEach((x) => x.setAttribute('aria-selected', String(x === b)));
  ['tHoy', 'tTrab', 'tLoc'].forEach((id) => { $(id).hidden = id !== b.dataset.tab; });
}));

function nombreLocal(id) { const l = datos.locales.find((x) => x.id === String(id)); return l ? l.nombre : '—'; }

function pintar() {
  $('hoy').textContent = 'Hoy ' + datos.hoy;
  $('lHoja').href = datos.hojaUrl;
  const c = $('chips'); c.textContent = '';
  c.append(datos.telegram ? chip('Telegram conectado', 'ok') : chip('Telegram sin configurar', 'warn'));
  c.append(datos.integridad.ok ? chip('Registro íntegro · ' + datos.integridad.total + ' marcas', 'ok') : chip('⚠ Registro alterado (fila ' + datos.integridad.fila + ')', 'err'));
  const presentes = datos.trabajadores.filter((t) => t.estado !== 'fuera').length;
  c.append(chip('Trabajando ahora: ' + presentes + ' de ' + datos.trabajadores.filter((t) => t.activo).length, 'gray'));
  if (!datos.locales.length) msg($('panelMsg'), 'warn', 'Primero crea un local en la pestaña «Locales» y luego los trabajadores.');
  else msg($('panelMsg'), '', '');

  // Marcas de hoy
  const th = (t, w) => el('th', { scope: 'col', textContent: t, style: w ? 'width:' + w : '' });
  const tH = $('tablaHoy'); tH.textContent = '';
  tH.append(el('thead', {}, el('tr', {}, th('Hora', '9%'), th('Trabajador', '20%'), th('Tipo', '15%'), th('Ubicación', '18%'), th('Rostro', '10%'), th('Alertas', '20%'), th('Foto', '8%'))));
  const bH = el('tbody');
  if (!datos.marcasHoy.length) bH.append(el('tr', {}, el('td', { colSpan: 7, className: 'sub', textContent: 'Aún no hay marcas hoy.' })));
  datos.marcasHoy.forEach((m) => {
    const sim = m.similitud === '' ? '—' : Math.round(Number(m.similitud) * 100) + '%';
    bH.append(el('tr', {},
      el('td', { textContent: String(m.hora).slice(0, 5) }),
      el('td', { textContent: m.nombre }),
      el('td', { textContent: TIPOS[m.tipo] ? TIPOS[m.tipo].nombre : m.tipo }),
      el('td', { textContent: (m.local || '—') + (m.distancia_m !== '' ? ' · ' + m.distancia_m + ' m' : '') }),
      el('td', { textContent: sim }),
      el('td', {}, m.alertas ? chip(m.alertas, 'err') : chip('OK', 'ok')),
      el('td', {}, m.foto ? el('a', { href: m.foto, target: '_blank', rel: 'noopener', textContent: 'Ver' }) : '—')
    ));
  });
  tH.append(bH);

  // Trabajadores
  const tT = $('tablaTrab'); tT.textContent = '';
  tT.append(el('thead', {}, el('tr', {}, th('Código', '12%'), th('Nombre', '22%'), th('Local', '16%'), th('Estado', '14%'), th('Rostro', '10%'), th('Celular', '10%'), th('Acciones', '16%'))));
  const bT = el('tbody');
  if (!datos.trabajadores.length) bT.append(el('tr', {}, el('td', { colSpan: 7, className: 'sub', textContent: 'Aún no hay trabajadores. Créalos con el formulario.' })));
  const est = { fuera: ['Fuera', 'gray'], trabajando: ['Trabajando', 'ok'], colacion: ['Colación', 'warn'] };
  datos.trabajadores.forEach((t) => {
    const e = !t.activo ? ['Inactivo', 'gray'] : t.bloqueado ? ['Bloqueado', 'err'] : est[t.estado];
    bT.append(el('tr', {},
      el('td', { textContent: t.codigo }),
      el('td', { textContent: t.nombre }),
      el('td', { textContent: nombreLocal(t.local_id) }),
      el('td', {}, chip(e[0], e[1])),
      el('td', {}, t.rostro ? chip('Registrado', 'ok') : chip('Falta', 'warn')),
      el('td', {}, t.dispositivo ? chip('Vinculado', 'ok') : chip('Libre', 'gray')),
      el('td', {}, el('div', { class: 'acciones' },
        el('button', { type: 'button', class: 'sec sm', textContent: 'Editar', onclick: () => editarTrabajador(t) }),
        el('button', { type: 'button', class: 'sm', textContent: t.rostro ? 'Re-registrar rostro' : 'Registrar rostro', onclick: () => registrarRostro(t) }),
        t.dispositivo ? el('button', { type: 'button', class: 'sec sm', textContent: 'Liberar celular', onclick: () => liberar(t) }) : ''
      ))
    ));
  });
  tT.append(bT);
  const sel = $('tLocal'); const actual = sel.value; sel.textContent = '';
  datos.locales.forEach((l) => sel.append(el('option', { value: l.id, textContent: l.nombre })));
  if (actual) sel.value = actual;

  // Locales
  const tL = $('tablaLoc'); tL.textContent = '';
  tL.append(el('thead', {}, el('tr', {}, th('Nombre', '30%'), th('Ubicación', '35%'), th('Radio', '15%'), th('', '20%'))));
  const bL = el('tbody');
  if (!datos.locales.length) bL.append(el('tr', {}, el('td', { colSpan: 4, className: 'sub', textContent: 'Aún no hay locales.' })));
  datos.locales.forEach((l) => bL.append(el('tr', {},
    el('td', { textContent: l.nombre }),
    el('td', {}, el('a', { href: 'https://maps.google.com/?q=' + l.lat + ',' + l.lng, target: '_blank', rel: 'noopener', textContent: Number(l.lat).toFixed(5) + ', ' + Number(l.lng).toFixed(5) })),
    el('td', { textContent: l.radio_m + ' m' }),
    el('td', {}, el('button', { type: 'button', class: 'sec sm', textContent: 'Editar', onclick: () => editarLocal(l) }))
  )));
  tL.append(bL);
}

// ---------------------------------------------------------------- Trabajadores
function limpiarTrab() {
  $('fTrab').reset(); $('tCodigo').readOnly = false; $('fTrabT').textContent = 'Nuevo trabajador';
  $('tPinAyuda').textContent = ''; $('tPin').required = true; $('tActivo').checked = true;
}
function editarTrabajador(t) {
  $('fTrabT').textContent = 'Editar ' + t.nombre;
  $('tCodigo').value = t.codigo; $('tCodigo').readOnly = true;
  $('tNombre').value = t.nombre; $('tLocal').value = t.local_id; $('tCorreo').value = t.correo; $('tActivo').checked = t.activo;
  $('tPin').value = ''; $('tPin').required = false; $('tPinAyuda').textContent = '(vacío = no cambiar)';
  $('tNombre').focus();
}
$('bTrabNuevo').addEventListener('click', limpiarTrab);
$('fTrab').addEventListener('submit', async (e) => {
  e.preventDefault();
  if ($('tPin').value && !/^\d{4}$/.test($('tPin').value)) return msg($('panelMsg'), 'err', 'El PIN debe tener 4 dígitos.');
  cargando('Guardando…');
  try {
    await adm('adminGuardarTrabajador', { codigo: $('tCodigo').value, nombre: $('tNombre').value, local_id: $('tLocal').value, pin: $('tPin').value, correo: $('tCorreo').value, activo: $('tActivo').checked });
    msg($('panelMsg'), 'ok', 'Trabajador guardado: ' + $('tNombre').value + (($('tPin').value) ? '. Entrégale su código y PIN en persona.' : ''));
    limpiarTrab(); await refrescar();
  } catch (err) { msg($('panelMsg'), 'err', err.message); } finally { cargando(null); }
});
async function liberar(t) {
  if (!confirm('¿Liberar el celular de ' + t.nombre + '? El próximo celular con el que entre quedará vinculado.')) return;
  cargando('Liberando…');
  try { await adm('adminLiberarDispositivo', { codigo: t.codigo }); msg($('panelMsg'), 'ok', 'Celular liberado para ' + t.nombre + '.'); await refrescar(); }
  catch (err) { msg($('panelMsg'), 'err', err.message); } finally { cargando(null); }
}

// ---------------------------------------------------------------- Registro facial
let capturando = false, resultado = null, trabRostro = null;
const ui = {
  guia: (t, s) => { $('guiaT').textContent = t; $('guiaS').textContent = s || ''; },
  ovalo: (b) => $('oval').classList.toggle('good', b),
  barra: (x) => { $('barra').style.width = Math.round(x * 100) + '%'; },
  flecha: () => {}
};
async function registrarRostro(t) {
  trabRostro = t; resultado = null;
  $('mRostroT').textContent = 'Registrar rostro · ' + t.nombre;
  $('mRostro').hidden = false; $('bRostroGuardar').hidden = true; $('bRostroRepetir').hidden = true; msg($('rostroMsg'), '', '');
  ui.guia('Abriendo cámara…', ''); ui.barra(0);
  try { await Promise.all([abrirCamara($('video')), cargarModelos()]); }
  catch (e) { cerrarCamara(); msg($('rostroMsg'), 'err', 'No se pudo abrir la cámara: ' + (e.message || e.name)); return; }
  capturando = true;
  const r = await capturarMuestras($('video'), ui, { n: 5, debeSeguir: () => capturando });
  const seguia = capturando; capturando = false; cerrarCamara();
  if (!seguia || !r) return;
  resultado = r;
  const pct = Math.round(r.coherencia * 100);
  if (r.coherencia < 0.6) {
    msg($('rostroMsg'), 'err', 'Las muestras no se parecen entre sí (' + pct + '%). Repite con mejor luz y una sola persona frente a la cámara.');
    $('bRostroRepetir').hidden = false;
  } else {
    ui.guia('✓ 5 muestras listas', 'Coherencia ' + pct + '%');
    msg($('rostroMsg'), 'ok', 'Muestras listas (coherencia ' + pct + '%). Guarda el registro.');
    $('bRostroGuardar').hidden = false; $('bRostroRepetir').hidden = false;
  }
}
$('bRostroRepetir').addEventListener('click', () => registrarRostro(trabRostro));
$('bRostroCerrar').addEventListener('click', () => { capturando = false; cerrarCamara(); $('mRostro').hidden = true; });
$('bRostroGuardar').addEventListener('click', async () => {
  cargando('Guardando registro facial…');
  try {
    await adm('adminRostro', { codigo: trabRostro.codigo, muestras: resultado.muestras, foto: resultado.foto });
    $('mRostro').hidden = true;
    msg($('panelMsg'), 'ok', 'Rostro registrado para ' + trabRostro.nombre + '.');
    await refrescar();
  } catch (err) { msg($('rostroMsg'), 'err', err.message); } finally { cargando(null); }
});

// ---------------------------------------------------------------- Locales
function limpiarLoc() { $('fLoc').reset(); $('lId').value = ''; $('lRadio').value = 150; $('fLocT').textContent = 'Nuevo local'; }
function editarLocal(l) {
  $('fLocT').textContent = 'Editar ' + l.nombre;
  $('lId').value = l.id; $('lNombre').value = l.nombre; $('lLat').value = l.lat; $('lLng').value = l.lng; $('lRadio').value = l.radio_m;
}
$('bLocNuevo').addEventListener('click', limpiarLoc);
$('bMiUbic').addEventListener('click', () => {
  $('bMiUbic').disabled = true; $('bMiUbic').textContent = 'Buscando…';
  navigator.geolocation.getCurrentPosition((p) => {
    $('lLat').value = p.coords.latitude.toFixed(6); $('lLng').value = p.coords.longitude.toFixed(6);
    $('bMiUbic').disabled = false; $('bMiUbic').textContent = 'Usar mi ubicación actual (±' + Math.round(p.coords.accuracy) + ' m)';
  }, (e) => {
    $('bMiUbic').disabled = false; $('bMiUbic').textContent = 'Usar mi ubicación actual';
    msg($('panelMsg'), 'err', 'No se pudo obtener la ubicación: ' + e.message);
  }, { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 });
});
$('fLoc').addEventListener('submit', async (e) => {
  e.preventDefault();
  cargando('Guardando…');
  try {
    await adm('adminGuardarLocal', { id: $('lId').value, nombre: $('lNombre').value, lat: Number($('lLat').value), lng: Number($('lLng').value), radio_m: Number($('lRadio').value) });
    msg($('panelMsg'), 'ok', 'Local guardado.'); limpiarLoc(); await refrescar();
  } catch (err) { msg($('panelMsg'), 'err', err.message); } finally { cargando(null); }
});

// ---------------------------------------------------------------- Arranque
if (clave) abrirPanel(); else mostrarClave();
