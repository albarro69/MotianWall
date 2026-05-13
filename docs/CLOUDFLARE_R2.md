# Cloudflare R2 para MotionWall

Flujo recomendado:

1. La app inicia sesion con Supabase.
2. La app envia el archivo al Worker con el token de Supabase.
3. El Worker valida el usuario contra Supabase.
4. El Worker guarda el archivo en R2.
5. La app guarda en Supabase la metadata del wallpaper.

Limites actuales para evitar costes:

- 20 MB maximo por archivo.
- 10 subidas maximas por usuario y dia.
- 100 MB maximos por usuario y dia.
- 500 MB maximos almacenados por usuario.
- 2 GB maximos almacenados en todo el bucket de MotionWall.
- Formatos permitidos en comunidad: JPG, PNG, WebP y GIF.
- Lectura de archivos protegida con sesion Supabase.

Estos limites reducen mucho el riesgo, pero no sustituyen una alerta de presupuesto en Cloudflare.

Comandos:

```powershell
cd "C:\Users\soyto\Documents\New project"
npm run r2:bucket:create
wrangler secret put SUPABASE_URL --config worker/wrangler.toml
wrangler secret put SUPABASE_ANON_KEY --config worker/wrangler.toml
npm run r2:deploy
```

Para desarrollo local:

```powershell
npm run r2:dev
```

Despues pon la URL del Worker en `.env`:

```env
VITE_MOTIONWALL_UPLOAD_URL=https://motionwall-upload.tu-subdominio.workers.dev
```
