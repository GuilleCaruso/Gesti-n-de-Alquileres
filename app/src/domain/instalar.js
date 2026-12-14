// Qué muestra Configuración sobre instalar la app: el botón (el navegador lo ofrece), la explicación del menú
// (no lo ofrece) o nada que hacer (ya se está usando instalada).
export function estadoInstalacion({ hayAviso, instalada }) {
  if (instalada) return 'instalada';
  return hayAviso ? 'boton' : 'explicar';
}
