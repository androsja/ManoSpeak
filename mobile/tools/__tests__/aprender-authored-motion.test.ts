import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import {parseJsonMotionDocument} from '../../src/services/JsonMotionLoader';
import {resolveInstalledSignPlan, selectPublishedLscEntries} from '../../src/services/LinguisticCatalogService';
import type {LinguisticEntry, InstalledLinguisticSign} from '../../src/services/LinguisticCatalogService';
import type {MotionFrame} from '../../src/services/CompactSignMotion';

const directory = path.resolve(__dirname, '../../assets/motions/drafts/courtesy');
const recipe = JSON.parse(fs.readFileSync(path.join(directory, 'aprender.authoring.json'), 'utf8'));
const bytes = fs.readFileSync(path.join(directory, 'aprender.motion.json'));
const motion = JSON.parse(bytes.toString());
const catalog = JSON.parse(fs.readFileSync(path.resolve(directory, '../../../data/lsc_linguistic_catalog.json'), 'utf8'));
const phrases = JSON.parse(fs.readFileSync(path.resolve(directory, '../../../data/lsc_recommended_phrases.json'), 'utf8'));
const {buildMotion} = require('../generate-aprender-motion-draft.cjs');

const distance = (a: number[], b: number[]) => Math.hypot(...a.map((value, axis) => value - b[axis]));
const tips = [4, 8, 12, 16, 20];
const fingerTips = [8, 12, 16, 20];
const tipDiameter = (frame: number) => Math.max(...tips.flatMap(first => tips.map(second => (
  distance(motion.frames[frame].bodyHands[54 + first], motion.frames[frame].bodyHands[54 + second])
))));
const fingerTipDiameter = (frame: number) => Math.max(...fingerTips.flatMap(first => fingerTips.map(second => (
  distance(motion.frames[frame].bodyHands[54 + first], motion.frames[frame].bodyHands[54 + second])
))));

