'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { atarApi, type AssistantStatusRecord } from '@/lib/atar-api';

/**
 * Voz del asistente del comprador: grabar y transcribir (ElevenLabs Scribe),
 * leer en voz alta las respuestas (ElevenLabs TTS) y preparar fotos para
 * mandarle a Claude. Lo comparten el asesor de compra y el armado de pedidos.
 */

const VOICE_KEY = 'atar:buyer:assistant-voice';
const MAX_RECORDING_SECONDS = 120;
const MAX_IMAGE_SIDE = 1800;

export type PreparedImage = { data: string; previewUrl: string };

export function blobToBase64(blob: Blob) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '');
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

/** Achica la foto (las de celular pesan varios MB) y la pasa a JPEG. */
export async function prepareImage(file: File): Promise<PreparedImage> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, MAX_IMAGE_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const context = canvas.getContext('2d');
  if (!context) throw new Error('canvas');
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.85));
  if (!blob) throw new Error('toBlob');
  return { data: await blobToBase64(blob), previewUrl: URL.createObjectURL(blob) };
}

function pickAudioMimeType() {
  const candidates = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'];
  return candidates.find((type) => typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(type)) ?? '';
}

export function errorText(error: unknown, fallback: string) {
  return error instanceof Error && error.message ? error.message : fallback;
}

export function useVoiceIO({
  token,
  onTranscript,
  onError,
}: {
  token: string;
  /** Lo que dijo el comprador, ya en texto. */
  onTranscript: (text: string) => void | Promise<void>;
  onError: (message: string | null) => void;
}) {
  const [status, setStatus] = useState<AssistantStatusRecord | null>(null);
  const [voiceOn, setVoiceOn] = useState(true);
  const [recording, setRecording] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [seconds, setSeconds] = useState(0);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const discardRef = useRef(false);
  const timerRef = useRef<number | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const voiceOnRef = useRef(true);
  const callbacksRef = useRef({ onTranscript, onError });

  useEffect(() => {
    callbacksRef.current = { onTranscript, onError };
  }, [onTranscript, onError]);

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    atarApi
      .getAssistantStatus(token)
      .then((value) => {
        if (!cancelled) setStatus(value);
      })
      .catch(() => {
        if (!cancelled) setStatus({ assistant: false, transcription: false, voice: false });
      });
    return () => {
      cancelled = true;
    };
  }, [token]);

  // Preferencia de voz guardada (leída después de montar).
  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        if (window.localStorage.getItem(VOICE_KEY) === 'off') {
          voiceOnRef.current = false;
          setVoiceOn(false);
        }
      } catch {
        // Sin almacenamiento: queda la voz activada.
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  // Al salir: cortar micrófono, temporizador y audio.
  useEffect(
    () => () => {
      discardRef.current = true;
      recorderRef.current?.stream.getTracks().forEach((track) => track.stop());
      if (timerRef.current) window.clearInterval(timerRef.current);
      audioRef.current?.pause();
    },
    [],
  );

  const stopSpeaking = useCallback(() => {
    audioRef.current?.pause();
    audioRef.current = null;
    setSpeaking(false);
  }, []);

  const toggleVoice = useCallback(() => {
    const next = !voiceOnRef.current;
    voiceOnRef.current = next;
    setVoiceOn(next);
    if (!next) stopSpeaking();
    try {
      window.localStorage.setItem(VOICE_KEY, next ? 'on' : 'off');
    } catch {
      // Sin almacenamiento: vale para esta pestaña.
    }
  }, [stopSpeaking]);

  const speak = useCallback(
    async (reply: string) => {
      if (!voiceOnRef.current || !status?.voice || !reply || !token) return;
      try {
        const audio = await atarApi.assistantSpeak(reply.slice(0, 700), token);
        if (!voiceOnRef.current) return;
        stopSpeaking();
        const player = new Audio(`data:${audio.mimeType};base64,${audio.audioBase64}`);
        player.onended = () => setSpeaking(false);
        audioRef.current = player;
        setSpeaking(true);
        await player.play();
      } catch {
        // Sin voz (o el navegador bloqueó la reproducción): queda el texto.
        setSpeaking(false);
      }
    },
    [status?.voice, stopSpeaking, token],
  );

  async function handleRecording(blob: Blob) {
    if (blob.size < 1000) {
      callbacksRef.current.onError('No llegué a escucharte. Mantené el micrófono un poco más.');
      return;
    }
    setTranscribing(true);
    try {
      const { text } = await atarApi.assistantTranscribe(
        { audioBase64: await blobToBase64(blob), mimeType: blob.type || 'audio/webm' },
        token,
      );
      setTranscribing(false);
      if (!text.trim()) {
        callbacksRef.current.onError('No llegué a entender el audio. Probá de nuevo, más cerca del micrófono.');
        return;
      }
      await callbacksRef.current.onTranscript(text.trim());
    } catch (caught) {
      setTranscribing(false);
      callbacksRef.current.onError(errorText(caught, 'No pude entender el audio. Probá de nuevo o escribilo.'));
    }
  }

  async function startRecording() {
    if (recording || transcribing) return;
    stopSpeaking();
    callbacksRef.current.onError(null);
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      callbacksRef.current.onError('Tu navegador no permite grabar audio. Escribí tu pedido o probá desde Chrome.');
      return;
    }
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch {
      callbacksRef.current.onError('No tengo permiso para usar el micrófono. Habilitalo en el navegador y probá de nuevo.');
      return;
    }
    const mimeType = pickAudioMimeType();
    const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
    chunksRef.current = [];
    discardRef.current = false;
    recorder.ondataavailable = (event) => {
      if (event.data.size > 0) chunksRef.current.push(event.data);
    };
    recorder.onstop = () => {
      stream.getTracks().forEach((track) => track.stop());
      if (timerRef.current) window.clearInterval(timerRef.current);
      timerRef.current = null;
      setRecording(false);
      if (discardRef.current) return;
      void handleRecording(new Blob(chunksRef.current, { type: recorder.mimeType || mimeType || 'audio/webm' }));
    };
    recorderRef.current = recorder;
    recorder.start();
    setRecording(true);
    setSeconds(0);
    timerRef.current = window.setInterval(() => {
      setSeconds((value) => {
        if (value + 1 >= MAX_RECORDING_SECONDS) recorderRef.current?.stop();
        return value + 1;
      });
    }, 1000);
  }

  function stopRecording(discard = false) {
    discardRef.current = discard;
    if (recorderRef.current?.state === 'recording') recorderRef.current.stop();
  }

  return {
    status,
    voiceOn,
    toggleVoice,
    speak,
    stopSpeaking,
    speaking,
    recording,
    transcribing,
    seconds,
    startRecording,
    stopRecording,
    canDictate: status?.transcription !== false,
  };
}
