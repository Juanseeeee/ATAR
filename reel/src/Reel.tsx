import { AbsoluteFill, Audio, Sequence, staticFile } from 'remotion';
import { AUDIO, COLORS, FPS, SCENES } from './config';
import { Cierre } from './scenes/Cierre';
import { Industria } from './scenes/Industria';
import { Logo } from './scenes/Logo';
import { Pregunta } from './scenes/Pregunta';
import { Problema } from './scenes/Problema';
import { Resumen } from './scenes/Resumen';
import { Solucion } from './scenes/Solucion';

const seq = (scene: { from: number; dur: number }) => ({ from: scene.from * FPS, durationInFrames: scene.dur * FPS });

export const Reel = () => (
  <AbsoluteFill style={{ background: COLORS.noche }}>
    <Sequence {...seq(SCENES.industria)} name="1 · La industria"><Industria /></Sequence>
    <Sequence {...seq(SCENES.problema)} name="2 · El problema"><Problema /></Sequence>
    <Sequence {...seq(SCENES.resumen)} name="3 · El problema resumido"><Resumen /></Sequence>
    <Sequence {...seq(SCENES.pregunta)} name="4 · La pregunta"><Pregunta /></Sequence>
    <Sequence {...seq(SCENES.logo)} name="5 · Aparece ATAR"><Logo /></Sequence>
    <Sequence {...seq(SCENES.solucion)} name="6 · La solución"><Solucion /></Sequence>
    <Sequence {...seq(SCENES.cierre)} name="7 · Cierre"><Cierre /></Sequence>

    {/* Pistas temporales, generadas con `npm run audio`. La música se puede
        reemplazar por la definitiva sin tocar los efectos. La voz va encima. */}
    <Audio src={staticFile('audio/musica-temporal.wav')} volume={AUDIO.musica} />
    <Audio src={staticFile('audio/sfx.wav')} volume={AUDIO.sfx} />
  </AbsoluteFill>
);
