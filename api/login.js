// POST /api/login → verifica usuario y contraseña del admin (guardados en Vercel, no en el código)
const { adminOk } = require('./_db');

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'Método no permitido' });
  if (!process.env.ADMIN_PASSWORD) return res.status(500).json({ error: 'Falta configurar ADMIN_PASSWORD en Vercel' });
  if (!adminOk(req)) return res.status(401).json({ ok: false });
  res.status(200).json({ ok: true });
};
