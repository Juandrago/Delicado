# Delicado Rental · App de presupuestos

App web para armar presupuestos de alquiler de equipos de cine, con panel de administración.
Los cambios del admin (equipos, precios, stock, ajustes) y los presupuestos se guardan en una base de datos Upstash Redis a través de Vercel.

## Estructura

- `index.html`: la app completa (catálogo, pedido, presupuesto con 3 formas de pago, admin y PDF). Trae el inventario inicial adentro; se usa la primera vez y cuando la app se abre como archivo suelto, sin servidor.
- `api/datos.js`: `GET` lee el inventario y los ajustes guardados; `POST` los guarda (solo admin).
- `api/login.js`: verifica usuario y contraseña del admin.
- `api/presupuestos.js`: guarda cada presupuesto con su número (P-AAAA-0001), lo lista para el admin y lo borra.
- `api/_db.js`: conexión con Upstash.

## Puesta en marcha en Vercel

1. **Importar el repo:** en vercel.com, *Add New… → Project*, elegí `Juandrago/Delicado` y tocá *Deploy*. No hay que configurar nada más.
2. **Conectar la base de datos:** en el proyecto, *Storage → Create Database → Upstash for Redis (Marketplace)*, plan gratis, y conectalo al proyecto. Vercel carga solas las variables `KV_REST_API_URL` y `KV_REST_API_TOKEN`.
3. **Contraseña del admin:** *Settings → Environment Variables*, agregá:
   - `ADMIN_PASSWORD`: la contraseña que quieras (obligatoria).
   - `ADMIN_USER`: el usuario (opcional; si no está, es `delicado`).
4. **Redeploy:** *Deployments → … → Redeploy* para que tome las variables.

La primera vez que guardes algo desde el admin, el inventario pasa a vivir en la base. Desde ahí, lo que cambies en el admin lo ven todos al instante.

## Notas

- El admin guarda solo cada cambio (arriba a la izquierda dice *Guardando… / ✓ Guardado*).
- *Ajustes → Exportar datos* baja una copia de respaldo en JSON; *Importar* la vuelve a cargar y la guarda.
- Para cambiar usuario o contraseña: se editan las variables en Vercel y se hace Redeploy.
