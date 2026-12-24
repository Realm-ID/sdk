// Two providers' Firebase configs in one page: each sign-in must run in its own project.
import { test } from "node:test";
import assert from "node:assert/strict";
import { register } from "node:module";

import { signInWithFirebase } from "./firebase-driver.js";

interface FakeApp { name: string; options: { projectId: string } }
const apps: FakeApp[] = [];
(globalThis as Record<string, unknown>).__fakeFirebaseApps = apps;

// `firebase` is an optional peer and is not installed: resolve its two modules to fakes.
const APP = `const apps = globalThis.__fakeFirebaseApps;
export const getApps = () => apps;
export const initializeApp = (options, name) => {
  if (apps.some((a) => a.name === name)) throw new Error("duplicate-app " + name);
  const app = { name, options }; apps.push(app); return app;
};`;
const AUTH = `export const getAuth = (app) => app;
export class GoogleAuthProvider {}
export const signInWithPopup = async (app) => ({ user: { getIdToken: async () => "token-of-" + app.options.projectId } });`;
const HOOKS = `export async function resolve(specifier, context, next) {
  const fakes = ${JSON.stringify({ "firebase/app": APP, "firebase/auth": AUTH })};
  if (specifier in fakes) return { url: "data:text/javascript," + encodeURIComponent(fakes[specifier]), shortCircuit: true };
  return next(specifier, context);
}`;
register("data:text/javascript," + encodeURIComponent(HOOKS));

test("each project gets its own app; one project is initialized once", async () => {
  const a = { apiKey: "ka", projectId: "proj-a", appId: "1" };
  const b = { apiKey: "kb", projectId: "proj-b", appId: "2" };
  assert.equal(await signInWithFirebase(a), "token-of-proj-a");
  assert.equal(await signInWithFirebase(b), "token-of-proj-b");
  assert.equal(await signInWithFirebase(a), "token-of-proj-a");
  assert.equal(apps.length, 2);
  // A corrected authDomain for the same project is another app, not the cached one.
  await signInWithFirebase({ ...a, authDomain: "auth.globex.example" });
  assert.equal(apps.length, 3);
});
