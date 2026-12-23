import { fillHole, spread, relight } from './fill.js';
onmessage = ({ data: { id, kind, image, extra, seed, guided } }) => {
  try { const result = kind === 'hole' ? fillHole(image, extra, seed, guided) : kind === 'light' ? relight(image, extra, seed) : spread(image, extra); postMessage({ id, result }, [(result.off ?? result).buffer]); }
  catch (err) { postMessage({ id, error: err.message }); }
};
