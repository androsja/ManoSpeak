import fs from 'node:fs';
import path from 'node:path';
import {parseJsonMotionDocument} from '../../src/services/JsonMotionLoader';
import {riggedHandsEditPoseAtFrame} from '../../src/services/AvatarMotionPresentation';
import {bindingsForMotion, bindHandsToArms} from '../../src/services/AvatarMotionBinding';
import {auditCapturedHandTracking} from '../../src/services/CapturedHandTrackingQuality';
import {resolveInstalledSignPlan} from '../../src/services/LinguisticCatalogService';
import type {MotionFrame} from '../../src/services/CompactSignMotion';

const directory = path.resolve(__dirname, '../../assets/motions/drafts/family');
const recipe = JSON.parse(fs.readFileSync(path.join(directory, 'tio.authoring.json'), 'utf8'));
const motion = JSON.parse(fs.readFileSync(path.join(directory, 'tio.motion.json'), 'utf8'));
const {buildMotion} = require('../generate-tio-motion-draft.cjs');

const distance = (a: number[], b: number[]) => Math.hypot(...a.map((v, i) => v - b[i]));
const lerp3 = (a: number[], b: number[], t: number) => a.map((v, i) => v + (b[i] - v) * t);

function rightIndexPadPoint(frame: MotionFrame): number[] {
  return lerp3(frame.bodyHands[61], frame.bodyHands[62], recipe.contactPadFraction);
}

function palmNormal(frame: MotionFrame, start: 33 | 54): number[] {
  const hand = frame.bodyHands.slice(start, start + 21);
  const across = hand[5].map((v, i) => v - hand[17][i]);
  const forward = hand[9].map((v, i) => v - hand[0][i]);
  const raw = start === 33
    ? [
      forward[1] * across[2] - forward[2] * across[1],
      forward[2] * across[0] - forward[0] * across[2],
      forward[0] * across[1] - forward[1] * across[0],
    ]
    : [
      across[1] * forward[2] - across[2] * forward[1],
      across[2] * forward[0] - across[0] * forward[2],
      across[0] * forward[1] - across[1] * forward[0],
    ];
  const len = Math.hypot(...raw);
  return raw.map(v => v / len);
}

