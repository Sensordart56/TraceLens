import { resolve } from "node:path";
import { createApp } from "./app.js";
import { AnalysisCoordinator, ClipVisualClassifier } from "./ai.js";
import { TraceLensStore } from "./store.js";

const host = "127.0.0.1";
const port = Number(process.env.TRACELENS_PORT ?? 4318);
const defaultDataDirectory = resolve(import.meta.dirname, "../../../.trace-lens");
const dataDirectory = resolve(process.env.TRACELENS_DATA_DIR ?? defaultDataDirectory);
const store = new TraceLensStore(resolve(dataDirectory, "tracelens.sqlite"));
const classifier = new ClipVisualClassifier(resolve(dataDirectory, "models"));
const analysis = new AnalysisCoordinator(store, classifier);
analysis.recover();
const app = createApp(store, analysis);

const server = app.listen(port, host, () => {
  console.log(`TraceLens API listening at http://${host}:${port}`);
});

function shutdown() {
  server.close(() => {
    store.close();
    process.exit(0);
  });
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
