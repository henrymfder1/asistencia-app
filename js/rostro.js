// Reconocimiento facial y prueba de vida (librería Human, se ejecuta en el celular).
// La comparación con el rostro registrado la hace el SERVIDOR; aquí solo se calcula la "huella" (embedding).

const VER = '3.3.6';
let human = null, cargando = null, stream = null;

export function modelosListos() { return !!human; }

export function cargarModelos() {
  if (cargando) return cargando;
  cargando = (async () => {
    const H = await import(`https://cdn.jsdelivr.net/npm/@vladmandic/human@${VER}/dist/human.esm.js`);
    const Clase = H.Human || H.default;
    const h = new Clase({
      modelBasePath: `https://cdn.jsdelivr.net/npm/@vladmandic/human@${VER}/models/`,
      debug: false, cacheSensitivity: 0,
      filter: { enabled: true, equalization: false },
      face: {
        enabled: true, detector: { rotation: true, maxDetected: 1 },
        mesh: { enabled: true }, iris: { enabled: true }, description: { enabled: true },
        emotion: { enabled: false }, attention: { enabled: false }, antispoof: { enabled: false }, liveness: { enabled: false }
      },
      body: { enabled: false }, hand: { enabled: false }, object: { enabled: false }, segmentation: { enabled: false }, gesture: { enabled: false }
    });
    await h.load();
    await h.warmup();
    human = h;
    return h;
  })();
  cargando.catch(() => { cargando = null; });
  return cargando;
}

export async function abrirCamara(video) {
  stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } }, audio: false });
  video.srcObject = stream;
  await video.play();
}

export function cerrarCamara() {
  if (stream) stream.getTracks().forEach((t) => t.stop());
  stream = null;
}

/** Foto JPEG del video (sin espejo), lado mayor = maxLado px. */
export function foto(video, maxLado = 640) {
  const esc = Math.min(1, maxLado / Math.max(video.videoWidth, video.videoHeight));
  const c = document.createElement('canvas');
  c.width = Math.round(video.videoWidth * esc); c.height = Math.round(video.videoHeight * esc);
  c.getContext('2d').drawImage(video, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.72);
}

const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

/** Una cara válida: una sola, centrada, de buen tamaño, con huella y malla facial. */
function evaluar(res) {
  if (!res.face.length) return { msg: 'No veo tu rostro', sub: 'Pon tu cara dentro del óvalo' };
  if (res.face.length > 1) return { msg: 'Solo una persona', sub: '' };
  const f = res.face[0];
  const [x, y, w] = f.boxRaw;
  if (w < 0.25) return { msg: 'Acércate un poco', sub: '' };
  if (w > 0.85) return { msg: 'Aléjate un poco', sub: '' };
  const cx = x + w / 2, cy = y + f.boxRaw[3] / 2;
  if (Math.abs(cx - 0.5) > 0.2 || Math.abs(cy - 0.48) > 0.22) return { msg: 'Centra tu cara en el óvalo', sub: '' };
  if (!f.embedding || !f.embedding.length || !f.mesh || f.mesh.length < 468 || (f.faceScore ?? f.score) < 0.5) return { msg: 'Quédate quieto', sub: 'Con buena luz funciona mejor' };
  return { f };
}

/**
 * Medidas a partir de la malla facial (coordenadas de la imagen SIN espejo).
 *  - giro: desplazamiento de la nariz respecto al centro de los ojos, en "distancias entre ojos".
 *          Positivo = la persona gira hacia SU izquierda. En una foto plana inclinada casi no cambia.
 *  - apertura: qué tan abiertos están los ojos (promedio de ambos).
 */
function medidas(f) {
  const m = f.mesh;
  const oD = m[33], oI = m[263], nariz = m[1];
  const dOjos = Math.hypot(oI[0] - oD[0], oI[1] - oD[1]) || 1;
  const giro = (nariz[0] - (oD[0] + oI[0]) / 2) / dOjos;
  const aI = Math.abs(m[374][1] - m[386][1]) / (Math.abs(m[443][1] - m[450][1]) || 1);
  const aD = Math.abs(m[145][1] - m[159][1]) / (Math.abs(m[223][1] - m[230][1]) || 1);
  return { giro, apertura: (aI + aD) / 2 };
}

const GIRO_FRENTE = 0.14;   // |giro| menor = mirando al frente
const GIRO_LADO = 0.28;     // giro mínimo exigido en el reto

/**
 * Prueba de vida + captura.
 * Secuencia: mirar al frente → girar hacia un lado al azar → volver al frente → parpadear.
 * @param ui { guia(titulo, sub), ovalo(bien), flecha(lado|null), barra(0..1) }
 * @returns { embedding, foto, reto: { ok, direccion, giro, parpadeo, motivo } }
 */
