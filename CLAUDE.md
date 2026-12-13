# Instrucciones para Claude Code — App de alquileres de Caruso Propiedades

Leé siempre, antes de tocar nada:
1. `PROJECT_RULES.md`: las 30 reglas son obligatorias. Si una tarea choca con una regla, frená y preguntá.
2. `notas.md` (índice de notas e historial viejo), las notas de `docs/notas/` y `docs/pendientes.md`: lo que Guillermo pidió, aprobó y descartó, y lo que quedó abierto.
3. `app/README.md`: estructura, comandos y modelo de datos.
4. `docs/diseno-propietarios-caja.md`: el diseño de Propietarios, Gastos, Arreglos, Liquidaciones y Caja y bancos.

## Forma de trabajar
- Antes de diseñar un módulo nuevo, pedile a Mariano cómo se hace hoy en la oficina (los pasos reales) y qué datos tienen que estar cargados para que funcione.
- Antes de editar, mostrá un plan corto: qué archivos vas a tocar y por qué. Esperá el OK.
- Si existe `.claude/agents/arquitecto-caruso.md`, el OK del plan y el del diff (antes del push) los da un subagente Opus con esas instrucciones. Se frena y se consulta solo si responde CONSULTAR.
- Una sola etapa por sesión. No toques archivos que no tengan que ver con la etapa (regla 2).
- Lógica pura en `app/src/domain/` con pruebas; acceso a Firebase en `app/src/services/`; pantallas en `app/src/ui/` (regla 25).
- Prohibido silenciar errores (nada de `catch` vacíos). Si algo falla, se avisa al usuario.
- Antes de commitear, desde `app/`: `npm test`, `npm run test:rules` y `npm run test:e2e`. La variable `SHOTS` tiene que apuntar a una carpeta temporal que exista. No se commitea nada con pruebas en rojo, ni nuevas ni viejas.
- Notas: cada cambio deja la suya en un archivo nuevo, `docs/notas/AAAA-MM-DD-tema.md` (decisiones, límites conocidos y pruebas cambiadas), y una línea con enlace en el índice de `notas.md`. No agregues entradas al historial viejo.
- Pendientes y límites conocidos: en `docs/pendientes.md`, una sola lista ordenada por prioridad. Sumá lo que quede abierto y sacá lo que resuelvas.
- Nunca subas datos reales, claves ni copias de seguridad (regla 17). El repo es público.
- Las pruebas e2e con dos navegadores esperan el cambio antes de leer (`cuandoSeVea`, en `app/tests/e2e/esperas.mjs`).

## Git
- Trabajá en una rama creada desde `main` actualizado. Nunca en `main` ni en `claude/continue-previous-page-2vgz2p`.
- Commit y push a la rama; un pull request en borrador por etapa (`gh pr create --draft --base main`). Nunca hagas push directo a `main`.
- Al terminar, decí qué revisar en el link de prueba (caruso-pruebas), aunque el cambio se haya mergeado solo.

## Merge y publicación (PROJECT_RULES 29)
Mergear a `main` publica la app y las reglas en la base real.

Mergeá vos, sin esperar una prueba manual, **solo si se cumplen las tres**:
1. Las tres suites en verde.
2. El arquitecto **APROBÓ** el diff final (el de lo último que se sube).
3. GitHub Actions en verde en el pull request.

**No mergees: frená y preguntale a Mariano** si:
- el arquitecto dijo CONSULTAR;
- el cambio escribe o migra datos reales;
- cambia cómo se imprime algo (recibos, liquidaciones, notas, planillas).

Pasos:
1. `gh pr ready <n>`
2. `gh pr checks <n> --watch`, hasta que termine en verde.
3. `gh pr merge <n> --merge --delete-branch --auto`. **Nunca `--admin`.** (El repositorio no tiene activado "Allow auto-merge": con los chequeos ya en verde mergea en el momento. Si aun así da error, frená y avisá.)
4. Esperá la corrida de `main` (`gh run list --branch main`, `gh run watch <id> --exit-status`) y confirmá que terminó en `success`.
5. Si falla la publicación o algo se rompe: abrí enseguida un pull request con `git revert -m 1 <merge>` y avisale a Mariano. Mirá los límites de volver atrás al final de `docs/etapas-5-a-10.md`: si ya se escribieron datos nuevos, revertir puede no alcanzar.

## Entorno de Mariano
Windows. El repo está en `C:\Users\Mariano\proyectos\caruso-alquileres`. Node 22 o más, Java 21 (emuladores), GitHub CLI.
