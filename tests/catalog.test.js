import test from 'node:test';
import assert from 'node:assert/strict';
import { createCatalog, simulatedCatalog } from '../assets/js/command-catalog.js';

test('el catálogo simulado usa ids distintos y conserva nombres', () => {
  const catalog = simulatedCatalog(1);
  assert.equal(catalog.resolveByCode(1).nombre, 'AVANZAR');
  assert.equal(catalog.resolveByCode(1).id_comando, 9001);
  assert.equal(catalog.resolveByCode(7), null);
});

test('el catálogo remoto filtra códigos bloqueados sin inventar ids', () => {
  const catalog = createCatalog([{ id_comando: 41, id_vehiculo: 1, codigo: 0, nombre: 'DETENER', activo: true }, { id_comando: 42, id_vehiculo: 1, codigo: 11, nombre: 'APAGAR', activo: true }]);
  assert.equal(catalog.resolveByCode(0).id_comando, 41);
  assert.equal(catalog.resolveByCode(11), null);
});
