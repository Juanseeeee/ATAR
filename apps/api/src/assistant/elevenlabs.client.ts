import { Injectable, Logger, ServiceUnavailableException, BadGatewayException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

const ELEVENLABS_API = 'https://api.elevenlabs.io';

/**
 * Voz del asistente de pedidos con ElevenLabs:
 * - Scribe pasa el audio del comprador a texto (Claude no recibe audio).
 * - Text-to-speech lee en voz alta las preguntas del asistente.
 *
 * Variables: ELEVENLABS_API_KEY (obligatoria para ambas), ELEVENLABS_VOICE_ID
 * (obligatoria para hablar), ELEVENLABS_STT_MODEL y ELEVENLABS_TTS_MODEL.
 */
@Injectable()
export class ElevenLabsClient {
  private readonly logger = new Logger(ElevenLabsClient.name);

  constructor(private readonly config: ConfigService) {}

  private get apiKey() {
    return this.config.get<string>('ELEVENLABS_API_KEY')?.trim() || '';
  }

  private get voiceId() {
    return this.config.get<string>('ELEVENLABS_VOICE_ID')?.trim() || '';
  }

  get canTranscribe() {
    return Boolean(this.apiKey);
  }

  get canSpeak() {
    return Boolean(this.apiKey && this.voiceId);
  }

  async transcribe(audio: Buffer, mimeType: string): Promise<string> {
    if (!this.canTranscribe) {
      throw new ServiceUnavailableException('El dictado por voz no esta configurado.');
    }

    const form = new FormData();
    form.append('model_id', this.config.get<string>('ELEVENLABS_STT_MODEL')?.trim() || 'scribe_v1');
    form.append('language_code', 'spa');
    form.append('tag_audio_events', 'false');
    form.append('file', new Blob([new Uint8Array(audio)], { type: mimeType }), `pedido.${extensionFor(mimeType)}`);

    const response = await fetch(`${ELEVENLABS_API}/v1/speech-to-text`, {
      method: 'POST',
      headers: { 'xi-api-key': this.apiKey },
      body: form,
    });
    if (!response.ok) {
      this.logger.warn(`Scribe respondio ${response.status}: ${(await response.text()).slice(0, 300)}`);
      throw new BadGatewayException('No pudimos entender el audio. Proba de nuevo o escribilo.');
    }

    const payload = (await response.json()) as { text?: string };
    return (payload.text ?? '').trim();
  }

  async speak(text: string): Promise<Buffer> {
    if (!this.canSpeak) {
      throw new ServiceUnavailableException('La voz del asistente no esta configurada.');
    }

    const response = await fetch(
      `${ELEVENLABS_API}/v1/text-to-speech/${encodeURIComponent(this.voiceId)}?output_format=mp3_44100_64`,
      {
        method: 'POST',
        headers: { 'xi-api-key': this.apiKey, 'Content-Type': 'application/json', Accept: 'audio/mpeg' },
        body: JSON.stringify({
          text,
          // Flash: baja latencia, pensado para conversacion. El video usa multilingual_v2.
          model_id: this.config.get<string>('ELEVENLABS_TTS_MODEL')?.trim() || 'eleven_flash_v2_5',
        }),
      },
    );
    if (!response.ok) {
      this.logger.warn(`TTS respondio ${response.status}: ${(await response.text()).slice(0, 300)}`);
      throw new BadGatewayException('No pudimos generar la voz del asistente.');
    }

    return Buffer.from(await response.arrayBuffer());
  }
}

function extensionFor(mimeType: string) {
  if (mimeType.includes('webm')) return 'webm';
  if (mimeType.includes('ogg')) return 'ogg';
  if (mimeType.includes('mp4') || mimeType.includes('m4a') || mimeType.includes('aac')) return 'm4a';
  if (mimeType.includes('mpeg') || mimeType.includes('mp3')) return 'mp3';
  if (mimeType.includes('wav')) return 'wav';
  return 'webm';
}
