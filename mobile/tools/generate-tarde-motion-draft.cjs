'use strict';

const fs = require('node:fs');
const path = require('node:path');
const {buildFrames: buildHermiteFrames} = require('./generate-querer-motion-draft.cjs');

const directory = path.resolve(__dirname, '../assets/motions/drafts/conversation');
const round = value => Math.round(value * 100000) / 100000;

function normalize(vector) {
  const length = Math.hypot(...vector);
  return length > 1e-8 ? vector.map(value => value / length) : [0, 1, 0];
}

function cross(a, b) {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

function distance(a, b) {
  return Math.hypot(...a.map((value, axis) => value - b[axis]));
}

function bendMiddleFingerInPalmPlane(bodyHands, handStart, side, angleRadians) {
  const wrist = bodyHands[handStart];
  const indexMcp = bodyHands[handStart + 5];
  const middleMcp = bodyHands[handStart + 9];
  const pinkyMcp = bodyHands[handStart + 17];
  const forward = normalize(middleMcp.map((value, axis) => value - wrist[axis]));
  const lateral = pinkyMcp.map((value, axis) => value - indexMcp[axis]);
  const palmNormal = normalize(side === 'right' ? cross(forward, lateral) : cross(lateral, forward));
  const cos = Math.cos(angleRadians);
  const sin = Math.sin(angleRadians);
  const direction = normalize(forward.map((value, axis) => value * cos + palmNormal[axis] * sin));

  for (let joint = 1; joint <= 3; joint += 1) {
    const landmark = handStart + 9 + joint;
    const length = distance(middleMcp, bodyHands[landmark]);
    bodyHands[landmark] = middleMcp.map((value, axis) => round(value + direction[axis] * length));
  }
}

function interpolateHeadRoll(recipe, ms) {
  const keys = recipe.keyframes;
  let segmentIndex = 0;
  for (let i = 0; i < keys.length - 1; i += 1) {
    if (ms >= keys[i].ms) segmentIndex = i;
  }
  const a = keys[segmentIndex];
  const b = keys[Math.min(keys.length - 1, segmentIndex + 1)];
  const dt = b.ms - a.ms;
  const s = dt <= 0 ? 0 : Math.min(1, Math.max(0, (ms - a.ms) / dt));
  const eased = s * s * (3 - 2 * s);
  const ra = a.headRoll || 0;
  const rb = b.headRoll || 0;
  return round(ra + (rb - ra) * eased);
}

function buildRelaxedLeftHand(wrist, direction, acrossDirection) {
  const forward = normalize(direction);
  const dot = acrossDirection.reduce((sum, value, axis) => sum + value * forward[axis], 0);
  const across = normalize(acrossDirection.map((value, axis) => value - dot * forward[axis]));
  const point = (u, v) => wrist.map((value, axis) => round(value + across[axis] * u + forward[axis] * v));

  // Thumb tucked naturally alongside the index side
  const points = [
    [...wrist],
    point(0.022, 0.018),
    point(0.036, 0.042),
    point(0.042, 0.068),
    point(0.044, 0.092),
  ];

  // 4 fingers together (adducted, not splayed) hanging downward
  [0.028, 0.009, -0.009, -0.028].forEach((u, idx) => {
    const length = [0.155, 0.17, 0.155, 0.13][idx];
    [0.2, 0.52, 0.8, 1].forEach(t => points.push(point(u, length * t)));
  });

  return points;
}

function buildFrames(recipe) {
  const frames = buildHermiteFrames(recipe);
  const bendRadians = ((recipe.middleBendDegrees || 82) * Math.PI) / 180;
  frames.forEach((frame, index) => {
    const ms = (index * 1000) / recipe.fps;
    frame.headOrientation.roll = interpolateHeadRoll(recipe, ms);
    const leftWrist = frame.bodyHands[33];
    const leftMiddleMcp = frame.bodyHands[42];
    const leftIndexMcp = frame.bodyHands[38];
    const leftPinkyMcp = frame.bodyHands[50];
    const leftDir = leftMiddleMcp.map((value, axis) => value - leftWrist[axis]);
    const leftAcross = leftPinkyMcp.map((value, axis) => value - leftIndexMcp[axis]);
    buildRelaxedLeftHand(leftWrist, leftDir, leftAcross).forEach((p, idx) => {
      frame.bodyHands[33 + idx] = p;
    });
    bendMiddleFingerInPalmPlane(frame.bodyHands, 54, 'right', bendRadians);
  });
  return frames;
}

function buildMotion(recipe) {
  const frames = buildFrames(recipe);
  const rightHand = {
    fist: 0,
    fingerFanAll: true,
    fingerSplayDegrees: 1,
  };
  const relaxedLeftHand = {
    fist: 0,
    fingerFanAll: false,
    fingerSplayDegrees: 0,
    fingerJoints: {
      thumb: [0.16, 0.18, 0.12],
      index: [0.24, 0.28, 0.2],
      middle: [0.26, 0.3, 0.22],
      ring: [0.28, 0.32, 0.24],
      pinky: [0.3, 0.34, 0.25],
    },
  };
  return {
    version: 2,
    fps: recipe.fps,
    layout: 'pose33_left21_right21_face468',
    reference: recipe.reference,
    description: recipe.description,
    publicationReview: {
      status: 'draft',
      scope: 'INSOR printed page 152 (PDF page 204), TARDE; awaiting owner visual and linguistic review.',
    },
    authoring: {
      source: 'procedural-keyframes',
      recipe: 'tarde.authoring.json',
      referenceCitation: recipe.referenceCitation,
      referenceSection: recipe.referenceSection,
      referencePage: recipe.referencePage,
      referencePdfPage: recipe.referencePdfPage,
      referenceUrl: recipe.referenceUrl,
      speechAliases: recipe.releaseMetadata.speechAliases,
      strokes: recipe.strokes,
    },
    avatarProfile: {
      activeHand: 'right',
      forceTwoHands: true,
      rigArmDepthSpace: 'shoulder-relative',
      rigRightHandShape: 'captured',
      rigLeftHandShape: 'captured',
      rigRightForearmFollowUpperArmRoll: true,
      rigLeftForearmFollowUpperArmRoll: true,
      rigRightPalmScaleMin: 0.92,
      rigRightPalmScaleMax: 0.92,
      rigLeftPalmScaleMin: 0.92,
      rigLeftPalmScaleMax: 0.92,
      rigLeftFingerFanAll: false,
      rigRightFingerFanAll: true,
      rigLeftFingerSplayDegrees: 0,
      rigRightFingerSplayDegrees: 1,
      contactAnchor: 'none',
      rigInterHandContact: {
        movingSide: 'R',
        movingLandmarks: [12],
        supportSide: 'L',
        supportLandmarks: [0],
        preserveCapturedOffset: false,
        snap: 1,
        startFrame: 0,
        endFrame: 8,
        fadeFrames: 4,
        maximumCorrection: 0.2,
      },
      rigHandKeyframes: recipe.handKeyframes.map(({
        frame,
        transitionFrames,
        smile,
        mouthOpening,
        mouthPucker,
        eyeWidening,
        browRaise,
      }) => ({
        frame,
        transitionFrames,
        smile,
        mouthOpening,
        mouthPucker,
        eyeWidening,
        browRaise,
        left: relaxedLeftHand,
        right: rightHand,
      })),
    },
    frames,
  };
}

if (require.main === module) {
  const recipe = JSON.parse(fs.readFileSync(path.join(directory, 'tarde.authoring.json'), 'utf8'));
  const motion = buildMotion(recipe);
  fs.writeFileSync(path.join(directory, 'tarde.motion.json'), `${JSON.stringify(motion)}\n`);
  console.log(`TARDE: ${motion.frames.length} authored frames; local draft.`);
}

module.exports = {buildMotion, buildFrames, bendMiddleFingerInPalmPlane};
