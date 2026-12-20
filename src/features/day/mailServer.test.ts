import { expect, it } from "vitest";
import { guessServer } from "./mailServer";

it("guesses the mail server from the address", () => {
  expect(guessServer("sam@gmail.com")).toBe("imap.gmail.com");
  expect(guessServer("sam@yahoo.fr")).toBe("imap.mail.yahoo.com");
  expect(guessServer("sam@iCloud.com ")).toBe("imap.mail.me.com");
  expect(guessServer("sam@orange.fr")).toBe("imap.orange.fr");
  expect(guessServer("sam")).toBe("");
});
