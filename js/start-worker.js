// Runs the slow parts off the main thread so the knobs stay responsive.
import "./taxes.js?v=14";
import "./state-retire.js?v=1";
import { savePlan, project, planCheck } from "./retirement-model.js?v=27";

self.onmessage = (event) => {
  const { kind, input } = event.data;
  try {
    self.postMessage(kind === "paths" ? { input, paths: project(input), check: planCheck(input) } : { input, ...savePlan(input) });
  } catch (err) {
    self.postMessage({ input, error: String(err && err.message ? err.message : err) });
  }
};
