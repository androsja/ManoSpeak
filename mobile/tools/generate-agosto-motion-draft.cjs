'use strict';

const fs = require('node:fs');
const path = require('node:path');
const {buildFrames: buildBodyFrames} = require('./generate-mama-motion-draft.cjs');
const {buildHandLandmarks} = require('./generate-enero-motion-draft.cjs');

const directory = path.resolve(__dirname, '../assets/motions/drafts/family');
const readJson = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const round = value => Math.round(value * 100000) / 100000;

function smoothStep(t) {
  const s = Math.min(1, Math.max(0, t));
  return s * s * (3 - 2 * s);
}

function interpolateScalar(keys, field, ms) {
  let segmentIndex = 0;
  for (let i = 0; i < keys.length - 1; i++) {
    if (ms >= keys[i].ms) segmentIndex = i;
  }
  const a = keys[segmentIndex];
  const b = keys[Math.min(keys.length - 1, segmentIndex + 1)];
  const dt = b.ms - a.ms;
  const va = a[field] ?? 0;
  const vb = b[field] ?? 0;
  if (dt <= 0) return va;
  return round(va + (vb - va) * smoothStep((ms - a.ms) / dt));
}

function rotateOffsetsToOrientation(offsets, direction, acrossSeed) {
  const norm = vector => {
    const length = Math.hypot(...vector);
    return length > 1e-8 ? vector.map(value => value / length) : [0, -1, 0];
  };
  const cross = (a, b) => [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
  // Canonical hand basis produced by buildHandLandmarks:
  // ox = lateral (index - pinky), oy = -forward (wrist -> fingers), oz = -normal (forward x lateral).
  const yAxis = norm(direction);
  const dot = acrossSeed.reduce((sum, value, axis) => sum + value * yAxis[axis], 0);
  const xAxis = norm(acrossSeed.map((value, axis) => value - dot * yAxis[axis]));
  const zAxis = norm(cross(yAxis, xAxis));
  return offsets.map(([ox, oy, oz]) => [
    xAxis[0] * ox + yAxis[0] * (-oy) + zAxis[0] * oz,
    xAxis[1] * ox + yAxis[1] * (-oy) + zAxis[1] * oz,
    xAxis[2] * ox + yAxis[2] * (-oy) + zAxis[2] * oz,
  ]);
}

const FACIAL_FIELDS = ['browRaise', 'eyeWidening', 'mouthPucker', 'mouthOpening'];

function facialValuesAt(keyframes, frame) {
  const nextIndex = keyframes.findIndex(key => key.frame > frame);
  const next = nextIndex < 0 ? keyframes[keyframes.length - 1] : keyframes[nextIndex];
  const previous = nextIndex < 0 ? next : keyframes[nextIndex - 1];
  const transitionStart = Math.max(previous.frame, next.frame - next.transitionFrames);
  const t = smoothStep((frame - transitionStart) / Math.max(1, next.frame - transitionStart));
  return Object.fromEntries(FACIAL_FIELDS.map(field => [
    field, round(previous[field] + (next[field] - previous[field]) * t),
  ]));
}

function trimFacialKeyframes(keyframes, startFrame, endFrame) {
  const inside = keyframes.filter(key => key.frame > startFrame && key.frame < endFrame);
  const end = keyframes.find(key => key.frame >= endFrame) ?? keyframes[keyframes.length - 1];
  const endTransitionStart = Math.max(
    inside.length ? inside[inside.length - 1].frame : startFrame,
    end.frame - end.transitionFrames,
  );
  return [
    {frame: 0, transitionFrames: 0, ...facialValuesAt(keyframes, startFrame)},
    ...inside.map(key => ({
      ...key,
      frame: key.frame - startFrame,
      transitionFrames: Math.min(key.transitionFrames, key.frame - startFrame),
    })),
    {
      frame: endFrame - startFrame,
      transitionFrames: Math.max(0, endFrame - endTransitionStart),
      ...facialValuesAt(keyframes, endFrame),
    },
  ];
}

function buildMotion(recipe) {
  const trimStartFrame = recipe.trimStartFrame ?? 0;
  const trimStartMs = (trimStartFrame * 1000) / recipe.fps;
  const frames = buildBodyFrames(recipe);
  const trimEndFrame = recipe.trimEndFrame ?? frames.length - 1;
  const handOffsets = buildHandLandmarks(recipe.handPose);
  const keys = recipe.keyframes;

  frames.forEach((frame, index) => {
    const ms = (index * 1000) / recipe.fps;
    const wrist = frame.bodyHands[16];
    const rightDirection = [0, 1, 2].map(axis => {
      let segmentIndex = 0;
      for (let i = 0; i < keys.length - 1; i++) {
        if (ms >= keys[i].ms) segmentIndex = i;
      }
      const a = keys[segmentIndex];
      const b = keys[Math.min(keys.length - 1, segmentIndex + 1)];
      const dt = b.ms - a.ms;
      if (dt <= 0) return a.rightDirection[axis];
      const t = smoothStep((ms - a.ms) / dt);
      return a.rightDirection[axis] + (b.rightDirection[axis] - a.rightDirection[axis]) * t;
    });
    const rightAcross = [0, 1, 2].map(axis => {
      let segmentIndex = 0;
      for (let i = 0; i < keys.length - 1; i++) {
        if (ms >= keys[i].ms) segmentIndex = i;
      }
      const a = keys[segmentIndex];
      const b = keys[Math.min(keys.length - 1, segmentIndex + 1)];
      const dt = b.ms - a.ms;
      if (dt <= 0) return a.rightAcross[axis];
      const t = smoothStep((ms - a.ms) / dt);
      return a.rightAcross[axis] + (b.rightAcross[axis] - a.rightAcross[axis]) * t;
    });
    const rotated = rotateOffsetsToOrientation(handOffsets, rightDirection, rightAcross);
    rotated.forEach((offset, pointIndex) => {
      frame.bodyHands[54 + pointIndex] = wrist.map((value, axis) =>
        round(value + offset[axis]));
    });
    frame.headOrientation = {
      yaw: interpolateScalar(keys, 'headYaw', ms),
      pitch: frame.headOrientation?.pitch ?? 0,
      roll: interpolateScalar(keys, 'headRoll', ms),
    };
  });

  return {
    version: 2,
    fps: recipe.fps,
    layout: 'pose33_left21_right21_face468',
    reference: recipe.reference,
    description: recipe.description,
    publicationReview: {
      status: 'draft',
      scope: 'Owner-recorded kite-flying AGOSTO video reference (2027-01-01); awaiting owner visual review and Deaf-led regional review.',
    },
    authoring: {
      source: 'procedural-keyframes',
      recipe: 'agosto.authoring.json',
      referenceCitation: recipe.referenceCitation,
      referenceSection: recipe.referenceSection,
      referencePage: recipe.referencePage,
      referencePdfPage: recipe.referencePdfPage,
      referenceUrl: recipe.referenceUrl,
      speechAliases: recipe.releaseMetadata.speechAliases,
      strokes: [{fromMs: 300 - trimStartMs, toMs: 2000 - trimStartMs}],
    },
    avatarProfile: {
      activeHand: 'right',
      forceTwoHands: false,
      rigArmDepthSpace: 'shoulder-relative',
      rigRightForearmFollowUpperArmRoll: true,
      rigRightHandShape: 'captured',
      rigLeftHandShape: 'captured',
      rigRightPalmScaleMin: 1,
      rigRightPalmScaleMax: 1,
      rigLeftPalmScaleMin: 0.9,
      rigLeftPalmScaleMax: 0.9,
      contactAnchor: 'none',
      rigHandKeyframes: trimFacialKeyframes(recipe.facialKeyframes, trimStartFrame, trimEndFrame).map(({
        frame,
        transitionFrames,
        browRaise,
        eyeWidening,
        mouthPucker,
        mouthOpening,
      }) => ({
        frame,
        transitionFrames,
        ...(browRaise !== undefined ? {browRaise} : {}),
        ...(eyeWidening !== undefined ? {eyeWidening} : {}),
        ...(mouthPucker !== undefined ? {mouthPucker} : {}),
        ...(mouthOpening !== undefined ? {mouthOpening} : {}),
      })),
    },
    frames: frames.slice(trimStartFrame, trimEndFrame + 1),
  };
}

if (require.main === module) {
  const recipe = readJson(path.join(directory, 'agosto.authoring.json'));
  const motion = buildMotion(recipe);
  fs.writeFileSync(path.join(directory, 'agosto.motion.json'), `${JSON.stringify(motion)}\n`);
  console.log(`AGOSTO: ${motion.frames.length} authored frames; local draft.`);
}

module.exports = {buildMotion};
