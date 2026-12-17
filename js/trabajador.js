import { api, dispositivo, TIPOS } from './api.js';
import { cargarModelos, modelosListos, abrirCamara, cerrarCamara, verificarConReto } from './rostro.js';

const $ = (id) => document.getElementById(id);
const VISTAS = ['vLogin', 'vInicio', 'vFlujo', 'vListo'];
const ZONA = 'America/La_Paz';
const DISP = dispositivo();

let sesion = JSON.parse(localStorage.getItem('sesion') || 'null'); // { token, exp }
let datos = null;          // resumen del trabajador
let offset = 0;            // diferencia hora servidor - hora celular
let pin = '';
let marca = null;          // datos de la marca en curso
let enCamara = false;

function ver(id) { VISTAS.forEach((v) => { $(v).hidden = v !== id; }); window.scrollTo(0, 0); }
function cargando(txt) { $('cargando').hidden = !txt; if (txt) $('cargandoT').textContent = txt; }
function msg(el, clase, txt) { el.hidden = !txt; el.className = 'msg ' + clase; el.textContent = txt || ''; }
function ahora() { return new Date(Date.now() + offset); }
function fmtHora(d) { return new Intl.DateTimeFormat('es-BO', { timeZone: ZONA, hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }).format(d); }
function fmtFecha(d) { return new Intl.DateTimeFormat('es-BO', { timeZone: ZONA, weekday: 'long', day: 'numeric', month: 'long' }).format(d); }

function guardarSesion(token) {
  sesion = { token, exp: Date.now() + 5.5 * 3600 * 1000 };
  localStorage.setItem('sesion', JSON.stringify(sesion));
}
function cerrarSesion() { sesion = null; localStorage.removeItem('sesion'); datos = null; mostrarLogin(); }

function manejarError(e, el) {
  if (e.codigo === 'SESION') { cerrarSesion(); msg($('loginMsg'), 'warn', e.message); return; }
  if (el) msg(el, 'err', e.message); else alert(e.message);
}

// ---------------------------------------------------------------- Ingreso
function mostrarLogin() {
  ver('vLogin');
  pin = ''; pintarPin();
  $('codigo').value = localStorage.getItem('codigo') || '';
}
function pintarPin() { [...$('dots').children].forEach((s, i) => s.classList.toggle('on', i < pin.length)); }

(function armarTeclado() {
  const teclas = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'Borrar', '0', 'Entrar'];
  for (const k of teclas) {
    const b = document.createElement('button');
    b.type = 'button'; b.textContent = k;
    if (k === 'Borrar') b.className = 'k-sm';
    if (k === 'Entrar') b.className = 'k-go';
    b.addEventListener('click', () => {
      if (k === 'Borrar') pin = pin.slice(0, -1);
      else if (k === 'Entrar') return entrar();
      else if (pin.length < 4) pin += k;
      pintarPin();
      if (pin.length === 4) entrar();
    });
    $('keypad').append(b);
  }
})();

async function entrar() {
  const codigo = $('codigo').value.trim().toUpperCase();
  if (!codigo) return msg($('loginMsg'), 'err', 'Escribe tu código de trabajador.');
  if (pin.length !== 4) return msg($('loginMsg'), 'err', 'Completa los 4 dígitos del PIN.');
  msg($('loginMsg'), '', '');
  cargando('Entrando…');
  try {
    const j = await api('login', { codigo, pin, dispositivo: DISP });
    localStorage.setItem('codigo', codigo);
    guardarSesion(j.token);
    offset = j.ahora - Date.now();
    datos = j;
    mostrarInicio();
  } catch (e) {
    msg($('loginMsg'), 'err', e.message);
  } finally {
    pin = ''; pintarPin(); cargando(null);
  }
}

// ---------------------------------------------------------------- Inicio
function estadoDe(d) {
  if (d.permitidos.includes('retorno')) return { cls: 'colacion', txt: 'En colación' };
  if (d.permitidos.includes('salida')) return { cls: 'trabajando', txt: 'Trabajando' };
  return { cls: 'fuera', txt: 'Fuera de turno' };
}

