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

// Build adducted bent-'5' right hand: 4 fingers straight & together, bent ~85 deg at MCP, thumb extended.
function buildBentFiveHand(wrist, direction, acrossDirection) {
  const forward = normalize(direction);
  const dot = acrossDirection.reduce((sum, value, axis) => sum + value * forward[axis], 0);
  const across = normalize(acrossDirection.map((value, axis) => value - dot * forward[axis]));
  const palmNormal = normalize(cross(across, forward));
  const mcpBendRadians = (85 * Math.PI) / 180;
  const cos = Math.cos(mcpBendRadians);
  const sin = Math.sin(mcpBendRadians);
  const fingerDir = normalize(forward.map((value, axis) => value * cos + palmNormal[axis] * sin));

  const point = (u, v, n = 0) => wrist.map((value, axis) =>
    round(value + across[axis] * u + forward[axis] * v + palmNormal[axis] * n));

  // Thumb extended upward/outward along +across and +forward
  const points = [
    [...wrist],
    point(0.025, 0.02),
    point(0.048, 0.048),
    point(0.068, 0.078),
    point(0.084, 0.106),
  ];

  // 4 fingers adducted (together), bent ~85 deg at MCP, straight along PIP/DIP
  [0.028, 0.009, -0.009, -0.028].forEach((u, fingerIndex) => {
    const mcp = point(u, 0.085, 0);
    const fingerLen = [0.082, 0.094, 0.085, 0.068][fingerIndex];
    points.push(mcp);
    [0.42, 0.74, 1].forEach(t => {
      points.push(mcp.map((value, axis) => round(value + fingerDir[axis] * fingerLen * t)));
    });
  });

  return points;
}

function buildFrames(recipe) {
  const frames = buildHermiteFrames(recipe);
  const keys = recipe.keyframes;
  const totalFrames = frames.length - 1;

  for (let index = 0; index <= totalFrames; index += 1) {
    const frame = frames[index];
    const wrist = frame.bodyHands[54];
    const middleMcp = frame.bodyHands[63];
    const indexMcp = frame.bodyHands[59];
    const pinkyMcp = frame.bodyHands[71];
    const direction = middleMcp.map((value, axis) => value - wrist[axis]);
    const across = indexMcp.map((value, axis) => value - pinkyMcp[axis]);

    const handPoints = buildBentFiveHand(wrist, direction, across);
    handPoints.forEach((point, landmarkIndex) => {
      frame.bodyHands[54 + landmarkIndex] = point;
    });

    const leftWrist = keys[0].leftWrist;
    frame.bodyHands[15] = [...leftWrist];
  }

  return frames;
}

function buildHandPose(fingerCurls) {
  return {
    fist: 0,
    fingerJoints: {
      thumb: [0, 0, 0],
      index: fingerCurls,
      middle: fingerCurls,
      ring: fingerCurls,
      pinky: fingerCurls,
    },
  };
}

function buildMotion(recipe) {
  const frames = buildFrames(recipe);
  return {
    version: 2,
    fps: recipe.fps,
    layout: 'pose33_left21_right21_face468',
    reference: recipe.reference,
    description: recipe.description,
    publicationReview: {
      status: 'draft',
      scope: 'INSOR printed page 5 (PDF page 57), ADULTO + owner 2026-12-25 reference stills; awaiting owner visual review.',
    },
    authoring: {
      source: 'procedural-keyframes',
      recipe: 'adulto.authoring.json',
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
      forceTwoHands: false,
      rigArmDepthSpace: 'shoulder-relative',
      rigRightHandShape: 'captured',
      rigLeftHandShape: 'captured',
      rigRightPalmScaleMin: 0.9,
      rigRightPalmScaleMax: 0.9,
      rigLeftPalmScaleMin: 0.9,
      rigLeftPalmScaleMax: 0.9,
      contactAnchor: 'cheek',
      contactStartFrame: 0,
      contactEndFrame: 5,
      rigContactLandmark: 6,
      rigContactUseAvatarAnchor: true,
      rigContactSnap: 0.85,
      rigContactFadeFrames: 4,
      rigHandKeyframes: recipe.handKeyframes.map(({
        frame,
        transitionFrames,
        smile,
        mouthOpening,
        mouthPucker,
        eyeWidening,
        browRaise,
        fingerCurls,
      }) => ({
        frame,
        transitionFrames,
        smile,
        mouthOpening,
        mouthPucker,
        eyeWidening,
        browRaise,
        right: buildHandPose(fingerCurls),
        left: {
          fist: 0,
          fingerJoints: {
            thumb: [0.1, 0.2, 0.2],
            index: [0.15, 0.2, 0.15],
            middle: [0.2, 0.26, 0.2],
            ring: [0.24, 0.3, 0.24],
            pinky: [0.28, 0.34, 0.28],
          },
        },
      })),
    },
    frames,
  };
}

if (require.main === module) {
  const recipe = JSON.parse(fs.readFileSync(path.join(directory, 'adulto.authoring.json'), 'utf8'));
  const motion = buildMotion(recipe);
  fs.writeFileSync(path.join(directory, 'adulto.motion.json'), `${JSON.stringify(motion)}\n`);
  console.log(`ADULTO: ${motion.frames.length} authored frames; local draft.`);
}

module.exports = {buildMotion, buildFrames, buildBentFiveHand};
