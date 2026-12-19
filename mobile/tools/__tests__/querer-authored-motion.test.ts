import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import {parseJsonMotionDocument} from '../../src/services/JsonMotionLoader';
import {resolveInstalledSignPlan} from '../../src/services/LinguisticCatalogService';
import {riggedHandsEditPoseAtFrame} from '../../src/services/AvatarMotionPresentation';
import type {MotionFrame} from '../../src/services/CompactSignMotion';

const directory = path.resolve(__dirname, '../../assets/motions/drafts/courtesy');
const recipe = JSON.parse(fs.readFileSync(path.join(directory, 'querer.authoring.json'), 'utf8'));
const bytes = fs.readFileSync(path.join(directory, 'querer.motion.json'));
const motion = JSON.parse(bytes.toString());
// eslint-disable-next-line @typescript-eslint/no-require-imports
const {buildMotion} = require('../generate-querer-motion-draft.cjs');

describe('Authored QUERER draft (INSOR page 266)', () => {
  it('rebuilds symmetric two-hand frames from the authored recipe with no captured face', () => {
    expect(buildMotion(recipe)).toEqual(motion);
    expect(parseJsonMotionDocument(motion).frames).toHaveLength(48);
    expect(motion.frames.every((frame: MotionFrame) => frame.face.flat().every(value => value === 0)
      && frame.bodyHands.length === 75 && frame.bodyHands.flat().every(Number.isFinite))).toBe(true);
    expect(motion.publicationReview.status).toBe('draft');
    expect(zlib.gzipSync(bytes, {level: 9}).length).toBeLessThan(30000);
  });

  it('quickly lowers both hands while the fingers close, then holds the pose', () => {
    const first = motion.frames[0].bodyHands;
    for (const frame of motion.frames) {
      expect(frame.bodyHands[15][1]).toBeCloseTo(frame.bodyHands[16][1], 4);
      expect(frame.bodyHands[15][0] + frame.bodyHands[16][0]).toBeCloseTo(1, 4);
    }
    const last = motion.frames[motion.frames.length - 1].bodyHands;
    expect(last[16][1] - first[16][1]).toBeCloseTo(0.14, 3);
    expect(last[15][1] - first[15][1]).toBeCloseTo(0.14, 3);
    expect(motion.frames[11].bodyHands[16][1]).toBeCloseTo(last[16][1], 3);
    expect(motion.frames[11].bodyHands[15][1]).toBeCloseTo(last[15][1], 3);
    expect(first[16][0] + first[15][0]).toBeCloseTo(1, 3);
    expect(first[16][2]).toBeLessThan(-0.4);
    expect(first[15][2]).toBeLessThan(-0.4);
    const keyframes = motion.avatarProfile.rigHandKeyframes;
    for (const side of ['left', 'right'] as const) {
      const open = riggedHandsEditPoseAtFrame(keyframes, 0)[side];
      const closed = riggedHandsEditPoseAtFrame(keyframes, 11)[side];
      const final = riggedHandsEditPoseAtFrame(keyframes, 47)[side];
      expect(closed.fingerJoints.index[1]).toBeGreaterThan(open.fingerJoints.index[1] + 0.3);
      expect(final.fingerJoints.index[1]).toBeCloseTo(closed.fingerJoints.index[1]);
    }
    expect(motion.avatarProfile.rigRightPalmScaleMin).toBe(1.05);
    expect(motion.avatarProfile.rigLeftPalmScaleMin).toBe(1.05);
  });

  it.each(['quiero', 'quieres', 'quiere', 'queremos', 'quieren', 'quería', 'querré', 'desear', 'deseo'])(
    'resolves the speech alias %s to QUERER',
    form => {
      const plan = resolveInstalledSignPlan(form, [recipe.releaseMetadata]);
      expect(plan.tokens.map(token => token.gloss)).toEqual(['QUERER']);
    },
  );

  it('keeps the approved sign available while the revision awaits review', () => {
    expect(motion.publicationReview.status).toBe('draft');
    const catalog = JSON.parse(fs.readFileSync(path.resolve(directory, '../../published_signs.json'), 'utf8'));
    const released = JSON.parse(
      fs.readFileSync(path.resolve(directory, '../../querer.motion.json'), 'utf8'),
    );
    expect(catalog.publishedGlosses).toContain('QUERER');
    expect(released.publicationReview?.status).toBe('approved');
  });
});
