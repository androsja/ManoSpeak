'use strict';

const fs = require('node:fs');
const path = require('node:path');

const directory = path.resolve(__dirname, '../assets/motions/drafts/courtesy');
const recipeName = 'por-favor.authoring.json';

function roundPoint(point) {
  return point.map(value => Math.round(value * 100000) / 100000);
}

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

function lerp3(a, b, t) {
  return roundPoint([
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
    a[2] + (b[2] - a[2]) * t,
  ]);
}

function smoothstep(t) {
  const clamped = Math.max(0, Math.min(1, t));
  return clamped * clamped * (3 - 2 * clamped);
}

/**
 * Builds an orthonormal basis (across = pinky->index radial axis,
 * forward = wrist->middleMCP, dorsal = cross(forward, across))
 * blended smoothly between the relaxed side-rest pose and the chest-fist pose.
 */
function handBasis(chestBlend, fistTiltRadians) {
  // Rest pose beside right hip: fingers point down (+Y), thumb forward (-Z), palm inward (+X).
  const restForward = normalize([0.04, 0.96, -0.27]);
  const restAcross = normalize([-0.14, 0.27, -0.95]);

  // Chest fist pose (INSOR p.491): fingers/knuckles upward-inward, palm toward chest (+Z), dorsal toward camera (-Z).
  const sinTilt = Math.sin(fistTiltRadians);
  const cosTilt = Math.cos(fistTiltRadians);
  const chestForward = [sinTilt, -cosTilt, 0];
  const chestAcross = [-cosTilt, -sinTilt, 0];

  // Add a slight forward arc during mid-transition so the fist lifts forward in front of the torso.
  const arcForward = Math.sin(Math.PI * chestBlend) * -0.55;
  const rawForward = [
    restForward[0] + (chestForward[0] - restForward[0]) * chestBlend,
    restForward[1] + (chestForward[1] - restForward[1]) * chestBlend,
    restForward[2] + (chestForward[2] - restForward[2]) * chestBlend + arcForward,
  ];
  const forward = normalize(rawForward);
  const rawAcross = [
    restAcross[0] + (chestAcross[0] - restAcross[0]) * chestBlend,
    restAcross[1] + (chestAcross[1] - restAcross[1]) * chestBlend,
    restAcross[2] + (chestAcross[2] - restAcross[2]) * chestBlend,
  ];
  const acrossDot = rawAcross[0] * forward[0] + rawAcross[1] * forward[1] + rawAcross[2] * forward[2];
  const across = normalize([
    rawAcross[0] - acrossDot * forward[0],
    rawAcross[1] - acrossDot * forward[1],
    rawAcross[2] - acrossDot * forward[2],
  ]);
  const dorsal = normalize(cross(forward, across));
  return {across, forward, dorsal};
}

/**
 * Returns 21 right-hand landmarks in a compact closed fist (constant bone lengths)
 * oriented using the local basis (across = radial, forward = distal, -dorsal = palm).
 */
function buildRightFistLandmarks(wrist, chestBlend, fistTiltRadians) {
  const {across, forward, dorsal} = handBasis(chestBlend, fistTiltRadians);
  const palm = [-dorsal[0], -dorsal[1], -dorsal[2]];
  const local = (u, v, p) => roundPoint([
    wrist[0] + across[0] * u + forward[0] * v + palm[0] * p,
    wrist[1] + across[1] * u + forward[1] * v + palm[1] * p,
    wrist[2] + across[2] * u + forward[2] * v + palm[2] * p,
  ]);

  // Anatomical right-hand fist coordinates in (u: radial + / ulnar -, v: distal +, p: palm +).
  const raw = [
    [0, 0, 0],
    // thumb CMC, MCP, IP, tip (folded cleanly across radial/palmar side)
    [0.026, 0.015, 0.004],
    [0.04, 0.029, 0.01],
    [0.028, 0.043, 0.016],
    [0.012, 0.048, 0.018],
    // index MCP, PIP, DIP, tip
    [0.036, 0.034, 0.001],
    [0.036, 0.056, 0.012],
    [0.035, 0.046, 0.024],
    [0.034, 0.032, 0.022],
    // middle MCP, PIP, DIP, tip
    [0.012, 0.038, 0.001],
    [0.012, 0.062, 0.012],
    [0.012, 0.05, 0.025],
    [0.012, 0.034, 0.023],
    // ring MCP, PIP, DIP, tip
    [-0.012, 0.035, 0.001],
    [-0.012, 0.057, 0.012],
    [-0.012, 0.046, 0.024],
    [-0.012, 0.032, 0.022],
    // pinky MCP, PIP, DIP, tip
    [-0.035, 0.03, 0.001],
    [-0.035, 0.048, 0.011],
    [-0.034, 0.039, 0.022],
    [-0.033, 0.027, 0.02],
  ];

  return raw.map(([u, v, p]) => local(u, v, p));
}

