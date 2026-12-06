import { Types } from "mongoose";
import { notifyStaff } from "../utils/notify";
import { staffContactMessageNotification } from "../utils/notificationMessages";
import { validateControllerInput } from "../middleware/controllerInput";
import { Request, Response } from "express";
import { ContactMessage } from "../models/ContactMessage";
import { User } from "../models/User";
import { sendEmail } from "../utils/sendEmail";
import { getEmailAddress } from "../utils/emailRouting";
import { escapeHtml } from "../utils/escapeHtml";
import { isNonEmptyString } from "../utils/validate";
import { AuthRequest } from "../middleware/auth";
import { recordAuditEvent } from "../utils/auditLog";

export const submitContactMessage = async (req: Request, res: Response) => {
  validateControllerInput("submitContactMessage", req);
  const { name, email, subject, message } = req.body as {
    name?: string;
    email?: string;
    subject?: string;
    message?: string;
  };

  if (
    !isNonEmptyString(name) ||
    !isNonEmptyString(email) ||
    !isNonEmptyString(subject) ||
    !isNonEmptyString(message)
  ) {
    return res.status(400).json({ message: "name, email, subject and message are required" });
  }

  // Saved first, always — the message must not be lost even if the mail
  // provider isn't configured (RESEND_API_KEY, or the "Contact" identity in
  // /admin/settings) yet. The notification email below is best-effort on
  // top of that.
  const contactMessage = await ContactMessage.create({
    name: name.trim(),
    email: email.trim(),
    subject: subject.trim(),
    message: message.trim(),
  });

  // Site Settings dashboard (Email routing > Contact) picks which mailbox
  // this goes to — dashboard-only, no env fallback, so this only ever lands
  // in a mailbox the store owner actually chose to check. The same address
  // is also the "from" identity a dashboard reply sends as (replyToMessage
  // below) — one real mailbox, used both ways.
  const notifyEmail = await getEmailAddress("contact");
  if (notifyEmail) {
    // Anyone on the internet can submit this form — name/subject/message are
    // attacker-controlled, so they're HTML-escaped before going into the
    // notification email. Without this, a submitter could embed arbitrary
    // markup (a fake sender block, a tracking pixel, a disguised phishing
    // link) into the email the store owner actually opens.
    sendEmail({
      to: notifyEmail,
      subject: `New contact message: ${subject.trim()}`,
      html: `<p><strong>From:</strong> ${escapeHtml(name.trim())} (${escapeHtml(email.trim())})</p><p>${escapeHtml(message.trim()).replace(/\n/g, "<br/>")}</p>`,
      text: `From: ${name.trim()} (${email.trim()})\n\n${message.trim()}`,
      purpose: "contact",
      // So hitting "reply" in the mailbox replies to the customer directly,
      // not back to our own from-address.
      replyTo: email.trim(),
    }).catch((err) => console.error("Contact notification email failed:", err.message));
  }

  notifyStaff("messages:manage", staffContactMessageNotification(contactMessage.name, contactMessage.subject));
  res.status(201).json({ id: contactMessage.id });
};

// Admin inbox (messages:manage) — from here down. There was previously
// nowhere to actually read a submitted message other than the best-effort
// notify-email above, which doesn't arrive at all until both a mail
// provider and a dashboard "Contact-form messages" address exist (see
// docs/ARCHITECTURE.md).
export const getContactMessages = async (_req: AuthRequest, res: Response) => {
  const messages = await ContactMessage.find().sort({ createdAt: -1 });
  res.json(messages);
};

export const markMessageRead = async (req: AuthRequest, res: Response) => {
  validateControllerInput("markMessageRead", req);
  const { isRead } = req.body as { isRead?: boolean };
  const message = await ContactMessage.findByIdAndUpdate(
    req.params.id,
    { isRead: isRead ?? true },
    { returnDocument: "after" }
  );
  if (!message) return res.status(404).json({ message: "Message not found" });
  res.json(message);
};

export const deleteContactMessage = async (req: AuthRequest, res: Response) => {
  validateControllerInput("deleteContactMessage", req);
  const message = await ContactMessage.findByIdAndDelete(req.params.id);
  if (!message) return res.status(404).json({ message: "Message not found" });
  res.status(204).send();
};

// Sends straight to the customer via Resend using the Contact identity
// (never "order@..." or any other purpose) and logs it on the message so
// the thread — their message plus every staff reply — is visible in one
// place. This is the dashboard's own record, not a mirror of a Sent folder:
// the customer's own reply back goes through real email delivery to the
// Contact mailbox itself (the "from" address), not back through this app
// (see docs/ARCHITECTURE.md's "Email routing" section).
export const replyToMessage = async (req: AuthRequest, res: Response) => {
  validateControllerInput("replyToMessage", req);
  const { text } = req.body as { text?: string };
  if (!text?.trim()) return res.status(400).json({ message: "Reply can't be empty" });
  const message = await ContactMessage.findById(req.params.id);
  if (!message) return res.status(404).json({ message: "Message not found" });

  const staff = await User.findById(req.userId).select("name");
  const staffName = staff?.name ?? "Staff";

  try {
    await sendEmail({
      to: message.email,
      subject: `Re: ${message.subject}`,
      html: `<p>${escapeHtml(text.trim()).replace(/\n/g, "<br/>")}</p>`,
      text: text.trim(),
      purpose: "contact",
    });
  } catch (err) {
    // Surfaced to the admin directly (e.g. "No 'from' address configured for
    // 'contact' emails — set it in /admin/settings"), not a generic 500 —
    // this is actionable, not a transient failure.
    return res.status(502).json({ message: (err as Error).message });
  }

  message.replies.push({ text: text.trim(), at: new Date(), by: new Types.ObjectId(req.userId), byName: staffName });
  await message.save();

  await recordAuditEvent({
    actorId: req.userId!, action: "updated", entityType: "message",
    entityId: message.id, entityName: message.subject,
    changes: [{ field: "replies", after: `Replied to ${message.email}` }],
  });
  res.json(message);
};
