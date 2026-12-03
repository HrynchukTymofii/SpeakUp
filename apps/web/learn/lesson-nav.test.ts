import { describe, expect, it } from "vitest";
import { lessonNav, libraryCourses, LIBRARY_HREF } from "./lesson-nav";

describe("lessonNav", () => {
  it("a path lesson returns to /app with its unit as eyebrow", () => {
    expect(lessonNav("steady-start", "path-unit-1")).toEqual({
      backHref: "/app",
      backLabel: "Back to the path",
      closeHref: "/app",
      doneHref: "/app",
      doneLabel: "Back to the path",
      eyebrow: "Unit 1 · Your baseline",
    });
  });

  it("a lesson reused from a Library course still belongs to its path unit", () => {
    const nav = lessonNav("cut-the-filler", "speaking-basics");
    expect(nav.closeHref).toBe("/app");
    expect(nav.eyebrow).toBe("Unit 2 · Fillers into pauses");
  });

  it("a unit's big lesson returns to the path too", () => {
    const nav = lessonNav("big-introduce-yourself", "path-unit-1");
    expect(nav.doneHref).toBe("/app");
    expect(nav.eyebrow).toBe("Unit 1 · Your baseline");
  });

  it("a library lesson returns to its course and the Library", () => {
    expect(lessonNav("the-30-second-pitch", "pitch-preparation")).toEqual({
      backHref: "/app/library",
      backLabel: "Back to the Library",
      closeHref: "/app/courses/pitch-preparation",
      doneHref: "/app/courses/pitch-preparation",
      doneLabel: "Next lesson",
      eyebrow: null,
    });
  });

  it("a lesson whose course is unknown (locked, not found) returns to the Library", () => {
    const nav = lessonNav("no-such-lesson");
    expect(nav.backHref).toBe(LIBRARY_HREF);
    expect(nav.closeHref).toBe("/app/library");
    expect(nav.doneHref).toBe("/app/library");
  });
});

describe("libraryCourses", () => {
  it("drops the path's unit courses and keeps the rest in order", () => {
    const courses = [
      { slug: "speak-with-confidence" },
      { slug: "path-unit-1" },
      { slug: "pitch-preparation" },
      { slug: "path-unit-8" },
    ];
    expect(libraryCourses(courses).map((c) => c.slug)).toEqual([
      "speak-with-confidence",
      "pitch-preparation",
    ]);
  });
});
