// Memoria de ventas, planilla de visita y la vista de Hoy del administrador (docs/caru.md, secciones 3, 6 y 7).
import { describe, expect, test } from 'vitest';
import { alertasDe, cambiosDeLaFicha, datosDelPedido, deQuien, fichaConDireccion, flujoDeTasacion, pasoDePlanilla } from '../../src/domain/caru-ventas.js';
import { armarFlujo, FLUJOS_V1 } from '../../src/domain/caru-flujos.js';

const ficha = (extra = {}) => ({ id: 'l1', direccion: 'Av. Siempre Viva 742', contacto: { nombre: 'Ana', telefono: '11 5555-0000' }, motivo: 'venta', estado: 'inactivo', casos: ['k1'], ...extra });
const tasacion = () => ({ id: 'tasacion', ...armarFlujo(FLUJOS_V1[0]) });

describe('una sola ficha por propiedad', () => {
  test('la dirección se compara sin mayúsculas, tildes ni espacios de más', () => {
    const fichas = [ficha(), ficha({ id: 'l2', direccion: 'Pasaje Perú 10' })];
    expect(fichaConDireccion(fichas, '  av.  siempre   VIVA 742 ')?.id).toBe('l1');
    expect(fichaConDireccion(fichas, 'pasaje peru 10')?.id).toBe('l2');
    expect(fichaConDireccion(fichas, 'Av. Siempre Viva 744')).toBeNull();
    expect(fichaConDireccion([ficha({ direccion: '' })], ' ')).toBeNull();
  });

  test('el Pedido no pisa con vacíos el contacto ni el motivo', () => {
    const r = cambiosDeLaFicha(ficha(), { direccion: 'Av. Siempre Viva 742', contacto: { nombre: 'Ana María', telefono: '' }, motivo: '' }, 'k1');
    expect(r).toEqual({ direccion: 'Av. Siempre Viva 742', contacto: { nombre: 'Ana María', telefono: '11 5555-0000' }, motivo: 'venta' });
  });

  test('la dirección solo se corrige si la ficha no tiene otros casos', () => {
    const datos = { direccion: 'Siempre Viva 742 PB', contacto: { nombre: '', telefono: '' }, motivo: '' };
    expect(cambiosDeLaFicha(ficha({ casos: ['k1'] }), datos, 'k1').direccion).toBe('Siempre Viva 742 PB');
    expect(cambiosDeLaFicha(ficha({ casos: ['k0', 'k1'] }), datos, 'k1').direccion).toBe('Av. Siempre Viva 742');
    expect(cambiosDeLaFicha(ficha({ casos: ['k0'] }), datos, 'k1').direccion).toBe('Av. Siempre Viva 742');
  });

  test('la ventana del Pedido sale con los datos de la ficha', () => {
    expect(datosDelPedido(ficha())).toEqual({ direccion: 'Av. Siempre Viva 742', nombre: 'Ana', telefono: '11 5555-0000', motivo: 'venta' });
  });

  test('para reactivar se usa el flujo activo, a mano, que crea la ficha', () => {
    const otro = { ...tasacion(), id: 'otro' };
    expect(flujoDeTasacion([otro, tasacion()]).id).toBe('tasacion');
    expect(flujoDeTasacion([{ ...tasacion(), activo: false }, otro]).id).toBe('otro');
    expect(flujoDeTasacion([{ ...tasacion(), arranque: 'recurrente' }])).toBeNull();
  });
});

describe('planilla de visita', () => {
  test('usa el formulario de los datos de la visita, no el del Pedido', () => {
    expect(pasoDePlanilla(tasacion().pasos).id).toBe('datos');
  });
  test('los casos que no son de tasación no la tienen', () => {
    for (const id of ['reparacion', 'renovacion']) expect(pasoDePlanilla(armarFlujo(FLUJOS_V1.find((f) => f.id === id)).pasos)).toBeNull();
  });
});

describe('Hoy del administrador', () => {
  const yo = { uid: 'a1', rol: 'admin' };
  const grupos = { administracion: { miembros: ['e1'] } };
  const tareas = [
    { id: '1', responsableUid: 'a1', estado: 'pendiente', vence: '2026-12-14' },
    { id: '2', responsableUid: 'e1', estado: 'pendiente', vence: '2026-12-14', alerta: true },
    { id: '3', responsableUid: null, grupo: 'administracion', estado: 'pendiente', vence: '2026-12-14' },
    { id: '4', responsableUid: 'e2', estado: 'hecha', vence: '2026-12-14', alerta: true },
    { id: '5', responsableUid: 'e2', estado: 'pendiente', vence: '2027-03-01', alerta: true },
  ];
  const ids = (l) => l.map((t) => t.id);

  test('mías, de una persona (con lo libre de su grupo) o todas', () => {
    expect(ids(deQuien(tareas, '', yo, grupos))).toEqual(['1']);
    expect(ids(deQuien(tareas, 'e1', yo, grupos))).toEqual(['2', '3']);
    expect(ids(deQuien(tareas, 'todas', yo, grupos))).toEqual(['1', '2', '3', '4', '5']);
  });

  test('las alertas son las pendientes reprogramadas 3 veces, aunque venzan lejos', () => {
    expect(ids(alertasDe(tareas))).toEqual(['2', '5']);
  });
});
