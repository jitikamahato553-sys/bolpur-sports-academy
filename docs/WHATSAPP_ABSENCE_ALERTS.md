# WhatsApp absence alerts

The academy records attendance even if WhatsApp is unavailable. An automatic guardian message is sent only when a student changes to **Absent** for that date; saving the same Absent status again does not send a duplicate.

## Render environment variables

Set these privately in the Bolpur Sports Academy Render service:

- `WHATSAPP_PHONE_NUMBER_ID`: Meta WhatsApp Cloud API phone number ID.
- `WHATSAPP_ACCESS_TOKEN`: long-lived/system-user access token with WhatsApp messaging permission.
- `WHATSAPP_ABSENCE_TEMPLATE`: approved WhatsApp template name (default: `bsa_absence_alert`).
- `WHATSAPP_TEMPLATE_LANGUAGE`: approved template language code (default: `en`).
- `WHATSAPP_GRAPH_API_VERSION`: optional Graph API version (default: `v22.0`).

Never put the access token in GitHub or in the website.

## Meta template to create and submit for approval

Create a WhatsApp **Utility** template named `bsa_absence_alert`, language English (en), with this body:

`Attendance alert: {{1}} (Student ID: {{3}}) was marked absent on {{2}} at Bolpur Sports Academy. Please contact the academy if this is incorrect.`

Template body parameters are sent in this order: student name, attendance date, Student ID. Meta must approve the template before automatic messages can be delivered. The guardian must have provided the number and consented to academy WhatsApp notifications.

If WhatsApp credentials are not configured, attendance still saves and the API reports that the alert was not configured.
