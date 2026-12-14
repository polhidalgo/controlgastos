// Countermovement jump height from flight time (the method My Jump uses): h = g·t² / 8.
import type { VideoFrameTable } from "./video-frames";

export const G = 9.81;

export const CAPTURE_MODES = [
  { key: "slomo240", label: "Slo-mo 240", fps: 240 },
  { key: "slomo120", label: "Slo-mo 120", fps: 120 },
  { key: "normal", label: "Normal", fps: null },
] as const;
export type CaptureMode = (typeof CAPTURE_MODES)[number]["key"];

export const jumpHeightCm = (flightSec: number) => ((G * flightSec * flightSec) / 8) * 100;

export type FlightResult = {
  frames: number;
  seconds: number;
  heightCm: number;
  /** How much one frame of error changes the height. */
  cmPerFrame: number;
  /** "frames": slow-motion export, frames ÷ capture fps. "timestamps": the file's own clock. */
  method: "frames" | "timestamps";
  effectiveFps: number;
  warning: string | null;
};

/**
 * Safari hands over a Slo-mo clip as a 30 fps file with the slow part stretched: every file frame is still one
 * captured frame, so flight time = frames ÷ capture fps. A real high-fps file (or a normal video) keeps real time.
 */
export function flightFromFrames(table: VideoFrameTable, takeoff: number, landing: number, mode: CaptureMode): FlightResult {
  const captureFps = CAPTURE_MODES.find((m) => m.key === mode)?.fps ?? null;
  const frames = landing - takeoff;
  const slowExport = captureFps != null && table.fps < captureFps * 0.75;
  const effectiveFps = slowExport ? captureFps : table.fps;
  const seconds = slowExport ? frames / captureFps : (table.times[landing] ?? 0) - (table.times[takeoff] ?? 0);
  const heightCm = frames > 0 ? jumpHeightCm(seconds) : 0;
  const cmPerFrame = ((G * Math.max(seconds, 0)) / 4 / effectiveFps) * 100;
  let warning: string | null = null;
  if (frames <= 0) warning = "Landing has to be after take-off.";
  else if (heightCm < 10 || heightCm > 80) warning = "That's outside a normal CMJ (10–80 cm). Check the capture mode and the two frames.";
  return { frames, seconds, heightCm, cmPerFrame, method: slowExport ? "frames" : "timestamps", effectiveFps, warning };
}
