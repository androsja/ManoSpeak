import fs from 'node:fs';
import path from 'node:path';
import {parseJsonMotionDocument} from '../../src/services/JsonMotionLoader';
import type {MotionFrame} from '../../src/services/CompactSignMotion';
import {riggedFacialEditAtFrame} from '../../src/services/AvatarMotionPresentation';

const directory = path.resolve(__dirname, '../../assets/motions/drafts/courtesy');
const recipe = JSON.parse(fs.readFileSync(path.join(directory, 'con-gusto.authoring.json'), 'utf8'));
const motion = JSON.parse(fs.readFileSync(path.join(directory, 'con-gusto.motion.json'), 'utf8'));
// eslint-disable-next-line @typescript-eslint/no-require-imports
const {buildMotion} = require('../generate-con-gusto-motion-draft.cjs');

function palmNormal(frame: MotionFrame) {
  const hand = frame.bodyHands.slice(54, 75);
  const across = hand[5].map((value, axis) => value - hand[17][axis]);
  const forward = hand[9].map((value, axis) => value - hand[0][axis]);
  const normal = [
    across[1] * forward[2] - across[2] * forward[1],
    across[2] * forward[0] - across[0] * forward[2],
    across[0] * forward[1] - across[1] * forward[0],
  ];
  return normal.map(value => value / Math.hypot(...normal));
}

describe('Authored CON GUSTO draft (owner still and INSOR p.488)', () => {
  it('rebuilds deterministically and loads as playable v2 JSON with no invented face capture', () => {
    expect(buildMotion(recipe)).toEqual(motion);
    expect(parseJsonMotionDocument(motion).frames).toHaveLength(73);
    expect(motion.frames.every((frame: MotionFrame) => frame.bodyHands.length === 75
      && frame.bodyHands.flat().every(Number.isFinite)
      && frame.face.length === 468
      && frame.face.flat().every(value => value === 0))).toBe(true);
    expect(motion.frames[0]).toEqual(motion.frames.at(-1));
  });

  it('holds an open right hand over the opposite chest with the palm toward the body', () => {
    const {avatarProfile: profile} = motion;
    expect(profile).toMatchObject({activeHand: 'right', forceTwoHands: false, rigRightHandShape: 'captured'});
    for (let frame = 15; frame <= 21; frame++) {
      const pose = motion.frames[frame] as MotionFrame;
      const wrist = pose.bodyHands[16];
      const middleTip = pose.bodyHands[66];
      expect(wrist).toEqual([0.445, 0.845, -0.36]);
      expect(middleTip[0]).toBeGreaterThan(0.6);
      expect(middleTip[1]).toBeLessThan(wrist[1]);
      expect(palmNormal(pose)[2]).toBeGreaterThan(0.99);
      for (const tip of [8, 12, 16, 20]) {
        const fingerTip = pose.bodyHands[54 + tip];
        expect(Math.hypot(...fingerTip.map((v, i) => v - wrist[i]))).toBeGreaterThan(0.13);
      }
    }
  });

  it('moves forward continuously to a palm-up finish with a small head inclination', () => {
    for (let frame = 22; frame <= 42; frame++) {
      expect(motion.frames[frame].bodyHands[16][2])
        .toBeLessThanOrEqual(motion.frames[frame - 1].bodyHands[16][2]);
    }
    const finish = motion.frames[42] as MotionFrame;
    expect(finish.bodyHands[16][2]).toBeLessThan(motion.frames[21].bodyHands[16][2] - 0.2);
    expect(palmNormal(finish)[1]).toBeLessThan(-0.99);
    expect(finish.headOrientation.pitch).toBeCloseTo(0.1);
    expect(motion.frames[51]).toEqual(motion.frames[42]);
    // Bound wrist displacement to catch discontinuities between authored phases.
    motion.frames.slice(1).forEach((pose: MotionFrame, offset: number) => {
      const previous = motion.frames[offset].bodyHands[16];
      expect(Math.hypot(...pose.bodyHands[16].map((v, i) => v - previous[i]))).toBeLessThan(0.1);
      expect(palmNormal(pose).every(Number.isFinite)).toBe(true);
    });
  });

  it('keeps the other arm at rest and authors the expression through supported controls', () => {
    expect(motion.frames.every((frame: MotionFrame) =>
      frame.bodyHands.slice(33, 54).flat().every(value => value === 0)
      && frame.bodyHands[15].every((value, axis) => value === [0.735, 1.36, 0][axis]))).toBe(true);
    const edits = motion.avatarProfile.rigHandKeyframes;
    expect(riggedFacialEditAtFrame(edits, 0).smile).toBe(0);
    expect(riggedFacialEditAtFrame(edits, 42).smile).toBeCloseTo(0.3);
    expect(riggedFacialEditAtFrame(edits, 72).smile).toBe(0);
  });

  it('records provenance and stays a local draft until owner approval', () => {
    expect(motion.authoring).toMatchObject({referencePage: 488, referencePdfPage: 540});
    expect(motion.authoring.visualReference).toContain('2026-12-02');
    expect(motion.publicationReview.status).toBe('draft');
    expect(recipe.status).toBe('draft');
    expect(motion.authoring.speechAliases).toEqual(['con gusto', 'con mucho gusto']);
  });

  it('uses editable recipe positions rather than hard-coded generator coordinates', () => {
    const changed = JSON.parse(JSON.stringify(recipe));
    changed.keyframes[2].rightWrist[0] += 0.02;
    const rebuilt = buildMotion(changed);
    expect(rebuilt.frames[15].bodyHands[16][0]).toBeCloseTo(0.465);
    expect(motion.frames[15].bodyHands[16][0]).toBeCloseTo(0.445);
  });

  it('promotes the owner-reviewed frames and profile without changing the draft', () => {
    const approved = JSON.parse(fs.readFileSync(path.resolve(directory, '../../con gusto.motion.json'), 'utf8'));
    expect(approved.publicationReview).toMatchObject({status: 'approved', approvedBy: 'project_owner'});
    expect(approved.frames).toEqual(motion.frames);
    expect(approved.avatarProfile).toEqual(motion.avatarProfile);
    const published = JSON.parse(fs.readFileSync(path.resolve(directory, '../../published_signs.json'), 'utf8'));
    expect(published.publishedGlosses).toContain('CON GUSTO');
  });
});
