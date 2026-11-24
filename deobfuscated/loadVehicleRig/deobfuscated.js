import { g as l } from "./index-BF0aHqAk.js";
async function g(i, r) {
  const s = (await l(i).loadAsync(r)).scene;
  let t = null;
  s.traverse(e => {
    var o;
    if (!t && ((o = e.userData) == null ? undefined : o.rig) === "vehicle") {
      t = e;
    }
  });
  if (!t) {
    throw new Error(`${r}: missing vehicle rig metadata (run tools/assets/build-car.mjs)`);
  }
  const a = t.userData;
  const c = t.getObjectByName("Body");
  const n = {};
  for (const e of a.wheels) {
    const o = t.getObjectByName(e.node);
    if (!o) {
      throw new Error(`${r}: wheel pivot ${e.node} not found`);
    }
    o.rotation.order = "YZX";
    o.rotation.z = e.camber ?? 0;
    n[e.id] = o;
  }
  s.traverse(e => {
    if (e.isMesh) {
      e.castShadow = true;
      e.receiveShadow = true;
    }
  });
  return {
    root: s,
    rigNode: t,
    body: c,
    wheels: n,
    rig: a
  };
}
export { g as loadVehicleRig };