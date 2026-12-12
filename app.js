import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { TransformControls } from 'three/addons/controls/TransformControls.js';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const canvas = document.querySelector('#scene');
const viewport = document.querySelector('#viewport');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 100);
camera.position.set(6.8, 5.7, 8.6);
const orbit = new OrbitControls(camera, renderer.domElement);
orbit.target.set(0, 0.7, 0);
orbit.enableDamping = true;
orbit.dampingFactor = 0.07;
orbit.maxPolarAngle = Math.PI * 0.49;
orbit.minDistance = 2.5;
orbit.maxDistance = 25;
orbit.update();
scene.add(new THREE.HemisphereLight(0xc8d3ff, 0x36313a, 2.15));
const keyLight = new THREE.DirectionalLight(0xfff3df, 3.1);
keyLight.position.set(-4, 9, 6);
keyLight.castShadow = true;
keyLight.shadow.mapSize.set(1024, 1024);
keyLight.shadow.camera.left = -8;
keyLight.shadow.camera.right = 8;
keyLight.shadow.camera.top = 8;
keyLight.shadow.camera.bottom = -8;
scene.add(keyLight);
const fill = new THREE.DirectionalLight(0x8290ff, 1.1);
fill.position.set(6, 4, -5);
scene.add(fill);

// A subtle ground plane catches shadows; the visible grid is the modeling floor.
const grid = new THREE.GridHelper(30, 30, 0x6a7082, 0x424552);
grid.position.y = 0;
grid.material.transparent = true;
grid.material.opacity = 0.78;
scene.add(grid);
const floor = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), new THREE.ShadowMaterial({ opacity: 0.18 }));
floor.rotation.x = -Math.PI / 2;
floor.position.y = -0.012;
floor.receiveShadow = true;
scene.add(floor);
const transform = new TransformControls(camera, renderer.domElement);
transform.setMode('translate');
transform.setSpace('world');
transform.setSize(0.85);
scene.add(transform);
transform.addEventListener('dragging-changed', e => { orbit.enabled = !e.value; });
transform.addEventListener('objectChange', refreshInspector);

