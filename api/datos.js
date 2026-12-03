// GET  /api/datos  → inventario, categorías y ajustes guardados (null si todavía no se guardó nada)
// POST /api/datos  → guarda (solo admin)
const { redis, KEYS, adminOk, body } = require('./_db');

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    if (req.method === 'GET') {
      const raw = await redis('GET', KEYS.datos);
      return res.status(200).json({ datos: raw ? JSON.parse(raw) : null });
    }
    if (req.method === 'POST') {
      if (!adminOk(req)) return res.status(401).json({ error: 'No autorizado' });
      const b = body(req);
      if (!Array.isArray(b.equipos) || !Array.isArray(b.categorias)) return res.status(400).json({ error: 'Formato inválido' });
      const datos = {
        equipos: b.equipos,
        categorias: b.categorias,
        settings: b.settings || {},
        guardado: new Date().toISOString()
      };
      await redis('SET', KEYS.datos, JSON.stringify(datos));
      return res.status(200).json({ ok: true, guardado: datos.guardado });
    }
    res.status(405).json({ error: 'Método no permitido' });
  } catch (e) {
    res.status(500).json({ error: String(e.message || e) });
  }
};
