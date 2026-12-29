#!/usr/bin/env node
// The pinpoint-build command. A plain file that is always there, so npm can link the command
// on install even before dist/ is built; the command itself is bundled in dist/build.cjs.
require("../dist/build.cjs");
