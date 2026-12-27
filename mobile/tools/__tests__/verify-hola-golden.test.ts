import fs from 'fs';
import path from 'path';
import {parseJsonMotionDocument} from '../../src/services/JsonMotionLoader';

const {
  HOLA_GOLDEN,
  verifyHolaGolden,
  verifyHolaGoldenBytes,
} = require('../verify-hola-golden');

const assetPath = path.join(__dirname, '..', '..', 'assets', 'motions', 'hola.motion.json');

describe('verify-hola-golden', () => {
  it('keeps HOLA bytes and playback contract stable', () => {
    const report = verifyHolaGolden(assetPath);

    expect(report).toEqual({
      asset: assetPath,
      byteLength: HOLA_GOLDEN.byteLength,
      sha256: HOLA_GOLDEN.sha256,
      fps: 30,
      frameCount: 20,
      layout: 'pose33_left21_right21_face468',
      activeHand: 'right',
      contact: {
        anchor: 'temple',
        startFrame: 0,
        endFrame: 2,
        palm: 'camera',
      },
      handShapes: {right: 'captured', left: 'open-palm'},
    });
  });

  it('starts from frame 17, ends on the approved frame and keeps the left hand pointed down', () => {
    const motion = parseJsonMotionDocument(JSON.parse(fs.readFileSync(assetPath, 'utf8')));
    const {frames, avatarProfile} = motion;
    expect(avatarProfile).toMatchObject({
      rigArmDepthSpace: 'shoulder-relative',
      rigContactUseAvatarAnchor: true,
      rigContactLandmark: 8,
      rigContactSnap: 1,
      activeHand: 'right',
      rigRightHandShape: 'captured',
      rigLeftHandShape: 'open-palm',
      rigRightPalmAxialRollDegrees: 0,
      contactStartFrame: 0,
      contactEndFrame: 2,
    });
    expect(frames).toHaveLength(20);
    expect(avatarProfile.rigHandKeyframes[avatarProfile.rigHandKeyframes.length - 1].frame).toBe(19);
    const leftWrist = frames[0].bodyHands[15];
    expect(frames[0].bodyHands[13]).toEqual([0.73, 0.91, -0.03]);
    expect(leftWrist).toEqual([0.75, 1.14, -0.03]);
    expect([41, 45, 49, 53].every(index => frames[0].bodyHands[index][1] > leftWrist[1])).toBe(true);
    expect(frames[frames.length - 1].bodyHands[16]).toEqual([0.205, 0.52, -0.26]);
    expect(frames.every(frame => frame.face.flat().every(value => value === 0))).toBe(true);
  });

  it('fails when a byte changes even if the JSON contract remains valid', () => {
    const bytes = Buffer.from(fs.readFileSync(assetPath));
    bytes[bytes.length - 2] = bytes[bytes.length - 2] === 0x20 ? 0x21 : 0x20;

    expect(() => verifyHolaGoldenBytes(bytes, 'mutated-hola.motion.json'))
      .toThrow('sha256');
  });
});
