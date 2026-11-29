import fs from 'node:fs';
import path from 'node:path';
import {parseJsonMotionDocument} from '../../src/services/JsonMotionLoader';
import {resolveInstalledSignPlan} from '../../src/services/LinguisticCatalogService';
import {riggedFacialEditAtFrame, riggedHandsEditPoseAtFrame} from '../../src/services/AvatarMotionPresentation';
import type {MotionFrame} from '../../src/services/CompactSignMotion';

const directory = path.resolve(__dirname, '../../assets/motions/drafts/courtesy');
const recipe = JSON.parse(fs.readFileSync(path.join(directory, 'como-estas.authoring.json'), 'utf8'));
const motion = JSON.parse(fs.readFileSync(path.join(directory, 'como-estas.motion.json'), 'utf8'));
const {buildMotion} = require('../generate-como-estas-motion-draft.cjs');

function palmNormal(points: number[][], wrist: number) {
  const forward = points[wrist + 9].map((value, axis) => value - points[wrist][axis]);
  const radial = points[wrist + 5].map((value, axis) => value - points[wrist + 17][axis]);
  const sign = wrist === 54 ? -1 : 1;
  return [
    sign * (forward[1] * radial[2] - forward[2] * radial[1]),
    sign * (forward[2] * radial[0] - forward[0] * radial[2]),
    sign * (forward[0] * radial[1] - forward[1] * radial[0]),
  ];
}

describe('Authored COMO ESTAS draft', () => {
  it('rebuilds deterministically and parses with uncaptured face landmarks left empty', () => {
    expect(buildMotion(recipe)).toEqual(motion);
    expect(parseJsonMotionDocument(motion).frames).toHaveLength(51);
    expect(motion.frames.every((frame: MotionFrame) => frame.face.flat().every(value => value === 0)
      && frame.bodyHands.flat().every(Number.isFinite))).toBe(true);
    expect(motion.publicationReview.status).toBe('draft');
    expect(motion.authoring.referencePage).toBe(488);
    expect(motion.authoring.referencePdfPage).toBe(540);
  });

  it('starts symmetrically with relaxed open hands, rotates to palms up with raised shoulders/brows and smile, and ends there', () => {
    const initial = motion.frames[7].bodyHands;
    const mid = motion.frames[25].bodyHands;
    const end49 = motion.frames[49].bodyHands;
    const end = motion.frames[50].bodyHands;

    for (const framePose of [initial, mid, end49, end]) {
      for (let index = 0; index < 21; index += 1) {
        expect(framePose[33 + index][0] + framePose[54 + index][0]).toBeCloseTo(1, 3);
        expect(framePose[33 + index][1]).toBeCloseTo(framePose[54 + index][1], 3);
        expect(framePose[33 + index][2]).toBeCloseTo(framePose[54 + index][2], 3);
      }
    }

    for (const wrist of [33, 54]) {
      expect(initial[wrist + 12][1]).toBeGreaterThan(initial[wrist][1]);
      expect(mid[wrist][1]).toBeLessThan(initial[wrist][1] - 0.22);
      expect(mid[wrist][1]).toBeLessThan(end[wrist][1] - 0.22);
      expect(end[wrist + 12][2]).toBeLessThan(end[wrist][2]);
      expect(palmNormal(initial, wrist)[2]).toBeGreaterThan(0);
      expect(palmNormal(end, wrist)[1]).toBeLessThan(0);
    }

    expect(end[11][1]).toBeLessThan(initial[11][1]);
    expect(end[12][1]).toBeLessThan(initial[12][1]);
    expect(motion.frames[49]).toEqual(motion.frames[50]);
    expect(motion.frames[50]).not.toEqual(motion.frames[0]);

    expect(motion.avatarProfile.forceTwoHands).toBe(true);
    expect(motion.avatarProfile.contactAnchor).toBe('none');
    expect(motion.avatarProfile.rigRightPalmScaleMin).toBe(0.9);
    expect(motion.avatarProfile.rigLeftPalmScaleMin).toBe(0.9);

    const keyframes = motion.avatarProfile.rigHandKeyframes;
    const initialPose = riggedHandsEditPoseAtFrame(keyframes, 7);
    const endFace = riggedFacialEditAtFrame(keyframes, 49);
    expect(initialPose.left.fingerJoints.index[1]).toBeGreaterThan(0);
    expect(initialPose.right.fingerJoints.index[1]).toBeGreaterThan(0);
    expect(endFace.browRaise).toBeGreaterThan(0.5);
    expect(endFace.smile).toBeGreaterThanOrEqual(0.5);
  });

  it('resolves reviewed speech aliases and matches the promoted publication copy without legacy overrides', () => {
    for (const phrase of ['cómo estás', 'como estas', '¿cómo estás?']) {
      const plan = resolveInstalledSignPlan(phrase, [recipe.releaseMetadata]);
      expect(plan.tokens.map(token => token.gloss)).toEqual(['¿CÓMO ESTÁS?']);
    }

    const catalog = JSON.parse(fs.readFileSync(path.resolve(directory, '../../published_signs.json'), 'utf8'));
    const overrides = JSON.parse(fs.readFileSync(path.resolve(directory, '../../avatar_profile_overrides.json'), 'utf8'));
    const released = JSON.parse(
      fs.readFileSync(path.resolve(directory, '../../¿cómo estás?.motion.json'), 'utf8'),
    );
    expect(motion.publicationReview.status).toBe('draft');
    expect(catalog.publishedGlosses).toContain('¿CÓMO ESTÁS?');
    expect(overrides['¿CÓMO ESTÁS?']).toBeUndefined();
    expect(released.publicationReview?.status).toBe('approved');
    expect(released.frames).toEqual(motion.frames);
    expect(released.avatarProfile).toEqual(motion.avatarProfile);
  });
});
