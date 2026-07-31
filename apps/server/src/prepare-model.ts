import { resolve } from "node:path";
import { ClipVisualClassifier, MODEL_ID } from "./ai.js";

const defaultDataDirectory = resolve(import.meta.dirname, "../../../.trace-lens");
const dataDirectory = resolve(process.env.TRACELENS_DATA_DIR ?? defaultDataDirectory);
const classifier = new ClipVisualClassifier(resolve(dataDirectory, "models"), true);

console.log(`Preparing ${MODEL_ID} for local inference...`);
await classifier.initialize();
console.log(`Model ready in ${resolve(dataDirectory, "models")}`);
