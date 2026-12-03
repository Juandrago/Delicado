// POST   /api/presupuestos          → guarda un presupuesto nuevo y le asigna número (público)
// GET    /api/presupuestos          → lista todos (solo admin)
// DELETE /api/presupuestos?numero=… → borra uno: el admin, o quien lo creó con su clave de borrado
const crypto = require('crypto');
const { redis, KEYS, adminOk, body } = require('./_db');
const MAX = 1000; // se guardan los últimos 1000

async function leerTodos() {
  const list = await redis('LRANGE', KEYS.presupuestos, 0, -1);
  return (list || []).map(s => { try { return JSON.parse(s); } catch (e) { return null; } }).filter(Boolean);
}

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    if (req.method === 'GET') {
      if (!adminOk(req)) return res.status(401).json({ error: 'No autorizado' });
      const todos = await leerTodos();
      return res.status(200).json({ presupuestos: todos.map(({ borrarToken, ...p }) => p) });
    }
    if (req.method === 'POST') {
      const p = body(req);
      if (!Array.isArray(p.items) || !p.items.length) return res.status(400).json({ error: 'Presupuesto vacío' });
      const n = await redis('INCR', KEYS.counter);
      p.numero = 'P-' + new Date().getFullYear() + '-' + String(n).padStart(4, '0');
      p.borrarToken = crypto.randomBytes(12).toString('hex');
      p.timestamp = Date.now();
      await redis('LPUSH', KEYS.presupuestos, JSON.stringify(p));
      await redis('LTRIM', KEYS.presupuestos, 0, MAX - 1);
      return res.status(200).json({ numero: p.numero, borrarToken: p.borrarToken });
    }
    if (req.method === 'DELETE') {
      const numero = (req.query && req.query.numero) || body(req).numero;
      const token = req.headers['x-borrar-token'];
      const todos = await leerTodos();
      const p = todos.find(x => x.numero === numero);
      if (!p) return res.status(200).json({ ok: true });
      if (!adminOk(req) && !(token && token === p.borrarToken)) return res.status(401).json({ error: 'No autorizado' });
      const list = await redis('LRANGE', KEYS.presupuestos, 0, -1);
      const raw = list.find(s => s.includes('"numero":"' + numero + '"'));
      if (raw) await redis('LREM', KEYS.presupuestos, 1, raw);
      return res.status(200).json({ ok: true });
    }
    res.status(405).json({ error: 'Método no permitido' });
  } catch (e) {
    res.status(500).json({ error: String(e.message || e) });
  }
};
