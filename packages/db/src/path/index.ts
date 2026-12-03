/**
 * The eight Path unit courses, in unit order. They hold only the Path's new lessons and big
 * lessons; the Library hides them (`isPathCourse` in `@speakup/shared`).
 */
import type { SeedCourse } from "../seed-data.js";
import { unit1 } from "./unit-1.js";
import { unit2 } from "./unit-2.js";
import { unit3 } from "./unit-3.js";
import { unit4 } from "./unit-4.js";
import { unit5 } from "./unit-5.js";
import { unit6 } from "./unit-6.js";
import { unit7 } from "./unit-7.js";
import { unit8 } from "./unit-8.js";

export const pathCourses: SeedCourse[] = [unit1, unit2, unit3, unit4, unit5, unit6, unit7, unit8];
