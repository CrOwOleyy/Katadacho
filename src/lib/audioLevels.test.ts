import { afterEach, expect, it, vi } from "vitest";
import { listen } from "@tauri-apps/api/event";
import { ipc } from "./ipc";
import { subscribeLevels } from "./audioLevels";

vi.mock("@tauri-apps/api/event", () => ({ listen: vi.fn() }));
vi.mock("./ipc", () => ({ ipc: {
  startAudioLevels: vi.fn(async () => {}),
  stopAudioLevels: vi.fn(async () => {}),
} }));

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("shares the meter and keeps it alive across the pill transition", async () => {
  vi.useFakeTimers();
  vi.stubGlobal("window", globalThis);
  const stop = vi.fn();
  vi.mocked(listen).mockResolvedValue(stop);
  const first = vi.fn();
  const second = vi.fn();
  const removeFirst = subscribeLevels(first);
  const removeSecond = subscribeLevels(second);
  const emit = vi.mocked(listen).mock.calls[0][1];
  emit({ id: 1, event: "audio-level", payload: 0.8 });
  expect(first).toHaveBeenCalledWith(0.8);
  expect(second).toHaveBeenCalledWith(0.8);
  removeFirst();
  emit({ id: 2, event: "audio-level", payload: 0.6 });
  expect(first).toHaveBeenCalledOnce();
  expect(second).toHaveBeenCalledTimes(2);
  removeSecond();
  await vi.advanceTimersByTimeAsync(200);
  const removeThird = subscribeLevels(first);
  await vi.advanceTimersByTimeAsync(500);
  expect(ipc.startAudioLevels).toHaveBeenCalledOnce();
  expect(ipc.stopAudioLevels).not.toHaveBeenCalled();
  removeThird();
  await vi.advanceTimersByTimeAsync(500);
  expect(ipc.stopAudioLevels).toHaveBeenCalledOnce();
  expect(stop).toHaveBeenCalledOnce();
});
