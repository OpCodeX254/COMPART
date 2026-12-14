import { GUARDS_METADATA, METHOD_METADATA, PATH_METADATA } from "@nestjs/common/constants";
import { RequestMethod } from "@nestjs/common";
import { AppConfigController } from "./app-config/app-config.controller";
import { ParticipantsController } from "./participants/participants.controller";
import { SurveysController } from "./surveys/surveys.controller";
import { TasksController } from "./tasks/tasks.controller";
import { AccessTokenGuard } from "./users/guard/accessToken.guard";
import { RefreshTokenGuard } from "./users/guard/refreshToken.guard";
import { UsersController } from "./users/users.controller";

type Protection = "public" | "access" | "refresh";

/**
 * Who may call each route. Adding a route, or adding/removing a guard, fails
 * this test until the table is updated on purpose.
 */
const EXPECTED: Record<string, Protection> = {
  "GET /config": "public",

  "POST /users/login": "public",
  "POST /users/refresh": "refresh",
  "POST /users": "access",
  "GET /users": "access",
  "GET /users/me": "access",
  "PUT /users/logout": "access",
  "PATCH /users": "access",
  "GET /users/:id": "access",
  "DELETE /users/:id": "access",

  "POST /tasks": "access",
  "POST /tasks/set": "access",
  "POST /tasks/set/:id/upload": "access",
  "POST /tasks/rank": "access",
  "GET /tasks/sets": "access",
  "GET /tasks/sets/:id": "access",
  "GET /tasks/available-algorithms": "access",
  "GET /tasks": "access",
  "GET /tasks/:id": "access",
  "DELETE /tasks/:id": "access",

  "POST /participants": "access",
  "POST /participants/bulk-create": "access",
  "GET /participants": "access",
  "GET /participants/:id": "access",
  "DELETE /participants/:id": "access",

  // Participants use these with their access code, not an admin login.
  "POST /surveys/validate": "public",
  "POST /surveys/update-difficulty": "public",
  "POST /surveys": "access",
  "GET /surveys": "access",
  "GET /surveys/:id": "access",
  "GET /surveys/:id/stats": "access",
  "GET /surveys/:id/participants": "access",
  "POST /surveys/:id/participants": "access",
  "GET /surveys/:id/report": "access",
  "POST /surveys/:id/reminders": "access",
  "DELETE /surveys/:id": "access",
};

function routesOf(controller: new (...args: never[]) => unknown): Record<string, Protection> {
  const base = Reflect.getMetadata(PATH_METADATA, controller) as string;
  const classGuards: unknown[] = Reflect.getMetadata(GUARDS_METADATA, controller) ?? [];
  const routes: Record<string, Protection> = {};
  for (const name of Object.getOwnPropertyNames(controller.prototype)) {
    const handler = controller.prototype[name];
    const method = Reflect.getMetadata(METHOD_METADATA, handler) as RequestMethod | undefined;
    if (method === undefined || name === "constructor") continue;
    const sub = Reflect.getMetadata(PATH_METADATA, handler) as string;
    const path = `/${[base, sub].filter((p) => p && p !== "/").join("/")}`;
    const guards = [...classGuards, ...(Reflect.getMetadata(GUARDS_METADATA, handler) ?? [])];
    const protection: Protection = guards.includes(RefreshTokenGuard)
      ? "refresh"
      : guards.includes(AccessTokenGuard)
        ? "access"
        : "public";
    if (guards.length > 1) throw new Error(`${name} has several guards`);
    routes[`${RequestMethod[method]} ${path}`] = protection;
  }
  return routes;
}

describe("route protection", () => {
  const actual = Object.assign(
    {},
    ...[AppConfigController, UsersController, TasksController, ParticipantsController, SurveysController].map(
      (c) => routesOf(c as never),
    ),
  );

  it("guards every route as expected", () => {
    expect(actual).toEqual(EXPECTED);
  });
});
