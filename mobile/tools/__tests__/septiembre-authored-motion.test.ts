import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import {parseJsonMotionDocument} from '../../src/services/JsonMotionLoader';
import {resolveInstalledSignPlan} from '../../src/services/LinguisticCatalogService';
import type {MotionFrame} from '../../src/services/CompactSignMotion';

const directory = path.resolve(__dirname, '../../assets/motions/drafts/family');
const recipe = JSON.parse(fs.readFileSync(path.join(directory, 'septiembre.authoring.json'), 'utf8'));
const bytes = fs.readFileSync(path.join(directory, 'septiembre.motion.json'));
const motion = JSON.parse(bytes.toString());
const {buildMotion} = require('../generate-septiembre-motion-draft.cjs');

describe('Authored SEPTIEMBRE draft (INSOR page 138 / PDF page 190)', () => {
  it('rebuilds deterministic v2 frames with zero uncaptured facial landmarks', () => {
    expect(buildMotion(recipe)).toEqual(motion);
    expect(parseJsonMotionDocument(motion).frames).toHaveLength(55);
    expect(motion.publicationReview.status).toBe('draft');
    expect(motion.authoring.referencePage).toBe(138);
    expect(motion.authoring.referencePdfPage).toBe(190);
    expect(motion.frames.every((frame: MotionFrame) => frame.bodyHands.length === 75
      && frame.bodyHands.flat().every(Number.isFinite)
      && frame.face.length === 468 && frame.face.flat().every(value => value === 0))).toBe(true);
    expect(zlib.gzipSync(bytes, {level: 9}).length).toBeLessThan(30000);
  });

  it('traces one descending S in front of the face with an extended index', () => {
    const frames = motion.frames as MotionFrame[];
    const tip = (frame: number) => frames[frame].bodyHands[62];
    expect(tip(18)[0] - tip(12)[0]).toBeLessThan(-0.12);
    expect(tip(29)[0] - tip(18)[0]).toBeGreaterThan(0.10);
    expect(tip(41)[0] - tip(33)[0]).toBeLessThan(-0.12);
    expect(tip(41)[1] - tip(12)[1]).toBeGreaterThan(0.20);
    expect(tip(41)[2]).toBeLessThan(-0.35);
    for (const frame of frames) {
      const hand = frame.bodyHands;
      const wrist = hand[54];
      const indexLength = Math.hypot(...hand[62].map((value, axis) => value - wrist[axis]));
      for (const fingerTip of [66, 70, 74]) {
        expect(indexLength).toBeGreaterThan(Math.hypot(
          ...hand[fingerTip].map((value, axis) => value - wrist[axis]),
        ) * 2);
      }
      expect(hand[58][0]).toBeLessThan(hand[62][0]);
    }
    expect(motion.avatarProfile.activeHand).toBe('right');
    expect(motion.avatarProfile.rigRightHandShape).toBe('captured');
  });

  it('resolves the speech alias septiembre to SEPTIEMBRE', () => {
    const plan = resolveInstalledSignPlan('septiembre', [recipe.releaseMetadata]);
    expect(plan.tokens.map(token => token.gloss)).toEqual(['SEPTIEMBRE']);
  });
});
