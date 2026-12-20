# Instrucciones para Claude Code — App de alquileres de Caruso Propiedades

Leé siempre, antes de tocar nada:
1. `PROJECT_RULES.md`: las 30 reglas son obligatorias. Si una tarea choca con una regla, frená y preguntá.
2. `notas.md` (índice de notas e historial viejo), las notas de `docs/notas/` y `docs/pendientes.md`: lo que Guillermo pidió, aprobó y descartó, y lo que quedó abierto.
3. `app/README.md`: estructura, comandos y modelo de datos.
4. `docs/diseno-propietarios-caja.md`: el diseño de Propietarios, Gastos, Arreglos, Liquidaciones y Caja y bancos.

## Forma de trabajar
- Antes de diseñar un módulo nuevo, pedile a Mariano cómo se hace hoy en la oficina (los pasos reales) y qué datos tienen que estar cargados para que funcione.
- Antes de editar, mostrá un plan corto: qué archivos vas a tocar y por qué. Esperá el OK.
- **Modo mantenimiento (para gastar menos).** Hay tres tipos de cambio. Si no está claro cuál es, tratalo como el más alto de los posibles:
  - **CHICO**: texto, visual o un bug acotado; no toca plata, lo que se imprime, `firestore.rules` ni datos guardados. Sin arquitecto. En local corré solo las pruebas relacionadas con lo que cambió (los archivos de dominio y e2e de esa pantalla). Si Actions da verde, mergeá y verificá la publicación.
  - **PLATA/IMPRESIÓN/REGLAS**: una sola revisión del arquitecto con plan y diff juntos. En local, solo las pruebas relacionadas. No se mergea solo, salvo que Mariano lo autorice en el pedido.
  - **GRANDE** (algo nuevo o rediseño): el circuito completo de siempre (arquitecto en el plan y en el diff final, las tres suites).
- GitHub Actions corre las tres suites completas en todos los casos y es la condición para mergear. No las repitas completas en local salvo en cambios GRANDES o si Actions falla.
- El arquitecto (`.claude/agents/arquitecto-caruso.md`, si existe) usa el modelo sonnet por defecto; pasale opus solo en PLATA/IMPRESIÓN/REGLAS y GRANDE. Lee el diff, `PROJECT_RULES.md` y SOLO las notas de `docs/notas/` del área que toca. Se frena y se consulta solo si responde CONSULTAR.
- Al leer resultados de pruebas, mirá solo el resumen y las fallas, no la salida completa. No tomes ni mires capturas salvo que falle una prueba de impresión o Mariano las pida.
- Informe final a Mariano: corto (qué cambió, PR, publicado sí/no, qué probar a mano). Las decisiones menores van en la nota del PR, no en el informe.
- Una sola etapa por sesión. No toques archivos que no tengan que ver con la etapa (regla 2).
- Lógica pura en `app/src/domain/` con pruebas; acceso a Firebase en `app/src/services/`; pantallas en `app/src/ui/` (regla 25).
- Para saber qué día es hoy (o de qué día/mes es un momento) se usa `domain/hoy.js` (`hoyArgentina`, `diaArgentina`), nunca la hora local de la PC (`getFullYear`, `getMonth`, `getDate`). Una prueba lo vigila.
- Prohibido silenciar errores (nada de `catch` vacíos). Si algo falla, se avisa al usuario.
- Antes de commitear, desde `app/`, según el tipo de cambio (ver modo mantenimiento): `npm test`, `npm run test:rules` y `npm run test:e2e` completas solo en cambios GRANDES o si Actions falla; si no, solo las relacionadas. La variable `SHOTS` tiene que apuntar a una carpeta temporal que exista. No se commitea nada con pruebas en rojo, ni nuevas ni viejas.
- Notas: cada cambio deja la suya en un archivo nuevo, `docs/notas/AAAA-MM-DD-tema.md` (decisiones, límites conocidos y pruebas cambiadas), y una línea con enlace en el índice de `notas.md`. No agregues entradas al historial viejo.
- Pendientes y límites conocidos: en `docs/pendientes.md`, una sola lista ordenada por prioridad. Sumá lo que quede abierto y sacá lo que resuelvas.
- Nunca subas datos reales, claves ni copias de seguridad (regla 17). El repo es público.
- Las pruebas e2e con dos navegadores esperan el cambio antes de leer (`cuandoSeVea`, en `app/tests/e2e/esperas.mjs`).

