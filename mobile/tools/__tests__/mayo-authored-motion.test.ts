import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import {parseJsonMotionDocument} from '../../src/services/JsonMotionLoader';
import {resolveInstalledSignPlan} from '../../src/services/LinguisticCatalogService';
import {riggedHandsEditPoseAtFrame} from '../../src/services/AvatarMotionPresentation';
import type {MotionFrame} from '../../src/services/CompactSignMotion';

const directory = path.resolve(__dirname, '../../assets/motions/drafts/family');
const recipe = JSON.parse(fs.readFileSync(path.join(directory, 'mayo.authoring.json'), 'utf8'));
const bytes = fs.readFileSync(path.join(directory, 'mayo.motion.json'));
const motion = JSON.parse(bytes.toString());
const {buildMotion} = require('../generate-mayo-motion-draft.cjs');

describe('Authored MAYO draft (INSOR page 136 / PDF page 188)', () => {
  it('rebuilds a deterministic runtime-compatible draft with uncaptured face landmarks', () => {
    expect(buildMotion(recipe)).toEqual(motion);
    expect(parseJsonMotionDocument(motion).frames).toHaveLength(49);
    expect(motion.publicationReview.status).toBe('draft');
    expect(motion.authoring.referencePage).toBe(136);
    expect(motion.authoring.referencePdfPage).toBe(188);
    expect(motion.avatarProfile.forceTwoHands).toBe(true);
    expect(motion.frames.every((frame: MotionFrame) => frame.bodyHands.length === 75
      && frame.bodyHands.flat().every(Number.isFinite)
      && frame.face.length === 468 && frame.face.flat().every(value => value === 0))).toBe(true);
    expect(zlib.gzipSync(bytes, {level: 9}).length).toBeLessThan(30000);
  });

  it('keeps symmetric hands with slightly flexed fingers and taps the bases three times', () => {
    const frames = motion.frames as MotionFrame[];
    for (const frame of frames) {
      for (let index = 0; index < 21; index += 1) {
        const left = frame.bodyHands[33 + index];
        const right = frame.bodyHands[54 + index];
        expect(left[0] + right[0]).toBeCloseTo(1, 4);
        expect(left[1]).toBeCloseTo(right[1], 4);
        expect(left[2]).toBeCloseTo(right[2], 4);
      }
      expect(frame.bodyHands[15][1]).toBeGreaterThan(0.68);
      expect(frame.bodyHands[15][1]).toBeLessThan(0.95);
    }

    const wristGapAt = (frameIndex: number) => (
      frames[frameIndex].bodyHands[15][0] - frames[frameIndex].bodyHands[16][0]
    );
    const tapFrames = [11, 23, 35];
    const openFrames = [0, 5, 17, 29, 42, 48];
    for (const tapFrame of tapFrames) {
      for (const openFrame of openFrames) {
        expect(wristGapAt(tapFrame)).toBeLessThan(wristGapAt(openFrame) - 0.05);
      }
    }

    for (const side of ['left', 'right'] as const) {
      const pose = riggedHandsEditPoseAtFrame(motion.avatarProfile.rigHandKeyframes, 11)[side];
      expect(pose.fist).toBe(0);
      expect(pose.fingerJoints.index[1]).toBeGreaterThan(0.7);
      expect(pose.fingerJoints.index[1]).toBeLessThan(0.95);
      expect(pose.fingerJoints.thumb[0]).toBeGreaterThanOrEqual(0);
      expect(pose.fingerJoints.thumb[1]).toBeLessThan(0.5);
    }
  });

  it('resolves the speech alias mayo to MAYO', () => {
    const plan = resolveInstalledSignPlan('mayo', [recipe.releaseMetadata]);
    expect(plan.tokens.map(token => token.gloss)).toEqual(['MAYO']);
  });
});
