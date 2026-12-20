import { expect, it } from "vitest";
import { FALLBACK } from "../store/SettingsContext";
import { mayShow } from "./notificationRules";

const settings = FALLBACK.notifications;
const calm = { focus: false, gaming: false };

it("lets only Claude through during a focus mode", () => {
  expect(mayShow(settings, "system", calm)).toBe(true);
  expect(mayShow(settings, "system", { ...calm, focus: true })).toBe(false);
  expect(mayShow(settings, "claude", { ...calm, focus: true })).toBe(true);
  expect(mayShow(settings, "claude", { focus: true, gaming: true })).toBe(false);
});

it("follows the switches", () => {
  expect(mayShow({ ...settings, doNotDisturb: true }, "claude", calm)).toBe(false);
  expect(mayShow({ ...settings, enabled: false }, "system", calm)).toBe(false);
  expect(mayShow({ ...settings, enabled: false }, "calendar", calm)).toBe(true);
  const rules = { ...settings.rules, phone: { ...settings.rules.phone, show: false } };
  expect(mayShow({ ...settings, rules }, "phone", calm)).toBe(false);
});
