# Delicado Rental · App de presupuestos

App web para armar presupuestos de alquiler de equipos de cine, con panel de administración.
El inventario, los precios y los ajustes viven en la planilla de Google **Delicado Rental - Inventario y Precios**. Lo que se cambia desde el admin se escribe en la planilla y queda anotado en su pestaña **Historial** (fecha, usuario, qué cambió, valor anterior y nuevo). Los presupuestos se guardan en Upstash Redis, que además guarda una copia de respaldo del inventario.

## Estructura

- `index.html`: la app completa (catálogo, pedido, presupuesto con 3 formas de pago, admin y PDF). Trae el inventario inicial adentro; se usa la primera vez y cuando la app se abre como archivo suelto, sin servidor.
- `api/datos.js`: `GET` lee el inventario y los ajustes de la planilla; `POST` manda los cambios del admin a la planilla (solo admin).
- `api/_sheets.js`: conexión con la planilla.
- `apps-script/Code.gs`: script que se pega en la planilla (no se sube a Vercel; está acá como copia).
- `api/login.js`: verifica usuario y contraseña del admin.
- `api/presupuestos.js`: guarda cada presupuesto con su número (P-AAAA-0001), lo lista para el admin y lo borra.
- `api/_db.js`: conexión con Upstash.

## Puesta en marcha en Vercel

1. **Importar el repo:** en vercel.com, *Add New… → Project*, elegí `Juandrago/Delicado` y tocá *Deploy*. No hay que configurar nada más.
2. **Conectar la base de datos:** en el proyecto, *Storage → Create Database → Upstash for Redis (Marketplace)*, plan gratis, y conectalo al proyecto. Vercel carga solas las variables `KV_REST_API_URL` y `KV_REST_API_TOKEN`.
3. **Contraseña del admin:** *Settings → Environment Variables*, agregá:
   - `ADMIN_PASSWORD`: la contraseña que quieras (obligatoria).
   - `ADMIN_USER`: el usuario (opcional; si no está, es `delicado`).
4. **Conectar la planilla:**
   1. En la planilla: *Extensiones → Apps Script*. Borrá lo que haya, pegá todo el contenido de `apps-script/Code.gs` y guardá.
   2. En Apps Script: *Configuración del proyecto* (engranaje) → *Propiedades de la secuencia de comandos* → *Agregar propiedad*: nombre `CLAVE`, valor: una clave larga inventada.
   3. *Implementar → Nueva implementación* → tipo *Aplicación web*. Ejecutar como: *Yo*. Quién tiene acceso: *Cualquier usuario*. Autorizá los permisos y copiá la URL que termina en `/exec`.
   4. En Vercel, *Settings → Environment Variables*: `SHEETS_URL` = esa URL, y `SHEETS_KEY` = la misma clave del paso 2.
5. **Redeploy:** *Deployments → … → Redeploy* para que tome las variables.

Desde ahí, lo que cambies en el admin se guarda en la planilla y lo ven todos al instante. Lo que cambies directamente en la planilla aparece en la app al recargarla, y también queda anotado en Historial.

Si más adelante modificás el script, hay que publicar una versión nueva: *Implementar → Administrar implementaciones → editar (lápiz) → Versión: nueva*. Así la URL sigue siendo la misma.

## Notas

- El admin guarda solo cada cambio (arriba a la izquierda dice *Guardando… / ✓ Guardado*).
- Precios: cada equipo tiene un **precio base**. El cliente ve el precio base + el **aumento general** (Admin → Ajustes, o la casilla amarilla de la pestaña Ajustes de la planilla), redondeado a $100.
- Si la planilla no responde, la app usa la última copia guardada en Upstash y sigue funcionando.
- *Ajustes → Exportar datos* baja una copia de respaldo en JSON; *Importar* la vuelve a cargar y la guarda.
- Para cambiar usuario o contraseña: se editan las variables en Vercel y se hace Redeploy.
