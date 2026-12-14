jest.mock("nodemailer", () => ({ createTransport: jest.fn() }));
import * as nodemailer from "nodemailer";
import { MailService } from "./mail.service";

const ENV = ["EMAIL_HOST", "EMAIL_PORT", "EMAIL_SECURE", "EMAIL_USER", "EMAIL_PASSWORD", "EMAIL_FROM", "APP_URL", "SURVEY_BASE_URL"];

describe("MailService", () => {
  let transport: { verify: jest.Mock; sendMail: jest.Mock };

  beforeEach(() => {
    ENV.forEach((k) => delete process.env[k]);
    transport = { verify: jest.fn(), sendMail: jest.fn() };
    (nodemailer.createTransport as jest.Mock).mockReset().mockReturnValue(transport);
  });
  afterAll(() => ENV.forEach((k) => delete process.env[k]));

  const configured = (extra: Record<string, string> = {}) => {
    Object.assign(process.env, { EMAIL_HOST: "smtp.example.com", ...extra });
    return new MailService();
  };
  const transportOptions = () => (nodemailer.createTransport as jest.Mock).mock.calls[0][0];
  const invitation = { to: "p@example.com", surveyName: "Spring <b>survey</b>", surveyAccessCode: "code 1&2" };

  describe("without EMAIL_HOST", () => {
    it("is not configured and never connects", async () => {
      const mail = new MailService();
      expect(mail.isConfigured).toBe(false);
      expect(await mail.canConnect()).toBe(false);
      expect(await mail.sendInvitation(invitation)).toBe(false);
      expect(nodemailer.createTransport).not.toHaveBeenCalled();
    });
  });

  describe("transport settings", () => {
    it("uses port 587, no TLS and no login by default", async () => {
      await configured().canConnect();
      expect(transportOptions()).toMatchObject({
        host: "smtp.example.com",
        port: 587,
        secure: false,
        pool: true,
        maxConnections: 5,
        auth: undefined,
      });
    });

    it("uses TLS on port 465 unless EMAIL_SECURE says otherwise", async () => {
      await configured({ EMAIL_PORT: "465" }).canConnect();
      expect(transportOptions().secure).toBe(true);
    });

    it.each([
      ["true", true],
      ["YES", true],
      ["1", true],
      ["false", false],
      ["no", false],
      ["0", false],
    ])("EMAIL_SECURE=%s sets secure=%s", async (value, expected) => {
      await configured({ EMAIL_PORT: "465", EMAIL_SECURE: value }).canConnect();
      expect(transportOptions().secure).toBe(expected);
    });

    it("falls back to the port default for an unknown EMAIL_SECURE value", async () => {
      await configured({ EMAIL_PORT: "465", EMAIL_SECURE: "maybe" }).canConnect();
      expect(transportOptions().secure).toBe(true);
    });

    it("falls back to 587 for an invalid EMAIL_PORT", async () => {
      await configured({ EMAIL_PORT: "70000" }).canConnect();
      expect(transportOptions().port).toBe(587);
    });

    it("logs in when EMAIL_USER is set", async () => {
      await configured({ EMAIL_USER: "user", EMAIL_PASSWORD: "pw" }).canConnect();
      expect(transportOptions().auth).toEqual({ user: "user", pass: "pw" });
    });

    it("creates the transport only once", async () => {
      const mail = configured();
      await mail.canConnect();
      await mail.canConnect();
      expect(nodemailer.createTransport).toHaveBeenCalledTimes(1);
    });
  });

  describe("canConnect", () => {
    it("is true when the server answers", async () => {
      transport.verify.mockResolvedValue(true);
      expect(await configured().canConnect()).toBe(true);
    });

    it("is false when the server cannot be reached", async () => {
      transport.verify.mockRejectedValue(new Error("ECONNREFUSED"));
      expect(await configured().canConnect()).toBe(false);
    });
  });

  describe("sendInvitation", () => {
    it("sends an invitation with the access code and a survey link", async () => {
      transport.sendMail.mockResolvedValue({});
      const mail = configured({ APP_URL: "https://app.example.com", EMAIL_FROM: "COMPART <no-reply@example.com>" });
      expect(await mail.sendInvitation(invitation)).toBe(true);
      const message = transport.sendMail.mock.calls[0][0];
      expect(message.from).toBe("COMPART <no-reply@example.com>");
      expect(message.to).toBe("p@example.com");
      expect(message.subject).toBe("Survey invitation: Spring <b>survey</b>");
      expect(message.text).toContain("Access code: code 1&2");
      expect(message.text).toContain("https://app.example.com/survey?code=code%201%262");
      expect(message.html).toContain("Start Survey");
    });

    it("escapes the survey name and code in the HTML", async () => {
      transport.sendMail.mockResolvedValue({});
      await configured().sendInvitation(invitation);
      const { html } = transport.sendMail.mock.calls[0][0];
      expect(html).toContain("Spring &lt;b&gt;survey&lt;/b&gt;");
      expect(html).toContain("code 1&amp;2");
      expect(html).not.toContain("<b>survey</b>");
    });

    it("leaves out the link when no app URL is set", async () => {
      transport.sendMail.mockResolvedValue({});
      await configured({ EMAIL_USER: "sender@example.com" }).sendInvitation(invitation);
      const message = transport.sendMail.mock.calls[0][0];
      expect(message.from).toBe("sender@example.com");
      expect(message.text).not.toContain("Start here");
      expect(message.html).not.toContain("Start Survey");
    });

    it("sends a reminder", async () => {
      transport.sendMail.mockResolvedValue({});
      await configured({ SURVEY_BASE_URL: "https://s.example.com/go" }).sendInvitation({ ...invitation, reminder: true });
      const message = transport.sendMail.mock.calls[0][0];
      expect(message.subject).toBe("Reminder: Spring <b>survey</b>");
      expect(message.text).toContain("not finished");
      expect(message.html).toContain("Continue Survey");
      expect(message.text).toContain("https://s.example.com/go?code=");
    });

    it("returns false when sending fails", async () => {
      transport.sendMail.mockRejectedValue(new Error("550 rejected"));
      expect(await configured().sendInvitation(invitation)).toBe(false);
    });
  });
});
