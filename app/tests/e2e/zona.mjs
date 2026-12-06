// La app se usa en Argentina y el "solo lo de hoy" se cuenta con ese día. Las pruebas corren con esa zona,
// en el navegador (timezoneId) y en Node (el "hoy" de los chequeos), esté donde esté la máquina.
export const ZONA = 'America/Argentina/Buenos_Aires';
process.env.TZ = ZONA;
