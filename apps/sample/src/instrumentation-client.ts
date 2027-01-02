import { startPinpoint } from "@pinpointjs/loader";

startPinpoint({
  project: "sample",
  server: process.env.NEXT_PUBLIC_PINPOINT_SERVER ?? "http://localhost:3475",
  build: process.env.PINPOINT_BUILD_INFO,
});
