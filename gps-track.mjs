// GPS tracker: turns raw phone fixes into distance you actually ran.
//
// Why: summing straight lines between raw fixes adds the GPS wobble to your distance
// (+10–40 % among buildings and trees), and throwing away "inaccurate" fixes makes the
// runner on screen stop and jump. This tracker
//  1. smooths positions with a small Kalman filter (constant-velocity model, weighted by each fix's accuracy),
//  2. prefers the phone's own speed reading (Doppler, very steady on iPhone) to measure distance,
//  3. bridges short signal gaps (screen off, tunnels) with the straight line when the speed is plausible.
import { haversine } from './core.mjs';

const M_PER_DEG = 111320;
const MAX_SPEED = 12;        // m/s, faster than any runner: such fixes are jumps
const BRIDGE_MAX_SPEED = 7;  // m/s, a gap is filled only if this speed or slower explains it

function axis() { return { x: 0, v: 0, p00: 1e4, p01: 0, p11: 25 }; }
function predict(a, dt, q) {
  a.x += a.v * dt;
  const p00 = a.p00 + dt * (2 * a.p01 + dt * a.p11) + q * dt ** 4 / 4;
  const p01 = a.p01 + dt * a.p11 + q * dt ** 3 / 2;
  a.p00 = p00; a.p01 = p01; a.p11 += q * dt * dt;
}
function update(a, z, r) {
  const s = a.p00 + r, k0 = a.p00 / s, k1 = a.p01 / s, y = z - a.x;
  a.x += k0 * y; a.v += k1 * y;
  const p00 = (1 - k0) * a.p00, p01 = (1 - k0) * a.p01, p11 = a.p11 - k1 * a.p01;
  a.p00 = p00; a.p01 = p01; a.p11 = p11;
}

export function createTracker({ maxAccuracy = 65, q = 0.1, chord = 16 } = {}) {
  let origin = null, ax = null, ay = null, last = null, lastSpeed = null, rejects = 0, anchor = null;
  const toXY = p => [(p.lon - origin.lon) * M_PER_DEG * Math.cos(origin.lat * Math.PI / 180), (p.lat - origin.lat) * M_PER_DEG];
  const toLL = (x, y) => ({ lat: origin.lat + y / M_PER_DEG, lon: origin.lon + x / (M_PER_DEG * Math.cos(origin.lat * Math.PI / 180)) });
  const reset = p => { origin = { lat: p.lat, lon: p.lon }; ax = axis(); ay = axis(); const r = p.accuracy ** 2; ax.p00 = ay.p00 = r; ax.x = ay.x = 0; last = { ...p, x: 0, y: 0, rx: 0, ry: 0 }; rejects = 0; anchor = { x: 0, y: 0 }; };
  const validSpeed = p => Number.isFinite(p.speed) && p.speed >= 0 && p.speed < MAX_SPEED ? p.speed : null;

  return {
    // p: { lat, lon, accuracy, t (ms), speed? (m/s) }
    add(p) {
      if (![p.lat, p.lon, p.t, p.accuracy].every(Number.isFinite) || Math.abs(p.lat) > 90 || Math.abs(p.lon) > 180) return { ok: false, reason: '位置を確認中' };
      if (p.accuracy > maxAccuracy) return { ok: false, weak: true, reason: 'GPSの電波が弱い場所です' };
      const speed = validSpeed(p);
      if (!last) { reset(p); lastSpeed = speed; return { ok: true, meters: 0, first: true, speed: speed ?? 0, lat: p.lat, lon: p.lon }; }
      const dt = (p.t - last.t) / 1000;
      if (dt <= 0) return { ok: false, reason: '古いGPSデータです' };
      // A long gap (screen off, tunnel): fill it with the straight line if a running speed explains it.
      if (dt > 20) {
        const straight = haversine(last, p), ok = straight / dt <= BRIDGE_MAX_SPEED;
        const from = { lat: last.lat, lon: last.lon }; reset(p); lastSpeed = speed;
        return { ok: true, meters: ok ? straight : 0, gap: true, bridged: ok, from, speed: speed ?? (ok ? straight / dt : 0), lat: p.lat, lon: p.lon };
      }
      predict(ax, dt, q); predict(ay, dt, q);
      const [zx, zy] = toXY(p), rawJump = Math.hypot(zx - last.rx, zy - last.ry) / dt;
      if (rawJump > MAX_SPEED && Math.hypot(zx - ax.x, zy - ay.x) > 3 * Math.sqrt(ax.p00 + p.accuracy ** 2)) {
        // A jump. After three in a row the phone is probably right and we were wrong: start again from here.
        if (++rejects < 3) { ax.x -= ax.v * dt; ay.x -= ay.v * dt; return { ok: false, reason: 'GPSの飛びを除外しました' }; }
        const from = { lat: last.lat, lon: last.lon }; reset(p); return { ok: true, meters: 0, gap: true, from, speed: speed ?? 0, lat: p.lat, lon: p.lon };
      }
      rejects = 0;
      const r = Math.max(9, p.accuracy ** 2);
      update(ax, zx, r); update(ay, zy, r);
      const filtered = Math.hypot(ax.x - last.x, ay.x - last.y), fSpeed = Math.hypot(ax.v, ay.v);
      // Distance: the phone's own speed when it has one, otherwise the smoothed track.
      let meters;
      if (speed !== null && lastSpeed !== null && dt <= 5) { meters = (speed + lastSpeed) / 2 * dt; anchor = { x: ax.x, y: ay.x }; }
      else {
        // Without a speed reading, count the smoothed track in chords of about `chord` metres,
        // which keeps the left-right wobble of GPS out of the distance.
        const d = Math.hypot(ax.x - anchor.x, ay.x - anchor.y);
        meters = d >= Math.max(chord, Math.min(25, p.accuracy * .6)) ? d : 0;
        if (meters) anchor = { x: ax.x, y: ay.x };
      }
      if (speed !== null && speed < 0.3 && (lastSpeed ?? 0) < 0.3) meters = 0;
      lastSpeed = speed;
      const ll = toLL(ax.x, ay.x);
      last = { ...p, ...ll, x: ax.x, y: ay.x, rx: zx, ry: zy };
      // pending: distance already run but not yet counted (fallback mode), so the runner on screen can show it.
      const pending = Math.hypot(ax.x - anchor.x, ay.x - anchor.y);
      return { ok: true, meters, pending, speed: speed ?? fSpeed, lat: ll.lat, lon: ll.lon };
    },
    get lastFix() { return last; },
  };
}
