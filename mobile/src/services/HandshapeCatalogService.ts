import type {InstalledSign} from './SignLanguageService';

export type VozualHandPostureId =
  | 'open_palm'
  | 'closed_fist'
  | 'index_point'
  | 'curved_c'
  | 'two_fingers'
  | 'pinch';

export type VozualHandPosture = {
  id: VozualHandPostureId;
  icon: string;
  nameEs: string;
  nameEn: string;
  descriptionEs: string;
  descriptionEn: string;
  referenceGlosses: readonly string[];
};

export const VOZUAL_HAND_POSTURES: readonly VozualHandPosture[] = [
  {
    id: 'open_palm',
    icon: '🖐',
    nameEs: 'Mano abierta',
    nameEn: 'Open palm',
    descriptionEs: 'Palma extendida con dedos juntos o relajados.',
    descriptionEn: 'Extended palm with fingers together or relaxed.',
    referenceGlosses: [
      'HOLA',
      'GRACIAS',
      'POR FAVOR',
      'BUENOS DÍAS',
      'BUENAS TARDES',
      'BUENAS NOCHES',
      'BIEN',
      'MAL',
      'PERDÓN',
    ],
  },
  {
    id: 'closed_fist',
    icon: '✊',
    nameEs: 'Puño cerrado',
    nameEn: 'Closed fist',
    descriptionEs: 'Dedos recogidos en puño suave.',
    descriptionEn: 'Fingers curled into a relaxed fist.',
    referenceGlosses: ['SÍ', 'YO', 'AYUDAR', 'AYÚDAME', 'ABUELO', 'ABUELA'],
  },
  {
    id: 'index_point',
    icon: '☝️',
    nameEs: 'Índice arriba',
    nameEn: 'Index extended',
    descriptionEs: 'Dedo índice extendido para señalar o contar.',
    descriptionEn: 'Index finger extended to point or count.',
    referenceGlosses: ['UNO', 'TÚ', 'ÉL', 'AQUÍ', 'ALLÁ', '¿CÓMO?'],
  },
  {
    id: 'curved_c',
    icon: '🤏',
    nameEs: 'Mano curva',
    nameEn: 'Curved hand',
    descriptionEs: 'Dedos arqueados formando una curva abierta.',
    descriptionEn: 'Fingers curved into an open arc.',
    referenceGlosses: ['AGUA', 'COMER', 'QUERER', 'CERO'],
  },
  {
    id: 'two_fingers',
    icon: '✌️',
    nameEs: 'Dos dedos',
    nameEn: 'Two fingers',
    descriptionEs: 'Índice y medio extendidos juntos o abiertos.',
    descriptionEn: 'Index and middle fingers extended together or apart.',
    referenceGlosses: ['DOS', 'ENTENDER', 'NO ENTIENDO', 'TRES'],
  },
  {
    id: 'pinch',
    icon: '👌',
    nameEs: 'Pinza suave',
    nameEn: 'Soft pinch',
    descriptionEs: 'Yemas de los dedos unidas suavemente con el pulgar.',
    descriptionEn: 'Fingertips gently touching the thumb.',
    referenceGlosses: ['CON GUSTO', 'MÁS O MENOS', 'NO', 'OCHO'],
  },
];

export type HandPostureGroup = {
  posture: VozualHandPosture;
  matchingSigns: InstalledSign[];
};

export function groupInstalledSignsByHandPosture(
  installedSigns: readonly InstalledSign[],
): HandPostureGroup[] {
  const byGloss = new Map<string, InstalledSign>();
  for (const sign of installedSigns) {
    byGloss.set(sign.gloss, sign);
  }

  return VOZUAL_HAND_POSTURES.map(posture => {
    const matchingSigns = posture.referenceGlosses
      .map(gloss => byGloss.get(gloss))
      .filter((sign): sign is InstalledSign => Boolean(sign));
    return {posture, matchingSigns};
  });
}
