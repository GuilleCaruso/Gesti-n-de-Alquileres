# 14/12/2026 – Barra de arriba: los grupos con nombre

Decidido con Guillermo después de ver la [barra nueva](2026-12-14-barra-superior.md) en la vista previa. Solo pantalla: no cambian secciones, permisos, rutas, datos ni impresión.

## Qué cambia

- "Cobrar", "Alquileres" y "Plata" pasan a ser **Cobranza**, **Administración** y **Propietarios**, escritos en la barra y con una flechita (antes eran íconos). Las secciones de adentro no cambian.
- Sistema sigue como ícono (el engranaje de Configuración), con su nombre al pasar el mouse.

## Decisiones

- Hasta 900 px de ancho los tres nombres no entran junto al buscador: van en un botón ☰ que los despliega con un título por grupo. Al cruzar ese ancho los grupos se vuelven a dibujar y lo abierto se cierra.
- Desde 901 px el buscador queda de 220 px o más; hasta 1024 px la barra usa menos relleno para asegurarlo (en Linux las letras miden distinto).
- El aviso "PRUEBAS · datos de mentira" va sobre el logo hasta 1200 px (antes 860), para no achicar el buscador.
- Se sacaron los íconos `billete`, `llave`, `billetera` y `ajustes`; se sumó `menu` (☰).

## Pruebas cambiadas

- `flujo-barra`: los grupos se buscan por `data-menu` (los que tienen nombre ya no llevan `aria-label` ni `title`), el recorrido con Tab lee los nombres nuevos, y a 320 px se prueba el ☰ y Sistema en lugar de los cuatro íconos. Suma 901, 1024 y 1366 px, y el paso de ancho a angosto.
- `menu.test.js`: etiquetas nuevas, y que solo Sistema sea un ícono.
