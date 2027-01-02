import { mountWidget } from "./index";
import { beginReview, endReview } from "./send/sign-in";
import { makeHost } from "./isolation/host";

const hub = window.__pinpoint;
if (hub && !window.__pinpointWidget) {
  beginReview(window, hub).then(() => mountWidget(window), () => {
    hub.launcher.hide();
    const host = makeHost(document);
    const notice = document.createElement("button");
    notice.className = "folded button main";
    notice.textContent = "Review couldn’t start. Return to Pinpoint and press Start Review again. Dismiss and reload";
    notice.onclick = () => endReview(window, hub.project);
    host.mount.append(notice);
  });
}
