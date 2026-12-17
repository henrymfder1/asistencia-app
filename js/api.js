// URL de la aplicación web de Apps Script (servidor). Se completa al desplegar.
export const API_URL = 'https://script.google.com/macros/s/AKfycbxB1phaxs_hzaqyKy0A2WwLYsAtYJpsD9mSN-7wV7CwCMGR2MpohIXslmRyDsVET1hr/exec';

/** Llama al servidor. Envía JSON como text/plain para evitar la verificación CORS previa. */
export async function api(accion, datos = {}) {
  let r;
  try {
    r = await fetch(API_URL, { method: 'POST', body: JSON.stringify({ accion, ...datos }) });
  } catch {
    throw Object.assign(new Error('Sin conexión. Revisa tu internet e intenta de nuevo.'), { codigo: 'RED' });
  }
  let j;
  try { j = await r.json(); } catch { throw Object.assign(new Error('El servidor no respondió bien. Intenta de nuevo.'), { codigo: 'RED' }); }
  if (!j.ok) throw Object.assign(new Error(j.error || 'Error'), { codigo: j.codigoError });
  return j;
}

/** Identificador de este celular (se crea una vez y se guarda en el navegador). */
export function dispositivo() {
  let id = localStorage.getItem('dispositivo');
  if (!id || !/^[a-f0-9-]{20,40}$/.test(id)) {
    id = (crypto.randomUUID ? crypto.randomUUID() : Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join(''));
    localStorage.setItem('dispositivo', id);
  }
  return id;
}

export const TIPOS = {
  entrada: { nombre: 'Entrada', titulo: 'Marcar entrada', listo: 'Entrada registrada' },
  salida: { nombre: 'Salida', titulo: 'Marcar salida', listo: 'Salida registrada' },
  colacion: { nombre: 'Inicio de colación', titulo: 'Iniciar colación', listo: 'Colación iniciada' },
  retorno: { nombre: 'Fin de colación', titulo: 'Terminar colación', listo: 'Colación terminada' }
};
