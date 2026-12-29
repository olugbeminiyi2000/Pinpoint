import { runBuild } from "./run-build";

// The pinpoint-build command line (run-build.ts says what it does).
runBuild(process.argv.slice(2)).then(
  ({ exitCode, join }) => {
    if (join) {
      console.log(`Pinpoint: stamped ${join.ids} tags in ${join.files} files; all ${join.idsInBuild} ids in the built app found. Manifest: .pinpoint/build/manifest.json`);
      if (join.noRoot.length > 0) {
        console.log(`Pinpoint: ${join.noRoot.length === 1 ? "1 server component returns" : `${join.noRoot.length} server components return`} no tag, so where ${join.noRoot.length === 1 ? "it is" : "they are"} used is not passed on:`);
        for (const { file, component } of join.noRoot) console.log(`  ${component} in ${file}`);
      }
    }
    process.exitCode = exitCode;
  },
  (err: Error) => {
    console.error(err.message);
    process.exitCode = 1;
  },
);
