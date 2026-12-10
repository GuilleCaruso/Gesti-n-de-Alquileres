# Instrucciones para Claude Code — App de alquileres de Caruso Propiedades

Leé siempre, antes de tocar nada:
1. `PROJECT_RULES.md`: las 30 reglas son obligatorias. Si una tarea choca con una regla, frená y preguntá.
2. `notas.md`: lo que Guillermo pidió, aprobó y descartó.
3. `app/README.md`: estructura, comandos y modelo de datos.
4. `docs/diseno-propietarios-caja.md`: el diseño de Propietarios, Gastos, Arreglos, Liquidaciones y Caja y bancos.

## Forma de trabajar
- Antes de editar, mostrá un plan corto: qué archivos vas a tocar y por qué. Esperá el OK.
- Si existe `.claude/agents/arquitecto-caruso.md`, el OK del plan y el del diff (antes del push) los da un subagente Opus con esas instrucciones. Se frena y se consulta solo si responde CONSULTAR.
- Una sola etapa por sesión. No toques archivos que no tengan que ver con la etapa (regla 2).
- Lógica pura en `app/src/domain/` con pruebas; acceso a Firebase en `app/src/services/`; pantallas en `app/src/ui/` (regla 25).
- Prohibido silenciar errores (nada de `catch` vacíos). Si algo falla, se avisa al usuario.
- Antes de commitear, desde `app/`: `npm test`, `npm run test:rules` y `npm run test:e2e`. La variable `SHOTS` tiene que apuntar a una carpeta temporal que exista. No se commitea nada con pruebas en rojo, ni nuevas ni viejas.
- Anotá cada decisión nueva en `notas.md` (historial, con fecha).
- Nunca subas datos reales, claves ni copias de seguridad (regla 17). El repo es público.
- Las pruebas e2e con dos navegadores esperan el cambio antes de leer (`cuandoSeVea`, en `app/tests/e2e/esperas.mjs`).

## Git
- Trabajá en una rama creada desde `main` actualizado. Nunca en `main` ni en `claude/continue-previous-page-2vgz2p`.
- Commit y push a la rama; un pull request en borrador por etapa (`gh pr create --draft --base main`).
- Nunca mergees a `main`: lo hace Guillermo cuando aprueba el link de prueba.
- Al terminar, decí qué revisar en el link de prueba (caruso-pruebas).

## Entorno de Mariano
Windows. El repo está en `C:\Users\Mariano\proyectos\caruso-alquileres`. Node 22 o más, Java 21 (emuladores), GitHub CLI.
