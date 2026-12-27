'use strict';

const fs = require('node:fs');
const path = require('node:path');
const THREE = require('three');
const {buildFrames} = require('./generate-mama-motion-draft.cjs');
const {buildHandLandmarks} = require('./generate-enero-motion-draft.cjs');

const directory = path.resolve(__dirname, '../assets/motions/drafts/conversation');
const readJson = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const round = value => Math.round(value * 100000) / 100000;
const mirror = ([x, y, z]) => [round(1 - x), y, z];

function sampleScalarKeyframes(keys, ms, field) {
  let segment = keys.findIndex(key => key.ms >= ms);
  if (segment < 0) segment = keys.length - 1;
  const a = keys[Math.max(0, segment - 1)];
  const b = keys[segment];
  if (a.ms === b.ms) return a[field] ?? 0;
  const t = Math.max(0, Math.min(1, (ms - a.ms) / (b.ms - a.ms)));
  const s = t * t * (3 - 2 * t);
  return (a[field] ?? 0) + ((b[field] ?? 0) - (a[field] ?? 0)) * s;
}

function rotateBodyHandOffset(offset, tiltZDegrees, palmYawDegrees) {
  // Hand offsets are in normalized body coords: +x right (toward midline), -y up, -z forward.
  // Convert to Y-up, +Z-forward, rotate by tiltZ (inward /\) and palmYaw, then convert back.
  const vec = new THREE.Vector3(offset[0], -offset[1], -offset[2]);
  const tiltQ = new THREE.Quaternion().setFromAxisAngle(
    new THREE.Vector3(0, 0, 1),
    -THREE.MathUtils.degToRad(tiltZDegrees),
  );
  const yawQ = new THREE.Quaternion().setFromAxisAngle(
    new THREE.Vector3(0, 1, 0),
    THREE.MathUtils.degToRad(palmYawDegrees),
  );
  vec.applyQuaternion(tiltQ.multiply(yawQ));
  return [vec.x, -vec.y, -vec.z];
}

function buildMotion(recipe) {
  const keyframes = recipe.keyframes.map(key => ({
    ...key,
    leftWrist: mirror(key.rightWrist),
    leftElbow: mirror(key.rightElbow),
    leftDirection: [-key.rightDirection[0], ...key.rightDirection.slice(1)],
    leftAcross: key.rightAcross,
  }));
  const frames = buildFrames({...recipe, keyframes});
  const rightOffsets = buildHandLandmarks(recipe.handPose);

  frames.forEach((frame, index) => {
    const ms = (index * 1000) / recipe.fps;
    const tiltZ = sampleScalarKeyframes(recipe.keyframes, ms, 'tiltZDegrees');
    const palmYaw = sampleScalarKeyframes(recipe.keyframes, ms, 'palmYawDegrees');
    const rightWrist = frame.bodyHands[16];
    const leftWrist = frame.bodyHands[15];
    rightOffsets.forEach((offset, landmarkIndex) => {
      const rotated = rotateBodyHandOffset(offset, tiltZ, palmYaw);
      frame.bodyHands[54 + landmarkIndex] = rightWrist.map((value, axis) =>
        round(value + rotated[axis]));
      const leftOffset = [-rotated[0], rotated[1], rotated[2]];
      frame.bodyHands[33 + landmarkIndex] = leftWrist.map((value, axis) =>
        round(value + leftOffset[axis]));
    });
  });

  return {
    version: 2,
    fps: recipe.fps,
    layout: 'pose33_left21_right21_face468',
    reference: recipe.reference,
    description: recipe.description,
    publicationReview: {
      status: 'draft',
      scope: 'INSOR printed page 392 (PDF page 444), REUNIÓN; awaiting owner visual review and Deaf-led regional review.',
    },
    authoring: {
      source: 'procedural-keyframes',
      recipe: 'reunion.authoring.json',
      referenceCitation: recipe.referenceCitation,
      referenceSection: recipe.referenceSection,
      referencePage: recipe.referencePage,
      referencePdfPage: recipe.referencePdfPage,
      referenceUrl: recipe.referenceUrl,
      speechAliases: recipe.releaseMetadata.speechAliases,
      strokes: [{fromMs: 250, toMs: 1400}],
    },
    avatarProfile: {
      activeHand: 'right',
      forceTwoHands: true,
      rigArmDepthSpace: 'shoulder-relative',
      rigRightHandShape: 'captured',
      rigLeftHandShape: 'captured',
      rigRightForearmFollowUpperArmRoll: true,
      rigLeftForearmFollowUpperArmRoll: true,
      rigForearmRollBeforeHand: true,
      rigRightPalmScaleMin: recipe.handPose.palmScale,
      rigRightPalmScaleMax: recipe.handPose.palmScale,
      rigLeftPalmScaleMin: recipe.handPose.palmScale,
      rigLeftPalmScaleMax: recipe.handPose.palmScale,
      contactAnchor: 'none',
      rigHandKeyframes: recipe.forearmKeyframes.map(({frame, transitionFrames, rightRollDegrees, wristPitch}) => ({
        frame,
        transitionFrames,
        left: {
          fist: 0,
          wristPitch: wristPitch ?? 0,
          forearmAxialRollDegrees: rightRollDegrees === 0 ? 0 : -rightRollDegrees,
        },
        right: {
          fist: 0,
          wristPitch: wristPitch ?? 0,
          forearmAxialRollDegrees: rightRollDegrees,
        },
      })),
    },
    frames,
  };
}

if (require.main === module) {
  const recipe = readJson(path.join(directory, 'reunion.authoring.json'));
  const motion = buildMotion(recipe);
  fs.writeFileSync(path.join(directory, 'reunion.motion.json'), `${JSON.stringify(motion)}\n`);
  console.log(`REUNIÓN: ${motion.frames.length} authored frames; local draft.`);
}

module.exports = {buildMotion};
