import {
  groupInstalledSignsByHandPosture,
  VOZUAL_HAND_POSTURES,
} from '../HandshapeCatalogService';
import type {InstalledSign} from '../SignLanguageService';

const SAMPLE_SIGNS: InstalledSign[] = [
  {id: 'hola', gloss: 'HOLA', motionFormat: 'legacy-json-v2'} as InstalledSign,
  {id: 'gracias', gloss: 'GRACIAS', motionFormat: 'legacy-json-v2'} as InstalledSign,
  {id: 'uno', gloss: 'UNO', motionFormat: 'legacy-json-v2'} as InstalledSign,
];

describe('HandshapeCatalogService', () => {
  it('groups installed signs under original Vozual hand postures without INSOR codes', () => {
    const groups = groupInstalledSignsByHandPosture(SAMPLE_SIGNS);
    expect(groups.length).toBe(VOZUAL_HAND_POSTURES.length);

    const openPalm = groups.find(g => g.posture.id === 'open_palm');
    expect(openPalm?.matchingSigns.map(s => s.gloss)).toEqual(['HOLA', 'GRACIAS']);

    const curved = groups.find(g => g.posture.id === 'curved_c');
    expect(curved?.matchingSigns).toEqual([]);
  });
});
