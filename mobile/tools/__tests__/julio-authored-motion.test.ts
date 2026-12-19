import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import {parseJsonMotionDocument} from '../../src/services/JsonMotionLoader';
import {resolveInstalledSignPlan} from '../../src/services/LinguisticCatalogService';
import {riggedHandsEditPoseAtFrame} from '../../src/services/AvatarMotionPresentation';
import type {MotionFrame} from '../../src/services/CompactSignMotion';

const directory = path.resolve(__dirname, '../../assets/motions/drafts/family');
const recipe = JSON.parse(fs.readFileSync(path.join(directory, 'julio.authoring.json'), 'utf8'));
const bytes = fs.readFileSync(path.join(directory, 'julio.motion.json'));
const motion = JSON.parse(bytes.toString());
const {buildMotion} = require('../generate-julio-motion-draft.cjs');

const distance = (a: number[], b: number[]) => Math.hypot(
  a[0] - b[0],
  a[1] - b[1],
  a[2] - b[2],
);

describe('Authored JULIO draft (INSOR page 137 / PDF page 189)', () => {
  it('rebuilds a deterministic runtime-compatible draft with uncaptured face landmarks', () => {
    expect(buildMotion(recipe)).toEqual(motion);
    expect(parseJsonMotionDocument(motion).frames).toHaveLength(37);
    expect(motion.publicationReview.status).toBe('draft');
    expect(motion.authoring.referencePage).toBe(137);
    expect(motion.authoring.referencePdfPage).toBe(189);
    expect(motion.avatarProfile.forceTwoHands).toBe(false);
    expect(motion.frames.every((frame: MotionFrame) => frame.bodyHands.length === 75
      && frame.bodyHands.flat().every(Number.isFinite)
      && frame.face.length === 468 && frame.face.flat().every(value => value === 0))).toBe(true);
    expect(zlib.gzipSync(bytes, {level: 9}).length).toBeLessThan(30000);
  });

  it('starts in a compact GLB-posed L beside the nose with forward palm, then extends forward at face height', () => {
    const frames = motion.frames as MotionFrame[];

    for (const frameIndex of [0, 10, 24, 36]) {
      const bh = frames[frameIndex].bodyHands;
      const wrist = bh[54];
      const thumbCmc = bh[55];
      const thumbTip = bh[58];
      const indexMcp = bh[59];
      const indexTip = bh[62];
      const middleTip = bh[66];
      const ringTip = bh[70];
      const pinkyMcp = bh[71];
      const pinkyTip = bh[74];

      // Extended index + curled middle/ring/pinky.
      expect(distance(indexMcp, indexTip)).toBeGreaterThan(0.08);
      expect(distance(wrist, middleTip)).toBeLessThan(distance(wrist, indexTip) - 0.06);
      expect(distance(wrist, ringTip)).toBeLessThan(distance(wrist, indexTip) - 0.06);
      expect(distance(wrist, pinkyTip)).toBeLessThan(distance(wrist, indexTip) - 0.06);

      // Extended thumb forming a natural L with the index finger.
      const thumbVec = [thumbTip[0] - thumbCmc[0], thumbTip[1] - thumbCmc[1], thumbTip[2] - thumbCmc[2]];
      const indexVec = [indexTip[0] - indexMcp[0], indexTip[1] - indexMcp[1], indexTip[2] - indexMcp[2]];
      const cosAngle = (
        thumbVec[0] * indexVec[0] + thumbVec[1] * indexVec[1] + thumbVec[2] * indexVec[2]
      ) / (Math.hypot(...thumbVec) * Math.hypot(...indexVec));
      const angleDeg = (Math.acos(Math.max(-1, Math.min(1, cosAngle))) * 180) / Math.PI;
      expect(angleDeg).toBeGreaterThan(55);
      expect(angleDeg).toBeLessThan(100);

      // Palm faces forward throughout (pinky on outer -X, index/thumb on inner +X).
      expect(pinkyMcp[0] - indexMcp[0]).toBeLessThan(-0.04);
      expect(Math.abs(pinkyMcp[2] - indexMcp[2])).toBeLessThan(0.02);

      // Left arm remains relaxed below the hip.
      expect(bh[15][1]).toBeGreaterThan(1.2);
    }

    // Start pose (frames 0..10): inward-angled index resting beside the right side of the nose.
    for (const frameIndex of [0, 10]) {
      const indexPip = frames[frameIndex].bodyHands[60];
      const indexDip = frames[frameIndex].bodyHands[61];
      expect(indexPip[0]).toBeGreaterThan(0.44);
      expect(indexPip[0]).toBeLessThan(0.48);
      expect(indexDip[1]).toBeGreaterThan(0.42);
      expect(indexDip[1]).toBeLessThan(0.47);
      expect(indexDip[2]).toBeGreaterThan(-0.26);
      expect(indexDip[2]).toBeLessThan(-0.21);
    }

    // Extends significantly forward (-Z) and slightly outward (-X) at the same face height.
    const startWrist = frames[10].bodyHands[54];
    const endWrist = frames[24].bodyHands[54];
    expect(endWrist[2]).toBeLessThan(startWrist[2] - 0.18);
    expect(endWrist[0]).toBeLessThan(startWrist[0] - 0.05);
    expect(Math.abs(endWrist[1] - startWrist[1])).toBeLessThan(0.02);

    expect(motion.avatarProfile.rigForearmRollBeforeHand).toBe(true);
    expect(riggedHandsEditPoseAtFrame(motion.avatarProfile.rigHandKeyframes, 0).right.forearmAxialRollDegrees)
      .toBe(-90);
    expect(riggedHandsEditPoseAtFrame(motion.avatarProfile.rigHandKeyframes, 24).right.forearmAxialRollDegrees)
      .toBe(-25);
  });

  it('resolves the speech alias julio to JULIO', () => {
    const plan = resolveInstalledSignPlan('julio', [recipe.releaseMetadata]);
    expect(plan.tokens.map(token => token.gloss)).toEqual(['JULIO']);
  });
});