function mostrarInicio() {
  ver('vInicio');
  const d = datos;
  $('hola').textContent = 'Hola, ' + d.nombre.split(' ')[0];
  $('local').textContent = d.local || 'Sin local asignado';
  $('iniciales').textContent = d.nombre.split(/\s+/).map((p) => p[0]).slice(0, 2).join('').toUpperCase();
  const st = estadoDe(d);
  $('estado').className = 'status ' + st.cls;
  $('estado').textContent = st.txt + (st.cls !== 'fuera' && d.ultima ? ' desde ' + d.ultima.hora.slice(0, 5) : '');

  const acc = $('acciones'); acc.textContent = '';
  const boton = (tipo, clases) => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = clases; b.textContent = TIPOS[tipo].titulo;
    b.addEventListener('click', () => iniciarMarca(tipo));
    acc.append(b);
  };
  if (d.permitidos.includes('entrada')) boton('entrada', 'xl');
  if (d.permitidos.includes('salida')) boton('salida', 'xl dark');
  if (d.permitidos.includes('colacion')) boton('colacion', 'outline-amber');
  if (d.permitidos.includes('retorno')) boton('retorno', 'xl amber');

  const lista = $('marcas'); lista.textContent = '';
  if (!d.marcasHoy.length) {
    const p = document.createElement('p'); p.className = 'sub card'; p.style.borderStyle = 'dashed';
    p.textContent = 'Aún no tienes marcas hoy.'; lista.append(p);
  }
  [...d.marcasHoy].reverse().forEach((m) => {
    const div = document.createElement('div'); div.className = 'mark';
    const izq = document.createElement('div'); izq.className = 'col grow'; izq.style.gap = '2px';
    const t = document.createElement('span'); t.className = 't'; t.textContent = TIPOS[m.tipo] ? TIPOS[m.tipo].nombre : m.tipo;
    const c = document.createElement('span'); c.className = 'sub small'; c.textContent = m.comprobante;
    izq.append(t, c); div.append(izq);
    if (m.alerta) { const ch = document.createElement('span'); ch.className = 'chip warn'; ch.textContent = 'Revisión'; div.append(ch); }
    const h = document.createElement('span'); h.className = 'h'; h.textContent = m.hora.slice(0, 5); div.append(h);
    lista.append(div);
  });

  if (!d.rostroRegistrado) $('modelos').textContent = 'Tu rostro aún no está registrado. Pide a tu supervisor que lo registre.';
  else if (modelosListos()) $('modelos').textContent = 'Reconocimiento facial listo ✓';
  else cargarModelos().then(() => { $('modelos').textContent = 'Reconocimiento facial listo ✓'; })
    .catch(() => { $('modelos').textContent = 'No se pudo preparar el reconocimiento facial. Revisa tu conexión.'; });
}

setInterval(() => {
  if ($('vInicio').hidden) return;
  const d = ahora();
  $('reloj').textContent = fmtHora(d);
  $('fecha').textContent = fmtFecha(d);
}, 500);

$('bSalir').addEventListener('click', cerrarSesion);

// Al volver a la app después de un rato, refrescar estado
document.addEventListener('visibilitychange', async () => {
  if (document.visibilityState !== 'visible' || !sesion || $('vInicio').hidden) return;
  try { const j = await api('estado', { token: sesion.token, dispositivo: DISP }); offset = j.ahora - Date.now(); datos = j; mostrarInicio(); }
  catch (e) { if (e.codigo === 'SESION') cerrarSesion(); }
});

// ---------------------------------------------------------------- Flujo de marca
function paso(n) {
  ['pUbic', 'pRostro', 'pConfirmar'].forEach((id, i) => { $(id).hidden = i !== n - 1; });
  [...$('steps').children].forEach((s, i) => s.classList.toggle('on', i < n));
  $('pasoN').textContent = 'Paso ' + n + '/3';
}

function iniciarMarca(tipo) {
  marca = { tipo, lat: null, lng: null, precision: null, ubicError: '', embedding: null, foto: null, reto: null };
  $('flujoTitulo').textContent = TIPOS[tipo].titulo;
  ver('vFlujo'); paso(1);
  pedirUbicacion();
}

function pedirUbicacion() {
  $('bUbicSeguir').disabled = true; $('bUbicReintentar').hidden = true;
  msg($('ubicMsg'), 'warn', 'Buscando ubicación…');
  if (!('geolocation' in navigator)) { ubicFallo('Tu navegador no permite obtener la ubicación.'); return; }
  navigator.geolocation.getCurrentPosition((p) => {
    marca.lat = p.coords.latitude; marca.lng = p.coords.longitude; marca.precision = p.coords.accuracy;
    msg($('ubicMsg'), 'ok', '✓ Ubicación obtenida · precisión ±' + Math.round(p.coords.accuracy) + ' m');
    $('bUbicSeguir').disabled = false;
  }, (e) => {
    const t = e.code === 1 ? 'Permiso de ubicación denegado. Actívalo en la configuración del navegador para esta página.' : 'No se pudo obtener la ubicación.';
    ubicFallo(t);
  }, { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 });
}
function ubicFallo(t) {
  marca.ubicError = t;
  msg($('ubicMsg'), 'err', t + '\nPuedes continuar, pero la marca quedará con alerta.');
  $('bUbicReintentar').hidden = false; $('bUbicSeguir').disabled = false;
}
$('bUbicReintentar').addEventListener('click', pedirUbicacion);
$('bUbicSeguir').addEventListener('click', () => { paso(2); iniciarRostro(); });

const ui = {
  guia: (t, s) => { $('guiaT').textContent = t; $('guiaS').textContent = s || ''; },
  ovalo: (b) => $('oval').classList.toggle('good', b),
  flecha: (lado) => { $('flecha').hidden = !lado; if (lado) { $('flecha').className = 'arrow ' + lado; $('flecha').textContent = lado === 'l' ? '←' : '→'; } },
  barra: (x) => { $('barra').style.width = Math.round(x * 100) + '%'; }
};

