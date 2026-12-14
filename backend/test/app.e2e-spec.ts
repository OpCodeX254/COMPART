import { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { execSync } from "child_process";
import * as fs from "fs";
import * as path from "path";
import * as request from "supertest";
import { AppModule } from "src/app.module";
import { configureApp } from "src/app.setup";
import { PrismaService } from "src/prisma/prisma.service";

/**
 * End-to-end flows through the real HTTP API and a real database:
 * admin login and sessions, task and participant imports, a full survey
 * (invite → answer → stats → report → rank) and the delete rules.
 */
describe("COMPART API (e2e)", () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let http: ReturnType<typeof request>;
  const samples = path.join(__dirname, "..", "..", "samples");

  const login = async (email = "admin@example.com", password = "e2e-admin-password") => {
    const res = await http.post("/users/login").send({ email, password }).expect(201);
    return res.body.tokens as { accessToken: string; refreshToken: string };
  };
  const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });

  beforeAll(async () => {
    // Create the collections and unique indexes, as `prisma db push` does in production.
    execSync("npx prisma db push --skip-generate --accept-data-loss", {
      cwd: path.join(__dirname, ".."),
      env: process.env,
      stdio: "pipe",
    });
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = configureApp(moduleRef.createNestApplication());
    // Listen on one real port for the whole suite. Without this, supertest
    // starts and stops a server for every request, which can drop a
    // multipart upload ("socket hang up") on a busy machine.
    await app.listen(0, "127.0.0.1");
    prisma = app.get(PrismaService);
    http = request(await app.getUrl());
  }, 120_000);

  afterAll(async () => {
    if (prisma) await prisma.$runCommandRaw({ dropDatabase: 1 });
    if (app) await app.close();
  });

  describe("public endpoints", () => {
    it("serves the config and API docs without a login", async () => {
      const res = await http.get("/config").expect(200);
      expect(res.body.survey.defaultPairsPerSurvey).toBe(20);
      expect(res.body.ranking.algorithms).toContain("bradley_terry_ranking.py");
      await http.get("/docs").expect(200);
    });

    it.each([
      ["get", "/users"],
      ["get", "/tasks"],
      ["get", "/participants"],
      ["get", "/surveys"],
      ["post", "/tasks/rank"],
      ["post", "/users"],
    ] as const)("%s %s needs a login", async (method, url) => {
      await http[method](url).expect(401);
    });
  });

  describe("admin sessions", () => {
    it("creates the first admin from ADMIN_EMAIL and logs in", async () => {
      const { accessToken } = await login();
      const me = await http.get("/users/me").set(bearer(accessToken)).expect(200);
      expect(me.body).toMatchObject({ email: "admin@example.com", username: "admin" });
      expect(me.body).not.toHaveProperty("password");
      expect(me.body).not.toHaveProperty("refreshToken");
    });

    it("refuses wrong credentials with one message", async () => {
      const wrong = await http.post("/users/login").send({ email: "admin@example.com", password: "nope" }).expect(401);
      const unknown = await http.post("/users/login").send({ email: "x@example.com", password: "nope" }).expect(401);
      expect(wrong.body.message).toBe(unknown.body.message);
      await http.post("/users/login").send({}).expect(400);
    });

    it("refreshes tokens once, then the old refresh token stops working", async () => {
      const first = await login();
      const refreshed = await http.post("/users/refresh").set(bearer(first.refreshToken)).expect(201);
      await http.get("/users/me").set(bearer(refreshed.body.accessToken)).expect(200);
      await http.post("/users/refresh").set(bearer(first.refreshToken)).expect(403);
    });

    it("keeps one login per admin and ends it on logout", async () => {
      const older = await login();
      const newer = await login();
      await http.get("/users/me").set(bearer(older.accessToken)).expect(401);
      await http.get("/users/me").set(bearer(newer.accessToken)).expect(200);
      await http.put("/users/logout").set(bearer(newer.accessToken)).expect(200);
      await http.get("/users/me").set(bearer(newer.accessToken)).expect(401);
    });

    it("manages other admins", async () => {
      const { accessToken } = await login();
      const auth = bearer(accessToken);
      const created = await http
        .post("/users")
        .set(auth)
        .send({ email: "Second@Example.com", password: "second-password", username: "second", name: "Second" })
        .expect(201);
      expect(created.body.email).toBe("second@example.com");
      await http
        .post("/users")
        .set(auth)
        .send({ email: "second@example.com", password: "second-password", username: "s", name: "S" })
        .expect(409);
      await http
        .post("/users")
        .set(auth)
        .send({ email: "third@example.com", password: "change-me-please", username: "t", name: "T" })
        .expect(400);

      const second = await login("second@example.com", "second-password");
      const list = await http.get("/users").set(auth).expect(200);
      expect(list.body.map((u) => u.email).sort()).toEqual(["admin@example.com", "second@example.com"]);

      // Changing the password ends that admin's session.
      await http.patch("/users").set(bearer(second.accessToken)).send({ password: "second-password-2" }).expect(200);
      await http.get("/users/me").set(bearer(second.accessToken)).expect(401);
      const again = await login("second@example.com", "second-password-2");

      const me = await http.get("/users/me").set(auth).expect(200);
      await http.delete(`/users/${me.body.id.toUpperCase()}`).set(auth).expect(400);
      await http.delete(`/users/${created.body.id}`).set(auth).expect(200);
      await http.get("/users/me").set(bearer(again.accessToken)).expect(401);
      await http.get("/users/bad-id").set(auth).expect(400);
    });
  });

  describe("survey flow", () => {
    let auth: Record<string, string>;
    let setId: string;
    let surveyId: string;
    let lateParticipantId: string;
    let anyTaskId: string;

    beforeAll(async () => {
      auth = bearer((await login()).accessToken);
    });

    it("imports the sample tasks", async () => {
      const set = await http.post("/tasks/set").set(auth).send({ name: "Sample tasks" }).expect(201);
      setId = set.body.id;
      const upload = await http
        .post(`/tasks/set/${setId}/upload`)
        .set(auth)
        .attach("file", fs.readFileSync(path.join(samples, "tasks.csv")), { filename: "tasks.csv", contentType: "text/csv" })
        .expect(201);
      expect(upload.body).toEqual({ created: 18, skipped: [] });

      const detail = await http.get(`/tasks/sets/${setId.toUpperCase()}`).set(auth).expect(200);
      expect(detail.body).toMatchObject({ name: "Sample tasks", taskCount: 18 });
      const tasks = await http.get(`/tasks?taskSetId=${setId}`).set(auth).expect(200);
      expect(tasks.body).toHaveLength(18);
      expect(tasks.body.find((t) => t.description.includes("binary search")).solution).toContain("\n        mid = ");
      anyTaskId = tasks.body[0].id;
      await http.get(`/tasks/${anyTaskId}`).set(auth).expect(200);
      expect((await http.get("/tasks/sets").set(auth).expect(200)).body).toHaveLength(1);
    });

    it("rejects bad uploads", async () => {
      await http
        .post(`/tasks/set/${setId}/upload`)
        .set(auth)
        .attach("file", Buffer.from("x"), { filename: "tasks.txt", contentType: "text/plain" })
        .expect(400);
      await http.post(`/tasks/set/${setId}/upload`).set(auth).expect(400);
      await http.post("/tasks").set(auth).send({ description: "d", solution: "s", initial_score: "hard" }).expect(400);
    });

    it("imports the sample participants and adds one by hand", async () => {
      const upload = await http
        .post("/participants/bulk-create")
        .set(auth)
        .attach("file", fs.readFileSync(path.join(samples, "participants.csv")), {
          filename: "participants.csv",
          contentType: "text/csv",
        })
        .expect(201);
      expect(upload.body).toEqual({ created: 4, skipped: [] });

      const again = await http
        .post("/participants/bulk-create")
        .set(auth)
        .attach("file", fs.readFileSync(path.join(samples, "participants.csv")), {
          filename: "participants.csv",
          contentType: "application/vnd.ms-excel",
        })
        .expect(201);
      expect(again.body.created).toBe(0);
      expect(again.body.skipped).toHaveLength(4);

      await http.post("/participants").set(auth).send({ email: "Erin@Example.com", name: "Erin" }).expect(201);
      await http.post("/participants").set(auth).send({ email: "erin@example.com", name: "Erin" }).expect(409);
      expect((await http.get("/participants").set(auth).expect(200)).body).toHaveLength(5);
    });

    it("creates a survey with an access code for every participant", async () => {
      await http
        .post("/surveys")
        .set(auth)
        .send({ name: "Too many pairs", taskSet_ids: [setId], pairPerSurvey: 154 })
        .expect(400);
      const res = await http
        .post("/surveys")
        .set(auth)
        .send({ name: "Spring (C++) survey", taskSet_ids: [setId.toUpperCase()], pairPerSurvey: 6, classes: 3 })
        .expect(201);
      surveyId = res.body.id;
      expect(res.body).toMatchObject({ invitedParticipants: 5, emailsSent: false, pairsPerSurvey: 6 });

      const found = await http.get("/surveys?name=C%2B%2B").set(auth).expect(200);
      expect(found.body.map((s) => s.id)).toEqual([surveyId]);
      await http.get("/surveys?name=%28.*").set(auth).expect(200);
      await http.get(`/surveys/${surveyId}`).set(auth).expect(200);
    });

    it("lets each participant answer their pairs", async () => {
      const people = (await http.get(`/surveys/${surveyId.toUpperCase()}/participants`).set(auth).expect(200)).body;
      expect(people).toHaveLength(5);

      const ann = people.find((p) => p.email === "alice@example.com");
      await http.post("/surveys/validate").send({ key: ann.accessCode, email: "bob@example.com" }).expect(404);
      await http.post("/surveys/validate").send({ key: "wrong-code", email: "alice@example.com" }).expect(404);

      for (const person of people.slice(0, 3)) {
        const opened = await http
          .post("/surveys/validate")
          .send({ key: ` ${person.accessCode} `, email: person.email.toUpperCase() })
          .expect(201);
        expect(opened.body).toMatchObject({ surveyName: "Spring (C++) survey", total: 6, answered: 0 });
        expect(opened.body.pairs[0].task_1).toHaveProperty("solution");

        // Opening again returns the same pairs.
        const reopened = await http.post("/surveys/validate").send({ key: person.accessCode, email: person.email });
        expect(reopened.body.pairs.map((p) => p.id).sort()).toEqual(opened.body.pairs.map((p) => p.id).sort());

        for (const [i, pair] of opened.body.pairs.entries()) {
          // Always pick the task with the longer solution as "harder".
          const harder = pair.task_1.solution.length >= pair.task_2.solution.length ? pair.task_1 : pair.task_2;
          const res = await http
            .post("/surveys/update-difficulty")
            .send({ accessCode: person.accessCode, pairId: pair.id, difficultTaskId: harder.id.toUpperCase() })
            .expect(201);
          expect(res.body.answered).toBe(i + 1);
        }
      }

      const other = (await http.post("/surveys/validate").send({ key: people[4].accessCode, email: people[4].email })).body;
      const pair = other.pairs[0];
      await http
        .post("/surveys/update-difficulty")
        .send({ accessCode: people[0].accessCode, pairId: pair.id, difficultTaskId: pair.task_1.id })
        .expect(403);
      await http
        .post("/surveys/update-difficulty")
        .send({ accessCode: people[4].accessCode, pairId: pair.id, difficultTaskId: "0".repeat(24) })
        .expect(409);
    });

    it("reports progress and pairwise results", async () => {
      const stats = await http.get(`/surveys/${surveyId}/stats`).set(auth).expect(200);
      expect(stats.body).toEqual({
        taskSetNames: ["Sample tasks"],
        classes: 3,
        pairsPerSurvey: 6,
        participantStats: { notStarted: 2, inProgress: 0, finished: 3, participantsCount: 5 },
      });
      const report = await http.get(`/surveys/${surveyId}/report`).set(auth).expect(200);
      const total = report.body.reduce((sum, r) => sum + r.total_comparisons, 0);
      expect(total).toBe(18);
      for (const row of report.body) {
        expect(row.task_1_id < row.task_2_id).toBe(true);
        expect(row.task_1_difficult_count + row.task_2_difficult_count).toBe(row.total_comparisons);
      }
      await http.post(`/surveys/${surveyId}/reminders`).set(auth).expect(400);
    });

    it("ranks the tasks from the survey's answers", async () => {
      await http.post("/tasks/rank").set(auth).send({ algorithm: "../evil.py" }).expect(400);
      const res = await http
        .post("/tasks/rank")
        .set(auth)
        .send({ surveyId: surveyId.toUpperCase(), algorithm: "win_rate_ratings.py" })
        .expect(201);
      expect(res.body).toMatchObject({ success: true, classes: 3, comparisons: 18, algorithm: "win_rate_ratings.py" });
      expect(res.body.rankedTasks).toBeGreaterThan(0);
      const tasks = (await http.get(`/tasks?taskSetId=${setId}`).set(auth)).body;
      const ranked = tasks.filter((t) => t.ranked_score !== null);
      expect(ranked).toHaveLength(res.body.rankedTasks);
      for (const t of ranked) expect([0, 1, 2]).toContain(t.ranked_score);
    });

    it("invites participants added after the survey started", async () => {
      const late = await http.post("/participants").set(auth).send({ email: "late@example.com", name: "Late" }).expect(201);
      lateParticipantId = late.body.id;
      const first = await http.post(`/surveys/${surveyId}/participants`).set(auth).expect(201);
      expect(first.body.invitedParticipants).toBe(1);
      const second = await http.post(`/surveys/${surveyId}/participants`).set(auth).expect(201);
      expect(second.body.invitedParticipants).toBe(0);
    });

    it("protects data that a survey uses, until the survey is deleted", async () => {
      await http.delete(`/tasks/${anyTaskId}`).set(auth).expect(409);
      await http.delete(`/participants/${lateParticipantId.toUpperCase()}`).set(auth).expect(409);

      await http.delete(`/surveys/${surveyId.toUpperCase()}`).set(auth).expect(200);
      await http.get(`/surveys/${surveyId}`).set(auth).expect(404);
      expect(await prisma.surveyParticipations.count({ where: { survey_id: surveyId } })).toBe(0);
      expect(await prisma.surveyResponses.count()).toBe(0);

      await http.delete(`/participants/${lateParticipantId}`).set(auth).expect(200);
      await http.delete(`/tasks/${anyTaskId}`).set(auth).expect(200);
      await http.get(`/tasks/${anyTaskId}`).set(auth).expect(404);
    });
  });
});