/**
 * Returns 21 relaxed left-hand landmarks hanging straight beside the left hip,
 * matching the resting posture used in ENERO so the inactive arm hangs naturally
 * at the side rather than triggering the elbow-bent rest-pose heuristic.
 */
function buildRelaxedLeftHand(leftWrist) {
  const relaxed = [roundPoint(leftWrist)];
  relaxed.push(
    roundPoint([leftWrist[0] + 0.018, leftWrist[1] + 0.012, leftWrist[2]]),
    roundPoint([leftWrist[0] + 0.032, leftWrist[1] + 0.026, leftWrist[2]]),
    roundPoint([leftWrist[0] + 0.043, leftWrist[1] + 0.042, leftWrist[2]]),
    roundPoint([leftWrist[0] + 0.05, leftWrist[1] + 0.058, leftWrist[2]]),
  );
  [-0.034, -0.012, 0.012, 0.034].forEach((offset, index) => {
    const length = [0.1, 0.12, 0.11, 0.09][index];
    relaxed.push(
      roundPoint([leftWrist[0] + offset, leftWrist[1] + 0.015, leftWrist[2]]),
      roundPoint([leftWrist[0] + offset, leftWrist[1] + length * 0.4, leftWrist[2]]),
      roundPoint([leftWrist[0] + offset, leftWrist[1] + length * 0.72, leftWrist[2]]),
      roundPoint([leftWrist[0] + offset, leftWrist[1] + length, leftWrist[2]]),
    );
  });
  return relaxed;
}

function buildFrames(recipe) {
  const {restPose, circleMotion} = recipe;
  const {
    centerX,
    centerY,
    centerZ,
    radiusX,
    radiusY,
    baseElbow,
    turns,
    restStartFrames,
    approachFrames,
    framesPerTurn,
    holdFrames,
    returnFrames,
    restEndFrames,
    fistTiltRadians,
  } = circleMotion;

  const circleFrames = turns * framesPerTurn;
  const circleStartIndex = restStartFrames + approachFrames;
  const circleEndIndex = circleStartIndex + circleFrames;
  const holdEndIndex = circleEndIndex + holdFrames;
  const returnEndIndex = holdEndIndex + returnFrames;
  const totalFrames = returnEndIndex + restEndFrames;

  // angle=0 sits at the bottom of the chest circle (0.50, centerY + radiusY),
  // matching the smooth upward entry from the right hip rest position.
  const circleStartWrist = roundPoint([centerX, centerY + radiusY, centerZ]);
  const circleStartElbow = roundPoint([
    baseElbow[0],
    baseElbow[1] + radiusY * 0.18,
    baseElbow[2],
  ]);

  const shoulders = [[0.71, 0.68, 0], [0.29, 0.68, 0]];
  const hips = [[0.59, 1.15, 0], [0.41, 1.15, 0]];
  const relaxedLeftHand = buildRelaxedLeftHand(restPose.leftWrist);
  const zeroFace = Array.from({length: 468}, () => [0, 0, 0]);
  const frames = [];

  for (let i = 0; i < totalFrames; i += 1) {
    let wrist;
    let elbow;
    let chestBlend;

    if (i < restStartFrames) {
      wrist = [...restPose.rightWrist];
      elbow = [...restPose.rightElbow];
      chestBlend = 0;
    } else if (i < circleStartIndex) {
      const t = smoothstep((i - restStartFrames) / approachFrames);
      wrist = lerp3(restPose.rightWrist, circleStartWrist, t);
      elbow = lerp3(restPose.rightElbow, circleStartElbow, t);
      chestBlend = t;
    } else if (i < circleEndIndex) {
      const circleFrame = i - circleStartIndex;
      const angle = (circleFrame / framesPerTurn) * 2 * Math.PI;
      const dx = radiusX * Math.sin(angle);
      const dy = radiusY * Math.cos(angle);
      wrist = roundPoint([centerX + dx, centerY + dy, centerZ]);
      elbow = roundPoint([
        baseElbow[0] + dx * 0.18,
        baseElbow[1] + dy * 0.18,
        baseElbow[2],
      ]);
      chestBlend = 1;
    } else if (i < holdEndIndex) {
      wrist = [...circleStartWrist];
      elbow = [...circleStartElbow];
      chestBlend = 1;
    } else if (i < returnEndIndex) {
      const t = smoothstep((i - holdEndIndex) / returnFrames);
      wrist = lerp3(circleStartWrist, restPose.rightWrist, t);
      elbow = lerp3(circleStartElbow, restPose.rightElbow, t);
      chestBlend = 1 - t;
    } else {
      wrist = [...restPose.rightWrist];
      elbow = [...restPose.rightElbow];
      chestBlend = 0;
    }

    const bodyHands = Array.from({length: 75}, () => [0, 0, 0]);
    bodyHands[11] = [...shoulders[0]];
    bodyHands[12] = [...shoulders[1]];
    bodyHands[13] = [...restPose.leftElbow];
    bodyHands[14] = roundPoint(elbow);
    bodyHands[15] = [...restPose.leftWrist];
    bodyHands[16] = roundPoint(wrist);
    bodyHands[23] = [...hips[0]];
    bodyHands[24] = [...hips[1]];

    // Left hand rests steadily beside the hip; right hand uses compact fist orientation.
    relaxedLeftHand.forEach((pt, idx) => {
      bodyHands[33 + idx] = pt;
    });
    buildRightFistLandmarks(roundPoint(wrist), chestBlend, fistTiltRadians)
      .forEach((pt, idx) => {
        bodyHands[54 + idx] = pt;
      });

    frames.push({
      bodyHands,
      face: zeroFace,
      headOrientation: {yaw: 0, pitch: 0, roll: 0},
    });
  }

  return frames;
}

