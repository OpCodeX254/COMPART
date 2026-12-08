import { Injectable, Logger } from "@nestjs/common";
import * as nodemailer from "nodemailer";
import { appConfig } from "src/app-config/app-config";

export interface InvitationEmail {
  to: string;
  surveyName: string;
  surveyAccessCode: string;
  reminder?: boolean;
}

const escapeHtml = (text: string) =>
  text.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private transporter?: nodemailer.Transporter;

  /** Email is optional: it is only sent when EMAIL_HOST is set. */
  get isConfigured(): boolean {
    return appConfig.emailEnabled;
  }

  private getTransport() {
    if (!this.transporter) {
      const rawPort = process.env.EMAIL_PORT;
      const parsed = Number(rawPort);
      const port = Number.isInteger(parsed) && parsed > 0 && parsed < 65536 ? parsed : 587;
      if (rawPort && port !== parsed) this.logger.warn(`EMAIL_PORT=${rawPort} is not a valid port; using 587`);
      const secure = (process.env.EMAIL_SECURE ?? "").trim().toLowerCase();
      if (secure && !["true", "false", "1", "0", "yes", "no"].includes(secure)) {
        this.logger.warn(`EMAIL_SECURE=${process.env.EMAIL_SECURE} should be true or false; using the port default`);
      }
      this.transporter = nodemailer.createTransport({
        host: process.env.EMAIL_HOST,
        port,
        secure: ["true", "1", "yes"].includes(secure) ? true : ["false", "0", "no"].includes(secure) ? false : port === 465,
        // Reuse a few connections and give up quickly on an unreachable server.
        pool: true,
        maxConnections: 5,
        connectionTimeout: 10_000,
        greetingTimeout: 10_000,
        socketTimeout: 30_000,
        auth: process.env.EMAIL_USER
          ? { user: process.env.EMAIL_USER, pass: process.env.EMAIL_PASSWORD }
          : undefined,
      });
    }
    return this.transporter;
  }

  /** Checks that the SMTP server can be reached and accepts the login. */
  async canConnect(): Promise<boolean> {
    if (!this.isConfigured) return false;
    try {
      await this.getTransport().verify();
      return true;
    } catch (err) {
      this.logger.error(`Cannot reach the SMTP server: ${err instanceof Error ? err.message : err}`);
      return false;
    }
  }

  /** Sends an invitation or reminder. Returns false (and logs) on failure. */
  async sendInvitation(email: InvitationEmail): Promise<boolean> {
    if (!this.isConfigured) return false;

    const surveyUrl = appConfig.surveyPageUrl;
    const code = encodeURIComponent(email.surveyAccessCode);
    const link = surveyUrl ? `${surveyUrl}?code=${code}` : null;
    const name = escapeHtml(email.surveyName);
    const intro = email.reminder
      ? `You have not finished the survey "${email.surveyName}" yet. Use the access code below to continue where you left off.`
      : `You are invited to take part in the survey "${email.surveyName}". It only takes a few minutes.`;
    const text = [intro, "", `Access code: ${email.surveyAccessCode}`, link ? `Start here: ${link}` : ""]
      .join("\n")
      .trim();
    const button = link
      ? `<div style="text-align:center; margin-bottom:20px;">
            <a href="${escapeHtml(link)}" target="_blank" rel="noopener noreferrer" style="display:inline-block; background:linear-gradient(90deg,#ff7a59,#ff4d6d); color:#fff; padding:14px 28px; border-radius:8px; text-decoration:none; font-weight:700; font-size:15px;">
              ${email.reminder ? "Continue Survey" : "Start Survey"}
            </a>
          </div>
          <p style="margin:0 0 14px 0; font-size:13px;">
            Or open: <a href="${escapeHtml(link)}" style="color:#1a73e8; word-break:break-all;">${escapeHtml(link)}</a>
          </p>`
      : "";
    const html = `<!doctype html>
<html>
  <head><meta charset="utf-8" /><meta name="viewport" content="width=device-width,initial-scale=1" /></head>
  <body style="margin:0; padding:24px; background:#f2f6fb; font-family:Arial,Helvetica,sans-serif;">
    <div style="max-width:600px; margin:0 auto; background:#ffffff; border-radius:12px; overflow:hidden; box-shadow:0 8px 30px rgba(20,30,60,0.08);">
      <div style="padding:28px; background:linear-gradient(90deg,#0ea5e9,#3b82f6); color:#fff; text-align:center;">
        <h1 style="margin:0 0 6px 0; font-size:22px; font-weight:700;">${email.reminder ? "Survey Reminder" : "You're Invited!"}</h1>
        <p style="margin:0; font-size:14px; opacity:0.95;">${name}</p>
      </div>
      <div style="padding:24px 28px; color:#243044; line-height:1.6;">
        <p style="margin:0 0 18px 0; font-size:14px; color:#475569;">${escapeHtml(intro)}</p>
        <div style="background:#f6f9ff; border:1px solid #e6f0ff; padding:18px; border-radius:10px; margin-bottom:18px;">
          <div style="font-size:12px; color:#667085; margin-bottom:8px;">Access Code</div>
          <div style="background:#fff; border:1px dashed #dbeafe; padding:14px 18px; border-radius:8px; font-family:Menlo,Monaco,Consolas,monospace; font-size:18px; color:#0f172a; font-weight:700; text-align:center; word-break:break-all;">
            ${escapeHtml(email.surveyAccessCode)}
          </div>
        </div>
        ${button}
        <p style="margin:0; color:#64748b; font-size:12px;">You will also be asked for this email address.</p>
      </div>
      <div style="background:#fafbff; padding:16px 20px; font-size:12px; color:#94a3b8; text-align:center; border-top:1px solid #f1f5f9;">
        Sent by <strong style="color:#64748b;">COMPART</strong>
      </div>
    </div>
  </body>
</html>`;

    try {
      await this.getTransport().sendMail({
        from: process.env.EMAIL_FROM || process.env.EMAIL_USER,
        to: email.to,
        subject: email.reminder ? `Reminder: ${email.surveyName}` : `Survey invitation: ${email.surveyName}`,
        text,
        html,
      });
      return true;
    } catch (err) {
      this.logger.error(`Could not send email to ${email.to}: ${err.message}`);
      return false;
    }
  }
}
