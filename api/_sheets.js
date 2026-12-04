// Conexión con la planilla de Google (Apps Script publicado como aplicación web).
// Variables en Vercel: SHEETS_URL (URL de la implementación, termina en /exec) y SHEETS_KEY (la misma CLAVE del script).
const SHEETS_URL = process.env.SHEETS_URL;
const SHEETS_KEY = process.env.SHEETS_KEY;

const sheetsActivo = () => !!(SHEETS_URL && SHEETS_KEY);

async function leerRespuesta(r) {
  const txt = await r.text();
  let j;
  try { j = JSON.parse(txt); } catch (e) {
    throw new Error('La planilla no respondió bien. Revisá que el script esté implementado como aplicación web con acceso para "Cualquier usuario".');
  }
  if (j.error) throw new Error('Planilla: ' + j.error);
  return j;
}

async function sheetsLeer() {
  const r = await fetch(SHEETS_URL + '?key=' + encodeURIComponent(SHEETS_KEY), { redirect: 'follow' });
  const j = await leerRespuesta(r);
  return j.datos;
}

async function sheetsGuardar(payload) {
  const r = await fetch(SHEETS_URL, {
    method: 'POST',
    redirect: 'follow',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({ ...payload, key: SHEETS_KEY })
  });
  return leerRespuesta(r);
}

module.exports = { sheetsActivo, sheetsLeer, sheetsGuardar };
