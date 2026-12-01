# Despliegue de JACR (Vercel Hobby + Neon Free)

Mismo esquema que EnglishPath, en proyectos **separados** de Neon y de Vercel.

## 1. Base de datos en Neon

1. En <https://console.neon.tech> crea un proyecto nuevo llamado `jacr` (Postgres 17, región **AWS US East 1**, la misma que la función de Vercel).
2. En **Connect** copia las dos cadenas:
   - **Pooled** (el host contiene `-pooler`): la usa la app.
   - **Direct** (sin `-pooler`): solo para migrar y para los respaldos.
3. Guárdalas en tu gestor de contraseñas. **Nunca** las pegues en un chat ni en un archivo dentro del proyecto o de OneDrive.

## 2. Proyecto en Vercel

1. **Add New → Project** e importa el repositorio `jacr`.
2. Deja el *Root Directory* en la raíz. `vercel.json` ya define la instalación, el build y la salida.
3. En **Environment Variables**:

| Variable | Valor | Entornos |
|---|---|---|
| `DATABASE_URL` | cadena **pooled** de Neon | Production |
| `DIRECT_DATABASE_URL` | cadena **direct** de Neon | Production |
| `DEFAULT_TIMEZONE` | `America/Mexico_City` | Production |

> `DIRECT_DATABASE_URL` hace que el build aplique las migraciones pendientes (`prisma migrate deploy`), y solo en producción. Las vistas previas no tocan la base.

4. **Deploy**. Al terminar, abre `https://<tu-proyecto>.vercel.app/api/health`. Debe responder `{"ok":true,"db":true}`.
5. Abre la URL principal y crea tu cuenta. Es la única que se permite: después el registro se cierra.

## 3. Respaldos cifrados (GitHub Actions)

En el repositorio: **Settings → Secrets and variables → Actions → New repository secret**:

- `NEON_DATABASE_URL`: cadena **direct** de Neon de JACR.
- `BACKUP_PASSPHRASE`: frase larga y distinta a la de EnglishPath. Genérala con `node -e "console.log(require('crypto').randomBytes(24).toString('base64url'))"` y guárdala en tu gestor de contraseñas: sin ella no se puede restaurar.

Después ejecuta a mano **Actions → Respaldo diario de la base de datos → Run workflow** y comprueba que termina en ✅ con el artefacto `jacr-backup-…`.

Recuerda: si el repositorio pasa 60 días sin commits, GitHub pausa este workflow programado. Se reactiva con **Enable workflow**.

## Restaurar un respaldo

```bash
gpg --decrypt jacr.dump.gpg > jacr.dump
pg_restore --no-owner -d "<cadena direct>" jacr.dump
```