async function iniciarRostro() {
  msg($('rostroMsg'), 'err', ''); $('bSinRostro').hidden = true;
  modoSinRostro = 'continuar'; $('bSinRostro').textContent = 'Continuar sin verificación (quedará marcado)';
  ui.guia('Abriendo cámara…', ''); ui.barra(0); ui.flecha(null);
  try {
    await Promise.all([abrirCamara($('video')), cargarModelos()]);
  } catch (e) {
    cerrarCamara();
    const t = e && e.name === 'NotAllowedError' ? 'Permiso de cámara denegado. Actívalo en la configuración del navegador.' : 'No se pudo abrir la cámara o el reconocimiento facial.';
    msg($('rostroMsg'), 'err', t); $('bSinRostro').hidden = false; ui.guia('Sin cámara', '');
    return;
  }
  enCamara = true;
  const r = await verificarConReto($('video'), ui, { debeSeguir: () => enCamara });
  const seguia = enCamara;
  enCamara = false; cerrarCamara();
  if (!seguia) return; // canceló
  marca.embedding = r.embedding; marca.foto = r.foto; marca.reto = r.reto;
  if (!r.foto) {
    msg($('rostroMsg'), 'err', 'No pudimos verte bien. Busca mejor luz e intenta de nuevo.');
    modoSinRostro = 'reintentar';
    $('bSinRostro').hidden = false; $('bSinRostro').textContent = 'Intentar de nuevo';
    return;
  }
  mostrarConfirmar();
}
let modoSinRostro = 'continuar';
$('bSinRostro').addEventListener('click', () => {
  if (modoSinRostro === 'reintentar') { modoSinRostro = 'continuar'; $('bSinRostro').textContent = 'Continuar sin verificación (quedará marcado)'; iniciarRostro(); return; }
  marca.reto = { ok: false, motivo: 'sin cámara' }; mostrarConfirmar();
});

function fila(etiqueta, valor, clase) {
  const d = document.createElement('div');
  d.className = 'row'; d.style.cssText = 'justify-content:space-between;padding:14px 16px;border-bottom:1px solid #EDF0EE';
  const a = document.createElement('span'); a.className = 'sub'; a.textContent = etiqueta;
  const b = document.createElement('strong'); b.textContent = valor; if (clase) b.style.color = clase;
  d.append(a, b); return d;
}
function mostrarConfirmar() {
  paso(3);
  const r = $('resumen'); r.textContent = '';
  r.append(fila('Tipo', TIPOS[marca.tipo].nombre));
  r.append(fila('Hora', fmtHora(ahora()).slice(0, 5)));
  r.append(fila('Ubicación', marca.lat !== null ? '±' + Math.round(marca.precision) + ' m' : 'No disponible', marca.lat !== null ? '' : 'var(--red)'));
  r.append(fila('Rostro', marca.reto && marca.reto.ok ? 'Verificado' : 'No verificado', marca.reto && marca.reto.ok ? 'var(--teal-d)' : 'var(--amber-d)'));
  r.lastChild.style.borderBottom = '0';
  $('bConfirmar').textContent = 'Confirmar ' + TIPOS[marca.tipo].nombre.toLowerCase();
  $('bConfirmar').disabled = false;
}

$('bConfirmar').addEventListener('click', async () => {
  $('bConfirmar').disabled = true;
  cargando('Registrando tu marca…');
  try {
    const j = await api('marcar', {
      token: sesion.token, dispositivo: DISP, tipo: marca.tipo,
      lat: marca.lat, lng: marca.lng, precision: marca.precision,
      foto: marca.foto, embedding: marca.embedding, reto: marca.reto
    });
    offset = j.ahora - Date.now();
    datos = j.trabajador;
    $('listoT').textContent = TIPOS[marca.tipo].listo;
    $('listoH').textContent = j.hora.slice(0, 5);
    $('listoC').textContent = j.comprobante;
    const a = $('listoA');
    a.hidden = !j.alertas.length;
    a.textContent = j.alertas.length ? 'Tu marca quedó registrada, pero tu supervisor la revisará: ' + j.alertas.join(', ') + '.' : '';
    marca = null;
    ver('vListo');
  } catch (e) {
    $('bConfirmar').disabled = false;
    manejarError(e);
  } finally { cargando(null); }
});

$('bCancelar').addEventListener('click', () => { enCamara = false; cerrarCamara(); marca = null; mostrarInicio(); });
$('bVolver').addEventListener('click', mostrarInicio);

// ---------------------------------------------------------------- Arranque
(async function arrancar() {
  if (sesion && sesion.exp > Date.now()) {
    cargando('Cargando…');
    try {
      const j = await api('estado', { token: sesion.token, dispositivo: DISP });
      offset = j.ahora - Date.now(); datos = j; mostrarInicio();
    } catch (e) {
      if (e.codigo === 'SESION') cerrarSesion(); else { mostrarLogin(); msg($('loginMsg'), 'err', e.message); }
    } finally { cargando(null); }
  } else {
    mostrarLogin();
  }
  cargarModelos().catch(() => {}); // precarga en segundo plano
})();
