// Babel plugin, withPinpoint for Next, manifest writer (design.md 4).
export { withPinpoint, type PinpointOptions } from "./next/with-pinpoint";
export { pinpointStampPlugin, type StampMode, type StampOptions } from "./stamp/plugin";
export { stampFile } from "./stamp/stamp-file";
export { elementId, fileCode, splitId } from "./ids/element-id";
export { makeFileCodeTable, type FileCodeTable } from "./ids/file-code-table";
export { joinBuild } from "./manifest/join";
export { join, prepare, runBuild } from "./build/run-build";