function buildMotion(recipe) {
  const {circleMotion} = recipe;
  const circleStartFrame = circleMotion.restStartFrames + circleMotion.approachFrames;
  const circleEndFrame = circleStartFrame + circleMotion.turns * circleMotion.framesPerTurn;
  const holdEndFrame = circleEndFrame + circleMotion.holdFrames;
  const toMs = frame => Math.round((frame * 1000) / recipe.fps);
  const frames = buildFrames(recipe);

  return {
    version: 2,
    fps: recipe.fps,
    layout: 'pose33_left21_right21_face468',
    description: recipe.description,
    reference: recipe.reference,
    publicationReview: {
      status: 'draft',
      scope: 'INSOR Diccionario básico de la Lengua de Señas Colombiana, printed page 491 (PDF page 543); awaiting owner visual review.',
    },
    authoring: {
      source: 'procedural-keyframes',
      recipe: recipeName,
      referencePage: recipe.referencePage,
      referencePdfPage: recipe.referencePdfPage,
      referenceSection: recipe.referenceSection,
      referenceCitation: recipe.referenceCitation,
      referenceUrl: recipe.referenceUrl,
      speechAliases: recipe.speechAliases,
      strokes: [
        {
          fromMs: toMs(circleStartFrame),
          toMs: toMs(circleEndFrame),
        },
      ],
    },
    avatarProfile: {
      activeHand: 'right',
      forceTwoHands: false,
      rigArmDepthSpace: 'shoulder-relative',
      rigRightForearmFollowUpperArmRoll: true,
      contactAnchor: 'none',
      rigLeftHandShape: 'captured',
      rigRightHandShape: 'fist',
      rigRightPalmScaleMin: 1,
      rigRightPalmScaleMax: 1,
      rigHandKeyframes: [
        {frame: 0, transitionFrames: 1, smile: 0.08},
        {frame: circleStartFrame, transitionFrames: 8, smile: 0.2},
        {frame: holdEndFrame, transitionFrames: 4, smile: 0.2},
        {frame: frames.length - 1, transitionFrames: 10, smile: 0.08},
      ],
    },
    frames,
  };
}

if (require.main === module) {
  const recipe = JSON.parse(fs.readFileSync(path.join(directory, recipeName), 'utf8'));
  const motion = buildMotion(recipe);
  fs.writeFileSync(path.join(directory, 'por-favor.motion.json'), `${JSON.stringify(motion)}\n`);
  console.log(`POR FAVOR: ${motion.frames.length} authored frames; draft only.`);
}

module.exports = {buildMotion, buildFrames};
