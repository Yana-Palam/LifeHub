import { describe, expect, it } from "vitest";

import {
  ACTION_FAILURE_MESSAGES,
  describeActionFailure,
  FORM_FAILURE_MESSAGES,
  SESSION_REQUIRED_MESSAGE,
  withRetryMessage,
} from "./action-failure";

const withDigest = (digest: string) => Object.assign(new Error("secret: 42"), { digest });

describe("describeActionFailure", () => {
  it("відповідь 401 від proxy — сесію втрачено, а не збій", () => {
    const error = new Error(SESSION_REQUIRED_MESSAGE);
    expect(describeActionFailure(error, FORM_FAILURE_MESSAGES, true)).toEqual({
      kind: "session",
      message: "Сесію завершено. Увійдіть знову — введене у формі збережено.",
    });
  });

  it("redirect() дії — не збій: повідомлення немає", () => {
    expect(describeActionFailure(withDigest("NEXT_REDIRECT;push;/login;307;"))).toBeNull();
  });

  it("дія кинула виняток на сервері (digest) — дані не змінено", () => {
    expect(describeActionFailure(withDigest("1234567"), undefined, true)?.kind).toBe("server");
    // Відповідь сервера є — стан мережі вже не важливий.
    expect(describeActionFailure(withDigest("1234567"), undefined, false)?.kind).toBe("server");
  });

  it("обрив запиту: без мережі — offline, з мережею — відповіді немає", () => {
    const error = new TypeError("Failed to fetch");
    expect(describeActionFailure(error, undefined, false)?.kind).toBe("offline");
    const failure = describeActionFailure(error, undefined, true);
    expect(failure?.kind).toBe("no_response");
    // Чи збереглися зміни, невідомо — тож не стверджуємо, що їх немає.
    expect(failure?.message).not.toContain("дані не змінено");
  });

  it("нова версія застосунку — оновити сторінку", () => {
    const error = new Error("Server Action was not found");
    error.name = "UnrecognizedActionError";
    expect(describeActionFailure(error, undefined, true)).toEqual({
      kind: "outdated",
      message: "Застосунок оновлено. Оновіть сторінку.",
    });
  });

  it("текст винятку ніколи не потрапляє в повідомлення", () => {
    for (const error of [withDigest("1"), new Error("secret: 42"), "secret: 42", null, undefined]) {
      expect(describeActionFailure(error, undefined, true)?.message).not.toContain("secret");
    }
  });

  it("withRetryMessage замінює лише збій сервера й втрачену відповідь", () => {
    expect(withRetryMessage(ACTION_FAILURE_MESSAGES, "Ще раз")).toEqual({
      ...ACTION_FAILURE_MESSAGES,
      server: "Ще раз",
      no_response: "Ще раз",
    });
  });
});
