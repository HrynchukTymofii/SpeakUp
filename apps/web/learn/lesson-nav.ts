import { isPathCourse, pathUnitOfLesson } from "@speakup/shared";

/** Where the courses, the warm-up and the speaking check live once the Path is the home tab. */
export const LIBRARY_HREF = "/app/library";
export const LIBRARY_BACK_LABEL = "Back to the Library";

const PATH_HREF = "/app";
const PATH_BACK_LABEL = "Back to the path";

export interface LessonNav {
  /** The text link shown when the lesson can't be opened (locked, not found, in-app lesson). */
  backHref: string;
  backLabel: string;
  /** The close button next to the lesson's progress bar. */
  closeHref: string;
  /** The button on the "Lesson complete" card. */
  doneHref: string;
  doneLabel: string;
  /** Replaces the course title above the lesson's name; null keeps the course title. */
  eyebrow: string | null;
}

/**
 * Where a lesson's links lead. A lesson that is on the Path belongs to its unit and returns to
 * the Path, even when it is a Library lesson reused there: the Path is the guided route, and a
 * user sent to another screen halfway through a unit loses their place. Every other lesson
 * returns to its course, or to the Library when the course isn't known (the lesson didn't load).
 */
export function lessonNav(lessonSlug: string, courseSlug?: string): LessonNav {
  const unit = pathUnitOfLesson(lessonSlug);
  if (unit) {
    return {
      backHref: PATH_HREF,
      backLabel: PATH_BACK_LABEL,
      closeHref: PATH_HREF,
      doneHref: PATH_HREF,
      doneLabel: PATH_BACK_LABEL,
      eyebrow: unit.title,
    };
  }
  const courseHref = courseSlug ? `/app/courses/${courseSlug}` : LIBRARY_HREF;
  return {
    backHref: LIBRARY_HREF,
    backLabel: LIBRARY_BACK_LABEL,
    closeHref: courseHref,
    doneHref: courseHref,
    doneLabel: "Next lesson",
    eyebrow: null,
  };
}

/**
 * The courses the Library lists. The Path's units are seeded as courses too (a lesson needs one),
 * but they are reached through the Path, in order and behind each unit's big exercise, so they
 * must not show up as eight more course cards.
 */
export function libraryCourses<T extends { slug: string }>(courses: readonly T[]): T[] {
  return courses.filter((course) => !isPathCourse(course.slug));
}