const objects = [];
let selected = null;
let selectedSet = new Set();
let selectionGroup = null;
let brushMode = null;
let brushDown = false;
let brushColor = new THREE.Color('#7c8cff');
let sculptDirection = 1;
let serial = 0;
const palettes = ['#7c8cff', '#e8916b', '#70c8a4', '#d49be8', '#e6c36f', '#70bbd1'];
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
let downPoint = null;
function makeGeometry(type) {
  if (type === 'sphere') return new THREE.SphereGeometry(0.58, 48, 36);
  if (type === 'cylinder') return new THREE.CylinderGeometry(0.48, 0.48, 1.15, 48, 14);
  if (type === 'cone') return new THREE.ConeGeometry(0.62, 1.25, 48, 14);
  return new THREE.BoxGeometry(1.1, 1.1, 1.1, 14, 14, 14);
}
function labelFor(type) { return ({ box: 'Küp', sphere: 'Küre', cylinder: 'Silindir', cone: 'Koni' })[type] || 'Küp'; }
function createObject(type = 'box') {
  serial++;
  const material = new THREE.MeshStandardMaterial({ color: palettes[(serial - 1) % palettes.length], roughness: 0.38, metalness: 0.08 });
  const mesh = new THREE.Mesh(makeGeometry(type), material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.position.set((objects.length % 3 - 1) * 1.25, type === 'box' || type === 'sphere' ? 0.56 : 0.63, Math.floor(objects.length / 3) * 1.25);
  mesh.userData.type = type;
  mesh.userData.name = labelFor(type) + ' ' + serial;
  scene.add(mesh);
  objects.push(mesh);
  selectObject(mesh);
  renderObjectList();
  document.querySelector('#objectCount').textContent = objects.length + ' NESNE';
}
function clearSelectionGroup() {
  transform.detach();
  if (!selectionGroup) return;
  for (const child of [...selectionGroup.children]) scene.attach(child);
  scene.remove(selectionGroup);
  selectionGroup = null;
}
function attachSelectionGroup() {
  if (selectedSet.size < 2) {
    transform.detach();
    if (selected && !brushMode) transform.attach(selected);
    return;
  }
  if (!selectionGroup) {
    selectionGroup = new THREE.Group();
    selectionGroup.name = 'Seçim grubu';
    const selectionBounds = new THREE.Box3();
    for (const object of selectedSet) { object.updateWorldMatrix(true, false); selectionBounds.expandByObject(object); }
    selectionGroup.position.copy(selectionBounds.getCenter(new THREE.Vector3()));
    scene.add(selectionGroup);
    for (const object of selectedSet) selectionGroup.attach(object);
  }
  if (brushMode) transform.detach();
  else transform.attach(selectionGroup);
}
function selectObject(object) {
  clearSelectionGroup();
  selected = object;
  selectedSet = object ? new Set([object]) : new Set();
  transform.detach();
  if (selected && !brushMode) transform.attach(selected);
  renderObjectList();
  refreshInspector();
}
function toggleObjectSelection(object) {
  clearSelectionGroup();
  if (selectedSet.has(object)) selectedSet.delete(object);
  else selectedSet.add(object);
  if (selectedSet.has(object)) selected = object;
  else if (selected === object) selected = [...selectedSet].at(-1) || null;
  attachSelectionGroup();
  renderObjectList();
  refreshInspector();
}
function renderObjectList() {
  const list = document.querySelector('#objectList');
  list.replaceChildren();
  [...objects].reverse().forEach(object => {
    const row = document.createElement('button');
    row.className = 'object-row' + (selectedSet.has(object) ? ' selected' : '') + (object === selected ? ' active' : '');
    row.type = 'button';
    const icon = object.userData.type === 'sphere' ? '●' : object.userData.type === 'cone' ? '▲' : object.userData.type === 'cylinder' ? '⬭' : '▧';
    row.innerHTML = '<span class="object-cube">' + icon + '</span><span></span><span class="eye">◉</span>';
    row.children[1].textContent = object.userData.name;
    row.addEventListener('click', event => event.shiftKey ? toggleObjectSelection(object) : selectObject(object));
    list.append(row);
  });
}
function refreshInspector() {
  document.querySelectorAll('[data-vector]').forEach(input => {
    input.disabled = !selected;
    if (!selected) { input.value = ''; return; }
    const vector = selected[input.dataset.vector];
    const value = input.dataset.vector === 'rotation' ? THREE.MathUtils.radToDeg(vector[input.dataset.axis]) : vector[input.dataset.axis];
    input.value = Number(value.toFixed(2));
  });
  const color = document.querySelector('#colorInput');
  color.disabled = !selected;
  if (selected) {
    color.value = '#' + (selected.material.vertexColors ? brushColor.getHexString() : selected.material.color.getHexString());
    brushColor.set(color.value);
    document.querySelector('#colorLabel').textContent = color.value.toUpperCase();
    document.querySelector('#selectedType').textContent = selected.userData.type.toUpperCase();
  } else {
    document.querySelector('#colorLabel').textContent = '—';
    document.querySelector('#selectedType').textContent = '—';
  }
  document.querySelector('#joinBtn').disabled = selectedSet.size < 2;
}
function setTransformMode(mode) {
  brushMode = mode === 'paint' || mode === 'sculpt' ? mode : null;
  document.querySelectorAll('.tool-btn').forEach(button => button.classList.toggle('selected', button.dataset.mode === mode));
  viewport.classList.toggle('brush-active', !!brushMode);
  if (brushMode) transform.detach();
  else { transform.setMode(mode); attachSelectionGroup(); }
  const cursor = document.querySelector('#brushCursor');
  if (cursor) cursor.style.display = brushMode ? 'block' : 'none';
}
function addFromButton(type) {
  document.querySelectorAll('.add-shape').forEach(button => button.classList.toggle('active', button.dataset.shape === type));
  createObject(type);
}
document.querySelectorAll('.add-shape').forEach(button => button.addEventListener('click', () => addFromButton(button.dataset.shape)));
document.querySelectorAll('.tool-btn').forEach(button => button.addEventListener('click', () => setTransformMode(button.dataset.mode)));
document.querySelectorAll('.sculpt-btn').forEach(button => button.addEventListener('click', () => {
  sculptDirection = button.dataset.sculpt === 'carve' ? -1 : 1;
  document.querySelectorAll('.sculpt-btn').forEach(item => item.classList.toggle('selected', item === button));
}));
for (const [id, outputId] of [['brushSize', 'brushSizeValue'], ['brushStrength', 'brushStrengthValue']]) {
  const input = document.querySelector('#' + id);
  input.addEventListener('input', () => { document.querySelector('#' + outputId).value = Number(input.value).toFixed(2); });
}
function ensureVertexColors(mesh) {
  const geometry = mesh.geometry;
  if (!geometry.getAttribute('color')) {
    const position = geometry.getAttribute('position');
    const base = mesh.material.color.clone();
    const colors = new Float32Array(position.count * 3);
    for (let i = 0; i < position.count; i++) { colors[i * 3] = base.r; colors[i * 3 + 1] = base.g; colors[i * 3 + 2] = base.b; }
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  }
  mesh.material.color.set(0xffffff);
  mesh.material.vertexColors = true;
  mesh.material.needsUpdate = true;
}
function paintOrSculptAt(event) {
  if (!selected || !brushMode) return;
  const rect = canvas.getBoundingClientRect();
  pointer.set(((event.clientX - rect.left) / rect.width) * 2 - 1, -((event.clientY - rect.top) / rect.height) * 2 + 1);
  raycaster.setFromCamera(pointer, camera);
  selected.updateWorldMatrix(true, false);
  const hit = raycaster.intersectObject(selected, false)[0];
  if (!hit) return;
  const geometry = selected.geometry;
  const position = geometry.getAttribute('position');
  const radius = Number(document.querySelector('#brushSize').value);
  const strength = Number(document.querySelector('#brushStrength').value);
  const radiusSq = radius * radius;
  if (brushMode === 'paint') ensureVertexColors(selected);
  const colors = brushMode === 'paint' ? geometry.getAttribute('color') : null;
  const normalAttr = geometry.getAttribute('normal');
  const localHit = selected.worldToLocal(hit.point.clone());
  const worldVertex = new THREE.Vector3();
  const localNormal = new THREE.Vector3();
  const paint = brushColor.clone();
  let changed = false;
  for (let i = 0; i < position.count; i++) {
    worldVertex.fromBufferAttribute(position, i).applyMatrix4(selected.matrixWorld);
    const distanceSq = worldVertex.distanceToSquared(hit.point);
    if (distanceSq > radiusSq) continue;
    const falloff = 1 - Math.sqrt(distanceSq) / radius;
    const weight = falloff * falloff;
    if (brushMode === 'paint') {
      const old = new THREE.Color(colors.getX(i), colors.getY(i), colors.getZ(i));
      old.lerp(paint, Math.min(1, weight * 0.72));
      colors.setXYZ(i, old.r, old.g, old.b);
    } else {
      localNormal.fromBufferAttribute(normalAttr, i).normalize();
      const amount = strength * weight * sculptDirection;
      position.setXYZ(i, position.getX(i) + localNormal.x * amount, position.getY(i) + localNormal.y * amount, position.getZ(i) + localNormal.z * amount);
    }
    changed = true;
  }
  if (changed) {
    position.needsUpdate = true;
    if (colors) colors.needsUpdate = true;
    geometry.computeVertexNormals();
    geometry.computeBoundingSphere();
    geometry.computeBoundingBox();
  }
}
document.querySelectorAll('[data-vector]').forEach(input => input.addEventListener('change', () => {
  if (!selected) return;
  const axis = input.dataset.axis;
  const value = Number(input.value) || 0;
  selected[input.dataset.vector][axis] = input.dataset.vector === 'rotation' ? THREE.MathUtils.degToRad(value) : value;
  if (input.dataset.vector === 'scale' && selected.scale[axis] === 0) selected.scale[axis] = 0.01;
  refreshInspector();
}));
document.querySelector('#colorInput').addEventListener('input', event => {
  if (!selected) return;
  brushColor.set(event.target.value);
  if (!brushMode) selected.material.color.set(event.target.value);
  document.querySelector('#colorLabel').textContent = event.target.value.toUpperCase();
});
document.querySelector('#joinBtn').addEventListener('click', joinSelection);
function joinSelection() {
  if (selectedSet.size < 2) return;
  clearSelectionGroup();
  const parts = [...selectedSet];
  const geometries = [];
  for (const part of parts) {
    part.updateWorldMatrix(true, false);
    const geometry = part.geometry.clone();
    const position = geometry.getAttribute('position');
    let colors = geometry.getAttribute('color');
    if (!colors) {
      const base = part.material.color.clone();
      const data = new Float32Array(position.count * 3);
      for (let i = 0; i < position.count; i++) { data[i * 3] = base.r; data[i * 3 + 1] = base.g; data[i * 3 + 2] = base.b; }
      geometry.setAttribute('color', new THREE.BufferAttribute(data, 3));
    } else if (!part.material.vertexColors) {
      const base = part.material.color;
      for (let i = 0; i < colors.count; i++) colors.setXYZ(i, colors.getX(i) * base.r, colors.getY(i) * base.g, colors.getZ(i) * base.b);
    }
    geometry.applyMatrix4(part.matrixWorld);
    geometries.push(geometry);
  }
  const mergedGeometry = mergeGeometries(geometries, false);
  geometries.forEach(geometry => geometry.dispose());
  if (!mergedGeometry) { console.error('Parçalar birleştirilemedi.'); return; }
  mergedGeometry.computeBoundingBox();
  const center = mergedGeometry.boundingBox.getCenter(new THREE.Vector3());
  mergedGeometry.translate(-center.x, -center.y, -center.z);
  const merged = new THREE.Mesh(mergedGeometry, new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.4, metalness: 0.06 }));
  merged.position.copy(center);
  merged.castShadow = true;
  merged.receiveShadow = true;
  merged.userData.type = 'joined';
  merged.userData.name = 'Birleşik parça';
  for (const part of parts) {
    scene.remove(part);
    part.geometry.dispose();
    part.material.dispose();
    const index = objects.indexOf(part);
    if (index >= 0) objects.splice(index, 1);
  }
  scene.add(merged);
  objects.push(merged);
  selectedSet = new Set([merged]);
  selectObject(merged);
  document.querySelector('#objectCount').textContent = objects.length + ' NESNE';
}
document.querySelector('#deleteBtn').addEventListener('click', () => {
  if (!selected) return;
  clearSelectionGroup();
  const removedItems = selectedSet.size > 1 ? [...selectedSet] : [selected];
  for (const removed of removedItems) {
    const index = objects.indexOf(removed);
    if (index >= 0) objects.splice(index, 1);
    scene.remove(removed);
    removed.geometry.dispose();
    removed.material.dispose();
  }
  selectObject(objects.at(-1) || null);
  document.querySelector('#objectCount').textContent = objects.length + ' NESNE';
});
function frameSelection() {
  if (!selected) return;
  const bounds = new THREE.Box3().setFromObject(selected);
  const center = bounds.getCenter(new THREE.Vector3());
  const size = bounds.getSize(new THREE.Vector3()).length();
  orbit.target.copy(center);
  camera.position.copy(center).addScaledVector(new THREE.Vector3(1, 0.78, 1).normalize(), Math.max(size * 2.6, 3.2));
  orbit.update();
}
document.querySelector('#frameBtn').addEventListener('click', frameSelection);
const brushCursor = document.querySelector('#brushCursor');
canvas.addEventListener('pointerdown', event => {
  if (brushMode && selected) {
    brushDown = true;
    orbit.enabled = false;
    canvas.setPointerCapture(event.pointerId);
    paintOrSculptAt(event);
    return;
  }
  downPoint = { x: event.clientX, y: event.clientY };
});
canvas.addEventListener('pointermove', event => {
  if (!brushMode) return;
  const rect = canvas.getBoundingClientRect();
  const size = Number(document.querySelector('#brushSize').value);
  const distance = camera.position.distanceTo(selected?.getWorldPosition(new THREE.Vector3()) || orbit.target);
  const px = Math.max(12, Math.min(140, 2 * size * rect.height / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * distance)));
  brushCursor.style.left = (event.clientX - rect.left) + 'px';
  brushCursor.style.top = (event.clientY - rect.top) + 'px';
  brushCursor.style.width = px + 'px';
  brushCursor.style.height = px + 'px';
  if (brushDown) paintOrSculptAt(event);
});
canvas.addEventListener('pointerup', event => {
  if (brushDown) {
    brushDown = false;
    orbit.enabled = true;
    if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
    return;
  }
  if (!downPoint || Math.hypot(event.clientX - downPoint.x, event.clientY - downPoint.y) > 4 || transform.dragging) { downPoint = null; return; }
  const shift = event.shiftKey;
  downPoint = null;
  const rect = canvas.getBoundingClientRect();
  pointer.set(((event.clientX - rect.left) / rect.width) * 2 - 1, -((event.clientY - rect.top) / rect.height) * 2 + 1);
  raycaster.setFromCamera(pointer, camera);
  const hit = raycaster.intersectObjects(objects, false)[0];
  if (hit) shift ? toggleObjectSelection(hit.object) : selectObject(hit.object);
});
canvas.addEventListener('pointercancel', () => { brushDown = false; orbit.enabled = true; });
document.querySelector('#exportBtn').addEventListener('click', () => {
  if (!objects.length) return;
  const button = document.querySelector('#exportBtn');
  const label = button.querySelector('span');
  const exporter = new GLTFExporter();
  label.textContent = 'Hazırlanıyor…';
  exporter.parse(objects, result => {
    const blob = new Blob([result], { type: 'model/gltf-binary' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'model.glb';
    document.body.append(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
    label.textContent = 'GLB indir';
  }, error => {
    console.error('Model dışa aktarılamadı:', error);
    label.textContent = 'Dışa aktarma hatası';
    window.setTimeout(() => { label.textContent = 'GLB indir'; }, 1800);
  }, { binary: true });
});
window.addEventListener('keydown', event => {
  if (event.target instanceof HTMLInputElement) return;
  const key = event.key.toLowerCase();
  if (key === '1') addFromButton('box');
  if (key === '2') addFromButton('sphere');
  if (key === '3') addFromButton('cylinder');
  if (key === '4') addFromButton('cone');
  if (key === 'w') setTransformMode('translate');
  if (key === 'e') setTransformMode('rotate');
  if (key === 'r') setTransformMode('scale');
  if (key === 'p') setTransformMode('paint');
  if (key === 't') setTransformMode('sculpt');
  if ((key === 'delete' || key === 'backspace') && selected) document.querySelector('#deleteBtn').click();
});
function resize() {
  const { width, height } = viewport.getBoundingClientRect();
  renderer.setSize(width, height, false);
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
}
new ResizeObserver(resize).observe(viewport);
resize();
createObject('box');
function animate() {
  requestAnimationFrame(animate);
  orbit.update();
  renderer.render(scene, camera);
}
animate();
if (window.websim?.screenshotReady) window.websim.screenshotReady();