export async function verificarConReto(video, ui, { limiteMs = 25000, debeSeguir = () => true } = {}) {
  const h = await cargarModelos();
  const direccion = Math.random() < 0.5 ? 'izquierda' : 'derecha';
  const signo = direccion === 'izquierda' ? 1 : -1;
  const t0 = performance.now();
  let fase = 'frente', estables = 0, aperturas = [], base = 0, giroMax = 0, parpadeo = false, cerrado = false;
  let primera = null, final = null;

  while (debeSeguir() && performance.now() - t0 < limiteMs) {
    const res = await h.detect(video);
    const ev = evaluar(res);
    ui.ovalo(!!ev.f);
    if (!ev.f) { if (fase === 'frente' || fase === 'fin') ui.guia(ev.msg, ev.sub); await esperar(30); continue; }
    const md = medidas(ev.f);

    if (fase === 'frente') {
      ui.flecha(null); ui.barra(0);
      ui.guia('Mira al frente', 'Quédate quieto un momento');
      if (Math.abs(md.giro) < GIRO_FRENTE) { estables++; aperturas.push(md.apertura); } else { estables = 0; aperturas = []; }
      if (estables >= 4) {
        base = aperturas.reduce((a, b) => a + b, 0) / aperturas.length;
        primera = { emb: Array.from(ev.f.embedding), foto: foto(video) };
        fase = 'giro';
      }
    } else if (fase === 'giro') {
      ui.flecha(direccion === 'izquierda' ? 'l' : 'r');
      ui.guia('Gira la cabeza a la ' + direccion, 'Despacio, siguiendo la flecha');
      const avance = (md.giro * signo) / GIRO_LADO;
      giroMax = Math.max(giroMax, md.giro * signo);
      ui.barra(Math.max(0, Math.min(1, avance)));
      if (avance >= 1) { fase = 'volver'; }
    } else if (fase === 'volver') {
      ui.flecha(null); ui.barra(1);
      ui.guia('Ahora mira al frente', '');
      if (Math.abs(md.giro) < GIRO_FRENTE) fase = 'parpadeo';
    } else if (fase === 'parpadeo') {
      ui.guia('Parpadea una vez', 'Cierra y abre los ojos');
      if (!cerrado && md.apertura < base * 0.55) cerrado = true;
      if (cerrado && md.apertura > base * 0.8) { parpadeo = true; fase = 'fin'; await esperar(250); continue; }
    } else if (fase === 'fin') {
      ui.guia('¡Listo! Quédate quieto', '');
      if (Math.abs(md.giro) < GIRO_FRENTE) { final = { emb: Array.from(ev.f.embedding), foto: foto(video) }; break; }
    }
  }

  const captura = final || primera;
  const giroOk = giroMax >= GIRO_LADO;
  // La cara del inicio y la del final deben ser la misma persona
  const misma = primera && final ? h.match.similarity(primera.emb, final.emb) >= 0.6 : false;
  let motivo = '';
  if (!captura) motivo = 'no se detectó un rostro válido';
  else if (!giroOk) motivo = 'no giró la cabeza';
  else if (!parpadeo) motivo = 'no se detectó el parpadeo';
  else if (!misma) motivo = 'el rostro cambió durante la prueba';
  return {
    embedding: captura ? captura.emb : null,
    foto: captura ? captura.foto : null,
    reto: { ok: !motivo, direccion, giro: Math.round(giroMax * 100) / 100, parpadeo, motivo }
  };
}

/**
 * Registro (administración): toma `n` muestras con pequeños cambios de ángulo.
 * @returns { muestras: number[][], foto }
 */
export async function capturarMuestras(video, ui, { n = 5, debeSeguir = () => true } = {}) {
  const h = await cargarModelos();
  const pasos = [
    { txt: 'Mira al frente', ok: (g) => Math.abs(g) < GIRO_FRENTE },
    { txt: 'Gira un poco a la izquierda', ok: (g) => g > 0.08 && g < 0.3 },
    { txt: 'Gira un poco a la derecha', ok: (g) => g < -0.08 && g > -0.3 },
    { txt: 'Mira al frente otra vez', ok: (g) => Math.abs(g) < GIRO_FRENTE },
    { txt: 'Inclina un poco la cabeza hacia arriba o abajo', ok: (g) => Math.abs(g) < 0.2 }
  ].slice(0, n);
  const muestras = []; let fotoReg = null, estables = 0;
  while (debeSeguir() && muestras.length < pasos.length) {
    const paso = pasos[muestras.length];
    const res = await h.detect(video);
    const ev = evaluar(res);
    ui.ovalo(!!ev.f);
    ui.barra(muestras.length / pasos.length);
    if (!ev.f) { ui.guia(ev.msg, ev.sub); estables = 0; await esperar(30); continue; }
    ui.guia(paso.txt, 'Muestra ' + (muestras.length + 1) + ' de ' + pasos.length);
    if (paso.ok(medidas(ev.f).giro)) estables++; else estables = 0;
    if (estables >= 3) {
      muestras.push(Array.from(ev.f.embedding));
      if (!fotoReg) fotoReg = foto(video);
      estables = 0;
      await esperar(500);
    }
  }
  ui.barra(muestras.length / pasos.length);
  if (muestras.length < pasos.length) return null;
  // coherencia: cada muestra debe parecerse al resto (evita registrar a dos personas distintas)
  let minSim = 1;
  for (let i = 0; i < muestras.length; i++) for (let j = i + 1; j < muestras.length; j++) minSim = Math.min(minSim, h.match.similarity(muestras[i], muestras[j]));
  return { muestras, foto: fotoReg, coherencia: minSim };
}
