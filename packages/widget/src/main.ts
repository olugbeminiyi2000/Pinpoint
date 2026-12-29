// The bundle's starting point (bundle.mjs): the loader adds widget.js to the page once Pinpoint
// is awake, and it mounts at once. Tests import index.ts instead, which mounts nothing by itself.
import { mountWidget } from "./index";

mountWidget(window);