describe('Authored APRENDER draft (INSOR page 115 / PDF page 167)', () => {
  it('rebuilds deterministic runtime-compatible frames without fabricated facial landmarks', () => {
    expect(buildMotion(recipe)).toEqual(motion);
    expect(parseJsonMotionDocument(motion).frames).toHaveLength(43);
    expect(motion.publicationReview.status).toBe('draft');
    expect(motion.frames.every((frame: MotionFrame) => frame.face.flat().every(value => value === 0)
      && frame.bodyHands.length === 75 && frame.bodyHands.flat().every(Number.isFinite))).toBe(true);
    expect(zlib.gzipSync(bytes, {level: 9}).length).toBeLessThan(35000);
  });

  it('keeps the initial fingers open and fanned through frame 6 before gathering at frame 13', () => {
    const start = motion.frames[0].bodyHands;
    expect(start[15][1]).toBeCloseTo(1.02, 3);
    expect(start[16][1]).toBeLessThan(start[15][1] - 0.11);
    expect(distance(start[16], start[15])).toBeLessThan(0.24);
    expect(motion.frames[6].bodyHands[16]).toEqual(start[16]);
    expect(recipe.handKeyframes[0].right.curl).toBeCloseTo(0.2, 5);
    expect(recipe.handKeyframes[0].right.gather).toBe(0);
    expect(recipe.handKeyframes[1]).toMatchObject({
      frame: 6,
      transitionFrames: 6,
      right: {curl: 0.2, gather: 0, pinch: 0},
    });
    expect(fingerTipDiameter(6)).toBeGreaterThan(0.02);
    expect(fingerTipDiameter(13)).toBeGreaterThan(0.025);
    expect(fingerTipDiameter(13)).toBeLessThan(fingerTipDiameter(6) * 0.6);
    expect(motion.avatarProfile.rigHandKeyframes.find((key: {frame: number}) => key.frame === 6))
      .toMatchObject({
        right: {
          fist: 0,
          thumbExtension: 1,
          fingers: {thumb: -1, index: -0.8, middle: -0.8, ring: -0.8, pinky: -0.8},
          fingerSplayDegrees: 15.5,
          fingerFanAll: true,
          wristPitch: 0,
          wristYaw: 0,
          wristRoll: 0,
          elbowRotation: 0,
          elbowHorizontalOffset: 0,
          elbowVerticalOffset: 0,
          elbowDepthOffset: 0,
          horizontalOffset: 0,
          verticalOffset: 0.1,
          forearmAxialRollDegrees: 0,
        },
      });
    expect(motion.avatarProfile.rigRightFingerSpatialOffsets).toEqual({
      thumb: {lateral: 0, forward: 0},
    });
    expect(motion.avatarProfile.rigRightPalmAxialRollDegrees).toBe(0);
    for (let frame = 0; frame <= 13; frame++) {
      const hand = motion.frames[frame].bodyHands;
      const arm = hand[16].map((value: number, axis: number) => value - hand[14][axis]);
      const palm = hand[59].map((value: number, axis: number) => (value + hand[71][axis]) / 2 - hand[54][axis]);
      const cosine = arm.reduce((sum: number, value: number, axis: number) => sum + value * palm[axis], 0)
        / (Math.hypot(...arm) * Math.hypot(...palm));
      // The open or gathered fingertips remain directed toward the supporting palm.
      expect(cosine).toBeGreaterThan(0.25);
    }
  });

  it('preserves beak fingertip contact on the palm and reaches the forehead closing pose at frame 42', () => {
    const pickup = motion.frames[13].bodyHands;
    const grasp = motion.frames[19].bodyHands;
    const forehead = motion.frames[39].bodyHands;
    const last = motion.frames[42].bodyHands;

    // Left palm faces upward: its MCPs are nearly level along the horizontal axis.
    expect(Math.abs(pickup[38][1] - pickup[50][1])).toBeLessThan(0.01);
    expect(pickup[45][0]).toBeLessThan(pickup[33][0] - 0.12);
    for (const frame of [0, 6, 13]) {
      const contactPose = motion.frames[frame].bodyHands;
      for (const index of fingerTips) {
        expect(Math.abs(contactPose[54 + index][1] - contactPose[15][1])).toBeLessThan(0.012);
        expect(Math.abs(contactPose[54 + index][2] - contactPose[15][2])).toBeLessThan(0.04);
        expect(contactPose[54 + index][0]).toBeLessThan(contactPose[15][0]);
        expect(contactPose[54 + index][0]).toBeGreaterThan(contactPose[15][0] - 0.18);
      }
    }
    expect(grasp[16][1]).toBeLessThan(pickup[16][1] - 0.08);
    expect(fingerTipDiameter(13)).toBeLessThan(0.04);
    expect(tipDiameter(39)).toBeLessThan(0.04);
    expect(distance(forehead[62], recipe.contactReferences.authoredForeheadPoint)).toBeLessThan(0.02);
    expect(forehead[16][1]).toBeLessThan(pickup[16][1] - 0.5);
    expect(last[16]).toEqual(forehead[16]);
    expect(forehead[15]).toEqual(pickup[15]);
    expect(last[15]).toEqual(pickup[15]);
    expect(motion.avatarProfile.rigHandKeyframes.every((key: {right: {fist: number}}) => key.right.fist === 0)).toBe(true);
    expect(motion.avatarProfile.rigHandKeyframes[motion.avatarProfile.rigHandKeyframes.length - 1]).toMatchObject({
      frame: 42,
      right: {
        wristPitch: -22,
        wristYaw: 74,
        wristRoll: 4,
        elbowRotation: 14,
        elbowDepthOffset: -0.09,
        forearmAxialRollDegrees: -7,
      },
    });

    // Q beak stays closed in front of the MCPs through the stop frame.
    for (let frame = 39; frame <= 42; frame++) {
      const hand = motion.frames[frame].bodyHands;
      const axis = hand[59].map((value: number, index: number) => (value + hand[71][index]) / 2 - hand[54][index]);
      const length = Math.hypot(...axis);
      const forward = axis.map((value: number) => value / length);
      const extension = hand[62].reduce((sum: number, value: number, index: number) => (
        sum + (value - hand[54][index]) * forward[index]
      ), 0);
      const beyondKnuckles = hand[62].reduce((sum: number, value: number, index: number) => (
        sum + (value - (hand[59][index] + hand[71][index]) / 2) * forward[index]
      ), 0);
      expect(extension).toBeGreaterThan(0.13);
      expect(beyondKnuckles).toBeGreaterThan(0.03);
      expect(tipDiameter(frame)).toBeLessThan(0.04);
    }
    // Visible fingertip motion remains continuous on the palm-to-forehead path.
    for (let frame = 14; frame <= 42; frame++) {
      expect(distance(motion.frames[frame].bodyHands[62], motion.frames[frame - 1].bodyHands[62]))
        .toBeLessThan(0.08);
    }
  });

  it('keeps fingertip volume and ordering while the thumb opposes the Q fingertip pads', () => {
    for (let frame = 13; frame <= 42; frame++) {
      const hand = motion.frames[frame].bodyHands.slice(54);
      for (const tip of [8, 12, 16]) {
        expect(distance(hand[tip], hand[tip + 4])).toBeGreaterThan(0.008);
        expect(distance(hand[tip], hand[tip + 4])).toBeLessThan(0.017);
        const tipSeparation = hand[tip].map((value: number, axis: number) => value - hand[tip + 4][axis]);
        const rootSeparation = hand[tip - 3].map((value: number, axis: number) => value - hand[tip + 1][axis]);
        expect(tipSeparation.reduce((sum: number, value: number, axis: number) => sum + value * rootSeparation[axis], 0))
          .toBeGreaterThan(0);
      }
    }
    for (let frame = 39; frame <= 42; frame++) {
      const hand = motion.frames[frame].bodyHands.slice(54);
      expect(distance(hand[4], hand[8])).toBeGreaterThan(0.004);
      expect(distance(hand[4], hand[8])).toBeLessThan(0.006);
      expect(tipDiameter(frame)).toBeGreaterThan(0.025);
    }
    // The authored thumb already opposes the fingertips. Folding it again in
    // the renderer would pull it back into the palm and reopen the beak.
    expect(motion.avatarProfile.rigHandKeyframes.every((key: {right: {thumbExtension: number}}) => (
      key.right.thumbExtension === 1
    ))).toBe(true);
  });

  it('bends each long finger in one plane without reversed interphalangeal joints', () => {
    const dot = (a: number[], b: number[]) => a.reduce((sum, value, axis) => sum + value * b[axis], 0);
    const cross = (a: number[], b: number[]) => [
      a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0],
    ];
    for (const frame of motion.frames) {
      const hand = frame.bodyHands.slice(54);
      for (const root of [5, 9, 13, 17]) {
        const segments = [0, 1, 2].map(joint => hand[root + joint + 1].map((value: number, axis: number) => (
          value - hand[root + joint][axis]
        )));
        const bends = [0, 1].map(joint => Math.acos(Math.min(1, Math.max(-1,
          dot(segments[joint], segments[joint + 1])
            / (Math.hypot(...segments[joint]) * Math.hypot(...segments[joint + 1])),
        ))));
        const bendNormals = [cross(segments[0], segments[1]), cross(segments[1], segments[2])];
        expect(dot(bendNormals[0], bendNormals[1])
          / (Math.hypot(...bendNormals[0]) * Math.hypot(...bendNormals[1])))
          .toBeGreaterThan(0.999);
        expect(bends[0] * 180 / Math.PI).toBeLessThan(110.1);
        expect(bends[1]).toBeCloseTo(bends[0] * 0.65, 2);
      }
    }
  });

  it('preserves the rendered rig phalanx lengths while the thumb and fingers converge', () => {
    for (const frame of motion.frames) {
      recipe.rightHandRigCalibration.chains.forEach((chain: {lengths: number[]}, finger: number) => {
        const start = 55 + finger * 4;
        chain.lengths.forEach((length, joint) => {
          expect(distance(frame.bodyHands[start + joint], frame.bodyHands[start + joint + 1]))
            .toBeCloseTo(length, 4);
        });
      });
    }
  });

  it.each(['aprender', 'aprendo', 'aprendes', 'aprende', 'aprendemos', 'aprendiendo', 'aprendí', 'aprenderé'])(
    'resolves the installed speech alias %s to APRENDER', form => {
      const plan = resolveInstalledSignPlan(form, [recipe.releaseMetadata]);
      expect(plan.tokens.map(token => token.gloss)).toEqual(['APRENDER']);
    },
  );

  it('includes six fully playable phrase sequences with the approved APRENDER sign', () => {
    const expected: Record<string, string[]> = {
      'yo-quiero-aprender': ['YO', 'QUERER', 'APRENDER'],
      'tu-quieres-aprender': ['TÚ', 'QUERER', 'APRENDER'],
      'el-quiere-aprender': ['ÉL', 'QUERER', 'APRENDER'],
      'yo-aprendo': ['YO', 'APRENDER'],
      'tu-aprendes': ['TÚ', 'APRENDER'],
      'el-aprende': ['ÉL', 'APRENDER'],
    };
    const installed: InstalledLinguisticSign[] = catalog.entries
      .filter((entry: LinguisticEntry) => ['YO', 'TÚ', 'ÉL', 'QUERER'].includes(entry.gloss))
      .map((entry: LinguisticEntry) => ({
        languageId: 'lsc-co', gloss: entry.gloss, categories: entry.categories,
        lexicalClass: entry.lexicalClass, ...entry.lsc,
        speechAliases: [entry.gloss, ...entry.spanish.lemmas, ...entry.spanish.synonyms,
          ...entry.spanish.forms.map(form => form.text)],
      }));
    installed.push(recipe.releaseMetadata);
    for (const [id, sequence] of Object.entries(expected)) {
      const phrase = phrases.entries.find((entry: {id: string}) => entry.id === id);
      expect(phrase.glossSequence).toEqual(sequence);
      expect(resolveInstalledSignPlan(phrase.spanish, installed).tokens.map(token => token.gloss))
        .toEqual(sequence);
    }
    const aprender = catalog.entries.find((entry: LinguisticEntry) => entry.id === 'aprender');
    expect(aprender.motion.published).toBe(true);
    expect(selectPublishedLscEntries([aprender], ['APRENDER'])).toEqual([aprender]);
  });

  it('promotes the owner-approved frames and profile without changing the reviewed beak', () => {
    const approved = JSON.parse(fs.readFileSync(path.resolve(directory, '../../aprender.motion.json'), 'utf8'));
    const manifest = JSON.parse(fs.readFileSync(path.resolve(directory, '../../published_signs.json'), 'utf8'));
    const entry = catalog.entries.find((candidate: LinguisticEntry) => candidate.id === 'aprender');

    expect(manifest.publishedGlosses).toContain('APRENDER');
    expect(approved.publicationReview.status).toBe('approved');
    expect(approved.publicationReview.approvedBy).toBe('project_owner');
    expect(approved.frames).toEqual(motion.frames);
    expect(approved.avatarProfile).toEqual(motion.avatarProfile);
    expect(parseJsonMotionDocument(approved).frames).toHaveLength(43);
    expect(entry.review.status).toBe('approved');
    expect(entry.review.ownerApproval.approvedAt).toBe(approved.publicationReview.approvedAt);
    const aliases = [entry.gloss, ...entry.spanish.lemmas, ...entry.spanish.synonyms,
      ...entry.spanish.forms.map((form: {text: string}) => form.text)];
    expect(aliases).toEqual(expect.arrayContaining(recipe.releaseMetadata.speechAliases));
  });
});
