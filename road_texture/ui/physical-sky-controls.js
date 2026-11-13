// Rotate the existing physical sky instead of recalculating its atmosphere.
export function physicalSkyPose(time, sky) {
 const rotation = Number(sky.rotation) || 0;
 const gain = 2 ** (Number(sky.strength) || 0);
 return {rotation: rotation * Math.PI / 180, gain, azimuth: time.azim - rotation};
}
