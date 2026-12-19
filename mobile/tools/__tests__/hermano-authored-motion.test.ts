import fs from 'node:fs';
import path from 'node:path';
import {parseJsonMotionDocument} from '../../src/services/JsonMotionLoader';
import {riggedHandsEditPoseAtFrame} from '../../src/services/AvatarMotionPresentation';
import {resolveInstalledSignPlan} from '../../src/services/LinguisticCatalogService';
import type {MotionFrame} from '../../src/services/CompactSignMotion';

const directory = path.resolve(__dirname, '../../assets/motions/drafts/family');
const recipe = JSON.parse(fs.readFileSync(path.join(directory, 'hermano.authoring.json'), 'utf8'));
const motion = JSON.parse(fs.readFileSync(path.join(directory, 'hermano.motion.json'), 'utf8'));
// eslint-disable-next-line @typescript-eslint/no-require-imports
const {buildMotion} = require('../generate-hermano-motion-draft.cjs');

const distance = (a: number[], b: number[]) => Math.hypot(...a.map((value, axis) => value - b[axis]));
const indexGap = (frame: number) => distance(
  motion.frames[frame].bodyHands[41], motion.frames[frame].bodyHands[62],
);

describe('Authored HERMANO draft (INSOR page 208 / PDF page 260)', () => {
  it('rebuilds a runtime-compatible draft without fabricated facial landmarks', () => {
    expect(buildMotion(recipe)).toEqual(motion);
    expect(parseJsonMotionDocument(motion).frames).toHaveLength(73);
    expect(motion.publicationReview.status).toBe('draft');
    expect(motion.authoring.referencePage).toBe(208);
    expect(motion.authoring.referencePdfPage).toBe(260);
    expect(motion.avatarProfile.forceTwoHands).toBe(true);
    expect(motion.avatarProfile.contactAnchor).toBe('none');
    expect(motion.frames.every((frame: MotionFrame) => frame.bodyHands.length === 75
      && frame.bodyHands.flat().every(Number.isFinite)
      && frame.face.length === 468 && frame.face.flat().every(value => value === 0))).toBe(true);
  });

  it('makes three symmetric approaches without crossing the parallel forward indices', () => {
    for (const frame of [15, 36, 57]) {
      expect(indexGap(frame)).toBeCloseTo(recipe.contactReferences.minimumIndexGap, 4);
      expect(indexGap(frame - 9)).toBeGreaterThan(indexGap(frame) + 0.1);
      expect(indexGap(frame + 12)).toBeGreaterThan(indexGap(frame) + 0.1);
    }
    for (const {bodyHands} of motion.frames as MotionFrame[]) {
      expect(bodyHands[62][0]).toBeLessThan(bodyHands[41][0]);
      for (let point = 0; point < 21; point++) {
        expect(bodyHands[33 + point][0] + bodyHands[54 + point][0]).toBeCloseTo(1, 4);
        expect(bodyHands[33 + point][1]).toBeCloseTo(bodyHands[54 + point][1], 4);
        expect(bodyHands[33 + point][2]).toBeCloseTo(bodyHands[54 + point][2], 4);
      }
      for (const start of [33, 54]) {
        // The indices retain their forward direction with a slight downward
        // tilt, and the other fingertips remain folded under the palms.
        expect(bodyHands[start + 8][2]).toBeLessThan(bodyHands[start][2] - 0.15);
        expect(bodyHands[start + 8][1]).toBeGreaterThan(bodyHands[start][1]);
        expect(bodyHands[start + 8][1] - bodyHands[start][1]).toBeLessThan(0.04);
        for (const tip of [12, 16, 20]) {
          expect(bodyHands[start + tip][1]).toBeGreaterThan(bodyHands[start][1] + 0.03);
          expect(bodyHands[start + tip][2]).toBeGreaterThan(bodyHands[start + 8][2] + 0.1);
        }
      }
    }
  });

  it('preserves finger lengths and a stable 1 handshape through the lateral motion', () => {
    for (const {bodyHands} of motion.frames as MotionFrame[]) {
      for (const start of [33, 54]) {
        recipe.handShape.fingers.forEach((finger: {lengths: number[]}, index: number) => {
          finger.lengths.forEach((length, joint) => {
            const root = start + 5 + index * 4 + joint;
            expect(distance(bodyHands[root], bodyHands[root + 1])).toBeCloseTo(length, 4);
          });
        });
      }
    }
    for (const frame of [0, 15, 36, 57, 72]) {
      const pose = riggedHandsEditPoseAtFrame(motion.avatarProfile.rigHandKeyframes, frame);
      for (const side of ['left', 'right'] as const) {
        expect(pose[side].fingerJoints.index).toEqual([0, 0, 0]);
        for (const finger of ['middle', 'ring', 'pinky'] as const) {
          expect(pose[side].fingerJoints[finger][1]).toBe(1);
        }
      }
    }
    for (const wrist of [15, 16]) {
      expect(motion.frames[72].bodyHands[wrist]).toEqual(motion.frames[0].bodyHands[wrist]);
    }
    for (let frame = 1; frame < motion.frames.length; frame++) {
      expect(distance(motion.frames[frame].bodyHands[62], motion.frames[frame - 1].bodyHands[62]))
        .toBeLessThan(0.02);
    }
  });

  it('tilts only the hands slightly down while preserving the approved lateral gesture', () => {
    const untilted = buildMotion({
      ...recipe,
      handShape: {...recipe.handShape, forwardTiltDegrees: 0},
    });
    expect(recipe.handShape.forwardTiltDegrees).toBe(10);
    motion.frames.forEach((frame: MotionFrame, index: number) => {
      for (const joint of [13, 14, 15, 16]) {
        expect(frame.bodyHands[joint]).toEqual(untilted.frames[index].bodyHands[joint]);
      }
      for (const start of [33, 54]) {
        const mcp = frame.bodyHands[start + 5];
        const tip = frame.bodyHands[start + 8];
        const angle = Math.atan2(tip[1] - mcp[1], mcp[2] - tip[2]) * 180 / Math.PI;
        expect(angle).toBeCloseTo(10, 1);
        for (let point = 0; point < 21; point++) {
          expect(frame.bodyHands[start + point][0]).toBe(untilted.frames[index].bodyHands[start + point][0]);
        }
      }
    });
    expect(motion.avatarProfile.rigHandKeyframes).toEqual(untilted.avatarProfile.rigHandKeyframes);
  });

  it('promotes exactly the owner-reviewed frames and profile with matching approval evidence', () => {
    const approved = JSON.parse(fs.readFileSync(path.resolve(directory, '../../hermano.motion.json'), 'utf8'));
    const catalog = JSON.parse(fs.readFileSync(path.resolve(directory, '../../../data/lsc_linguistic_catalog.json'), 'utf8'));
    const published = JSON.parse(fs.readFileSync(path.resolve(directory, '../../published_signs.json'), 'utf8'));
    const entry = catalog.entries.find((candidate: {id: string}) => candidate.id === 'hermano');
    expect(approved.publicationReview.status).toBe('approved');
    expect(approved.publicationReview.approvedBy).toBe('project_owner');
    expect(Number.isFinite(Date.parse(approved.publicationReview.approvedAt))).toBe(true);
    expect(approved.publicationReview.approvedAt).toBe(recipe.ownerApproval.approvedAt);
    expect(entry.review.ownerApproval.approvedAt).toBe(approved.publicationReview.approvedAt);
    expect(entry.review.status).toBe('approved');
    expect(entry.motion).toEqual({clip: 'HERMANO', published: true});
    expect(published.publishedGlosses).toContain('HERMANO');
    expect(approved.frames).toEqual(motion.frames);
    expect(approved.avatarProfile).toEqual(motion.avatarProfile);
    expect(parseJsonMotionDocument(approved).frames).toHaveLength(73);
    const aliases = [entry.gloss, ...entry.spanish.lemmas, ...entry.spanish.synonyms,
      ...entry.spanish.forms.map((form: {text: string}) => form.text)];
    expect(aliases).toEqual(expect.arrayContaining(recipe.releaseMetadata.speechAliases));
  });

  it.each(['hermano', 'hermanos'])('resolves the reviewed speech alias %s', alias => {
    const plan = resolveInstalledSignPlan(alias, [recipe.releaseMetadata]);
    expect(plan.tokens.map(token => token.gloss)).toEqual(['HERMANO']);
  });
});
