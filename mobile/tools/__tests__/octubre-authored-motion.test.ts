import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import {parseJsonMotionDocument} from '../../src/services/JsonMotionLoader';
import {resolveInstalledSignPlan} from '../../src/services/LinguisticCatalogService';
import type {MotionFrame} from '../../src/services/CompactSignMotion';

const directory = path.resolve(__dirname, '../../assets/motions/drafts/family');
const recipe = JSON.parse(fs.readFileSync(path.join(directory, 'octubre.authoring.json'), 'utf8'));
const bytes = fs.readFileSync(path.join(directory, 'octubre.motion.json'));
const motion = JSON.parse(bytes.toString());
const {buildMotion} = require('../generate-octubre-motion-draft.cjs');

describe('Authored OCTUBRE draft (INSOR page 138 / PDF page 190)', () => {
  it('rebuilds deterministic v2 frames with zero uncaptured facial landmarks', () => {
    expect(buildMotion(recipe)).toEqual(motion);
    expect(parseJsonMotionDocument(motion).frames).toHaveLength(64);
    expect(motion.publicationReview.status).toBe('draft');
    expect(motion.authoring.referencePage).toBe(138);
    expect(motion.authoring.referencePdfPage).toBe(190);
    expect(motion.frames.every((frame: MotionFrame) => frame.bodyHands.length === 75
      && frame.bodyHands.flat().every(Number.isFinite)
      && frame.face.length === 468 && frame.face.flat().every(value => value === 0))).toBe(true);
    expect(zlib.gzipSync(bytes, {level: 9}).length).toBeLessThan(30000);
  });

  it('morphs into an O handshape beside the face and traces two large circles', () => {
    const frames = motion.frames as MotionFrame[];
    const wrist = (frame: number) => frames[frame].bodyHands[16];
    // Large circle 1 (diameter > 0.22 in X and > 0.20 in Y)
    expect(wrist(20)[0] - wrist(32)[0]).toBeGreaterThan(0.22);
    expect(wrist(26)[1] - wrist(14)[1]).toBeGreaterThan(0.20);
    // Large circle 2
    expect(wrist(43)[0] - wrist(54)[0]).toBeGreaterThan(0.22);
    expect(wrist(49)[1] - wrist(37)[1]).toBeGreaterThan(0.20);
    // O handshape after morph (frame >= 11): thumb tip (58) and index tip (62) stay close
    for (let i = 11; i < frames.length; i += 1) {
      const hand = frames[i].bodyHands;
      const thumbTip = hand[58];
      const indexTip = hand[62];
      const pinchDistance = Math.hypot(
        thumbTip[0] - indexTip[0],
        thumbTip[1] - indexTip[1],
        thumbTip[2] - indexTip[2],
      );
      expect(pinchDistance).toBeLessThan(0.05);
    }
    expect(motion.avatarProfile.activeHand).toBe('right');
    expect(motion.avatarProfile.rigRightHandShape).toBe('captured');
  });

  it('resolves the speech alias octubre to OCTUBRE', () => {
    const plan = resolveInstalledSignPlan('octubre', [recipe.releaseMetadata]);
    expect(plan.tokens.map(token => token.gloss)).toEqual(['OCTUBRE']);
  });
});