## Git
- Trabajá en una rama creada desde `main` actualizado. Nunca en `main` ni en `claude/continue-previous-page-2vgz2p`.
- Commit y push a la rama; un pull request en borrador por etapa (`gh pr create --draft --base main`). Nunca hagas push directo a `main`.
- El link de prueba se crea solo con la etiqueta vista-previa en el PR.
- Al terminar, decí qué revisar en el link de prueba (caruso-pruebas), aunque el cambio se haya mergeado solo.

## Merge y publicación (PROJECT_RULES 29)
Mergear a `main` publica la app y las reglas en la base real.

Mergeá vos, sin esperar una prueba manual, **solo si se cumple lo que pide el tipo de cambio**:
- CHICO: GitHub Actions en verde en el pull request.
- PLATA/IMPRESIÓN/REGLAS: no se mergea solo, salvo autorización de Mariano en el pedido; en ese caso, el arquitecto **APROBÓ** el diff y Actions en verde.
- GRANDE: las tres suites en verde, el arquitecto **APROBÓ** el diff final (el de lo último que se sube) y Actions en verde.

**No mergees: frená y preguntale a Mariano** si:
- el arquitecto dijo CONSULTAR;
- el cambio escribe o migra datos reales;
- cambia cómo se imprime algo (recibos, liquidaciones, notas, planillas)

(salvo autorización expresa de Mariano en el pedido).

Pasos:
1. `gh pr ready <n>`
2. `gh pr checks <n> --watch`, hasta que termine en verde.
3. `gh pr merge <n> --merge --delete-branch --auto`. **Nunca `--admin`.** (El repositorio no tiene activado "Allow auto-merge": con los chequeos ya en verde mergea en el momento. Si aun así da error, frená y avisá.)
4. Esperá la corrida de `main` (`gh run list --branch main`, `gh run watch <id> --exit-status`) y confirmá que terminó en `success`.
5. Si falla la publicación o algo se rompe: abrí enseguida un pull request con `git revert -m 1 <merge>` y avisale a Mariano. Mirá los límites de volver atrás al final de `docs/etapas-5-a-10.md`: si ya se escribieron datos nuevos, revertir puede no alcanzar.

## Entorno de Mariano
Windows. El repo está en `C:\Users\Mariano\proyectos\caruso-alquileres`. Node 22 o más, Java 21 (emuladores), GitHub CLI.

## graphify

This project has a knowledge graph at graphify-out/ with god nodes, community structure, and cross-file relationships.

Rules:
- When graphify-out/graph.json exists, run `graphify query "<question>"` before your first grep, search or source-file read for a codebase question, and put this rule in every subagent prompt that explores code. Read raw files only for lines the graph or an earlier read already located. Use `graphify path "<A>" "<B>"` for relationships and `graphify explain "<concept>"` for focused concepts. When the answer is under a Markdown heading, `graphify section "<heading>"` prints that section's text, so the .md need not be opened. These return a scoped subgraph, usually much smaller than GRAPH_REPORT.md or raw grep output.
- If graphify-out/wiki/index.md exists, use it for broad navigation instead of raw source browsing.
- Read graphify-out/GRAPH_REPORT.md only for broad architecture review or when query/path/explain do not surface enough context.
- After modifying code, run `graphify update .` to keep the graph current (AST-only, no API cost).
- A committed graphify-out/graph.json is rewritten whole on every build, so a large diff to it in a pull request is expected. Do not flag it as churn or suggest skipping the graph rebuild or its hooks.
