import { PinpointMark } from "../ui/mark";
import "./pinpoint-scene.css";

const BARS = [1, 2, 3, 4, 5, 6];

export function PinpointScene() {
  return (
    <div className="scene" aria-hidden="true">
      <div className="scene-window">
        <div className="scene-top">
          <i />
          <i />
          <i />
          <span className="scene-address" />
        </div>
        <div className="scene-menu">
          <span />
          <span />
          <span />
          <span />
        </div>
        <span className="scene-title" />
        <span className="scene-card" />
        {BARS.map((bar) => (
          <span key={bar} className={`scene-bar scene-bar-${bar}`} />
        ))}
        <span className="scene-row" />
        <span className="scene-row scene-row-short" />
      </div>
      <span className="scene-outline">
        <span className="scene-label">Sales chart</span>
      </span>
      <span className="scene-pin">12</span>
      <span className="scene-ripple" />
      <span className="scene-pointer">
        <PinpointMark size={26} />
      </span>
      <div className="scene-comment">
        <span className="scene-avatar">AL</span>
        <span className="scene-words">
          <b>Ada</b>
          <span>Make this bar our blue.</span>
        </span>
      </div>
    </div>
  );
}
