# La prueba del panel de Carmencita no espera las tipografías de Google

26/12/2026. Tipo CHICO: solo una prueba, la app no cambia.

- La publicación del PR 85 falló porque `flujo-carmencita-panel` pasó 30 segundos esperando que cargara la página. Relanzada, salió bien.
- La página pide las tipografías a Google y la prueba espera a que termine de cargar todo. Con esas direcciones sin contestar, en local falla con el mismo error. El log de la publicación no dice qué pedido se demoró: es la causa más probable, no una comprobada.
- Ahora la prueba bloquea esas direcciones, como ya hace `semilla.mjs` cuando se le pide. No se sacó ninguna comprobación.
- Límite: otras pruebas que abren la app por su cuenta siguen pidiendo las tipografías. Quedó en pendientes.

/ponytail-debt: sin pendientes en el código.
