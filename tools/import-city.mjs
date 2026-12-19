// Convert an Overpass JSON snapshot to the shared offline street network.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const bounds = [33.19, -8.56, 33.278, -8.445];
const main = /^(motorway|trunk|primary|secondary|tertiary)(_link)?$/;
const narrow = /^(path|footway|cycleway|steps|pedestrian|bridleway|track|corridor)$/;
const excluded = /^(construction|proposed|abandoned|disused|razed|planned|platform|rest_area|services|elevator|bus_stop|traffic_signals|raceway|via_ferrata|escape)$/;
const output = new URL('../src/el-jadida-data.js', import.meta.url);

export function importCity(snapshot) {
  if (!Array.isArray(snapshot?.elements) || snapshot.remark) {
    throw Error('Extrait Overpass incomplet ou invalide.');
  }
  const [south, west, north, east] = bounds;
  const lat0 = (south + north) / 2, lon0 = (west + east) / 2;
  const metres = 111195, longitudeScale = metres * Math.cos(lat0 * Math.PI / 180);
  const project = ({ lat, lon }) => [Math.round((lon - lon0) * longitudeScale * 10) / 10,
    Math.round((lat0 - lat) * metres * 10) / 10];
  const inside = ({ lat, lon }) => lat >= south && lat <= north && lon >= west && lon <= east;
  const finite = p => Number.isFinite(p?.lat) && Number.isFinite(p?.lon);
  const nodes = [], edges = [], coast = [], ways = [];
  const index = new Map(), seen = new Set();
  const addNode = (id, p) => {
    if (!index.has(id)) index.set(id, nodes.push(project(p)) - 1);
    return index.get(id);
  };

  for (const way of snapshot.elements) {
    if (way.type !== 'way' || !Array.isArray(way.geometry) || !Array.isArray(way.nodes) ||
      way.geometry.length !== way.nodes.length) continue;
    const tags = way.tags ?? {}, highway = tags.highway;
    if (tags.natural === 'coastline') {
      const points = way.geometry.filter(finite).map(project);
      if (points.length > 1) coast.push(points);
      continue;
    }
    if (!highway || excluded.test(highway) || tags.area === 'yes' || tags.access === 'private' ||
      tags.access === 'no' || tags.construction === 'yes') continue;
    const kind = main.test(highway) ? 2 : narrow.test(highway) || tags.service === 'alley' ? 0 : 1;
    const taggedWidth = Number.parseFloat(tags.width);
    const width = kind === 0 ? 3.8 : kind === 1 ? 7 : 12;
    const half = Math.round((Number.isFinite(taggedWidth) && taggedWidth > 0 ?
      Math.min(24, Math.max(3.8, taggedWidth)) : width) * 5) / 10;
    const first = edges.length;
    for (let i = 1; i < way.nodes.length; i++) {
      const p = way.geometry[i - 1], q = way.geometry[i];
      const pId = way.nodes[i - 1], qId = way.nodes[i];
      if (!finite(p) || !finite(q) || pId === qId || (!inside(p) && !inside(q))) continue;
      const a = addNode(pId, p), b = addNode(qId, q);
      if (nodes[a][0] === nodes[b][0] && nodes[a][1] === nodes[b][1]) continue;
      const key = a < b ? `${a}:${b}` : `${b}:${a}`;
      if (seen.has(key)) continue;
      seen.add(key);
      edges.push([a, b, half, kind]);
    }
    if (edges.length > first) ways.push(way.id);
  }
  if (!edges.length) throw Error('Aucune voie exploitable dans la zone d’El Jadida.');
  return { date: snapshot.osm3s?.timestamp_osm_base ?? null, bounds, nodes, edges, coast, ways };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  if (!process.argv[2]) throw Error('Usage : node tools/import-city.mjs extrait-overpass.json');
  const input = readFileSync(process.argv[2], 'utf8');
  if (!input.trimStart().startsWith('{')) throw Error('Le serveur Overpass n’a pas renvoyé de JSON.');
  const city = importCity(JSON.parse(input));
  writeFileSync(output, '// © les contributeurs d’OpenStreetMap, ODbL 1.0. Voir docs/recherche.md.\n' +
    'globalThis.ZanqaCityData = ' + JSON.stringify(city) + ';\n');
  console.log(`${city.ways.length} voies • ${city.edges.length} segments • ${city.nodes.length} points`);
}
