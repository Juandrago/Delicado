// GET  /api/datos  → inventario, categorías y ajustes
// POST /api/datos  → guarda los cambios del admin (solo admin)
//
// Si están SHEETS_URL y SHEETS_KEY, los datos viven en la planilla de Google y cada cambio
// queda anotado en su pestaña "Historial". Upstash guarda una copia de respaldo
// que se usa solo si la planilla no responde.
// Sin esas variables, todo funciona como antes, solo con Upstash.
const { redis, KEYS, adminOk, body } = require('./_db');
const { sheetsActivo, sheetsLeer, sheetsGuardar } = require('./_sheets');

async function guardarRespaldo(datos) {
  try { await redis('SET', KEYS.datos, JSON.stringify({ ...datos, guardado: new Date().toISOString() })); } catch (e) {}
}
async function leerRespaldo() {
  try { const raw = await redis('GET', KEYS.datos); return raw ? JSON.parse(raw) : null; } catch (e) { return null; }
}

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    if (req.method === 'GET') {
      if (sheetsActivo()) {
        try {
          const datos = await sheetsLeer();
          guardarRespaldo(datos);
          return res.status(200).json({ datos, fuente: 'planilla' });
        } catch (e) {
          const datos = await leerRespaldo();
          return res.status(200).json({ datos, fuente: 'respaldo', aviso: String(e.message || e) });
        }
      }
      const raw = await redis('GET', KEYS.datos);
      return res.status(200).json({ datos: raw ? JSON.parse(raw) : null, fuente: 'base' });
    }

    if (req.method === 'POST') {
      if (!adminOk(req)) return res.status(401).json({ error: 'No autorizado' });
      const b = body(req);
      if (!Array.isArray(b.equipos) || !Array.isArray(b.categorias)) return res.status(400).json({ error: 'Formato inválido' });

      if (sheetsActivo()) {
        const j = await sheetsGuardar({
          usuario: req.headers['x-admin-user'] || 'admin',
          equipos: b.equipos,
          categorias: b.categorias,
          settings: b.settings || {},
          cambios: b.cambios || { equipos: b.equipos.map(e => e.id), eliminados: [], settings: true }
        });
        if (j.datos) await guardarRespaldo(j.datos);
        return res.status(200).json({ ok: true, guardado: j.guardado, cambios: j.cambios, idsReasignados: j.idsReasignados || {}, datos: j.datos });
      }

      const datos = { equipos: b.equipos, categorias: b.categorias, settings: b.settings || {}, guardado: new Date().toISOString() };
      await redis('SET', KEYS.datos, JSON.stringify(datos));
      return res.status(200).json({ ok: true, guardado: datos.guardado });
    }
    res.status(405).json({ error: 'Método no permitido' });
  } catch (e) {
    res.status(500).json({ error: String(e.message || e) });
  }
};

module.exports.config = { maxDuration: 30 };
