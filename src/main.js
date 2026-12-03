import './style.css';
import { loadPhoto, canvasToUrl, ImageReadError } from './image.js';
import { loadFaceModel, analyzeFace, FaceError } from './face.js';

const $ = (id) => document.getElementById(id);

const MSG = {
  'no-face': 'No encontré una cara. Elige otra foto.',
  'many-faces': 'Hay más de una cara. Elige una foto donde salgas solo.',
  'not-frontal': 'Mira de frente a la cámara. Elige otra foto.',
  'too-small': 'Tu cara se ve muy pequeña. Elige una foto más de cerca.',
  unreadable: 'No pude leer esa foto. Elige otra.',
  model: 'No se pudo preparar la app. Revisa tu conexión y vuelve a abrirla.',
  cortes: 'No se pudo cargar la lista de cortes. Vuelve a abrir la app.',
};

const state = {
  forma: null,      // forma de la cara detectada en la foto de frente
  token: 0,         // evita mezclar resultados si se cambia la foto rápido
  urls: { front: null, side: null },
};

let cortesPromise = fetch(import.meta.env.BASE_URL + 'cortes.json', { cache: 'no-cache' })
  .then((r) => { if (!r.ok) throw new Error('cortes'); return r.json(); });
cortesPromise.catch(() => {});

// Empezamos a cargar el modelo apenas abre la app, para que esté listo al elegir la foto.
loadFaceModel().catch(() => {});

function selected(name) {
  const el = document.querySelector(`input[name="${name}"]:checked`);
  return el ? el.value : null;
}

function setMsg(el, text, kind = '') {
  el.textContent = text;
  el.className = 'msg' + (kind ? ' ' + kind : '');
}

function setPreview(which, url) {
  if (state.urls[which]) URL.revokeObjectURL(state.urls[which]);
  state.urls[which] = url && url.startsWith('blob:') ? url : null;
  const img = $(`${which}-preview`);
  const label = $(`${which}-label`);
  if (url) {
    img.src = url;
    img.hidden = false;
    label.classList.add('has-photo');
    $(`${which}-text`).textContent = 'Cambiar foto';
  } else {
    img.removeAttribute('src');
    img.hidden = true;
    label.classList.remove('has-photo');
    $(`${which}-text`).textContent = 'Elegir foto de la galería';
  }
}

function updateButton() {
  const missing = [];
  if (!state.forma) missing.push('foto de frente');
  if (!selected('pelo')) missing.push('tipo de pelo');
  if (!selected('estilo')) missing.push('estilo');
  $('go').disabled = missing.length > 0;
  $('go-hint').textContent = missing.length ? `Falta: ${missing.join(', ')}.` : '';
}

async function onFront(e) {
  const input = e.target;
  const file = input.files && input.files[0];
  input.value = ''; // permite volver a elegir la misma foto
  if (!file) return;

  const token = ++state.token;
  const msg = $('front-msg');
  state.forma = null;
  updateButton();
  setMsg(msg, 'Revisando la foto…', 'busy');
  $('front-label').classList.add('busy');

  try {
    let canvas;
    try {
      canvas = await loadPhoto(file);
    } catch (err) {
      throw err instanceof ImageReadError ? new FaceError('unreadable') : err;
    }
    if (token !== state.token) return;
    setPreview('front', await canvasToUrl(canvas));

    let result;
    try {
      result = await analyzeFace(canvas);
    } catch (err) {
      if (err instanceof FaceError) throw err;
      // Falló la carga del modelo (o algo inesperado al procesar)
      const modelOk = await loadFaceModel().then(() => true, () => false);
      throw new FaceError(modelOk ? 'unreadable' : 'model');
    }
    canvas.width = canvas.height = 0; // libera memoria
    if (token !== state.token) return;

    state.forma = result.forma;
    if (import.meta.env.DEV) window.__miCorte = result;
    setMsg(msg, '✓ Foto lista', 'ok');
  } catch (err) {
    if (token !== state.token) return;
    const code = err instanceof FaceError ? err.code : 'unreadable';
    if (code !== 'model') setPreview('front', null);
    setMsg(msg, MSG[code] || MSG.unreadable, 'error');
  } finally {
    if (token === state.token) $('front-label').classList.remove('busy');
    updateButton();
  }
}

async function onSide(e) {
  const input = e.target;
  const file = input.files && input.files[0];
  input.value = '';
  if (!file) return;
  const msg = $('side-msg');
  setMsg(msg, '');
  try {
    // Solo se muestra como referencia; no se analiza.
    const canvas = await loadPhoto(file, 600);
    setPreview('side', await canvasToUrl(canvas));
    canvas.width = canvas.height = 0;
  } catch {
    setPreview('side', null);
    setMsg(msg, MSG.unreadable, 'error');
  }
}

async function onGo() {
  const pelo = selected('pelo');
  const estilo = selected('estilo');
  if (!state.forma || !pelo || !estilo) return;
  let nombre;
  try {
    const cortes = await cortesPromise;
    nombre = cortes?.[state.forma]?.[pelo]?.[estilo];
  } catch {
    cortesPromise = fetch(import.meta.env.BASE_URL + 'cortes.json', { cache: 'no-cache' }).then((r) => r.json());
  }
  if (!nombre) {
    $('go-hint').textContent = MSG.cortes;
    return;
  }
  $('result-name').textContent = nombre;
  $('form-screen').hidden = true;
  $('result-screen').hidden = false;
  window.scrollTo(0, 0);
}

function reset() {
  state.token++;
  state.forma = null;
  setPreview('front', null);
  setPreview('side', null);
  setMsg($('front-msg'), '');
  setMsg($('side-msg'), '');
  $('front-label').classList.remove('busy');
  document.querySelectorAll('input[type="radio"]').forEach((r) => { r.checked = false; });
  $('result-name').textContent = '';
  $('result-screen').hidden = true;
  $('form-screen').hidden = false;
  updateButton();
  window.scrollTo(0, 0);
}

$('front-input').addEventListener('change', onFront);
$('side-input').addEventListener('change', onSide);
document.querySelectorAll('input[type="radio"]').forEach((r) => r.addEventListener('change', updateButton));
$('go').addEventListener('click', onGo);
$('again').addEventListener('click', reset);
updateButton();
