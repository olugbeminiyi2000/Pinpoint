// Pinpoint's loader (design.md 5), started here because Next runs this file before the app's own
// code: the request, error and step recording then sees everything the app does. For anyone who
// has not turned Pinpoint on (?pp=1) it checks two things and stops.
import { startPinpoint } from "@pinpointjs/loader";

startPinpoint({
  project: "sample",
  server: process.env.NEXT_PUBLIC_PINPOINT_SERVER ?? "http://localhost:3475",
  // Written by withPinpoint into review builds only; undefined in an ordinary build.
  build: process.env.PINPOINT_BUILD_INFO,
});
