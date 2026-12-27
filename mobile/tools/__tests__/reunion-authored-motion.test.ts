import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import {parseJsonMotionDocument} from '../../src/services/JsonMotionLoader';
import {resolveInstalledSignPlan} from '../../src/services/LinguisticCatalogService';
import type {MotionFrame} from '../../src/services/CompactSignMotion';

const directory = path.resolve(__dirname, '../../assets/motions/drafts/conversation');
const recipe = JSON.parse(fs.readFileSync(path.join(directory, 'reunion.authoring.json'), 'utf8'));
const bytes = fs.readFileSync(path.join(directory, 'reunion.motion.json'));
const motion = JSON.parse(bytes.toString());
const {buildMotion} = require('../generate-reunion-motion-draft.cjs');

describe('Authored REUNIÓN draft (INSOR page 392 / PDF page 444)', () => {
  it('rebuilds deterministic v2 frames with zero uncaptured facial landmarks', () => {
    expect(buildMotion(recipe)).toEqual(motion);
    expect(parseJsonMotionDocument(motion).frames).toHaveLength(55);
    expect(motion.publicationReview.status).toBe('draft');
    expect(motion.authoring.referencePage).toBe(392);
    expect(motion.authoring.referencePdfPage).toBe(444);
    expect(motion.frames.every((frame: MotionFrame) => frame.bodyHands.length === 75
      && frame.bodyHands.flat().every(Number.isFinite)
      && frame.face.length === 468 && frame.face.flat().every(value => value === 0))).toBe(true);
    expect(zlib.gzipSync(bytes, {level: 9}).length).toBeLessThan(30000);
  });

  it('uses symmetric crossed R hands touching at start and end with a forward-outward circle', () => {
    const frames = motion.frames as MotionFrame[];
    const rightWrist = (frame: number) => frames[frame].bodyHands[16];
    const leftWrist = (frame: number) => frames[frame].bodyHands[15];
    // Start and end near chest midline; mid-circle separates outward and forward
    expect(leftWrist(8)[0] - rightWrist(8)[0]).toBeLessThan(0.25);
    expect(leftWrist(25)[0] - rightWrist(25)[0]).toBeGreaterThan(0.28);
    expect(rightWrist(25)[2]).toBeLessThan(rightWrist(8)[2] - 0.05);
    expect(leftWrist(42)[0] - rightWrist(42)[0]).toBeLessThan(0.22);

    // At start hold (frame 4), hands meet closely at apex without colliding across midline
    const startHand = frames[4].bodyHands;
    const rightIndexBase = startHand[54 + 5];
    const leftIndexBase = startHand[33 + 5];
    expect(Math.abs(leftIndexBase[0] - rightIndexBase[0])).toBeLessThan(0.09);
    expect(Math.abs(startHand[54 + 8][0] - startHand[33 + 8][0])).toBeLessThan(0.04);
    expect(startHand[54 + 12][0]).toBeLessThanOrEqual(0.515);

    // At end hold (frame 46), outer pinky edges and R fingertips meet closely at midline (x=0.50)
    const endHand = frames[46].bodyHands;
    expect(Math.abs(endHand[33 + 17][0] - endHand[54 + 17][0])).toBeLessThan(0.06);
    expect(Math.abs(endHand[33 + 8][0] - endHand[54 + 8][0])).toBeLessThan(0.05);

    // R handshape: index & middle extended (length > 1.8x ring/pinky) AND crossed
    const wrist = startHand[54];
    const indexLen = Math.hypot(...startHand[62].map((v, a) => v - wrist[a]));
    const middleLen = Math.hypot(...startHand[66].map((v, a) => v - wrist[a]));
    const ringLen = Math.hypot(...startHand[70].map((v, a) => v - wrist[a]));
    const pinkyLen = Math.hypot(...startHand[74].map((v, a) => v - wrist[a]));
    expect(indexLen).toBeGreaterThan(ringLen * 1.8);
    expect(middleLen).toBeGreaterThan(pinkyLen * 1.8);

    // Crossed check: index base (5) is more medial than middle base (9), while index tip (8) crosses past middle tip (12)
    expect(startHand[54 + 5][0]).toBeGreaterThan(startHand[54 + 9][0]);
    expect(startHand[54 + 8][0]).toBeLessThan(startHand[54 + 12][0]);

    expect(motion.avatarProfile.forceTwoHands).toBe(true);
    expect(motion.avatarProfile.rigRightHandShape).toBe('captured');
    expect(motion.avatarProfile.rigLeftHandShape).toBe('captured');
  });

  it('resolves speech aliases reunion and reunión to REUNIÓN', () => {
    const plan = resolveInstalledSignPlan('reunión', [recipe.releaseMetadata]);
    expect(plan.tokens.map(token => token.gloss)).toEqual(['REUNIÓN']);
  });
});
