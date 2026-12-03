# Mi Corte

App web para celular que recomienda **un** corte de pelo de hombre según la forma de la cara.

- Todo corre en el navegador: sin backend y sin API de IA.
- Las fotos **no salen del celular** ni se guardan: se procesan en memoria y se borran al empezar de nuevo.
- Detección de cara con MediaPipe Face Landmarker. El modelo y los archivos WASM están dentro del proyecto, en `public/mediapipe/`.

## Cómo funciona

1. Foto de frente (galería) → se corrige la orientación (EXIF) y se reduce a un máximo de 1280 px.
2. MediaPipe encuentra los puntos de la cara. Si no hay cara, hay más de una, la cara está girada o la foto no se puede leer, la app pide otra.
3. Con esos puntos se mide el largo de la cara, la frente, los pómulos y la mandíbula (ancho y ángulo), y se clasifica la cara en **ovalada, redonda, cuadrada o alargada** (`src/face.js`, objeto `UMBRALES`).
4. Forma + tipo de pelo + estilo → nombre del corte en `public/cortes.json`.

La foto de perfil solo se muestra como referencia; no se analiza.

## Editar los cortes

Abre `public/cortes.json` y cambia solo el texto entre comillas:

```json
"redonda": {
  "lacio": { "formal": "Pompadour clásico con lados cortos", "urbano": "High fade con copete (quiff)" },
  ...
}
```

Hay 32 combinaciones: 4 formas × 4 tipos de pelo × 2 estilos. No borres comas ni llaves. Si publicas en Vercel o Netlify, el cambio se ve apenas se vuelve a desplegar.

## Comandos

```bash
npm install
npm run dev      # desarrollo
npm run build    # genera dist/
npm run preview  # sirve dist/ para probar
```

Para verla en el celular en la misma red Wi‑Fi: `npm run dev` muestra una dirección "Network" (por ejemplo `http://192.168.1.20:5173`). Ábrela en el celular.

## Publicar

- **Vercel:** importa el repositorio. Ya trae `vercel.json` (comando `npm run build`, carpeta `dist`).
- **Netlify:** importa el repositorio. Ya trae `netlify.toml`. También puedes hacer `npm run build` y arrastrar la carpeta `dist` a https://app.netlify.com/drop.

## Actualizar MediaPipe

La versión de `@mediapipe/tasks-vision` está fijada en `package.json` porque los archivos de `public/mediapipe/` tienen que coincidir con ella. Si la actualizas, vuelve a copiar los WASM:

```bash
cp node_modules/@mediapipe/tasks-vision/wasm/vision_wasm_internal.* public/mediapipe/
```
