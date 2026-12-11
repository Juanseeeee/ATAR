import { MembershipRole } from '@prisma/client';
import { buildTranscript, quoteTitle } from './chat-quotes.service';

const at = (minute: number) => new Date(Date.UTC(2026, 11, 11, 13, minute));
const base = {
  attachmentName: null,
  attachmentMimeType: null,
  voiceTranscript: null,
};

describe('cotizar desde el chat', () => {
  it('marca quién habla e incluye las notas de voz transcriptas y los adjuntos', () => {
    const text = buildTranscript([
      {
        ...base,
        senderRole: MembershipRole.BUYER,
        body: 'Hola, necesito bolsas',
        createdAt: at(0),
      },
      {
        ...base,
        senderRole: MembershipRole.SELLER,
        body: '¿De qué medida?',
        createdAt: at(1),
      },
      {
        ...base,
        senderRole: MembershipRole.BUYER,
        body: '',
        attachmentName: 'nota-de-voz.webm',
        attachmentMimeType: 'audio/webm',
        voiceTranscript: '2000 bolsas de 50 por 80',
        createdAt: at(2),
      },
      {
        ...base,
        senderRole: MembershipRole.BUYER,
        body: '',
        attachmentName: 'audio2.webm',
        attachmentMimeType: 'audio/webm',
        createdAt: at(3),
      },
      {
        ...base,
        senderRole: MembershipRole.BUYER,
        body: 'Te paso la ficha',
        attachmentName: 'ficha.pdf',
        attachmentMimeType: 'application/pdf',
        createdAt: at(4),
      },
    ]);
    const lines = text.split('\n');
    expect(lines[0]).toBe('[2026-12-11 13:00] CLIENTE: Hola, necesito bolsas');
    expect(lines[1]).toContain('VENDEDOR: ¿De qué medida?');
    expect(lines[2]).toContain(
      'CLIENTE: (nota de voz) 2000 bolsas de 50 por 80',
    );
    expect(lines[3]).toContain('(nota de voz sin transcribir)');
    expect(lines[4]).toContain(
      'Te paso la ficha (adjuntó el archivo "ficha.pdf")',
    );
  });

  it('sin mensajes con contenido devuelve texto vacío', () => {
    expect(
      buildTranscript([
        {
          ...base,
          senderRole: MembershipRole.BUYER,
          body: '  ',
          createdAt: at(0),
        },
      ]),
    ).toBe('');
  });

  it('arma el título con el primer producto y cuántos más hay', () => {
    expect(quoteTitle(['Tela tubular 90 cm'])).toBe('Tela tubular 90 cm');
    expect(quoteTitle(['Tela tubular 90 cm', 'Bolsa 50x80'])).toBe(
      'Tela tubular 90 cm y 1 producto más',
    );
    expect(quoteTitle(['A', 'B', 'C'])).toBe('A y 2 productos más');
  });
});
