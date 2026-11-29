import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import {parseJsonMotionDocument} from '../../src/services/JsonMotionLoader';
import {resolveInstalledSignPlan} from '../../src/services/LinguisticCatalogService';
import {riggedFacialEditAtFrame, riggedHandsEditPoseAtFrame} from '../../src/services/AvatarMotionPresentation';
import type {MotionFrame} from '../../src/services/CompactSignMotion';

const directory = path.resolve(__dirname, '../../assets/motions/drafts/courtesy');
const recipe = JSON.parse(fs.readFileSync(path.join(directory, 'tu.authoring.json'), 'utf8'));
const bytes = fs.readFileSync(path.join(directory, 'tu.motion.json'));
const motion = JSON.parse(bytes.toString());
// eslint-disable-next-line @typescript-eslint/no-require-imports
const {buildMotion} = require('../generate-tu-motion-draft.cjs');

describe('Authored TÚ draft (INSOR page 13 / PDF page 65)', () => {
  it('rebuilds deterministic frames from the authored recipe with no captured face', () => {
    expect(buildMotion(recipe)).toEqual(motion);
    expect(parseJsonMotionDocument(motion).frames).toHaveLength(55);
    expect(motion.frames.every((frame: MotionFrame) => frame.face.flat().every(value => value === 0)
      && frame.bodyHands.length === 75 && frame.bodyHands.flat().every(Number.isFinite))).toBe(true);
    expect(motion.publicationReview.status).toBe('draft');
    expect(zlib.gzipSync(bytes, {level: 9}).length).toBeLessThan(25000);
  });

  it("raises the right hand in configuration '1' pointing forward toward the listener", () => {
    const rest = motion.frames[0].bodyHands;
    const pointStart = motion.frames[30].bodyHands;
    const pointMid = motion.frames[34].bodyHands;
    const pointEnd = motion.frames[38].bodyHands;
    const endRest = motion.frames[54].bodyHands;

    expect(rest[16][1]).toBeGreaterThan(1.3);
    expect(endRest[16]).toEqual(rest[16]);
    expect(pointStart[15]).toEqual(rest[15]);

    // Right wrist rises to upper-chest height and index extends clearly forward (-Z).
    expect(pointStart[16][1]).toBeLessThan(0.78);
    expect(pointStart[16][2]).toBeLessThan(-0.3);
    expect(pointStart[54 + 8][2]).toBeLessThan(pointStart[54][2] - 0.12);

    // Palm faces downward/inward so thumb side (+u) stays higher (-Y) than pinky side.
    expect(pointStart[54 + 5][1]).toBeLessThan(pointStart[54 + 17][1]);

    // Steady hold across the pointing window before returning smoothly to rest.
    expect(pointMid[16]).toEqual(pointStart[16]);
    expect(pointEnd[16]).toEqual(pointStart[16]);

    const keyframes = motion.avatarProfile.rigHandKeyframes;
    const holdPose = riggedHandsEditPoseAtFrame(keyframes, 34);
    expect(holdPose.right.fist).toBe(0);
    expect(holdPose.right.fingerJoints.index).toEqual([0, 0, 0]);
    expect(holdPose.right.fingerJoints.middle[1]).toBe(1);
    expect(holdPose.right.fingerJoints.ring[1]).toBe(1);
    expect(holdPose.right.fingerJoints.pinky[1]).toBe(1);
    expect(holdPose.right.fingerJoints.thumb[1]).toBeGreaterThan(0.8);
    expect(riggedFacialEditAtFrame(keyframes, 34).mouthPucker).toBeGreaterThan(0.2);
  });

  it('shows the extended index before progressively turning and approaching the listener', () => {
    const raised = motion.frames[13].bodyHands;
    const turning = motion.frames[20].bodyHands;
    const pointing = motion.frames[30].bodyHands;
    const indexVector = (landmarks: number[][]) => landmarks[62].map(
      (value, axis) => value - landmarks[59][axis],
    );
    const raisedIndex = indexVector(raised);
    const turningIndex = indexVector(turning);
    const pointingIndex = indexVector(pointing);

    // The raised index has a visible silhouette before it rotates toward the camera.
    expect(raisedIndex[1]).toBeLessThan(-0.1);
    expect(Math.hypot(raisedIndex[0], raisedIndex[1])).toBeGreaterThan(0.11);
    expect(raisedIndex[2]).toBeGreaterThan(-0.04);
    expect(turningIndex[2]).toBeLessThan(raisedIndex[2] - 0.03);
    expect(pointingIndex[2]).toBeLessThan(turningIndex[2] - 0.03);
    expect(turning[16][2]).toBeLessThan(raised[16][2] - 0.03);
    expect(pointing[16][2]).toBeLessThan(turning[16][2] - 0.05);

    for (const frame of [13, 20, 30, 38]) {
      const right = riggedHandsEditPoseAtFrame(motion.avatarProfile.rigHandKeyframes, frame).right;
      expect(right.fingerJoints.index).toEqual([0, 0, 0]);
      expect(right.fingerJoints.middle[1]).toBe(1);
      // Authored landmark fingers also remain curled throughout the longer hold.
      const hand = motion.frames[frame].bodyHands;
      expect(Math.hypot(...hand[66].map((value: number, axis: number) => value - hand[63][axis])))
        .toBeLessThan(0.03);
    }
    // Once the index is visible, approach the listener without a sudden wrist/tip jump.
    for (let frame = 14; frame <= 38; frame++) {
      const current = motion.frames[frame].bodyHands;
      const previous = motion.frames[frame - 1].bodyHands;
      for (const landmark of [16, 62]) {
        expect(Math.hypot(...current[landmark].map(
          (value: number, axis: number) => value - previous[landmark][axis],
        ))).toBeLessThan(0.03);
      }
    }
  });

  it.each(['TÚ', 'tú', 'tu', 'usted'])(
    'resolves the speech alias %s to TÚ',
    form => {
      const plan = resolveInstalledSignPlan(form, [recipe.releaseMetadata]);
      expect(plan.tokens.map(token => token.gloss)).toEqual(['TÚ']);
    },
  );

  it('publishes the visually approved frames and hand profile with the reviewed speech aliases', () => {
    const approved = JSON.parse(fs.readFileSync(path.resolve(directory, '../../tú.motion.json'), 'utf8'));
    const manifest = JSON.parse(fs.readFileSync(path.resolve(directory, '../../published_signs.json'), 'utf8'));
    const catalog = JSON.parse(fs.readFileSync(
      path.resolve(directory, '../../../data/lsc_linguistic_catalog.json'), 'utf8',
    ));
    const entry = catalog.entries.find((candidate: {id: string}) => candidate.id === 'tu');

    expect(approved.publicationReview.status).toBe('approved');
    expect(approved.publicationReview.approvedBy).toBe('project_owner');
    expect(approved.frames).toEqual(motion.frames);
    expect(approved.avatarProfile).toEqual(motion.avatarProfile);
    expect(manifest.publishedGlosses).toContain('TÚ');
    expect(entry.motion).toEqual({clip: 'TÚ', published: true});
    expect(entry.review.status).toBe('approved');
    expect(entry.review.ownerApproval.status).toBe('approved');
    expect(entry.review.ownerApproval.approvedAt).toBe(approved.publicationReview.approvedAt);
    expect(entry.spanish.synonyms).toContain('usted');
    expect(entry.spanish.forms.map((form: {text: string}) => form.text)).toEqual(
      expect.arrayContaining(['tú', 'tu', 'usted']),
    );
  });
});