describe('Authored TÍO draft (INSOR page 216 / PDF page 268)', () => {
  it('rebuilds deterministically as valid v2 JSON without fabricated facial landmarks', () => {
    expect(buildMotion(recipe)).toEqual(motion);
    expect(parseJsonMotionDocument(motion).frames).toHaveLength(73);
    expect(motion.publicationReview.status).toBe('draft');
    expect(recipe.status).toBe('draft');
    expect(motion.authoring).toMatchObject({referencePage: 216, referencePdfPage: 268});
    expect(motion.avatarProfile).toMatchObject({
      activeHand: 'right',
      forceTwoHands: true,
      rigArmDepthSpace: 'shoulder-relative',
      rigLeftHandShape: 'captured',
      rigRightHandShape: 'captured',
      contactAnchor: 'none',
    });
    expect(motion.frames[0]).toEqual(motion.frames.at(-1));
    expect(motion.frames.every((frame: MotionFrame) => frame.bodyHands.length === 75
      && frame.bodyHands.flat().every(Number.isFinite)
      && frame.face.length === 468
      && frame.face.flat().every(value => value === 0))).toBe(true);
  });

  it('taps the right index pad onto the inclined left index tip three times', () => {
    const contactFrames = [19, 22, 33, 36, 47, 52];
    const liftFrames = [14, 28, 42];
    const leftTipAtFirstContact = motion.frames[19].bodyHands[41];
    expect(distance(leftTipAtFirstContact, recipe.contactTarget)).toBeLessThan(0.001);

    for (const frameIndex of contactFrames) {
      const frame = motion.frames[frameIndex] as MotionFrame;
      const leftTip = frame.bodyHands[41];
      const rightPad = rightIndexPadPoint(frame);
      expect(distance(leftTip, leftTipAtFirstContact)).toBeLessThan(0.001);
      expect(distance(rightPad, leftTip)).toBeLessThan(0.02);
      // Both palms face inward/toward chest during signing contact.
      expect(palmNormal(frame, 33)[2]).toBeGreaterThan(0.7);
      expect(palmNormal(frame, 54)[2]).toBeGreaterThan(0.7);
      expect(palmNormal(frame, 54)[0]).toBeGreaterThan(0.2);
      expect(palmNormal(frame, 54)[1]).toBeGreaterThan(0.2);
    }

    for (const frameIndex of liftFrames) {
      const frame = motion.frames[frameIndex] as MotionFrame;
      const gap = distance(rightIndexPadPoint(frame), frame.bodyHands[41]);
      expect(gap).toBeGreaterThan(0.04);
    }
  });

  it('keeps constant finger lengths, clean tracking, and smooth trajectories', () => {
    const segments: Array<[number, number]> = [
      [1, 2], [2, 3], [3, 4],
      [5, 6], [6, 7], [7, 8],
      [9, 10], [10, 11], [11, 12],
      [13, 14], [14, 15], [15, 16],
      [17, 18], [18, 19], [19, 20],
    ];
    const frames = motion.frames as MotionFrame[];
    for (const start of [33, 54] as const) {
      const baseline = segments.map(([a, b]) => distance(frames[0].bodyHands[start + a], frames[0].bodyHands[start + b]));
      for (const frame of frames) {
        segments.forEach(([a, b], index) => {
          expect(distance(frame.bodyHands[start + a], frame.bodyHands[start + b])).toBeCloseTo(baseline[index], 4);
        });
      }
      const tracking = auditCapturedHandTracking(frames.map(frame => frame.bodyHands.slice(start, start + 21)));
      expect(tracking.palmOrientationFlipFrames).toEqual([]);
      expect(tracking.palmCollapseFrames).toEqual([]);
      expect(tracking.phalanxOutlierFrames).toEqual([]);
    }

    for (const frameIndex of [14, 19, 33, 47]) {
      const pose = riggedHandsEditPoseAtFrame(motion.avatarProfile.rigHandKeyframes, frameIndex);
      for (const side of ['left', 'right'] as const) {
        expect(pose[side].fingerJoints.index).toEqual([0, 0, 0]);
        expect(pose[side].fingerJoints.middle[1]).toBe(1);
        expect(pose[side].fingerJoints.ring[1]).toBe(1);
        expect(pose[side].fingerJoints.pinky[1]).toBe(1);
      }
    }

    const parsed = parseJsonMotionDocument(motion);
    const bindings = bindingsForMotion(parsed);
    expect(bindings.map(binding => binding.handStart)).toEqual([33, 54]);
    for (const frame of parsed.frames) {
      expect(bindHandsToArms(frame).map(binding => binding.handStart)).toEqual([33, 54]);
    }
    const shoulderWidth = distance(frames[0].bodyHands[11], frames[0].bodyHands[12]);
    for (const wristIndex of [15, 16, 41, 62]) {
      for (let i = 2; i < frames.length; i += 1) {
        const a = frames[i - 2].bodyHands[wristIndex];
        const b = frames[i - 1].bodyHands[wristIndex];
        const c = frames[i].bodyHands[wristIndex];
        const accel = Math.hypot(
          c[0] - 2 * b[0] + a[0],
          c[1] - 2 * b[1] + a[1],
          c[2] - 2 * b[2] + a[2],
        ) / shoulderWidth;
        expect(accel).toBeLessThan(0.22);
      }
    }
  });

  it('derives motion from editable recipe values rather than hard-coded constants', () => {
    const shifted = JSON.parse(JSON.stringify(recipe));
    shifted.contactTarget[0] += 0.03;
    const rebuilt = buildMotion(shifted);
    expect(rebuilt.frames[19].bodyHands[41][0]).toBeCloseTo(recipe.contactTarget[0] + 0.03, 4);
    expect(motion.frames[19].bodyHands[41][0]).toBeCloseTo(recipe.contactTarget[0], 4);
  });

  it('promotes the same draft frames and profile with matching owner approval', () => {
    const approved = JSON.parse(fs.readFileSync(path.resolve(directory, '../../tío.motion.json'), 'utf8'));
    const catalog = JSON.parse(fs.readFileSync(path.resolve(directory, '../../../data/lsc_linguistic_catalog.json'), 'utf8'));
    const published = JSON.parse(fs.readFileSync(path.resolve(directory, '../../published_signs.json'), 'utf8'));
    const entry = catalog.entries.find((candidate: {id: string}) => candidate.id === 'tio');
    expect(approved.publicationReview.status).toBe('approved');
    expect(approved.publicationReview.approvedBy).toBe('project_owner');
    expect(Number.isFinite(Date.parse(approved.publicationReview.approvedAt))).toBe(true);
    expect(approved.publicationReview.approvedAt).toBe(recipe.ownerApproval.approvedAt);
    expect(entry.review.ownerApproval.approvedAt).toBe(approved.publicationReview.approvedAt);
    expect(entry.review.status).toBe('approved');
    expect(entry.motion).toEqual({clip: 'TÍO', published: true});
    expect(published.publishedGlosses).toContain('TÍO');
    expect(approved.frames).toEqual(motion.frames);
    expect(approved.avatarProfile).toEqual(motion.avatarProfile);
    expect(parseJsonMotionDocument(approved).frames).toHaveLength(73);
    const aliases = [entry.gloss, ...entry.spanish.lemmas, ...entry.spanish.synonyms,
      ...entry.spanish.forms.map((form: {text: string}) => form.text)];
    expect(aliases).toEqual(expect.arrayContaining(recipe.releaseMetadata.speechAliases));
  });

  it.each(['tío', 'tio', 'tíos', 'tios'])('resolves the approved alias %s', alias => {
    const plan = resolveInstalledSignPlan(alias, [recipe.releaseMetadata]);
    expect(plan.tokens.map(token => token.gloss)).toEqual(['TÍO']);
  });
});
